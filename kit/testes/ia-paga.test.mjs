// Issue #52: IA paga opcional, desligada por padrão, com a conta do aluno.
// Nenhum teste fala com a internet: a plataforma é simulada (fetch falso) e cada chamada fica anotada.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import iaPaga from '../scripts/comandos/ia-paga.mjs';
import { PLATAFORMAS, custoEstimado, modeloDo, PEDIDO_DE_CENARIO } from '../scripts/lib/ia-paga/catalogo.mjs';
import { chaveDoTexto, lerChave, ligar, prepararArquivoDaChave, arquivoDaChave, esconder, lerConfig, estaLigada, CONFIG } from '../scripts/lib/ia-paga/chave.mjs';
import { orcar, gerar as gerarDireto, lerPedido, arquivoDoPedido, porSemSobrescrever } from '../scripts/lib/ia-paga/conector.mjs';
import { KitErro } from '../scripts/lib/saida.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..', '..');
const CHAVE_FAL = 'fal-teste-1234:abcdefabcdefabcdefabcdefabcdef12';
const CHAVE_EL = 'sk_teste_0123456789abcdef0123456789abcdef01234567';
const DESCRICAO = 'Uma oficina mecânica pequena, com bancada de ferramentas e um carro ao fundo';

const TEMPORARIAS = [];
after(() => {
  for (const p of TEMPORARIAS) fs.rmSync(p, { recursive: true, force: true });
});

function pastaTemp(prefixo) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), prefixo));
  TEMPORARIAS.push(p);
  return p;
}

function projetoFalso() {
  const pasta = pastaTemp('estudio-52-projeto-');
  fs.writeFileSync(path.join(pasta, 'estado.json'), '{}');
  return { nome: 'teste', pasta, arq: (...p) => path.join(pasta, ...p), rel: (...p) => p.join('/') };
}

// Pasta da IA paga já ligada e com a chave colada no arquivo, como o aluno faria.
function pastaLigada(id = 'fal', chave = CHAVE_FAL) {
  const pasta = pastaTemp('estudio-52-ferr-');
  ligar(pasta, id, 'pode ligar, eu tenho conta');
  const arquivo = prepararArquivoDaChave(pasta, id);
  fs.appendFileSync(arquivo, `${chave}\n`);
  return pasta;
}

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const arquivo = (bytes, tipo) => new Response(bytes, { status: 200, headers: { 'content-type': tipo } });

// fetch falso: cada resposta da lista atende um pedido, na ordem. Anota tudo.
function internetSimulada(respostas) {
  const chamadas = [];
  const fila = [...respostas];
  const fetchar = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), metodo: opcoes.method || 'GET', cabecalhos: opcoes.headers || {}, corpo: opcoes.body ? JSON.parse(opcoes.body) : null, redirect: opcoes.redirect });
    const r = fila.shift();
    if (!r) throw new Error('pedido a mais para a internet simulada');
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r(String(url), opcoes) : r;
  };
  return { fetchar, chamadas };
}

const semInternet = () => {
  throw new Error('este teste não pode usar a internet');
};

async function codigoDe(promessa) {
  try {
    await promessa;
  } catch (erro) {
    assert.ok(erro instanceof KitErro, `erro inesperado: ${erro && erro.stack}`);
    return erro;
  }
  assert.fail('devia ter dado erro');
  return null;
}

// O gerar como o assistente roda depois do F-11: com o número do último orçamento daquele nome
// (dados.orcamento do orcar). Os testes do número em si chamam gerarDireto.
function gerar(projeto, opcoes, deps) {
  const nome = opcoes.nome;
  const comNumero = { ...opcoes };
  if (!('orcamento' in opcoes) && typeof nome === 'string' && fs.existsSync(arquivoDoPedido(projeto, nome))) {
    comNumero.orcamento = lerPedido(projeto, nome).orcamento;
  }
  return gerarDireto(projeto, comNumero, deps);
}

const rapido = { esperar: async () => {}, acompanhamento: { intervaloMs: 0, limiteMs: { imagem: 60_000, video: 60_000 } } };

// ---------- catálogo ----------

test('catálogo: todo modelo cita a documentação oficial e o preço vem dela ou fica sem número', () => {
  for (const p of Object.values(PLATAFORMAS)) {
    assert.ok(p.onde_pegar_a_chave.startsWith('https://'));
    for (const lista of Object.values(p.modelos)) {
      for (const m of lista) {
        const host = new URL(m.fonte).hostname;
        assert.ok(host === 'fal.ai' || host === 'elevenlabs.io', `${m.id}: fonte fora da documentação oficial`);
      }
    }
  }
  assert.equal(custoEstimado('fal', modeloDo('fal', 'imagem')).usd, 0.08, '1080x1920 conta 3 megapixels a US$ 0,025');
  assert.equal(custoEstimado('fal', modeloDo('fal', 'video'), { duracao: 5 }).usd, 0.35);
  assert.equal(custoEstimado('fal', modeloDo('fal', 'video'), { duracao: 10 }).usd, 0.7);
  const el = custoEstimado('elevenlabs', modeloDo('elevenlabs', 'imagem'));
  assert.equal(el.usd, null, 'a ElevenLabs não publica o custo: sem número inventado');
  assert.ok(el.texto.includes('não publica'));
});

// ---------- desligada por padrão ----------

test('vem desligada: estado mostra tudo desligado e sem chave', async () => {
  const pasta = pastaTemp('estudio-52-vazio-');
  const r = await iaPaga({ posicionais: ['estado'], opcoes: {} }, { pasta });
  assert.equal(r.ok, true);
  for (const p of r.dados.plataformas) {
    assert.equal(p.ligada, false);
    assert.equal(p.tem_chave, false);
  }
  assert.ok(r.resumo.includes('desligada'));
});

test('desligada, o orcar e o gerar param antes de qualquer coisa e não usam a internet', async () => {
  const pasta = pastaTemp('estudio-52-vazio-');
  const projeto = projetoFalso();
  const e1 = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' })));
  assert.equal(e1.codigo, 'IA_PAGA_DESLIGADA');
  const e2 = await codigoDe(iaPaga({ posicionais: ['gerar'], opcoes: { projeto: 'nao-existe', pedido: 'oficina', resposta: 'sim' } }, { pasta, fetchar: semInternet }));
  assert.equal(e2.codigo, 'IA_PAGA_DESLIGADA');
});

test('ligar pede as palavras do aluno e cria o arquivo da chave fora do git, sem a chave', async () => {
  const pasta = pastaTemp('estudio-52-ligar-');
  const e = await codigoDe(iaPaga({ posicionais: ['ligar'], opcoes: { plataforma: 'fal' } }, { pasta }));
  assert.equal(e.codigo, 'IA_PAGA_SEM_RESPOSTA');
  assert.equal(estaLigada(lerConfig(pasta), 'fal'), false);

  const r = await iaPaga({ posicionais: ['ligar'], opcoes: { plataforma: 'fal', resposta: 'sim, pode ligar com a minha conta' } }, { pasta });
  assert.equal(r.ok, true);
  assert.equal(r.dados.tem_chave, false);
  assert.equal(r.avisos[0].codigo, 'IA_PAGA_COLE_A_CHAVE');
  assert.equal(lerConfig(pasta).plataformas.fal.resposta, 'sim, pode ligar com a minha conta');
  const texto = fs.readFileSync(arquivoDaChave(pasta, 'fal'), 'utf8');
  assert.ok(texto.includes('Nunca cole a chave na conversa'));
  assert.equal(lerChave(pasta, 'fal'), null, 'o arquivo novo só tem a explicação');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(arquivoDaChave(pasta, 'fal')).mode & 0o777, 0o600, 'só o dono lê a chave');
  }
  const ignorado = fs.readFileSync(path.join(RAIZ, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
  assert.ok(ignorado.includes('.ferramentas/'), 'a chave mora em .ferramentas, fora do git');
});

test('a chave colada é lida do jeito que o Bloco de Notas e o TextEdit gravam', () => {
  assert.equal(chaveDoTexto('# explicação\n\n  abc12345xyz  \n'), 'abc12345xyz');
  assert.equal(chaveDoTexto('# explicação\n"abc12345xyz"\n'), 'abc12345xyz');
  assert.equal(chaveDoTexto('# só explicação\n\n'), null);
  assert.equal(chaveDoTexto('cole aqui a chave\n'), null, 'frase com espaço não é chave');
  const pasta = pastaTemp('estudio-52-bom-');
  ligar(pasta, 'elevenlabs', 'sim');
  const arq = prepararArquivoDaChave(pasta, 'elevenlabs');
  fs.writeFileSync(arq, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`# texto\r\n${CHAVE_EL}\r\n`, 'utf16le')]));
  assert.equal(lerChave(pasta, 'elevenlabs'), CHAVE_EL);
  fs.writeFileSync(arq, `﻿# texto\n${CHAVE_EL}\n`);
  assert.equal(lerChave(pasta, 'elevenlabs'), CHAVE_EL);
});

test('esconder tira a chave de qualquer texto', () => {
  assert.equal(esconder(`chave inválida: ${CHAVE_FAL}`, CHAVE_FAL), 'chave inválida: [chave escondida]');
  assert.ok(esconder('x'.repeat(1000)).length < 400);
});

// ---------- orçamento ----------

test('orcar não usa a internet e grava o custo, o texto que sai e a validade', () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  const agora = Date.parse('2026-12-05T12:00:00Z');
  const pedido = orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'Oficina do Zé', agora });
  assert.equal(pedido.nome, 'oficina-do-ze');
  assert.equal(pedido.estado, 'orcado');
  assert.equal(pedido.custo.usd, 0.08);
  assert.ok(pedido.texto_enviado.startsWith(DESCRICAO));
  assert.ok(pedido.texto_enviado.includes(PEDIDO_DE_CENARIO), 'o cenário sai sem pessoa');
  assert.ok(pedido.o_que_sai.includes('nenhum vídeo'));
  assert.equal(pedido.vale_ate, '2026-12-05T14:00:00.000Z');
  assert.ok(fs.existsSync(projeto.arq('ia-paga', 'oficina-do-ze.json')));
  assert.ok(!fs.readFileSync(projeto.arq('ia-paga', 'oficina-do-ze.json'), 'utf8').includes(CHAVE_FAL));
});

test('orcar recusa duração, tipo e modelo fora do catálogo, e nome que já está na pasta midia', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  const base = { pasta, idPlataforma: 'fal', descricao: DESCRICAO, nome: 'oficina' };
  for (const extra of [{ tipo: 'video', duracao: '7' }, { tipo: 'som' }, { tipo: 'imagem', idModelo: 'fal-ai/qualquer' }]) {
    const e = await codigoDe(Promise.resolve().then(() => orcar(projeto, { ...base, ...extra })));
    assert.equal(e.codigo, 'ARGUMENTO_INVALIDO');
  }
  const curta = await codigoDe(Promise.resolve().then(() => orcar(projeto, { ...base, tipo: 'imagem', descricao: 'sala' })));
  assert.equal(curta.dados.argumento, '--descricao');
  fs.mkdirSync(projeto.arq('midia'), { recursive: true });
  fs.writeFileSync(projeto.arq('midia', 'oficina.png'), 'x');
  const ocupado = await codigoDe(Promise.resolve().then(() => orcar(projeto, { ...base, tipo: 'imagem' })));
  assert.equal(ocupado.dados.argumento, '--nome');
});

// ---------- geração com a fal (simulada) ----------

test('gerar na fal: só com o OK, a chave vai só para a fal, o arquivo baixa sem chave e vira mídia do projeto', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });

  const semOk = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: '  ' }, { fetchar: semInternet }));
  assert.equal(semOk.codigo, 'IA_PAGA_SEM_RESPOSTA');

  const fila = 'https://queue.fal.run/fal-ai/flux/requests/req-1';
  const { fetchar, chamadas } = internetSimulada([
    json({ request_id: 'req-1', status_url: `${fila}/status`, response_url: fila }),
    json({ status: 'IN_QUEUE', queue_position: 2 }),
    json({ status: 'IN_PROGRESS' }),
    json({ status: 'COMPLETED' }),
    json({ images: [{ url: 'https://v3.fal.media/files/oficina.jpg', content_type: 'image/jpeg' }] }),
    arquivo(Buffer.from('imagem-jpeg'), 'image/jpeg'),
  ]);
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'pode gerar, aceito os 8 centavos' }, { fetchar, ...rapido });
  assert.equal(pronto.estado, 'pronto');
  assert.deepEqual(pronto.arquivo, { imagem: 'midia/oficina.jpg' });
  assert.equal(fs.readFileSync(projeto.arq('midia', 'oficina.jpg'), 'utf8'), 'imagem-jpeg');
  assert.equal(pronto.resposta.texto, 'pode gerar, aceito os 8 centavos');

  const envio = chamadas[0];
  assert.equal(envio.url, 'https://queue.fal.run/fal-ai/flux/dev');
  assert.equal(envio.metodo, 'POST');
  assert.equal(envio.cabecalhos.Authorization, `Key ${CHAVE_FAL}`);
  assert.equal(envio.redirect, 'error', 'a chave não segue redirecionamento');
  assert.deepEqual(envio.corpo.image_size, { width: 1080, height: 1920 });
  assert.equal(envio.corpo.prompt, pronto.texto_enviado);
  for (const c of chamadas.slice(0, 5)) assert.equal(new URL(c.url).hostname.endsWith('fal.run'), true);
  const download = chamadas[5];
  assert.equal(new URL(download.url).hostname, 'v3.fal.media');
  assert.equal(JSON.stringify(download.cabecalhos).includes(CHAVE_FAL), false, 'o download vai sem a chave');

  const gravado = fs.readFileSync(projeto.arq('ia-paga', 'oficina.json'), 'utf8');
  assert.equal(gravado.includes(CHAVE_FAL), false);

  const deNovo = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'de novo' }, { fetchar: semInternet }));
  assert.equal(deNovo.codigo, 'IA_PAGA_PEDIDO_USADO', 'o mesmo pedido nunca é pago duas vezes');
});

test('orçamento vencido não sai: pede um orçamento novo', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  const agora = Date.parse('2026-12-05T12:00:00Z');
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina', agora });
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet, agora: () => agora + 3 * 3600 * 1000 }));
  assert.equal(e.codigo, 'IA_PAGA_PEDIDO_VENCIDO');
});

test('pedido mexido depois do orçamento não sai', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'video', descricao: DESCRICAO, nome: 'oficina' });
  const arq = projeto.arq('ia-paga', 'oficina.json');
  const p = JSON.parse(fs.readFileSync(arq, 'utf8'));
  fs.writeFileSync(arq, JSON.stringify({ ...p, duracao: 10 }));
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(e.codigo, 'IA_PAGA_PEDIDO_MUDOU');
});

test('chave recusada: a chave não aparece no erro, mesmo que a plataforma a devolva', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar } = internetSimulada([json({ detail: `Invalid key ${CHAVE_FAL}` }, 401)]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_CHAVE_RECUSADA');
  assert.equal(JSON.stringify(e.dados).includes(CHAVE_FAL), false);
  assert.ok(e.dados.detalhe.includes('[chave escondida]'));
  assert.equal(lerPedido(projeto, 'oficina').estado, 'orcado', 'recusado na porta: o orçamento continua valendo');
});

test('internet cai no envio: o pedido fica incerto e o estúdio não manda de novo sem um OK novo', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar } = internetSimulada([new Error('socket hang up')]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_ENVIO_INCERTO');
  const outra = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(outra.codigo, 'IA_PAGA_ENVIO_INCERTO');
  const semConferir = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' })));
  assert.equal(semConferir.codigo, 'IA_PAGA_ENVIO_INCERTO', 'só orça de novo depois de o aluno olhar na conta');
  const novo = orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina', naoChegou: true });
  assert.equal(novo.estado, 'orcado', 'orçamento novo com o mesmo nome, e o aluno confirma de novo');
  assert.equal(novo.resposta, null);
  assert.equal(novo.envios_incertos.length, 1, 'o envio incerto de antes fica no registro');
  assert.equal(novo.envios_incertos[0].resposta.texto, 'sim');
});

test('erro 5xx no envio pode ter chegado à fila: fica incerto, nunca volta a orçado sozinho', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar } = internetSimulada([json({ detail: 'gateway timeout' }, 504)]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_ENVIO_INCERTO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviando');
});

// Número de um processo que já terminou (a trava dele é de um gerar que morreu).
function pidMorto() {
  const filho = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8' });
  assert.equal(filho.status, 0);
  return filho.pid;
}

const ENVIO_FAL = { request_id: 'r1', status_url: 'https://queue.fal.run/fal-ai/flux/requests/r1/status', response_url: 'https://queue.fal.run/fal-ai/flux/requests/r1' };

test('dois gerar ao mesmo tempo: o segundo para sem enviar', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  fs.writeFileSync(projeto.arq('ia-paga', 'oficina.trava'), `${process.pid}\n${Date.now()}\n`);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(e.codigo, 'IA_PAGA_EM_ANDAMENTO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'orcado');
});

test('gerar repetido enquanto o primeiro ainda espera o envio: nem outro gerar nem orcar --nao-chegou pagam de novo', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  let soltarEnvio;
  const envioSegurado = new Promise((resolve) => {
    soltarEnvio = resolve;
  });
  let posts = 0;
  const fetchar = async (url, opcoes = {}) => {
    if (opcoes.method === 'POST') {
      posts += 1;
      await envioSegurado;
      return json(ENVIO_FAL);
    }
    if (String(url).endsWith('/status')) return json({ status: 'COMPLETED' });
    if (String(url) === ENVIO_FAL.response_url) return json({ images: [{ url: 'https://v3.fal.media/files/x.jpg' }] });
    return arquivo(Buffer.from('jpg'), 'image/jpeg');
  };
  const primeiro = gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim, pode gastar' }, { fetchar, ...rapido });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviando');
  assert.ok(fs.existsSync(projeto.arq('ia-paga', 'oficina.trava')));

  const segundo = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(segundo.codigo, 'IA_PAGA_EM_ANDAMENTO', 'o primeiro ainda roda: não é envio incerto');
  const reorcar = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina', naoChegou: true })));
  assert.equal(reorcar.codigo, 'IA_PAGA_EM_ANDAMENTO', 'o orcar não solta a trava de um gerar vivo');
  assert.ok(fs.existsSync(projeto.arq('ia-paga', 'oficina.trava')));
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviando');

  soltarEnvio();
  const pronto = await primeiro;
  assert.equal(pronto.estado, 'pronto');
  assert.equal(pronto.envio.id, 'r1');
  assert.equal(posts, 1, 'um envio só, uma cobrança só');
  assert.equal(fs.existsSync(projeto.arq('ia-paga', 'oficina.trava')), false, 'a trava sai quando o gerar termina');
});

test('trava de um gerar que morreu: solta sozinha, e o envio que ele deixou pela metade fica incerto', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const trava = projeto.arq('ia-paga', 'oficina.trava');
  // Morreu antes de enviar: o pedido continua orçado e o gerar segue.
  fs.writeFileSync(trava, `${pidMorto()}\n${Date.now()}\n`);
  const caiu = internetSimulada([new Error('socket hang up')]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: caiu.fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_ENVIO_INCERTO');
  assert.equal(caiu.chamadas.length, 1);

  // Morreu no meio do envio: gerar diz incerto (sem enviar), e o orcar --nao-chegou solta a trava.
  fs.writeFileSync(trava, `${pidMorto()}\n${Date.now()}\n`);
  const incerto = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(incerto.codigo, 'IA_PAGA_ENVIO_INCERTO');
  fs.writeFileSync(trava, `${pidMorto()}\n${Date.now()}\n`);
  const novo = orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina', naoChegou: true });
  assert.equal(novo.estado, 'orcado');
  assert.equal(fs.existsSync(trava), false);

  // Trava velha (mais de 1 hora), mesmo com um número de processo vivo: solta.
  fs.writeFileSync(trava, `${process.pid}\n${Date.now() - 2 * 3600 * 1000}\n`);
  const r = internetSimulada([json(ENVIO_FAL), json({ status: 'COMPLETED' }), json({ images: [{ url: 'https://v3.fal.media/files/x.jpg' }] }), arquivo(Buffer.from('jpg'), 'image/jpeg')]);
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim de novo' }, { fetchar: r.fetchar, ...rapido });
  assert.equal(pronto.estado, 'pronto');
  assert.deepEqual(fs.readdirSync(projeto.arq('ia-paga')).sort(), ['oficina.json'], 'nenhuma trava nem arquivo provisório sobra');
});

test('resposta estranha no acompanhamento não vira falhou: o pedido pago continua enviado e o gerar seguinte só busca', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'video', descricao: DESCRICAO, nome: 'oficina' });
  // Página de Wi-Fi de hotel (200 com HTML) no lugar da situação.
  const portal = internetSimulada([json(ENVIO_FAL), new Response('<html>portal</html>', { status: 200, headers: { 'content-type': 'text/html' } })]);
  const e1 = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim, pode gastar 0,35' }, { fetchar: portal.fetchar, ...rapido }));
  assert.equal(e1.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
  const reorcar = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'video', descricao: DESCRICAO, nome: 'oficina' })));
  assert.equal(reorcar.codigo, 'ARGUMENTO_INVALIDO', 'pedido já pago não é orçado de novo');

  // Terminou, mas a resposta veio vazia uma vez; um 407 de proxy também não prova nada.
  for (const estranha of [new Response('', { status: 200 }), json({ detail: 'proxy' }, 407)]) {
    const r = internetSimulada([json({ status: 'COMPLETED' }), estranha]);
    const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: r.fetchar, ...rapido }));
    assert.equal(e.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
    assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
  }

  const fim = internetSimulada([json({ status: 'COMPLETED' }), json({ video: { url: 'https://v3.fal.media/files/x.mp4', content_type: 'video/mp4' } }), arquivo(Buffer.from('mp4'), 'video/mp4')]);
  const prepararVideo = async (origem, destino, quadro) => {
    fs.writeFileSync(destino, 'video');
    fs.writeFileSync(quadro, 'foto');
  };
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: fim.fetchar, prepararVideo, ...rapido });
  assert.equal(pronto.estado, 'pronto');
  assert.equal(fim.chamadas.some((c) => c.metodo === 'POST'), false, 'nenhum envio novo');
});

test('ElevenLabs: situação desconhecida ou "completed" sem endereço não vira falhou', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const r1 = internetSimulada([json({ id: 'g', status: 'pending' }), json({ id: 'g', status: 'queued_somewhere' })]);
  const e1 = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: r1.fetchar, ...rapido }));
  assert.equal(e1.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
  const r2 = internetSimulada([json({ id: 'g', status: 'completed' })]);
  const e2 = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: r2.fetchar, ...rapido }));
  assert.equal(e2.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
});

test('download com tipo genérico: vale o tipo que a plataforma declarou, e a extensão sai dele', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar } = internetSimulada([
    json({ id: 'g', status: 'pending' }),
    json({ id: 'g', status: 'completed', content_url: 'https://storage.googleapis.com/x/g?sig=1', content_mime_type: 'image/png' }),
    arquivo(Buffer.from('png'), 'application/octet-stream'),
  ]);
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido });
  assert.deepEqual(pronto.arquivo, { imagem: 'midia/oficina.png' });
  assert.equal(fs.readFileSync(projeto.arq('midia', 'oficina.png'), 'utf8'), 'png');
});

test('preparo do vídeo falha no meio: nada pela metade na pasta midia, e a nova tentativa usa o mesmo nome', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'video', descricao: DESCRICAO, nome: 'oficina' });
  const pronta = () => json({ id: 'g', status: 'completed', content_url: 'https://storage.googleapis.com/x/g.mp4', content_mime_type: 'video/mp4' });
  const r1 = internetSimulada([json({ id: 'g', status: 'pending' }), pronta(), arquivo(Buffer.from('mp4'), 'video/mp4')]);
  const quebra = async (origem, destino) => {
    fs.writeFileSync(destino, 'meio video');
    throw new KitErro('MIDIA_FALHOU', {});
  };
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: r1.fetchar, prepararVideo: quebra, ...rapido }));
  assert.equal(e.codigo, 'MIDIA_FALHOU');
  assert.equal(fs.existsSync(projeto.arq('midia', 'oficina.mp4')), false);
  assert.deepEqual(fs.readdirSync(projeto.arq('ia-paga')).sort(), ['oficina-original.mp4', 'oficina.json']);
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');

  const r2 = internetSimulada([pronta(), arquivo(Buffer.from('mp4'), 'video/mp4')]);
  const ok = async (origem, destino, quadro) => {
    fs.writeFileSync(destino, 'video');
    fs.writeFileSync(quadro, 'foto');
  };
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: r2.fetchar, prepararVideo: ok, ...rapido });
  assert.deepEqual(pronto.arquivo, { video: 'midia/oficina.mp4', imagem: 'midia/oficina.jpg' });
  assert.deepEqual(fs.readdirSync(projeto.arq('midia')).sort(), ['oficina.jpg', 'oficina.mp4']);
});

test('a conexão cai no meio da leitura da resposta: vira sem internet, com ação de rodar de novo', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const quebrada = new Response(new ReadableStream({ pull(c) { c.error(new Error('conexão fechada no meio')); } }), { status: 200, headers: { 'content-type': 'application/json' } });
  const { fetchar } = internetSimulada([json(ENVIO_FAL), quebrada]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_SEM_INTERNET');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
});

test('arquivo da chave que não abre não vira "cole a chave de novo"', () => {
  const pasta = pastaTemp('estudio-52-ilegivel-');
  assert.equal(lerChave(pasta, 'fal'), null, 'sem arquivo: ainda não tem chave');
  fs.mkdirSync(arquivoDaChave(pasta, 'fal'), { recursive: true });
  let erro = null;
  try {
    lerChave(pasta, 'fal');
  } catch (e) {
    erro = e;
  }
  assert.ok(erro instanceof KitErro);
  assert.equal(erro.codigo, 'IA_PAGA_CHAVE_ILEGIVEL');
  assert.equal(erro.dados.erro, 'EISDIR');
});

test('desligar ou esquecer a chave com um cenário já pago esperando: avisa, e o gerar desligado diz que já foi pago', async () => {
  const pasta = pastaLigada();
  const pastaProjetos = pastaTemp('estudio-52-projetos-');
  const pastaDoProjeto = path.join(pastaProjetos, 'meu-reel');
  fs.mkdirSync(pastaDoProjeto);
  fs.writeFileSync(path.join(pastaDoProjeto, 'estado.json'), '{}');
  const projeto = { nome: 'meu-reel', pasta: pastaDoProjeto, arq: (...p) => path.join(pastaDoProjeto, ...p), rel: (...p) => p.join('/') };
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const caiu = internetSimulada([json(ENVIO_FAL), new Error('caiu')]);
  await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: caiu.fetchar, ...rapido }));
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');

  const d = await iaPaga({ posicionais: ['desligar'], opcoes: { plataforma: 'fal' } }, { pasta, pastaProjetos });
  assert.equal(estaLigada(lerConfig(pasta), 'fal'), false, 'desligar faz o que o aluno pediu');
  assert.equal(d.avisos[0].codigo, 'IA_PAGA_PEDIDO_PENDENTE');
  assert.deepEqual(d.avisos[0].dados.pendentes, [{ projeto: 'meu-reel', pedido: 'oficina', estado: 'enviado', plataforma: 'fal' }]);

  const g = await codigoDe(iaPaga({ posicionais: ['gerar'], opcoes: { projeto: 'meu-reel', pedido: 'oficina', resposta: 'sim' } }, { pasta, pastaProjetos, fetchar: semInternet }));
  assert.equal(g.codigo, 'IA_PAGA_DESLIGADA');
  assert.equal(g.dados.ja_pago, true);

  const esq = await iaPaga({ posicionais: ['esquecer-chave'], opcoes: { plataforma: 'fal' } }, { pasta, pastaProjetos });
  assert.equal(esq.dados.apagada, true);
  assert.equal(esq.avisos[0].codigo, 'IA_PAGA_PEDIDO_PENDENTE');
  const semPendente = await iaPaga({ posicionais: ['desligar'], opcoes: { plataforma: 'elevenlabs' } }, { pasta, pastaProjetos });
  assert.deepEqual(semPendente.avisos, []);
});

test('arquivo com o mesmo nome aparece na pasta midia depois do orçamento: para antes de pagar', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  fs.mkdirSync(projeto.arq('midia'), { recursive: true });
  fs.writeFileSync(projeto.arq('midia', 'oficina.jpg'), 'foto do aluno');
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(e.codigo, 'ARGUMENTO_INVALIDO');
  assert.equal(fs.readFileSync(projeto.arq('midia', 'oficina.jpg'), 'utf8'), 'foto do aluno');
});

test('pedido já enviado não é refeito do catálogo: retoma mesmo que o preço do catálogo tenha mudado', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const fila = 'https://queue.fal.run/fal-ai/flux/requests/r';
  const primeira = internetSimulada([json({ request_id: 'r', status_url: `${fila}/status`, response_url: fila }), new Error('caiu')]);
  await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: primeira.fetchar, ...rapido }));
  const arq = projeto.arq('ia-paga', 'oficina.json');
  const p = JSON.parse(fs.readFileSync(arq, 'utf8'));
  fs.writeFileSync(arq, JSON.stringify({ ...p, custo: { ...p.custo, usd: 0.05 } }));
  const segunda = internetSimulada([json({ status: 'COMPLETED' }), json({ images: [{ url: 'https://v3.fal.media/files/x.jpg' }] }), arquivo(Buffer.from('jpg'), 'image/jpeg')]);
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: segunda.fetchar, ...rapido });
  assert.equal(pronto.estado, 'pronto');
});

test('resultado recusado de vez no acompanhamento: o pedido vira falhou e o nome volta a poder ser orçado', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const fila = 'https://queue.fal.run/fal-ai/flux/requests/r';
  const { fetchar } = internetSimulada([json({ request_id: 'r', status_url: `${fila}/status`, response_url: fila }), json({ status: 'COMPLETED' }), json({ detail: 'model error' }, 422)]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_PEDIDO_RECUSADO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'falhou');
  assert.equal(orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' }).estado, 'orcado');
});

test('internet cai depois do envio: gerar de novo continua o mesmo pedido, sem enviar outro', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const fila = 'https://queue.fal.run/fal-ai/flux/requests/req-9';
  const primeira = internetSimulada([json({ request_id: 'req-9', status_url: `${fila}/status`, response_url: fila }), new Error('caiu')]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: primeira.fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_SEM_INTERNET');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
  const segunda = internetSimulada([
    json({ status: 'COMPLETED' }),
    json({ images: [{ url: 'https://v3.fal.media/files/x.png' }] }),
    arquivo(Buffer.from('png'), 'image/png'),
  ]);
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: segunda.fetchar, ...rapido });
  assert.equal(pronto.arquivo.imagem, 'midia/oficina.png');
  assert.equal(segunda.chamadas.some((c) => c.metodo === 'POST'), false, 'nenhum envio novo');
});

test('endereço de acompanhamento fora da fal: para e não manda a chave para lá', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar, chamadas } = internetSimulada([json({ request_id: 'r', status_url: 'https://outro-site.example/status', response_url: 'https://outro-site.example/r' })]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_ENVIO_INCERTO');
  assert.equal(chamadas.length, 1);
});

test('demora demais: para e avisa que gerar de novo continua o mesmo pedido', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const fila = 'https://queue.fal.run/fal-ai/flux/requests/r';
  const respostas = [json({ request_id: 'r', status_url: `${fila}/status`, response_url: fila })];
  for (let i = 0; i < 5; i += 1) respostas.push(json({ status: 'IN_PROGRESS' }));
  const { fetchar } = internetSimulada(respostas);
  let relogio = Date.now();
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, {
    fetchar,
    agora: () => relogio,
    esperar: async () => {
      relogio += 60_000;
    },
    acompanhamento: { intervaloMs: 0, limiteMs: { imagem: 120_000, video: 120_000 } },
  }));
  assert.equal(e.codigo, 'IA_PAGA_DEMOROU');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
});

test('arquivo pronto que não é imagem, ou grande demais, não entra no projeto', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const pronta = () => json({ id: 'g', status: 'completed', content_url: 'https://storage.googleapis.com/x/g.png', content_mime_type: 'image/png' });
  const html = internetSimulada([json({ id: 'g', status: 'pending' }), pronta(), arquivo('<html>', 'text/html')]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: html.fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
  const grande = new Response('x', { status: 200, headers: { 'content-type': 'image/png', 'content-length': String(60 * 1024 * 1024) } });
  const g2 = internetSimulada([pronta(), grande]);
  const e2 = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: g2.fetchar, ...rapido }));
  assert.equal(e2.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
  // Sem o tamanho no cabeçalho: para no meio da leitura, sem carregar tudo.
  let lidos = 0;
  const pedaco = new Uint8Array(8 * 1024 * 1024);
  const corrente = new ReadableStream({
    pull(c) {
      lidos += 1;
      if (lidos > 20) c.close();
      else c.enqueue(pedaco);
    },
  });
  const g3 = internetSimulada([pronta(), new Response(corrente, { status: 200, headers: { 'content-type': 'image/png' } })]);
  const e3 = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: g3.fetchar, ...rapido }));
  assert.equal(e3.codigo, 'IA_PAGA_RESULTADO_ESTRANHO');
  assert.ok(lidos < 20, 'parou antes de ler tudo');
  assert.equal(fs.existsSync(projeto.arq('midia')), false);
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado', 'já foi pago: gerar de novo baixa outra vez, sem novo envio');
});

// ---------- geração com a ElevenLabs (simulada) ----------

test('gerar vídeo na ElevenLabs: vertical, sem áudio, chave no xi-api-key, vídeo e foto do quadro na pasta midia', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  const pedido = orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'video', descricao: DESCRICAO, nome: 'oficina' });
  assert.equal(pedido.custo.usd, null);
  assert.equal(pedido.duracao, 8);
  const { fetchar, chamadas } = internetSimulada([
    json({ id: 'gen-1', status: 'pending' }),
    json({ id: 'gen-1', status: 'generating' }),
    json({ id: 'gen-1', status: 'completed', content_url: 'https://storage.googleapis.com/x/gen-1.mp4', content_mime_type: 'video/mp4' }),
    arquivo(Buffer.from('mp4'), 'video/mp4'),
  ]);
  const preparados = [];
  const prepararVideo = async (origem, destino, quadro) => {
    preparados.push(path.basename(origem));
    fs.writeFileSync(destino, 'video');
    fs.writeFileSync(quadro, 'foto');
  };
  const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'ok, pode usar meus créditos' }, { fetchar, prepararVideo, ...rapido });
  assert.deepEqual(pronto.arquivo, { video: 'midia/oficina.mp4', imagem: 'midia/oficina.jpg' });
  assert.deepEqual(preparados, ['oficina-original.mp4']);
  assert.deepEqual(fs.readdirSync(projeto.arq('ia-paga')), ['oficina.json'], 'o original baixado sai depois de pronto');
  const envio = chamadas[0];
  assert.equal(envio.url, 'https://api.elevenlabs.io/v1/flows/video');
  assert.equal(envio.cabecalhos['xi-api-key'], CHAVE_EL);
  assert.equal(envio.corpo.model_id, 'veo-3.1-fast-generate-001');
  assert.equal(envio.corpo.aspect_ratio, '9:16');
  assert.equal(envio.corpo.duration_secs, 8);
  assert.equal(envio.corpo.generate_audio, false);
  assert.equal(chamadas[1].url, 'https://api.elevenlabs.io/v1/flows/video/gen-1');
  assert.equal(JSON.stringify(chamadas[3].cabecalhos).includes(CHAVE_EL), false);
});

test('ElevenLabs recusa pelas regras dela: pedido falhou e dá para orçar de novo com o mesmo nome', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar } = internetSimulada([
    json({ id: 'g', status: 'pending' }),
    json({ id: 'g', status: 'failed', failure_reason: 'moderated', error_message: 'blocked' }),
  ]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_BLOQUEADA');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'falhou');
  const outra = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(outra.codigo, 'IA_PAGA_FALHOU', 'pedido que falhou não é reenviado sem orçamento novo');
  assert.equal(orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' }).estado, 'orcado');
});

test('ElevenLabs abaixo do plano Pro: 402 vira "sem saldo ou sem o plano"', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'elevenlabs', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const { fetchar, chamadas } = internetSimulada([json({ detail: { status: 'paid_plan_required' } }, 402)]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_SEM_CREDITO');
  assert.equal(chamadas[0].corpo.aspect_ratio, '9:16');
  assert.equal(chamadas[0].corpo.model_id, 'gemini-3-pro-image');
});

// ---------- conferir, desligar e esquecer ----------

test('conferir lê o plano sem gastar; desligar e esquecer a chave apagam só o que é da IA paga', async () => {
  const pasta = pastaLigada('elevenlabs', CHAVE_EL);
  const { fetchar, chamadas } = internetSimulada([json({ tier: 'pro', character_count: 1000, character_limit: 500000 })]);
  const r = await iaPaga({ posicionais: ['conferir'], opcoes: { plataforma: 'elevenlabs' } }, { pasta, fetchar });
  assert.equal(r.dados.plano, 'pro');
  assert.equal(r.dados.creditos_restantes, 499000);
  assert.equal(chamadas[0].metodo, 'GET');
  assert.equal(chamadas[0].url, 'https://api.elevenlabs.io/v1/user/subscription');
  assert.equal(JSON.stringify(r).includes(CHAVE_EL), false);

  await iaPaga({ posicionais: ['desligar'], opcoes: { todas: true } }, { pasta });
  assert.equal(estaLigada(lerConfig(pasta), 'elevenlabs'), false);
  const e = await codigoDe(iaPaga({ posicionais: ['conferir'], opcoes: { plataforma: 'elevenlabs' } }, { pasta, fetchar: semInternet }));
  assert.equal(e.codigo, 'IA_PAGA_DESLIGADA');
  const apagou = await iaPaga({ posicionais: ['esquecer-chave'], opcoes: { plataforma: 'elevenlabs' } }, { pasta });
  assert.equal(apagou.dados.apagada, true);
  assert.equal(fs.existsSync(arquivoDaChave(pasta, 'elevenlabs')), false);
  assert.ok(fs.existsSync(path.join(pasta, 'config.json')));
});

test('conferir na fal lê o preço da conta pela API de preços', async () => {
  const pasta = pastaLigada();
  const { fetchar, chamadas } = internetSimulada([json({ prices: [{ endpoint_id: 'fal-ai/flux/dev', unit_price: 0.025, unit: 'megapixels', currency: 'USD' }], next_cursor: null, has_more: false })]);
  const r = await iaPaga({ posicionais: ['conferir'], opcoes: { plataforma: 'fal' } }, { pasta, fetchar });
  assert.equal(r.dados.precos[0].preco, 0.025);
  const u = new URL(chamadas[0].url);
  assert.equal(u.hostname, 'api.fal.ai');
  assert.equal(u.pathname, '/v1/models/pricing');
  assert.ok(u.searchParams.get('endpoint_id').includes('fal-ai/flux/dev'));
});

// ---------- pelo programa, como o assistente roda ----------

test('pelo ./estudio: estado diz desligada e gerar desligado sai com erro, sem tocar na internet', () => {
  const ferr = pastaTemp('estudio-52-cli-');
  const env = { ...process.env, ESTUDIO_FERRAMENTAS: ferr, ESTUDIO_NAO_ABRIR: '1' };
  const script = path.join(RAIZ, 'kit', 'scripts', 'estudio.mjs');
  const estado = spawnSync(process.execPath, [script, 'ia-paga', 'estado'], { env, encoding: 'utf8' });
  const linhaEstado = JSON.parse(estado.stdout.trim().split('\n').pop());
  assert.equal(estado.status, 0);
  assert.equal(linhaEstado.ok, true);
  assert.ok(linhaEstado.dados.plataformas.every((p) => p.ligada === false));
  const g = spawnSync(process.execPath, [script, 'ia-paga', 'gerar', '--projeto', 'x', '--pedido', 'y', '--resposta', 'sim'], { env, encoding: 'utf8' });
  const linha = JSON.parse(g.stdout.trim().split('\n').pop());
  assert.equal(g.status, 1);
  assert.equal(linha.codigo, 'IA_PAGA_DESLIGADA');
});

// ---------- revisão crítica (achados da #52) ----------

test('chave recusada ou conta sem saldo depois do envio: não diz "nada foi cobrado", e o mesmo gerar só busca', async () => {
  for (const [status, recusa] of [[401, 'IA_PAGA_CHAVE_RECUSADA'], [402, 'IA_PAGA_SEM_CREDITO'], [403, 'IA_PAGA_RECUSADA']]) {
    const pasta = pastaLigada();
    const projeto = projetoFalso();
    orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
    const { fetchar } = internetSimulada([json(ENVIO_FAL), json({ detail: `chave ${CHAVE_FAL} revogada` }, status)]);
    const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
    assert.equal(e.codigo, 'IA_PAGA_ACOMPANHAMENTO_RECUSADO', `status ${status}`);
    assert.equal(e.dados.recusa, recusa);
    assert.equal(e.dados.status, status);
    assert.equal(JSON.stringify(e.dados).includes(CHAVE_FAL), false);
    assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado', 'o pedido aceito continua guardado');
    const fim = internetSimulada([json({ status: 'COMPLETED' }), json({ images: [{ url: 'https://v3.fal.media/files/x.jpg' }] }), arquivo(Buffer.from('jpg'), 'image/jpeg')]);
    const pronto = await gerarDireto(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: fim.fetchar, ...rapido });
    assert.equal(pronto.estado, 'pronto', 'buscar um pedido já enviado não pede o número do orçamento');
    assert.equal(fim.chamadas.some((c) => c.metodo === 'POST'), false, 'nenhum envio novo');
  }
  const msgs = JSON.parse(fs.readFileSync(path.join(RAIZ, 'kit', 'mensagens.json'), 'utf8'));
  const m = msgs.IA_PAGA_ACOMPANHAMENTO_RECUSADO;
  assert.ok(m.texto.includes('pode ter sido cobrado'));
  assert.equal(m.texto.includes('Nada foi cobrado'), false);
});

const erroDeRede = (codigo) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(`connect ${codigo}`), { code: codigo }) });

test('sem internet antes de a conexão abrir: o pedido não saiu, o orçamento continua e o mesmo gerar envia', async () => {
  for (const codigo of ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH']) {
    const pasta = pastaLigada();
    const projeto = projetoFalso();
    orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
    const caiu = internetSimulada([erroDeRede(codigo)]);
    const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: caiu.fetchar, ...rapido }));
    assert.equal(e.codigo, 'IA_PAGA_SEM_INTERNET', codigo);
    assert.equal(e.dados.antes_da_conexao, true);
    assert.equal(lerPedido(projeto, 'oficina').estado, 'orcado');
    const volta = internetSimulada([json(ENVIO_FAL), json({ status: 'COMPLETED' }), json({ images: [{ url: 'https://v3.fal.media/files/x.jpg' }] }), arquivo(Buffer.from('jpg'), 'image/jpeg')]);
    const pronto = await gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: volta.fetchar, ...rapido });
    assert.equal(pronto.estado, 'pronto');
    assert.equal(volta.chamadas.filter((c) => c.metodo === 'POST').length, 1, 'um envio só, o que saiu de verdade');
  }
  // A conexão abriu e caiu (ECONNRESET): pode ter chegado, continua incerto.
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const resetada = internetSimulada([erroDeRede('ECONNRESET')]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: resetada.fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_ENVIO_INCERTO');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviando');
});

test('a conexão cai ou passa do tempo no meio do download: sem internet, e o pedido continua enviado', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const tempo = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  const corrente = new ReadableStream({ pull(c) { c.error(tempo); } });
  const { fetchar } = internetSimulada([
    json(ENVIO_FAL),
    json({ status: 'COMPLETED' }),
    json({ images: [{ url: 'https://v3.fal.media/files/x.jpg' }] }),
    new Response(corrente, { status: 200, headers: { 'content-type': 'image/jpeg' } }),
  ]);
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
  assert.equal(e.codigo, 'IA_PAGA_SEM_INTERNET');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'enviado');
  assert.equal(fs.existsSync(projeto.arq('midia')), false);
});

test('pasta no lugar do arquivo da chave: estado e ligar avisam, e o esquecer-chave limpa', async () => {
  const pasta = pastaTemp('estudio-52-pasta-chave-');
  fs.mkdirSync(path.join(arquivoDaChave(pasta, 'fal'), 'dentro'), { recursive: true });
  const est = await iaPaga({ posicionais: ['estado'], opcoes: {} }, { pasta });
  const fal = est.dados.plataformas.find((p) => p.id === 'fal');
  assert.equal(fal.chave, 'ilegivel');
  assert.equal(fal.tem_chave, false);
  assert.equal(est.avisos[0].codigo, 'IA_PAGA_CHAVE_ILEGIVEL');
  const lig = await iaPaga({ posicionais: ['ligar'], opcoes: { plataforma: 'fal', resposta: 'pode ligar' } }, { pasta });
  assert.equal(lig.avisos[0].codigo, 'IA_PAGA_CHAVE_ILEGIVEL');
  assert.equal(lig.dados.arquivo_aberto, false, 'não abre uma pasta como se fosse o arquivo');
  const esq = await iaPaga({ posicionais: ['esquecer-chave'], opcoes: { plataforma: 'fal' } }, { pasta, pastaProjetos: pastaTemp('estudio-52-projetos-') });
  assert.equal(esq.dados.apagada, true);
  assert.equal(fs.existsSync(arquivoDaChave(pasta, 'fal')), false);
  assert.equal(lerChave(pasta, 'fal'), null);
});

test('config estragada conta como desligada: estado e desligar funcionam, e o desligar regrava o arquivo', async () => {
  const pasta = pastaLigada();
  fs.writeFileSync(path.join(pasta, CONFIG), '{ isto não é json');
  const est = await iaPaga({ posicionais: ['estado'], opcoes: {} }, { pasta });
  assert.ok(est.dados.plataformas.every((p) => p.ligada === false));
  const projeto = projetoFalso();
  const e = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' })));
  assert.equal(e.codigo, 'IA_PAGA_DESLIGADA');
  const d = await iaPaga({ posicionais: ['desligar'], opcoes: { todas: true } }, { pasta, pastaProjetos: pastaTemp('estudio-52-projetos-') });
  assert.equal(d.ok, true);
  const regravada = JSON.parse(fs.readFileSync(path.join(pasta, CONFIG), 'utf8'));
  assert.equal(regravada.plataformas.fal.ligada, false);
});

test('4xx no envio: só o 400 ou 422 em JSON da plataforma volta a orçado; os outros ficam incertos', async () => {
  const casos = [
    [json({ detail: [{ msg: 'prompt too long' }] }, 422), 'IA_PAGA_PEDIDO_RECUSADO', 'orcado'],
    [json({ detail: 'bad request' }, 400), 'IA_PAGA_PEDIDO_RECUSADO', 'orcado'],
    [json({ detail: 'timeout' }, 408), 'IA_PAGA_ENVIO_INCERTO', 'enviando'],
    [json({ detail: 'conflict' }, 409), 'IA_PAGA_ENVIO_INCERTO', 'enviando'],
    [new Response('<html>bad request</html>', { status: 400, headers: { 'content-type': 'text/html' } }), 'IA_PAGA_ENVIO_INCERTO', 'enviando'],
  ];
  for (const [resposta, codigo, estado] of casos) {
    const pasta = pastaLigada();
    const projeto = projetoFalso();
    orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
    const { fetchar } = internetSimulada([resposta]);
    const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar, ...rapido }));
    assert.equal(e.codigo, codigo, `status ${resposta.status}`);
    assert.equal(lerPedido(projeto, 'oficina').estado, estado, `status ${resposta.status}`);
  }
});

test('o OK vale só para o orçamento que o aluno viu: sem o número ou com o de antes, nada sai', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  const visto = orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  assert.equal(typeof visto.orcamento, 'string');
  assert.ok(visto.orcamento.length >= 8);
  const semNumero = await codigoDe(gerarDireto(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(semNumero.codigo, 'ARGUMENTO_FALTANDO');
  assert.equal(semNumero.dados.argumento, '--orcamento');
  // O assistente orçou de novo com o mesmo nome (agora vídeo, mais caro) entre o F-11 e o gerar.
  const outro = orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'video', descricao: DESCRICAO, nome: 'oficina', duracao: 10 });
  assert.notEqual(outro.orcamento, visto.orcamento);
  const velho = await codigoDe(gerarDireto(projeto, { pasta, nome: 'oficina', resposta: 'sim, 8 centavos', orcamento: visto.orcamento }, { fetchar: semInternet }));
  assert.equal(velho.codigo, 'IA_PAGA_PEDIDO_MUDOU');
  assert.equal(lerPedido(projeto, 'oficina').estado, 'orcado');
});

test('nome só de símbolos não vira o pedido "video"', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  const e1 = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: '!!!' })));
  assert.equal(e1.codigo, 'ARGUMENTO_INVALIDO');
  const e2 = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: '   ' })));
  assert.equal(e2.codigo, 'ARGUMENTO_FALTANDO');
  const e3 = await codigoDe(gerarDireto(projeto, { pasta, nome: '???', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(e3.codigo, 'ARGUMENTO_INVALIDO');
  assert.equal(e3.dados.argumento, '--pedido');
  assert.equal(fs.existsSync(projeto.arq('ia-paga', 'video.json')), false);
  assert.equal(orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'Oficina do João' }).nome, 'oficina-do-joao');
});

// ---------- o arquivo do aluno na pasta midia nunca é substituído ----------

// O disco do Mac e do Windows não diferencia maiúsculas: Oficina.jpg e oficina.jpg são o mesmo arquivo.
function discoSemMaiusculas() {
  const p = pastaTemp('estudio-52-caixa-');
  fs.writeFileSync(path.join(p, 'Teste'), 'x');
  return fs.existsSync(path.join(p, 'teste'));
}

test('nome igual com outras maiúsculas na pasta midia conta como ocupado: orcar e gerar param antes de pagar', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  fs.mkdirSync(projeto.arq('midia'), { recursive: true });
  fs.writeFileSync(projeto.arq('midia', 'Oficina.jpg'), 'foto do aluno');
  const e1 = await codigoDe(Promise.resolve().then(() => orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' })));
  assert.equal(e1.codigo, 'ARGUMENTO_INVALIDO');
  assert.equal(e1.dados.argumento, '--nome');

  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'balcao' });
  fs.writeFileSync(projeto.arq('midia', 'Balcao.JPG'), 'outra foto do aluno');
  const e2 = await codigoDe(gerar(projeto, { pasta, nome: 'balcao', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(e2.codigo, 'ARGUMENTO_INVALIDO');
  assert.equal(lerPedido(projeto, 'balcao').estado, 'orcado', 'nada saiu');
  assert.equal(fs.readFileSync(projeto.arq('midia', 'Oficina.jpg'), 'utf8'), 'foto do aluno');
  assert.equal(fs.readFileSync(projeto.arq('midia', 'Balcao.JPG'), 'utf8'), 'outra foto do aluno');
});

test('pedido já pago e um arquivo do aluno com o mesmo nome em outras maiúsculas: o cenário vai para outro nome e a foto dele fica', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'balcao' });
  const fila = 'https://queue.fal.run/fal-ai/flux/requests/req-b';
  const primeira = internetSimulada([json({ request_id: 'req-b', status_url: `${fila}/status`, response_url: fila }), new Error('caiu')]);
  await codigoDe(gerar(projeto, { pasta, nome: 'balcao', resposta: 'sim' }, { fetchar: primeira.fetchar, ...rapido }));
  assert.equal(lerPedido(projeto, 'balcao').estado, 'enviado');
  // O aluno (ou o assistente) põe na pasta uma foto com o mesmo nome, em outras maiúsculas.
  fs.mkdirSync(projeto.arq('midia'), { recursive: true });
  fs.writeFileSync(projeto.arq('midia', 'Balcao.jpg'), 'FOTO-DO-ALUNO');
  const segunda = internetSimulada([
    json({ status: 'COMPLETED' }),
    json({ images: [{ url: 'https://v3.fal.media/files/b.jpg', content_type: 'image/jpeg' }] }),
    arquivo(Buffer.from('imagem-da-ia'), 'image/jpeg'),
  ]);
  const pronto = await gerar(projeto, { pasta, nome: 'balcao', resposta: 'sim' }, { fetchar: segunda.fetchar, ...rapido });
  assert.deepEqual(pronto.arquivo, { imagem: 'midia/balcao-2.jpg' });
  assert.equal(fs.readFileSync(projeto.arq('midia', 'Balcao.jpg'), 'utf8'), 'FOTO-DO-ALUNO');
  assert.equal(fs.readFileSync(projeto.arq('midia', 'balcao-2.jpg'), 'utf8'), 'imagem-da-ia');
});

test('pôr na pasta midia nunca passa por cima de um arquivo que já existe, nem com outras maiúsculas', () => {
  const p = pastaTemp('estudio-52-por-');
  const origem = path.join(p, 'baixado.jpg');
  fs.writeFileSync(origem, 'imagem-da-ia');
  fs.writeFileSync(path.join(p, 'balcao.jpg'), 'FOTO-DO-ALUNO');
  assert.equal(porSemSobrescrever(origem, path.join(p, 'balcao.jpg')), false);
  assert.equal(fs.readFileSync(path.join(p, 'balcao.jpg'), 'utf8'), 'FOTO-DO-ALUNO');
  assert.equal(fs.readFileSync(origem, 'utf8'), 'imagem-da-ia', 'o baixado também fica');
  if (discoSemMaiusculas()) {
    fs.writeFileSync(path.join(p, 'Fachada.jpg'), 'OUTRA-FOTO');
    assert.equal(porSemSobrescrever(origem, path.join(p, 'fachada.jpg')), false);
    assert.equal(fs.readFileSync(path.join(p, 'Fachada.jpg'), 'utf8'), 'OUTRA-FOTO');
  }
  assert.equal(porSemSobrescrever(origem, path.join(p, 'loja.jpg')), true);
  assert.equal(fs.readFileSync(path.join(p, 'loja.jpg'), 'utf8'), 'imagem-da-ia');
});

test('orçamento com a validade estragada conta como vencido', async () => {
  const pasta = pastaLigada();
  const projeto = projetoFalso();
  orcar(projeto, { pasta, idPlataforma: 'fal', tipo: 'imagem', descricao: DESCRICAO, nome: 'oficina' });
  const p = lerPedido(projeto, 'oficina');
  fs.writeFileSync(arquivoDoPedido(projeto, 'oficina'), JSON.stringify({ ...p, vale_ate: 'amanhã' }));
  const e = await codigoDe(gerar(projeto, { pasta, nome: 'oficina', resposta: 'sim' }, { fetchar: semInternet }));
  assert.equal(e.codigo, 'IA_PAGA_PEDIDO_VENCIDO');
});

// ---------- textos ----------

test('os textos dizem "nada pago sem você ligar e confirmar" e a ação paga está no roteador', () => {
  const ler = (r) => fs.readFileSync(path.join(RAIZ, r), 'utf8');
  for (const arq of ['AGENTS.md', 'README.md']) assert.ok(ler(arq).toLowerCase().includes('nada pago sem você ligar e confirmar'), arq);
  assert.ok(ler('AGENTS.md').includes('ia-paga'));
  assert.ok(ler('AGENTS.md').includes('`fazer-video`, seção "Pedidos pagos"'), 'o roteador leva o pedido de IA paga à skill');
  const textos = ler('guias/textos-do-estudio.md');
  assert.ok(textos.includes('**F-10**') && textos.includes('**F-11**'));
  assert.ok(ler('.agents/skills/fazer-video/SKILL.md').includes('ia-paga'));
  assert.ok(ler('guias/tela-livre.md').includes('ia-paga'));
});

// IA paga (Issue #52): orçamento e geração do cenário com a conta do aluno.
//
// O caminho tem duas paradas, e nada sai do computador antes da segunda:
// 1. orcar: monta o pedido (só texto: a descrição do lugar), calcula o custo estimado e grava em
//    projetos/<P>/ia-paga/<nome>.json. Não usa a internet.
// 2. gerar: com o pedido orçado e as palavras do aluno confirmando o custo, envia, acompanha,
//    baixa e põe o resultado em projetos/<P>/midia/, pronto para ser o cenário (#37).
//
// O pedido é usado uma vez só. Se a internet cair depois do envio, gerar de novo continua o mesmo
// pedido, sem pagar duas vezes. O vídeo do aluno nunca vai junto: só a descrição do lugar.
import fs from 'node:fs';
import path from 'node:path';
import { falha, KitErro } from '../saida.mjs';
import { lerJson, escreverJson } from '../json.mjs';
import { MIDIA } from '../regras.mjs';
import { slug } from '../texto.mjs';
import { PEDIDO_DE_CENARIO, PEDIDO_DE_MOVIMENTO, DESCRICAO, plataforma, modeloDo, custoEstimado, TIPOS } from './catalogo.mjs';
import { estaLigada, lerConfig, lerChave, esconder } from './chave.mjs';
import { baixarArquivo } from './http.mjs';
import * as fal from './fal.mjs';
import * as elevenlabs from './elevenlabs.mjs';

export const ADAPTADORES = Object.freeze({ fal, elevenlabs });
export const PASTA_DOS_PEDIDOS = 'ia-paga';
// Um orçamento vale por 2 horas: o preço e a vontade do aluno são de agora.
export const VALIDADE_DO_ORCAMENTO_MS = 2 * 60 * 60 * 1000;
export const ACOMPANHAMENTO = Object.freeze({ intervaloMs: 5000, limiteMs: { imagem: 3 * 60_000, video: 12 * 60_000 } });

// Estados do pedido: orcado -> enviando -> enviado -> pronto (ou falhou). "enviando" com a trava
// solta (ninguém mais enviando) quer dizer que o envio parou no meio e não dá para saber se a
// plataforma recebeu. "enviando" com a trava de um processo vivo é um gerar ainda rodando.
// Orçar de novo com o mesmo nome vale quando nada foi cobrado com certeza, e pede um OK novo.
// Depois de um envio incerto, só com naoChegou (o aluno olhou na conta e o pedido não está lá).
export const PODE_ORCAR_DE_NOVO = Object.freeze(['orcado', 'falhou', 'enviando']);

// Recusa clara da plataforma no envio: nada foi aceito, o orçamento continua valendo.
// Qualquer outra coisa (sem internet, erro 5xx de quem fica no meio do caminho, resposta sem
// número) pode ter chegado à fila depois: o envio fica incerto e nunca é repetido sozinho.
const RECUSAS_CLARAS = Object.freeze(['IA_PAGA_CHAVE_RECUSADA', 'IA_PAGA_SEM_CREDITO', 'IA_PAGA_RECUSADA', 'IA_PAGA_OCUPADA', 'IA_PAGA_PEDIDO_RECUSADO']);

const textoDoAluno = (r) => (typeof r === 'string' ? r.trim() : '');

export function arquivoDoPedido(projeto, nome) {
  return projeto.arq(PASTA_DOS_PEDIDOS, `${nome}.json`);
}

export function lerPedido(projeto, nome) {
  const arquivo = arquivoDoPedido(projeto, nome);
  if (!fs.existsSync(arquivo)) falha('IA_PAGA_PEDIDO_NAO_ACHADO', { pedido: nome });
  return lerJson(arquivo);
}

function salvarPedido(projeto, pedido) {
  escreverJson(arquivoDoPedido(projeto, pedido.nome), pedido);
  return pedido;
}

// O texto que vai para a plataforma: a descrição do lugar e o pedido fixo de cenário vazio.
export function textoDoPedido(descricao, tipo) {
  return [descricao.trim(), PEDIDO_DE_CENARIO, tipo === 'video' ? PEDIDO_DE_MOVIMENTO : ''].filter(Boolean).join(' ');
}

function conferirDescricao(descricao) {
  const t = textoDoAluno(descricao);
  if (t.length < DESCRICAO.min || t.length > DESCRICAO.max) {
    falha('ARGUMENTO_INVALIDO', { argumento: '--descricao', valor: t.slice(0, 80), opcoes: [`de ${DESCRICAO.min} a ${DESCRICAO.max} letras, descrevendo o lugar vazio`] });
  }
  return t;
}

function conferirDuracao(modelo, tipo, duracao) {
  if (tipo !== 'video') return null;
  const d = duracao === undefined || duracao === null || duracao === true ? modelo.duracao_padrao : Number(duracao);
  if (!modelo.duracoes.includes(d)) falha('ARGUMENTO_INVALIDO', { argumento: '--duracao', valor: String(duracao), opcoes: modelo.duracoes.map(String) });
  return d;
}

// Monta o pedido a partir do catálogo. Nunca vem do arquivo: o gerar refaz e compara.
export function montarPedido({ idPlataforma, tipo, idModelo, descricao, duracao }) {
  const p = plataforma(idPlataforma);
  if (!p) falha('ARGUMENTO_INVALIDO', { argumento: '--plataforma', valor: String(idPlataforma), opcoes: Object.keys(ADAPTADORES) });
  if (!TIPOS.includes(tipo)) falha('ARGUMENTO_INVALIDO', { argumento: '--tipo', valor: String(tipo), opcoes: TIPOS });
  const modelo = modeloDo(idPlataforma, tipo, idModelo);
  if (!modelo) falha('ARGUMENTO_INVALIDO', { argumento: '--modelo', valor: String(idModelo), opcoes: (p.modelos[tipo] || []).map((m) => m.id) });
  const d = conferirDescricao(descricao);
  const dur = conferirDuracao(modelo, tipo, duracao);
  const prompt = textoDoPedido(d, tipo);
  const corpo = ADAPTADORES[idPlataforma].corpoDoPedido(modelo, tipo, { prompt, duracao: dur });
  return { plataforma: idPlataforma, tipo, modelo, descricao: d, duracao: dur, prompt, corpo, custo: custoEstimado(idPlataforma, modelo, { duracao: dur }) };
}

function nomeDoPedido(nome) {
  const n = slug(nome === undefined || nome === true ? '' : String(nome));
  if (!n) falha('ARGUMENTO_FALTANDO', { argumento: '--nome' });
  return n;
}

// Arquivo da pasta midia que já tem esse nome (de outro jeito, a geração passaria por cima).
function midiaComONome(projeto, nome) {
  const pasta = projeto.arq(MIDIA.pasta);
  if (!fs.existsSync(pasta)) return null;
  return fs.readdirSync(pasta).find((a) => path.parse(a).name === nome) || null;
}

// ---------- trava do pedido ----------
//
// Um pedido tem um dono por vez: o gerar (do envio até o arquivo pronto na pasta midia) e o orcar
// seguram a trava projetos/<P>/ia-paga/<nome>.trava. Dois gerar ao mesmo tempo (o assistente
// repetiu o comando com o primeiro ainda rodando) nunca enviam nem baixam duas vezes, e um orcar
// nunca troca o pedido debaixo de um gerar que está rodando.
// A trava guarda o número do processo e a hora. Trava de processo que morreu (ou de mais de
// TRAVA_VELHA_MS, para o caso raro de o número ter sido reaproveitado) é solta sozinha.
export const TRAVA_VELHA_MS = 60 * 60 * 1000;
// Entre criar a trava e escrever o número há um instante em que ela está vazia.
const TRAVA_RECEM_CRIADA_MS = 60_000;

export function arquivoDaTrava(projeto, nome) {
  return projeto.arq(PASTA_DOS_PEDIDOS, `${nome}.trava`);
}

// O processo ainda roda? EPERM quer dizer que roda, mas é de outro usuário.
export function processoVivo(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return Boolean(erro && erro.code === 'EPERM');
  }
}

// { texto, pid, desde } ou null quando não há trava.
function lerTrava(arquivo) {
  let texto;
  let mtime;
  try {
    texto = fs.readFileSync(arquivo, 'utf8');
    mtime = fs.statSync(arquivo).mtimeMs;
  } catch (erro) {
    if (erro && erro.code === 'ENOENT') return null;
    throw erro;
  }
  const [linhaPid = '', linhaDesde = ''] = texto.split('\n');
  const pid = Number(linhaPid.trim());
  const desde = Number(linhaDesde.trim());
  return { texto, pid: Number.isInteger(pid) && pid > 0 ? pid : null, desde: Number.isFinite(desde) && desde > 0 ? desde : mtime };
}

export function travaViva(trava, agora = Date.now()) {
  if (!trava) return false;
  if (agora - trava.desde > TRAVA_VELHA_MS) return false;
  if (trava.pid === null) return agora - trava.desde < TRAVA_RECEM_CRIADA_MS;
  return processoVivo(trava.pid);
}

// Solta a trava de um processo que morreu. Ela é renomeada antes de sair: se outro processo
// trocou a trava nesse meio-tempo, o que foi renomeado não é a trava morta e volta para o lugar.
function soltarTravaMorta(arquivo, morta) {
  const tirada = `${arquivo}.${process.pid}.${Date.now()}.morta`;
  try {
    fs.renameSync(arquivo, tirada);
  } catch (erro) {
    if (erro && erro.code === 'ENOENT') return;
    throw erro;
  }
  const texto = fs.readFileSync(tirada, 'utf8');
  if (texto === morta.texto) {
    fs.rmSync(tirada, { force: true });
    return;
  }
  try {
    fs.linkSync(tirada, arquivo);
  } catch (erro) {
    if (!erro || erro.code !== 'EEXIST') throw erro;
  }
  fs.rmSync(tirada, { force: true });
  falha('IA_PAGA_EM_ANDAMENTO', { pedido: path.basename(arquivo, '.trava') });
}

// Pega a trava do pedido, ou para com IA_PAGA_EM_ANDAMENTO. Devolve a função que solta.
function travarPedido(projeto, nome) {
  const arquivo = arquivoDaTrava(projeto, nome);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  for (let tentativa = 0; tentativa < 2; tentativa += 1) {
    let fd;
    try {
      fd = fs.openSync(arquivo, 'wx');
    } catch (erro) {
      if (!erro || erro.code !== 'EEXIST') throw erro;
      const trava = lerTrava(arquivo);
      if (travaViva(trava)) falha('IA_PAGA_EM_ANDAMENTO', { pedido: nome });
      if (trava) soltarTravaMorta(arquivo, trava);
      continue;
    }
    const minha = `${process.pid}\n${Date.now()}\n`;
    fs.writeSync(fd, minha);
    fs.closeSync(fd);
    return () => {
      const agora = lerTrava(arquivo);
      if (agora && agora.texto === minha) fs.rmSync(arquivo, { force: true });
    };
  }
  falha('IA_PAGA_EM_ANDAMENTO', { pedido: nome });
  return null;
}

// Passo 1: orçamento. Não usa a internet. Segura a trava: com um gerar rodando, para.
export function orcar(projeto, { pasta, idPlataforma, tipo, idModelo, descricao, duracao, nome, naoChegou = false, agora = Date.now() }) {
  const config = lerConfig(pasta);
  if (!plataforma(idPlataforma)) falha('ARGUMENTO_INVALIDO', { argumento: '--plataforma', valor: String(idPlataforma), opcoes: Object.keys(ADAPTADORES) });
  if (!estaLigada(config, idPlataforma)) falha('IA_PAGA_DESLIGADA', { plataforma: idPlataforma });
  const n = nomeDoPedido(nome);
  const soltar = travarPedido(projeto, n);
  try {
    const existente = fs.existsSync(arquivoDoPedido(projeto, n)) ? lerPedido(projeto, n) : null;
    if (existente && !PODE_ORCAR_DE_NOVO.includes(existente.estado)) falha('ARGUMENTO_INVALIDO', { argumento: '--nome', valor: n, opcoes: ['outro nome: este pedido já foi enviado'] });
    if (existente && existente.estado === 'enviando' && naoChegou !== true) falha('IA_PAGA_ENVIO_INCERTO', { pedido: n, plataforma: existente.plataforma });
    const ocupado = midiaComONome(projeto, n);
    if (ocupado) falha('ARGUMENTO_INVALIDO', { argumento: '--nome', valor: n, opcoes: [`outro nome: a pasta midia já tem ${ocupado}`] });
    const m = montarPedido({ idPlataforma, tipo, idModelo, descricao, duracao });
    const p = plataforma(idPlataforma);
    const pedido = {
      versao: 1,
      nome: n,
      plataforma: idPlataforma,
      tipo,
      modelo: m.modelo.id,
      descricao: m.descricao,
      duracao: m.duracao,
      texto_enviado: m.prompt,
      custo: m.custo,
      o_que_sai: `só este texto, para a ${p.nome}; nenhum vídeo, foto ou áudio seu`,
      orcado_em: new Date(agora).toISOString(),
      vale_ate: new Date(agora + VALIDADE_DO_ORCAMENTO_MS).toISOString(),
      estado: 'orcado',
      resposta: null,
      envio: null,
      arquivo: null,
    };
    // O envio incerto de antes fica no registro, com a palavra de que não chegou.
    const anteriores = existente && Array.isArray(existente.envios_incertos) ? existente.envios_incertos : [];
    if (existente && existente.estado === 'enviando') anteriores.push({ resposta: existente.resposta, orcado_em: existente.orcado_em, nao_chegou_em: new Date(agora).toISOString() });
    if (anteriores.length) pedido.envios_incertos = anteriores;
    return salvarPedido(projeto, pedido);
  } finally {
    soltar();
  }
}

const esperarPadrao = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Nome livre na pasta midia: se apareceu um arquivo com o nome depois do orçamento, o pago não
// passa por cima dele (vira <nome>-2, <nome>-3...).
function nomeLivreNaMidia(projeto, nome) {
  if (!midiaComONome(projeto, nome)) return nome;
  for (let k = 2; k < 100; k += 1) if (!midiaComONome(projeto, `${nome}-${k}`)) return `${nome}-${k}`;
  return `${nome}-${Date.now()}`;
}

function extensaoDaImagem(tipoConteudo) {
  if (tipoConteudo === 'image/png') return '.png';
  if (tipoConteudo === 'image/webp') return '.webp';
  return '.jpg';
}

function falhaDaGeracao(r) {
  const dados = { motivo: r.motivo || '', detalhe: r.detalhe || '' };
  if (r.motivo === 'moderated') falha('IA_PAGA_BLOQUEADA', dados);
  if (r.motivo === 'charging_failed') falha('IA_PAGA_SEM_CREDITO', dados);
  falha('IA_PAGA_FALHOU', dados);
}

// O que o gerar faz com cada estado. "enviando" com a trava solta quer dizer que quem enviava
// morreu no meio: o envio é incerto.
function conferirEstadoParaGerar(pedido, n) {
  if (pedido.estado === 'pronto') falha('IA_PAGA_PEDIDO_USADO', { pedido: n, arquivo: pedido.arquivo });
  if (pedido.estado === 'enviando') falha('IA_PAGA_ENVIO_INCERTO', { pedido: n, plataforma: pedido.plataforma });
  if (pedido.estado === 'falhou') falha('IA_PAGA_FALHOU', { pedido: n, motivo: (pedido.falha && pedido.falha.motivo) || '', detalhe: (pedido.falha && pedido.falha.detalhe) || '' });
  if (pedido.estado !== 'orcado' && pedido.estado !== 'enviado') falha('IA_PAGA_PEDIDO_USADO', { pedido: n, estado: pedido.estado });
}

// Envio do pedido orçado (quem chama já segura a trava e releu o pedido). Devolve o pedido "enviado".
async function enviarPedido(projeto, pedido, { n, texto, chave, adaptador, fetchar, agora }) {
  if (agora() > Date.parse(pedido.vale_ate)) falha('IA_PAGA_PEDIDO_VENCIDO', { pedido: n, vale_ate: pedido.vale_ate });
  // O pedido é refeito do catálogo: o que vai para a plataforma e o custo são os do orçamento.
  const m = montarPedido({ idPlataforma: pedido.plataforma, tipo: pedido.tipo, idModelo: pedido.modelo, descricao: pedido.descricao, duracao: pedido.duracao });
  if (m.prompt !== pedido.texto_enviado || m.custo.usd !== pedido.custo.usd) falha('IA_PAGA_PEDIDO_MUDOU', { pedido: n });
  const ocupado = midiaComONome(projeto, n);
  if (ocupado) falha('ARGUMENTO_INVALIDO', { argumento: '--nome', valor: n, opcoes: [`orçar com outro nome: a pasta midia já tem ${ocupado}`] });
  // Grava as palavras do aluno antes de enviar: o registro do OK existe mesmo se a internet cair.
  const atual = salvarPedido(projeto, { ...pedido, estado: 'enviando', resposta: { texto, quando: new Date(agora()).toISOString() } });
  let envio;
  try {
    envio = await adaptador.enviar({ fetchar, chave, modelo: m.modelo, corpo: m.corpo, tipo: m.tipo });
  } catch (erro) {
    if (erro instanceof KitErro && RECUSAS_CLARAS.includes(erro.codigo)) {
      salvarPedido(projeto, { ...atual, estado: 'orcado' });
      throw erro;
    }
    const detalhe = erro instanceof KitErro ? String((erro.dados && erro.dados.detalhe) || '') : esconder(erro && erro.message, chave);
    falha('IA_PAGA_ENVIO_INCERTO', { pedido: n, plataforma: pedido.plataforma, detalhe });
  }
  return salvarPedido(projeto, { ...atual, estado: 'enviado', envio: { ...envio, enviado_em: new Date(agora()).toISOString() } });
}

// Resposta definitiva de que o pedido não tem resultado: a plataforma achou o pedido e disse que
// ele não deu certo (não achado, erro do modelo). Outro 4xx (quem fica no meio do caminho, como um
// proxy) não prova nada: o pedido continua "enviado".
const SEM_RESULTADO_DE_VEZ = Object.freeze([404, 410, 422]);

// Acompanha até a plataforma terminar. Só uma falha explícita dela vira "falhou"; resposta estranha
// (vazia, sem situação conhecida, sem arquivo) para com erro e o pedido continua "enviado", para o
// próximo gerar só acompanhar, sem pagar de novo.
async function acompanharAteOFim(projeto, atual, { n, chave, adaptador, fetchar, esperar, agora, acompanhamento }) {
  const inicio = agora();
  let r;
  try {
    for (;;) {
      r = await adaptador.acompanhar({ fetchar, chave, envio: atual.envio, tipo: atual.tipo });
      if (r.estado !== 'esperando') break;
      if (agora() - inicio > acompanhamento.limiteMs[atual.tipo]) falha('IA_PAGA_DEMOROU', { pedido: n });
      await esperar(acompanhamento.intervaloMs);
    }
  } catch (erro) {
    if (!(erro instanceof KitErro) || erro.codigo !== 'IA_PAGA_PEDIDO_RECUSADO') throw erro;
    const status = erro.dados ? erro.dados.status : null;
    const detalhe = String((erro.dados && erro.dados.detalhe) || '');
    if (!SEM_RESULTADO_DE_VEZ.includes(status)) falha('IA_PAGA_RESULTADO_ESTRANHO', { status, detalhe });
    salvarPedido(projeto, { ...atual, estado: 'falhou', falha: { motivo: 'resultado_recusado', detalhe, quando: new Date(agora()).toISOString() } });
    throw erro;
  }
  if (r.estado === 'falhou') {
    salvarPedido(projeto, { ...atual, estado: 'falhou', falha: { motivo: r.motivo || '', detalhe: esconder(r.detalhe, chave), quando: new Date(agora()).toISOString() } });
    falhaDaGeracao(r);
  }
  return r;
}

// Baixa e põe o resultado na pasta midia. Tudo é feito com nomes provisórios dentro de ia-paga/ e
// só vai para midia/ quando deu certo: uma falha no meio não deixa arquivo pela metade nem um
// <nome>-2 na próxima tentativa.
async function importarResultado(projeto, atual, r, { n, fetchar, deps }) {
  const { bytes, tipoConteudo } = await baixarArquivo(fetchar, r.midia.url, atual.tipo, r.midia.tipo_conteudo);
  const pastaMidia = projeto.arq(MIDIA.pasta);
  const provisorios = [];
  const provisorio = (sufixo) => {
    const arq = projeto.arq(PASTA_DOS_PEDIDOS, `${n}-${sufixo}`);
    provisorios.push(arq);
    return arq;
  };
  try {
    if (atual.tipo === 'imagem') {
      const ext = extensaoDaImagem(tipoConteudo);
      const tmp = provisorio(`baixando${ext}`);
      fs.writeFileSync(tmp, bytes);
      fs.mkdirSync(pastaMidia, { recursive: true });
      const livre = nomeLivreNaMidia(projeto, n);
      fs.renameSync(tmp, path.join(pastaMidia, `${livre}${ext}`));
      return { imagem: `${MIDIA.pasta}/${livre}${ext}` };
    }
    const original = projeto.arq(PASTA_DOS_PEDIDOS, `${n}-original.mp4`);
    fs.writeFileSync(original, bytes);
    const tmpVideo = provisorio('preparando.mp4');
    const tmpQuadro = provisorio('preparando.jpg');
    const prepararVideo = deps.prepararVideo || (await import('./video.mjs')).prepararVideo;
    await prepararVideo(original, tmpVideo, tmpQuadro);
    fs.mkdirSync(pastaMidia, { recursive: true });
    const livre = nomeLivreNaMidia(projeto, n);
    fs.renameSync(tmpVideo, path.join(pastaMidia, `${livre}.mp4`));
    fs.renameSync(tmpQuadro, path.join(pastaMidia, `${livre}.jpg`));
    return { video: `${MIDIA.pasta}/${livre}.mp4`, imagem: `${MIDIA.pasta}/${livre}.jpg` };
  } finally {
    for (const arq of provisorios) fs.rmSync(arq, { force: true });
  }
}

// Passo 2: geração. Só com a plataforma ligada, a chave no computador, o pedido orçado e válido e
// as palavras do aluno. deps: { fetchar, esperar, prepararVideo, agora, acompanhamento } (os testes
// trocam a internet por uma simulada).
export async function gerar(projeto, { pasta, nome, resposta }, deps = {}) {
  const fetchar = deps.fetchar || globalThis.fetch;
  const esperar = deps.esperar || esperarPadrao;
  const agora = deps.agora || Date.now;
  const acompanhamento = deps.acompanhamento || ACOMPANHAMENTO;
  const n = nomeDoPedido(nome);
  const pedido = lerPedido(projeto, n);
  const config = lerConfig(pasta);
  if (!estaLigada(config, pedido.plataforma)) {
    // Desligada com um pedido já pago esperando para baixar: o aviso diz isso.
    falha('IA_PAGA_DESLIGADA', { plataforma: pedido.plataforma, pedido: n, ja_pago: pedido.estado === 'enviado' });
  }
  // "enviando" depende de quem segura a trava: confere depois de tentar pegar a trava.
  if (pedido.estado !== 'enviando') conferirEstadoParaGerar(pedido, n);
  const texto = textoDoAluno(resposta);
  if (!texto) falha('IA_PAGA_SEM_RESPOSTA', { pedido: n });
  const chave = lerChave(pasta, pedido.plataforma);
  if (!chave) falha('IA_PAGA_SEM_CHAVE', { plataforma: pedido.plataforma });
  const adaptador = ADAPTADORES[pedido.plataforma];

  const soltar = travarPedido(projeto, n);
  try {
    // Relido com a trava: outro gerar ou orcar pode ter mudado o pedido enquanto este começava.
    let atual = lerPedido(projeto, n);
    conferirEstadoParaGerar(atual, n);
    if (atual.estado === 'orcado') atual = await enviarPedido(projeto, atual, { n, texto, chave, adaptador, fetchar, agora });
    // Daqui em diante o pedido já foi aceito (e pode ter sido cobrado): nada de refazer o pedido.
    const r = await acompanharAteOFim(projeto, atual, { n, chave, adaptador, fetchar, esperar, agora, acompanhamento });
    const arquivos = await importarResultado(projeto, atual, r, { n, fetchar, deps });
    return salvarPedido(projeto, { ...atual, estado: 'pronto', arquivo: arquivos, pronto_em: new Date(agora()).toISOString() });
  } finally {
    soltar();
  }
}

// Pedidos já pagos que ainda não baixaram (ou de envio incerto), em todos os projetos, de uma
// plataforma. Desligar ou esquecer a chave com um deles pendente avisa o aluno.
export function pedidosPendentes(pastaProjetos, idPlataforma) {
  if (!fs.existsSync(pastaProjetos)) return [];
  const achados = [];
  for (const projeto of fs.readdirSync(pastaProjetos, { withFileTypes: true })) {
    if (!projeto.isDirectory()) continue;
    const pastaPedidos = path.join(pastaProjetos, projeto.name, PASTA_DOS_PEDIDOS);
    if (!fs.existsSync(pastaPedidos)) continue;
    for (const arq of fs.readdirSync(pastaPedidos)) {
      if (path.extname(arq) !== '.json') continue;
      // Lido sem parar no primeiro arquivo estragado: desligar sempre funciona, e o estragado
      // aparece na lista para o aluno saber.
      let p;
      try {
        p = JSON.parse(fs.readFileSync(path.join(pastaPedidos, arq), 'utf8'));
      } catch (erro) {
        achados.push({ projeto: projeto.name, pedido: path.basename(arq, '.json'), estado: 'ilegivel', detalhe: String(erro && erro.message) });
        continue;
      }
      if (p && p.plataforma === idPlataforma && (p.estado === 'enviado' || p.estado === 'enviando')) {
        achados.push({ projeto: projeto.name, pedido: p.nome, estado: p.estado });
      }
    }
  }
  return achados;
}

// Confere a chave sem gastar nada (só lê o preço ou o plano da conta).
export async function conferirChave({ pasta, idPlataforma }, deps = {}) {
  const fetchar = deps.fetchar || globalThis.fetch;
  if (!plataforma(idPlataforma)) falha('ARGUMENTO_INVALIDO', { argumento: '--plataforma', valor: String(idPlataforma), opcoes: Object.keys(ADAPTADORES) });
  if (!estaLigada(lerConfig(pasta), idPlataforma)) falha('IA_PAGA_DESLIGADA', { plataforma: idPlataforma });
  const chave = lerChave(pasta, idPlataforma);
  if (!chave) falha('IA_PAGA_SEM_CHAVE', { plataforma: idPlataforma });
  const ids = Object.values(plataforma(idPlataforma).modelos).flat().map((mo) => mo.id);
  return ADAPTADORES[idPlataforma].conferir({ fetchar, chave, ids });
}

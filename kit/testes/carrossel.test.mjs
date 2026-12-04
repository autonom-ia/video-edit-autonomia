// Carrossel (Issue #39): conferência do texto, cores que se leem em qualquer marca, o que o avaliador
// recebe e o que trava a entrega. O desenho de verdade é provado no conferir-kit, com o navegador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KIT, RAIZ, PASTAS } from '../scripts/lib/caminhos.mjs';
import { conferirCarrossel, conferirCapas, textoAlternativo, origens, digitalDoCarrossel, linhasDoResumo } from '../scripts/lib/carrossel.mjs';
import { coresDoSlide, paginaDoSlide } from '../scripts/lib/slides.mjs';
import { checarMarcaDoCarrossel } from '../scripts/comandos/carrossel.mjs';
import { contraste } from '../scripts/lib/cores.mjs';
import { CARROSSEL, SLIDES, SLIDES_OBRIGATORIOS, AVALIACAO } from '../scripts/lib/regras.mjs';
import { estadoNovo, GATES } from '../scripts/lib/projeto.mjs';
import { aplicarGate, registrarAvaliacao, conferirEntregaDoCarrossel } from '../scripts/lib/decisoes.mjs';
import { reguaDoPacote } from '../scripts/lib/pacote.mjs';
import { guiasDoPacote } from '../scripts/comandos/pacote-revisor.mjs';
import { validarCom } from '../scripts/lib/validar.mjs';

const lerJson = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const exemplo = () => lerJson(KIT, 'esquemas', 'exemplos', 'carrossel.json');
const marca = lerJson(KIT, 'marca-exemplo', 'marca.json');
const briefing = lerJson(KIT, 'marca-exemplo', 'briefing.json');
const problemasDe = (dados, pasta = os.tmpdir()) => conferirCarrossel(dados, pasta).problemas.map((p) => `${p.slide}: ${p.problema}`);
const umCom = (slide, legenda = 'Salva.') => ({ versao: 1, tema: 'claro', legenda, slides: [{ tipo: 'capa', titulo: 'Capa' }, slide, { tipo: 'cta', titulo: 'Salva.' }] });
const temUm = (lista, trecho) => assert.ok(lista.some((p) => p.includes(trecho)), `esperava "${trecho}" em ${JSON.stringify(lista)}`);

function comPasta(fn) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-teste-'));
  try {
    return fn(pasta);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('o carrossel de exemplo passa na conferência e na marca, sem aviso', () => {
  const r = conferirCarrossel(exemplo(), os.tmpdir());
  assert.deepEqual(r, { problemas: [], avisos: [] });
  assert.deepEqual(checarMarcaDoCarrossel(exemplo(), { marca, pasta: os.tmpdir(), briefing }), []);
});

test('cada molde, preenchido, vira um carrossel válido; em branco, reprova', () => {
  const pasta = path.join(RAIZ, 'modelos', 'carrossel');
  const moldes = fs.readdirSync(pasta).sort();
  assert.deepEqual(moldes, ['lista-para-salvar.json', 'nao-responda-isso.json', 'passo-a-passo.json']);
  const encher = (v) => {
    if (typeof v === 'string') return v.includes('{{') ? 'texto' : v;
    if (Array.isArray(v)) return v.map(encher);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encher(x)]));
    return v;
  };
  for (const nome of moldes) {
    const molde = lerJson(pasta, nome);
    assert.equal(molde.molde, nome.slice(0, -'.json'.length));
    temUm(problemasDe(molde), 'sobrou marca {{ }}');
    assert.deepEqual(problemasDe(encher(molde)), [], nome);
  }
});

test('os campos obrigatórios existem em cada tipo, e o esquema conhece todos os campos', () => {
  const doEsquema = lerJson(KIT, 'esquemas', 'carrossel.schema.json').properties.slides.items.properties;
  assert.deepEqual([...doEsquema.tipo.enum].sort(), Object.keys(SLIDES).sort());
  for (const [tipo, campos] of Object.entries(SLIDES)) {
    for (const c of SLIDES_OBRIGATORIOS[tipo]) assert.ok(c in campos, `${tipo}.${c}`);
    for (const c of Object.keys(campos)) assert.ok(c in doEsquema, `${tipo}.${c} fora do esquema`);
  }
});

test('o guia do carrossel cita todos os tipos de slide', () => {
  const guia = fs.readFileSync(path.join(RAIZ, 'guias', 'carrossel.md'), 'utf8');
  for (const tipo of Object.keys(SLIDES)) assert.ok(guia.includes(`| \`${tipo}\` |`), tipo);
});

test('número sem origem reprova; com origem passa e vai para o avaliador, não para o slide', () => {
  const s = { tipo: 'ideia', titulo: '7 de cada 10 desistem.' };
  temUm(problemasDe(umCom(s)), 'falta "origem"');
  const dados = umCom({ ...s, origem: 'caderno de pedidos' });
  assert.deepEqual(problemasDe(dados), []);
  assert.deepEqual(origens(dados), [{ slide: 2, origem: 'caderno de pedidos' }]);
  assert.ok(!paginaDoSlide(dados, 2, { marca, pasta: os.tmpdir() }).html.includes('caderno de pedidos'));
});

test('o texto para copiar precisa estar inteiro na legenda, mesmo com as quebras de linha diferentes', () => {
  const s = { tipo: 'comando', titulo: 'Peça para a IA.', comando: 'Leia a conversa.\nMe diga o motivo.' };
  temUm(problemasDe(umCom(s)), 'inteiro e igual na legenda');
  assert.deepEqual(problemasDe(umCom(s, 'Cole na IA:\n\nLeia a conversa.\n\nMe diga o motivo.\n')), []);
});

test('capa no começo, um pedido só no fim, um resumo só', () => {
  const capa = { tipo: 'capa', titulo: 'Capa' };
  const cta = { tipo: 'cta', titulo: 'Salva.' };
  const resumo = { tipo: 'resumo', titulo: 'Resumo', itens: ['um', 'dois'] };
  const com = (...slides) => problemasDe({ versao: 1, tema: 'claro', legenda: 'x', slides });
  temUm(com(cta, capa), 'o primeiro slide é a capa');
  temUm(com(capa, cta, { tipo: 'ideia', titulo: 'x' }), 'o último slide é o pedido');
  temUm(com(capa, cta, cta), 'um pedido só');
  temUm(com(capa, resumo, resumo, cta), 'só um resumo');
  temUm(com(capa, { tipo: 'resumo', titulo: 'Resumo' }, cta), 'precisa de 2 ou mais');
});

test('texto longo, campo do tipo errado e ênfase fora do título reprovam com o slide certo', () => {
  const longa = Array.from({ length: 36 }, () => 'palavra').join(' ');
  temUm(problemasDe(umCom({ tipo: 'ideia', titulo: 'Oi', texto: longa })), '2: "texto" tem 36 palavras');
  temUm(problemasDe(umCom({ tipo: 'ideia', titulo: 'Oi', palavra: 'X' })), '2: não existe "palavra"');
  temUm(problemasDe(umCom({ tipo: 'ideia', titulo: 'Oi', enfase: 'tchau' })), '2: "enfase"');
});

test('imagem: precisa existir, ter alt e ficar dentro do projeto ou da marca', () => comPasta((pasta) => {
  const s = { tipo: 'print', imagem: 'midia/a.png' };
  const p = problemasDe(umCom(s), pasta);
  temUm(p, 'não existe');
  temUm(p, 'sem "alt"');
  fs.mkdirSync(path.join(pasta, 'midia'));
  fs.writeFileSync(path.join(pasta, 'midia', 'a.png'), 'x');
  assert.deepEqual(problemasDe(umCom({ ...s, alt: 'Uma tela' }), pasta), []);
  temUm(problemasDe(umCom({ ...s, imagem: '../fora.png', alt: 'x' }), pasta), 'não existe');
  assert.ok(PASTAS.marca.endsWith('minha-marca'));
  temUm(problemasDe(umCom({ ...s, imagem: 'minha-marca/../fora.png', alt: 'x' }), pasta), 'não existe');
}));

test('slide livre: sem script, sem internet, e pode ser a capa e o último', () => comPasta((pasta) => {
  const livre = { tipo: 'livre', arquivo: 'a.html', alt: 'Um gráfico' };
  const dados = { versao: 1, tema: 'claro', legenda: 'x', slides: [livre, { tipo: 'ideia', titulo: 'x' }, livre] };
  temUm(problemasDe(dados, pasta), 'precisa ser um .html');
  fs.writeFileSync(path.join(pasta, 'a.html'), '<script>1</script><img src="https://exemplo.com/a.png">');
  temUm(problemasDe(dados, pasta), 'sem <script>');
  temUm(problemasDe(dados, pasta), 'internet');
  fs.writeFileSync(path.join(pasta, 'a.html'), '<h1>Oi</h1>');
  assert.deepEqual(problemasDe(dados, pasta), []);
}));

test('nome de app famoso no slide só com apps_reais; na legenda, só vale o que o aluno proibiu', () => {
  const checar = (dados) => checarMarcaDoCarrossel(dados, { marca, pasta: os.tmpdir(), briefing }).map((p) => `${p.slide}: ${p.problema}`);
  const dados = umCom({ tipo: 'ideia', titulo: 'Mande no WhatsApp.' }, 'Cole no ChatGPT.');
  assert.deepEqual(checar(dados), ['2: contém "WhatsApp"']);
  assert.deepEqual(checar({ ...dados, apps_reais: [{ nome: 'WhatsApp', porque: 'é onde ela atende' }] }), []);
  assert.deepEqual(checar(umCom({ tipo: 'ideia', titulo: 'Oi' }, 'Resultado garantido.')), ['legenda: contém "garantido"']);
});

test('as cores se leem em todas as paletas e temas, e até numa marca difícil', () => {
  const paletas = lerJson(KIT, 'marca', 'paletas.json').paletas.map((p) => p.cores);
  const dificeis = [
    { principal: '#FFE600', destaque: '#FFF59D', papel: '#FFFFFF', tinta: '#FFB300', fundo: '#FFEB3B' },
    { principal: '#111111', destaque: '#111111', papel: '#111111', tinta: '#111111', fundo: '#111111' },
    { principal: '#808080', destaque: '#7A7A7A', papel: '#858585', tinta: '#757575', fundo: '#808080' },
  ];
  for (const cores of [...paletas, ...dificeis]) {
    for (const tema of CARROSSEL.temas) {
      for (const ponta of [true, false]) {
        const c = coresDoSlide({ cores }, tema, ponta);
        const onde = `${JSON.stringify(cores)} ${tema}`;
        for (const t of ['texto', 'texto-2', 'texto-3']) assert.ok(contraste(c[t], c.fundo) >= CARROSSEL.contrasteMinimo, `${t} em ${onde}`);
        assert.ok(contraste(c.texto, c.caixa) >= CARROSSEL.contrasteMinimo, `caixa em ${onde}`);
        assert.ok(contraste(c['forte-texto'], c.forte) >= CARROSSEL.contrasteMinimo, `forte em ${onde}`);
        assert.ok(contraste(c['marcador-texto'], c.marcador) >= CARROSSEL.contrasteMinimo, `marcador em ${onde}`);
        assert.ok(contraste(c['forte-letra'], c.fundo) >= CARROSSEL.contrasteMinimoGrande, `forte-letra em ${onde}`);
      }
    }
  }
});

test('o texto do aluno nunca vira HTML', () => {
  const { corpo } = paginaDoSlide(umCom({ tipo: 'ideia', titulo: '<b>Oi</b> & tchau', enfase: '<b>Oi</b>' }), 2, { marca, pasta: os.tmpdir() });
  assert.ok(corpo.includes('&lt;b&gt;Oi&lt;/b&gt;</span> &amp; tchau'));
});

test('o resumo junta os pares, e o texto alternativo lê o que está escrito', () => {
  const par = (frase, curta) => ({ tipo: 'par', frase, nao: 'Ok.', sim: 'Quando?', curta });
  const resumo = { tipo: 'resumo', titulo: 'Responda assim', extra: 'Sumiu', extra_curta: 'Retome.' };
  const dados = { versao: 1, tema: 'claro', legenda: 'x', slides: [{ tipo: 'capa', titulo: 'Capa', foto: 'a.jpg', alt: 'Ana sorrindo' }, par('Agora não', 'Combine a data.'), par('Tá caro', 'Mostre opções.'), resumo, { tipo: 'cta', titulo: 'Comente', palavra: 'GUIA' }] };
  assert.deepEqual(linhasDoResumo(resumo, dados.slides).map((l) => l.titulo), ['“Agora não”', '“Tá caro”', 'Sumiu']);
  const alt = textoAlternativo(dados).split('\n');
  assert.equal(alt.length, 5);
  assert.equal(alt[0], 'Slide 1: Capa. Imagem: Ana sorrindo');
  assert.ok(alt[3].includes('3. Sumiu: Retome.'));
  assert.ok(alt[4].includes('Comente GUIA'));
});

test('capas candidatas: cada uma se confere sozinha, e mais de uma é permitido', () => {
  const base = { versao: 1, tema: 'claro', apps_reais: [], legenda: '-' };
  assert.deepEqual(conferirCapas({ ...base, slides: [{ tipo: 'capa', titulo: 'Uma' }, { tipo: 'capa', titulo: 'Outra' }] }, os.tmpdir()), []);
  assert.equal(conferirCapas({ ...base, slides: [{ tipo: 'capa' }] }, os.tmpdir())[0].slide, 1);
  assert.equal(conferirCapas({ ...base, tema: 'roxo', slides: [{ tipo: 'capa', titulo: 'Uma' }] }, os.tmpdir())[0].slide, 'capas');
});

test('a digital muda com o texto, a marca e a imagem', () => comPasta((pasta) => {
  fs.mkdirSync(path.join(pasta, 'midia'));
  const foto = path.join(pasta, 'midia', 'a.png');
  fs.writeFileSync(foto, 'x');
  const dados = umCom({ tipo: 'print', imagem: 'midia/a.png', alt: 'x' });
  const antes = digitalDoCarrossel(dados, pasta, marca);
  assert.equal(digitalDoCarrossel(dados, pasta, marca), antes);
  assert.notEqual(digitalDoCarrossel({ ...dados, legenda: 'Outra.' }, pasta, marca), antes);
  assert.notEqual(digitalDoCarrossel(dados, pasta, { ...marca, arroba: '@outro' }), antes);
  fs.writeFileSync(foto, 'y');
  assert.notEqual(digitalDoCarrossel(dados, pasta, marca), antes);
}));

test('projeto de carrossel nasce na pauta, com o gate dele, e cabe no esquema do estado', () => {
  const e = estadoNovo('p', 'P', 'C');
  assert.equal(e.etapa, 'pauta');
  assert.equal(e.gates.carrossel, null);
  assert.ok(GATES.includes('carrossel'));
  assert.equal(estadoNovo('p', 'P', 'B').etapa, 'gravacao');
  const { respostas, avaliacoes, ...resto } = e;
  const { postar_assim: fora, ...gates } = resto.gates;
  assert.deepEqual([respostas, avaliacoes, fora], [{}, [], null]);
  assert.deepEqual(validarCom('estado', { ...resto, gates }), []);
});

test('entrega: aprovação e nota precisam ser dos slides como estão agora', () => {
  const t = (min) => new Date(Date.UTC(2026, 11, 4, 10, min)).toISOString();
  const gerado = Date.parse(t(10));
  const codigo = (e) => (conferirEntregaDoCarrossel(e, gerado) || {}).codigo;
  const aprovar = (e, min) => aplicarGate(e, 'carrossel', 'aprovado', 'pode postar', t(min)).estado;
  const avaliar = (e, nota, min, extra = {}) => registrarAvaliacao(e, { tipo: 'carrossel', nota, pareceCopia: false, quando: t(min), ...extra }).estado;
  const novo = estadoNovo('p', 'P', 'C');
  assert.equal(codigo(novo), 'CARROSSEL_NAO_APROVADO');
  assert.equal(codigo(aprovar(novo, 5)), 'CARROSSEL_NAO_APROVADO');
  assert.equal(codigo(aprovar(novo, 20)), 'AVALIACAO_FALTANDO');
  assert.equal(codigo(aprovar(avaliar(novo, 9, 5), 20)), 'AVALIACAO_FALTANDO');
  assert.equal(codigo(aprovar(avaliar(novo, 9, 15), 20)), undefined);
  const baixa = aprovar(avaliar(novo, AVALIACAO.notaMinima - 1, 15), 20);
  assert.equal(codigo(baixa), 'NOTA_ABAIXO_DO_MINIMO');
  assert.equal(codigo(aplicarGate(baixa, 'postar_assim', 'sim', 'posta assim', t(21)).estado), undefined);
  const falsa = aprovar(avaliar(novo, 9.5, 15, { verdadeReprovada: true }), 20);
  assert.equal(codigo(aplicarGate(falsa, 'postar_assim', 'sim', 'posta assim', t(21)).estado), 'VERDADE_REPROVADA');
});

test('o avaliador do carrossel recebe a régua dele, sem a nota mínima e sem as regras de vídeo', () => {
  const regua = reguaDoPacote(fs.readFileSync(path.join(RAIZ, 'guias', 'regua-do-revisor.md'), 'utf8'), 'carrossel');
  assert.ok(regua.includes('### Régua de carrossel'));
  assert.ok(!regua.includes('### Régua de vídeo'));
  assert.ok(!regua.includes('8,5'));
  const pesos = regua.split('### Régua de carrossel')[1].split('## As 3')[0].split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| Critério')).map((l) => Number(l.split('|')[2].trim().split(',').join('.')));
  assert.equal(pesos.reduce((a, b) => a + b, 0), 10);
  assert.deepEqual(guiasDoPacote('carrossel').map((g) => g[1]), ['regua.md']);
  assert.ok(guiasDoPacote('video').some((g) => g[1] === 'regras.md'));
});

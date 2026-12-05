// Issue #37: tela livre atrás da pessoa (cenário), three.js na tela livre e mãos quadro a quadro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { validarCenas } from '../scripts/lib/cenas.mjs';
import { montarTelas, montarEfeitos, noQuadroDaLinha } from '../scripts/lib/composicao.mjs';
import { trechosDoRecorte } from '../scripts/lib/recorte.mjs';
import { intervaloNoAr, camadaDaTela, pedeMaos, citaThree, conferirFragmento } from '../scripts/lib/telas-livres.mjs';
import { trechosDasMaos, quadrosPorTrecho, presencaDaMao, conferirMaos } from '../scripts/lib/maos.mjs';
import { paginaDaTelaLivre } from '../scripts/comandos/telas.mjs';
import { marcadoresDoMolde } from '../scripts/comandos/montar.mjs';
import { TELA_LIVRE } from '../scripts/lib/regras.mjs';
import { daRaiz } from '../scripts/lib/caminhos.mjs';
import { lerContagem, resumoDoVideo } from '../scripts/lib/ffmpeg.mjs';
import { reguaDoPacote } from '../scripts/lib/pacote.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const KIT = path.join(AQUI, '..');

const fragmento = (id, corpo = '') => `<canvas></canvas>
<script>
window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['${id}'] = function (tl, ctx) { ${corpo} };
</script>`;

const livre = (id, campos, entra, sai) => ({ id, tipo: 'livre', campos: { arquivo: `telas-livres/${id}.html`, descricao: 'x', entrada: 'propria', ...campos }, entra, sai });

function cenasCom(telas, faixas = [0, 0]) {
  return {
    versao: 1,
    duracao_alvo_s: 10,
    titulo_gancho: { texto: 'Este Reel saiu de 3 frases' },
    cenas: [
      { id: 'c01', fala: 'Abro o Codex e colo a frase', inicio: 0, fim: 5, faixa: faixas[0], tela: null },
      { id: 'c02', fala: 'E ele monta tudo sozinho', inicio: 5, fim: 10, faixa: faixas[1], tela: null },
    ],
    telas,
  };
}

function projetoTemporario(arquivos) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-37-'));
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    fs.mkdirSync(path.dirname(path.join(pasta, rel)), { recursive: true });
    fs.writeFileSync(path.join(pasta, rel), conteudo);
  }
  return pasta;
}

const problemasDe = (dados, pasta) => validarCenas(dados, { pastaProjeto: pasta }).problemas.map((p) => p.problema);

// ---------- tabela de cenas ----------

test('tela livre aceita "camada" e "maos"; valor errado reprova com explicação', () => {
  const pasta = projetoTemporario({ 'telas-livres/t01.html': fragmento('t01'), 'telas-livres/t02.html': fragmento('t02') });
  try {
    const boa = cenasCom([livre('t01', { camada: 'atras' }, 1, 4), livre('t02', { maos: true }, 6, 8)]);
    assert.deepEqual(problemasDe(boa, pasta), []);
    const ruim = cenasCom([livre('t01', { camada: 'fundo' }, 1, 4), livre('t02', { maos: 'sim' }, 6, 8)]);
    const p = problemasDe(ruim, pasta).join(' | ');
    assert.ok(p.includes('"camada" é "frente"'), p);
    assert.ok(p.includes('"maos" é true'), p);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('tela atrás da pessoa: só com rosto cheio e sem o id de uma cena', () => {
  const pasta = projetoTemporario({ 'telas-livres/t01.html': fragmento('t01'), 'telas-livres/c01.html': fragmento('c01') });
  try {
    const dividida = cenasCom([livre('t01', { camada: 'atras' }, 6, 8)], [0, 50]);
    assert.ok(problemasDe(dividida, pasta).some((p) => p.includes('só com o rosto cheio')));
    const mesmoId = cenasCom([{ ...livre('c01', { camada: 'atras' }, 1, 4), campos: { arquivo: 'telas-livres/c01.html', descricao: 'x', camada: 'atras' } }]);
    assert.ok(problemasDe(mesmoId, pasta).some((p) => p.includes('mesmo id de uma cena')));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('mídia não aceita "camada" nem "maos"', () => {
  const dados = cenasCom([{ id: 't03', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'x', camada: 'atras' }, entra: 1, sai: 3 }]);
  assert.ok(validarCenas(dados).problemas.some((p) => p.problema.includes('só da tela livre')));
});

// ---------- tempo no ar, recorte e mãos ----------

test('tempo no ar da tela: do quadro em que aparece (4 antes do "entra") até sumir depois da saída', () => {
  const t = livre('t01', {}, 2, 5);
  const no = intervaloNoAr(t);
  assert.equal(no.inicio, Math.round((2 - 4 / 30) * 30) / 30);
  assert.equal(no.fim, Math.round((5 + TELA_LIVRE.saidaS) * 30) / 30);
  assert.equal(camadaDaTela(t), 'frente');
  assert.equal(camadaDaTela(livre('t01', { camada: 'atras' }, 2, 5)), 'atras');
  assert.equal(pedeMaos(livre('t01', { maos: true }, 2, 5)), true);
  assert.equal(pedeMaos({ id: 'x', tipo: 'midia', campos: { maos: true } }), false);
});

test('recorte: recortar (duração crua) e montar (arredondada em ms) chegam ao mesmo último quadro', () => {
  // tela atrás que passa do fim do take; a duração crua cai logo depois de um quadro
  const telas = [livre('t01', { camada: 'atras' }, 13, 14.9)];
  for (const crua of [15.0334, 15.0333, 14.99996, 10.0001, 7.9996]) {
    const arredondada = Math.round(crua * 1000) / 1000;
    const a = trechosDoRecorte([], [], telas.map((t) => ({ ...t, entra: Math.min(t.entra, crua - 2), sai: crua + 1 })), crua);
    const b = trechosDoRecorte([], [], telas.map((t) => ({ ...t, entra: Math.min(t.entra, crua - 2), sai: crua + 1 })), arredondada);
    assert.equal(a[0].fim, b[0].fim, `duração ${crua}`);
  }
  assert.equal(trechosDoRecorte([], [], telas, 15.0334)[0].fim, 15);
});

test('tela atrás no mesmo trecho de uma cena com efeito reprova', () => {
  const pasta = projetoTemporario({ 'telas-livres/t01.html': fragmento('t01') });
  try {
    const dados = cenasCom([livre('t01', { camada: 'atras' }, 6, 8)]);
    dados.cenas[1].efeito = { nome: 'revista', porque: 'anuncia o resultado como manchete de capa' };
    assert.ok(problemasDe(dados, pasta).some((p) => p.includes('o recorte da tela desfaria o efeito')), problemasDe(dados, pasta).join(' | '));
    // longe do efeito, passa
    const longe = cenasCom([livre('t01', { camada: 'atras' }, 1, 3)]);
    longe.cenas[1].efeito = { nome: 'revista', porque: 'anuncia o resultado como manchete de capa' };
    assert.equal(problemasDe(longe, pasta).some((p) => p.includes('desfaria o efeito')), false, problemasDe(longe, pasta).join(' | '));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('recorte: tela atrás entra na lista, nunca passa do último quadro do take', () => {
  const telas = [livre('t01', { camada: 'atras' }, 2, 5), livre('t02', {}, 6, 8), livre('t03', { camada: 'atras' }, 8, 9.9)];
  const lista = trechosDoRecorte([], [], telas, 10);
  assert.deepEqual(lista.map((t) => t.id), ['t01', 't03']);
  assert.equal(lista[1].fim, 10);
  assert.ok(lista[0].fim > 5);
  // sem as telas, nada muda para quem já chamava só com as cenas
  assert.deepEqual(trechosDoRecorte([], []), []);
});

test('mãos: trechos, separação por tela, presença e medida velha', () => {
  const telas = [livre('t01', { maos: true }, 1, 2), livre('t02', {}, 3, 4)];
  const trechos = trechosDasMaos(telas);
  assert.deepEqual(trechos.map((t) => t.id), ['t01']);
  const quadros = [
    { t: 0.5, maos: [] },
    { t: trechos[0].inicio, maos: [{ palma: [1, 1], tamanho: 10, angulo: 0, pontos: [] }] },
    { t: 1.5, maos: [] },
    { t: 3, maos: [] },
  ];
  const por = quadrosPorTrecho(quadros, trechos);
  assert.equal(por.t01.length, 2);
  assert.equal(presencaDaMao(por.t01), 0.5);
  assert.equal(presencaDaMao([]), 0);
  const guardado = { take: 'A', trechos: { t01: { ...trechos[0], quadros: por.t01 } } };
  assert.deepEqual(conferirMaos(guardado, 'A', telas).faltando, []);
  assert.deepEqual(conferirMaos(guardado, 'B', telas).faltando, ['t01'], 'outro take');
  assert.deepEqual(conferirMaos(guardado, 'A', [livre('t01', { maos: true }, 1.2, 2)]).faltando, ['t01'], 'tempo da tela mudou');
});

// ---------- composição e molde ----------

test('composição: tela atrás vai para o lugar atrás da pessoa, com o recorte por cima', () => {
  const telas = [livre('t01', { camada: 'atras' }, 1, 4), livre('t02', { maos: true }, 6, 8)];
  const maos = { t02: [{ t: 6, maos: [] }] };
  const r = montarTelas(cenasCom(telas), null, { livres: { t01: fragmento('t01'), t02: fragmento('t02') }, duracao: 10, recortes: { t01: {} }, maos });
  assert.ok(r.htmlAtras.includes('id="tela-t01"'));
  assert.equal(r.html.includes('id="tela-t01"'), false);
  assert.ok(r.html.includes('id="tela-t02"'));
  assert.ok(r.htmlRecortes.includes('id="rec-t01"') && r.htmlRecortes.includes('src="assets/recorte/t01.webm"'));
  const t01 = r.info.find((t) => t.id === 't01');
  const t02 = r.info.find((t) => t.id === 't02');
  assert.equal(t01.camada, 'atras');
  assert.equal(t01.recorte, '#rec-t01');
  assert.equal(t02.camada, 'frente');
  assert.deepEqual(t02.maos, maos.t02);
  // sem recorte pronto, a tela atrás não ganha vídeo (o montar reprova antes com RECORTE_FALTANDO)
  const sem = montarTelas(cenasCom(telas), null, { livres: { t01: fragmento('t01') }, duracao: 10 });
  assert.equal(sem.htmlRecortes, '');
});

test('molde: a tela atrás fica entre o take e o recorte, dentro do zoom', () => {
  const molde = fs.readFileSync(path.join(KIT, 'molde', 'reel', 'index.tpl.html'), 'utf8');
  assert.ok(marcadoresDoMolde(molde).includes('TELAS_ATRAS'));
  const take = molde.indexOf('id="take"');
  const atras = molde.indexOf('{{TELAS_ATRAS}}');
  const recortes = molde.indexOf('{{RECORTES}}');
  const fimDoZoom = molde.indexOf('<div id="ef-frentes">');
  assert.ok(take < atras && atras < recortes && recortes < fimDoZoom);
});

// ---------- three.js ----------

test('three.js vai junto com o estúdio e só entra quando a tela cita THREE', () => {
  const arquivo = daRaiz(TELA_LIVRE.three.arquivo);
  assert.ok(fs.existsSync(arquivo));
  assert.ok(fs.readFileSync(arquivo, 'utf8').startsWith('var THREE='), 'precisa expor o objeto global THREE');
  assert.equal(citaThree('new THREE.Scene()'), true);
  assert.equal(citaThree('tl.to(x, {})'), false);
  // a biblioteca tem requestAnimationFrame, mas a conferência olha só o arquivo da tela
  assert.deepEqual(conferirFragmento(fragmento('t01', 'var r = new THREE.WebGLRenderer(); ctx.desenhar(function (t) { r.render(); });'), 't01', { entradaPropria: true }), []);
});

test('foto da tela livre: traz o three.js e roda o desenho com uma mão de exemplo', () => {
  const projeto = { arq: (...p) => path.join(os.tmpdir(), ...p) };
  const tela = livre('t01', { maos: true }, 1, 3);
  const pagina = paginaDaTelaLivre(tela, fragmento('t01', 'var cena = new THREE.Scene(); ctx.desenhar(function () {});'), projeto).tela;
  assert.ok(pagina.includes('three.min.js'));
  assert.ok(pagina.includes('desenhar:') && pagina.includes('maoEm:') && pagina.includes('seguirMao:'));
  const semThree = paginaDaTelaLivre(tela, fragmento('t01'), projeto).tela;
  assert.equal(semThree.includes('three.min.js'), false);
});

// ---------- animacao.js: mão no tempo, desenho por quadro ----------

// O montar põe o maos.js antes do animacao.js (a conta das mãos fica num arquivo só).
function rodarNoNavegador(caixa) {
  vm.createContext(caixa);
  vm.runInContext(fs.readFileSync(path.join(KIT, 'molde', 'reel', 'maos.js'), 'utf8'), caixa);
  vm.runInContext(fs.readFileSync(path.join(KIT, 'molde', 'reel', 'animacao.js'), 'utf8'), caixa);
}

// Roda o animacao.js num navegador de mentira. Devolve o ctx da tela e um jeito de "ir" ao tempo t.
// moldura: a caixa da tela agora (getBoundingClientRect), com o zoom do pai ou a chegada dela; sem ela,
// a tela não está no documento e a conta usa o #root.
function animacaoComTela(tela, { take = { left: 0, top: 0, width: 1080, height: 1920 }, moldura = null } = {}) {
  const D = { duracao: 10, faixas: [], zoom: [], zoomOrigem: null, legendas: [], telas: [tela], gancho: { fim: 0 }, cta: null, efeitos: [], serie: null, ease: 'none', maosBuraco: 0.2 };
  const tl = new Proxy({}, { get: (_, nome) => (nome === 'then' ? undefined : () => tl) });
  const sets = [];
  const ouvintes = [];
  const caixa = {
    window: { addEventListener: (nome, fn) => { if (nome === 'hf-seek') ouvintes.push(fn); } },
    document: {
      getElementById: (id) => {
        if (id === 'dados-reel') return { textContent: JSON.stringify(D) };
        if (id === 'root') return { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1080, height: 1920 }) };
        if (id === 'take') return { getBoundingClientRect: () => take };
        return null;
      },
      querySelector: (sel) => (moldura && sel === tela.sel ? { offsetWidth: 1080, getBoundingClientRect: () => moldura } : null),
      querySelectorAll: () => [],
    },
    gsap: { timeline: () => tl, set: (alvo, v) => sets.push({ alvo, ...v }) },
  };
  caixa.window.document = caixa.document;
  let ctx = null;
  caixa.window.__telaLivre = { [tela.id]: (_tl, c) => { ctx = c; } };
  rodarNoNavegador(caixa);
  const ir = (t) => ouvintes.forEach((fn) => fn({ detail: { time: t } }));
  return { ctx, ir, sets };
}

const mao = (x, y, tamanho = 100, angulo = 0) => ({ palma: [x, y], tamanho, angulo, pontos: Array.from({ length: 21 }, () => [x, y - 50]) });
const telaComMaos = (quadros) => ({ id: 't01', sel: '#tela-t01', tipo: 'livre', entrada: 0, entra: 0, sai: 2, itens: [], barra: null, faixa: 0, entradaPropria: true, camada: 'frente', maos: quadros });

test('maoEm: segue a palma, interpola entre quadros e devolve null quando a mão some', () => {
  const quadros = [];
  for (let k = 0; k <= 10; k += 1) quadros.push({ t: k / 30, maos: [mao(100 + k * 30, 1500)] });
  for (let k = 11; k <= 30; k += 1) quadros.push({ t: k / 30, maos: [] });
  const { ctx } = animacaoComTela(telaComMaos(quadros));
  const a = ctx.maoEm(5 / 30);
  assert.ok(Math.abs(a.x - 250) < 1e-6, a.x);
  assert.ok(Math.abs(a.y - 1500) < 1e-6);
  const meio = ctx.maoEm(5.5 / 30);
  assert.ok(Math.abs(meio.x - 265) < 1e-6, meio.x);
  assert.equal(ctx.maoEm(0.9), null, 'mais de 0,2 s sem a mão');
  const segura = ctx.maoEm(0.9, 'maior', true);
  assert.ok(segura && Math.abs(segura.x - 385) < 30, 'segura perto do último lugar visto');
});

test('maoEm: escolhe a mão pela tela e converte com o zoom do momento', () => {
  const quadros = [{ t: 0, maos: [mao(200, 1500, 80), mao(800, 1500, 120)] }];
  const { ctx } = animacaoComTela(telaComMaos(quadros), { take: { left: -54, top: -96, width: 1188, height: 2112 } });
  assert.ok(Math.abs(ctx.maoEm(0, 'esquerda').x - (-54 + 200 * 1.1)) < 1e-6);
  assert.ok(Math.abs(ctx.maoEm(0, 'direita').x - (-54 + 800 * 1.1)) < 1e-6);
  assert.ok(Math.abs(ctx.maoEm(0).x - (-54 + 800 * 1.1)) < 1e-6, 'a maior é a mais perto da câmera');
  assert.ok(Math.abs(ctx.maoEm(0).tamanho - 132) < 1e-6);
});

test('tela atrás da pessoa: com zoom diferente de 1, a mão cai no lugar (o zoom não entra duas vezes)', () => {
  // zoom 1,1: o #take e o #telas-atras (dentro do #zoom) crescem juntos
  const comZoom = { left: -54, top: -96, width: 1188, height: 2112 };
  const quadros = [{ t: 0, maos: [mao(200, 1800, 80)] }];
  const atras = { ...telaComMaos(quadros), camada: 'atras' };
  const { ctx, ir, sets } = animacaoComTela(atras, { take: comZoom, moldura: comZoom });
  const m = ctx.maoEm(0);
  assert.ok(Math.abs(m.x - 200) < 1e-6 && Math.abs(m.y - 1800) < 1e-6, JSON.stringify(m));
  assert.ok(Math.abs(m.tamanho - 80) < 1e-6, 'o tamanho cresce com o pai, não na conta');
  const p = ctx.naTela(540, 960);
  assert.ok(Math.abs(p.x - 540) < 1e-6 && Math.abs(p.y - 960) < 1e-6 && Math.abs(p.escala - 1) < 1e-6, JSON.stringify(p));
  ctx.seguirMao('#casa');
  ir(0);
  const casa = sets.find((x) => x.alvo === '#casa');
  assert.ok(Math.abs(casa.x - 200) < 1e-6 && Math.abs(casa.y - 1800) < 1e-6, JSON.stringify(casa));
  // a mesma tela na frente (moldura sem zoom) continua levando o zoom na conta
  const frente = animacaoComTela(telaComMaos(quadros), { take: comZoom, moldura: { left: 0, top: 0, width: 1080, height: 1920 } });
  assert.ok(Math.abs(frente.ctx.maoEm(0).x - (-54 + 200 * 1.1)) < 1e-6);
  assert.ok(Math.abs(frente.ctx.maoEm(0).y - (-96 + 1800 * 1.1)) < 1e-6);
});

test('seguirMao com a chegada padrão: desconta a tela que entra de 94% e 26 px abaixo', () => {
  const quadros = [{ t: 0, maos: [mao(200, 1500, 100)] }];
  const s = 0.94;
  const chegando = { left: 540 - 540 * s, top: 960 - 960 * s + 26, width: 1080 * s, height: 1920 * s };
  const { ctx, ir, sets } = animacaoComTela({ ...telaComMaos(quadros), entradaPropria: false }, { moldura: chegando });
  ctx.seguirMao('#casa');
  ir(0);
  const casa = sets.find((x) => x.alvo === '#casa');
  // dentro da tela que está a 94%, o ponto local volta para o lugar da mão na tela
  assert.ok(Math.abs(chegando.left + casa.x * s - 200) < 1e-6, JSON.stringify(casa));
  assert.ok(Math.abs(chegando.top + casa.y * s - 1500) < 1e-6, JSON.stringify(casa));
});

test('seguirMao e desenhar: o resultado só depende do tempo (qualquer ordem de quadros)', () => {
  const quadros = [];
  for (let k = 0; k <= 30; k += 1) quadros.push({ t: k / 30, maos: k > 12 && k < 18 ? [] : [mao(100 + k * 10, 1500)] });
  const visitar = (ordem) => {
    const { ctx, ir, sets } = animacaoComTela(telaComMaos(quadros));
    const vistos = [];
    ctx.desenhar((t) => vistos.push(t));
    ctx.seguirMao('#casa');
    const por = {};
    for (const t of ordem) {
      sets.length = 0;
      ir(t);
      por[t] = sets.find((s) => s.alvo === '#casa');
    }
    return { por, vistos };
  };
  const ida = visitar([0.1, 0.5, 0.9]);
  const volta = visitar([0.9, 0.5, 0.1]);
  for (const t of [0.1, 0.5, 0.9]) assert.deepEqual(ida.por[t], volta.por[t], `t=${t}`);
  assert.ok(Math.abs(ida.por[0.1].x - 130) < 1e-6);
  assert.deepEqual(ida.vistos, [0.1, 0.5, 0.9]);
  // fora do tempo no ar da tela, o desenho não roda
  const { ctx, ir } = animacaoComTela(telaComMaos(quadros));
  const fora = [];
  ctx.desenhar((t) => fora.push(t));
  ir(5);
  assert.deepEqual(fora, []);
});

test('maoEm: com duas mãos do mesmo tamanho, segue a mesma mão (não pula para a outra)', () => {
  const quadros = [];
  for (let k = 0; k <= 20; k += 1) {
    // a da direita começa maior; depois as duas trocam de tamanho a cada quadro
    const esq = mao(200, 1500, k === 0 ? 90 : k % 2 ? 101 : 99);
    const dir = mao(800, 1500, k === 0 ? 110 : k % 2 ? 99 : 101);
    quadros.push({ t: k / 30, maos: [esq, dir] });
  }
  const { ctx } = animacaoComTela(telaComMaos(quadros));
  for (let k = 0; k <= 20; k += 1) assert.ok(Math.abs(ctx.maoEm(k / 30).x - 800) < 1e-6, `quadro ${k}`);
});

test('maoEm: a mão seguida some e outra aparece longe — o objeto não pula de mão', () => {
  const quadros = [];
  // a palma para cima (600, 1500) é vista até 0,5 s; depois só a outra mão, lá embaixo à esquerda
  for (let k = 0; k <= 15; k += 1) quadros.push({ t: k / 30, maos: [mao(600, 1500, 120)] });
  for (let k = 16; k <= 30; k += 1) quadros.push({ t: k / 30, maos: [mao(50, 1780, 90)] });
  const { ctx } = animacaoComTela(telaComMaos(quadros));
  assert.equal(ctx.maoEm(27 / 30), null, 'a outra mão não vira esta');
  const segura = ctx.maoEm(27 / 30, 'maior', true);
  assert.ok(Math.abs(segura.x - 600) < 1e-6 && Math.abs(segura.y - 1500) < 1e-6, JSON.stringify(segura));
});

test('maoEm: esquerda e direita não viram a mesma mão quando uma some', () => {
  const quadros = [];
  for (let k = 0; k <= 10; k += 1) quadros.push({ t: k / 30, maos: [mao(150, 1500), mao(600, 1580)] });
  // a da direita (palma para cima) some; só a da esquerda é vista
  for (let k = 11; k <= 30; k += 1) quadros.push({ t: k / 30, maos: [mao(160, 1510)] });
  // e depois o contrário: só a da direita
  for (let k = 31; k <= 50; k += 1) quadros.push({ t: k / 30, maos: [mao(590, 1585)] });
  const { ctx } = animacaoComTela(telaComMaos(quadros));
  assert.equal(ctx.maoEm(25 / 30, 'direita'), null);
  assert.ok(Math.abs(ctx.maoEm(25 / 30, 'esquerda').x - 160) < 1e-6);
  assert.ok(Math.abs(ctx.maoEm(25 / 30, 'direita', true).x - 600) < 1e-6, 'segura a direita onde ela estava');
  assert.equal(ctx.maoEm(45 / 30, 'esquerda'), null);
  assert.ok(Math.abs(ctx.maoEm(45 / 30, 'direita').x - 590) < 1e-6);
});

test('tela atrás que encosta numa cena de faixa dividida reprova, mesmo começando no rosto cheio', () => {
  const pasta = projetoTemporario({ 'telas-livres/t01.html': fragmento('t01') });
  try {
    const dados = cenasCom([livre('t01', { camada: 'atras' }, 3, 6)], [0, 50]);
    assert.ok(problemasDe(dados, pasta).some((p) => p.includes('do começo ao fim')));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('desenhar também roda pelo onUpdate da linha do tempo (prévia que toca sem hf-seek)', () => {
  const D = { duracao: 10, faixas: [], zoom: [], zoomOrigem: null, legendas: [], telas: [telaComMaos([])], gancho: { fim: 0 }, cta: null, efeitos: [], serie: null, ease: 'none', maosBuraco: 0.2, saidaTela: 0.36 };
  let agora = 0;
  let aoAtualizar = null;
  const tl = new Proxy({}, { get: (_, nome) => {
    if (nome === 'eventCallback') return (tipo, fn) => { if (tipo === 'onUpdate') aoAtualizar = fn; return tl; };
    if (nome === 'time') return () => agora;
    return () => tl;
  } });
  const caixa = {
    window: { addEventListener: () => {} },
    document: { getElementById: (id) => (id === 'dados-reel' ? { textContent: JSON.stringify(D) } : null), querySelector: () => null, querySelectorAll: () => [] },
    gsap: { timeline: () => tl, set: () => {} },
  };
  let ctx = null;
  caixa.window.__telaLivre = { t01: (_tl, c) => { ctx = c; } };
  rodarNoNavegador(caixa);
  const vistos = [];
  ctx.desenhar((t) => vistos.push(t));
  agora = 1.2;
  aoAtualizar();
  agora = 4;
  aoAtualizar();
  assert.deepEqual(vistos, [1.2]);
});

test('contagem de quadros: vídeo de celular com campo vazio depois do número ("255,")', () => {
  assert.equal(lerContagem('255\n'), 255);
  assert.equal(lerContagem('255,\n'), 255);
  assert.equal(lerContagem('255,,\n'), 255);
  assert.ok(Number.isNaN(lerContagem('')));
  assert.ok(Number.isNaN(lerContagem('N/A,')));
});

test('maoEm: a mesma mão achada duas vezes no quadro conta uma vez (a direita não se perde)', () => {
  const comCaixa = (x, y, w, h, tamanho) => ({ palma: [x + w / 2, y + h / 2], tamanho, angulo: 0, pontos: Array.from({ length: 21 }, (_, k) => [x + (k % 2) * w, y + (k % 3 ? h : 0)]) });
  const quadros = [
    // bandeja de 04/12, 20,37 s: duas leituras da mesma mão, caixas [670..833] e [754..908]
    { t: 0, maos: [comCaixa(670, 1357, 163, 145, 16), comCaixa(754, 1335, 154, 136, 73)] },
  ];
  for (let k = 1; k <= 30; k += 1) quadros.push({ t: k / 30, maos: [comCaixa(700 - k, 1360 + k * 3, 160, 140, 90)] });
  const { ctx } = animacaoComTela(telaComMaos(quadros));
  assert.ok(ctx.maoEm(25 / 30, 'direita'), 'a direita segue a mão');
  assert.equal(ctx.maoEm(25 / 30, 'esquerda'), null, 'não aparece uma segunda mão');
});

// ---------- take com o som mais longo que a imagem ----------

// ffprobe de um take de celular de verdade (Franquia, 04/12): 1575 quadros a 30 fps (52,5 s de
// imagem) e 52,6 s de som; a duração do arquivo é a do som.
const SONDA_SOM_MAIS_LONGO = {
  streams: [
    { codec_type: 'video', width: 1080, height: 1920, avg_frame_rate: '30/1', r_frame_rate: '30/1', duration: '52.500000', nb_frames: '1575' },
    { codec_type: 'audio', codec_name: 'aac', channels: 1, sample_rate: '48000', duration: '52.600000' },
  ],
  format: { duration: '52.600000' },
};

test('take com som mais longo: a imagem vai até 52,5 s, e o recorte da tela atrás para no último quadro', () => {
  const info = resumoDoVideo(SONDA_SOM_MAIS_LONGO);
  assert.equal(info.duracao, 52.6, 'a duração do arquivo continua a do som (mix, legenda, sons)');
  assert.equal(info.duracao_imagem, 52.5);
  // tela atrás que fica no ar até o fim do take (o caso que travava o recortar)
  const telas = [livre('m9', { camada: 'atras' }, 50.5, 52.4)];
  const [m9] = trechosDoRecorte([], [], telas, info.duracao_imagem);
  assert.equal(m9.fim, 52.5);
  assert.ok(Math.round(m9.fim * 30) <= 1575, 'nenhum quadro pedido depois do último do take');
  // com a duração do arquivo, pedia 3 quadros que o take não tem (64 de 67)
  assert.ok(trechosDoRecorte([], [], telas, info.duracao)[0].fim > 52.5);
  // cena com efeito que termina no fim do som também para no último quadro da imagem
  const cenas = [{ id: 'c09', fala: 'x', inicio: 51, fim: 52.6, faixa: 0, tela: null, efeito: { nome: 'revista', porque: 'x' } }];
  assert.equal(trechosDoRecorte(cenas, [], [], info.duracao_imagem)[0].fim, 52.5);
  // sem nb_frames (webm) vale a duração da trilha de imagem; sem as duas, a do arquivo
  const semQuadros = { ...SONDA_SOM_MAIS_LONGO, streams: [{ ...SONDA_SOM_MAIS_LONGO.streams[0], nb_frames: undefined }, SONDA_SOM_MAIS_LONGO.streams[1]] };
  assert.equal(resumoDoVideo(semQuadros).duracao_imagem, 52.5);
  const semNada = { ...SONDA_SOM_MAIS_LONGO, streams: [{ ...SONDA_SOM_MAIS_LONGO.streams[0], nb_frames: undefined, duration: undefined }] };
  assert.equal(resumoDoVideo(semNada).duracao_imagem, 52.6);
});

test('composição: o vídeo do recorte usa o trecho que o recortar cortou, não refaz a conta', () => {
  const telas = [livre('m9', { camada: 'atras' }, 50.5, 52.4)];
  const dados = { ...cenasCom(telas), cenas: [{ id: 'c01', fala: 'x', inicio: 0, fim: 52.6, faixa: 0, tela: null }] };
  const [trecho] = trechosDoRecorte([], [], telas, 52.5);
  const r = montarTelas(dados, null, { livres: { m9: fragmento('m9') }, duracao: 52.6, recortes: { m9: { pessoa: {}, inicio: trecho.inicio, fim: trecho.fim } } });
  // começa no quadro do manifesto; o arquivo acaba em 52,5 s, e o vídeo fica parado no último quadro
  // até o fim da composição (52,6 s), porque a tela continua no ar
  const inicio = Math.round(trecho.inicio * 1000) / 1000;
  assert.ok(r.htmlRecortes.includes(`data-start="${inicio}"`), r.htmlRecortes);
  assert.ok(r.htmlRecortes.includes(`data-duration="${Math.round((52.6 - trecho.inicio) * 1000) / 1000}"`), r.htmlRecortes);
  // cena com efeito: começa no manifesto e vai até o fim da cena (52,6 s)
  const cenas = [{ id: 'c09', fala: 'x', inicio: 51, fim: 52.6, faixa: 0, tela: null, efeito: { nome: 'revista', porque: 'x' } }];
  const ef = montarEfeitos({ cenas }, { recortes: { c09: { pessoa: {}, inicio: 51, fim: 52.5 } }, duracao: 52.6 });
  // no quadro inteiro da linha do tempo (Issue #51)
  const de = noQuadroDaLinha(51);
  const ate = noQuadroDaLinha(52.6);
  assert.ok(ef.htmlRecortes.includes(`data-start="${de}"`) && ef.htmlRecortes.includes(`data-duration="${Math.round((ate - de) * 10000) / 10000}"`), ef.htmlRecortes);
});

// Início e duração do vídeo de um recorte na composição (lidos pelos atributos, sem regex).
function clipeDoRecorte(html, id) {
  const tag = html.split('<video').find((t) => t.includes(`id="rec-${id}"`));
  assert.ok(tag, `sem o vídeo rec-${id} em ${html}`);
  const atributo = (nome) => Number(tag.split(`${nome}="`)[1].split('"')[0]);
  const inicio = atributo('data-start');
  return { inicio, fim: inicio + atributo('data-duration') };
}

// Quadros (no relógio de 30 fps) de de até antes de ate.
const quadrosEntre = (de, ate) => {
  const lista = [];
  for (let k = Math.ceil(de * 30 - 1e-6); k / 30 < ate - 1e-6; k += 1) lista.push(k / 30);
  return lista;
};

test('composição: tela atrás no ar até o fim do som não deixa a pessoa sumir nos últimos quadros', () => {
  // Franquia: imagem até 52,5 s, som até 52,6 s; o recortar corta até o último quadro da imagem
  const telas = [livre('zf', { camada: 'atras' }, 51, 52.6)];
  const dados = { ...cenasCom(telas), cenas: [{ id: 'c01', fala: 'x', inicio: 0, fim: 52.6, faixa: 0, tela: null }] };
  const [trecho] = trechosDoRecorte([], [], telas, 52.5);
  assert.equal(trecho.fim, 52.5);
  const r = montarTelas(dados, null, { livres: { zf: fragmento('zf') }, duracao: 52.6, recortes: { zf: { pessoa: {}, inicio: trecho.inicio, fim: trecho.fim } } });
  const clipe = clipeDoRecorte(r.htmlRecortes, 'zf');
  assert.ok(Math.abs(clipe.inicio - trecho.inicio) < 1e-3, 'o vídeo começa no quadro que o recortar cortou');
  // todo quadro da composição em que o cenário está na tela tem a pessoa por cima
  const noAr = intervaloNoAr(telas[0]);
  for (const t of quadrosEntre(noAr.inicio, Math.min(noAr.fim, 52.6))) {
    assert.ok(t >= clipe.inicio - 1e-3 && t < clipe.fim - 1e-6, `em ${t.toFixed(3)} s o cenário está no ar e o recorte já acabou (vai até ${clipe.fim})`);
  }
  assert.ok(clipe.fim <= 52.6 + 1e-6, 'o recorte não passa do fim da composição');
});

test('composição: tela atrás que sai antes do fim do take continua com o recorte do mesmo tamanho', () => {
  const telas = [livre('zm', { camada: 'atras' }, 40, 45)];
  const dados = { ...cenasCom(telas), cenas: [{ id: 'c01', fala: 'x', inicio: 0, fim: 52.6, faixa: 0, tela: null }] };
  const [trecho] = trechosDoRecorte([], [], telas, 52.5);
  const r = montarTelas(dados, null, { livres: { zm: fragmento('zm') }, duracao: 52.6, recortes: { zm: { pessoa: {}, inicio: trecho.inicio, fim: trecho.fim } } });
  const clipe = clipeDoRecorte(r.htmlRecortes, 'zm');
  assert.ok(Math.abs(clipe.inicio - trecho.inicio) < 1e-3);
  assert.ok(Math.abs(clipe.fim - trecho.fim) < 1e-3, `o recorte vai até ${clipe.fim}, o trecho até ${trecho.fim}`);
});

test('composição: cena com efeito e recorte até o fim do som não perde a pessoa nos últimos quadros', () => {
  const cenas = [{ id: 'c09', fala: 'x', inicio: 51, fim: 52.6, faixa: 0, tela: null, efeito: { nome: 'revista', porque: 'x' } }];
  const [trecho] = trechosDoRecorte(cenas, [], [], 52.5);
  assert.equal(trecho.fim, 52.5);
  const ef = montarEfeitos({ cenas }, { recortes: { c09: { pessoa: {}, inicio: trecho.inicio, fim: trecho.fim } }, duracao: 52.6 });
  const clipe = clipeDoRecorte(ef.htmlRecortes, 'c09');
  for (const t of quadrosEntre(51, 52.6)) assert.ok(t < clipe.fim - 1e-6, `em ${t.toFixed(3)} s o efeito está no ar e o recorte já acabou (vai até ${clipe.fim})`);
  assert.ok(clipe.fim <= 52.6 + 1e-6);
  // cena com efeito que acaba antes do fim da imagem: o recorte continua do tamanho da cena
  const antes = [{ ...cenas[0], inicio: 40, fim: 42 }];
  const [t2] = trechosDoRecorte(antes, [], [], 52.5);
  const ef2 = montarEfeitos({ cenas: antes }, { recortes: { c09: { pessoa: {}, inicio: t2.inicio, fim: t2.fim } }, duracao: 52.6 });
  const c2 = clipeDoRecorte(ef2.htmlRecortes, 'c09');
  assert.ok(Math.abs(c2.fim - 42) < 1e-3, `vai até ${c2.fim}`);
});

test('maoEm: uma mão sozinha primeiro, depois só a outra; esquerda e direita ficam com a dona certa', () => {
  const quadros = [];
  // a esquerda aparece sozinha até 0,5 s; depois só a direita, longe dela
  for (let k = 0; k <= 15; k += 1) quadros.push({ t: k / 30, maos: [mao(250, 1500)] });
  for (let k = 16; k <= 60; k += 1) quadros.push({ t: k / 30, maos: [mao(850, 1500)] });
  const { ctx } = animacaoComTela({ ...telaComMaos(quadros), sai: 2 });
  for (const t of [0.6, 1.0, 1.5, 1.9]) assert.ok(ctx.maoEm(t, 'direita') && Math.abs(ctx.maoEm(t, 'direita').x - 850) < 1e-6, `direita em ${t}`);
  // depois dos 0,2 s em que a esquerda ainda vale (D.maosBuraco)
  for (const t of [0.8, 1.0, 1.5, 1.9]) {
    assert.equal(ctx.maoEm(t, 'esquerda'), null, `esquerda em ${t} não vira a direita`);
    assert.equal(ctx.maoEm(t), null, `a maior (a esquerda, vista primeiro) em ${t} não pula de mão`);
    assert.ok(Math.abs(ctx.maoEm(t, 'esquerda', true).x - 250) < 1e-6, 'segura a esquerda onde ela estava');
  }
  assert.ok(Math.abs(ctx.maoEm(0.3, 'esquerda').x - 250) < 1e-6);
  assert.equal(ctx.maoEm(0.3, 'direita'), null);
});

test('maoEm: mão que volta longe de onde estava só é aceita depois de alguns quadros seguidos', () => {
  const quadros = [];
  for (let k = 0; k <= 10; k += 1) quadros.push({ t: k / 30, maos: [mao(200, 1500), mao(800, 1500)] });
  // a esquerda some; um borrão de um quadro longe dela não é a esquerda
  for (let k = 11; k <= 40; k += 1) quadros.push({ t: k / 30, maos: k === 30 ? [mao(800, 1500), mao(200, 700)] : [mao(800, 1500)] });
  // depois ela volta, bem mais para cima, e fica
  for (let k = 41; k <= 60; k += 1) quadros.push({ t: k / 30, maos: [mao(200, 700), mao(800, 1500)] });
  const { ctx } = animacaoComTela({ ...telaComMaos(quadros), sai: 2 });
  assert.equal(ctx.maoEm(30 / 30, 'esquerda'), null, 'um quadro só não leva a esquerda');
  assert.ok(Math.abs(ctx.maoEm(30 / 30, 'direita').x - 800) < 1e-6, 'a direita continua a direita');
  assert.ok(Math.abs(ctx.maoEm(50 / 30, 'esquerda').y - 700) < 1e-6, 'a esquerda volta a ser seguida');
  assert.ok(Math.abs(ctx.maoEm(50 / 30, 'direita').x - 800) < 1e-6);
});

test('seguirMao: ponto fora de 0 a 20 vale a palma e não para o desenho', () => {
  const quadros = [{ t: 0, maos: [mao(300, 1400)] }];
  const { ctx, ir, sets } = animacaoComTela(telaComMaos(quadros));
  ctx.seguirMao('#a', { ponto: 'indicador' });
  ctx.seguirMao('#b', { ponto: 21 });
  ctx.seguirMao('#c', { ponto: 8 });
  ir(0);
  const de = (alvo) => sets.find((x) => x.alvo === alvo);
  assert.deepEqual([de('#a').x, de('#a').y], [300, 1400]);
  assert.deepEqual([de('#b').x, de('#b').y], [300, 1400]);
  assert.deepEqual([de('#c').x, de('#c').y], [300, 1350]);
});

// ---------- guias ----------

test('guias: quem monta sabe dos passos novos e o avaliador olha a mão e o recorte', () => {
  const ler = (rel) => fs.readFileSync(daRaiz(rel), 'utf8').split('\r\n').join('\n');
  for (const rel of ['AGENTS.md', 'guias/regras-de-producao.md', '.claude/skills/fazer-video/SKILL.md', 'guias/tela-livre.md']) {
    const texto = ler(rel);
    for (const trecho of ['"camada": "atras"', '"maos": true', './estudio recortar', './estudio maos']) {
      assert.ok(texto.includes(trecho), `${rel} não cita ${trecho}`);
    }
  }
  const video = reguaDoPacote(ler('guias/regua-do-revisor.md'), 'video');
  assert.ok(video.includes('fica na mão dela'), 'a régua de vídeo não fala do objeto na mão');
  assert.ok(video.includes('borda de recorte'), 'a régua de vídeo não fala da borda do recorte');
});

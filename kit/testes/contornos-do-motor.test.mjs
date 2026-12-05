// Issue #51: contornos do motor que o Reel "Franquia em 5 segundos" precisou fazer por fora.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { binario } from '../scripts/lib/caminhos.mjs';
import { COR_DO_QUADRO, filtroDoQuadro, resumoDoVideo, quadrosDaImagem, sondar } from '../scripts/lib/ffmpeg.mjs';
import { noQuadroDaLinha, montarTelas, montarEfeitos, montarComposicao, SAIDA_DA_TELA_S, trechosDaSombraTopo } from '../scripts/lib/composicao.mjs';
import { trechosDoRecorte } from '../scripts/lib/recorte.mjs';
import { RITMO } from '../scripts/lib/regras.mjs';
import { partesDaTela, validarCenas } from '../scripts/lib/cenas.mjs';
import { momentos } from '../scripts/comandos/quadros.mjs';

const MENSAGENS = JSON.parse(fs.readFileSync(new URL('../mensagens.json', import.meta.url), 'utf8'));

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(AQUI, '..', 'scripts');

function arquivosMjs(pasta) {
  const lista = [];
  for (const nome of fs.readdirSync(pasta)) {
    const c = path.join(pasta, nome);
    if (fs.statSync(c).isDirectory()) lista.push(...arquivosMjs(c));
    else if (nome.endsWith('.mjs')) lista.push(c);
  }
  return lista;
}

// ---------- cor bt709 em toda extração de quadro ----------

test('quadro de vídeo: a conversão de cor bt709 vai sempre por último', () => {
  assert.ok(COR_DO_QUADRO.includes('in_color_matrix=bt709'));
  assert.equal(filtroDoQuadro(), `scale=${COR_DO_QUADRO}`);
  assert.equal(filtroDoQuadro('fps=1,scale=360:-2'), `fps=1,scale=360:-2,scale=${COR_DO_QUADRO}`);
});

// Chamadas do ffmpeg que não gravam quadro de vídeo colorido: só o canal de transparência
// (rawvideo cinza), medida sem arquivo (-f null), vídeo (com codificador), paleta do logo, zona
// segura por cima de um PNG e o fundo vazado feito da foto PNG.
const NAO_E_QUADRO_DE_VIDEO = ["'rawvideo'", "'-f', 'null'", "'-c:v'", 'palettegen', 'overlay=0:0', 'alphamerge'];

test('toda extração de quadro do kit passa pela conversão bt709', () => {
  const sem = [];
  for (const arquivo of arquivosMjs(SCRIPTS)) {
    fs.readFileSync(arquivo, 'utf8').split('\n').forEach((linha, i) => {
      const chamaFfmpeg = linha.includes('ffmpeg([') || linha.includes('ffmpegOk([');
      const tiraQuadro = linha.includes("'-frames:v'") || linha.includes(".jpg')");
      if (!chamaFfmpeg || !tiraQuadro) return;
      if (NAO_E_QUADRO_DE_VIDEO.some((marca) => linha.includes(marca))) return;
      if (!linha.includes('filtroDoQuadro(')) sem.push(`${path.relative(SCRIPTS, arquivo)}:${i + 1}`);
    });
  }
  assert.deepEqual(sem, []);
});

// Lê o pixel do meio de uma imagem (PNG ou JPG) como um leitor comum leria.
function pixelDoMeio(ff, imagem) {
  const r = spawnSync(ff, ['-v', 'error', '-i', imagem, '-vf', 'format=rgb24,crop=1:1:32:32', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' });
  assert.equal(r.status, 0, String(r.stderr));
  return [...r.stdout.subarray(0, 3)];
}

test('quadro de vídeo sai com a cor certa em PNG e em JPG, com ou sem a cor marcada no arquivo (ffmpeg de verdade)', (t) => {
  const ff = binario('ffmpeg');
  if (spawnSync(ff, ['-version']).status !== 0) {
    t.skip('ffmpeg não está neste computador');
    return;
  }
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cor-do-quadro-'));
  try {
    // Verde 0x30a050 gravado como bt709: num y4m, que não guarda a cor (como muitos vídeos), e num
    // mkv com a cor marcada (como o take). No JPG, até o arquivo marcado saía errado.
    const gerar = ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x30a050:s=64x64:d=0.2', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'];
    const clipes = {
      'clipe.y4m': ['-f', 'yuv4mpegpipe'],
      'clipe.mkv': ['-c:v', 'ffv1', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
    };
    const casos = [];
    for (const [nomeDoClipe, jeito] of Object.entries(clipes)) {
      const clipe = path.join(pasta, nomeDoClipe);
      const feito = spawnSync(ff, [...gerar, ...jeito, clipe]);
      assert.equal(feito.status, 0, String(feito.stderr));
      for (const extensao of ['png', 'jpg']) casos.push({ clipe, nome: `${nomeDoClipe} em ${extensao}`, saida: path.join(pasta, `${nomeDoClipe}.${extensao}`) });
    }
    for (const { clipe, nome, saida } of casos) {
      const r = spawnSync(ff, ['-v', 'error', '-y', '-i', clipe, '-frames:v', '1', '-vf', filtroDoQuadro(), '-q:v', '2', saida]);
      assert.equal(r.status, 0, String(r.stderr));
      const [vermelho, verde, azul] = pixelDoMeio(ff, saida);
      const longe = Math.max(Math.abs(vermelho - 0x30), Math.abs(verde - 0xa0), Math.abs(azul - 0x50));
      // Medido no ffmpeg 8 e 9: com a conversão, até 6 de diferença (arredondamento do vídeo de 8 bits);
      // sem ela, o verde sai uns 16 acima (176 no lugar de 160).
      assert.ok(longe <= 8, `${nome}: saiu rgb(${vermelho}, ${verde}, ${azul}), esperado rgb(48, 160, 80)`);
    }
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

// ---------- começo de tela e de recorte em quadro inteiro ----------

// O HyperFrames fotografa o quadro n no segundo n/30; a linha do tempo dispara o que começa até ali.
// Quadro em que um evento marcado para t aparece pela primeira vez:
const quadroQueDispara = (t) => Math.max(0, Math.ceil(t * 30 - 1e-9));

test('quadro inteiro: o tempo cai no quadro mais perto e dispara nele, nunca no seguinte', () => {
  // o arredondamento antigo (milésimo de cima) disparava um quadro depois: 9,867 é o quadro 297
  assert.equal(quadroQueDispara(Math.round((296 / 30) * 1000) / 1000), 297);
  for (let k = 0; k <= 1800; k += 1) {
    for (const desvio of [-0.016, -0.0004, 0, 0.0004, 0.016]) {
      const t = k / 30 + desvio;
      if (t < 0) continue;
      assert.equal(quadroQueDispara(noQuadroDaLinha(t)), k, `t=${t}`);
    }
    // com "depois", vai para o primeiro quadro a partir do tempo
    assert.equal(quadroQueDispara(noQuadroDaLinha(k / 30 + 0.001, { depois: true })), k + 1);
    assert.equal(quadroQueDispara(noQuadroDaLinha(k / 30, { depois: true })), k);
  }
  assert.equal(noQuadroDaLinha(0), 0);
  assert.equal(noQuadroDaLinha(-0.2), 0);
});

function cenasDeTeste(telas, cenas = null) {
  return {
    versao: 1,
    titulo_gancho: { texto: 'Gancho do vídeo' },
    cenas: cenas || [
      { id: 'c01', fala: 'Gancho do vídeo.', inicio: 0, fim: 2.6, faixa: 0, tela: null },
      { id: 'c02', fala: 'Segunda parte da fala.', inicio: 2.6, fim: 9.87, faixa: 0, tela: null },
      { id: 'c03', fala: 'Terceira parte da fala.', inicio: 9.87, fim: 14.2, faixa: 0, tela: null },
    ],
    telas,
  };
}

test('tela aparece e some em quadro inteiro, e só some depois da saída', () => {
  const dados = cenasDeTeste([
    { id: 't01', tipo: 'card', campos: { texto: 'Pronto' }, entra: 3.0111, sai: 5.4321 },
    { id: 't02', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'x' }, entra: 9.87, sai: 13.333 },
  ]);
  const r = montarTelas(dados, null, { midias: { t02: { src: 'assets/midia/g.mp4', tipo: 'video' } }, duracao: 14.2 });
  for (const t of r.info) {
    const entrada = quadroQueDispara(t.entrada);
    assert.equal(entrada, Math.round((t.entra - RITMO.antecipacaoCardS) * 30), `${t.id} aparece no quadro mais perto`);
    assert.ok(Math.abs(t.entrada - entrada / 30) < 0.001);
    assert.ok(t.some >= t.sai + SAIDA_DA_TELA_S - 0.001, `${t.id} some depois da saída de ${SAIDA_DA_TELA_S} s`);
    assert.equal(quadroQueDispara(t.some), Math.ceil((t.sai + SAIDA_DA_TELA_S) * 30 - 1e-6));
  }
  // o vídeo da mídia começa no mesmo quadro da tela
  const midia = r.info.find((t) => t.id === 't02');
  assert.ok(r.htmlMidias.includes(`data-start="${midia.entrada}"`));
});

test('efeito e recorte da pessoa começam e acabam no mesmo quadro do recorte tirado do take', () => {
  const dados = cenasDeTeste([]);
  dados.cenas[2].efeito = { nome: 'revista', porque: 'anuncia o resultado como manchete de capa' };
  const ef = montarEfeitos(dados, { recortes: { c03: { pessoa: { topo: 700, esquerda: 300, direita: 800 } } } });
  const info = ef.info[0];
  const [trecho] = trechosDoRecorte(dados.cenas);
  assert.equal(quadroQueDispara(info.inicio), Math.round(trecho.inicio * 30), 'camadas no quadro do recorte');
  assert.equal(quadroQueDispara(info.fim), Math.round(trecho.fim * 30));
  const inicio = Number(ef.htmlRecortes.split('data-start="')[1].split('"')[0]);
  const dur = Number(ef.htmlRecortes.split('data-duration="')[1].split('"')[0]);
  assert.equal(inicio, info.inicio, 'o vídeo do recorte começa junto com as camadas');
  assert.equal(quadroQueDispara(inicio + dur), Math.round(trecho.fim * 30), 'e acaba no quadro do fim da cena');
});

test('o molde esconde a tela no quadro calculado pelo estúdio', () => {
  const animacao = fs.readFileSync(path.join(AQUI, '..', 'molde', 'reel', 'animacao.js'), 'utf8');
  assert.ok(animacao.includes("{ visibility: 'hidden' }, t.some)"));
  assert.equal(animacao.includes('t.sai + 0.36'), false);
});

// ---------- corte exato no fim ----------

// O que o take do Reel "Franquia em 5 segundos" dizia: imagem de 1575 quadros (52,5 s) e som até 52,6 s.
const SONDA_DO_TAKE = {
  format: { duration: '52.600000' },
  streams: [
    { codec_type: 'video', width: 1080, height: 1920, avg_frame_rate: '30/1', r_frame_rate: '30/1', duration: '52.500000', nb_frames: '1575' },
    { codec_type: 'audio', codec_name: 'aac', channels: 2, sample_rate: '48000', duration: '52.600000' },
  ],
};
// O HyperFrames grava ceil(duração x fps) quadros.
const quadrosGravados = (duracao) => Math.ceil(duracao * 30);

test('fim do vídeo: a duração que monta é a da imagem, em quadros inteiros, não a do som', () => {
  const info = resumoDoVideo(SONDA_DO_TAKE);
  assert.equal(info.duracao, 52.6, 'a duração do arquivo é a do som');
  assert.equal(info.quadros, 1575);
  assert.equal(info.duracao_imagem, 52.5);
  // antes, montar com 52,6 gravava 3 quadros depois do fim do take
  assert.equal(quadrosGravados(info.duracao), 1578);
  const dados = cenasDeTeste([], [{ id: 'c01', fala: 'Fala inteira.', inicio: 0, fim: 52.5, faixa: 0, tela: null }]);
  const marca = { nome: 'X', cores: { tinta: '#111111' } };
  for (const quadros of [1575, 1523, 901, 1]) {
    const m = montarComposicao({ dados, transcricao: { palavras: [] }, marca, duracao: quadros / 30 });
    assert.equal(quadrosGravados(m.dadosReel.duracao), quadros, `${quadros} quadros`);
  }
});

test('quadros da imagem: declarados, ou a duração da imagem vezes o fps (WebM e MKV não declaram)', () => {
  assert.equal(quadrosDaImagem({ nb_frames: '90' }, 30, 3.1), 90);
  assert.equal(quadrosDaImagem({ duration: '2.966667' }, 30, 3.1), 89);
  assert.equal(quadrosDaImagem({}, 30, 3.0), 90, 'sem nada, a duração do arquivo');
  assert.equal(quadrosDaImagem({}, 0, 3.0), 0);
});

test('montar e mixar cortam no último quadro do vídeo', () => {
  const montar = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'montar.mjs'), 'utf8');
  const trilha = fs.readFileSync(path.join(SCRIPTS, 'lib', 'trilha.mjs'), 'utf8');
  assert.ok(montar.includes('montarComposicao({ dados, transcricao, marca, duracao: info.duracao_imagem'));
  assert.ok(trilha.includes('resumoDoVideo(await sondar(semTrilha)).duracao_imagem'));
});

test('vídeo com o som mais comprido que a imagem: o resumo conta os quadros da imagem (ffprobe de verdade)', async (t) => {
  const ff = binario('ffmpeg');
  if (spawnSync(ff, ['-version']).status !== 0 || spawnSync(binario('ffprobe'), ['-version']).status !== 0) {
    t.skip('ffmpeg ou ffprobe não está neste computador');
    return;
  }
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'fim-do-video-'));
  try {
    const arquivo = path.join(pasta, 'take.mp4');
    const feito = spawnSync(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=30:d=1', '-f', 'lavfi', '-i', 'sine=f=440:d=1.1', '-c:v', 'mpeg4', '-c:a', 'aac', arquivo]);
    assert.equal(feito.status, 0, String(feito.stderr));
    const info = resumoDoVideo(await sondar(arquivo));
    assert.equal(info.quadros, 30);
    assert.equal(info.duracao_imagem, 1);
    assert.ok(info.duracao > 1.05, `o arquivo dura ${info.duracao} s por causa do som`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

// ---------- tela livre longa dividida pelo motor ----------

test('partes da tela: até 8 s cada, iguais, sem buraco entre elas', () => {
  assert.deepEqual(partesDaTela(2, 10), [{ entra: 2, sai: 10 }], 'até 8 s fica inteira');
  assert.deepEqual(partesDaTela(0, 9.867), [{ entra: 0, sai: 4.934 }, { entra: 4.934, sai: 9.867 }]);
  for (const [entra, sai] of [[0, 50.7], [3.2, 19.5], [1, 25.01]]) {
    const partes = partesDaTela(entra, sai);
    assert.equal(partes.length, Math.ceil((sai - entra) / 8));
    assert.equal(partes[0].entra, entra);
    assert.equal(partes[partes.length - 1].sai, sai);
    partes.forEach((p, k) => {
      assert.ok(p.sai - p.entra <= 8 + 1e-6, `${entra}-${sai}: parte ${k + 1} tem ${p.sai - p.entra} s`);
      if (k) assert.equal(p.entra, partes[k - 1].sai);
    });
  }
});

test('tela livre e mídia de mais de 8 s não reprovam: o motor divide e avisa; tela do molde continua com 4 s', () => {
  const longa = cenasDeTeste([{ id: 't01', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'Gravação real da tela' }, entra: 0.5, sai: 13.9 }]);
  const r = validarCenas(longa);
  assert.deepEqual(r.problemas, []);
  const aviso = r.avisos.find((a) => a.codigo === 'TELA_DIVIDIDA');
  assert.deepEqual(aviso.dados, { tela: 't01', segundos: 13.4, partes: 2 });
  const card = cenasDeTeste([{ id: 't01', tipo: 'card', campos: { texto: 'Pronto' }, entra: 3, sai: 7.5 }]);
  assert.ok(validarCenas(card).problemas.some((p) => p.problema.includes('o máximo é 4 s')));
  assert.ok(MENSAGENS.TELA_DIVIDIDA && MENSAGENS.TELA_DIVIDIDA.acao.includes('ctx.partes'));
});

test('montar: tela longa vai em partes de quadro inteiro, da entrada à saída', () => {
  const dados = cenasDeTeste([
    { id: 't01', tipo: 'livre', campos: { arquivo: 'telas-livres/t01.html', descricao: 'x', entrada: 'propria' }, entra: 0.2, sai: 14.1 },
    { id: 't02', tipo: 'card', campos: { texto: 'Pronto' }, entra: 3, sai: 5 },
  ]);
  const r = montarTelas(dados, null, { livres: { t01: '<div></div>' }, duracao: 14.2 });
  const [longa, curta] = r.info;
  assert.equal(longa.partes.length, 2);
  assert.equal(longa.partes[0].de, longa.entrada);
  assert.equal(longa.partes[1].ate, longa.sai);
  assert.equal(longa.partes[0].ate, longa.partes[1].de);
  assert.equal(quadroQueDispara(longa.partes[1].de), Math.round(7.15 * 30), 'a segunda parte começa num quadro inteiro');
  assert.deepEqual(curta.partes, [{ de: curta.entrada, ate: curta.sai }]);
});

test('a folha de quadros fotografa o começo de cada parte da tela longa', () => {
  const dados = cenasDeTeste([{ id: 't01', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'x' }, entra: 0.5, sai: 13.9 }]);
  const rotulos = momentos(dados, 14.2, 'cenas,transicoes').map((m) => m.rotulo);
  assert.ok(rotulos.includes('t01 entra') && rotulos.includes('t01 parte 2'));
});

test('o molde passa as partes para a tela livre e mexe a mídia em cada parte', () => {
  const animacao = fs.readFileSync(path.join(AQUI, '..', 'molde', 'reel', 'animacao.js'), 'utf8');
  assert.ok(animacao.includes('partes: t.partes'));
  assert.ok(animacao.includes('t.partes.forEach'));
  const telas = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'telas.mjs'), 'utf8');
  assert.ok(telas.includes('partes:${partes}'), 'a foto da tela livre também recebe as partes');
});

// ---------- sombra do topo só com texto na tela ----------

const legenda = (inicio, fim) => ({ id: `cap-${inicio}`, inicio, fim, palavras: [] });

test('sombra do topo: só nos trechos com texto em cima do rosto', () => {
  const cenas = [{ id: 'c01', inicio: 0, fim: 6, faixa: 0 }, { id: 'c02', inicio: 6, fim: 9, faixa: 50 }, { id: 'c03', inicio: 9, fim: 12, faixa: 100 }];
  const telasInfo = [
    { id: 't1', entrada: 3.5, some: 4.4, temTexto: true },
    { id: 't2', entrada: 4.5, some: 5, temTexto: false },
  ];
  // legenda embaixo do rosto (faixa 0, y 1100): não pede a sombra do alto
  const baixa = trechosDaSombraTopo({ gancho: { fim: 2 }, telasInfo, legendas: [legenda(2.5, 2.9)], cenas, rostoY: 1100 });
  assert.deepEqual(baixa, [{ de: 0, ate: 2 }, { de: 3.5, ate: 4.4 }]);
  // legenda no alto do rosto (y 300) pede, e trechos a menos de 1,2 s viram um só
  const alta = trechosDaSombraTopo({ gancho: { fim: 2 }, telasInfo, legendas: [legenda(2.3, 2.9)], cenas, rostoY: 300 });
  assert.deepEqual(alta, [{ de: 0, ate: 4.4 }]);
  assert.deepEqual(trechosDaSombraTopo({ gancho: { fim: 2 }, telasInfo: [{ entrada: 3.1, some: 4, temTexto: true }] }), [{ de: 0, ate: 4 }]);
  // na tela dividida a legenda fica no alto do take; na faixa 100 o rosto não aparece
  assert.deepEqual(trechosDaSombraTopo({ legendas: [legenda(7, 8)], cenas }), [{ de: 7, ate: 8 }]);
  assert.deepEqual(trechosDaSombraTopo({ legendas: [legenda(10, 11)], cenas }), []);
  // série no alto
  assert.deepEqual(trechosDaSombraTopo({ serie: { itens: [{ em: 6 }], fim: 8 }, cenas }), [{ de: 6, ate: 8 }]);
});

test('tela com texto pede a sombra; mídia e tela livre sem texto escrito não', () => {
  const dados = cenasDeTeste([
    { id: 't1', tipo: 'card', campos: { texto: 'Pronto' }, entra: 3, sai: 4 },
    { id: 't2', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'x' }, entra: 5, sai: 6 },
    { id: 't3', tipo: 'livre', campos: { arquivo: 'telas-livres/t3.html', descricao: 'x' }, entra: 7, sai: 8 },
    { id: 't4', tipo: 'livre', campos: { arquivo: 'telas-livres/t4.html', descricao: 'x' }, entra: 10, sai: 11 },
  ]);
  const livres = {
    t3: '<style>#tela-t3 canvas { width: 1080px; }</style><canvas></canvas><script>window.__telaLivre = {};</script>',
    t4: '<div class="titulo">Franquia</div>',
  };
  const r = montarTelas(dados, null, { livres, midias: { t2: { src: 'assets/midia/g.mp4', tipo: 'video' } }, duracao: 14.2 });
  assert.deepEqual(r.info.map((t) => [t.id, t.temTexto]), [['t1', true], ['t2', false], ['t3', false], ['t4', true]]);
});

test('molde: a sombra do topo é uma camada própria dentro da sombra do rosto, com o mesmo degradê de antes', () => {
  for (const molde of [path.join('reel', 'index.tpl.html'), 'amostra.tpl.html']) {
    const html = fs.readFileSync(path.join(AQUI, '..', 'molde', molde), 'utf8');
    assert.ok(html.includes('<div id="sombra-rosto"><div id="sombra-topo"></div></div>'), molde);
  }
  const css = fs.readFileSync(path.join(AQUI, '..', 'molde', 'reel', 'estilo.tpl.css'), 'utf8');
  assert.ok(css.includes('#sombra-topo { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.58) 0%, rgba(0,0,0,.3) 24%, rgba(0,0,0,0) 44%); }'));
  assert.ok(css.includes('#sombra-rosto { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0) 72%, rgba(0,0,0,.34) 100%); }'));
});

// Roda o animacao.js do molde com o GSAP de verdade, num documento de mentira em que cada seletor
// vira um objeto (".tela" junta as telas). Devolve a linha do tempo e os objetos, quadro a quadro.
function rodarMolde(dadosReel) {
  const gsapJs = path.join(AQUI, '..', '..', 'node_modules', 'gsap', 'dist', 'gsap.min.js');
  if (!fs.existsSync(gsapJs)) return null;
  const alvos = {};
  const alvo = (sel) => (alvos[sel] ||= { opacity: 1, visibility: 'inherit', x: 0, y: 0, scale: 1, rotation: 0, filter: 'none', clipPath: 'none', width: '0%' });
  const caixa = vm.createContext({ console: { log() {}, warn() {} }, setTimeout, clearTimeout, getComputedStyle: () => ({}), navigator: { userAgent: '' } });
  caixa.window = caixa;
  caixa.document = {
    getElementById: (id) => (id === 'dados-reel' ? { textContent: JSON.stringify(dadosReel) } : null),
    querySelector: (sel) => alvo(sel),
    querySelectorAll: (sel) => (sel === '.tela' ? dadosReel.telas.map((t) => alvo(t.sel)) : [alvo(sel)]),
    createElement: () => ({ style: {} }),
    documentElement: { style: {} },
  };
  vm.runInContext(fs.readFileSync(gsapJs, 'utf8'), caixa);
  vm.runInContext(fs.readFileSync(path.join(AQUI, '..', 'molde', 'reel', 'animacao.js'), 'utf8'), caixa);
  return { tl: caixa.__timelines.main, alvos };
}

test('molde com o GSAP de verdade: a tela aparece e some no quadro certo, e a sombra do topo segue o texto', (t) => {
  const dados = cenasDeTeste([{ id: 't1', tipo: 'card', campos: { texto: 'Pronto' }, entra: 5.0111, sai: 7.4321 }]);
  const marca = JSON.parse(fs.readFileSync(path.join(AQUI, '..', 'marca-exemplo', 'marca.json'), 'utf8'));
  const m = montarComposicao({ dados, transcricao: { palavras: [] }, marca, duracao: 426 / 30, legendaRostoY: 1100 });
  const rodado = rodarMolde(m.dadosReel);
  if (!rodado) {
    t.skip('gsap não instalado (rode npm ci)');
    return;
  }
  const { tl, alvos } = rodado;
  const noQuadro = (k) => {
    tl.seek(k / 30);
    return { tela: alvos['#tela-t1'].visibility, sombra: alvos['#sombra-topo'].opacity };
  };
  const tela = m.dadosReel.telas[0];
  const aparece = Math.round((5.0111 - RITMO.antecipacaoCardS) * 30);
  assert.equal(noQuadro(aparece - 1).tela, 'hidden');
  assert.equal(noQuadro(aparece).tela, 'visible', 'aparece no quadro mais perto da entrada');
  const some = Math.ceil((7.4321 + SAIDA_DA_TELA_S) * 30);
  assert.equal(noQuadro(some - 1).tela, 'visible');
  assert.equal(noQuadro(some).tela, 'hidden', 'some no primeiro quadro depois da saída');
  assert.equal(tela.some, noQuadroDaLinha(7.4321 + SAIDA_DA_TELA_S, { depois: true }));
  // sombra: inteira no gancho (quadro 0) e com a tela; sem texto no meio e depois, some
  assert.equal(noQuadro(0).sombra, 1);
  assert.equal(noQuadro(aparece).sombra, 1);
  assert.equal(noQuadro(Math.round(m.gancho.fim * 30) + 30).sombra, 0, 'entre o gancho e a tela não há texto');
  assert.equal(noQuadro(some + 30).sombra, 0, 'depois da tela não há texto');
});

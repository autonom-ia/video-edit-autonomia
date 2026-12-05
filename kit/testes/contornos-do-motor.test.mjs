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
import { COR_DE_SAIDA, filtroDoQuadro, filtroDoQuadroDe, matrizDoQuadro, espacoDeCor, resumoDoVideo, quadrosDaImagem, sondar } from '../scripts/lib/ffmpeg.mjs';
import { noQuadroDaLinha, montarTelas, montarEfeitos, montarComposicao, SAIDA_DA_TELA_S, trechosDaSombraTopo, eventosDeFaixa, eventosDeZoom, livreTemTexto } from '../scripts/lib/composicao.mjs';
import { paginaDeAmostra, sombraTopoNaAmostra } from '../scripts/lib/amostra.mjs';
import { trechosDoRecorte, cenaForaDoTake } from '../scripts/lib/recorte.mjs';
import { RITMO, FAIXA } from '../scripts/lib/regras.mjs';
import { htmlDaMidia } from '../scripts/lib/telas.mjs';
import { partesDaTela, validarCenas, validarTela } from '../scripts/lib/cenas.mjs';
import { momentos } from '../scripts/comandos/quadros.mjs';
import { alinharComTake } from '../scripts/comandos/alinhar.mjs';
import { conferirDuracoes } from '../scripts/comandos/montar.mjs';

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

// ---------- cor certa em toda extração de quadro ----------

test('quadro de vídeo: a conversão de cor vai por último, com a matriz que o arquivo declara', () => {
  assert.equal(COR_DE_SAIDA, 'out_color_matrix=bt601:out_range=pc');
  assert.equal(filtroDoQuadro(), `scale=in_color_matrix=bt709:${COR_DE_SAIDA}`, 'sem declaração: bt709');
  assert.equal(filtroDoQuadro('fps=1,scale=360:-2', 'bt709'), `fps=1,scale=360:-2,scale=in_color_matrix=bt709:${COR_DE_SAIDA}`);
  // gravação de tela e vídeo SD (bt601) e HDR do celular (bt2020) não são trocados por bt709
  assert.equal(matrizDoQuadro('smpte170m'), 'bt601');
  assert.equal(matrizDoQuadro('bt470bg'), 'bt601');
  assert.equal(matrizDoQuadro('bt2020nc'), 'bt2020');
  assert.equal(matrizDoQuadro('unknown'), 'bt709');
  assert.equal(matrizDoQuadro(''), 'bt709');
});

// Chamadas do ffmpeg que não gravam quadro de vídeo colorido: só o canal de transparência
// (rawvideo cinza), medida sem arquivo (-f null), vídeo (com codificador), paleta do logo, zona
// segura por cima de um PNG e o fundo vazado feito da foto PNG.
const NAO_E_QUADRO_DE_VIDEO = ["'rawvideo'", "'-f', 'null'", "'-c:v'", 'palettegen', 'overlay=0:0', 'alphamerge'];

test('toda extração de quadro do kit passa pela conversão de cor do arquivo', () => {
  const sem = [];
  for (const arquivo of arquivosMjs(SCRIPTS)) {
    const conteudo = fs.readFileSync(arquivo, 'utf8');
    // o filtro pode ser calculado uma vez antes de um laço de quadros do mesmo arquivo
    const filtroGuardado = conteudo.includes('const filtro = await filtroDoQuadroDe(');
    conteudo.split('\n').forEach((linha, i) => {
      const chamaFfmpeg = linha.includes('ffmpeg([') || linha.includes('ffmpegOk([');
      const tiraQuadro = linha.includes("'-frames:v'") || linha.includes(".jpg')");
      if (!chamaFfmpeg || !tiraQuadro) return;
      if (NAO_E_QUADRO_DE_VIDEO.some((marca) => linha.includes(marca))) return;
      if (filtroGuardado && linha.includes("'-vf', filtro,")) return;
      if (!linha.includes('await filtroDoQuadroDe(')) sem.push(`${path.relative(SCRIPTS, arquivo)}:${i + 1}`);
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

test('quadro de vídeo sai com a cor certa em PNG e em JPG: marcado bt709, marcado bt601 ou sem marca (ffmpeg de verdade)', async (t) => {
  const ff = binario('ffmpeg');
  if (spawnSync(ff, ['-version']).status !== 0) {
    t.skip('ffmpeg não está neste computador');
    return;
  }
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cor-do-quadro-'));
  try {
    // Verde 0x30a050 gravado como bt709 num y4m, que não guarda a cor (como muitos vídeos), e num
    // mkv com a cor marcada (como o take). No JPG, até o arquivo marcado saía errado. E gravado como
    // bt601 num mkv marcado smpte170m (gravação de tela, vídeo SD, o que o midia regrava): trocar a
    // matriz dele por bt709 deixava o verde 25 abaixo.
    const gerar = (matriz) => ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x30a050:s=64x64:d=0.2', '-vf', `scale=out_color_matrix=${matriz}:out_range=tv,format=yuv420p`];
    const clipes = {
      'clipe.y4m': [...gerar('bt709'), '-f', 'yuv4mpegpipe'],
      'clipe.mkv': [...gerar('bt709'), '-c:v', 'ffv1', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
      'clipe-601.mkv': [...gerar('bt601'), '-c:v', 'ffv1', '-colorspace', 'smpte170m', '-color_primaries', 'smpte170m', '-color_trc', 'smpte170m', '-color_range', 'tv'],
    };
    const casos = [];
    for (const [nomeDoClipe, jeito] of Object.entries(clipes)) {
      const clipe = path.join(pasta, nomeDoClipe);
      const feito = spawnSync(ff, [...jeito, clipe]);
      assert.equal(feito.status, 0, String(feito.stderr));
      for (const extensao of ['png', 'jpg']) casos.push({ clipe, nome: `${nomeDoClipe} em ${extensao}`, saida: path.join(pasta, `${nomeDoClipe}.${extensao}`) });
    }
    assert.equal(await espacoDeCor(path.join(pasta, 'clipe-601.mkv')), 'smpte170m');
    for (const { clipe, nome, saida } of casos) {
      const r = spawnSync(ff, ['-v', 'error', '-y', '-i', clipe, '-frames:v', '1', '-vf', await filtroDoQuadroDe(clipe), '-q:v', '2', saida]);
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
  // a chamada também leva os gestos (#47) e as mãos (#46); o que importa aqui é a duração da imagem
  assert.ok(montar.includes('transcricao, marca, duracao: info.duracao_imagem'));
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
    // o alinhar fecha a última cena no último quadro, e o montar aceita a tela que vai até lá
    const r = alinharComTake(
      { cenas: [{ id: 'c01', fala: 'Comenta agora.', inicio: 0, fim: 1, faixa: 0, tela: 't01' }], telas: [{ id: 't01', tipo: 'frase', campos: { texto: 'Comenta' }, entra: 0, sai: 0 }] },
      { palavras: [{ texto: 'Comenta', inicio: 0.1, fim: 0.5 }, { texto: 'agora.', inicio: 0.5, fim: 0.9 }] },
      info,
    );
    assert.equal(r.cenas.cenas[0].fim, info.duracao_imagem);
    assert.deepEqual(conferirDuracoes(r.cenas.telas, info.duracao_imagem, {}).depoisDoFim, []);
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
    { id: 't1', entrada: 3.5, some: 4.4, temTexto: true, faixa: 0 },
    { id: 't2', entrada: 4.5, some: 5, temTexto: false, faixa: 0 },
  ];
  // legenda embaixo do rosto (faixa 0, y 1100): não pede a sombra do alto
  const baixa = trechosDaSombraTopo({ gancho: { fim: 2 }, telasInfo, legendas: [legenda(2.5, 2.9)], cenas, rostoY: 1100 });
  assert.deepEqual(baixa, [{ de: 0, ate: 2 }, { de: 3.5, ate: 4.4 }]);
  // legenda no alto do rosto (y 300) pede, e trechos a menos de 1,2 s viram um só
  const alta = trechosDaSombraTopo({ gancho: { fim: 2 }, telasInfo, legendas: [legenda(2.3, 2.9)], cenas, rostoY: 300 });
  assert.deepEqual(alta, [{ de: 0, ate: 4.4 }]);
  assert.deepEqual(trechosDaSombraTopo({ gancho: { fim: 2 }, telasInfo: [{ entrada: 3.1, some: 4, temTexto: true, faixa: 0 }] }), [{ de: 0, ate: 4 }]);
  // tela na faixa clara: o texto dela fica fora do rosto e não liga a sombra
  assert.deepEqual(trechosDaSombraTopo({ telasInfo: [{ entrada: 6.5, some: 8, temTexto: true, faixa: 50 }], cenas, rostoY: 1100 }), []);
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
  const camadas = {
    [path.join('reel', 'index.tpl.html')]: '<div id="sombra-rosto"><div id="sombra-topo"></div></div>',
    // a amostra não tem linha do tempo: liga ou desliga a sombra do alto pela mesma regra do vídeo
    'amostra.tpl.html': '<div id="sombra-rosto"><div id="sombra-topo" style="opacity: {{SOMBRA_TOPO}}"></div></div>',
  };
  for (const [molde, camada] of Object.entries(camadas)) {
    const html = fs.readFileSync(path.join(AQUI, '..', 'molde', molde), 'utf8');
    assert.ok(html.includes(camada), molde);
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
  // o molde também ouve o hf-seek (desenho por quadro, #37)
  caixa.addEventListener = () => {};
  vm.runInContext(fs.readFileSync(gsapJs, 'utf8'), caixa);
  // o montar põe a conta das mãos (#46) e do objeto preso (#48) antes do animacao.js
  for (const nome of ['maos.js', 'preso.js', 'animacao.js']) vm.runInContext(fs.readFileSync(path.join(AQUI, '..', 'molde', 'reel', nome), 'utf8'), caixa);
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

// ---------- achados da revisão (Issue #51) ----------

test('zoom lento numa cena que troca de faixa fora de um quadro inteiro: começa quando a costura acaba', () => {
  // 3,02 s não é quadro inteiro (90,6): a troca de faixa vai para o quadro 91
  const cenas = [
    { id: 'c01', inicio: 0, fim: 3.02, faixa: 0, zoom: 'nenhum' },
    { id: 'c02', inicio: 3.02, fim: 7, faixa: 35, zoom: 'lento' },
  ];
  const faixas = eventosDeFaixa(cenas, null, 1100);
  const troca = faixas.find((f) => f.faixa === 35);
  assert.equal(troca.t, noQuadroDaLinha(3.02));
  const zoom = eventosDeZoom(cenas, faixas);
  const lento = zoom.find((z) => z.tipo === 'lento');
  const costura = zoom.find((z) => z.tipo === 'faixa');
  assert.ok(Math.abs(lento.t - (costura.t + costura.dur)) < 0.002, `o lento começa em ${lento.t}, a costura acaba em ${costura.t + costura.dur}`);
  assert.ok(lento.dur > 3, `o lento dura ${lento.dur} s, até o fim da cena`);
  // e nenhum evento de zoom depois do lento devolve a escala antes do fim da cena
  assert.equal(zoom.filter((z) => z.t > lento.t && z.t < 7).length, 0);
  // vale para qualquer começo de cena entre dois quadros
  for (const inicio of [2.99, 3.005, 3.0166, 3.04, 9.871]) {
    const c = [{ ...cenas[0], fim: inicio }, { ...cenas[1], inicio, fim: inicio + 4 }];
    const z = eventosDeZoom(c, eventosDeFaixa(c, null, 1100)).find((e) => e.tipo === 'lento');
    assert.ok(z.dur > 3, `cena em ${inicio}: o lento dura ${z.dur} s`);
  }
});

test('tela livre que escreve o texto pelo script conta como texto; seletor, ease e posição não', () => {
  const comScript = '<div class="campo"></div><script>window.__telaLivre={t1:function(tl,ctx){var sel=ctx.sel;tl.to(sel+" .campo",{text:"Crie um roteiro de vendas",duration:1},ctx.entrada)}}</script>';
  assert.equal(livreTemTexto(comScript), true);
  const soEstilo = '<div class="a"></div><script>window.__telaLivre={t1:function(tl,ctx){tl.fromTo(ctx.sel+" .a .b",{scale:0.9,transformOrigin:"left center"},{scale:1,ease:"power2.out",backgroundColor:"#ffffff",width:"100%"},ctx.entrada)}}</script>';
  assert.equal(livreTemTexto(soEstilo), false);
  assert.equal(livreTemTexto('<div class="titulo">Franquia</div>'), true);
  assert.equal(livreTemTexto('<canvas></canvas><script>window.__telaLivre = {};</script>'), false);
});

test('amostra: a sombra do alto só aparece com texto em cima do rosto, como no vídeo', () => {
  assert.equal(sombraTopoNaAmostra({ faixa: 0, legenda: '<div class="cap">x</div>', legendaRostoY: 1100 }), false, 'só a legenda embaixo do rosto');
  assert.equal(sombraTopoNaAmostra({ faixa: 0, legenda: '<div class="cap">x</div>', legendaRostoY: 300 }), true, 'legenda no alto do rosto');
  assert.equal(sombraTopoNaAmostra({ faixa: 0, gancho: '<div>g</div>' }), true);
  assert.equal(sombraTopoNaAmostra({ faixa: 0, tela: '<div>t</div>' }), true, 'tela solta sobre o rosto');
  assert.equal(sombraTopoNaAmostra({ faixa: 50, tela: '<div>t</div>' }), false, 'tela na faixa clara');
  const marca = JSON.parse(fs.readFileSync(path.join(AQUI, '..', 'marca-exemplo', 'marca.json'), 'utf8'));
  const limpa = paginaDeAmostra({ marca, faixa: 0, legenda: '<div class="cap">x</div>', legendaRostoY: 1100 });
  assert.ok(limpa.includes('<div id="sombra-topo" style="opacity: 0">'));
  const comGancho = paginaDeAmostra({ marca, faixa: 0, gancho: '<div>g</div>', legendaRostoY: 1100 });
  assert.ok(comGancho.includes('<div id="sombra-topo" style="opacity: 1">'));
});

test('tela livre ou mídia longa que atravessa uma troca de faixa avisa', () => {
  const cenas = [
    { id: 'c01', fala: 'Gancho do vídeo.', inicio: 0, fim: 2.6, faixa: 0, tela: null },
    { id: 'c02', fala: 'Segunda parte da fala.', inicio: 2.6, fim: 9.87, faixa: 0, tela: null },
    { id: 'c03', fala: 'Terceira parte da fala.', inicio: 9.87, fim: 14.2, faixa: 50, tela: null },
  ];
  const cruza = cenasDeTeste([{ id: 't01', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'Gravação real da tela' }, entra: 3, sai: 13 }], cenas);
  const aviso = validarCenas(cruza).avisos.find((a) => a.codigo === 'TELA_CRUZA_FAIXA');
  assert.deepEqual(aviso && aviso.dados, { tela: 't01', faixas: [0, 50] });
  const dentro = cenasDeTeste([{ id: 't01', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'Gravação real da tela' }, entra: 3, sai: 9.8 }], cenas);
  assert.equal(validarCenas(dentro).avisos.some((a) => a.codigo === 'TELA_CRUZA_FAIXA'), false);
  assert.ok(MENSAGENS.TELA_CRUZA_FAIXA);
});

test('montar e recortar conferem tela e efeito contra a imagem do take, não contra o som', () => {
  const montar = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'montar.mjs'), 'utf8');
  assert.ok(montar.includes('cenaForaDoTake(dados.cenas, [], info.duracao_imagem)'));
  assert.ok(montar.includes('conferirDuracoes(dados.telas || [], info.duracao_imagem, duracaoDasMidias)'));
  const recortar = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'recortar.mjs'), 'utf8');
  assert.ok(recortar.includes('resumoDoVideo(await sondar(take)).duracao_imagem'));
});

// ---------- segunda revisão (Issue #51) ----------

// Resumo de um take de 52,5 s de imagem (1575 quadros) com o som indo até 52,6 s, como o do Reel.
const SONDA_SOM_MAIS_LONGO = {
  format: { duration: '52.600000' },
  streams: [
    { codec_type: 'video', codec_name: 'h264', width: 1080, height: 1920, avg_frame_rate: '30/1', r_frame_rate: '30/1', nb_frames: '1575', duration: '52.500000' },
    { codec_type: 'audio', codec_name: 'aac', channels: 2, sample_rate: '48000', duration: '52.600000' },
  ],
};

test('alinhar, montar e recortar usam a mesma régua: tela e efeito da última cena não reprovam com o som mais comprido', () => {
  const take = resumoDoVideo(SONDA_SOM_MAIS_LONGO);
  assert.equal(take.duracao, 52.6);
  assert.equal(take.duracao_imagem, 52.5);
  const dados = {
    cenas: [
      { id: 'c01', fala: 'Começo do vídeo inteiro.', inicio: 0, fim: 50, faixa: 0, tela: null },
      { id: 'c02', fala: 'Comenta a palavra agora.', inicio: 50, fim: 52.6, faixa: 0, tela: 't15', efeito: { nome: 'revista' } },
    ],
    telas: [{ id: 't15', tipo: 'frase', campos: { texto: 'Comenta' }, entra: 0, sai: 0 }],
  };
  const transcricao = {
    palavras: [
      { texto: 'Começo', inicio: 0.2, fim: 0.6 }, { texto: 'do', inicio: 0.6, fim: 0.8 }, { texto: 'vídeo', inicio: 0.8, fim: 1.2 }, { texto: 'inteiro.', inicio: 1.2, fim: 1.8 },
      { texto: 'Comenta', inicio: 50.1, fim: 50.6 }, { texto: 'a', inicio: 50.6, fim: 50.7 }, { texto: 'palavra', inicio: 50.7, fim: 51.3 }, { texto: 'agora.', inicio: 51.3, fim: 52.55 },
    ],
  };
  const r = alinharComTake(dados, transcricao, take);
  const ultima = r.cenas.cenas[r.cenas.cenas.length - 1];
  assert.equal(ultima.fim, 52.5, 'a última cena fecha no último quadro da imagem');
  const tela = r.cenas.telas.find((t) => t.id === 't15');
  assert.equal(tela.sai, 52.5);
  // o que o montar e o recortar conferem, com a mesma duração da imagem
  assert.deepEqual(conferirDuracoes(r.cenas.telas, take.duracao_imagem, {}).depoisDoFim, []);
  assert.equal(cenaForaDoTake(r.cenas.cenas, [], take.duracao_imagem), null);
  // e o comando alinhar passa o resumo inteiro do take, não a duração do arquivo
  const fonte = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'alinhar.mjs'), 'utf8');
  assert.ok(fonte.includes('alinharComTake(dados, transcricao, take)'));
  assert.ok(!fonte.includes('take.duracao)'));
});

test('a folha de quadros e o corte contam a duração pela imagem do vídeo', () => {
  const quadros = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'quadros.mjs'), 'utf8');
  assert.equal(quadros.split('.duracao_imagem;').length - 1, 2);
  assert.ok(!quadros.includes(').duracao;'));
  // o filtro de cor sai de um ffprobe só, fora do laço dos quadros
  const laco = quadros.indexOf('for (const [i, m] of lista.entries())');
  assert.ok(quadros.indexOf('const filtro = await filtroDoQuadroDe(video)') < laco);
  assert.equal(quadros.slice(laco).includes('await filtroDoQuadroDe('), false);
  const cortar = fs.readFileSync(path.join(SCRIPTS, 'comandos', 'cortar.mjs'), 'utf8');
  assert.ok(cortar.includes('duracao_s: r3(take.duracao_imagem)'));
});

test('tela livre que escreve uma palavra só ou um número por chave de texto conta como texto', () => {
  const comScript = (js) => `<div class="x"></div><script>${js}</script>`;
  assert.equal(livreTemTexto(comScript('tl.to(el,{text:"COBERTO"})')), true);
  assert.equal(livreTemTexto(comScript("tl.to(el, { text: { value: 'COBERTO' }, duration: 1 })")), true);
  assert.equal(livreTemTexto(comScript("tl.to(el, { scrambleText: 'SIM' })")), true);
  assert.equal(livreTemTexto(comScript("tl.to(el, { 'text': '100%' })")), true);
  assert.equal(livreTemTexto(comScript("el.textContent = 'Pronto'")), true);
  assert.equal(livreTemTexto(comScript("el.innerHTML += '<b>Sim</b>'")), true);
  // uma palavra só fora de chave de texto continua sendo estilo
  assert.equal(livreTemTexto(comScript("tl.to(el, { ease: 'power2', display: 'block', transformOrigin: 'center' })")), false);
  assert.equal(livreTemTexto(comScript("el.style.display = 'none'; if (a == 'Sim') {}")), false);
  assert.equal(livreTemTexto(comScript("tl.to(el, { text: '' })")), false);
});

test('amostra: mídia e tela livre sem texto na faixa 0 não ligam a sombra do alto, como no vídeo', () => {
  const midia = htmlDaMidia({ id: 't01', tipo: 'midia', campos: {} }, { alturaPx: 1920, src: 'file:///x.jpg' });
  assert.equal(sombraTopoNaAmostra({ faixa: 0, tela: midia }), false, 'mídia é imagem');
  const livreSem = '<div class="tela tela-livre" id="tela-t02"><canvas></canvas></div><script>(function(){var sel="#tela-t02";})();</script>';
  assert.equal(sombraTopoNaAmostra({ faixa: 0, tela: livreSem }), false, 'tela livre sem texto');
  const livreCom = '<div class="tela tela-livre" id="tela-t02"><div class="c"></div></div><script>tl.to(sel, { text: "COBERTO" })</script>';
  assert.equal(sombraTopoNaAmostra({ faixa: 0, tela: livreCom }), true, 'tela livre que escreve pelo script');
});

test('zoom da troca de faixa sai no mesmo instante da troca, em quadro inteiro', () => {
  const cenas = [
    { id: 'c01', inicio: 0, fim: 27.8333, faixa: 0, zoom: 'nenhum' },
    { id: 'c02', inicio: 27.8333, fim: 32, faixa: 35, zoom: 'lento' },
    { id: 'c03', inicio: 32, fim: 36, faixa: 50, zoom: 'nenhum' },
  ];
  const faixas = eventosDeFaixa(cenas, null, 1100);
  const zoom = eventosDeZoom(cenas, faixas);
  for (const f of faixas.filter((x) => x.d > 0 && x.faixa !== 0)) {
    assert.ok(zoom.some((z) => z.tipo === 'faixa' && z.t === f.t), `troca em ${f.t} sem zoom no mesmo instante`);
  }
  const lento = zoom.find((z) => z.tipo === 'lento');
  const costura = zoom.find((z) => z.tipo === 'faixa' && z.t === faixas[1].t);
  assert.ok(Math.abs(lento.t - (costura.t + FAIXA.transicaoS[35])) < 1e-6);
});

// ---------- revisão 5 da #51: alinhar não corta a tela longa; texto pelo que o script escreve ----------

function falaDeTeste() {
  return {
    palavras: [
      { texto: 'Primeira', inicio: 0.1, fim: 0.6 }, { texto: 'parte', inicio: 0.6, fim: 1 }, { texto: 'agora.', inicio: 1, fim: 1.5 },
      { texto: 'Segunda', inicio: 4.1, fim: 4.6 }, { texto: 'parte', inicio: 4.6, fim: 5 }, { texto: 'agora.', inicio: 5, fim: 5.5 },
      { texto: 'Terceira', inicio: 8.1, fim: 8.6 }, { texto: 'parte', inicio: 8.6, fim: 9 }, { texto: 'agora.', inicio: 9, fim: 11.9 },
    ],
  };
}

test('alinhar: tela livre e mídia ligadas às cenas ficam o tempo das cenas; só a tela do molde para em 4 s, com aviso', () => {
  const cenas = (tela) => [
    { id: 'c01', fala: 'Primeira parte agora.', inicio: 0, fim: 4, faixa: 0, tela },
    { id: 'c02', fala: 'Segunda parte agora.', inicio: 4, fim: 8, faixa: 0, tela },
    { id: 'c03', fala: 'Terceira parte agora.', inicio: 8, fim: 12, faixa: 0, tela },
  ];
  const take = { duracao: 12.05, duracao_imagem: 12 };
  const casos = [
    { id: 'cen', tipo: 'livre', campos: { arquivo: 'telas-livres/cen.html', descricao: 'cenário' }, entra: 0, sai: 1 },
    { id: 'gra', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'gravação' }, entra: 0, sai: 1 },
  ];
  for (const tela of casos) {
    const r = alinharComTake({ cenas: cenas(tela.id), telas: [tela] }, falaDeTeste(), take);
    const t = r.cenas.telas[0];
    assert.deepEqual([t.entra, t.sai], [0, 12], `${tela.tipo}: o tempo das cenas, sem corte`);
    assert.deepEqual(r.avisos, [], `${tela.tipo}: nada foi cortado`);
    // quem divide a tela de 12 s é o motor, em partes de até 8 s
    assert.equal(partesDaTela(t.entra, t.sai).length, 2);
  }
  const card = { id: 'crd', tipo: 'frase', campos: { texto: 'Pronto' }, entra: 0, sai: 1 };
  const r = alinharComTake({ cenas: cenas('crd'), telas: [card] }, falaDeTeste(), take);
  assert.deepEqual([r.cenas.telas[0].entra, r.cenas.telas[0].sai], [0, RITMO.telaMaxS]);
  const aviso = r.avisos.find((a) => a.codigo === 'TELA_CORTADA');
  assert.ok(aviso, 'o corte da tela do molde é avisado');
  assert.deepEqual(aviso.dados, { tela: 'crd', segundos: 12, maximo: RITMO.telaMaxS });
  assert.ok(MENSAGENS.TELA_CORTADA && MENSAGENS.TELA_CORTADA.acao.includes('livre'));
});

test('tela livre: valor de estilo montado no JS não é texto na tela', () => {
  const comScript = (js) => `<canvas></canvas><script>${js}</script>`;
  const estilos = [
    "G.abre = function (el, x, y, raio) { el.style.clipPath = 'circle(' + raio + 'px at ' + x + 'px ' + y + 'px)'; };",
    "tl.set(el, { background: 'radial-gradient(circle at center, #fff, #000)' }, ctx.entrada);",
    "el.style.background = 'radial-gradient(' + r + 'px at ' + x + 'px ' + y + 'px, rgba(255,200,120,.4), transparent)';",
    "tl.set(el, { fontFamily: 'Space Grotesk', filter: 'drop shadow' });",
    "var pronto = document.fonts.check('700 40px \"Space Grotesk\"') && document.fonts.check('500 30px \"Inter\"');",
    "g.font = '700 70px \"Space Grotesk\"'; g.textAlign = 'left center';",
    "el.append(img); el.style.transformOrigin = 'left center';",
  ];
  for (const js of estilos) assert.equal(livreTemTexto(comScript(js)), false, js);
});

test('tela livre: o que o script põe na tela (chave de texto, DOM, canvas) conta, literal ou não', () => {
  const comScript = (js) => `<canvas></canvas><script>${js}</script>`;
  const escreve = [
    "var f = ['Seguro', 'Vida']; f.forEach((w, i) => tl.set(el, { text: w }, i));",
    "el.textContent = palavras[i];",
    "el.innerHTML = '<b>' + nome + '</b>';",
    "g.fillText('R$ 1.890', 0, 0);",
    "g.fillText(frase, 540, 300);",
    "g.strokeText('SIM', 0, 0);",
    "el.appendChild(document.createTextNode(w));",
    "el.append('Olá');",
    "campo.placeholder = 'Digite aqui';",
  ];
  for (const js of escreve) assert.equal(livreTemTexto(comScript(js)), true, js);
  // texto que vem do CSS (content) também aparece
  assert.equal(livreTemTexto('<style>#tela-t1 .c::after { content: "Sim"; }</style><div class="c"></div>'), true);
  assert.equal(livreTemTexto('<style>#tela-t1 .c::after { content: ""; }</style><div class="c"></div>'), false);
});

// Como nas telas do Reel da #51: uma biblioteca de ajuda, igual em todas as telas, com funções que
// escrevem no canvas o texto que recebem, e o estilo montado no JS. Só a tela que chama a função
// com um texto escreve.
const BIBLIOTECA_DO_REEL = `
window.__gestos = window.__gestos || (function () {
  var G = {};
  G.fontes = function () { return document.fonts && document.fonts.check('700 40px "Space Grotesk"'); };
  G.abre = function (el, x, y, raio) { el.style.clipPath = raio >= 2300 ? 'none' : 'circle(' + Math.max(0, raio) + 'px at ' + x + 'px ' + y + 'px)'; };
  return G;
})();
(function () {
  var G = window.__gestos; if (G.relogio) return;
  G.relogio = function (g, x, y, r, cheio, texto, al) {
    g.font = '700 ' + Math.round(r * (texto.length > 3 ? 0.46 : 0.95)) + 'px "Space Grotesk"'; g.fillText(texto, 0, r * 0.05);
  };
  G.texto = function (g, s, x, y, fonte, cor, alinha) { g.font = fonte; g.fillStyle = cor; g.textAlign = alinha || 'center'; g.fillText(s, x, y); };
})();
`;
const telaDoReel = (corpo) => `<style>#tela-a1 canvas { width: 1080px; }</style><canvas></canvas><script>${BIBLIOTECA_DO_REEL}
window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['a1'] = function (tl, ctx) {
  var G = window.__gestos, g = ctx.el.querySelector('canvas').getContext('2d');
  ctx.desenhar(function (t) { G.abre(ctx.el, 540, 900, G.circ ? 10 : 0); ${corpo} });
};
</script>`;

test('tela livre: a biblioteca que escreve o texto que recebe só conta quando a tela a chama com texto', () => {
  assert.equal(livreTemTexto(telaDoReel('g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(0, 0, 1080, 1920);')), false, 'cenário: só a biblioteca');
  assert.equal(livreTemTexto(telaDoReel("G.texto(g, 'R$ 1.890', 540, 600, '700 70px \"Space Grotesk\"', '#fff');")), true, 'chama com texto');
  assert.equal(livreTemTexto(telaDoReel("G.texto(g, valor + ' mil', 540, 600, '700 70px Inter', '#fff');")), true, 'chama com texto montado');
  assert.equal(livreTemTexto(telaDoReel("G.relogio(g, 540, 600, 120, 0.5, '5s', 1);")), true, 'a função que escreve passa pelo relógio');
  assert.equal(livreTemTexto(telaDoReel("G.texto(g, '', 540, 600, '700 70px Inter', '#fff');")), false, 'texto vazio');
  // função que escreve passada adiante sem ser chamada pelo nome: não dá para seguir, conta
  assert.equal(livreTemTexto(telaDoReel('var escreve = G.texto; escreve(g, frase, 0, 0);')), true);
  assert.equal(livreTemTexto(telaDoReel('desenharCom(G.texto);')), true);
  assert.equal(livreTemTexto(telaDoReel("G.texto.call(null, g, 'Sim', 0, 0);")), true);
  // conferir se a função existe não é passar adiante
  assert.equal(livreTemTexto(telaDoReel('if (!G.texto || typeof G.relogio !== "function") return;')), false);
  // dentro de um callback sem nome, o texto vem de fora: conta
  assert.equal(livreTemTexto('<canvas></canvas><script>["A", "B"].forEach(function (w) { g.fillText(w, 0, 0); });</script>'), true);
});

test('tela livre: o campo tem_texto decide a sombra quando existe', () => {
  const dados = cenasDeTeste([
    { id: 't1', tipo: 'livre', campos: { arquivo: 'telas-livres/t1.html', descricao: 'cenário', tem_texto: false }, entra: 3, sai: 4 },
    { id: 't2', tipo: 'livre', campos: { arquivo: 'telas-livres/t2.html', descricao: 'preço' }, entra: 5, sai: 6 },
    { id: 't3', tipo: 'livre', campos: { arquivo: 'telas-livres/t3.html', descricao: 'número no canvas', tem_texto: true }, entra: 7, sai: 8 },
    { id: 't4', tipo: 'livre', campos: { arquivo: 'telas-livres/t4.html', descricao: 'cenário' }, entra: 9, sai: 10 },
  ]);
  const comTexto = telaDoReel("G.texto(g, 'R$ 1.890', 540, 600, '700 70px Inter', '#fff');");
  const semTexto = telaDoReel('g.fillRect(0, 0, 1080, 1920);');
  const livres = { t1: comTexto, t2: comTexto, t3: semTexto, t4: semTexto };
  const r = montarTelas(dados, null, { livres, duracao: 14.2 });
  assert.deepEqual(r.info.map((t) => [t.id, t.temTexto]), [['t1', false], ['t2', true], ['t3', true], ['t4', false]]);
  // o campo é sim ou não
  const torto = validarTela({ id: 't1', tipo: 'livre', campos: { arquivo: 'telas-livres/t1.html', descricao: 'x', tem_texto: 'nao' }, entra: 3, sai: 4 }, 'telas[0]');
  assert.ok(torto.some((p) => p.problema.includes('tem_texto')), JSON.stringify(torto));
  const certo = validarTela({ id: 't1', tipo: 'livre', campos: { arquivo: 'telas-livres/t1.html', descricao: 'x', tem_texto: false }, entra: 3, sai: 4 }, 'telas[0]');
  assert.ok(!certo.some((p) => p.problema.includes('tem_texto')), JSON.stringify(certo));
});

test('folha de quadros: dois momentos a menos de 0,2 s viram um só', () => {
  const dados = cenasDeTeste([{ id: 't01', tipo: 'midia', campos: { arquivo: 'midia/g.mp4', descricao: 'x' }, entra: 0, sai: 11.5 }], [
    { id: 'c01', fala: 'Um.', inicio: 0, fim: 0.1, faixa: 0, tela: 't01' },
    { id: 'c02', fala: 'Dois.', inicio: 0.1, fim: 11.96, faixa: 0, tela: 't01' },
  ]);
  const lista = momentos(dados, 12, 'cenas,transicoes');
  for (let i = 1; i < lista.length; i += 1) assert.ok(lista[i].t - lista[i - 1].t >= 0.2 - 1e-9, `${lista[i - 1].rotulo} e ${lista[i].rotulo}`);
});

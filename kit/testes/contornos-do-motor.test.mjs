// Issue #51: contornos do motor que o Reel "Franquia em 5 segundos" precisou fazer por fora.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { binario } from '../scripts/lib/caminhos.mjs';
import { COR_DO_QUADRO, filtroDoQuadro } from '../scripts/lib/ffmpeg.mjs';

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

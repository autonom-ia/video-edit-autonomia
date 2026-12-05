// Mãos quadro a quadro: medida do MediaPipe Hands (kit/py/maos.py) para a tela livre que pede
// "maos": true. O arquivo maos.json do projeto fica preso ao take (como o recorte e o rosto):
// mudou o take ou o tempo da tela, a medida está velha e o montar reprova.
// Tela com "mao_na_frente" ganha também o vídeo só da mão (gravarVideoDaMao), anotado no mesmo arquivo.
// As contas são puras; só medirMaos, autotesteDasMaos, lerMaos, gravarMaos, estadoDosVideosDaMao e
// gravarVideoDaMao tocam em arquivo.
import fs from 'node:fs';
import path from 'node:path';
import { KIT } from './caminhos.mjs';
import { ultimasLinhas } from './executar.mjs';
import { uv } from './fala.mjs';
import { lerJson, escreverJson } from './json.mjs';
import { MAOS, MAO_NA_FRENTE, MASTER, RECORTE } from './regras.mjs';
import { intervaloNoAr, pedeMaos, maoNaFrente } from './telas-livres.mjs';
import { arquivosDoTrecho, assinaturaDoTake } from './recorte.mjs';
import { ffmpegOk, contarQuadros } from './ffmpeg.mjs';
import { falha } from './saida.mjs';
import { mascarasDoTrecho } from './mao-na-frente.mjs';

const SCRIPT = path.join(KIT, 'py', 'maos.py');
const TEMPO_MAXIMO_MS = 30 * 60 * 1000;

// Trechos a medir: { id, inicio, fim } das telas livres com "maos": true, no tempo do take.
export function trechosDasMaos(telas) {
  return (telas || []).filter(pedeMaos).map((t) => ({ id: t.id, ...intervaloNoAr(t) }));
}

// Separa os quadros medidos (do vídeo inteiro) por trecho. Um quadro pode cair em dois trechos.
export function quadrosPorTrecho(quadros, trechos) {
  const porId = {};
  for (const t of trechos) {
    porId[t.id] = (quadros || []).filter((q) => q.t >= t.inicio - 1e-3 && q.t <= t.fim + 1e-3);
  }
  return porId;
}

// Fração dos quadros do trecho em que apareceu ao menos uma mão.
export function presencaDaMao(quadros) {
  if (!quadros || !quadros.length) return 0;
  return Math.round((quadros.filter((q) => (q.maos || []).length).length / quadros.length) * 100) / 100;
}

const igual = (a, b) => Math.abs(a - b) < 1e-3;

// A forma da máscara entra na marca do vídeo da mão: mudou a conta, o vídeo velho é refeito.
// A versão (MAO_NA_FRENTE.versao) sobe a cada mudança no desenho da máscara (mao-na-frente.mjs,
// maos.js) ou no filtro do ffmpeg (filtroDaMao) que os números da forma não mostram.
const FORMA_DA_MASCARA = JSON.stringify({ versao: MAO_NA_FRENTE.versao, forma: MAO_NA_FRENTE.forma, guiado: MAO_NA_FRENTE.guiado, someS: MAO_NA_FRENTE.someS, buracoS: MAOS.buracoS });

// O que fica anotado no maos.json sobre o vídeo da mão de uma tela: a mão, o recorte de onde ele
// saiu (a assinatura do arquivo) e a forma da máscara.
export function marcaDoVideoDaMao(lado, assinaturaDoRecorte) {
  return { lado, recorte: assinaturaDoRecorte, forma: FORMA_DA_MASCARA };
}

// Confere a medida guardada contra o take e as telas. Devolve { faltando: [ids], prontos: { id: quadros },
// medir: [ids], video: [ids] }.
// - medir: telas sem a medida das mãos (ou com a medida velha);
// - video: telas com "mao_na_frente" e a medida em dia, mas sem o vídeo da mão ou com ele velho
//   (outra mão, outro recorte, outra forma de máscara);
// - faltando: as duas listas juntas (o montar reprova com MAOS_FALTANDO).
// videos: { id: { recorte: assinatura do recorte da tela ou null, existe: o vídeo da mão existe } }
// (estadoDosVideosDaMao), só para as telas com "mao_na_frente".
export function conferirMaos(guardado, assinatura, telas, videos = {}) {
  const medir = [];
  const video = [];
  const prontos = {};
  for (const t of trechosDasMaos(telas)) {
    const g = guardado && guardado.take === assinatura ? (guardado.trechos || {})[t.id] : null;
    if (!g || !igual(g.inicio, t.inicio) || !igual(g.fim, t.fim) || !Array.isArray(g.quadros)) {
      medir.push(t.id);
      continue;
    }
    prontos[t.id] = g.quadros;
    const lado = maoNaFrente((telas || []).find((x) => x.id === t.id));
    if (!lado) continue;
    const v = videos[t.id] || {};
    const marca = g.mao_na_frente || {};
    const emDia = Boolean(v.existe && v.recorte) && marca.lado === lado && marca.recorte === v.recorte && marca.forma === FORMA_DA_MASCARA;
    if (!emDia) video.push(t.id);
  }
  return { faltando: [...medir, ...video], prontos, medir, video };
}

// Onde fica o vídeo só da mão de uma tela: ao lado do recorte dela.
export function arquivoDoVideoDaMao(pastaProjeto, id) {
  return path.join(pastaProjeto, RECORTE.pasta, `${id}${MAO_NA_FRENTE.sufixo}.webm`);
}

// Para o conferirMaos: a assinatura do recorte de cada tela com "mao_na_frente" e se o vídeo da mão existe.
export function estadoDosVideosDaMao(pastaProjeto, telas) {
  const estado = {};
  for (const t of (telas || []).filter(maoNaFrente)) {
    const recorte = arquivosDoTrecho(path.join(pastaProjeto, RECORTE.pasta), t.id).video;
    estado[t.id] = { recorte: fs.existsSync(recorte) ? assinaturaDoTake(recorte) : null, existe: fs.existsSync(arquivoDoVideoDaMao(pastaProjeto, t.id)) };
  }
  return estado;
}

// Grava o vídeo só da mão: o recorte da tela (a pessoa, com o contorno fino) multiplicado pela
// máscara da mão de cada quadro. Fica por cima do objeto da tela: o objeto cobre o corpo e a mão
// passa na frente. recorte: { id, inicio, fim, video } (conferirRecortes). O vídeo tem os mesmos
// quadros do recorte, um por um.
export async function gravarVideoDaMao({ recorte, quadros, lado, destino, temp }) {
  const n = Math.round((recorte.fim - recorte.inicio) * MASTER.fps);
  const { largura, altura } = MAO_NA_FRENTE;
  fs.mkdirSync(temp, { recursive: true });
  const bruto = path.join(temp, `${recorte.id}-mascara.raw`);
  const imagem = path.join(temp, `${recorte.id}-cinza.raw`);
  const parcial = `${destino}.parcial.webm`;
  try {
    // o quadro em tons de cinza, no tamanho da máscara: a borda dela encosta na borda da imagem
    await ffmpegOk(['-y', '-c:v', 'libvpx-vp9', '-i', recorte.video, '-frames:v', String(n), '-vf', `scale=${largura}:${altura}:flags=area,format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', imagem]);
    const tamanho = largura * altura;
    if (fs.statSync(imagem).size !== n * tamanho) falha('RECORTE_DESALINHADO', { detalhe: `recorte da tela ${recorte.id}: ${fs.statSync(imagem).size / tamanho} quadros, esperado ${n}` });
    const fdImagem = fs.openSync(imagem, 'r');
    try {
      const quadro = Buffer.alloc(tamanho);
      const cinza = (i) => {
        fs.readSync(fdImagem, quadro, 0, tamanho, i * tamanho);
        return quadro;
      };
      const mascaras = mascarasDoTrecho(quadros, { qual: lado, inicio: recorte.inicio, n, buraco: MAOS.buracoS, largura, altura, escala: largura / MASTER.largura, cinza });
      const fd = fs.openSync(bruto, 'w');
      try {
        for (let i = 0; i < n; i += 1) fs.writeSync(fd, mascaras.quadro(i));
      } finally {
        fs.closeSync(fd);
      }
    } finally {
      fs.closeSync(fdImagem);
    }
    await juntarMaoAoRecorte({ video: recorte.video, bruto, n, destino: parcial });
    const saiu = await contarQuadros(parcial);
    if (saiu !== n) falha('RECORTE_DESALINHADO', { detalhe: `vídeo da mão da tela ${recorte.id}: ${saiu} quadros, esperado ${n}` });
    fs.renameSync(parcial, destino);
  } finally {
    fs.rmSync(bruto, { force: true });
    fs.rmSync(imagem, { force: true });
    fs.rmSync(parcial, { force: true });
  }
  return { quadros: n };
}

// O alfa do recorte vezes a máscara crua (um quadro de mascara.largura x mascara.altura em tons de
// cinza por quadro do recorte), ampliada para o tamanho do vídeo, com a borda suave.
// As duas entradas são numeradas quadro a quadro (setpts=N): o recorte .webm guarda o tempo em
// milissegundos (0, 0,033, 0,067...) e a máscara crua viria em 1/30 exato (0, 0,0333...). Sem isso,
// o blend pegava a máscara do quadro anterior em 1 de cada 3 quadros e a borda do dedo pulava.
export function filtroDaMao({ largura = MASTER.largura, altura = MASTER.altura, fps = MASTER.fps } = {}) {
  const numerar = `settb=1/${fps},setpts=N`;
  return [
    `[0:v]${numerar},format=yuva420p,split[cor][s]`,
    '[s]alphaextract[alfa]',
    `[1:v]${numerar},scale=${largura}:${altura}:flags=bicubic,format=gray[mao]`,
    '[alfa][mao]blend=all_mode=multiply[junto]',
    '[cor][junto]alphamerge,format=yuva420p',
  ].join(';');
}

// Grava destino (.webm com transparência): o vídeo do recorte com o alfa vezes a máscara crua.
// mascara e saida têm largura e altura (o padrão é a máscara da mão e o vídeo de 1080 x 1920).
export async function juntarMaoAoRecorte({ video, bruto, n, destino, mascara = MAO_NA_FRENTE, saida = MASTER, fps = MASTER.fps }) {
  await ffmpegOk(['-y', '-c:v', 'libvpx-vp9', '-i', video, '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${mascara.largura}x${mascara.altura}`, '-r', String(fps), '-i', bruto,
    '-filter_complex', filtroDaMao({ largura: saida.largura, altura: saida.altura, fps }), '-frames:v', String(n), '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-crf', String(RECORTE.crf), '-b:v', '0', '-an', destino]);
}

export function lerMaos(pastaProjeto) {
  return lerJson(path.join(pastaProjeto, MAOS.arquivo), { take: '', trechos: {} });
}

export function gravarMaos(pastaProjeto, dados) {
  escreverJson(path.join(pastaProjeto, MAOS.arquivo), dados);
}

// Roda o detector nos trechos pedidos. Devolve { medida } ou { erro }.
export async function medirMaos(entrada, saida, trechos) {
  const args = ['--entrada', entrada, '--saida', saida];
  if (trechos && trechos.length) args.push('--trechos', trechos.map((t) => `${t.inicio}-${t.fim}`).join(','));
  const r = await uv(args, TEMPO_MAXIMO_MS, { script: SCRIPT, semInternet: true });
  if (r.codigo !== 0 || !fs.existsSync(saida)) return { erro: ultimasLinhas(r.erro || r.saida, 6) };
  return { medida: lerJson(saida) };
}

// Autoteste das contas do detector (rodado pelo conferir-kit em cada computador).
export async function autotesteDasMaos() {
  const r = await uv(['--autoteste'], TEMPO_MAXIMO_MS, { script: SCRIPT, semInternet: true });
  return r.codigo === 0 ? { ok: true } : { erro: ultimasLinhas(r.erro || r.saida, 6) };
}

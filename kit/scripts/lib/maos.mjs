// Mãos quadro a quadro: medida do MediaPipe Hands (kit/py/maos.py) para a tela livre que pede
// "maos": true. O arquivo maos.json do projeto fica preso ao take (como o recorte e o rosto):
// mudou o take ou o tempo da tela, a medida está velha e o montar reprova.
// As contas são puras; só medirMaos, autotesteDasMaos, lerMaos e gravarMaos tocam em arquivo.
import fs from 'node:fs';
import path from 'node:path';
import { KIT } from './caminhos.mjs';
import { ultimasLinhas } from './executar.mjs';
import { uv } from './fala.mjs';
import { lerJson, escreverJson } from './json.mjs';
import { MAOS } from './regras.mjs';
import { intervaloNoAr, pedeMaos } from './telas-livres.mjs';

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

// Confere a medida guardada contra o take e as telas. Devolve { faltando: [ids], prontos: { id: quadros } }.
export function conferirMaos(guardado, assinatura, telas) {
  const faltando = [];
  const prontos = {};
  for (const t of trechosDasMaos(telas)) {
    const g = guardado && guardado.take === assinatura ? (guardado.trechos || {})[t.id] : null;
    if (!g || !igual(g.inicio, t.inicio) || !igual(g.fim, t.fim) || !Array.isArray(g.quadros)) faltando.push(t.id);
    else prontos[t.id] = g.quadros;
  }
  return { faltando, prontos };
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

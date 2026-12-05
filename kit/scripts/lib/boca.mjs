// Chama kit/py/boca.py (YuNet, o mesmo detector do rosto) pelo uv. Só mede: quem decide é ritmo.mjs.
// Nunca derruba o comando: sem medida, devolve { erro } e quem chamou segue pelo lado seguro.
import fs from 'node:fs';
import path from 'node:path';
import { KIT } from './caminhos.mjs';
import { ultimasLinhas } from './executar.mjs';
import { uv } from './fala.mjs';
import { lerJson } from './json.mjs';

const SCRIPT = path.join(KIT, 'py', 'boca.py');
const TEMPO_MAXIMO_MS = 20 * 60 * 1000;

async function rodarBoca(args, saida) {
  const r = await uv(args, TEMPO_MAXIMO_MS, { script: SCRIPT, semInternet: true });
  if (r.codigo !== 0 || (saida && !fs.existsSync(saida))) return { erro: ultimasLinhas(r.erro || r.saida, 6) };
  return saida ? { medida: lerJson(saida) } : { ok: true };
}

// Quanto a boca muda de um quadro para o outro dentro de cada janela do bruto.
export function medirBocaNasJanelas(bruto, janelas, saida, { rotacao = 0 } = {}) {
  const lista = janelas.map((j) => `${j.de}-${j.ate}`).join(',');
  return rodarBoca(['--movimento', '--entrada', bruto, '--janelas', lista, '--rotacao', String(rotacao), '--saida', saida], saida);
}

// Boca do vídeo pronto contra a do take, quadro a quadro, e de onde veio a voz.
export function medirSincronia({ pronto, take, voz, saida, cache }) {
  const args = ['--sincronia', '--pronto', pronto, '--take', take, '--voz', voz, '--saida', saida];
  if (cache) args.push('--cache-take', cache);
  return rodarBoca(args, saida);
}

// Autoteste do retrato da boca (rodado pelo conferir-kit em cada computador).
export async function autotesteDaBoca() {
  const r = await rodarBoca(['--autoteste'], null);
  return r.erro ? r : { ok: true };
}

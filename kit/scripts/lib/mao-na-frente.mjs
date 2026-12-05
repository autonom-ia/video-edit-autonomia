// Mão na frente do objeto (Issue #46): a máscara da mão, quadro a quadro, desenhada pelos 21 pontos
// do MediaPipe (./estudio maos), nunca pela cor da pele. Dedos viram cápsulas (traço grosso de ponta
// redonda), a palma vira um polígono, o punho entra um pouco, e o vão fechado de um punho cerrado é
// preenchido. A borda é suave (uma rampa de poucos pixels) e depois encosta na borda da imagem
// (filtro guiado, sem regra de cor). A mão sai da mesma conta do ctx.maoEm (kit/molde/reel/maos.js):
// o objeto e o furo andam juntos, com a mesma suavização, e ficam firmes no tempo.
//
// Esta máscara só diz onde está a mão. Quem dá o contorno fino dos dedos é o recorte da pessoa
// (./estudio recortar): o vídeo da mão é o recorte multiplicado por esta máscara, então o que
// passa para a frente do objeto é pessoa de verdade, e só perto da mão.
//
// As contas são puras (só leem o maos.js; sem ffmpeg), para testar no node.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { KIT } from './caminhos.mjs';
import { MAO_NA_FRENTE, MAOS, MASTER } from './regras.mjs';

// A conta de seguir as mãos é a do navegador, lida do mesmo arquivo.
let maosDoReel = null;
export function contaDasMaos() {
  if (!maosDoReel) {
    const caixa = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(KIT, 'molde', 'reel', 'maos.js'), 'utf8'), caixa);
    maosDoReel = caixa.__maosDoReel;
  }
  return maosDoReel;
}

// Dedos do polegar ao mindinho, pela numeração do MediaPipe (0 é o pulso).
const DEDOS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const CONTORNO_DA_PALMA = [0, 1, 5, 9, 13, 17];

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Largura da palma (junta do indicador à do mindinho). De lado ela encolhe; o comprimento do pulso
// à base do dedo médio segura o mínimo.
export function larguraDaPalma(p) {
  return Math.max(dist(p[5], p[17]), 0.6 * dist(p[0], p[9]), 1);
}

// As peças da mão, em pixels de quem chama: cápsulas [a, b, raio], o polígono da palma e a folga dele.
export function formaDaMao(p, medidas = MAO_NA_FRENTE.forma) {
  const w = larguraDaPalma(p);
  const capsulas = [];
  for (const dedo of DEDOS) {
    const raio = (dedo[1] === 1 ? medidas.polegar : medidas.dedo) * w;
    for (let i = 0; i + 1 < dedo.length; i += 1) capsulas.push([p[dedo[i]], p[dedo[i + 1]], raio]);
  }
  // o punho: do pulso para o lado contrário dos dedos
  const ux = p[0][0] - p[9][0];
  const uy = p[0][1] - p[9][1];
  const ul = Math.hypot(ux, uy) || 1;
  const fim = [p[0][0] + (ux / ul) * medidas.punhoComprimento * w, p[0][1] + (uy / ul) * medidas.punhoComprimento * w];
  capsulas.push([p[0], fim, medidas.punho * w]);
  return { largura: w, capsulas, palma: CONTORNO_DA_PALMA.map((i) => p[i]), folgaDaPalma: medidas.palma * w, borda: Math.max(1.5, medidas.borda * w) };
}

// Os segmentos da mão numa lista plana, para a conta por pixel: [ax, ay, vx, vy, 1/|v|², raio] cada.
// Os das cápsulas têm o raio delas; os da borda da palma, a folga da palma.
function segmentosPlanos(f) {
  const pares = [...f.capsulas];
  const poli = f.palma;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i, i += 1) pares.push([poli[j], poli[i], f.folgaDaPalma]);
  const seg = new Float64Array(pares.length * 6);
  pares.forEach(([a, b, r], k) => {
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const l = vx * vx + vy * vy;
    seg.set([a[0], a[1], vx, vy, l > 0 ? 1 / l : 0, r], k * 6);
  });
  return { seg, capsulas: f.capsulas.length, poli: poli.flat() };
}

function dentroDoPoligono(px, py, poli) {
  let dentro = false;
  const n = poli.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const xi = poli[2 * i];
    const yi = poli[2 * i + 1];
    const xj = poli[2 * j];
    const yj = poli[2 * j + 1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

// Distância com sinal até a borda da mão (negativa dentro). Math.sqrt, não Math.hypot, e sem
// desmontar listas: esta conta roda milhões de vezes por tela.
function distanciaComSinal(px, py, plano) {
  const { seg, capsulas, poli } = plano;
  const total = seg.length / 6;
  let dedos = Infinity;
  let palma = Infinity;
  for (let k = 0; k < total; k += 1) {
    const o = k * 6;
    const ax = seg[o];
    const ay = seg[o + 1];
    const vx = seg[o + 2];
    const vy = seg[o + 3];
    let u = ((px - ax) * vx + (py - ay) * vy) * seg[o + 4];
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const dx = px - ax - u * vx;
    const dy = py - ay - u * vy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (k < capsulas) { if (d - seg[o + 5] < dedos) dedos = d - seg[o + 5]; } else if (d < palma) palma = d;
  }
  const folga = seg[capsulas * 6 + 5];
  return Math.min(dedos, dentroDoPoligono(px, py, poli) ? -palma - folga : palma - folga);
}

// Preenche os vãos fechados pequenos da mão (o meio de um punho cerrado, a dobra entre dedos
// encostados). Vão aberto para fora da caixa da mão fica: é o espaço entre dedos abertos.
// Vão grande (o anel de um "ok") também fica: lá dentro aparece o que está atrás.
// m: a mão na caixa dela (lc x ac), de 0 a 1. rampa: largura da borda suave, em pixels. A rampa em
// volta de um vão preenchido também vira mão cheia: senão ficava uma linha meio transparente no
// meio da mão (o objeto aparecia em fio por dentro do punho). Essa rampa só cresce subindo (para
// dentro da mão): ao chegar no alto de um dedo que não fica cheio, para, e não desce pelo outro
// lado do dedo até o contorno de fora.
export function preencherVaos(m, lc, ac, areaMaxima, rampa = 0) {
  const visto = new Uint8Array(lc * ac);
  const antes = rampa > 0 ? Float32Array.from(m) : null;
  // anda pelos pixels fora da mão ligados ao primeiro; devolve quantos e se encostou na borda
  const espalhar = (inicio, guardar) => {
    const pilha = [inicio];
    visto[inicio] = 1;
    let borda = false;
    while (pilha.length) {
      const k = pilha.pop();
      if (guardar) guardar.push(k);
      const x = k % lc;
      const y = (k - x) / lc;
      if (x === 0 || y === 0 || x === lc - 1 || y === ac - 1) borda = true;
      for (const v of [x > 0 ? k - 1 : -1, x < lc - 1 ? k + 1 : -1, y > 0 ? k - lc : -1, y < ac - 1 ? k + lc : -1]) {
        if (v >= 0 && !visto[v] && m[v] < 0.5) {
          visto[v] = 1;
          pilha.push(v);
        }
      }
    }
    return borda;
  };
  let cheios = [];
  for (let k = 0; k < lc * ac; k += 1) {
    if (visto[k] || m[k] >= 0.5) continue;
    const vao = [];
    if (espalhar(k, vao) || vao.length > areaMaxima) continue;
    for (const v of vao) m[v] = 1;
    cheios = cheios.concat(vao);
  }
  // a rampa em volta dos vãos preenchidos: cresce um pixel por passada, só por dentro da mão e só
  // para um vizinho que, antes do preenchimento, valia pelo menos o pixel de onde ela veio
  for (let passo = 0; passo < Math.ceil(rampa) + 1 && cheios.length && antes; passo += 1) {
    const proximos = [];
    for (const k of cheios) {
      const x = k % lc;
      const y = (k - x) / lc;
      for (const v of [x > 0 ? k - 1 : -1, x < lc - 1 ? k + 1 : -1, y > 0 ? k - lc : -1, y < ac - 1 ? k + lc : -1]) {
        if (v >= 0 && m[v] > 0 && m[v] < 1 && antes[v] >= antes[k]) {
          m[v] = 1;
          proximos.push(v);
        }
      }
    }
    cheios = proximos;
  }
}

// Desenha as mãos numa máscara (Float32Array, 0 a 1) de largura x altura. pontos de cada mão em
// pixels do take; escala: pixels da máscara por pixel do take. forca: 0 a 1 por mão (some suave).
export function desenharMaos(maos, { largura, altura, escala, medidas = MAO_NA_FRENTE.forma }) {
  const m = new Float32Array(largura * altura);
  for (const mao of maos) {
    const forca = mao.forca === undefined ? 1 : mao.forca;
    if (!(forca > 0)) continue;
    const f = formaDaMao(mao.pontos.map(([x, y]) => [x * escala, y * escala]), medidas);
    // a caixa da mão: as peças, a folga e a rampa da borda
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const cabe = (q, r) => {
      x0 = Math.min(x0, q[0] - r); y0 = Math.min(y0, q[1] - r);
      x1 = Math.max(x1, q[0] + r); y1 = Math.max(y1, q[1] + r);
    };
    for (const [a, b, r] of f.capsulas) { cabe(a, r); cabe(b, r); }
    for (const q of f.palma) cabe(q, f.folgaDaPalma);
    x0 = Math.max(0, Math.floor(x0 - f.borda) - 1);
    y0 = Math.max(0, Math.floor(y0 - f.borda) - 1);
    x1 = Math.min(largura - 1, Math.ceil(x1 + f.borda) + 1);
    y1 = Math.min(altura - 1, Math.ceil(y1 + f.borda) + 1);
    if (x1 < x0 || y1 < y0) continue;
    const lc = x1 - x0 + 1;
    const ac = y1 - y0 + 1;
    const propria = new Float32Array(lc * ac);
    const plano = segmentosPlanos(f);
    for (let y = 0; y < ac; y += 1) {
      for (let x = 0; x < lc; x += 1) {
        const a = 0.5 - distanciaComSinal(x0 + x + 0.5, y0 + y + 0.5, plano) / (2 * f.borda);
        propria[y * lc + x] = a < 0 ? 0 : a > 1 ? 1 : a;
      }
    }
    preencherVaos(propria, lc, ac, medidas.vaoMaximo * f.largura * f.largura, 2 * f.borda);
    for (let y = 0; y < ac; y += 1) {
      for (let x = 0; x < lc; x += 1) {
        const k = (y0 + y) * largura + x0 + x;
        const v = propria[y * lc + x] * forca;
        if (v > m[k]) m[k] = v;
      }
    }
  }
  return m;
}

// Encosta a borda da máscara na borda da imagem (filtro guiado, He, Sun e Tang, 2010, em tons de
// cinza). Não é regra de cor de pele: o filtro só segue onde a imagem muda de claro para escuro, seja
// qual for a cor da mão, da luva ou da camiseta. Onde não há diferença, a forma desenhada fica.
// Tira o fio da camiseta que a rampa da borda pegava em volta dos dedos e deixa macia a borda da mão
// borrada pelo movimento. Nunca cresce além da forma desenhada (só onde a máscara já é maior que zero).
// mascara: Float32Array 0 a 1 (muda no lugar); cinza: bytes 0 a 255 do quadro, do mesmo tamanho.
export function encostarNaImagem(mascara, cinza, largura, altura, { raio = MAO_NA_FRENTE.guiado.raio, eps = MAO_NA_FRENTE.guiado.eps } = {}) {
  let x0 = largura;
  let y0 = altura;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < altura; y += 1) {
    for (let x = 0; x < largura; x += 1) {
      if (mascara[y * largura + x] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return mascara;
  x0 = Math.max(0, x0 - 2 * raio); y0 = Math.max(0, y0 - 2 * raio);
  x1 = Math.min(largura - 1, x1 + 2 * raio); y1 = Math.min(altura - 1, y1 + 2 * raio);
  const lc = x1 - x0 + 1;
  const ac = y1 - y0 + 1;
  const n = lc * ac;
  // média numa janela de (2 raio + 1)², por soma acumulada em linha e depois em coluna
  const media = (fonte) => {
    const linha = new Float64Array(n);
    const saida = new Float64Array(n);
    const soma = new Float64Array(Math.max(lc, ac) + 1);
    for (let y = 0; y < ac; y += 1) {
      for (let x = 0; x < lc; x += 1) soma[x + 1] = soma[x] + fonte[y * lc + x];
      for (let x = 0; x < lc; x += 1) {
        const a = Math.max(0, x - raio);
        const b = Math.min(lc, x + raio + 1);
        linha[y * lc + x] = (soma[b] - soma[a]) / (b - a);
      }
    }
    for (let x = 0; x < lc; x += 1) {
      for (let y = 0; y < ac; y += 1) soma[y + 1] = soma[y] + linha[y * lc + x];
      for (let y = 0; y < ac; y += 1) {
        const a = Math.max(0, y - raio);
        const b = Math.min(ac, y + raio + 1);
        saida[y * lc + x] = (soma[b] - soma[a]) / (b - a);
      }
    }
    return saida;
  };
  const I = new Float64Array(n);
  const p = new Float64Array(n);
  const Ip = new Float64Array(n);
  const II = new Float64Array(n);
  for (let y = 0; y < ac; y += 1) {
    for (let x = 0; x < lc; x += 1) {
      const k = y * lc + x;
      const g = (y0 + y) * largura + x0 + x;
      I[k] = cinza[g] / 255;
      p[k] = mascara[g];
      Ip[k] = I[k] * p[k];
      II[k] = I[k] * I[k];
    }
  }
  const mI = media(I);
  const mp = media(p);
  const mIp = media(Ip);
  const mII = media(II);
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let k = 0; k < n; k += 1) {
    a[k] = (mIp[k] - mI[k] * mp[k]) / (mII[k] - mI[k] * mI[k] + eps);
    b[k] = mp[k] - a[k] * mI[k];
  }
  const ma = media(a);
  const mb = media(b);
  for (let y = 0; y < ac; y += 1) {
    for (let x = 0; x < lc; x += 1) {
      const k = y * lc + x;
      const g = (y0 + y) * largura + x0 + x;
      if (!(mascara[g] > 0)) continue;
      const v = ma[k] * I[k] + mb[k];
      mascara[g] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }
  return mascara;
}

// Quais séries de mão entram na máscara: "ambas" são as duas, cada uma seguida pela sua dona.
export function ladosDaMao(qual) {
  if (qual === 'ambas') return ['esquerda', 'direita'];
  return [qual === 'esquerda' || qual === 'direita' ? qual : 'maior'];
}

// A mão de uma série no tempo t, com a força dela: 1 enquanto a mão está no vídeo (ou num buraco
// curto, até MAOS.buracoS); depois disso a mão parada no último lugar some em MAO_NA_FRENTE.someS,
// em vez de sumir de um quadro para o outro. Sem buraco, vale o MAOS.buracoS.
export function maoComForca(serie, t, buraco, some = MAO_NA_FRENTE.someS) {
  const B = buraco ?? MAOS.buracoS;
  const { maoNoTake } = contaDasMaos();
  const m = maoNoTake(serie, t, B);
  if (m) return { pontos: m.pontos, forca: 1 };
  let perto = null;
  for (const s of serie) if (!perto || Math.abs(s.t - t) < Math.abs(perto.t - t)) perto = s;
  if (!perto) return null;
  const longe = Math.abs(perto.t - t) - B;
  if (longe >= some) return null;
  return { pontos: perto.pontos, forca: 1 - longe / some };
}

// As máscaras de um trecho: uma por quadro, de inicio (s, no take) por n quadros.
// quadros: os quadros medidos da tela (maos.json). qual: "ambas", "maior", "esquerda" ou "direita".
// buraco: o mesmo do ctx.maoEm (sem ele, MAOS.buracoS).
// cinza(i): o quadro i em tons de cinza, no tamanho da máscara (opcional): com ele, a borda encosta
// na imagem (encostarNaImagem).
// Devolve uma função quadro(i) -> Uint8Array (0 a 255), para gravar um por um sem guardar tudo.
export function mascarasDoTrecho(quadros, { qual, inicio, n, fps = MASTER.fps, buraco = MAOS.buracoS, largura, altura, escala, medidas, cinza = null }) {
  const { serieDaMao } = contaDasMaos();
  const series = ladosDaMao(qual).map((lado) => serieDaMao(quadros, lado));
  return {
    n,
    quadro(i) {
      const t = inicio + i / fps;
      const maos = [];
      for (const s of series) {
        const m = maoComForca(s, t, buraco);
        if (m) maos.push(m);
      }
      const f = desenharMaos(maos, { largura, altura, escala, medidas });
      if (cinza && maos.length) encostarNaImagem(f, cinza(i), largura, altura);
      const bytes = new Uint8Array(f.length);
      for (let k = 0; k < f.length; k += 1) bytes[k] = Math.round(f[k] * 255);
      return bytes;
    },
  };
}

// Interseção sobre união de duas máscaras (bytes 0 a 255), cortadas no meio. Sem nada nas duas: 1.
export function iou(a, b, limiar = 127) {
  let inter = 0;
  let uniao = 0;
  for (let k = 0; k < a.length; k += 1) {
    const x = a[k] > limiar;
    const y = b[k] > limiar;
    if (x && y) inter += 1;
    if (x || y) uniao += 1;
  }
  return uniao ? inter / uniao : 1;
}

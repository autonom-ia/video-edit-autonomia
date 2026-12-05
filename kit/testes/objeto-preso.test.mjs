// Issue #48: objeto preso na mão. Um ponto da mão (palma, pinça, um dos 21 pontos) com posição,
// giro e velocidade; o que pende balança; o que é solto cai com o embalo; o que é empurrado gira no
// sentido do gesto; papel que rasga de cima para baixo e fica pendurado; corda entre os dedos;
// sombra de contato na mão, numa camada por cima dela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..', '..');
const KIT = path.join(RAIZ, 'kit');
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

// O preso.js usa o maos.js (o montar põe os dois antes do animacao.js).
function contas() {
  const caixa = {};
  vm.createContext(caixa);
  vm.runInContext(ler('kit/molde/reel/maos.js'), caixa);
  vm.runInContext(ler('kit/molde/reel/preso.js'), caixa);
  return { M: caixa.__maosDoReel, P: caixa.__presoNaMao };
}
const { M, P } = contas();

// Uma mão aberta, de pé, com a palma em (cx, cy) e a largura da palma w; giro em radianos (horário).
function maoAberta(cx, cy, w = 100, giro = 0) {
  const p = Array.from({ length: 21 }, () => [cx, cy]);
  p[0] = [cx, cy + 0.9 * w];
  const dedos = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const xs = [-0.75, -0.45, -0.15, 0.15, 0.45];
  dedos.forEach((d, k) => d.forEach((i, j) => {
    const polegar = k === 0;
    p[i] = [cx + xs[k] * w * (polegar ? 1 + 0.25 * j : 1), cy + (polegar ? 0.4 * w - 0.25 * w * j : -0.1 * w - 0.32 * w * j)];
  }));
  const c = Math.cos(giro), s = Math.sin(giro);
  const pontos = p.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
  return { palma: [cx, cy], tamanho: w, angulo: (giro * 180) / Math.PI, pontos };
}
// quadros a 30 fps de uma mão que anda por posicao(t) -> [x, y]
function quadrosDe(posicao, { ate = 3, falta = () => false } = {}) {
  const q = [];
  for (let k = 0; k <= Math.round(ate * 30); k += 1) {
    const t = k / 30;
    const [x, y] = posicao(t);
    q.push({ t, maos: falta(t) ? [] : [maoAberta(x, y)] });
  }
  return q;
}
const contasDe = (quadros, qual = 'maior') => P.criar(M.serieDaMao(quadros, qual), { buraco: 0.2 });
// arrays que vêm de outro contexto (vm) comparados pelo conteúdo
const js = (x) => JSON.parse(JSON.stringify(x));
const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} x ${b} (tolerância ${tol})`);

// ---------- o ponto da mão ----------

test('ponto da mão: palma, pinça entre polegar e indicador, um dos 21 pontos; valor errado vale a palma', () => {
  const m = maoAberta(500, 1200);
  const palma = P.pontoDaMao(m, 'palma');
  const media = [0, 5, 9, 13, 17].reduce((s, i) => [s[0] + m.pontos[i][0] / 5, s[1] + m.pontos[i][1] / 5], [0, 0]);
  perto(palma[0], media[0], 1e-9); perto(palma[1], media[1], 1e-9);
  const pinca = P.pontoDaMao(m, 'pinca');
  perto(pinca[0], (m.pontos[4][0] + m.pontos[8][0]) / 2, 1e-9);
  perto(pinca[1], (m.pontos[4][1] + m.pontos[8][1]) / 2, 1e-9);
  assert.deepEqual(P.pontoDaMao(m, 8), m.pontos[8]);
  assert.deepEqual(P.pontoDaMao(m, 'dedo'), palma);
  assert.deepEqual(P.pontoDaMao(m, 21), palma);
  assert.deepEqual(P.pontoDaMao(m, 2.5), palma);
});

test('giro da mão em radianos: dedos para cima é 0, para a direita é positivo (sentido horário)', () => {
  // do pulso (0) à base do dedo médio (9)
  const m = { palma: [500, 1200], tamanho: 100, angulo: 0, pontos: Array.from({ length: 21 }, () => [500, 1200]) };
  m.pontos[0] = [500, 1290]; m.pontos[9] = [500, 1150];
  perto(P.anguloDaMao(m), 0, 1e-9);
  m.pontos[9] = [640, 1290];
  perto(P.anguloDaMao(m), Math.PI / 2, 1e-9);
  // a mão girada gira o ângulo do mesmo tanto, no mesmo sentido
  const zero = P.anguloDaMao(maoAberta(500, 1200));
  perto(P.anguloDaMao(maoAberta(500, 1200, 100, -0.4)) - zero, -0.4, 1e-9);
  perto(P.anguloDaMao(maoAberta(500, 1200, 100, 0.7)) - zero, 0.7, 1e-9);
});

// ---------- posição, giro e velocidade ----------

test('preso: herda a posição e a velocidade da mão; sem a mão, fica onde ela estava e para', () => {
  // a mão anda 300 px/s para a direita e some de 1,5 s a 2 s
  const c = contasDe(quadrosDe((t) => [200 + 300 * t, 1200], { falta: (t) => t > 1.5 && t < 2 }));
  const a = c.preso(1, { ponto: 'palma' });
  perto(a.vx, 300, 1, 'vx'); perto(a.vy, 0, 1, 'vy'); perto(a.vrad, 0, 1e-6, 'vrad');
  assert.equal(a.visivel, true);
  const solto = c.preso(1.75, { ponto: 'palma' });
  assert.equal(solto.visivel, false);
  perto(solto.x, c.preso(1.5, { ponto: 'palma' }).x, 1, 'fica onde a mão foi vista por último');
  perto(solto.vx, 0, 1e-6, 'parado');
  // sem nenhuma mão medida: nada
  assert.equal(P.criar([], {}).preso(1, {}), null);
});

test('preso: herda o giro da mão (vrad em rad/s)', () => {
  const q = [];
  for (let k = 0; k <= 60; k += 1) q.push({ t: k / 30, maos: [maoAberta(500, 1200, 100, 0.5 * (k / 30))] });
  const p = contasDe(q).preso(1, { ponto: 'palma' });
  perto(p.rad - P.anguloDaMao(maoAberta(500, 1200)), 0.5, 0.02, 'giro'); perto(p.vrad, 0.5, 0.02, 'velocidade de giro');
});

test('preso: a conta só depende do tempo (qualquer ordem de quadros dá o mesmo)', () => {
  const quadros = quadrosDe((t) => [200 + 200 * Math.sin(3 * t), 1200 + 80 * t]);
  const tempos = [0.3, 1.1, 2.2, 2.9];
  const ida = contasDe(quadros), volta = contasDe(quadros);
  const a = tempos.map((t) => [ida.preso(t, { ponto: 'pinca' }), ida.balanco(t, { ponto: 'pinca' })]);
  const b = tempos.slice().reverse().map((t) => [volta.preso(t, { ponto: 'pinca' }), volta.balanco(t, { ponto: 'pinca' })]).reverse();
  assert.deepEqual(a, b);
});

// ---------- o que pende balança ----------

test('balanço: a mão que acelera para a direita joga a ponta para a esquerda (giro positivo) e ele volta ao repouso', () => {
  // parada até 1 s; acelera para a direita até 1,3 s; parada de novo
  const x = (t) => (t < 1 ? 300 : t < 1.3 ? 300 + 0.5 * 4000 * (t - 1) ** 2 : 480 + 1200 * (t - 1.3) * Math.exp(-6 * (t - 1.3)));
  const c = contasDe(quadrosDe((t) => [x(t), 1200], { ate: 6 }));
  assert.equal(c.balanco(0.8, { comprimento: 250 }), 0, 'mão parada: pendurado reto');
  assert.ok(c.balanco(1.2, { comprimento: 250 }) > 0.05, `giro na aceleração: ${c.balanco(1.2, { comprimento: 250 })}`);
  assert.ok(Math.abs(c.balanco(5.9, { comprimento: 250 })) < 0.01, `volta ao repouso: ${c.balanco(5.9, { comprimento: 250 })}`);
  // preso firme nos dedos balança menos
  const max = (op) => Math.max(...Array.from({ length: 60 }, (_, k) => Math.abs(c.balanco(1 + k / 30, op))));
  assert.ok(max({ comprimento: 250, firme: 0.6 }) < max({ comprimento: 250 }) / 2, 'firme balança menos');
});

test('balanço: a mão descendo mais rápido que a queda livre não vira o objeto de ponta-cabeça', () => {
  // um tranco para baixo (o detector perde a mão e ela "pula" 600 px)
  const c = contasDe(quadrosDe((t) => [500, t < 1 ? 1000 : 1600], { ate: 3 }));
  for (let k = 0; k < 60; k += 1) assert.ok(Math.abs(c.balanco(0.9 + k / 30, { comprimento: 300, inicio: 0.3 })) < Math.PI / 2, `t=${0.9 + k / 30}`);
});

// ---------- o que é solto cai com o embalo ----------

test('soltar: continua com a velocidade da mão, cai cada vez mais rápido até a velocidade final e balança de lado', () => {
  const c = contasDe(quadrosDe((t) => [200 + 400 * t, 1000 - 100 * t], { ate: 3 }));
  const antes = c.soltar(0.9, 1, {});
  const ponto = c.preso(0.9, {});
  perto(antes.x, ponto.x, 1e-9); perto(antes.y, ponto.y, 1e-9);
  // objeto pesado (sem balanço): no começo, anda com a mão (para a direita e um pouco para cima)
  const pesado = (t) => c.soltar(t, 1, { balanco: 0, final: 6000 });
  const p0 = pesado(1), p1 = pesado(1.03);
  assert.ok(p1.x - p0.x > 0.03 * 400 * 0.8, `embalo de lado: ${p1.x - p0.x}`);
  // e depois cai, cada vez mais rápido, sem passar da velocidade final
  const v = (t) => (pesado(t + 0.01).y - pesado(t).y) / 0.01;
  assert.ok(v(1.4) > v(1.2) && v(1.2) > 0, `${v(1.2)} ${v(1.4)}`);
  assert.ok(v(4) <= 6000 + 1, `${v(4)}`);
  // papel: velocidade final baixa e vai e vem de lado
  const papel = (t) => c.soltar(t, 1, {});
  const vp = (papel(2.51).y - papel(2.5).y) / 0.01;
  perto(vp, 1500, 120, 'papel cai devagar');
  const lados = Array.from({ length: 40 }, (_, k) => papel(1 + k / 40).x - (papel(1).x + 2.1 * 70 * (k / 40)));
  assert.ok(Math.max(...lados) - Math.min(...lados) > 60, 'balança de lado');
});

// ---------- giro no sentido do gesto ----------

test('giro: cada gesto gira um passo para o lado em que a mão foi (frente para a esquerda quando a mão vai para a esquerda)', () => {
  // a mão empurra para a esquerda em 1 s e para a direita em 2,5 s
  const x = (t) => 600 - 300 * Math.max(0, Math.min(1, (t - 0.95) / 0.3)) + 300 * Math.max(0, Math.min(1, (t - 2.45) / 0.3));
  const c = contasDe(quadrosDe((t) => [x(t), 1300], { ate: 4 }));
  assert.equal(c.sentido(1, {}), -1);
  assert.equal(c.sentido(2.5, {}), 1);
  assert.equal(c.giro(0.5, [1, 2.5]), 0, 'antes do gesto, parado');
  perto(c.giro(1.8, [1, 2.5]), -Math.PI / 2, 0.02, 'um quarto de volta para a esquerda');
  perto(c.giro(3.5, [1, 2.5]), 0, 0.02, 'e de volta para a direita');
  // o giro nunca anda contra o gesto: no primeiro, só desce
  const g = Array.from({ length: 30 }, (_, k) => c.giro(0.8 + k / 30, [1]));
  for (let k = 1; k < g.length; k += 1) assert.ok(g[k] <= g[k - 1] + 0.02, `contra o gesto em ${0.8 + k / 30}`);
  // sem movimento de lado, o gesto diz o sentido
  const parada = contasDe(quadrosDe(() => [500, 1300]));
  assert.equal(parada.sentido(1, {}), 0);
  assert.equal(parada.giro(2, [1]), 0);
  perto(parada.giro(2, [{ t: 1, sentido: 1 }]), Math.PI / 2, 0.02);
});

// ---------- papel ----------

test('rasgo: a linha é sempre a mesma para a mesma semente e o rasgo desce de cima para baixo', () => {
  assert.deepEqual(P.linhaDoRasgo(500, 600, 0.5, 9), P.linhaDoRasgo(500, 600, 0.5, 9));
  const l = P.linhaDoRasgo(500, 600, 0.5, 9);
  assert.equal(l[0][1], 0); assert.equal(l[l.length - 1][1], 600);
  for (const [x] of l) assert.ok(Math.abs(x - 250) < 25, `a linha fica perto do meio: ${x}`);
  assert.equal(P.pontaDoRasgo(0.9, 1, 500, 600), 0, 'antes do gesto, inteiro');
  const ponta = [1, 1.05, 1.1, 1.15, 1.2, 1.3].map((t) => P.pontaDoRasgo(t, 1, 0, 600));
  for (let k = 1; k < ponta.length; k += 1) assert.ok(ponta[k] >= ponta[k - 1]);
  assert.equal(ponta[ponta.length - 1], 600, 'rasgou até embaixo');
  assert.equal(P.pontaDoRasgo(1.01, 1, 175, 600), 600, 'um puxão de um palmo rasga inteiro na hora');
});

// Fixture do take real (0 a 7,8 s, as duas mãos), a mesma da #46: os pontos medidos pelo kit/py/maos.py.
// No Reel, a conta rasga no puxão em 4,45 s: a mão direita desce e a esquerda fica.
const fixture = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(AQUI, 'fixtures', 'mao-na-frente.json.gz'))).toString('utf8'));

test('papel no take de verdade: inteiro até o puxão, rasga de cima para baixo, cada metade fica pendurada na sua mão', () => {
  const f = fixture();
  const E = contasDe(f.maos, 'esquerda'), D = contasDe(f.maos, 'direita');
  const conta = P.papel({ esquerda: E, direita: D }, { largura: 520, altura: 600, rasga: 4.45, solta: 7.5 });
  assert.equal(conta.em(4.3).inteiro, true);
  const r = conta.em(4.5);
  assert.equal(r.inteiro, false);
  assert.ok(r.ponta > 0 && r.ponta < 600, `rasgando: ${r.ponta}`);
  for (const t of [4.8, 5.5, 6.5, 7.3]) {
    const e = conta.em(t);
    assert.equal(e.ponta, 600, `rasgou inteiro em ${t}`);
    // cada metade pendurada na pinça da sua mão: o canto preso fica nos dedos
    const pe = E.preso(t, { ponto: 'pinca' }), pd = D.preso(t, { ponto: 'pinca' });
    perto(e.esquerda.x, pe.x, 1, `canto esquerdo em ${t}`); perto(e.esquerda.y, pe.y, 1);
    perto(e.direita.x, pd.x, 1, `canto direito em ${t}`); perto(e.direita.y, pd.y, 1);
    // pendurado: nem de lado, nem de ponta-cabeça
    assert.ok(Math.abs(e.esquerda.rad) < 0.6 && Math.abs(e.direita.rad) < 0.6, `giro em ${t}: ${e.esquerda.rad} ${e.direita.rad}`);
    // o pedaço fica embaixo da mão, à vista (não some debaixo dela)
    const meio = conta.noMundo(e.direita, 0.75 * 520, 300);
    assert.ok(meio.y > pd.y + 150, `o meio do pedaço fica abaixo da mão em ${t}`);
  }
  // as mãos abrem: as metades caem para fora do quadro
  const caindo = [7.5, 7.7, 7.8].map((t) => conta.em(t).direita.y);
  assert.ok(caindo[2] > caindo[1] && caindo[1] > caindo[0], `${caindo}`);
  assert.equal(conta.em(7.6).solto, true);
});

// Um canvas de mentira que faz as contas da transformação: cada drawImage do canvas 'acum' grava a
// matriz da hora, a faixa da imagem de origem e quantos recortes estavam valendo.
function canvasComMatriz() {
  const desenhos = [];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  let conta = 0;
  const doc = { createElement: () => novo() };
  const novo = () => {
    const id = conta++;
    const c = { width: 1080, height: 1920, ownerDocument: doc };
    let m = [1, 0, 0, 1, 0, 0], recortes = 0;
    const pilha = [];
    const g = {
      canvas: c,
      save: () => pilha.push([m, recortes]),
      restore: () => { [m, recortes] = pilha.pop(); },
      setTransform: (...a) => { m = a; },
      transform: (...a) => { m = mul(m, a); },
      translate: (x, y) => { m = mul(m, [1, 0, 0, 1, x, y]); },
      rotate: (r) => { m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
      clip: () => { recortes++; },
      drawImage: (img, ...a) => { if (id === 1 && a.length === 8) desenhos.push({ m, sy: a[1], sh: a[3], recortes }); },
    };
    c.getContext = () => new Proxy(g, { get: (alvo, nome) => (nome in alvo ? alvo[nome] : () => undefined), set: (alvo, nome, v) => { alvo[nome] = v; return true; } });
    return c;
  };
  return { g: novo().getContext('2d'), desenhos };
}

test('papel rasgando com a mão rápida: as tiras da emenda se encontram nos dois cantos (sem degrau nem lasca)', () => {
  const f = fixture();
  const W = 520, H = 600;
  const conta = P.papel({ esquerda: contasDe(f.maos, 'esquerda'), direita: contasDe(f.maos, 'direita') }, { largura: W, altura: H, rasga: 4.45, solta: 7.83 });
  const leva = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  // o papel guarda os canvas de trabalho: o mesmo canvas de mentira em todos os quadros
  const { g, desenhos } = canvasComMatriz();
  for (const t of [4.47, 4.5, 4.53]) {
    const e = conta.em(t);
    assert.ok(e.ponta > 0 && e.ponta < H, `ainda rasgando em ${t}: ${e.ponta}`);
    desenhos.length = 0;
    conta.desenhar(g, t, g.canvas, { k: 1, ox: 0, oy: 0 }, { sombra: false, fiapos: false });
    assert.ok(desenhos.length > 4, `desenhou em pedaços em ${t}: ${desenhos.length}`);
    // cada canto (x = 0 ou x = W) de cada borda v, por onde cada pedaço diz que ele está
    for (const metade of [desenhos.slice(0, desenhos.length / 2), desenhos.slice(desenhos.length / 2)]) {
      const cantos = new Map();
      const anota = (x, v, p) => { const k = `${x}|${v.toFixed(4)}`; if (!cantos.has(k)) cantos.set(k, []); cantos.get(k).push(p); };
      for (let i = 0; i < metade.length; i++) {
        const d = metade[i], v0 = d.sy, v1 = d.sy + d.sh - (d.sy + d.sh < H - 0.01 ? 1.6 : 0);
        if (d.recortes === 0) {
          for (const x of [0, W]) for (const v of [v0, v1]) anota(x, v, leva(d.m, x, v));
        } else if (metade[i + 1] && metade[i + 1].sy === d.sy && metade[i + 1].recortes) {
          // triângulo de cima: L0, R0 e L1
          anota(0, v0, leva(d.m, 0, v0)); anota(W, v0, leva(d.m, W, v0)); anota(0, v1, leva(d.m, 0, v1));
        } else {
          // triângulo de baixo: R0, L1 e R1
          anota(W, v0, leva(d.m, W, v0)); anota(0, v1, leva(d.m, 0, v1)); anota(W, v1, leva(d.m, W, v1));
        }
      }
      let dobra = 0;
      for (const [k, ps] of cantos) {
        for (const p of ps) { perto(p[0], ps[0][0], 0.01, `canto ${k} em ${t}`); perto(p[1], ps[0][1], 0.01, `canto ${k} em ${t}`); }
        if (ps.length > 1) dobra++;
      }
      assert.ok(dobra >= 4, `as bordas são divididas entre pedaços vizinhos: ${dobra}`);
    }
  }
});

test('papel: as metades se separam pelos dois lados do rasgo (a linha passa entre as mãos)', () => {
  const f = fixture();
  const conta = P.papel({ esquerda: contasDe(f.maos, 'esquerda'), direita: contasDe(f.maos, 'direita') }, { largura: 520, altura: 600, rasga: 4.45 });
  // o papel fica preso onde as mãos estão: a linha do rasgo passa entre os dois cantos
  const e = conta.em(4.44);
  const esq = conta.noMundo(e.pose, 0.05 * 520, 0), dir = conta.noMundo(e.pose, 0.95 * 520, 0);
  assert.ok(esq.x < dir.x);
  const xs = conta.linha.map((q) => q[0]);
  assert.ok(Math.min(...xs) > 0.3 * 520 && Math.max(...xs) < 0.7 * 520);
});

// ---------- corda ----------

test('corda: passa pela pinça, entra por cima e sai por baixo com o rabo inteiro, e desce com a mão', () => {
  const y = (t) => 1100 + (t > 1.5 ? 200 * (t - 1.5) : 0);
  const c = contasDe(quadrosDe((t) => [500, y(t)], { ate: 3 }));
  const corda = P.corda(c, { rabo: 300, pega: 1 });
  const r = corda.em(2);
  const pinca = c.preso(2, { ponto: 'pinca' });
  assert.deepEqual(js(r.pinca), [pinca.x, pinca.y]);
  assert.ok(r.pontos.some((p) => Math.abs(p[0] - pinca.x) < 1e-6 && Math.abs(p[1] - pinca.y) < 1e-6), 'um ponto da corda é a pinça');
  assert.ok(r.pontos[0][1] < 0, 'vem do alto do quadro');
  let rabo = 0;
  const i = r.pontos.findIndex((p) => p[0] === pinca.x && p[1] === pinca.y);
  for (let k = i + 1; k < r.pontos.length; k += 1) rabo += Math.hypot(r.pontos[k][0] - r.pontos[k - 1][0], r.pontos[k][1] - r.pontos[k - 1][1]);
  perto(rabo, 300, 1, 'o rabo tem o comprimento pedido');
  assert.ok(r.ponta[1] > pinca.y + 250, 'a ponta fica embaixo da mão');
  // desce com a mão
  perto(corda.em(2.5).pinca[1] - corda.em(2).pinca[1], 100, 2);
  // antes de a mão pegar, desce do alto e chega onde a mão vai fechar
  const caindo = [0.45, 0.7, 0.95].map((t) => corda.em(t).pinca[1]);
  assert.ok(caindo[0] < caindo[1] && caindo[1] < caindo[2]);
  perto(corda.em(0.999).pinca[1], c.preso(1, { ponto: 'pinca' }).y, 3);
  assert.equal(corda.em(0.5).presa, false);
  assert.equal(corda.em(1.2).presa, true);
});

test('corda: a mão que corre para a direita deixa o rabo para trás (para a esquerda)', () => {
  const x = (t) => (t < 1 ? 400 : 400 + 0.5 * 3000 * Math.min(t - 1, 0.3) ** 2 + 270 * Math.max(0, t - 1.3));
  const c = contasDe(quadrosDe((t) => [x(t), 1100], { ate: 3 }));
  const r = P.corda(c, { rabo: 300, pega: 0.2 }).em(1.25);
  assert.ok(r.ponta[0] < r.pinca[0] - 5, `rabo atrás: ponta ${r.ponta[0]}, pinça ${r.pinca[0]}`);
});

// ---------- sombra de contato ----------

test('sombra na mão: embaixo do objeto, do tamanho da mão; força zero não desenha', () => {
  const m = maoAberta(500, 1200);
  const s = P.lugarDaSombra(m, {});
  const palma = P.pontoDaMao(m, 'palma');
  assert.deepEqual([s.x, s.y], js(palma));
  perto(s.rx, 0.55 * P.larguraDaMao(m), 1e-9);
  assert.ok(s.ry < s.rx, 'achatada (a palma vista de frente)');
  const pedido = P.lugarDaSombra(m, { x: 520, y: 1150, raio: 80 });
  assert.deepEqual([pedido.x, pedido.y, pedido.rx], [520, 1150, 80]);
  // força zero: nem chega a pedir um canvas
  assert.equal(P.sombraNaMao({ canvas: {} }, m, { forca: 0 }).forca, 0);
});

// ---------- no molde e no ctx da tela ----------

// Roda o animacao.js num navegador de mentira, com a camada por cima da mão do molde.
function animacaoComTela(tela, { take = { left: 0, top: 0, width: 1080, height: 1920 }, opacidade } = {}) {
  const D = { duracao: 10, faixas: [], zoom: [], zoomOrigem: null, legendas: [], telas: [tela], gancho: { fim: 0 }, cta: null, efeitos: [], serie: null, ease: 'none', maosBuraco: 0.2, saidaTela: 0.36 };
  const tl = new Proxy({}, { get: (_, nome) => (nome === 'then' ? undefined : () => tl) });
  const ouvintes = [];
  const desenhado = [];
  const canvas = () => {
    // o canvas da camada por cima da mão fica dentro do zoom: a caixa dele é a do take
    const c = { width: 0, height: 0, style: {}, offsetWidth: 1080, getBoundingClientRect: () => take };
    const g = new Proxy({ canvas: c }, { get: (alvo, nome) => (nome in alvo ? alvo[nome] : (...a) => { desenhado.push(nome); return nome === 'createRadialGradient' ? { addColorStop() {} } : undefined; }), set: (alvo, nome, v) => { alvo[nome] = v; return true; } });
    c.getContext = () => g;
    c.ownerDocument = documento;
    return c;
  };
  const camada = { filhos: [], appendChild(c) { this.filhos.push(c); } };
  const documento = {
    getElementById: (id) => {
      if (id === 'dados-reel') return { textContent: JSON.stringify(D) };
      if (id === 'root') return { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1080, height: 1920 }) };
      if (id === 'take') return { getBoundingClientRect: () => take };
      if (id === 'telas-sobre-mao') return camada;
      return null;
    },
    // com opacidade, a tela existe e a linha do tempo diz a opacidade dela (gsap.getProperty)
    querySelector: (sel) => (opacidade !== undefined && sel === tela.sel ? elTela : null),
    querySelectorAll: () => [],
    createElement: () => canvas(),
  };
  const elTela = { id: `tela-${tela.id}`, offsetWidth: 1080, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1080, height: 1920 }) };
  const gsap = { timeline: () => tl, set: () => {} };
  if (opacidade !== undefined) gsap.getProperty = (el, nome) => (el === elTela && nome === 'opacity' ? opacidade() : 0);
  const caixa = { window: { addEventListener: (nome, fn) => { if (nome === 'hf-seek') ouvintes.push(fn); } }, document: documento, gsap };
  caixa.window.document = documento;
  let ctx = null;
  caixa.window.__telaLivre = { [tela.id]: (_tl, c) => { ctx = c; } };
  vm.createContext(caixa);
  for (const nome of ['maos.js', 'preso.js', 'animacao.js']) vm.runInContext(ler(`kit/molde/reel/${nome}`), caixa);
  const ir = (t) => ouvintes.forEach((fn) => fn({ detail: { time: t } }));
  return { ctx, ir, camada, desenhado };
}
const telaComMaos = (quadros, extra = {}) => ({ id: 't01', sel: '#tela-t01', tipo: 'livre', entrada: 0, entra: 0, sai: 2.5, itens: [], barra: null, faixa: 0, entradaPropria: true, camada: 'atras', maoNaFrente: 'ambas', maos: quadros, ...extra });

test('ctx.prender: posição, giro e velocidade na moldura da tela, com o zoom do momento', () => {
  const quadros = quadrosDe((t) => [200 + 300 * t, 1200]);
  // o take aparece ampliado 1,1x em volta do centro (tela na frente: o zoom entra na conta)
  const take = { left: -54, top: -96, width: 1188, height: 2112 };
  const { ctx, ir } = animacaoComTela(telaComMaos(quadros, { camada: 'frente', maoNaFrente: null }), { take });
  const p = ctx.prender({ ponto: 'palma' }).em(1);
  const cru = contasDe(quadros).preso(1, { ponto: 'palma' });
  perto(p.x, -54 + cru.x * 1.1, 1e-6); perto(p.y, -96 + cru.y * 1.1, 1e-6);
  perto(p.vx, 300 * 1.1, 1, 'a velocidade cresce com o zoom');
  perto(p.angulo, (p.rad * 180) / Math.PI, 1e-9);
  const solto = ctx.prender({ ponto: 'palma' }).soltar(1.5, 1, { balanco: 0 });
  assert.ok(solto.y > p.y, 'cai');
  // a sombra pedida no ponto preso (moldura da tela) cai no mesmo lugar do take na camada por cima
  // da mão, que fica dentro do zoom
  let sombra = null;
  ctx.desenhar((t) => { sombra = ctx.sombraNaMao(t, { x: p.x, y: p.y, raio: 110 }); });
  ir(1);
  perto(sombra.x, cru.x, 1e-6); perto(sombra.y, cru.y, 1e-6); perto(sombra.rx, 100, 1e-6);
});

test('ctx.papel, ctx.corda e ctx.sombraNaMao: a sombra vai para a camada por cima da mão, limpa a cada quadro e só com a tela no ar', () => {
  const quadros = [];
  for (let k = 0; k <= 90; k += 1) quadros.push({ t: k / 30, maos: [maoAberta(400, 1200), maoAberta(680, 1200 + (k > 45 ? 10 * (k - 45) : 0))] });
  const { ctx, ir, camada, desenhado } = animacaoComTela(telaComMaos(quadros));
  assert.equal(typeof ctx.papel, 'function');
  const conta = ctx.papel({ largura: 400, altura: 500, rasga: 1.5 });
  assert.equal(conta.em(1).inteiro, true);
  assert.equal(conta.em(2).inteiro, false);
  const corda = ctx.corda({ qual: 'esquerda', rabo: 200 });
  assert.ok(corda.em(1).pontos.length > 10);
  ctx.desenhar((t) => ctx.sombraNaMao(t, { qual: 'direita' }));
  ir(1);
  assert.equal(camada.filhos.length, 1, 'um canvas por tela, na camada por cima da mão');
  const sobre = camada.filhos[0];
  assert.equal(sobre.style.visibility, undefined, 'no primeiro quadro ele nasce dentro do desenho');
  ir(1.2);
  assert.equal(sobre.style.visibility, 'visible');
  assert.ok(desenhado.includes('clearRect') && desenhado.includes('drawImage'), desenhado.join(','));
  ir(5);
  assert.equal(sobre.style.visibility, 'hidden', 'fora do ar, some');
  assert.equal(camada.filhos.length, 1, 'não cria outro canvas a cada quadro');
});

test('molde: o preso.js vem depois do maos.js e antes do animacao.js; a camada da sombra fica por cima da mão', () => {
  const molde = ler('kit/molde/reel/index.tpl.html');
  const [maos, preso, animacao] = ['maos.js', 'preso.js', 'animacao.js'].map((x) => molde.indexOf(`src="${x}"`));
  assert.ok(maos > 0 && maos < preso && preso < animacao);
  const [recMao, sobre, frentes] = ['{{RECORTES_MAO}}', 'id="telas-sobre-mao"', '<div id="ef-frentes">'].map((x) => molde.indexOf(x));
  assert.ok(recMao > 0 && recMao < sobre && sobre < frentes, 'a sombra fica por cima do vídeo da mão e dentro do zoom');
  assert.ok(ler('kit/scripts/comandos/montar.mjs').includes("'preso.js'"), 'o montar copia o preso.js');
  assert.ok(ler('kit/molde/reel/estilo.tpl.css').includes('#telas-sobre-mao'));
});

test('foto da tela livre: traz o preso.js e o ctx tem prender, papel, corda e sombraNaMao', async () => {
  const { paginaDaTelaLivre } = await import('../scripts/comandos/telas.mjs');
  const projeto = { arq: (...p) => path.join(os.tmpdir(), ...p) };
  const tela = { id: 't01', tipo: 'livre', campos: { arquivo: 'telas-livres/t01.html', descricao: 'x', entrada: 'propria', mao_na_frente: 'ambas' }, entra: 1, sai: 3 };
  const html = '<canvas></canvas><script>window.__telaLivre = window.__telaLivre || {}; window.__telaLivre["t01"] = function (tl, ctx) {};</script>';
  const pagina = paginaDaTelaLivre(tela, html, projeto).tela;
  assert.ok(pagina.indexOf('maos.js') > 0 && pagina.indexOf('maos.js') < pagina.indexOf('preso.js'));
  for (const nome of ['prender:', 'papel:', 'corda:', 'sombraNaMao:']) assert.ok(pagina.includes(nome), nome);
});

test('preso.js: sem regex, sem acaso sem semente, sem relógio', () => {
  const texto = ler('kit/molde/reel/preso.js');
  // montado em pedaços para o teste de regex do kit não acusar este arquivo
  for (const proibido of ['Math.random', 'Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', `new Reg${'Exp'}`, `.mat${'ch'}(`]) assert.equal(texto.includes(proibido), false, proibido);
});

// ---------- achados da revisão ----------

test('giro: o passo do giro muda o tanto, nunca o lado (o passo não vira a janela da velocidade)', () => {
  const x = (t) => 600 - 300 * Math.max(0, Math.min(1, (t - 0.95) / 0.3)) + 300 * Math.max(0, Math.min(1, (t - 2.45) / 0.3));
  const c = contasDe(quadrosDe((t) => [x(t), 1300], { ate: 4 }));
  for (const passo of [Math.PI / 4, Math.PI / 2, Math.PI]) {
    assert.equal(c.sentido(1, { passo }), -1, `sentido com passo ${passo}`);
    assert.equal(c.sentido(2.5, { passo }), 1, `sentido com passo ${passo}`);
    perto(c.giro(1.8, [1, 2.5], { passo }), -passo, 0.03, `passo ${passo}: para a esquerda`);
    perto(c.giro(3.5, [1, 2.5], { passo }), 0, 0.03, `passo ${passo}: e de volta`);
  }
  // o preso só lê o ponto: outras opções não mexem na velocidade
  perto(c.preso(2.6, { ponto: 'palma', passo: Math.PI }).vx, c.preso(2.6, { ponto: 'palma' }).vx, 1e-9);
  // pelo ctx da tela, como no guia: ctx.prender({ qual, ponto }).giro(t, gestos, { passo })
  const quadros = quadrosDe((t) => [x(t), 1300], { ate: 4 });
  const { ctx } = animacaoComTela(telaComMaos(quadros, { sai: 4, camada: 'frente', maoNaFrente: null }));
  perto(ctx.prender({ ponto: 8 }).giro(1.8, [1, 2.5], { passo: Math.PI }), -Math.PI, 0.03, 'ctx.prender().giro com passo');
});

// Um canvas de mentira: grava as chamadas e cria outros canvas do mesmo jeito.
function canvasDeMentira() {
  const chamadas = [];
  const doc = { createElement: () => novo() };
  const novo = () => {
    const c = { width: 1080, height: 1920, ownerDocument: doc };
    const g = new Proxy({ canvas: c }, { get: (alvo, nome) => (nome in alvo ? alvo[nome] : (...a) => { chamadas.push(nome); return undefined; }), set: (alvo, nome, v) => { alvo[nome] = v; return true; } });
    c.getContext = () => g;
    return c;
  };
  return { g: novo().getContext('2d'), chamadas };
}
const numeros = (pose) => [pose.x, pose.y, pose.rad].every(Number.isFinite);

test('papel sem mão medida: não quebra o vídeo, fica parado no meio e rasga pela hora', () => {
  const conta = P.papel({ esquerda: P.criar([]), direita: P.criar([]) }, { largura: 400, altura: 500, rasga: 1, solta: 3 });
  assert.equal(conta.completou, true);
  const antes = conta.em(0.5);
  assert.equal(antes.inteiro, true);
  assert.ok(numeros(antes.pose), JSON.stringify(antes.pose));
  perto(antes.pose.x, 540, 1e-6, 'no meio do quadro');
  for (const t of [1.1, 2, 3.5]) {
    const e = conta.em(t);
    assert.equal(e.inteiro, false);
    assert.ok(numeros(e.esquerda) && numeros(e.direita), `t=${t}`);
  }
  assert.equal(conta.em(2).ponta, 500, 'rasgou até embaixo pela hora');
  const { g, chamadas } = canvasDeMentira();
  assert.doesNotThrow(() => { conta.desenhar(g, 0.5, g.canvas); conta.desenhar(g, 2, g.canvas); conta.desenhar(g, 3.5, g.canvas); });
  assert.ok(chamadas.includes('drawImage'));
  // sem o op inteiro também não quebra
  assert.doesNotThrow(() => P.papel({ esquerda: P.criar([]), direita: P.criar([]) }).em(1));
});

test('papel com uma mão só no trecho: fica preso na mão que existe, a outra ponta vem junto', () => {
  const f = fixture();
  const E = contasDe(f.maos, 'esquerda');
  const conta = P.papel({ esquerda: E, direita: P.criar([]) }, { largura: 520, altura: 600, rasga: 4.45, solta: 7.5 });
  assert.equal(conta.completou, true);
  assert.equal(conta.em(4.3).inteiro, true);
  for (const t of [1, 4.3, 4.5, 5.5, 7.3, 7.7]) {
    const e = conta.em(t);
    assert.ok(numeros(e.pose), `pose em ${t}`);
    if (!e.inteiro) assert.ok(numeros(e.esquerda) && numeros(e.direita), `metades em ${t}`);
  }
  // a metade da esquerda segue a mão esquerda de verdade; a da direita, a mesma mão, mais à direita
  const t = 5.5, e = conta.em(t), pe = E.preso(t, { ponto: 'pinca' });
  perto(e.esquerda.x, pe.x, 1); perto(e.esquerda.y, pe.y, 1);
  assert.ok(e.direita.x > e.esquerda.x, 'a outra ponta fica à direita');
  // e o contrário: só a direita
  const D = contasDe(f.maos, 'direita');
  const outra = P.papel({ esquerda: P.criar([]), direita: D }, { largura: 520, altura: 600, rasga: 4.45 });
  const r = outra.em(5.5), pd = D.preso(5.5, { ponto: 'pinca' });
  perto(r.direita.x, pd.x, 1); perto(r.direita.y, pd.y, 1);
  assert.ok(r.esquerda.x < r.direita.x);
  // o papel com as duas mãos não muda
  assert.equal(P.papel({ esquerda: E, direita: D }, { rasga: 4.45 }).completou, false);
});

test('ctx.papel numa tela com uma mão só (ou nenhuma) monta a tela sem erro', () => {
  const uma = [];
  for (let k = 0; k <= 90; k += 1) uma.push({ t: k / 30, maos: [maoAberta(400, 1200)] });
  for (const quadros of [uma, []]) {
    const { ctx } = animacaoComTela(telaComMaos(quadros));
    const conta = ctx.papel({ largura: 400, altura: 500, rasga: 1.5 });
    assert.equal(conta.completou, true, 'avisa que faltou mão');
    for (const t of [1, 2]) {
      const e = conta.em(t);
      assert.ok(numeros(e.pose), `${quadros.length} quadros, t=${t}`);
      if (!e.inteiro) assert.ok(numeros(e.esquerda) && numeros(e.direita));
    }
  }
});

test('papel: solta antes de rasga vale rasga (rasga e cai na mesma hora, sem sair voando)', () => {
  const f = fixture();
  const maos = { esquerda: contasDe(f.maos, 'esquerda'), direita: contasDe(f.maos, 'direita') };
  const errado = P.papel(maos, { largura: 520, altura: 600, rasga: 4.45, solta: 3 });
  const certo = P.papel(maos, { largura: 520, altura: 600, rasga: 4.45, solta: 4.45 });
  assert.deepEqual(js(errado.em(5)), js(certo.em(5)));
  assert.ok(errado.em(5).direita.y < 2500, `${errado.em(5).direita.y}`);
});

test("ponto 'pinça' (com cedilha) é a pinça, não a palma", () => {
  const m = maoAberta(500, 1200);
  assert.deepEqual(P.pontoDaMao(m, 'pinça'), P.pontoDaMao(m, 'pinca'));
  assert.notDeepEqual(P.pontoDaMao(m, 'pinça'), P.pontoDaMao(m, 'palma'));
});

test('conferência: objeto preso na mão sem as mãos medidas reprova com o caminho', async () => {
  const { conferirFragmento, pedeMaos } = await import('../scripts/lib/telas-livres.mjs');
  const html = '<canvas></canvas><script>window.__telaLivre = window.__telaLivre || {}; window.__telaLivre["t01"] = function (tl, ctx) { var conta = ctx.papel({ rasga: 2 }); };</script>';
  const semMaos = conferirFragmento(html, 't01', { temMaos: false });
  assert.equal(semMaos.length, 1);
  assert.ok(semMaos[0].includes('ctx.papel') && semMaos[0].includes('"maos": true') && semMaos[0].includes('./estudio maos'), semMaos[0]);
  assert.deepEqual(conferirFragmento(html, 't01', { temMaos: true }), []);
  assert.deepEqual(conferirFragmento(html, 't01'), [], 'sem dizer, não confere');
  assert.deepEqual(conferirFragmento('<script>ctx.seguirMao(el, {});</script>', 't01', { temMaos: false }), [], 'seguirMao já se vira sem mão');
  // a tela que pede as mãos: "maos": true ou "mao_na_frente"
  assert.equal(pedeMaos({ tipo: 'livre', campos: { maos: true } }), true);
  assert.equal(pedeMaos({ tipo: 'livre', campos: { mao_na_frente: 'ambas' } }), true);
  assert.equal(pedeMaos({ tipo: 'livre', campos: {} }), false);
});

test('sombra na mão: copia a opacidade da tela (some junto na chegada e na saída padrão)', () => {
  const quadros = quadrosDe((t) => [500, 1200]);
  let o = 0.25;
  const { ctx, ir, camada } = animacaoComTela(telaComMaos(quadros, { entradaPropria: false }), { opacidade: () => o });
  ctx.desenhar((t) => ctx.sombraNaMao(t, {}));
  ir(1); ir(1);
  const sobre = camada.filhos[0];
  assert.equal(sobre.style.opacity, '0.25');
  o = 1; ir(1.5);
  assert.equal(sobre.style.opacity, '1');
});

test('foto da tela livre: a mão de exemplo tem dedos e o prender leva o ponto ao balanço, ao soltar e ao giro', async () => {
  const { paginaDaTelaLivre } = await import('../scripts/comandos/telas.mjs');
  const projeto = { arq: (...p) => path.join(os.tmpdir(), ...p) };
  const tela = { id: 't01', tipo: 'livre', campos: { arquivo: 'telas-livres/t01.html', descricao: 'x', entrada: 'propria', maos: true }, entra: 1, sai: 3 };
  const fragmento = '<script>window.__telaLivre = window.__telaLivre || {}; window.__telaLivre["t01"] = function (tl, ctx) { window.__r = { mao: ctx.maoEm(0), pinca: ctx.prender({ ponto: "pinca" }).soltar(0.5, 1, {}), palma: ctx.prender({}).soltar(0.5, 1, {}) }; };</script>';
  const pagina = paginaDaTelaLivre(tela, fragmento, projeto).tela;
  // roda os scripts da página num navegador de mentira
  const caixa = { window: {}, document: { querySelector: () => null }, gsap: { timeline: () => ({ seek() {} }), set() {} } };
  caixa.window = caixa;
  vm.createContext(caixa);
  for (const nome of ['maos.js', 'preso.js']) vm.runInContext(ler(`kit/molde/reel/${nome}`), caixa);
  const scripts = pagina.split('<script>').slice(1).map((x) => x.split('</script>')[0]);
  for (const sc of scripts) vm.runInContext(sc, caixa);
  const { mao, pinca, palma } = caixa.__r;
  assert.equal(mao.pontos.length, 21);
  const xs = mao.pontos.map((q) => q[0]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 60, 'dedos abertos, não uma linha');
  assert.ok(Math.abs(pinca.y - palma.y) > 10, 'o soltar usa o ponto pedido');
});

// ---------- guias ----------

test('guias: quem monta sabe prender o objeto na mão, com as regras do Reel, e o avaliador olha', () => {
  const guia = ler('guias/tela-livre.md');
  for (const trecho of ['ctx.prender', 'ctx.papel', 'ctx.corda', 'ctx.sombraNaMao', "'pinca'", 'apagar', 'costas da mão', 'contra o gesto']) assert.ok(guia.includes(trecho), `tela-livre.md: ${trecho}`);
  const regua = ler('guias/regua-do-revisor.md');
  assert.ok(regua.includes('contra o gesto') || regua.includes('sentido do gesto'), 'régua do revisor olha o giro');
  assert.equal(ler('AGENTS.md'), ler('CLAUDE.md'));
  assert.ok(ler('AGENTS.md').includes('ctx.prender'));
});

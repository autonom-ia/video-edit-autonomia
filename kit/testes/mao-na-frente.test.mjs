// Issue #46: dedos na frente do objeto. A máscara da mão sai dos pontos do MediaPipe, nunca da cor
// da pele; o vídeo da mão é o recorte da pessoa vezes essa máscara, por cima do objeto da tela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { desenharMaos, encostarNaImagem, mascarasDoTrecho, maoComForca, ladosDaMao, iou, preencherVaos, contaDasMaos } from '../scripts/lib/mao-na-frente.mjs';
import { conferirMaos, marcaDoVideoDaMao, trechosDasMaos, juntarMaoAoRecorte } from '../scripts/lib/maos.mjs';
import { ffmpegBin } from '../scripts/lib/ffmpeg.mjs';
import { spawnSync } from 'node:child_process';
import { trechosDoRecorte } from '../scripts/lib/recorte.mjs';
import { montarTelas } from '../scripts/lib/composicao.mjs';
import { validarCenas } from '../scripts/lib/cenas.mjs';
import { camadaDaTela, pedeMaos, maoNaFrente } from '../scripts/lib/telas-livres.mjs';
import { MAO_NA_FRENTE, MAOS } from '../scripts/lib/regras.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..', '..');

// Uma mão aberta, de pé, com a palma em (cx, cy) e a largura da palma w (pixels do take).
function maoAberta(cx, cy, w = 100) {
  const p = Array.from({ length: 21 }, () => [cx, cy]);
  p[0] = [cx, cy + 0.9 * w];
  const dedos = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const xs = [-0.75, -0.45, -0.15, 0.15, 0.45];
  dedos.forEach((d, k) => {
    d.forEach((i, j) => {
      const polegar = k === 0;
      p[i] = [cx + xs[k] * w * (polegar ? 1 + 0.25 * j : 1), cy + (polegar ? 0.4 * w - 0.25 * w * j : -0.1 * w - 0.32 * w * j)];
    });
  });
  // a largura da palma é a distância entre as juntas do indicador (5) e do mindinho (17)
  return { palma: [cx, cy], tamanho: w, angulo: 0, pontos: p };
}

const livre = (id, campos, entra = 1, sai = 4) => ({ id, tipo: 'livre', campos: { arquivo: `telas-livres/${id}.html`, descricao: 'x', entrada: 'propria', ...campos }, entra, sai });

function projetoTemporario(arquivos) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-46-'));
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    fs.mkdirSync(path.dirname(path.join(pasta, rel)), { recursive: true });
    fs.writeFileSync(path.join(pasta, rel), conteudo);
  }
  return pasta;
}

const fragmento = (id) => `<canvas></canvas><script>window.__telaLivre = window.__telaLivre || {}; window.__telaLivre['${id}'] = function (tl, ctx) {};</script>`;
const cenasCom = (telas) => ({
  versao: 1,
  duracao_alvo_s: 10,
  titulo_gancho: { texto: 'Este Reel saiu de 3 frases' },
  cenas: [
    { id: 'c01', fala: 'Abro o Codex e colo a frase', inicio: 0, fim: 5, faixa: 0, tela: null },
    { id: 'c02', fala: 'E ele monta tudo sozinho', inicio: 5, fim: 10, faixa: 0, tela: null },
  ],
  telas,
});

// ---------- tabela de cenas ----------

test('"mao_na_frente": a tela vai para trás da pessoa e pede as mãos; valor errado reprova', () => {
  const tela = livre('t01', { mao_na_frente: 'direita' });
  assert.equal(maoNaFrente(tela), 'direita');
  assert.equal(camadaDaTela(tela), 'atras');
  assert.equal(pedeMaos(tela), true);
  assert.equal(maoNaFrente(livre('t01', { mao_na_frente: 'dedo' })), null);
  assert.equal(maoNaFrente({ id: 'm', tipo: 'midia', campos: { mao_na_frente: 'ambas' } }), null);
  const pasta = projetoTemporario({ 'telas-livres/t01.html': fragmento('t01'), 'telas-livres/t02.html': fragmento('t02'), 'telas-livres/t03.html': fragmento('t03') });
  try {
    const problemas = (telas) => validarCenas(cenasCom(telas), { pastaProjeto: pasta }).problemas.map((p) => p.problema).join(' | ');
    assert.equal(problemas([livre('t01', { mao_na_frente: 'ambas' }), livre('t02', { mao_na_frente: 'maior', camada: 'atras', maos: true }, 6, 8)]), '');
    const ruins = problemas([livre('t01', { mao_na_frente: 'dedos' }), livre('t02', { mao_na_frente: 'ambas', camada: 'frente' }, 5.5, 6.5), livre('t03', { mao_na_frente: 'esquerda', maos: false }, 7, 8)]);
    assert.ok(ruins.includes('"mao_na_frente" é "ambas", "maior", "esquerda" ou "direita"'), ruins);
    assert.ok(ruins.includes('tire "camada": "frente"'), ruins);
    assert.ok(ruins.includes('tire "maos": false'), ruins);
    const midia = validarCenas(cenasCom([{ id: 'm1', tipo: 'midia', campos: { arquivo: 'midia/x.png', descricao: 'x', mao_na_frente: 'ambas' }, entra: 1, sai: 2 }]), { pastaProjeto: pasta }).problemas.map((p) => p.problema).join(' | ');
    assert.ok(midia.includes('"mao_na_frente" são só da tela livre'), midia);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('"mao_na_frente": o recorte e a medida das mãos cobrem a tela', () => {
  const telas = [livre('t01', { mao_na_frente: 'ambas' }, 1, 4)];
  assert.deepEqual(trechosDoRecorte([], [], telas).map((t) => t.id), ['t01']);
  assert.deepEqual(trechosDasMaos(telas).map((t) => t.id), ['t01']);
});

// ---------- a forma da mão ----------

test('a forma da mão: dedos, palma e punho entram; o espaço entre dedos abertos fica de fora', () => {
  const W = 400;
  const H = 400;
  const mao = maoAberta(200, 230, 100);
  const m = desenharMaos([mao], { largura: W, altura: H, escala: 1 });
  const em = (p) => m[Math.round(p[1]) * W + Math.round(p[0])];
  for (const i of [4, 8, 12, 16, 20, 6, 10, 14, 18]) assert.ok(em(mao.pontos[i]) > 0.99, `ponto ${i}: ${em(mao.pontos[i])}`);
  assert.ok(em([200, 230]) > 0.99, 'meio da palma');
  assert.ok(em([200, 230 + 1.05 * 100]) > 0.99, 'o punho, logo abaixo do pulso');
  // entre a ponta do indicador e a do médio (dedos abertos, 30 px entre eles): fora
  const entre = [(mao.pontos[8][0] + mao.pontos[12][0]) / 2, mao.pontos[8][1]];
  assert.ok(em(entre) < 0.5, `entre os dedos: ${em(entre)}`);
  assert.ok(em([20, 20]) === 0, 'longe da mão');
  // borda suave: há valores entre 0 e 1
  assert.ok(Array.from(m).some((v) => v > 0.05 && v < 0.95));
});

test('vão fechado pequeno (punho cerrado) é preenchido; vão aberto e vão grande ficam', () => {
  const lc = 30;
  const ac = 30;
  const anel = (furo) => {
    const m = new Float32Array(lc * ac);
    for (let y = 2; y < 28; y += 1) for (let x = 2; x < 28; x += 1) m[y * lc + x] = 1;
    for (let y = 15 - furo; y < 15 + furo; y += 1) for (let x = 15 - furo; x < 15 + furo; x += 1) m[y * lc + x] = 0;
    return m;
  };
  const pequeno = anel(3);
  preencherVaos(pequeno, lc, ac, 100);
  assert.equal(pequeno[15 * lc + 15], 1, 'vão de 36 px, limite 100: preenche');
  const grande = anel(8);
  preencherVaos(grande, lc, ac, 100);
  assert.equal(grande[15 * lc + 15], 0, 'vão de 256 px: fica (o anel de um "ok")');
  const aberto = anel(3);
  for (let x = 15; x < lc; x += 1) aberto[15 * lc + x] = 0;
  preencherVaos(aberto, lc, ac, 100);
  assert.equal(aberto[15 * lc + 15], 0, 'vão ligado à borda: é espaço entre dedos, fica');
});

test('rampa em volta do vão preenchido vira mão cheia (sem fio do objeto por dentro do punho)', () => {
  const lc = 20;
  const ac = 20;
  const m = new Float32Array(lc * ac).fill(1);
  for (let y = 8; y < 12; y += 1) for (let x = 8; x < 12; x += 1) m[y * lc + x] = 0;
  for (const k of [7 * lc + 9, 12 * lc + 9, 9 * lc + 7, 9 * lc + 12]) m[k] = 0.6;
  preencherVaos(m, lc, ac, 50, 2);
  assert.ok(Array.from(m).every((v) => v === 1), 'tudo 1');
});

test('rampa em volta do vão sobe para dentro da mão e para no alto do dedo (não desce até o contorno de fora)', () => {
  // um dedo de 9 px de largura (colunas 4 a 12) que não chega a 1: sobe de 0,5 junto ao vão até 0,9
  // no meio e desce até 0,1 do outro lado. O vão (colunas 1 a 3) é fechado pela coluna 0 e pelas
  // linhas de cima e de baixo, cheias; à direita do dedo, o fundo encosta na borda da caixa.
  const lc = 20;
  const ac = 12;
  const perfil = [0, 0, 0, 0, 0.5, 0.6, 0.7, 0.8, 0.9, 0.7, 0.5, 0.3, 0.1];
  const m = new Float32Array(lc * ac);
  for (let y = 0; y < ac; y += 1) {
    for (let x = 0; x < lc; x += 1) {
      const parede = x === 0 || ((y === 0 || y === ac - 1) && x < 4);
      m[y * lc + x] = parede ? 1 : x < perfil.length ? perfil[x] : 0;
    }
  }
  preencherVaos(m, lc, ac, 100, 12);
  const meio = 6 * lc;
  assert.equal(m[meio + 1], 1, 'o vão fica cheio');
  assert.equal(m[meio + 4], 1, 'a rampa junto ao vão vira mão cheia');
  assert.equal(m[meio + 8], 1, 'até o alto do dedo');
  assert.ok(m[meio + 10] < 1 && m[meio + 12] < 1, `o outro lado do dedo fica como estava: ${m[meio + 10]}, ${m[meio + 12]}`);
  assert.equal(m[meio + 15], 0, 'o fundo de fora continua 0');
});

// ---------- borda que encosta na imagem ----------

test('a borda encosta na imagem: tira a sobra da borda, não cresce além da forma e não usa cor', () => {
  const W = 80;
  const H = 80;
  // a mão de verdade é o quadrado claro de 20 a 59; a forma desenhada vai de 17 a 62 (sobra 3 px,
  // como a rampa da borda pegando a camiseta em volta do dedo)
  const cinza = new Uint8Array(W * H).fill(40);
  for (let y = 20; y < 60; y += 1) for (let x = 20; x < 60; x += 1) cinza[y * W + x] = 200;
  const forma = () => {
    const m = new Float32Array(W * H);
    for (let y = 17; y < 63; y += 1) for (let x = 17; x < 63; x += 1) m[y * W + x] = 1;
    return m;
  };
  const op = { raio: MAO_NA_FRENTE.guiado.raio, eps: MAO_NA_FRENTE.guiado.eps };
  const m = encostarNaImagem(forma(), cinza, W, H, op);
  assert.ok(m[40 * W + 40] > 0.95 && m[40 * W + 21] > 0.95, `dentro da mão: ${m[40 * W + 40]} e ${m[40 * W + 21]}`);
  assert.ok(m[40 * W + 17] < 0.5 && m[40 * W + 18] < 0.55, `a sobra fora da mão cai pela metade ou mais: ${m[40 * W + 17]}, ${m[40 * W + 18]}`);
  assert.equal(m[40 * W + 70], 0, 'fora da forma continua 0 (nunca cresce)');
  // imagem lisa (sem borda nenhuma): a borda fica onde foi desenhada, só mais macia
  const lisa = encostarNaImagem(forma(), new Uint8Array(W * H).fill(120), W, H, op);
  assert.ok(lisa[40 * W + 40] > 0.99, 'o meio fica cheio');
  assert.ok(lisa[40 * W + 17] > 0.4 && lisa[40 * W + 17] < 0.7, `a borda continua no lugar: ${lisa[40 * W + 17]}`);
  assert.ok(lisa[40 * W + 21] > 0.75, `por dentro, perto da borda: ${lisa[40 * W + 21]}`);
  // trocar claro por escuro (pele escura e roupa clara, luva...) dá o mesmo recorte: não é cor
  const invertida = Uint8Array.from(cinza, (v) => 240 - v);
  const m2 = encostarNaImagem(forma(), invertida, W, H, op);
  assert.ok(Math.abs(m2[40 * W + 18] - m[40 * W + 18]) < 0.02 && m2[40 * W + 40] > 0.95, `invertida: ${m2[40 * W + 18]} contra ${m[40 * W + 18]}`);
});

// ---------- no tempo ----------

test('mão perdida: segura no buraco curto, some suave depois, e "ambas" segue as duas', () => {
  const quadros = [];
  for (let k = 0; k <= 9; k += 1) quadros.push({ t: k / 30, maos: [maoAberta(300, 900), maoAberta(780, 900)] });
  for (let k = 10; k <= 30; k += 1) quadros.push({ t: k / 30, maos: [maoAberta(780, 900)] });
  const { serieDaMao } = contaDasMaos();
  const esquerda = serieDaMao(quadros, 'esquerda');
  assert.equal(maoComForca(esquerda, 9 / 30, MAOS.buracoS).forca, 1);
  assert.equal(maoComForca(esquerda, 9 / 30 + 0.15, MAOS.buracoS).forca, 1, 'buraco curto: a mão segura');
  const sumindo = maoComForca(esquerda, 9 / 30 + MAOS.buracoS + MAO_NA_FRENTE.someS / 2, MAOS.buracoS);
  assert.ok(sumindo && Math.abs(sumindo.forca - 0.5) < 1e-6, JSON.stringify(sumindo && sumindo.forca));
  assert.equal(maoComForca(esquerda, 1, MAOS.buracoS), null);
  // sem o buraco, vale o MAOS.buracoS (e não some de uma vez por uma conta sem número)
  assert.deepEqual(maoComForca(esquerda, 9 / 30 + MAOS.buracoS + MAO_NA_FRENTE.someS / 2), sumindo);
  assert.deepEqual(maoComForca(esquerda, 9 / 30 + MAOS.buracoS + MAO_NA_FRENTE.someS / 2, null), sumindo);
  assert.deepEqual(ladosDaMao('ambas'), ['esquerda', 'direita']);
  assert.deepEqual(ladosDaMao('qualquer'), ['maior']);
  const W = 540;
  const H = 960;
  const mascaras = mascarasDoTrecho(quadros, { qual: 'ambas', inicio: 0, n: 31, buraco: MAOS.buracoS, largura: W, altura: H, escala: 0.5 });
  const no = (m, x, y) => m[Math.round(y * 0.5) * W + Math.round(x * 0.5)];
  assert.equal(no(mascaras.quadro(5), 300, 900), 255);
  assert.equal(no(mascaras.quadro(5), 780, 900), 255);
  assert.equal(no(mascaras.quadro(30), 300, 900), 0, 'a esquerda sumiu de vez');
  assert.equal(no(mascaras.quadro(30), 780, 900), 255, 'a direita continua');
  const semBuraco = mascarasDoTrecho(quadros, { qual: 'ambas', inicio: 0, n: 31, largura: W, altura: H, escala: 0.5 });
  for (const i of [5, 12, 30]) assert.deepEqual(semBuraco.quadro(i), mascaras.quadro(i), `quadro ${i} sem o buraco`);
  const soDireita = mascarasDoTrecho(quadros, { qual: 'direita', inicio: 0, n: 31, buraco: MAOS.buracoS, largura: W, altura: H, escala: 0.5 });
  assert.equal(no(soDireita.quadro(5), 300, 900), 0, '"direita": a esquerda não entra');
});

// ---------- vídeo da mão: marca, composição ----------

test('vídeo da mão velho (outra mão, outro recorte, outra forma) ou sem arquivo: falta', () => {
  const telas = [livre('t01', { mao_na_frente: 'ambas' }, 1, 4)];
  const [t] = trechosDasMaos(telas);
  const g = (marca) => ({ take: 'A', trechos: { t01: { inicio: t.inicio, fim: t.fim, quadros: [], ...(marca ? { mao_na_frente: marca } : {}) } } });
  const emDia = { t01: { recorte: 'R1', existe: true } };
  const ok = conferirMaos(g(marcaDoVideoDaMao('ambas', 'R1')), 'A', telas, emDia);
  assert.deepEqual([ok.faltando, ok.medir, ok.video], [[], [], []]);
  assert.deepEqual(conferirMaos(g(null), 'A', telas, emDia).video, ['t01']);
  assert.deepEqual(conferirMaos(g(marcaDoVideoDaMao('direita', 'R1')), 'A', telas, emDia).video, ['t01']);
  assert.deepEqual(conferirMaos(g(marcaDoVideoDaMao('ambas', 'R0')), 'A', telas, emDia).video, ['t01']);
  assert.deepEqual(conferirMaos(g({ ...marcaDoVideoDaMao('ambas', 'R1'), forma: '{}' }), 'A', telas, emDia).video, ['t01']);
  assert.deepEqual(conferirMaos(g(marcaDoVideoDaMao('ambas', 'R1')), 'A', telas, { t01: { recorte: 'R1', existe: false } }).faltando, ['t01']);
  const outroTake = conferirMaos(g(marcaDoVideoDaMao('ambas', 'R1')), 'B', telas, emDia);
  assert.deepEqual([outroTake.medir, outroTake.video], [['t01'], []], 'take novo: mede de novo primeiro');
  // tela que só segue a mão não precisa de vídeo
  assert.deepEqual(conferirMaos(g(null), 'A', [livre('t01', { maos: true }, 1, 4)]).faltando, []);
});

// O ffmpeg com VP9 do estúdio (o instalador põe). Sem ele, o teste do vídeo da mão é pulado.
const temFfmpeg = (() => {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return r.status === 0 && String(r.stdout).includes('libvpx-vp9');
})();

test('vídeo da mão: cada quadro do recorte leva a máscara do mesmo quadro (sem atraso)', { skip: !temFfmpeg && 'sem o ffmpeg com VP9' }, async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-46-video-'));
  try {
    const n = 12;
    const W = 64;
    const H = 64;
    // um recorte .webm com a pessoa inteira opaca, gravado como o recortar grava: o tempo em
    // milissegundos (0, 0,033, 0,067...)
    const recorte = path.join(pasta, 'r.webm');
    const r1 = spawnSync(ffmpegBin(), ['-hide_banner', '-y', '-f', 'lavfi', '-i', `color=c=white:s=${W}x${H}:r=30`, '-frames:v', String(n), '-vf', 'format=yuva420p', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '18', '-b:v', '0', recorte], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    // a máscara crua: o quadro i inteiro com o valor 20 x i
    const bruto = path.join(pasta, 'm.raw');
    const M = 16;
    fs.writeFileSync(bruto, Buffer.concat(Array.from({ length: n }, (_, i) => Buffer.alloc(M * M, 20 * i))));
    const destino = path.join(pasta, 'mao.webm');
    await juntarMaoAoRecorte({ video: recorte, bruto, n, destino, mascara: { largura: M, altura: M }, saida: { largura: W, altura: H } });
    const alfa = spawnSync(ffmpegBin(), ['-hide_banner', '-c:v', 'libvpx-vp9', '-i', destino, '-vf', 'alphaextract', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 });
    assert.equal(alfa.status, 0, String(alfa.stderr));
    assert.equal(alfa.stdout.length, n * W * H, 'um quadro de saída por quadro do recorte');
    const lidos = Array.from({ length: n }, (_, i) => alfa.stdout[i * W * H + (H / 2) * W + W / 2]);
    lidos.forEach((v, i) => assert.ok(Math.abs(v - 20 * i) <= 6, `quadro ${i}: alfa ${v}, esperado ${20 * i} (lidos ${lidos.join(',')})`));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('composição: a tela fica atrás da pessoa e por cima vai só a mão (o vídeo -mao)', () => {
  const dados = cenasCom([livre('t01', { mao_na_frente: 'esquerda' }, 1, 4)]);
  const r = montarTelas(dados, null, { recortes: { t01: { inicio: 0.867, fim: 4.367 } }, maos: { t01: [] } });
  assert.ok(r.htmlMao.includes('id="tela-t01"'), 'na camada do objeto atrás da mão');
  assert.equal(r.htmlAtras.includes('id="tela-t01"'), false);
  assert.equal(r.htmlRecortes, '', 'a pessoa inteira não vai por cima');
  assert.ok(r.htmlRecortesMao.includes(`src="assets/recorte/t01${MAO_NA_FRENTE.sufixo}.webm"`), r.htmlRecortesMao);
  assert.ok(r.htmlRecortesMao.includes('data-start="0.867"') && r.htmlRecortesMao.includes('data-duration="3.5"'), 'os mesmos quadros do recorte');
  const info = r.info.find((x) => x.id === 't01');
  assert.equal(info.maoNaFrente, 'esquerda');
  assert.equal(info.recorte, '#rec-t01');
  // tela atrás comum continua com a pessoa inteira por cima
  const comum = montarTelas(cenasCom([livre('t01', { camada: 'atras' }, 1, 4)]), null, { recortes: { t01: { inicio: 0.867, fim: 4.367 } } });
  assert.ok(comum.htmlRecortes.includes('src="assets/recorte/t01.webm"'));
  assert.equal(comum.htmlMao, '');
  assert.equal(comum.htmlRecortesMao, '');
});

test('montar: tela com "mao_na_frente" não leva o recorte inteiro (só o vídeo -mao)', async () => {
  const { recortesSoDaMao } = await import('../scripts/comandos/montar.mjs');
  const dados = cenasCom([livre('t01', { mao_na_frente: 'ambas' }, 1, 4), livre('t02', { camada: 'atras' }, 5, 8)]);
  assert.deepEqual([...recortesSoDaMao(dados)], ['t01']);
  // id repetido numa cena (que pode pedir o recorte inteiro): o recorte inteiro continua indo
  const repetido = cenasCom([livre('c01', { mao_na_frente: 'ambas' }, 1, 4)]);
  assert.deepEqual([...recortesSoDaMao(repetido)], []);
});

test('composição: cenário atrás e objeto atrás da mão no mesmo trecho (take, cenário, pessoa, objeto, mão)', () => {
  // o caso do Reel: a oficina atrás da pessoa inteira e a conta atrás dos dedos
  const telas = [livre('m1', { mao_na_frente: 'ambas' }, 1, 3), livre('a1', { camada: 'atras' }, 0.5, 4)];
  const r = montarTelas(cenasCom(telas), null, { recortes: { a1: { inicio: 0.367, fim: 4.367 }, m1: { inicio: 0.867, fim: 3.367 } }, maos: { m1: [] } });
  assert.ok(r.htmlAtras.includes('id="tela-a1"') && !r.htmlAtras.includes('id="tela-m1"'));
  assert.ok(r.htmlRecortes.includes('src="assets/recorte/a1.webm"') && !r.htmlRecortes.includes('m1'));
  assert.ok(r.htmlMao.includes('id="tela-m1"') && !r.htmlMao.includes('id="tela-a1"'));
  assert.ok(r.htmlRecortesMao.includes(`src="assets/recorte/m1${MAO_NA_FRENTE.sufixo}.webm"`) && !r.htmlRecortesMao.includes('a1'));
  // e o molde põe as quatro camadas nessa ordem, dentro do zoom
  const molde = fs.readFileSync(path.join(RAIZ, 'kit', 'molde', 'reel', 'index.tpl.html'), 'utf8');
  const ordem = ['id="take"', '{{TELAS_ATRAS}}', '{{RECORTES}}', '{{TELAS_MAO}}', '{{RECORTES_MAO}}', '<div id="ef-frentes">'].map((x) => molde.indexOf(x));
  assert.ok(ordem.every((v, i) => v >= 0 && (i === 0 || v > ordem[i - 1])), JSON.stringify(ordem));
});

test('o molde carrega a conta das mãos antes do animacao.js, e o ctx diz qual mão está na frente', () => {
  const molde = fs.readFileSync(path.join(RAIZ, 'kit', 'molde', 'reel', 'index.tpl.html'), 'utf8');
  assert.ok(molde.indexOf('maos.js') > 0 && molde.indexOf('maos.js') < molde.indexOf('animacao.js'));
  const animacao = fs.readFileSync(path.join(RAIZ, 'kit', 'molde', 'reel', 'animacao.js'), 'utf8');
  assert.ok(animacao.includes('maoNaFrente: t.maoNaFrente || null'));
  const montar = fs.readFileSync(path.join(RAIZ, 'kit', 'scripts', 'comandos', 'montar.mjs'), 'utf8');
  assert.ok(montar.includes("'maos.js'"), 'o montar copia o maos.js');
});

test('o id "<tela>-mao" fica reservado para o vídeo da mão', () => {
  const telas = [livre('t01', { mao_na_frente: 'ambas' }, 1, 4), livre(`t01${MAO_NA_FRENTE.sufixo}`, { camada: 'atras' }, 5, 6)];
  const problemas = validarCenas(cenasCom(telas)).problemas.map((p) => p.problema).join(' | ');
  assert.ok(problemas.includes(`"t01${MAO_NA_FRENTE.sufixo}"`), problemas);
  const semMao = validarCenas(cenasCom([livre('t01', { camada: 'atras' }, 1, 4), livre(`t01${MAO_NA_FRENTE.sufixo}`, { camada: 'atras' }, 5, 6)])).problemas.map((p) => p.problema).join(' | ');
  assert.equal(semMao.includes('vídeo da mão'), false, semMao);
});

test('foto da tela livre: o ctx diz qual mão fica na frente, como no vídeo', async () => {
  const { paginaDaTelaLivre } = await import('../scripts/comandos/telas.mjs');
  const projeto = { arq: (...p) => path.join(os.tmpdir(), ...p) };
  const html = '<div id="tela-t01"></div><script>window.__telaLivre = window.__telaLivre || {}; window.__telaLivre["t01"] = function (tl, ctx) {};</script>';
  assert.ok(paginaDaTelaLivre(livre('t01', { mao_na_frente: 'direita' }), html, projeto).tela.includes('maoNaFrente: "direita"'));
  assert.ok(paginaDaTelaLivre(livre('t01', { camada: 'atras' }), html, projeto).tela.includes('maoNaFrente: null'));
});

// ---------- no take de verdade ----------

// Fixture: kit/testes/fixtures/mao-na-frente.json.gz, de um take real (0 a 7,8 s, as duas mãos), só a
// região das mãos em 540 x 960: os pontos medidos pelo kit/py/maos.py, o alfa do recorte da pessoa
// (só perto das mãos; o resto foi zerado) e uma máscara de referência feita fora do kit, por cor da
// pele dentro da caixa da mão. A referência tem ajustes daquele vídeo: corta a mão direita no pulso
// de 5,2 s a 7,7 s e perdeu a mão direita de 4,9 s a 5,0 s (fora dos quadros daqui).
// A máscara do kit não vê a imagem nenhuma (só os pontos) e o recorte dá o contorno fino.
function lerFixture() {
  const dados = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(AQUI, 'fixtures', 'mao-na-frente.json.gz'))).toString('utf8'));
  const bytes = (b64) => new Uint8Array(zlib.inflateRawSync(Buffer.from(b64, 'base64')));
  return { ...dados, pessoa: dados.pessoa.map(bytes), referencia: dados.referencia.map(bytes) };
}

test('take de verdade: máscara pelos pontos x recorte bate com a máscara de referência por cor, quadro a quadro', (t) => {
  const f = lerFixture();
  const [cx, cy, cw, ch] = f.recorte;
  const n = Math.round(7.8 * f.fps);
  const mascaras = mascarasDoTrecho(f.maos, { qual: 'ambas', inicio: 0, n, buraco: MAOS.buracoS, largura: f.largura, altura: f.altura, escala: f.largura / 1080 });
  const notas = f.quadros.map((i, k) => {
    const m = mascaras.quadro(i);
    const nossa = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y += 1) for (let x = 0; x < cw; x += 1) nossa[y * cw + x] = Math.round((m[(cy + y) * f.largura + cx + x] * f.pessoa[k][y * cw + x]) / 255);
    return { quadro: i, t: Math.round((i / f.fps) * 100) / 100, iou: iou(nossa, f.referencia[k]) };
  });
  t.diagnostic(`IoU por quadro (máscara do kit x máscara de referência por cor): ${notas.map((x) => `${x.t}s=${x.iou.toFixed(2)}`).join(' ')}`);
  const media = notas.reduce((s, x) => s + x.iou, 0) / notas.length;
  t.diagnostic(`média ${media.toFixed(3)}, menor ${Math.min(...notas.map((x) => x.iou)).toFixed(3)}`);
  assert.ok(media >= 0.75, `média ${media}`);
  for (const x of notas) assert.ok(x.iou >= 0.6, `quadro ${x.quadro} (${x.t} s): IoU ${x.iou}`);
});

// ---------- guias ----------

test('guias: quem monta sabe pôr o objeto atrás da mão, na ordem certa, e o avaliador olha os dedos', async () => {
  const { reguaDoPacote } = await import('../scripts/lib/pacote.mjs');
  const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8').split('\r\n').join('\n');
  for (const rel of ['AGENTS.md', 'CLAUDE.md', 'guias/regras-de-producao.md', '.claude/skills/fazer-video/SKILL.md', '.agents/skills/fazer-video/SKILL.md', 'guias/tela-livre.md']) {
    const texto = ler(rel);
    assert.ok(texto.includes('"mao_na_frente"'), `${rel} não fala de "mao_na_frente"`);
    const recortar = texto.indexOf('./estudio recortar', texto.indexOf('"mao_na_frente"') - 400);
    assert.ok(recortar >= 0 && texto.indexOf('./estudio maos', recortar) > recortar, `${rel}: recortar antes do maos`);
  }
  const guia = ler('guias/tela-livre.md');
  for (const trecho of ['"ambas"', '"maior"', '"esquerda"', '"direita"', 'MAO_NA_FRENTE_SEM_RECORTE', 'MAOS_FALTANDO', 'ctx.maoNaFrente', 'cor de pele']) assert.ok(guia.includes(trecho), `guia da tela livre sem ${trecho}`);
  const video = reguaDoPacote(ler('guias/regua-do-revisor.md'), 'video');
  assert.ok(video.includes('atrás dos dedos'), 'a régua de vídeo não fala do objeto atrás dos dedos');
});

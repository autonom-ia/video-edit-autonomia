// Issue #47: gesto dispara o efeito. Medida do gesto na trilha das mãos, roteiro (cenas.json),
// sons e telas presos ao gesto, medida velha, tira de quadros e falha que pede o instante.
// Os dados são sintéticos: mãos desenhadas ponto a ponto, com o mesmo formato do kit/py/maos.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  medirGesto, golpes, trocas, serieDaMao, sinaisDaMao, seguirDuasMaos, validarGestos, conferirGestos, chaveDoPedido,
  sonsNosGestos, lerInstantes, trechoMedido, faixaDoInstante, trechosForaDoTake, travaDosGestos,
} from '../scripts/lib/gestos.mjs';
import { validarCenas, gestosCitados } from '../scripts/lib/cenas.mjs';
import { chamadasDeGesto, gestosForaDaTela } from '../scripts/lib/telas-livres.mjs';
import { planejarSons } from '../scripts/lib/composicao.mjs';
import { checarSonsNasTrocas } from '../scripts/lib/qa.mjs';
import { quadrosDaTira, gravarTira, listaDeConferidos, conferenciaDaTira } from '../scripts/comandos/gestos.mjs';
import { ffmpegBin } from '../scripts/lib/ffmpeg.mjs';
import { GESTOS, RITMO } from '../scripts/lib/regras.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const KIT = path.join(AQUI, '..');
const FPS = 30;

// ---------- mão de mentira ----------

// Uma mão de pé (dedos para cima), palma em (x, y), do pulso à base do médio = tam px.
// dobra: graus de cada dedo [indicador, médio, anelar, mindinho] (0 reto, 160 fechado).
// polegarNoMedio: a ponta do polegar encostada na ponta do médio (antes do estalo).
function mao(x, y, { tam = 160, dobra = [10, 10, 10, 10], polegarNoMedio = false } = {}) {
  const p = Array.from({ length: 21 }, () => [x, y]);
  const pulso = [x, y + tam * 0.55];
  p[0] = pulso;
  const bases = [5, 9, 13, 17];
  const deslocamento = [-0.36, -0.12, 0.12, 0.34];
  bases.forEach((b, k) => {
    const base = [x + deslocamento[k] * tam, pulso[1] - tam];
    p[b] = base;
    const ang = (dobra[k] * Math.PI) / 180;
    // a falange sobe da base e dobra para a frente (y cresce) conforme o ângulo
    const pip = [base[0], base[1] - 0.45 * tam];
    p[b + 1] = pip;
    const dir = [0, -1];
    const giro = [dir[0] * Math.cos(ang) - dir[1] * Math.sin(ang) * 0.2, dir[1] * Math.cos(ang) + Math.sin(ang) * 0.3];
    const norma = Math.hypot(giro[0], giro[1]) || 1;
    const u = [giro[0] / norma, giro[1] / norma];
    p[b + 2] = [pip[0] + u[0] * 0.3 * tam, pip[1] + u[1] * 0.3 * tam];
    p[b + 3] = [pip[0] + u[0] * 0.55 * tam, pip[1] + u[1] * 0.55 * tam];
  });
  p[1] = [x - 0.5 * tam, pulso[1] - 0.35 * tam];
  p[2] = [x - 0.65 * tam, pulso[1] - 0.6 * tam];
  p[3] = [x - 0.72 * tam, pulso[1] - 0.8 * tam];
  p[4] = polegarNoMedio ? [p[12][0] + 5, p[12][1] + 5] : [x - 0.78 * tam, pulso[1] - 0.95 * tam];
  return { conf: 0.95, palma: [Math.round(x), Math.round(y)], tamanho: tam, angulo: 0, pontos: p.map(([a, b]) => [Math.round(a), Math.round(b)]) };
}

// Quadros de 0 a dur segundos; fn(t) devolve a lista de mãos do quadro.
function trilha(dur, fn) {
  const quadros = [];
  for (let q = 0; q <= Math.round(dur * FPS); q += 1) {
    const t = Math.round((q / FPS) * 1000) / 1000;
    quadros.push({ t, maos: fn(t) });
  }
  return quadros;
}

const suave = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

// ---------- sinais ----------

test('sinais da mão: dedos fechados baixam a abertura; só o indicador reto sobe o aponta', () => {
  const aberta = sinaisDaMao(mao(500, 1000, { dobra: [5, 5, 5, 5] }));
  const fechada = sinaisDaMao(mao(500, 1000, { dobra: [150, 150, 150, 150] }));
  const apontando = sinaisDaMao(mao(500, 1000, { dobra: [5, 150, 150, 150] }));
  assert.ok(aberta.abertura - fechada.abertura > 60, `${aberta.abertura} x ${fechada.abertura}`);
  assert.ok(apontando.aponta > 60 && aberta.aponta < 20, `${apontando.aponta} x ${aberta.aponta}`);
  assert.ok(aberta.plausivel && fechada.plausivel);
});

test('duas mãos: a da esquerda da tela é a esquerda; uma só fica com a dona que estava perto', () => {
  const quadros = [
    { t: 0, maos: [mao(800, 1000), mao(200, 1000)] },
    { t: 0.033, maos: [mao(805, 1000)] },
    { t: 0.067, maos: [mao(210, 1000)] },
  ];
  const d = seguirDuasMaos(quadros);
  assert.equal(d[0].esquerda.palma[0], 200);
  assert.equal(d[1].direita.palma[0], 805);
  assert.equal(d[1].esquerda, null);
  assert.equal(d[2].esquerda.palma[0], 210);
});

// ---------- movimento ----------

// Mão parada em y=900 até t0, desce até y=900+dist em dur s e para.
const puxao = (t0, dur, dist) => (t) => [mao(300, 900 + dist * suave((t - t0) / dur))];

test('puxa: o fim é a parada do puxão; o início, quando a velocidade passa de 30% do pico', () => {
  const quadros = trilha(3, puxao(1.0, 0.4, 400));
  const fim = medirGesto(quadros, { id: 'p', gesto: 'puxa', de: 0.6, ate: 2, direcao: 'baixo' }, FPS);
  assert.ok(fim.ok, JSON.stringify(fim));
  // a curva suave freia mais forte perto do fim (1,4 s): parada entre 1,25 e 1,4 s
  assert.ok(fim.instante >= 1.25 && fim.instante <= 1.4, String(fim.instante));
  const ini = medirGesto(quadros, { id: 'p', gesto: 'puxa', de: 0.6, ate: 2, direcao: 'baixo', ponto: 'inicio' }, FPS);
  assert.ok(ini.ok && ini.instante >= 1.0 && ini.instante <= 1.12, String(ini.instante));
  assert.equal(ini.quadro, Math.round(ini.instante * FPS));
});

test('puxa com direção: movimento para o outro lado não conta', () => {
  const quadros = trilha(3, puxao(1.0, 0.4, -400)); // a mão sobe
  const r = medirGesto(quadros, { id: 'p', gesto: 'puxa', de: 0.6, ate: 2, direcao: 'baixo' }, FPS);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'gesto_nao_achado');
});

test('bate: o instante é o quadro em que a mão chega e volta', () => {
  // vai de x=200 a x=500 entre 1,0 e 1,3 s e volta (pico de x em 1,3 s)
  const quadros = trilha(3, (t) => {
    const ida = suave((t - 1.0) / 0.3);
    const volta = suave((t - 1.3) / 0.3);
    return [mao(200 + 300 * ida - 250 * volta, 1000 + 80 * suave((t - 1) / 0.6))];
  });
  const r = medirGesto(quadros, { id: 'b', gesto: 'bate', direcao: 'direita', de: 0.8, ate: 1.8 }, FPS);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(Math.abs(r.instante - 1.3) <= 1 / FPS + 1e-6, String(r.instante));
});

test('golpes: oscilação pequena no meio de um movimento curvo não corta o golpe', () => {
  const quadros = trilha(2, (t) => {
    const u = suave((t - 0.5) / 0.5);
    const tremida = 6 * Math.sin(t * 60);
    return [mao(200 + 400 * u + (u > 0 && u < 1 ? tremida : 0), 1000)];
  });
  const serie = serieDaMao(quadros, 'esquerda');
  const g = golpes(serie, FPS, 'direita');
  assert.equal(g.length, 1, JSON.stringify(g.map((x) => x.pico)));
});

// ---------- troca de pose ----------

test('fecha e abre: o instante é o começo da troca, não o fim', () => {
  // a mão fecha de 10 para 150 graus entre 1,0 e 1,3 s
  const fecha = trilha(2.5, (t) => {
    const d = 10 + 140 * suave((t - 1.0) / 0.3);
    return [mao(400, 1000, { dobra: [d, d, d, d] })];
  });
  const r = medirGesto(fecha, { id: 'f', gesto: 'fecha', de: 0.5, ate: 2 }, FPS);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(r.instante >= 1.0 && r.instante <= 1.15, String(r.instante));
  const abre = trilha(2.5, (t) => {
    const d = 150 - 140 * suave((t - 1.0) / 0.3);
    return [mao(400, 1000, { dobra: [d, d, d, d] })];
  });
  const a = medirGesto(abre, { id: 'a', gesto: 'abre', de: 0.5, ate: 2 }, FPS);
  assert.ok(a.ok && a.instante >= 1.0 && a.instante <= 1.15, JSON.stringify(a));
  // pedir "abre" onde a mão fecha não acha nada
  assert.equal(medirGesto(fecha, { id: 'a', gesto: 'abre', de: 0.5, ate: 2 }, FPS).ok, false);
});

test('estala: o polegar solta o médio e ele bate na palma; o instante é o meio da troca', () => {
  const quadros = trilha(2, (t) => {
    const depois = t >= 1.0;
    return [mao(300, 700, { dobra: [10, depois ? 160 : 10, 150, 150], polegarNoMedio: !depois })];
  });
  const r = medirGesto(quadros, { id: 'e', gesto: 'estala', de: 0.6, ate: 1.6 }, FPS);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(Math.abs(r.instante - 1.0) <= 1 / FPS + 1e-6, String(r.instante));
});

test('aponta: o indicador fica reto e os outros fecham', () => {
  const quadros = trilha(2, (t) => {
    const u = suave((t - 0.9) / 0.2);
    return [mao(300, 900, { dobra: [10, 10 + 140 * u, 10 + 140 * u, 10 + 140 * u] })];
  });
  const r = medirGesto(quadros, { id: 'a', gesto: 'aponta', de: 0.5, ate: 1.5 }, FPS);
  assert.ok(r.ok && r.instante >= 0.9 && r.instante <= 1.1, JSON.stringify(r));
});

// ---------- falhas: diz que falhou, não chuta ----------

test('sem mão no trecho: falha por mão pouco vista', () => {
  const quadros = trilha(2, (t) => (t < 0.3 ? [mao(300, 900)] : []));
  const r = medirGesto(quadros, { id: 'x', gesto: 'puxa', de: 0.5, ate: 1.5 }, FPS);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'mao_pouco_vista');
});

test('mão parada: falha por gesto não achado', () => {
  const quadros = trilha(2, () => [mao(300, 900)]);
  for (const gesto of ['puxa', 'bate', 'fecha', 'abre', 'estala', 'aponta']) {
    const r = medirGesto(quadros, { id: 'x', gesto, de: 0.4, ate: 1.6 }, FPS);
    assert.equal(r.ok, false, gesto);
    assert.equal(r.motivo, 'gesto_nao_achado', gesto);
  }
});

test('dois puxões iguais no trecho: falha e mostra os dois candidatos', () => {
  const quadros = trilha(3, (t) => [mao(300, 900 + 300 * suave((t - 0.6) / 0.3) - 300 * suave((t - 1.2) / 0.3) + 300 * suave((t - 1.8) / 0.3))]);
  const r = medirGesto(quadros, { id: 'x', gesto: 'puxa', direcao: 'baixo', de: 0.3, ate: 2.4 }, FPS);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'dois_gestos');
  assert.ok(r.candidatos.length >= 2);
  // com o trecho estreito, acha um só
  const um = medirGesto(quadros, { id: 'x', gesto: 'puxa', direcao: 'baixo', de: 1.5, ate: 2.4 }, FPS);
  assert.ok(um.ok, JSON.stringify(um));
});

test('a mão some (borra) bem na hora do gesto: falha em vez de chutar', () => {
  // a mão sobe rápido a partir de 1,0 s e o detector perde 4 quadros no começo do movimento
  const quadros = trilha(2.5, (t) => {
    if (t > 0.99 && t < 1.13) return [];
    return [mao(500, 1200 - 600 * suave((t - 1.0) / 0.35))];
  });
  const r = medirGesto(quadros, { id: 's', gesto: 'puxa', direcao: 'cima', ponto: 'inicio', de: 0.6, ate: 1.8 }, FPS);
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.motivo, 'mao_borrada');
  assert.ok(r.candidatos.length >= 1, 'mostra onde achou, para conferir');
});

test('mão borrada (pequena e torta) conta como falta', () => {
  const quadros = trilha(1, (t) => [mao(300, 900, { tam: t > 0.4 && t < 0.6 ? 40 : 160 })]);
  const serie = serieDaMao(quadros, 'esquerda');
  assert.ok(serie.some((s) => s.falta));
  assert.ok(serie.filter((s) => !s.falta).every((s) => s.tamanho === 160));
});

// ---------- roteiro: cenas.json ----------

function cenas(extra = {}) {
  return {
    versao: 1,
    duracao_alvo_s: 10,
    titulo_gancho: { texto: 'Um estalo e some' },
    cenas: [
      { id: 'c01', fala: 'Estalo os dedos', inicio: 0, fim: 5, faixa: 0, tela: null, sons: [{ efeito: 'pop', gesto: 'estalo' }, { efeito: 'cintilar', gesto: 'estalo', depois: 0.06 }] },
      { id: 'c02', fala: 'E pronto', inicio: 5, fim: 10, faixa: 0, tela: null },
    ],
    telas: [],
    gestos: [{ id: 'estalo', gesto: 'estala', de: 2, ate: 3.2, mao: 'esquerda', porque: 'o estalo faz ele sumir' }],
    ...extra,
  };
}
const problemas = (dados, pasta = null) => validarCenas(dados, { pastaProjeto: pasta }).problemas.map((p) => p.problema);

test('cenas: "gestos" e sons presos a um gesto passam', () => {
  assert.deepEqual(problemas(cenas()), []);
});

test('cenas: gesto errado, trecho longo, mão, direção e ponto reprovam com explicação', () => {
  const ruins = [
    { id: 'a', gesto: 'acena', de: 1, ate: 2 },
    { id: 'b', gesto: 'puxa', de: 1, ate: 5 },
    { id: 'c', gesto: 'puxa', de: 2, ate: 1 },
    { id: 'd', gesto: 'puxa', de: 1, ate: 2, mao: 'as duas' },
    { id: 'e', gesto: 'puxa', de: 1, ate: 2, direcao: 'frente' },
    { id: 'f', gesto: 'fecha', de: 1, ate: 2, direcao: 'baixo' },
    { id: 'g', gesto: 'bate', de: 1, ate: 2, ponto: 'meio' },
    { id: 'g', gesto: 'bate', de: 1, ate: 2 },
    { id: 'h i', gesto: 'bate', de: 1, ate: 2 },
    { id: 'j', gesto: 'bate', de: 1, ate: 2, quando: 'logo' },
  ];
  const p = validarGestos(ruins).map((x) => x.problema);
  for (const trecho of ['"gesto" precisa ser', 'o máximo é', '"ate" depois de "de"', '"mao" é', '"direcao" é', 'só de "puxa" e "bate"', '"ponto" é', 'id de gesto repetido', 'só pode ter letras', 'chave desconhecida', 'precisa de "direcao"']) {
    assert.ok(p.some((x) => x.includes(trecho)), `faltou: ${trecho}`);
  }
});

test('cenas: puxa e bate sem direção reprovam (a ida e a volta se confundem); com direção passam', () => {
  const sem = validarGestos([{ id: 'a', gesto: 'puxa', de: 1, ate: 2 }, { id: 'b', gesto: 'bate', mao: 'esquerda', de: 3, ate: 4 }]).map((x) => x.problema);
  assert.equal(sem.filter((x) => x.includes('precisa de "direcao"')).length, 2, JSON.stringify(sem));
  assert.deepEqual(validarGestos([{ id: 'a', gesto: 'puxa', direcao: 'baixo', de: 1, ate: 2 }, { id: 'b', gesto: 'bate', direcao: 'direita', de: 3, ate: 4 }]), []);
  // os outros gestos não têm direção
  assert.deepEqual(validarGestos([{ id: 'c', gesto: 'estala', de: 1, ate: 2 }]), []);
});

test('bate com direção: a volta do movimento não vira o toque', () => {
  // ida para a direita (mais rápida) e volta para a esquerda: o toque é a chegada da ida
  const quadros = trilha(3, (t) => [mao(200 + 300 * suave((t - 1.0) / 0.25) - 300 * suave((t - 1.3) / 0.2), 1000)]);
  const r = medirGesto(quadros, { id: 'b', gesto: 'bate', direcao: 'direita', de: 0.8, ate: 1.8 }, FPS);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(Math.abs(r.instante - 1.25) <= 2 / FPS + 1e-6, String(r.instante));
  // a volta só para (não chega e volta): para a esquerda não há toque
  const volta = medirGesto(quadros, { id: 'b', gesto: 'bate', direcao: 'esquerda', de: 0.8, ate: 1.8 }, FPS);
  assert.equal(volta.ok, false, JSON.stringify(volta));
});

test('cenas: som com "em" e "gesto", gesto que não existe e "depois" sem gesto reprovam', () => {
  const dados = cenas();
  dados.cenas[0].sons = [{ efeito: 'pop', em: 1, gesto: 'estalo' }, { efeito: 'pop', gesto: 'tapa' }, { efeito: 'pop', em: 1, depois: 0.1 }, { efeito: 'pop', gesto: 'estalo', depois: 3 }];
  const p = problemas(dados);
  assert.ok(p.some((x) => x.includes('tem "em" e "gesto"')));
  assert.ok(p.some((x) => x.includes('usa o gesto "tapa"')));
  assert.ok(p.some((x) => x.includes('só vale com "gesto"')));
  assert.ok(p.some((x) => x.includes('de -1 a 1')));
});

test('cenas: tela livre que lê ctx.gesto de um id fora da lista reprova', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-47-'));
  try {
    fs.mkdirSync(path.join(pasta, 'telas-livres'));
    fs.writeFileSync(path.join(pasta, 'telas-livres', 't01.html'), `<div></div><script>window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['t01'] = function (tl, ctx) { var a = ctx.gesto('estalo'), b = ctx.gesto("tapa"); };</script>`);
    const dados = cenas({ telas: [{ id: 't01', tipo: 'livre', campos: { arquivo: 'telas-livres/t01.html', descricao: 'clarão no estalo', entrada: 'propria' }, entra: 2, sai: 4 }] });
    const p = problemas(dados, pasta);
    assert.ok(p.some((x) => x.includes("ctx.gesto('tapa')")), JSON.stringify(p));
    assert.ok(!p.some((x) => x.includes("ctx.gesto('estalo')")));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
  assert.deepEqual(gestosCitados("ctx.gesto('a'); ctx.gesto(\"b\"); gesto('a')").sort(), ['a', 'b']);
});

test('ctx.gesto: aceita espaço e crase; id montado no código conta como chamada sem id', () => {
  const r = chamadasDeGesto("ctx.gesto( 'x' ); ctx.gesto(`y`); ctx.gesto('z'); ctx.gesto (\n 'w'\n)");
  assert.deepEqual(r.ids.sort(), ['w', 'x', 'y', 'z']);
  assert.equal(r.semId, 0);
  const dinamico = chamadasDeGesto('ids.forEach(function (id) { tl.to(el, {}, ctx.gesto(id)); }); ctx.gesto(`g${n}`); ctx.gesto(\'a\' + b)');
  assert.deepEqual(dinamico.ids, []);
  assert.equal(dinamico.semId, 3);
  // "gesto (" num texto da tela, ctx.gestos e outro nome não contam
  const texto = chamadasDeGesto('<p>Um gesto (simples)</p> ctx.gestos(1); meugesto("q"); ctx.gestoX("q")');
  assert.deepEqual(texto, { ids: [], semId: 0 });
});

test('cenas: ctx.gesto com espaço ou crase de um id fora da lista reprova; id em variável avisa', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-47-'));
  try {
    fs.mkdirSync(path.join(pasta, 'telas-livres'));
    fs.writeFileSync(path.join(pasta, 'telas-livres', 't01.html'), `<div></div><script>window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['t01'] = function (tl, ctx) { var a = ctx.gesto( 'tapa' ), b = ctx.gesto(\`puxao\`); ['estalo'].forEach(function (id) { ctx.gesto(id); }); };</script>`);
    const dados = cenas({ telas: [{ id: 't01', tipo: 'livre', campos: { arquivo: 'telas-livres/t01.html', descricao: 'clarão no estalo', entrada: 'propria' }, entra: 2, sai: 4 }] });
    const r = validarCenas(dados, { pastaProjeto: pasta });
    const p = r.problemas.map((x) => x.problema);
    assert.ok(p.some((x) => x.includes("ctx.gesto('tapa')")), JSON.stringify(p));
    assert.ok(p.some((x) => x.includes("ctx.gesto('puxao')")), JSON.stringify(p));
    const semId = r.avisos.filter((a) => a.codigo === 'GESTO_SEM_ID_ESCRITO');
    assert.equal(semId.length, 1, JSON.stringify(r.avisos));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

// ---------- medida guardada, sons e tira ----------

test('medida velha: mudou o trecho, o take ou falhou sem instante, o gesto falta', () => {
  const pedido = cenas().gestos[0];
  const guardado = { take: 'abc', gestos: { estalo: { chave: chaveDoPedido(pedido), situacao: 'medido', instante: 2.5, conferido: true } } };
  assert.deepEqual(conferirGestos(guardado, 'abc', [pedido]), { instantes: { estalo: 2.5 }, faltando: [], semConferir: [] });
  assert.deepEqual(conferirGestos(guardado, 'outro-take', [pedido]).faltando, ['estalo']);
  assert.deepEqual(conferirGestos(guardado, 'abc', [{ ...pedido, ate: 3.5 }]).faltando, ['estalo']);
  const falhou = { take: 'abc', gestos: { estalo: { chave: chaveDoPedido(pedido), situacao: 'falhou', motivo: 'mao_borrada' } } };
  assert.deepEqual(conferirGestos(falhou, 'abc', [pedido]).faltando, ['estalo']);
  const manual = { take: 'abc', gestos: { estalo: { chave: chaveDoPedido(pedido), situacao: 'manual', instante: 2.6, conferido: false } } };
  assert.deepEqual(conferirGestos(manual, 'abc', [pedido]), { instantes: { estalo: 2.6 }, faltando: [], semConferir: ['estalo'] });
});

test('som preso a um gesto bate no quadro medido, mesmo perto da chegada de uma tela', () => {
  const dados = sonsNosGestos(cenas(), { estalo: 2.5 });
  assert.deepEqual(dados.cenas[0].sons.map((s) => s.em), [2.5, 2.56]);
  const telasInfo = [{ id: 't01', tipo: 'livre', entrada: 2.43, entra: 2.56, sai: 4, itens: [] }];
  const sons = planejarSons({ dados, eventosFaixa: [], telasInfo, zoomEv: [], cta: null, duracao: 10 });
  const doGesto = sons.filter((s) => String(s.motivo).includes('gesto'));
  assert.equal(doGesto.length, 2);
  assert.ok(doGesto.some((s) => s.efeito === 'pop' && Math.abs(s.golpe - 2.5) < 1e-6), JSON.stringify(doGesto));
});

test('som de gesto a 3 quadros da chegada de uma tela não apaga o som da chegada (o QA passa)', () => {
  const entra = 5;
  const entrada = entra - RITMO.antecipacaoCardS;
  const telas = [{ id: 't01', tipo: 'livre', entra, sai: 8 }];
  const telasInfo = [{ id: 't01', tipo: 'livre', entra, entrada, sai: 8, itens: [] }];
  for (const desvio of [-0.1, 0.1, -3 / FPS, 4 / FPS]) {
    const roteiro = { cenas: [{ id: 'c01', inicio: 0, fim: 10, sons: [{ efeito: 'impacto-medio', gesto: 'g' }] }] };
    const dados = sonsNosGestos(roteiro, { g: entrada + desvio });
    const sons = planejarSons({ dados, eventosFaixa: [], telasInfo, zoomEv: [], cta: null, duracao: 10 });
    const chegada = sons.filter((s) => s.motivo === 'tela t01' && Math.abs(s.golpe - entrada) < 1e-3);
    assert.ok(chegada.length, `desvio ${desvio}: ${JSON.stringify(sons)}`);
    assert.ok(sons.some((s) => s.motivo === 'cena c01, gesto' && Math.abs(s.golpe - (entrada + desvio)) < 2e-3));
    assert.deepEqual(checarSonsNasTrocas(telas, sons), [], `desvio ${desvio}`);
  }
  // no mesmo quadro da chegada, o som do gesto toma o lugar do automático (um golpe só)
  const dados = sonsNosGestos({ cenas: [{ id: 'c01', inicio: 0, fim: 10, sons: [{ efeito: 'impacto-medio', gesto: 'g' }] }] }, { g: entrada + 0.01 });
  const sons = planejarSons({ dados, eventosFaixa: [], telasInfo, zoomEv: [], cta: null, duracao: 10 });
  assert.equal(sons.filter((s) => s.motivo === 'tela t01' && s.golpe < entrada + 0.2).length, 0, JSON.stringify(sons));
  assert.deepEqual(checarSonsNasTrocas(telas, sons), []);
});

test('--instante: id= sem valor é erro, não 0 s', () => {
  assert.deepEqual(lerInstantes('estalo='), { valores: {}, erros: ['estalo='] });
  assert.deepEqual(lerInstantes('estalo= , tapa=2').erros, ['estalo=']);
  assert.deepEqual(lerInstantes('tapa=0').valores, { tapa: 0 });
});

test('--instante: aceito até a folga que a tira mostra, sem passar do fim do take', () => {
  assert.deepEqual(faixaDoInstante({ de: 2, ate: 3.2 }, 52.5), { de: 2 - GESTOS.folgaS, ate: 3.2 + GESTOS.folgaS });
  assert.deepEqual(faixaDoInstante({ de: 0.1, ate: 52.4 }, 52.5), { de: 0, ate: 52.5 });
  // a tira de 4 quadros para cada lado cabe na folga
  assert.ok(GESTOS.tiraQuadros / FPS <= GESTOS.folgaS);
});

test('trecho de gesto que passa do fim do take reprova antes de medir', () => {
  const pedidos = [{ id: 'a', gesto: 'estala', de: 50, ate: 52 }, { id: 'b', gesto: 'estala', de: 59.6, ate: 63.4 }, { id: 'c', gesto: 'estala', de: 51, ate: 52.51 }];
  assert.deepEqual(trechosForaDoTake(pedidos, 52.5, FPS).map((x) => x.id), ['b']);
  assert.deepEqual(trechosForaDoTake(pedidos, NaN, FPS), []);
});

test('prévia e render: gesto sem tira conferida, ou que mudou depois do montar, trava', () => {
  const pedido = cenas().gestos[0];
  const chave = chaveDoPedido(pedido);
  const conferido = { take: 'abc', gestos: { estalo: { chave, situacao: 'medido', instante: 2.5, conferido: true } } };
  assert.deepEqual(travaDosGestos(conferido, 'abc', [pedido], { estalo: 2.5 }), { faltando: [], semConferir: [], mudaram: [] });
  const semConferir = { take: 'abc', gestos: { estalo: { chave, situacao: 'medido', instante: 2.5, conferido: false } } };
  assert.deepEqual(travaDosGestos(semConferir, 'abc', [pedido], { estalo: 2.5 }).semConferir, ['estalo']);
  // instante mudou depois do montar, ou composição sem registro dos gestos
  assert.deepEqual(travaDosGestos(conferido, 'abc', [pedido], { estalo: 2.4 }).mudaram, ['estalo']);
  assert.deepEqual(travaDosGestos(conferido, 'abc', [pedido], null).mudaram, ['estalo']);
  assert.deepEqual(travaDosGestos(conferido, 'outro', [pedido], { estalo: 2.5 }).faltando, ['estalo']);
});

test('montar: gesto que a tela usa fora do tempo em que ela está no ar avisa', () => {
  const telas = [{ id: 't01', tipo: 'livre', entra: 2, sai: 4 }, { id: 't02', tipo: 'livre', entra: 6, sai: 7 }];
  const livres = { t01: "ctx.gesto('estalo'); ctx.gesto('tapa')", t02: "ctx.gesto('estalo')" };
  const fora = gestosForaDaTela(telas, livres, { estalo: 2.5, tapa: 4.2 });
  // tapa em 4,2 s ainda está na saída da t01 (sai + 0,36 s); estalo em 2,5 s está antes da t02
  assert.deepEqual(fora.map((f) => `${f.tela}:${f.gesto}`), ['t02:estalo']);
});

test('--instante: id=segundos separados por vírgula; valor errado volta como erro', () => {
  assert.deepEqual(lerInstantes('estalo=15.7, tapa=21.35'), { valores: { estalo: 15.7, tapa: 21.35 }, erros: [] });
  // vírgula separa gestos: "15,7" vira o gesto "estalo=15" e um "7" solto, que volta como erro
  assert.deepEqual(lerInstantes('estalo=15,7').erros, ['7']);
  assert.deepEqual(lerInstantes('estalo').erros, ['estalo']);
  assert.deepEqual(lerInstantes(undefined), { valores: {}, erros: [] });
});

test('tira de quadros: 4 quadros antes e depois, o do gesto no meio; sem instante cobre o trecho', () => {
  const t = quadrosDaTira({ quadro: 471, fps: FPS });
  assert.equal(t.lista.length, 2 * GESTOS.tiraQuadros + 1);
  assert.equal(t.lista[t.destaque], 471);
  const comeco = quadrosDaTira({ quadro: 2, fps: FPS });
  assert.equal(comeco.lista[0], 0);
  assert.equal(comeco.lista[comeco.destaque], 2);
  const trecho = quadrosDaTira({ quadro: undefined, de: 25.9, ate: 26.8, fps: FPS });
  assert.equal(trecho.destaque, -1);
  assert.ok(trecho.lista.length <= 12 && trecho.lista[0] === 777);
  assert.deepEqual(trechoMedido({ de: 0.2, ate: 1 }), { inicio: 0, fim: 1 + GESTOS.folgaS });
  // a tira não passa do último quadro do take
  const fim = quadrosDaTira({ quadro: 1574, fps: FPS, ultimo: 1575 });
  assert.equal(fim.lista[fim.lista.length - 1], 1575);
  assert.equal(fim.lista[fim.destaque], 1574);
  // instante na última metade de quadro (52,49 s num take de 1575 quadros) arredonda para o
  // quadro 1575, que não existe: a tira contorna o último quadro do take
  const passou = quadrosDaTira({ quadro: 1575, fps: FPS, ultimo: 1574 });
  assert.deepEqual(passou.lista, [1570, 1571, 1572, 1573, 1574]);
  assert.equal(passou.lista[passou.destaque], 1574);
  // a tira de falha cobre o trecho medido (com a folga), onde o --instante é aceito
  const medido = trechoMedido({ de: 25.9, ate: 26.8 });
  const falha = quadrosDaTira({ quadro: undefined, de: medido.inicio, ate: medido.fim, fps: FPS });
  assert.ok(falha.lista.length <= GESTOS.tiraMaxQuadros);
  assert.equal(falha.lista[0], Math.round(medido.inicio * FPS));
  assert.ok(falha.lista[falha.lista.length - 1] >= Math.round(medido.fim * FPS) - falha.passo + 1);
});

test('--conferido: sem ids ou com id que não existe reprova; a mesma tira guarda a conferência', () => {
  const ids = ['estalo', 'tapa'];
  assert.deepEqual(listaDeConferidos(undefined, ids), []);
  assert.deepEqual(listaDeConferidos('todos', ids), ids);
  assert.deepEqual(listaDeConferidos('tapa', ids), ['tapa']);
  for (const valor of [true, '', ' , ']) assert.throws(() => listaDeConferidos(valor, ids), (e) => e.codigo === 'GESTO_CONFERIDO_INVALIDO');
  assert.throws(() => listaDeConferidos('estalo,tapinha', ids), (e) => e.codigo === 'GESTO_CONFERIDO_INVALIDO' && e.dados.valores.join() === 'tapinha');
  // o mesmo --instante de novo (ou o --tudo que mediu o mesmo quadro): a tira não muda e continua conferida
  assert.equal(conferenciaDaTira({ mesmaTira: true, situacao: 'manual', conferidoAntes: true, pedidoAgora: false }), true);
  assert.equal(conferenciaDaTira({ mesmaTira: true, situacao: 'medido', conferidoAntes: false, pedidoAgora: true }), true);
  // tira nova precisa ser olhada de novo, mesmo com --conferido na mesma rodada
  assert.equal(conferenciaDaTira({ mesmaTira: false, situacao: 'manual', conferidoAntes: true, pedidoAgora: true }), false);
  assert.equal(conferenciaDaTira({ mesmaTira: true, situacao: 'falhou', conferidoAntes: true, pedidoAgora: true }), false);
});

test('cenas: "todos" não pode ser id de gesto (é a palavra do --conferido)', () => {
  const problemas = validarGestos([{ id: 'todos', gesto: 'estala', de: 1, ate: 2 }]);
  assert.ok(problemas.some((p) => p.problema.includes('"todos"')), JSON.stringify(problemas));
});

// Regressão no take de teste: a trilha das mãos medida pelo kit/py/maos.py nos trechos dos 9
// gestos do Reel "Franquia em 5 segundos" e os instantes conferidos à mão quadro a quadro naquele
// Reel. Os limites do detector (GESTOS) foram calibrados neste mesmo take: isto pega regressão,
// não prova o acerto em outro vídeo (para isso falta um segundo take conferido).
test('take de teste: 8 de 9 gestos a até 2 quadros do conferido à mão; o nono falha sem chutar', () => {
  const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(AQUI, 'fixtures', 'gestos-take-de-teste.json.gz'))).toString('utf8'));
  const conferidos = { rasga: 4.45, solta: 7.83, estalo: 15.7, tap1: 21.35, tap2: 23.13, pega: 31.2, puxa: 32.16, joga: 39.88 };
  assert.deepEqual(validarGestos(fixture.gestos), []);
  for (const g of fixture.gestos) {
    const r = medirGesto(fixture.trechos[g.id].quadros, g, FPS);
    if (conferidos[g.id] === undefined) {
      // baixa: a mão borra bem na hora do gesto, e o comando pede o instante
      assert.equal(r.ok, false, g.id);
      assert.equal(r.motivo, 'mao_borrada', g.id);
      continue;
    }
    assert.ok(r.ok, `${g.id}: ${r.motivo}`);
    const erro = r.quadro - Math.round(conferidos[g.id] * FPS);
    assert.ok(Math.abs(erro) <= 2, `${g.id}: ${erro} quadros`);
  }
});

// Vídeo de teste (120 px de largura) em que cada quadro N tem uma barra branca nas colunas 2N e
// 2N+1 (fundo escuro). Na tira, cada quadro tem GESTOS.tiraLarguraPx de largura (k vezes 120): a
// barra do quadro N vai das colunas 2Nk a (2N+2)k, com o meio em (2N+1)k.
function temFfmpeg() {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-version'], { encoding: 'utf8' });
  return r.status === 0;
}
function videoNumerado(arquivo) {
  const fonte = ['-f', 'lavfi', '-i', "nullsrc=s=120x64:r=30:d=2,format=yuv420p,geq=lum='if(between(X,2*N,2*N+1),235,16)':cb=128:cr=128"];
  for (const codec of [['-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p'], ['-c:v', 'mpeg4', '-q:v', '2']]) {
    const r = spawnSync(ffmpegBin(), ['-hide_banner', '-y', '-v', 'error', ...fonte, ...codec, arquivo], { encoding: 'utf8' });
    if (r.status === 0 && fs.existsSync(arquivo)) return;
  }
  throw new Error('não consegui gerar o vídeo de teste');
}
// O quadro do vídeo que aparece em cada célula da tira: a coluna mais clara da célula.
function quadrosNaTira(jpg, celulas) {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-v', 'error', '-i', jpg, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  const celula = GESTOS.tiraLarguraPx;
  const k = celula / 120;
  const largura = celula * celulas;
  const altura = r.stdout.length / largura;
  const achados = [];
  for (let c = 0; c < celulas; c += 1) {
    let melhor = -1;
    let coluna = 0;
    for (let x = 0; x < celula; x += 1) {
      let soma = 0;
      for (let y = 20; y < altura - 20; y += 1) soma += r.stdout[y * largura + c * celula + x];
      if (soma > melhor) {
        melhor = soma;
        coluna = x;
      }
    }
    achados.push(Math.round(((coluna + 0.5) / k - 1) / 2));
  }
  return achados;
}

test('tira de quadros no vídeo: cada célula é o quadro da lista e o contorno cai no quadro do gesto', { skip: !temFfmpeg() && 'sem ffmpeg nesta máquina' }, async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-47-tira-'));
  try {
    const video = path.join(pasta, 'take.mp4');
    videoNumerado(video);
    // 30 e 32: o primeiro quadro da tira (26 e 28) tem o tempo arredondado para cima em milésimos
    for (const quadro of [12, 30, 31, 32]) {
      const tira = quadrosDaTira({ quadro, fps: FPS });
      const jpg = path.join(pasta, `q${quadro}.jpg`);
      await gravarTira(video, jpg, tira, FPS);
      const vistos = quadrosNaTira(jpg, tira.lista.length);
      assert.deepEqual(vistos, tira.lista, `quadro ${quadro}`);
      assert.equal(vistos[tira.destaque], quadro);
    }
    // tira de falha (quadros espaçados), começando num quadro de tempo arredondado para cima
    const falha = quadrosDaTira({ quadro: undefined, de: 26 / FPS, ate: 1.8, fps: FPS });
    assert.ok(falha.passo > 1);
    const jpg = path.join(pasta, 'falha.jpg');
    await gravarTira(video, jpg, falha, FPS);
    assert.deepEqual(quadrosNaTira(jpg, falha.lista.length), falha.lista);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

// O montar põe o maos.js antes do animacao.js (a conta das mãos fica num arquivo só, Issue #46).
function rodarMotor(caixa) {
  vm.createContext(caixa);
  vm.runInContext(fs.readFileSync(path.join(KIT, 'molde', 'reel', 'maos.js'), 'utf8'), caixa);
  vm.runInContext(fs.readFileSync(path.join(KIT, 'molde', 'reel', 'animacao.js'), 'utf8'), caixa);
}

test('motor: ctx.gesto devolve o instante medido; id desconhecido para com erro (não vira o começo do vídeo)', () => {
  const tela = { id: 't01', sel: '#tela-t01', tipo: 'livre', entrada: 0, entra: 0, sai: 2, itens: [], barra: null, faixa: 0, entradaPropria: true, camada: 'frente' };
  const D = { duracao: 10, faixas: [], zoom: [], zoomOrigem: null, legendas: [], telas: [tela], gancho: { fim: 0 }, cta: null, efeitos: [], serie: null, ease: 'none', maosBuraco: 0.2, gestos: { estalo: 15.7 } };
  const tl = new Proxy({}, { get: (_, nome) => (nome === 'then' ? undefined : () => tl) });
  const caixa = {
    window: { addEventListener: () => {} },
    document: {
      getElementById: (id) => (id === 'dados-reel' ? { textContent: JSON.stringify(D) } : null),
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    gsap: { timeline: () => tl, set: () => {} },
  };
  caixa.window.document = caixa.document;
  let ctx = null;
  caixa.window.__telaLivre = { t01: (_tl, c) => { ctx = c; } };
  rodarMotor(caixa);
  assert.equal(ctx.gesto('estalo'), 15.7);
  assert.throws(() => ctx.gesto('tapa'), (e) => e.message.includes('"tapa"') && e.message.includes('./estudio gestos'));
});

test('motor: tela livre que dá erro (gesto fora da lista em variável) perde só a própria animação', () => {
  const tela = (id) => ({ id, sel: `#tela-${id}`, tipo: 'livre', entrada: 0, entra: 0, sai: 2, itens: [], barra: null, faixa: 0, entradaPropria: true, camada: 'frente' });
  const D = { duracao: 10, faixas: [], zoom: [], zoomOrigem: null, legendas: [], telas: [tela('t01'), tela('t02')], gancho: { fim: 0 }, cta: null, efeitos: [], serie: null, ease: 'none', maosBuraco: 0.2, gestos: { estalo: 1 } };
  const tl = new Proxy({}, { get: (_, nome) => (nome === 'then' ? undefined : () => tl) });
  const erros = [];
  const ouvintes = {};
  const caixa = {
    window: { addEventListener: (nome, fn) => { ouvintes[nome] = fn; }, console: { error: (m) => erros.push(m) } },
    document: {
      getElementById: (id) => (id === 'dados-reel' ? { textContent: JSON.stringify(D) } : null),
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    gsap: { timeline: () => tl, set: () => {} },
  };
  caixa.window.document = caixa.document;
  const desenhados = [];
  const id = 'tapa';
  caixa.window.__telaLivre = {
    t01: (_tl, c) => { c.desenhar((t) => { desenhados.push(['t01', t]); throw new Error('quebrou'); }); c.gesto(id); },
    t02: (_tl, c) => { c.desenhar((t) => desenhados.push(['t02', t])); },
  };
  rodarMotor(caixa);
  // a linha do tempo foi registrada e a outra tela foi montada
  assert.equal(caixa.window.__timelines.main, tl);
  assert.equal(erros.length, 1);
  assert.ok(erros[0].includes('t01') && erros[0].includes('"tapa"'), erros[0]);
  // um desenho que dá erro não impede os outros no mesmo quadro, e o erro sai uma vez só
  ouvintes['hf-seek']({ detail: { time: 0.5 } });
  ouvintes['hf-seek']({ detail: { time: 0.6 } });
  assert.deepEqual(desenhados, [['t01', 0.5], ['t02', 0.5], ['t01', 0.6], ['t02', 0.6]]);
  assert.equal(erros.length, 2);
  assert.ok(erros[1].includes('t01') && erros[1].includes('quebrou'), erros[1]);
});

test('guias: quem monta sabe medir o gesto e o avaliador confere o efeito no gesto', () => {
  const ler = (...p) => fs.readFileSync(path.join(KIT, '..', ...p), 'utf8');
  assert.ok(ler('guias', 'tela-livre.md').includes('./estudio gestos'));
  assert.ok(ler('AGENTS.md').includes('./estudio gestos'));
  assert.ok(ler('.claude', 'skills', 'fazer-video', 'SKILL.md').includes('./estudio gestos'));
  assert.ok(ler('guias', 'regua-do-revisor.md').includes('gesto'));
});

// Ritmo das pausas e boca contra voz (Issue #50). Os números de fala vêm do Reel real de 05/12/2026
// ("Franquia em 5 segundos"): o take tinha pausas de 0,2 a 1,7 s entre as falas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  planejarCorte, pausasParaMedir, bocaMexeNaPausa, noBruto, cortesSecos, falaNoTake,
  conferirZoomSeco, conferirSincronia, segmentosDoCorte, planoExato,
} from '../scripts/lib/ritmo.mjs';
import { grafoDeCorte } from '../scripts/comandos/cortar.mjs';
import { trechosSemCitar } from '../scripts/comandos/sincronia.mjs';
import { validarCom } from '../scripts/lib/validar.mjs';
import { PAUSA, SINCRONIA, MASTER } from '../scripts/lib/regras.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..', '..');
const FPS = MASTER.fps;
const perto = (a, b, tol = 0.002) => Math.abs(a - b) <= tol;

// Fala do bruto: duas frases com uma pausa de 0,8 s no meio (10,0 a 10,8) e outra mais adiante.
const FALA = [
  { inicio: 0.4, fim: 9.85 },
  { inicio: 10.95, fim: 18.2 },
  { inicio: 19.3, fim: 25 },
];
const TRECHOS = [
  { inicio: 0.3, fim: 10.0 },
  { inicio: 10.8, fim: 18.35, emenda: 'acelerada' },
  { inicio: 19.15, fim: 25.1, emenda: 'acelerada' },
];
const parada = () => false;

test('pausa acelerada: a imagem corre em quadros inteiros e a voz fica com as pontas da pausa', () => {
  const plano = planejarCorte(TRECHOS, { fala: FALA, bocaMexe: parada });
  assert.deepEqual(plano.avisos, []);
  const pausas = plano.segmentos.filter((s) => s.tipo === 'pausa');
  assert.equal(pausas.length, 2);
  const p = pausas[0];
  assert.deepEqual(p.bruto, [10.0, 10.8]);
  assert.equal(p.quadros, Math.round(0.8 * PAUSA.fator * FPS));
  assert.ok(perto(p.take[1] - p.take[0], p.quadros / FPS), 'dura quadros inteiros');
  // metade da pausa no vídeo vem do rabo da frase de antes, a outra metade da respiração da próxima
  assert.equal(p.voz[0][0], 10.0);
  assert.equal(p.voz[1][1], 10.8);
  assert.ok(perto(p.voz[0][1] - p.voz[0][0] + (p.voz[1][1] - p.voz[1][0]), p.quadros / FPS));
  // os pedaços do take se encostam, sem buraco
  plano.segmentos.forEach((s, k) => {
    if (k) assert.equal(s.take[0], plano.segmentos[k - 1].take[1]);
  });
  assert.deepEqual(plano.emendas.map((e) => e.tipo), ['acelerada', 'acelerada']);
});

test('sem "emenda", tudo continua em corte seco, como antes', () => {
  const plano = planejarCorte(TRECHOS.map(({ inicio, fim }) => ({ inicio, fim })), { fala: FALA });
  assert.ok(plano.segmentos.every((s) => s.tipo === 'trecho'));
  // 9,7 s são 291 quadros; 7,55 s viram 227 quadros (o fim anda meio quadro, no máximo)
  assert.deepEqual(cortesSecos(plano.segmentos), [9.7, 17.267]);
});

test('cada pedaço do plano dura quadros inteiros: o tempo do plano é o tempo do take', () => {
  // Medido em 05/12/2026 no bruto real com 34 trechos: sem isso, o take andava 6 quadros a mais que o
  // plano até o fim, e o corte seco do plano caía antes do corte de verdade.
  const trechos = [{ inicio: 0.31, fim: 4.234 }, { inicio: 5.017, fim: 9.49 }, { inicio: 9.71, fim: 14.003, emenda: 'acelerada' }, { inicio: 15.2, fim: 17.77 }];
  const plano = planejarCorte(trechos, { fala: [{ inicio: 0, fim: 9.45 }, { inicio: 9.75, fim: 20 }], bocaMexe: parada, regras: { ...PAUSA, inicioProtegidoS: 0 } });
  assert.ok(plano.segmentos.some((s) => s.tipo === 'pausa'));
  let q = 0;
  for (const s of plano.segmentos) {
    assert.ok(Number.isInteger(s.quadros), `${s.tipo} ${s.trecho} sem quadros inteiros`);
    assert.equal(s.take[0], Math.round((q / FPS) * 1000) / 1000);
    q += s.quadros;
    assert.equal(s.take[1], Math.round((q / FPS) * 1000) / 1000);
    if (s.tipo === 'trecho') assert.ok(Math.abs(s.bruto[1] - trechos[s.trecho].fim) <= 0.5 / FPS + 0.001, 'o fim anda no máximo meio quadro');
  }
  assert.equal(plano.duracao_s, Math.round((q / FPS) * 1000) / 1000);
  // o grafo fecha cada pedaço com esses quadros, na imagem e no som
  const g = grafoDeCorte(plano.segmentos, { vozLimpa: true });
  for (const s of plano.segmentos) {
    assert.ok(g.includes(`trim=end_frame=${s.quadros}[v`), `imagem do pedaço com ${s.quadros} quadros`);
    assert.ok(g.includes(`apad=whole_dur=${Math.round((s.quadros / FPS) * 1000) / 1000},atrim=end=`), `som do pedaço com ${s.quadros} quadros`);
  }
  assert.equal(planoExato({ segmentos: plano.segmentos }), true);
});

test('regras do ritmo: o kit não acelera e avisa por quê', () => {
  const motivo = (trechos, opcoes) => planejarCorte(trechos, { fala: FALA, bocaMexe: parada, ...opcoes }).emendas.map((e) => e.motivo || e.tipo);
  // fala dentro da pausa: a boca se mexe
  const comFala = [{ inicio: 0.3, fim: 9.5 }, { inicio: 10.8, fim: 18.35, emenda: 'acelerada' }];
  assert.ok(motivo(comFala)[0].includes('fala dentro da pausa'));
  // começo do vídeo protegido
  const noComeco = [{ inicio: 0.3, fim: 4.0 }, { inicio: 4.5, fim: 9, emenda: 'acelerada' }];
  assert.ok(motivo(noComeco, { fala: [{ inicio: 0.4, fim: 3.85 }, { inicio: 4.65, fim: 9 }] })[0].includes('primeiros 6 segundos'));
  // a boca mexe sem som, ou não deu para medir
  assert.ok(motivo(TRECHOS.slice(0, 2), { bocaMexe: () => true })[0].includes('a boca se mexe'));
  assert.ok(motivo(TRECHOS.slice(0, 2), { bocaMexe: () => null })[0].includes('não deu para medir'));
  // pausa longa, curta, fora de ordem e sem mapa da fala
  assert.ok(motivo([{ inicio: 0.3, fim: 10 }, { inicio: 12, fim: 18, emenda: 'acelerada' }], { fala: [] })[0].includes('longa'));
  assert.ok(motivo([{ inicio: 0.3, fim: 10 }, { inicio: 10.05, fim: 18, emenda: 'acelerada' }], { fala: [] })[0].includes('curta'));
  assert.ok(motivo([{ inicio: 12, fim: 18 }, { inicio: 0.3, fim: 10, emenda: 'acelerada' }], { fala: [] })[0].includes('não estão em seguida'));
  assert.ok(motivo(TRECHOS.slice(0, 2), { fala: null })[0].includes('mapa da fala'));
  const plano = planejarCorte(comFala, { fala: FALA, bocaMexe: parada });
  assert.deepEqual(plano.avisos.map((a) => a.codigo), ['PAUSA_NAO_ACELERADA']);
  assert.ok(plano.segmentos.every((s) => s.tipo === 'trecho'), 'a emenda recusada fica seca');
});

test('só as pausas que passam nas contas vão para a medida da boca', () => {
  const pausas = pausasParaMedir(TRECHOS, { fala: FALA });
  assert.deepEqual(pausas.map((p) => p.trecho), [1, 2]);
  assert.deepEqual(pausasParaMedir(TRECHOS, { fala: null }), []);
});

test('a boca na pausa: parada perto da régua da fala, mexendo quando muda tanto quanto falando', () => {
  // Medidas reais (05/12): falando, a boca muda ~0,045 de um quadro para o outro; na pausa longa
  // de 1,7 s (parada), 0,013; numa pausa com a boca aberta e sorrindo, 0,08.
  const quadros = (naPausa) => [
    ...Array.from({ length: 20 }, (_, k) => [9.0 + k / FPS, 0.045]),
    ...Array.from({ length: 24 }, (_, k) => [10.0 + (k + 0.5) / FPS, naPausa]),
    ...Array.from({ length: 20 }, (_, k) => [10.95 + k / FPS, 0.045]),
  ];
  const pausa = { de: 10.0, ate: 10.8 };
  assert.equal(bocaMexeNaPausa(quadros(0.013), pausa, FALA), false);
  assert.equal(bocaMexeNaPausa(quadros(0.08), pausa, FALA), true);
  assert.equal(bocaMexeNaPausa(quadros(null), pausa, FALA), false, 'sem rosto na pausa não há boca para ver');
  assert.equal(bocaMexeNaPausa(quadros(0.02).filter((x) => x[0] > 10 && x[0] < 10.8), pausa, FALA), null, 'sem régua de fala');
  assert.equal(bocaMexeNaPausa([], pausa, FALA), null);
});

test('de onde vem a imagem e a voz de cada instante do take', () => {
  const plano = planejarCorte(TRECHOS, { fala: FALA, bocaMexe: parada });
  const p = plano.segmentos.find((s) => s.tipo === 'pausa');
  // fora da pausa, imagem e voz vêm do mesmo instante do bruto
  assert.ok(perto(noBruto(plano.segmentos, 5, 'video'), 5.3));
  assert.ok(perto(noBruto(plano.segmentos, 5, 'voz'), 5.3));
  // no meio da pausa acelerada, a imagem andou mais que a voz
  const meio = (p.take[0] + p.take[1]) / 2 - 0.5 / FPS;
  const dif = (noBruto(plano.segmentos, meio, 'video') - noBruto(plano.segmentos, meio, 'voz')) * FPS;
  assert.ok(dif > 4, `diferença ${dif} quadros`);
  // a fala do bruto passada para o tempo do take: a pausa some pela metade e a fala continua igual
  const ft = falaNoTake(plano.segmentos, FALA);
  assert.ok(perto(ft[0].inicio, 0.1));
  assert.ok(ft.every((f) => f.fim > f.inicio));
});

test('o corte com pausa acelerada vira um grafo do ffmpeg com a imagem correndo e a voz emendada', () => {
  const plano = planejarCorte(TRECHOS, { fala: FALA, bocaMexe: parada });
  const g = grafoDeCorte(plano.segmentos, { vozLimpa: true });
  assert.ok(g.includes('[0:v]trim=start=10:end=10.8,setpts=(PTS-STARTPTS)*0.4'));
  assert.ok(g.includes('[1:a]atrim=start=10:end=10.167'));
  assert.ok(g.includes('[1:a]atrim=start=10.633:end=10.8'));
  assert.ok(g.includes('concat=n=2:v=0:a=1,apad=whole_dur=0.333,atrim=end=0.333[a1]'));
  assert.ok(g.includes(`concat=n=${plano.segmentos.length}:v=1:a=1[vc][ac]`));
  assert.ok(g.includes(`trim=end_frame=${plano.segmentos[1].quadros}[v1]`), 'a pausa fecha nos quadros do plano');
  // o jeito antigo (lista de trechos) continua funcionando, também com quadros inteiros
  const antigo = grafoDeCorte([{ inicio: 0.5, fim: 2 }]);
  assert.ok(antigo.includes('[0:v]trim=start=0.5:end=2,setpts=PTS-STARTPTS,fps=30,tpad=stop_mode=clone:stop_duration=1,trim=end_frame=45[v0]'));
  assert.ok(antigo.includes('apad=whole_dur=1.5,atrim=end=1.5[a0]'));
});

test('trechos.json aceita "emenda" seca ou acelerada, e nada mais', () => {
  assert.deepEqual(validarCom('trechos', { fonte: 'bruto', trechos: [{ inicio: 0, fim: 1 }, { inicio: 1.5, fim: 3, emenda: 'acelerada' }] }), []);
  assert.ok(validarCom('trechos', { fonte: 'bruto', trechos: [{ inicio: 0, fim: 1, emenda: 'rapida' }] }).length > 0);
});

test('projeto cortado antes da #50: os trechos viram segmentos secos', () => {
  const dados = { trechos: [{ inicio: 1, fim: 3 }, { inicio: 4, fim: 5 }] };
  const segs = segmentosDoCorte(dados);
  assert.deepEqual(segs.map((s) => s.take), [[0, 2], [2, 3]]);
  assert.deepEqual(cortesSecos(segs), [2]);
  assert.deepEqual(segmentosDoCorte(null), []);
  // o take desse projeto não tem os tempos exatos do plano
  assert.equal(planoExato(dados), false);
  assert.equal(planoExato({ segmentos: [{ tipo: 'trecho', take: [0, 2], bruto: [1, 3] }] }), false);
});

test('zoom seco só em corte seco e nunca nos primeiros 6 s; soco e zoom lento valem em qualquer lugar', () => {
  const cenas = [
    { id: 'c1', inicio: 0, fim: 4, zoom: 'abertura' },
    { id: 'c2', inicio: 4, fim: 9.7, zoom: 'punch' },
    { id: 'c3', inicio: 9.7, fim: 12, zoom: 'abertura' },
    { id: 'c4', inicio: 12, fim: 15, zoom: 'abertura' },
    { id: 'c5', inicio: 15, fim: 18, zoom: 'lento' },
  ];
  const problemas = conferirZoomSeco(cenas, [9.7, 17.25]);
  assert.deepEqual(problemas.map((p) => p.cena), ['c4']);
  assert.equal(problemas[0].corte_mais_perto, 9.7);
  const noComeco = conferirZoomSeco([{ id: 'a', inicio: 0, fim: 2 }, { id: 'b', inicio: 3, fim: 5, zoom: 'abertura' }], [3]);
  assert.ok(noComeco[0].problema.includes('primeiros 6 s'));
  // projeto cortado antes do plano exato: o take andou até 1 quadro por emenda, e o terceiro corte
  // aceita até 3 quadros de folga (a abertura posta no corte que se vê no take não reprova)
  const antigo = [{ id: 'a', inicio: 0, fim: 9 }, { id: 'b', inicio: 25.2, fim: 30, zoom: 'abertura' }];
  assert.equal(conferirZoomSeco(antigo, [8, 16, 25.13]).length, 1, 'plano exato: 2 quadros fora reprova');
  assert.deepEqual(conferirZoomSeco(antigo, [8, 16, 25.13], { folgaPorCorte: 1 }), []);
});

// Medida sintética no formato do boca.py: rosto em todo quadro, a boca igual à do mesmo quadro do take.
function medidaLimpa(n, extra = () => ({})) {
  return {
    fps: FPS,
    janela_quadros: 12,
    quadros: Array.from({ length: n }, (_, q) => ({ q, rosto: true, mesmo: 0.95, mesmo_seq: 0.94, melhor_take: q, melhor_sim: 0.95, voz_rms: 0.05, voz_take_s: q / FPS, ...extra(q) })),
  };
}

// take_mov sintético: falando, a boca muda ~0,045 de um quadro para o outro; na pausa, "naPausa".
function movDoTake(n, plano, naPausa) {
  const pausas = plano.segmentos.filter((x) => x.tipo === 'pausa').map((x) => [Math.round(x.take[0] * FPS), Math.round(x.take[1] * FPS)]);
  return Array.from({ length: n }, (_, k) => (pausas.some(([a, b]) => k > a && k <= b) ? naPausa : 0.045));
}

test('PROVA: pausa acelerada de propósito com a boca mexendo é apontada pela medida da boca no take', () => {
  // O mesmo mapa da fala vai para o plano e para a conferência (como no cortar e no sincronia). De
  // propósito, a medida da boca do cortar é ignorada (bocaMexe sempre falso) e o começo não é
  // protegido: o kit acelera a pausa de 10,0 a 10,8 s. Quem acusa é só a boca medida no take.
  const plano = planejarCorte(TRECHOS, { fala: FALA, bocaMexe: parada, regras: { ...PAUSA, inicioProtegidoS: 0 } });
  const pausas = plano.segmentos.filter((s) => s.tipo === 'pausa');
  assert.equal(pausas.length, 2);
  const n = Math.round(plano.duracao_s * FPS);
  const mexendo = { ...medidaLimpa(n), take_mov: movDoTake(n, plano, 0.11) };
  const r = conferirSincronia(mexendo, { segmentos: plano.segmentos, fala: FALA });
  assert.deepEqual(r.trechos.map((t) => [t.tipo, t.pausa_acelerada_do_trecho]), [['pausa_com_boca_mexendo', 1], ['pausa_com_boca_mexendo', 2]]);
  for (const [t, p] of r.trechos.map((t, k) => [t, pausas[k]])) {
    assert.deepEqual([t.de_s, t.ate_s], p.take);
    assert.ok(t.boca_na_pausa > SINCRONIA.pausaBocaMexendo);
  }
  assert.equal(r.pausas_aceleradas_conferidas, 2);
  // a mesma pausa com a boca parada (a medida diz outra coisa): nada a apontar
  const parado = conferirSincronia({ ...medidaLimpa(n), take_mov: movDoTake(n, plano, 0.015) }, { segmentos: plano.segmentos, fala: FALA });
  assert.deepEqual(parado.trechos, []);
  assert.equal(parado.pausas_aceleradas_conferidas, 2);
  // tela livre por cima da pausa (o vídeo pronto não mostra o rosto daquele instante): não há boca para ver
  const p = pausas[0];
  const coberta = { ...mexendo, quadros: mexendo.quadros.map((x) => (x.q >= Math.round(p.take[0] * FPS) && x.q < Math.round(p.take[1] * FPS) ? { q: x.q, rosto: false } : x)) };
  assert.deepEqual(conferirSincronia(coberta, { segmentos: plano.segmentos, fala: FALA }).trechos.map((t) => t.pausa_acelerada_do_trecho), [2]);
});

test('PROVA com medida real: pausas aceleradas de propósito sobre a boca mexendo são apontadas pela medida', () => {
  // kit/testes/fixtures/sincronia-pausa-acelerada.json (ver "_sobre"): bruto real cortado com 15 pausas
  // aceleradas de propósito, com o mesmo mapa da fala no plano e na conferência. Nos quadros 510 a 989,
  // o cortar (medida da boca no bruto) teria recusado as pausas dos trechos 12, 13, 20 e 21 e aceitado
  // a do 16. A conferência acha as mesmas, pela boca do take.
  const fx = JSON.parse(fs.readFileSync(path.join(AQUI, 'fixtures', 'sincronia-pausa-acelerada.json'), 'utf8'));
  const r = conferirSincronia(fx, { segmentos: fx.segmentos, fala: fx.fala_do_bruto });
  assert.deepEqual(r.trechos.map((t) => [t.tipo, t.pausa_acelerada_do_trecho]), [12, 13, 20, 21].map((k) => ['pausa_com_boca_mexendo', k]));
  for (const t of r.trechos) {
    const p = fx.segmentos.find((s) => s.tipo === 'pausa' && s.trecho === t.pausa_acelerada_do_trecho);
    assert.deepEqual([t.de_s, t.ate_s], p.take);
  }
  assert.equal(r.pausas_aceleradas_conferidas, 5, 'a do trecho 16 foi conferida e passou');
  // a acusação vem da medida: com a boca do take inventada parada, nada é apontado
  const inventada = { ...fx, take_mov: fx.take_mov.map((x) => (x === null ? null : 0.01)) };
  assert.deepEqual(conferirSincronia(inventada, { segmentos: fx.segmentos, fala: fx.fala_do_bruto }).trechos, []);
  // e sem a medida do take (boca.py antigo), também não: a conferência não acusa no escuro
  assert.deepEqual(conferirSincronia({ ...fx, take_mov: undefined }, { segmentos: fx.segmentos, fala: fx.fala_do_bruto }).trechos, []);
});

test('boca coberta não é replay; o replay de verdade continua apontado (medida real)', () => {
  // kit/testes/fixtures/sincronia-boca-coberta.json (ver "_sobre"): caixa lisa na frente da boca de 30
  // a 32 s, e o rosto de 30 a 32 s mostrado de 20 a 22 s. Antes, a caixa virava "outro momento" de 30,8
  // a 31,2 s e mandava tirar um efeito legítimo.
  const fx = JSON.parse(fs.readFileSync(path.join(AQUI, 'fixtures', 'sincronia-boca-coberta.json'), 'utf8'));
  const caixa = conferirSincronia(fx.caixa, { fala: fx.fala_do_take });
  assert.deepEqual(caixa.trechos, []);
  assert.ok(caixa.boca_coberta >= 20, `boca coberta em ${caixa.boca_coberta} quadros`);
  const antes = conferirSincronia(fx.caixa, { fala: fx.fala_do_take, regras: { ...SINCRONIA, texturaCobertaMax: 0, outroMomentoSimFolga: 99 } });
  assert.deepEqual(antes.trechos.map((t) => t.tipo), ['outro_momento'], 'sem as duas regras, a caixa virava replay');
  const replay = conferirSincronia(fx.replay, { fala: fx.fala_do_take });
  assert.equal(replay.trechos.length, 1);
  assert.equal(replay.trechos[0].tipo, 'outro_momento');
  assert.ok(replay.trechos[0].de_s >= 20 && replay.trechos[0].ate_s <= 22);
  assert.ok(perto(replay.trechos[0].rosto_de_s, replay.trechos[0].de_s + 10, 0.2), `rosto de ${replay.trechos[0].rosto_de_s}`);
});

test('boca coberta pela textura: o contraste cai e o "mais parecido" que pula não vira replay', () => {
  const coberta = medidaLimpa(400, (q) => (q >= 200 && q < 260 ? { mesmo: 0.3, mesmo_seq: 0.3, melhor_take: q - 90, melhor_sim: 0.9, textura: 4, textura_take: 35 } : { textura: 34, textura_take: 35 }));
  const r = conferirSincronia(coberta, { segmentos: [], fala: [{ inicio: 0, fim: 14 }] });
  assert.deepEqual(r.trechos, []);
  assert.equal(r.boca_coberta, 60);
});

test('--boca-conferida só libera citando cada trecho acusado', () => {
  const trechos = [{ de_s: 30.733, ate_s: 31.2 }, { de_s: 12.2, ate_s: 12.5 }];
  assert.deepEqual(trechosSemCitar(trechos, 'olhei: é replay mesmo'), trechos);
  assert.deepEqual(trechosSemCitar(trechos, 'aos 30,7 s a mão cobre a boca').map((t) => t.de_s), [12.2]);
  assert.deepEqual(trechosSemCitar(trechos, '30.7 mão na boca; 12,2 boca certa'), []);
});

test('voz deslocada 3 quadros no vídeo pronto: a boca vem antes da voz', () => {
  const medida = medidaLimpa(300, (q) => (q >= 100 && q < 140 ? { voz_take_s: (q - 3) / FPS } : {}));
  const r = conferirSincronia(medida, { segmentos: [], fala: [{ inicio: 0, fim: 10 }] });
  assert.equal(r.trechos.length, 1);
  assert.equal(r.trechos[0].tipo, 'boca_adiantada');
  assert.ok(perto(r.trechos[0].de_s, 100 / FPS, 0.04) && perto(r.trechos[0].ate_s, 140 / FPS, 0.04));
  assert.equal(r.trechos[0].maior_diferenca_quadros, 3);
});

test('rosto de outro momento com a voz de agora (replay) é apontado; medida que pula para todo lado não', () => {
  const replay = medidaLimpa(400, (q) => (q >= 200 && q < 240 ? { mesmo: 0.6, mesmo_seq: 0.62, melhor_take: q + 150, melhor_sim: 0.93 } : {}));
  const r = conferirSincronia(replay, { segmentos: [], fala: [{ inicio: 0, fim: 14 }] });
  assert.equal(r.trechos.length, 1);
  assert.equal(r.trechos[0].tipo, 'outro_momento');
  assert.ok(perto(r.trechos[0].rosto_de_s, 350 / FPS, 0.04));
  // a boca não foi achada (coberta, de lado): o "mais parecido" pula sem rumo e não vira defeito
  const pulando = medidaLimpa(400, (q) => (q >= 200 && q < 240 ? { mesmo: 0.7, mesmo_seq: 0.7, melhor_take: (q * 37) % 400, melhor_sim: 0.93 } : {}));
  assert.deepEqual(conferirSincronia(pulando, { segmentos: [], fala: [{ inicio: 0, fim: 14 }] }).trechos, []);
});

test('sem fala ou sem rosto não há o que conferir; diferença curta é ruído', () => {
  const medida = medidaLimpa(300, (q) => (q >= 50 && q < 52 ? { voz_take_s: (q - 4) / FPS } : q >= 100 && q < 200 ? { rosto: false, mesmo: undefined, mesmo_seq: undefined } : {}));
  const r = conferirSincronia(medida, { segmentos: [], fala: [{ inicio: 0, fim: 3 }, { inicio: 3.2, fim: 10 }] });
  assert.deepEqual(r.trechos, [], 'dois quadros fora é ruído da medida');
  assert.ok(r.com_fala_sem_rosto >= 100);
  assert.ok(r.sem_fala > 0);
});

test('a régua do revisor e os guias têm a boca contra voz', () => {
  const regua = fs.readFileSync(path.join(RAIZ, 'guias', 'regua-do-revisor.md'), 'utf8');
  assert.ok(regua.includes('Boca contra voz em todo quadro com rosto'));
  const skill = fs.readFileSync(path.join(RAIZ, '.claude', 'skills', 'fazer-video', 'SKILL.md'), 'utf8');
  assert.ok(skill.includes('BOCA_FORA_DA_VOZ'));
  const regras = fs.readFileSync(path.join(RAIZ, 'guias', 'regras-de-producao.md'), 'utf8');
  assert.ok(regras.includes('ZOOM_SECO_FORA_DO_CORTE') && regras.includes('"emenda": "acelerada"'));
});

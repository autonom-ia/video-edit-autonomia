// Ritmo das pausas e boca contra voz (Issue #50).
//
// 1. Plano do corte. Cada trecho de trechos.json vira um pedaço do take. Entre dois trechos seguidos
//    do bruto, a emenda pode ser seca (o kit corta a pausa, como sempre fez) ou acelerada: a pausa fica,
//    a imagem corre (quadros inteiros) e a voz encosta na frase seguinte. O plano guarda, para cada
//    pedaço, de onde veio a imagem e de onde veio a voz no bruto: é com isso que a conferência sabe se
//    a boca na tela é a da palavra que se ouve.
// 2. Regras do ritmo: não acelerar trecho em que a boca se mexe (fala na pausa, ou boca mexendo sem
//    som), não acelerar nos primeiros segundos, e zoom seco só em corte seco e fora do começo.
// 3. Conferência da sincronia (conferirSincronia, mais abaixo): lê a medida da boca no vídeo pronto
//    (kit/py/boca.py) e lista os trechos em que a boca está a mais de um quadro da voz, o rosto de outro
//    momento com a voz de agora e a pausa acelerada com a boca mexendo (medida no take, quadro a quadro).
// Tudo aqui é conta pura; quem mede é o boca.py.
import { MASTER, PAUSA, SINCRONIA } from './regras.mjs';
import { arred } from './texto.mjs';
import { aviso } from './saida.mjs';

const FPS = MASTER.fps;
const r3 = (n) => arred(n, 3);

const temFala = (fala, de, ate) => fala.some((f) => f.inicio < ate && de < f.fim);

// Por que a emenda pedida acelerada fica seca. null: pode acelerar.
// "noTake" é onde a emenda cai no vídeo (o começo do vídeo é protegido).
function motivoParaNaoAcelerar(anterior, trecho, { fala, noTake, bocaMexe, regras }) {
  const pausa = trecho.inicio - anterior.fim;
  if (pausa < 0) return 'os dois trechos não estão em seguida no vídeo gravado';
  if (pausa < regras.minimaS) return 'a pausa é curta demais para acelerar';
  if (pausa > regras.maximaS) return 'a pausa é longa demais: acelerada vira câmera rápida';
  if (!Array.isArray(fala)) return 'sem o mapa da fala não dá para conferir se a pausa é silêncio';
  if (temFala(fala, anterior.fim, trecho.inicio)) return 'tem fala dentro da pausa (a boca se mexe)';
  if (noTake < regras.inicioProtegidoS) return `cai nos primeiros ${regras.inicioProtegidoS} segundos, onde pausa acelerada soa como corte artificial`;
  if (bocaMexe === true) return 'a boca se mexe durante a pausa';
  if (bocaMexe !== false) return 'não deu para medir a boca na pausa';
  return null;
}

// Plano do corte: pedaços do take na ordem, com o tempo no take e no bruto.
// trechos: os ajustados (tempo do bruto); "emenda": "acelerada" vale para a emenda com o anterior.
// fala: mapa da fala do bruto (Silero VAD mais as palavras curtas). bocaMexe(i): true, false ou null
// para a pausa antes do trecho i (null = não medida). fala = null: sem mapa da fala (nada acelera).
// Cada pedaço dura quadros inteiros ("quadros"): o trecho é arredondado para o quadro mais perto (meio
// quadro, no máximo, a mais ou a menos no fim) e o grafo do cortar fecha imagem e som exatamente nesse
// tamanho. Assim o tempo do plano é o tempo do take, sem andar a cada emenda: sem isso, o concat do
// ffmpeg fechava cada pedaço no fim do mais longo entre imagem e som, e o take andava até ~1 quadro por
// emenda (medido em 05/12/2026: 6 quadros em 34 trechos), o que punha o corte seco do plano fora do
// corte de verdade.
export function planejarCorte(trechos, { fala = null, bocaMexe = () => false, regras = PAUSA } = {}) {
  const segmentos = [];
  const emendas = [];
  const avisos = [];
  let q = 0; // quadros do take até aqui
  const t = () => q / FPS;
  trechos.forEach((trecho, i) => {
    if (i > 0) {
      const anterior = trechos[i - 1];
      const pedida = trecho.emenda === 'acelerada';
      const motivo = pedida ? motivoParaNaoAcelerar(anterior, trecho, { fala, noTake: t(), bocaMexe: bocaMexe(i), regras }) : null;
      if (pedida && !motivo) {
        const pausa = trecho.inicio - anterior.fim;
        const quadros = Math.max(1, Math.round(pausa * regras.fator * FPS));
        const dura = quadros / FPS;
        const meia = dura / 2;
        segmentos.push({
          tipo: 'pausa',
          trecho: i,
          take: [r3(t()), r3((q + quadros) / FPS)],
          bruto: [anterior.fim, trecho.inicio],
          quadros,
          // da pausa ficam o rabo da palavra de antes e a respiração da próxima
          voz: [[anterior.fim, r3(anterior.fim + meia)], [r3(trecho.inicio - meia), trecho.inicio]],
        });
        emendas.push({ trecho: i, tipo: 'acelerada', pausa_s: r3(pausa), no_video_s: r3(dura) });
        q += quadros;
      } else {
        emendas.push({ trecho: i, tipo: 'seca', ...(motivo ? { pedida: 'acelerada', motivo } : {}) });
        if (motivo) avisos.push(aviso('PAUSA_NAO_ACELERADA', { trecho: i, motivo }));
      }
    }
    const quadros = Math.max(1, Math.round((trecho.fim - trecho.inicio) * FPS));
    segmentos.push({ tipo: 'trecho', trecho: i, take: [r3(t()), r3((q + quadros) / FPS)], bruto: [trecho.inicio, r3(trecho.inicio + quadros / FPS)], quadros });
    q += quadros;
  });
  return { segmentos, emendas, avisos, duracao_s: r3(t()) };
}

// Pausas pedidas aceleradas que passam nas regras de conta e precisam da medida da boca.
export function pausasParaMedir(trechos, { fala = null, regras = PAUSA } = {}) {
  const plano = planejarCorte(trechos, { fala, bocaMexe: () => false, regras });
  return plano.segmentos.filter((s) => s.tipo === 'pausa').map((s) => ({ trecho: s.trecho, de: s.bruto[0], ate: s.bruto[1] }));
}

// Janela que o boca.py mede para uma pausa: a pausa e um pouco de fala dos lados (a régua).
export const janelaDaPausa = (pausa, regras = PAUSA) => ({ de: r3(Math.max(0, pausa.de - regras.reguaDeFalaS)), ate: r3(pausa.ate + regras.reguaDeFalaS) });

const mediana = (v) => {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};
const media = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);

// A boca mexe na pausa? quadros: [[t, d], ...] do boca.py (d = quanto a boca mudou desde o quadro
// anterior; null sem rosto). A régua é o quanto ela muda falando, nos quadros com fala da mesma janela.
// true: mexe; false: parada (ou o rosto não aparece na pausa, e então não há boca para ver); null: sem
// régua (nenhum quadro com fala e rosto) ou sem nenhuma medida.
export function bocaMexeNaPausa(quadros, pausa, fala, regras = PAUSA) {
  const valido = (x) => typeof x[1] === 'number';
  const naPausa = quadros.filter((x) => x[0] > pausa.de && x[0] < pausa.ate);
  if (!naPausa.length) return null;
  const medidosNaPausa = naPausa.filter(valido).map((x) => x[1]);
  if (!medidosNaPausa.length) return false;
  const falando = quadros.filter((x) => valido(x) && fala.some((f) => f.inicio <= x[0] && x[0] <= f.fim)).map((x) => x[1]);
  const regua = mediana(falando);
  if (regua === null || regua <= 0) return null;
  return media(medidosNaPausa) > regras.bocaParadaMax * regua;
}

// Onde, no bruto, está a imagem ou a voz de um instante do take ("video" ou "voz").
export function noBruto(segmentos, t, qual = 'video') {
  if (!segmentos?.length) return t;
  let s = segmentos.find((x) => t >= x.take[0] && t < x.take[1]);
  if (!s) s = t < segmentos[0].take[0] ? segmentos[0] : segmentos.at(-1);
  const dentro = t - s.take[0];
  if (s.tipo !== 'pausa') return s.bruto[0] + dentro;
  const dura = s.take[1] - s.take[0];
  if (qual === 'video') return s.bruto[0] + dentro * ((s.bruto[1] - s.bruto[0]) / dura);
  const meia = s.voz[0][1] - s.voz[0][0];
  return dentro < meia ? s.voz[0][0] + dentro : s.voz[1][0] + (dentro - meia);
}

// O take tem exatamente os tempos do plano? Só quando o cortar gravou o plano com quadros inteiros em
// cada pedaço. Projeto cortado antes disso tem o take andando até ~1 quadro por emenda.
export const planoExato = (dados) => Array.isArray(dados?.segmentos) && dados.segmentos.length > 0
  && dados.segmentos.every((s) => Number.isInteger(s.quadros));

// Segmentos do plano gravado em corte/trechos-ajustados.json. Projeto cortado antes da #50 não tem
// plano: os trechos viram segmentos com emendas secas (era o único jeito de cortar).
export function segmentosDoCorte(dados) {
  if (Array.isArray(dados?.segmentos) && dados.segmentos.length) return dados.segmentos;
  if (!Array.isArray(dados?.trechos) || !dados.trechos.length) return [];
  return planejarCorte(dados.trechos.map(({ inicio, fim }) => ({ inicio, fim })), { fala: null }).segmentos;
}

// Instantes do take em que há corte seco (a imagem pula de um ponto do bruto para outro).
export function cortesSecos(segmentos = []) {
  const cortes = [];
  for (let k = 1; k < segmentos.length; k += 1) {
    if (segmentos[k].tipo === 'trecho' && segmentos[k - 1].tipo === 'trecho') cortes.push(segmentos[k].take[0]);
  }
  return cortes;
}

// Pedaços de fala do bruto passados para o tempo do take (o que de fato se ouve em cada instante).
export function falaNoTake(segmentos, fala) {
  const saida = [];
  const passar = (de, ate, takeDe) => {
    for (const f of fala) {
      const a = Math.max(f.inicio, de);
      const b = Math.min(f.fim, ate);
      if (b > a) saida.push({ inicio: r3(takeDe + (a - de)), fim: r3(takeDe + (b - de)) });
    }
  };
  for (const s of segmentos) {
    if (s.tipo === 'pausa') {
      const meia = s.voz[0][1] - s.voz[0][0];
      passar(s.voz[0][0], s.voz[0][1], s.take[0]);
      passar(s.voz[1][0], s.voz[1][1], s.take[0] + meia);
    } else passar(s.bruto[0], s.bruto[1], s.take[0]);
  }
  return saida.sort((a, b) => a.inicio - b.inicio);
}

// Zoom seco é o pulo de tamanho de um quadro para o outro: no kit, o zoom "abertura" fora do quadro 0
// (salta para 1,26). Ele só cabe em corte seco do take, onde a imagem já pula, e nunca no começo.
// O soco (punch, 0,14 s) e o zoom lento são movimentos, não pulos: valem em qualquer lugar.
// O ponto de foco do zoom do kit é um só no vídeo inteiro (o centro do rosto, rosto.json): ele não
// troca no meio. Troca de foco só existe em tela livre ou efeito, e ali se confere olhando os quadros
// (passo 7 da skill fazer-video).
// folgaPorCorte: projeto cortado antes do plano com quadros inteiros (planoExato falso), em que o take
// anda até 1 quadro por emenda: o corte k (contando do 1) aceita até k quadros a mais de folga.
export function conferirZoomSeco(cenas, cortes, { regras = PAUSA, folgaPorCorte = 0 } = {}) {
  const problemas = [];
  const tolerancia = (k) => (1.5 + folgaPorCorte * (k + 1)) / FPS;
  cenas.forEach((c, i) => {
    if (i === 0 || c.zoom !== 'abertura') return;
    if (c.inicio < regras.inicioProtegidoS) {
      problemas.push({ cena: c.id, inicio: c.inicio, problema: `zoom seco nos primeiros ${regras.inicioProtegidoS} s soa como corte artificial; use "punch" ou "lento"` });
      return;
    }
    const corte = cortes.find((t, k) => Math.abs(t - c.inicio) <= tolerancia(k));
    if (corte === undefined) {
      const perto = cortes.length ? cortes.reduce((a, b) => (Math.abs(b - c.inicio) < Math.abs(a - c.inicio) ? b : a)) : null;
      problemas.push({ cena: c.id, inicio: c.inicio, problema: 'zoom seco fora de um corte seco do take', corte_mais_perto: perto });
    }
  });
  return problemas;
}

// "_seq": a média de 9 quadros seguidos (boca.py), que acha de onde o vídeo veio sem se enganar com
// uma boca parecida solta em outro ponto do take.
const mesmoDo = (x) => (typeof x.mesmo_seq === 'number' ? x.mesmo_seq : x.mesmo);

// A boca está coberta (mão, objeto ou tela lisa na frente): o contraste dela no vídeo pronto cai muito
// em relação ao do take no mesmo instante. Sem as duas texturas, não dá para dizer (false).
const bocaCoberta = (x, regras) => typeof x.textura === 'number' && typeof x.textura_take === 'number' && x.textura_take > 0
  && x.textura < regras.texturaCobertaMax * x.textura_take;

// Estado de um quadro do vídeo pronto. x: um item de "quadros" do boca.py. "referencia": o quanto a
// boca do vídeo pronto costuma parecer a do take quando é a mesma (mediana do próprio vídeo).
function estadoDoQuadro(x, { fps, janela, segmentos, falando, regras, referencia }) {
  const t = x.q / fps;
  const tVoz = typeof x.voz_take_s === 'number' ? x.voz_take_s : t;
  if (!falando(tVoz, x)) return { estado: 'sem_fala' };
  const mesmo = mesmoDo(x);
  if (!x.rosto || typeof mesmo !== 'number' || typeof x.melhor_sim !== 'number') return { estado: 'sem_rosto' };
  if (bocaCoberta(x, regras)) return { estado: 'boca_coberta' };
  let tVideo = t;
  if (x.melhor_sim - mesmo > regras.outroMomentoMargem) {
    // Replay de verdade é uma boca de verdade: o mais parecido no take parece tanto quanto a boca
    // costuma parecer no vídeo. Se nem o mais parecido chega perto, a boca não foi achada (coberta,
    // borrada, de lado), e não há o que afirmar.
    if (referencia !== null && x.melhor_sim < referencia - regras.outroMomentoSimFolga) return { estado: 'boca_coberta' };
    if (Math.abs(x.melhor_take - x.q) > janela) return { estado: 'outro_momento', desloc: x.melhor_take - x.q };
    tVideo = x.melhor_take / fps;
  }
  const dif = (noBruto(segmentos, tVideo, 'video') - noBruto(segmentos, tVoz, 'voz')) * fps;
  if (Math.abs(dif) > regras.toleranciaQuadros) return { estado: dif > 0 ? 'boca_adiantada' : 'boca_atrasada', dif };
  return { estado: 'ok', dif };
}

const DEFEITOS = ['boca_adiantada', 'boca_atrasada', 'outro_momento'];
const NOMES = {
  boca_adiantada: 'a boca vem antes da voz',
  boca_atrasada: 'a boca vem depois da voz',
  outro_momento: 'rosto de outro momento com a voz de agora',
  pausa_com_boca_mexendo: 'a boca mexe na pausa acelerada, sem a voz junto',
};

// Pausas aceleradas com a boca mexendo, medidas no take (take_mov do boca.py: o quanto a boca muda de
// um quadro para o outro). Não depende do mapa da fala nem do que o cortar mediu: é a boca que de fato
// ficou no take. Régua: o quanto a boca muda falando, nos quadros com voz até reguaDeFalaS de cada lado.
// Só conta se o vídeo pronto mostra o rosto daquele instante na maior parte da pausa (tela livre por
// cima esconde a boca, e então não há defeito para ver).
export function pausasComBocaMexendo(medida, segmentos, { falando, regras = SINCRONIA, regraDaPausa = PAUSA } = {}) {
  const mov = Array.isArray(medida.take_mov) ? medida.take_mov : null;
  if (!mov) return { trechos: [], conferidas: 0 };
  const fps = medida.fps || FPS;
  const porQuadro = new Map((medida.quadros || []).map((x) => [x.q, x]));
  const lado = Math.round(regraDaPausa.reguaDeFalaS * fps);
  const trechos = [];
  let conferidas = 0;
  for (const s of segmentos.filter((x) => x.tipo === 'pausa')) {
    const k0 = Math.round(s.take[0] * fps);
    const k1 = Math.round(s.take[1] * fps);
    // os passos de quadro a quadro dentro da pausa, mais a saída dela (o primeiro quadro da fala seguinte)
    const passos = [];
    for (let k = k0 + 1; k <= k1 && k < mov.length; k += 1) if (typeof mov[k] === 'number') passos.push(mov[k]);
    const visiveis = [];
    for (let k = k0; k < k1; k += 1) {
      const x = porQuadro.get(k);
      const m = x && mesmoDo(x);
      if (x?.rosto && typeof m === 'number' && !bocaCoberta(x, regras) && !(x.melhor_sim - m > regras.outroMomentoMargem)) visiveis.push(k);
    }
    const regua = mediana(
      [...Array.from({ length: lado }, (_, j) => k0 - lado + j), ...Array.from({ length: lado }, (_, j) => k1 + 1 + j)]
        .filter((k) => k > 0 && k < mov.length && typeof mov[k] === 'number' && falando(k / fps, porQuadro.get(k) || {}))
        .map((k) => mov[k]),
    );
    if (passos.length < 2 || regua === null || regua <= 0 || visiveis.length * 2 < k1 - k0) continue;
    conferidas += 1;
    const razao = media(passos) / regua;
    if (razao > regras.pausaBocaMexendo) {
      trechos.push({
        de_s: r3(k0 / fps),
        ate_s: r3(k1 / fps),
        tipo: 'pausa_com_boca_mexendo',
        o_que: NOMES.pausa_com_boca_mexendo,
        boca_na_pausa: Math.round(razao * 100) / 100,
      });
    }
  }
  return { trechos, conferidas };
}

// Replay de verdade vem de um lugar só: o quadro mais parecido anda junto com o vídeo (deslocamento
// quase constante). Quando ele pula para todo lado, é a medida que não achou a boca (boca coberta,
// rosto de lado): não é defeito que se possa afirmar.
function deslocamentoFirme(deslocs, regras) {
  const o = [...deslocs].sort((a, b) => a - b);
  const meio = o[Math.floor(o.length / 2)];
  const juntos = deslocs.filter((d) => Math.abs(d - meio) <= regras.toleranciaQuadros + 1).length;
  return juntos / deslocs.length >= regras.outroMomentoFirmeza ? meio : null;
}

// Junta quadros seguidos do mesmo defeito em trechos (aceitando buracos de até emendaQuadros) e
// descarta o que é curto demais para alguém ver.
function trechosDeDefeito(estados, fps, regras) {
  const trechos = [];
  let atual = null;
  const fechar = () => {
    if (!atual) return;
    const minimo = atual.tipo === 'outro_momento' ? regras.outroMomentoMinimoQuadros : regras.minimoQuadros;
    const desloc = atual.tipo === 'outro_momento' ? deslocamentoFirme(atual.deslocs, regras) : 0;
    if (atual.quadros >= minimo && desloc !== null) {
      const t = {
        de_s: r3(atual.de / fps),
        ate_s: r3((atual.ate + 1) / fps),
        tipo: atual.tipo,
        o_que: NOMES[atual.tipo],
      };
      if (atual.tipo === 'outro_momento') t.rosto_de_s = r3((atual.de + desloc) / fps);
      else t.maior_diferenca_quadros = Math.round(atual.maior * 10) / 10;
      trechos.push(t);
    }
    atual = null;
  };
  estados.forEach((e, q) => {
    const defeito = DEFEITOS.includes(e.estado);
    if (atual && (!defeito || e.estado !== atual.tipo)) {
      if (!defeito && q - atual.ate <= regras.emendaQuadros) return;
      fechar();
    }
    if (!defeito) return;
    if (!atual) atual = { tipo: e.estado, de: q, ate: q, quadros: 0, maior: 0, deslocs: [] };
    atual.ate = q;
    if (typeof e.desloc === 'number') atual.deslocs.push(e.desloc);
    atual.quadros += 1;
    atual.maior = Math.max(atual.maior, Math.abs(e.dif || 0));
  });
  fechar();
  return trechos;
}

// Boca contra voz no vídeo pronto. medida: saída do boca.py --sincronia. segmentos: o plano do corte
// (corte/trechos-ajustados.json); sem ele, o take vale como o bruto. fala: mapa da fala do bruto; sem
// ele, "tem voz" é o volume do som do próprio vídeo. Devolve os trechos com defeito e a contagem.
export function conferirSincronia(medida, { segmentos = [], fala = null, regras = SINCRONIA } = {}) {
  const fps = medida.fps || FPS;
  const janela = medida.janela_quadros || 12;
  const falaTake = Array.isArray(fala) ? (segmentos.length ? falaNoTake(segmentos, fala) : fala) : null;
  const falando = falaTake
    ? (t) => falaTake.some((f) => f.inicio <= t && t <= f.fim)
    : (_t, x) => typeof x.voz_rms === 'number' && x.voz_rms > regras.vozRmsMinimo;
  const quadros = medida.quadros || [];
  const referencia = mediana(quadros.filter((x) => x.rosto && typeof mesmoDo(x) === 'number' && !bocaCoberta(x, regras)).map(mesmoDo));
  const estados = [];
  quadros.forEach((x) => {
    estados[x.q] = estadoDoQuadro(x, { fps, janela, segmentos, falando, regras, referencia });
  });
  for (let q = 0; q < estados.length; q += 1) if (!estados[q]) estados[q] = { estado: 'sem_rosto' };
  const conta = (nome) => estados.filter((e) => e.estado === nome).length;
  const pausas = pausasComBocaMexendo(medida, segmentos, { falando, regras });
  const trechos = [...trechosDeDefeito(estados, fps, regras), ...pausas.trechos]
    .map((t) => {
      const pausa = segmentos.find((s) => s.tipo === 'pausa' && s.take[0] < t.ate_s && t.de_s < s.take[1]);
      return pausa ? { ...t, pausa_acelerada_do_trecho: pausa.trecho } : t;
    })
    .sort((a, b) => a.de_s - b.de_s);
  return {
    trechos,
    quadros: estados.length,
    conferidos: estados.filter((e) => !['sem_fala', 'sem_rosto', 'boca_coberta'].includes(e.estado)).length,
    com_fala_sem_rosto: conta('sem_rosto'),
    boca_coberta: conta('boca_coberta'),
    sem_fala: conta('sem_fala'),
    pausas_aceleradas_conferidas: pausas.conferidas,
  };
}

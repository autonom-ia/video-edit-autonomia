// Gesto dispara o efeito (Issue #47): mede, na trilha das mãos (kit/py/maos.py), o quadro em que a
// pessoa fecha a mão, abre, puxa, bate, estala os dedos ou aponta. O roteiro diz qual gesto dispara
// qual efeito e em que trecho do take ele acontece ("gestos" no cenas.json); este arquivo acha o
// quadro exato dentro do trecho. Sem achar com segurança, devolve a falha e o porquê: o comando
// pede o instante, em vez de chutar.
// As contas são puras (recebem os quadros medidos e devolvem números). Quem lê e grava arquivo é o
// comando ./estudio gestos.
import path from 'node:path';
import { lerJson, escreverJson } from './json.mjs';
import { GESTOS } from './regras.mjs';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mediana = (lista) => {
  const v = lista.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

// ---------------------------------------------------------------- as duas mãos, quadro a quadro

// A mesma mão achada duas vezes no quadro (caixa pequena dentro da grande) conta uma vez só.
// Mesma regra do kit/py/maos.py (MESMA_MAO) e do animacao.js.
function caixaDaMao(m) {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of m.pontos || []) {
    c[0] = Math.min(c[0], p[0]);
    c[1] = Math.min(c[1], p[1]);
    c[2] = Math.max(c[2], p[0]);
    c[3] = Math.max(c[3], p[1]);
  }
  return c;
}
const area = (c) => Math.max(0, c[2] - c[0]) * Math.max(0, c[3] - c[1]);
function mesmaMao(a, b) {
  const ca = caixaDaMao(a);
  const cb = caixaDaMao(b);
  const inter = Math.max(0, Math.min(ca[2], cb[2]) - Math.max(ca[0], cb[0])) * Math.max(0, Math.min(ca[3], cb[3]) - Math.max(ca[1], cb[1]));
  const menor = Math.min(area(ca), area(cb));
  return menor > 0 && inter / menor > 0.4;
}
export function semRepetidas(lista) {
  const ordem = (lista || []).filter((m) => m && Array.isArray(m.pontos) && m.pontos.length === 21).sort((a, b) => area(caixaDaMao(b)) - area(caixaDaMao(a)));
  const ficam = [];
  for (const m of ordem) if (!ficam.some((f) => mesmaMao(f, m))) ficam.push(m);
  return ficam;
}

// Segue as duas mãos (esquerda e direita da tela) de quadro em quadro. Com as duas no quadro, a da
// esquerda é a esquerda. Com uma só, ela fica com a mão que estava mais perto (dentro do quanto uma
// mão anda); longe das duas, com a do lado da tela em que ela está. Devolve [{ t, esquerda, direita }].
export function seguirDuasMaos(quadros) {
  const ult = { esquerda: null, direita: null };
  const saida = [];
  for (const q of quadros || []) {
    const lista = semRepetidas(q.maos).sort((a, b) => a.palma[0] - b.palma[0]);
    const dono = { esquerda: null, direita: null };
    if (lista.length >= 2) {
      dono.esquerda = lista[0];
      dono.direita = lista[lista.length - 1];
    } else if (lista.length === 1) {
      const m = lista[0];
      const alcance = (u) => (u ? Math.max(200, 2.5 * u.m.tamanho) + Math.min(250, 600 * Math.max(0, q.t - u.t)) : 0);
      const de = ult.esquerda ? dist(ult.esquerda.m.palma, m.palma) : Infinity;
      const dd = ult.direita ? dist(ult.direita.m.palma, m.palma) : Infinity;
      const cabeE = de <= alcance(ult.esquerda);
      const cabeD = dd <= alcance(ult.direita);
      let lado;
      if (cabeE && cabeD) lado = de <= dd ? 'esquerda' : 'direita';
      else if (cabeE || cabeD) lado = cabeE ? 'esquerda' : 'direita';
      else if (ult.esquerda && ult.direita) lado = m.palma[0] < (ult.esquerda.m.palma[0] + ult.direita.m.palma[0]) / 2 ? 'esquerda' : 'direita';
      else lado = m.palma[0] < GESTOS.meioDaTela ? 'esquerda' : 'direita';
      dono[lado] = m;
    }
    for (const l of ['esquerda', 'direita']) if (dono[l]) ult[l] = { t: q.t, m: dono[l] };
    saida.push({ t: q.t, esquerda: dono.esquerda, direita: dono.direita });
  }
  return saida;
}

// ---------------------------------------------------------------- o que se lê de uma mão

// Quanto cada dedo está dobrado, em graus: o ângulo entre o rumo da palma (do pulso à base do dedo)
// e o rumo da ponta do dedo (da junta do meio à ponta). Dedo reto dá perto de 0; dedo fechado na
// palma, perto de 160. Ângulo não muda com o tamanho da mão na imagem, então vale com a mão perto,
// longe ou girando (quando a palma encurta na imagem, a conta por distância explode).
const BASES = [5, 9, 13, 17]; // indicador, médio, anelar, mindinho
function dobra(p, base) {
  const u = [p[base][0] - p[0][0], p[base][1] - p[0][1]];
  const v = [p[base + 3][0] - p[base + 1][0], p[base + 3][1] - p[base + 1][1]];
  const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

// Os sinais de cada gesto, num quadro com a mão:
// - abertura: 180 menos a dobra média dos quatro dedos, em graus (sobe quando a mão abre, desce
//   quando fecha);
// - aponta: a dobra média do médio, do anelar e do mindinho menos a do indicador (sobe quando só o
//   indicador fica reto);
// - estalo: distância do polegar à ponta do médio menos o quanto o médio está esticado, os dois em
//   tamanhos da mão do quadro. Antes do estalo o polegar aperta o médio esticado; depois o médio
//   bate na palma e o polegar fica sozinho: o sinal dá um salto para cima.
// plausivel: o médio não sai mais longe do pulso do que uma mão consegue (mão borrada dá ponto solto).
export function sinaisDaMao(m) {
  const p = m.pontos;
  const tam = Math.max(1, dist(p[0], p[9]));
  const [d8, d12, d16, d20] = BASES.map((base) => dobra(p, base));
  const medio = dist(p[12], p[0]) / tam;
  return {
    plausivel: medio <= GESTOS.dedoMaisEsticado,
    abertura: 180 - (d8 + d12 + d16 + d20) / 4,
    aponta: (d12 + d16 + d20) / 3 - d8,
    estalo: dist(p[4], p[12]) / tam - medio,
  };
}

// A série de uma mão no trecho, um item por quadro do vídeo: { t, x, y, tamanho, sinais } ou
// { t, falta: true }. Quadro com a mão borrada (tamanho bem menor que o normal dela no trecho) conta
// como falta: o detector acha uma mão pequena e torta quando ela passa rápido. Pose impossível deixa
// "sinais" em null; a posição da palma continua valendo.
export function serieDaMao(quadros, lado) {
  const donos = seguirDuasMaos(quadros);
  const tamanhos = donos.map((d) => d[lado] && d[lado].tamanho).filter(Boolean);
  const normal = mediana(tamanhos);
  return donos.map((d) => {
    const m = d[lado];
    if (!m || !(m.tamanho >= GESTOS.tamanhoMinimo * normal)) return { t: d.t, falta: true };
    const sinais = sinaisDaMao(m);
    return { t: d.t, x: m.palma[0], y: m.palma[1], tamanho: m.tamanho, sinais: sinais.plausivel ? sinais : null };
  });
}

// Fração dos quadros do trecho [de, ate] em que a mão aparece.
export function presencaNoTrecho(serie, de, ate) {
  const dentro = serie.filter((s) => s.t >= de - 1e-6 && s.t <= ate + 1e-6);
  if (!dentro.length) return 0;
  return dentro.filter((s) => !s.falta).length / dentro.length;
}

// Buraco curto (até GESTOS.buracoS) sem a mão é preenchido em linha reta entre os vizinhos; buraco
// maior fica buraco. Devolve as posições [x, y] (ou null) por quadro.
function posicoesPreenchidas(serie, fps) {
  const pos = serie.map((s) => (s.falta ? null : [s.x, s.y]));
  const maxBuraco = Math.round(GESTOS.buracoS * fps);
  let i = 0;
  while (i < pos.length) {
    if (pos[i]) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < pos.length && !pos[j]) j += 1;
    if (i > 0 && j < pos.length && j - i <= maxBuraco) {
      const a = pos[i - 1];
      const b = pos[j];
      for (let k = i; k < j; k += 1) {
        const f = (k - i + 1) / (j - i + 1);
        pos[k] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      }
    }
    i = j;
  }
  return pos;
}

// Média com pesos 1-2-3-2-1 dos vizinhos que existem (não anda o tempo do movimento).
function suavizar(pos) {
  const PESOS = [1, 2, 3, 2, 1];
  return pos.map((p, i) => {
    if (!p) return null;
    let x = 0;
    let y = 0;
    let soma = 0;
    for (let d = -2; d <= 2; d += 1) {
      const q = pos[i + d];
      if (!q) continue;
      x += PESOS[d + 2] * q[0];
      y += PESOS[d + 2] * q[1];
      soma += PESOS[d + 2];
    }
    return [x / soma, y / soma];
  });
}

// Mediana de 3 quadros vizinhos (tira o quadro torto isolado sem atrasar a troca de pose).
function mediana3(valores) {
  return valores.map((v, i) => {
    if (!Number.isFinite(v)) return NaN;
    const viz = [valores[i - 1], v, valores[i + 1]].filter((x) => Number.isFinite(x));
    return viz.length === 3 ? mediana(viz) : v;
  });
}

// ---------------------------------------------------------------- movimento (puxa e bate)

// Direção do movimento na tela (y cresce para baixo).
export const DIRECOES = Object.freeze({ direita: [1, 0], esquerda: [-1, 0], baixo: [0, 1], cima: [0, -1] });

// Os golpes da mão no trecho. A velocidade é medida em tamanhos de mão por quadro (vale para a mão
// perto ou longe da câmera); com "direcao", só conta o que a mão anda naquela direção (ir para o
// outro lado é velocidade negativa); sem ela, conta a velocidade em qualquer direção.
// Cada pico de velocidade acima de GESTOS.golpeMinimo é um golpe, com três quadros (com fração):
// - inicio: a velocidade passou de GESTOS.inicioDoGolpe do pico;
// - parada: a maior freada entre o pico e o fim do golpe (é o fim de um puxão);
// - batida: a mão chega e volta. Com direção, é o quadro em que a velocidade naquela direção chega a
//   zero; sem direção, o quadro mais lento entre o pico e o fim do golpe.
// O golpe acaba quando a velocidade cai abaixo de GESTOS.fimDoGolpe do pico ou passa por um vale
// fundo (abaixo de GESTOS.vale do pico) e volta a subir. Oscilação pequena no meio de um movimento
// curvo não corta o golpe.
export function golpes(serie, fps, direcao = null) {
  const pos = suavizar(posicoesPreenchidas(serie, fps));
  const tamanho = mediana(serie.filter((s) => !s.falta).map((s) => s.tamanho)) || 1;
  const n = pos.length;
  const u = direcao ? DIRECOES[direcao] : null;
  const vel = pos.map((p, i) => (p && pos[i - 1] && pos[i + 1] ? [(pos[i + 1][0] - pos[i - 1][0]) / 2 / tamanho, (pos[i + 1][1] - pos[i - 1][1]) / 2 / tamanho] : null));
  const rapidez = vel.map((v) => (!v ? NaN : u ? v[0] * u[0] + v[1] * u[1] : Math.hypot(v[0], v[1])));
  const ok = (i) => i >= 0 && i < n && Number.isFinite(rapidez[i]);
  const cruza = (i, alvo) => i - 1 + (alvo - rapidez[i - 1]) / (rapidez[i] - rapidez[i - 1]);
  const achados = [];
  for (let k = 1; k < n - 1; k += 1) {
    const r = rapidez[k];
    if (!(r >= GESTOS.golpeMinimo)) continue;
    if (!(r >= (ok(k - 1) ? rapidez[k - 1] : 0) && r > (ok(k + 1) ? rapidez[k + 1] : 0))) continue;
    const vale = (i, vizinho) => ok(vizinho) && rapidez[vizinho] > rapidez[i] && rapidez[i] < GESTOS.vale * r;
    const limiteInicio = GESTOS.inicioDoGolpe * r;
    let ini = k;
    while (ok(ini - 1) && rapidez[ini - 1] >= limiteInicio && !(ini < k && vale(ini, ini - 1))) ini -= 1;
    const inicio = ok(ini - 1) && rapidez[ini - 1] < limiteInicio ? cruza(ini, limiteInicio) : ini;
    let ate = k;
    while (ok(ate + 1) && rapidez[ate] >= GESTOS.fimDoGolpe * r && !(ate > k && vale(ate, ate + 1))) ate += 1;
    let parada = k;
    let freadaMaior = -Infinity;
    for (let i = k; i <= ate; i += 1) {
      if (!ok(i - 1) || !ok(i + 1)) continue;
      const freada = (rapidez[i - 1] - rapidez[i + 1]) / 2;
      if (freada > freadaMaior) {
        freadaMaior = freada;
        parada = i;
      }
    }
    let batida = null;
    if (u) {
      for (let i = k + 1; i <= Math.min(n - 1, ate + 1) && batida === null; i += 1) if (ok(i) && ok(i - 1) && rapidez[i] <= 0) batida = cruza(i, 0);
    } else {
      batida = k;
      for (let i = k; i <= Math.min(n - 1, ate + 1); i += 1) if (ok(i) && rapidez[i] < rapidez[batida]) batida = i;
    }
    achados.push({ pico: k, inicio, parada, batida, forca: r });
  }
  // dois picos no mesmo movimento são um golpe só: fica o mais forte
  achados.sort((x, y) => y.forca - x.forca);
  const ficam = [];
  for (const g of achados) if (!ficam.some((f) => Math.abs(f.pico - g.pico) < Math.round(GESTOS.mesmoGolpeS * fps))) ficam.push(g);
  return ficam.sort((x, y) => x.pico - y.pico);
}

// ---------------------------------------------------------------- troca de pose (fecha, abre, aponta, estala)

// Onde o sinal muda de patamar no sentido pedido (+1 sobe, -1 desce). Para cada quadro, compara a
// mediana dos quadros de depois com a dos de antes; o maior salto é a troca. O instante é o quadro
// em que o sinal passa a fração pedida do caminho entre o patamar de antes e o de depois (cada
// tipo de gesto diz a sua em GESTOS.tipos).
export function trocas(serie, nomeDoSinal, sentido, fps, fracao = 0.5) {
  const bruto = serie.map((s) => (s.falta || !s.sinais ? NaN : s.sinais[nomeDoSinal]));
  const v = mediana3(bruto);
  const L = Math.max(3, Math.round(GESTOS.patamarS * fps));
  const salto = v.map((_, i) => {
    const antes = v.slice(Math.max(0, i - L), i).filter(Number.isFinite);
    const depois = v.slice(i, i + L).filter(Number.isFinite);
    if (antes.length < 2 || depois.length < 2) return NaN;
    return sentido * (mediana(depois) - mediana(antes));
  });
  const achados = [];
  for (let i = 1; i < v.length - 1; i += 1) {
    const s = salto[i];
    if (!Number.isFinite(s) || s <= 0) continue;
    const vizinhos = salto.slice(Math.max(0, i - L), i + L + 1).filter(Number.isFinite);
    if (s < Math.max(...vizinhos)) continue;
    // patamares longe da troca; se a mão some logo depois (saiu rápido do quadro), os mais perto
    const patamar = (longe, perto) => (longe.filter(Number.isFinite).length >= 2 ? mediana(longe) : mediana(perto));
    const antes = patamar(v.slice(Math.max(0, i - 2 * L), Math.max(0, i - Math.floor(L / 2))), v.slice(Math.max(0, i - L), i));
    const depois = patamar(v.slice(i + Math.floor(L / 2), i + 2 * L), v.slice(i, i + L));
    if (!Number.isFinite(antes) || !Number.isFinite(depois) || sentido * (depois - antes) <= 0) continue;
    const alvo = antes + fracao * (depois - antes);
    let instante = i;
    for (let j = Math.max(1, i - L); j <= Math.min(v.length - 1, i + L); j += 1) {
      if (!Number.isFinite(v[j]) || !Number.isFinite(v[j - 1])) continue;
      if (sentido * (v[j] - alvo) >= 0 && sentido * (v[j - 1] - alvo) < 0) {
        instante = j - 1 + (alvo - v[j - 1]) / (v[j] - v[j - 1]);
        break;
      }
    }
    achados.push({ troca: i, instante, forca: s, antes, depois });
  }
  achados.sort((a, b) => b.forca - a.forca);
  const ficam = [];
  for (const a of achados) if (!ficam.some((f) => Math.abs(f.troca - a.troca) < L)) ficam.push(a);
  return ficam.sort((a, b) => a.troca - b.troca);
}

// ---------------------------------------------------------------- um gesto pedido

export const TIPOS_DE_GESTO = Object.freeze(Object.keys(GESTOS.tipos));
export const MAOS_DO_GESTO = Object.freeze(['esquerda', 'direita', 'qualquer']);
export const PONTOS_DO_GOLPE = Object.freeze(['inicio', 'fim']);

// Candidatos de um tipo de gesto numa mão: [{ quadroFracao (índice na série, com fração), forca }].
// forca é quantas vezes o gesto passa do mínimo do tipo (1 = no limite).
function candidatosNaMao(serie, pedido, fps) {
  const tipo = GESTOS.tipos[pedido.gesto];
  if (tipo.movimento) {
    // "fim" do puxão é a parada; "fim" da batida é o quadro em que a mão chega e volta
    const ponto = pedido.ponto === 'inicio' ? 'inicio' : tipo.ponto;
    return golpes(serie, fps, pedido.direcao || null)
      .map((g) => ({ quadroFracao: g[ponto], forca: g.forca / GESTOS.golpeMinimo }))
      .filter((c) => Number.isFinite(c.quadroFracao));
  }
  return trocas(serie, tipo.sinal, tipo.sentido, fps, tipo.fracao)
    .filter((a) => a.forca >= tipo.salto)
    .map((a) => ({ quadroFracao: a.instante, forca: a.forca / tipo.salto }));
}

// Mede um gesto pedido no roteiro: { id, gesto, de, ate, mao, ponto }.
// quadros: a trilha das mãos (maos.py) que cobre o trecho; fps do vídeo.
// Devolve { ok: true, instante, quadro, mao, nota, candidatos } ou { ok: false, motivo, candidatos }.
// nota vai de 0,5 (gesto no limite do mínimo) a perto de 1 (gesto bem mais forte que o mínimo).
// Nunca chuta: sem mão no trecho, sem gesto forte o bastante ou com dois gestos parecidos, falha.
export function medirGesto(quadros, pedido, fps) {
  const dentro = (quadros || []).filter((q) => q.t >= pedido.de - GESTOS.folgaS - 1e-6 && q.t <= pedido.ate + GESTOS.folgaS + 1e-6);
  const lados = pedido.mao === 'esquerda' || pedido.mao === 'direita' ? [pedido.mao] : ['esquerda', 'direita'];
  const todos = [];
  let presencaMaior = 0;
  for (const lado of lados) {
    const serie = serieDaMao(dentro, lado);
    const presenca = presencaNoTrecho(serie, pedido.de, pedido.ate);
    presencaMaior = Math.max(presencaMaior, presenca);
    if (presenca < GESTOS.presencaMinima) continue;
    for (const c of candidatosNaMao(serie, pedido, fps)) {
      const i = Math.floor(c.quadroFracao);
      const f = c.quadroFracao - i;
      const a = serie[Math.max(0, Math.min(serie.length - 1, i))];
      const b = serie[Math.max(0, Math.min(serie.length - 1, i + 1))];
      const t = a.t + (b.t - a.t) * f;
      if (t < pedido.de - 1e-6 || t > pedido.ate + 1e-6) continue;
      // a mão sumiu (borrou) bem na hora do gesto: o quadro sai de uma conta entre buracos, não
      // de uma medida. Fica registrado para falhar em vez de chutar.
      const perto = serie.slice(Math.max(0, i - GESTOS.borradoPerto), i + GESTOS.borradoPerto + 2);
      const borrado = perto.filter((x) => x.falta).length >= 2;
      todos.push({ t, forca: c.forca, mao: lado, borrado });
    }
  }
  if (presencaMaior < GESTOS.presencaMinima) {
    return { ok: false, motivo: 'mao_pouco_vista', presenca: Math.round(presencaMaior * 100) / 100, candidatos: [] };
  }
  if (!todos.length) return { ok: false, motivo: 'gesto_nao_achado', candidatos: [] };
  todos.sort((a, b) => b.forca - a.forca);
  const melhor = todos[0];
  // dois gestos parecidos no trecho, longe um do outro: não dá para saber qual é o do roteiro
  const rival = todos.find((c) => Math.abs(c.t - melhor.t) >= GESTOS.mesmoGolpeS && c.forca >= GESTOS.rivalProximo * melhor.forca);
  const candidatos = todos.slice(0, 3).map((c) => ({ instante: arredondar(c.t), mao: c.mao }));
  if (rival) return { ok: false, motivo: 'dois_gestos', candidatos };
  if (melhor.borrado) return { ok: false, motivo: 'mao_borrada', candidatos };
  const quadro = Math.round(melhor.t * fps);
  const nota = Math.min(1, Math.round((1 - 1 / (1 + melhor.forca)) * 100) / 100);
  return { ok: true, instante: arredondar(quadro / fps), quadro, mao: melhor.mao, nota, candidatos };
}

const arredondar = (t) => Math.round(t * 1000) / 1000;

// ---------------------------------------------------------------- o roteiro e o arquivo do projeto

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const CHAVES_DO_PEDIDO = ['id', 'gesto', 'de', 'ate', 'mao', 'direcao', 'ponto', 'porque'];

function idDeGestoSeguro(id) {
  if (typeof id !== 'string' || !id || id.length > 40) return false;
  for (const ch of id) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '-' || ch === '_';
    if (!ok) return false;
  }
  return true;
}

// Confere a lista "gestos" do cenas.json. Devolve [{ onde, problema }] (vazia = aprovada).
export function validarGestos(lista) {
  const problemas = [];
  if (lista === undefined) return problemas;
  if (!Array.isArray(lista)) return [{ onde: 'gestos', problema: 'precisa ser uma lista de gestos' }];
  const ids = new Set();
  lista.forEach((g, i) => {
    const onde = `gestos[${i}] (${(g && g.id) || 'sem id'})`;
    if (!g || typeof g !== 'object' || Array.isArray(g)) {
      problemas.push({ onde, problema: 'cada gesto é um objeto { id, gesto, de, ate }' });
      return;
    }
    for (const chave of Object.keys(g)) if (!CHAVES_DO_PEDIDO.includes(chave)) problemas.push({ onde, problema: `chave desconhecida: "${chave}"` });
    if (!idDeGestoSeguro(g.id)) problemas.push({ onde, problema: '"id" do gesto só pode ter letras sem acento, números, "-" e "_"' });
    // "todos" é a palavra do --conferido para todos os gestos: um gesto com esse id seria ambíguo
    else if (g.id === 'todos') problemas.push({ onde, problema: '"todos" não pode ser id de gesto (é a palavra do --conferido para todos). Use outro nome' });
    else if (ids.has(g.id)) problemas.push({ onde, problema: `id de gesto repetido: "${g.id}"` });
    else ids.add(g.id);
    const tipo = GESTOS.tipos[g.gesto];
    if (!tipo) problemas.push({ onde, problema: `"gesto" precisa ser um destes: ${TIPOS_DE_GESTO.join(', ')}` });
    if (!num(g.de) || !num(g.ate) || g.de < 0 || g.ate <= g.de) problemas.push({ onde, problema: '"de" e "ate" são o trecho do take (em segundos) em que o gesto acontece, com "ate" depois de "de"' });
    else if (g.ate - g.de > GESTOS.trechoMaxS + 1e-6) problemas.push({ onde, problema: `trecho de ${(g.ate - g.de).toFixed(2)} s; o máximo é ${GESTOS.trechoMaxS} s. Trecho curto, em volta da fala do gesto, evita achar outro movimento` });
    if (g.mao !== undefined && !MAOS_DO_GESTO.includes(g.mao)) problemas.push({ onde, problema: `"mao" é ${MAOS_DO_GESTO.join(', ')} (esquerda e direita da tela)` });
    if (tipo && !tipo.movimento && (g.direcao !== undefined || g.ponto !== undefined)) problemas.push({ onde, problema: '"direcao" e "ponto" são só de "puxa" e "bate"' });
    // Sem direção, a ida e a volta do mesmo movimento viram um golpe só e o quadro sai do lado
    // errado (cerca de 10 quadros fora) com nota alta. A direção vem de olhar os quadros do trecho.
    if (tipo && tipo.movimento && g.direcao === undefined) problemas.push({ onde, problema: `"${g.gesto}" precisa de "direcao" (${Object.keys(DIRECOES).join(', ')}: para onde a mão anda na tela no gesto). Sem ela, a ida e a volta do movimento se confundem e o quadro sai errado. Olhe os quadros do trecho (./estudio quadros) para dizer a direção e a mão` });
    if (g.direcao !== undefined && !Object.keys(DIRECOES).includes(g.direcao)) problemas.push({ onde, problema: `"direcao" é ${Object.keys(DIRECOES).join(', ')} (para onde a mão anda na tela)` });
    if (g.ponto !== undefined && !PONTOS_DO_GOLPE.includes(g.ponto)) problemas.push({ onde, problema: '"ponto" é "inicio" (quando o movimento começa) ou "fim" (quando ele para ou bate)' });
  });
  return problemas;
}

// O que define a medida de um gesto: mudou qualquer um, a medida guardada está velha.
export function chaveDoPedido(g) {
  return JSON.stringify([g.gesto, g.de, g.ate, g.mao || 'qualquer', g.direcao || null, g.ponto || null]);
}

// O que a prévia e o render exigem: todo gesto com instante e com a tira conferida, e a composição
// montada com esses mesmos instantes. "usados" são os instantes que o último montar gravou
// (comp/gestos.json); null quando não há registro. Devolve { faltando, semConferir, mudaram }.
export function travaDosGestos(guardado, assinatura, pedidos, usados) {
  const { instantes, faltando, semConferir } = conferirGestos(guardado, assinatura, pedidos);
  const daComp = usados && typeof usados === 'object' ? usados : {};
  const mudaram = Object.keys(instantes).filter((id) => !(typeof daComp[id] === 'number' && Math.abs(daComp[id] - instantes[id]) < 1e-3));
  return { faltando, semConferir, mudaram };
}

// Confere o gestos.json contra o take e o roteiro. Devolve:
// - instantes: { id: segundos no take } dos gestos com instante (medido ou dado à mão);
// - faltando: ids sem instante (nunca medidos, velhos ou que falharam sem instante dado à mão);
// - semConferir: ids com instante cuja tira ainda não foi conferida.
export function conferirGestos(guardado, assinatura, pedidos) {
  const instantes = {};
  const faltando = [];
  const semConferir = [];
  const daqui = guardado && guardado.take === assinatura ? guardado.gestos || {} : {};
  for (const g of pedidos || []) {
    const r = daqui[g.id];
    if (!r || r.chave !== chaveDoPedido(g) || !num(r.instante) || !['medido', 'manual'].includes(r.situacao)) {
      faltando.push(g.id);
      continue;
    }
    instantes[g.id] = r.instante;
    if (!r.conferido) semConferir.push(g.id);
  }
  return { instantes, faltando, semConferir };
}

// Os sons presos a um gesto ({ "efeito", "gesto", "depois" } na cena) ganham o "em" medido.
// Devolve uma cópia dos dados; o som preso a gesto bate no quadro exato (não vai para a chegada
// da tela, como os outros sons).
export function sonsNosGestos(dados, instantes) {
  return {
    ...dados,
    cenas: (dados.cenas || []).map((c) => ({
      ...c,
      sons: (c.sons || []).map((s) => (s.gesto === undefined ? s : { efeito: s.efeito, volume: s.volume, em: Math.round(((instantes[s.gesto] ?? NaN) + (s.depois || 0)) * 1000) / 1000, noGesto: true })),
    })),
  };
}

// "id=segundos" separados por vírgula (o --instante do comando). Devolve { valores, erros }.
export function lerInstantes(texto) {
  const valores = {};
  const erros = [];
  if (texto === undefined || texto === true) return { valores, erros };
  for (const parte of String(texto).split(',')) {
    const p = parte.trim();
    if (!p) continue;
    const i = p.indexOf('=');
    const id = i > 0 ? p.slice(0, i).trim() : '';
    const textoDoValor = i > 0 ? p.slice(i + 1).trim() : '';
    // Number('') é 0: "estalo=" sem valor seria 0 s
    const valor = textoDoValor ? Number(textoDoValor) : NaN;
    if (!id || !Number.isFinite(valor) || valor < 0) erros.push(p);
    else valores[id] = valor;
  }
  return { valores, erros };
}

export function lerGestos(pastaProjeto) {
  return lerJson(path.join(pastaProjeto, GESTOS.arquivo), { take: '', gestos: {} });
}

export function gravarGestos(pastaProjeto, dados) {
  escreverJson(path.join(pastaProjeto, GESTOS.arquivo), dados);
}

// Trilha das mãos medida para os gestos (fica guardada para não medir de novo a cada rodada).
export function lerMaosDosGestos(pastaProjeto) {
  return lerJson(path.join(pastaProjeto, GESTOS.arquivoDasMaos), { take: '', trechos: {} });
}

export function gravarMaosDosGestos(pastaProjeto, dados) {
  escreverJson(path.join(pastaProjeto, GESTOS.arquivoDasMaos), dados);
}

// Onde um instante dado à mão (--instante) pode cair: o trecho do roteiro com a folga da medida
// dos dois lados (a tira de quadros mostra até ela), sem passar do fim da imagem do take.
export function faixaDoInstante(g, duracaoDaImagem) {
  const fim = Number.isFinite(duracaoDaImagem) && duracaoDaImagem > 0 ? duracaoDaImagem : Infinity;
  return { de: Math.max(0, Math.round((g.de - GESTOS.folgaS) * 1000) / 1000), ate: Math.min(fim, Math.round((g.ate + GESTOS.folgaS) * 1000) / 1000) };
}

// Gestos cujo trecho passa do fim da imagem do take (meio quadro de tolerância). Devolve
// [{ id, de, ate }]; o comando reprova em vez de medir um trecho que não existe.
export function trechosForaDoTake(pedidos, duracaoDaImagem, fps) {
  if (!(Number.isFinite(duracaoDaImagem) && duracaoDaImagem > 0)) return [];
  return (pedidos || []).filter((g) => num(g.ate) && g.ate > duracaoDaImagem + 0.5 / fps).map((g) => ({ id: g.id, de: g.de, ate: g.ate }));
}

// O trecho do take que a medida das mãos cobre para um gesto: o do roteiro com folga dos dois lados.
export function trechoMedido(g) {
  return { inicio: Math.max(0, Math.round((g.de - GESTOS.folgaS) * 1000) / 1000), fim: Math.round((g.ate + GESTOS.folgaS) * 1000) / 1000 };
}

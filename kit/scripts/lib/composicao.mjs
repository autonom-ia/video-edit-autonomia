// Monta os dados da composição do Reel (5 camadas): take, legenda palavra a palavra,
// rosto cheio ou dividido sem moldura, faixa clara 0/35/50/100, telas, zoom e som em cada movimento.
// Portado do molde que levou o primeiro vídeo à nota 8,7, sem nada específico de marca.
import { FAIXA, ZOOM, RITMO, SFX, SFX_PICO, SOM, MAOS, MAO_NA_FRENTE, TELA_LIVRE, QA, MASTER } from './regras.mjs';
import { gruposDeLegenda, tempoDosGrupos, legendaY, corDaLegenda } from './legenda.mjs';
import { htmlDaTela, htmlDaMidia, itensDaTela } from './telas.mjs';
import { faixaNoInstante, tamanhoPorFaixa, fimDoGancho, partesDaTela } from './cenas.mjs';
import { fichaDoEfeito } from './efeitos.mjs';
import { pessoaDaCena, ultimoQuadro } from './recorte.mjs';
import { camadaDaTela, intervaloNoAr, pedeMaos, maoNaFrente } from './telas-livres.mjs';
import { normalizar, escaparHtml, palavras as separar, arred } from './texto.mjs';
import { textoVisivel, literaisDoScript, blocosDaTag } from './texto-visivel.mjs';

const r3 = (n) => arred(n, 3);

// Instante de um quadro inteiro na linha do tempo (Issue #51). O HyperFrames fotografa o quadro n no
// segundo n/30, e a linha do tempo só dispara o que começa até ali. Tempo arredondado para o milésimo
// de cima (9,867 para o quadro 296, que cai em 9,8667) disparava um quadro depois: a tela ou o recorte
// chegava atrasado, e um quadro mostrava o cenário antigo. Aqui o tempo vai para o quadro mais perto
// (ou, com depois, para o primeiro quadro a partir dele) e fica meio milésimo antes do quadro, a salvo
// do arredondamento.
const FOLGA_DO_QUADRO_S = 0.0005;
export function noQuadroDaLinha(t, { depois = false } = {}) {
  const k = depois ? Math.ceil(t * MASTER.fps - 1e-6) : Math.round(t * MASTER.fps);
  return k <= 0 ? 0 : arred(k / MASTER.fps - FOLGA_DO_QUADRO_S, 4);
}

// A tela sai em 0,35 s (animacao.js) e some no primeiro quadro depois disso.
export const SAIDA_DA_TELA_S = 0.35;

export function posicaoDaCamera(faixa) {
  const h = FAIXA.alturaPx[faixa];
  if (h === 0 || h === 1920) return 0;
  return h >= 900 ? h - 640 : h - 560;
}

export function eventosDeFaixa(cenas, marca, rostoY) {
  const eventos = [];
  let atual = null;
  for (const c of cenas) {
    if (atual === null) {
      eventos.push({ t: 0, faixa: c.faixa, d: 0 });
      atual = c.faixa;
    } else if (c.faixa !== atual) {
      // cena com efeito entra em corte seco: o efeito é dono do #cam e a costura não pode brigar com ele
      eventos.push({ t: noQuadroDaLinha(c.inicio), faixa: c.faixa, d: c.efeito ? 0 : FAIXA.transicaoS[c.faixa] });
      atual = c.faixa;
    }
  }
  return eventos.map((ev) => {
    const cor = corDaLegenda(ev.faixa, marca);
    return { ...ev, altura: FAIXA.alturaPx[ev.faixa], camY: posicaoDaCamera(ev.faixa), capY: legendaY(ev.faixa, rostoY), capTexto: cor.texto, capSombra: cor.sombra };
  });
}

export function tempoDoGolpe(cena) {
  const e = Array.isArray(cena.enfase) ? cena.enfase[0] : null;
  if (e && typeof e.inicio === 'number' && e.inicio >= cena.inicio - 0.05 && e.inicio <= cena.fim) return e.inicio;
  return cena.inicio;
}

export function eventosDeZoom(cenas, eventosFaixa) {
  const lista = [];
  for (const f of eventosFaixa) {
    if (f.d > 0 && f.faixa !== 0) lista.push({ t: f.t, para: 1.0, dur: f.d, ease: FAIXA.ease, tipo: 'faixa' });
  }
  cenas.forEach((c, i) => {
    const zoom = c.zoom === undefined && i === 0 ? 'abertura' : c.zoom || 'nenhum';
    const golpe = tempoDoGolpe(c);
    if (zoom === 'abertura') {
      lista.push({ t: c.inicio, de: ZOOM.abertura.de, para: ZOOM.abertura.para, dur: ZOOM.abertura.duracao, ease: ZOOM.abertura.ease, tipo: 'abertura' });
    } else if (zoom === 'punch' || (c.virada && zoom === 'nenhum')) {
      lista.push({ t: golpe, para: ZOOM.punch.pico, dur: ZOOM.punch.subida, ease: 'power3.out', tipo: 'punch' });
      lista.push({ t: golpe + ZOOM.punch.subida, para: ZOOM.punch.assenta, dur: ZOOM.punch.volta, ease: ZOOM.punch.ease, tipo: 'assenta' });
    } else if (zoom === 'lento') {
      // a troca de faixa desta cena foi para o quadro inteiro (noQuadroDaLinha): procura pelo mesmo
      // valor, e o lento começa quando a costura acaba
      const quadro = noQuadroDaLinha(c.inicio);
      const faixaJunto = lista.find((ev) => ev.tipo === 'faixa' && Math.abs(ev.t - quadro) < 1e-9);
      const t = faixaJunto ? faixaJunto.t + faixaJunto.dur : c.inicio;
      lista.push({ t, para: ZOOM.lentoAte, dur: Math.max(0.3, c.fim - t), ease: 'sine.inOut', tipo: 'lento' });
    }
  });
  lista.sort((a, b) => a.t - b.t);
  return lista.map((ev, i) => {
    const prox = lista[i + 1];
    const dur = prox ? Math.max(0.05, Math.min(ev.dur, prox.t - ev.t)) : ev.dur;
    // 4 casas: o tempo em quadro inteiro (noQuadroDaLinha) chega igual ao da troca de faixa
    return { ...ev, t: arred(ev.t, 4), dur: r3(dur) };
  });
}

// Palavras de ênfase: índice global da palavra na transcrição, uma por cena no máximo.
export function indicesDeEnfase(cenas, palavras) {
  const marcados = new Set();
  for (const c of cenas) {
    const e = Array.isArray(c.enfase) ? c.enfase[0] : null;
    if (!e || !e.palavra) continue;
    const alvo = normalizar(e.palavra);
    let melhor = -1;
    let melhorDist = Infinity;
    palavras.forEach((p, i) => {
      if (p.inicio < c.inicio - 0.1 || p.inicio > c.fim + 0.1) return;
      if (normalizar(p.texto) !== alvo) return;
      const dist = typeof e.inicio === 'number' ? Math.abs(p.inicio - e.inicio) : p.inicio - c.inicio;
      if (dist < melhorDist) {
        melhor = i;
        melhorDist = dist;
      }
    });
    if (melhor >= 0) marcados.add(melhor);
  }
  return marcados;
}

export function montarLegendas(palavrasBrutas, cenas) {
  const palavras = palavrasBrutas.filter((p) => p && String(p.texto || '').trim());
  const enfase = indicesDeEnfase(cenas, palavras);
  const comIndice = palavras.map((p, i) => ({ texto: String(p.texto).trim(), inicio: p.inicio, fim: p.fim, enfase: enfase.has(i) }));
  const grupos = gruposDeLegenda(comIndice);
  const tempos = tempoDosGrupos(grupos);
  const html = [];
  const dados = [];
  const arquivo = [];
  grupos.forEach((g, gi) => {
    const spans = g.map((p, k) => `<span class="w${p.enfase ? ' k' : ''}" id="w${gi}_${k}">${escaparHtml(p.texto)}</span>`);
    html.push(`<div class="cap" id="cap${gi}"><span class="capin">${spans.join(' ')}</span></div>`);
    dados.push({
      id: `cap${gi}`,
      inicio: tempos[gi].inicio,
      fim: tempos[gi].fim,
      palavras: g.map((p, k) => ({ id: `w${gi}_${k}`, t: r3(k === 0 ? tempos[gi].inicio : Math.max(tempos[gi].inicio, p.inicio - 0.04)) })),
    });
    arquivo.push({ texto: g.map((p) => p.texto).join(' '), inicio: tempos[gi].inicio, fim: tempos[gi].fim, palavras: g });
  });
  return { html: html.join('\n'), dados, arquivo };
}

export function montarGancho(dados) {
  const tg = dados.titulo_gancho || { texto: '' };
  const primeira = dados.cenas[0] || {};
  const enf = Array.isArray(primeira.enfase) && primeira.enfase[0] ? normalizar(primeira.enfase[0].palavra) : '';
  let usou = false;
  const palavrasTitulo = separar(tg.texto).map((p) => {
    const marcar = !usou && enf && normalizar(p) === enf;
    if (marcar) usou = true;
    return `<span class="gw${marcar ? ' enf-t' : ''}">${escaparHtml(p)}</span>`;
  });
  const sobre = tg.publico ? `<div class="gancho-sobre">${escaparHtml(tg.publico)}</div>` : '';
  return { html: `${sobre}<div class="gancho-titulo">${palavrasTitulo.join(' ')}</div>`, fim: r3(fimDoGancho(dados.cenas)) };
}

const SOM_DE_ENTRADA = {
  card: [['swish', 0.55]],
  frase: [['swish', 0.55]],
  numero: [['impacto-medio', 0.8], ['swish', 0.4]],
  lista: [['swish', 0.5]],
  passos: [['zip', 0.55]],
  conversa: [['whoosh-rapido', 0.55]],
  prompt: [['swish', 0.45], ['teclado', 0.45]],
  notificacao: [['vibrar', 0.7], ['notificacao-sucesso', 0.85]],
  cta: [['impacto-medio', 0.8], ['brilho', 0.55]],
  checklist: [['swish', 0.5]],
  livre: [['swish', 0.55]],
  midia: [['whoosh-medio', 0.6]],
};

// Lane do Studio para os vídeos de mídia (não muda o tempo; só organiza a linha do tempo).
const TRILHA_MIDIA = 100;
// O vídeo de mídia continua tocando durante a saída da tela (0,35 s).
const MIDIA_SOBRA_S = 0.4;

// Lane do Studio para os recortes das telas atrás da pessoa.
const TRILHA_RECORTE_TELA = 300;

// O trecho de um recorte pronto: o que o manifesto guardou (inicio e fim, já no último quadro do
// take); recorte sem essa anotação usa o trecho calculado aqui, com a mesma conta do recorte.mjs.
function trechoDoRecorte(recorte, calculado) {
  const ok = recorte && Number.isFinite(recorte.inicio) && Number.isFinite(recorte.fim) && recorte.fim > recorte.inicio;
  return ok ? { inicio: recorte.inicio, fim: recorte.fim } : calculado;
}

// Frase que um script escreve na tela: duas palavras ou mais, só de letras (pontuação no fim vale).
// Seletor (" .campo"), cor, ease e medida não passam: começam com ponto ou têm número e símbolo.
// Na dúvida conta como texto: a sombra no alto é o jeito antigo, nunca some com texto em cima.
const PONTUACAO_FINAL = '.,;:!?…';
function ehPalavra(p) {
  let fim = p.length;
  while (fim > 0 && PONTUACAO_FINAL.includes(p[fim - 1])) fim -= 1;
  const miolo = p.slice(0, fim);
  if (!miolo) return false;
  for (const ch of miolo) if (ch.toLowerCase() === ch.toUpperCase() && ch !== '-' && ch !== "'") return false;
  return true;
}
// Posição do CSS (transformOrigin: 'left center') também é feita de letras, mas não é frase.
const POSICOES_CSS = new Set(['top', 'bottom', 'left', 'right', 'center']);
export function fraseDeScript(texto) {
  const palavras = String(texto).split(' ').filter(ehPalavra);
  return palavras.length >= 2 && !palavras.every((p) => POSICOES_CSS.has(p.toLowerCase()));
}

// Chaves e propriedades que põem o valor na tela como texto: o TextPlugin ({text: 'X'} ou
// {text: {value: 'X'}}), o ScrambleText e o DOM (textContent, innerText, innerHTML).
const CHAVES_DE_TEXTO = new Set(['text', 'value', 'scrambleText', 'textContent', 'innerText', 'innerHTML', 'nodeValue']);

// Tela livre com texto: o que aparece no HTML ou no SVG, ou o que o script escreve. Uma frase
// entre aspas conta sempre; uma palavra só ou um número contam quando vão para uma chave de texto
// (text: 'COBERTO', text: '100%').
export function livreTemTexto(html) {
  if (textoVisivel(html).trim() !== '') return true;
  return blocosDaTag(html, 'script').some((js) =>
    literaisDoScript(js).some((l) => fraseDeScript(l.texto) || (CHAVES_DE_TEXTO.has(l.chave) && textoVisivel(l.texto).trim() !== '')),
  );
}

// O vídeo do recorte fica na composição enquanto o que depende dele está na tela (a tela atrás até
// sumir, a cena com efeito até o fim), sem passar do fim da composição. O arquivo pode acabar antes:
// no take de celular o som passa da imagem, e o recorte para no último quadro dela. Aí o vídeo fica
// parado no último quadro, como o take; antes ele sumia e o cenário cobria a pessoa no fim do Reel.
function fimDoClipe(trecho, fimNaTela, duracao) {
  return Math.max(trecho.fim, Math.min(fimNaTela, duracao));
}

// livres: { id: HTML da tela livre }. midias: { id: { src, tipo: 'video' | 'imagem' } }.
// recortes: { id: {...} } dos recortes prontos (cenas e telas atrás da pessoa).
// Camadas, de baixo para cima: htmlAtras (cenário), htmlRecortes (a pessoa inteira), htmlMao (o
// objeto das telas com "mao_na_frente") e htmlRecortesMao (só a mão, o vídeo -mao).
// maos: { id: [quadros] } das telas livres que seguem a mão (./estudio maos).
export function montarTelas(dados, marca, { livres = {}, midias = {}, duracao = Infinity, recortes = {}, maos = {} } = {}) {
  const htmls = [];
  const htmlsAtras = [];
  const htmlsMao = [];
  const htmlsMidia = [];
  const videosRecorte = [];
  const videosMao = [];
  const info = [];
  (dados.telas || []).forEach((tela, k) => {
    const faixa = faixaNoInstante(dados.cenas, tela.entra + 0.2);
    const tamanho = tamanhoPorFaixa(faixa);
    // A tela aparece e some sempre num quadro inteiro (Issue #51).
    const entrada = noQuadroDaLinha(Math.max(0, tela.entra - RITMO.antecipacaoCardS));
    const some = noQuadroDaLinha(tela.sai + SAIDA_DA_TELA_S, { depois: true });
    if (tela.tipo === 'midia') {
      const m = midias[tela.id] || { src: '', tipo: 'imagem' };
      const fimDoVideo = noQuadroDaLinha(Math.min(tela.sai + MIDIA_SOBRA_S, duracao));
      const video = m.tipo === 'video' ? { inicio: entrada, duracao: arred(fimDoVideo - entrada, 4), trilha: TRILHA_MIDIA + k } : null;
      htmlsMidia.push(htmlDaMidia(tela, { alturaPx: faixa === 0 ? 1920 : FAIXA.alturaPx[faixa], src: m.src, video }));
    } else if (camadaDaTela(tela) === 'atras') {
      // com "mao_na_frente", o objeto vai numa camada própria, por cima do recorte da pessoa das
      // outras telas atrás (o cenário): take, cenário, pessoa, objeto e só então a mão
      (maoNaFrente(tela) ? htmlsMao : htmlsAtras).push(htmlDaTela(tela, { tamanho, solta: true, marca, fragmento: livres[tela.id] || '' }));
    } else {
      htmls.push(htmlDaTela(tela, { tamanho, solta: faixa === 0, marca, fragmento: livres[tela.id] || '' }));
    }
    // o cenário fica atrás da pessoa: o recorte dela (do quadro em que a tela aparece até sumir) vai por cima
    let recorte = null;
    if (camadaDaTela(tela) === 'atras' && recortes[tela.id]) {
      // o trecho que o recortar cortou (o manifesto): o vídeo do recorte tem exatamente esses quadros
      const no = intervaloNoAr(tela);
      const trecho = trechoDoRecorte(recortes[tela.id], { inicio: no.inicio, fim: Math.min(no.fim, ultimoQuadro(duracao)) });
      const inicio = trecho.inicio;
      const fim = fimDoClipe(trecho, no.fim, duracao);
      recorte = `#rec-${tela.id}`;
      // com "mao_na_frente", vai por cima só a mão (o recorte vezes a máscara dela, ./estudio maos):
      // o objeto cobre o corpo e passa por trás dos dedos. Os quadros são os mesmos do recorte.
      const arquivo = maoNaFrente(tela) ? `${tela.id}${MAO_NA_FRENTE.sufixo}` : tela.id;
      (maoNaFrente(tela) ? videosMao : videosRecorte).push(`<video id="rec-${escaparHtml(tela.id)}" class="clip recorte" src="assets/recorte/${escaparHtml(arquivo)}.webm" data-start="${r3(inicio)}" data-duration="${r3(fim - inicio)}" data-track-index="${TRILHA_RECORTE_TELA + k}" muted playsinline></video>`);
    }
    const n = itensDaTela(tela);
    const folga = Math.max(0.3, tela.sai - entrada - 0.9);
    const passo = n ? Math.min(tela.tipo === 'conversa' ? 0.6 : 0.4, folga / n) : 0;
    const itens = [];
    for (let k = 0; k < n; k += 1) itens.push({ sel: `#${tela.id}-i${k}`, t: r3(entrada + 0.35 + k * passo), de: tela.tipo === 'conversa' ? tela.campos.mensagens[k].de : '' });
    let barra = null;
    if (tela.tipo === 'passos') {
      const total = (tela.campos.itens || []).length || 1;
      barra = { sel: `#${tela.id}-barra`, de: Math.round((tela.campos.atual / total) * 100), para: Math.round(((tela.campos.atual + 1) / total) * 100), t: r3(entrada + 0.3) };
    }
    const entradaPropria = tela.tipo === 'livre' && (tela.campos || {}).entrada === 'propria';
    // Partes de até 8 s (tela livre ou mídia longa, Issue #51), da entrada à saída, em quadro inteiro.
    const pedacos = partesDaTela(tela.entra, tela.sai);
    const partes = pedacos.map((p, n) => ({ de: n === 0 ? entrada : noQuadroDaLinha(p.entra), ate: n === pedacos.length - 1 ? r3(tela.sai) : noQuadroDaLinha(p.sai) }));
    // Tela com texto escrito pede a sombra do topo. Mídia é imagem; tela livre conta se tem texto no
    // HTML, no SVG ou escrito pelo script (TextPlugin, texto montado no JS). Texto desenhado no canvas
    // só conta quando aparece como frase entre aspas no script.
    const temTexto = tela.tipo === 'livre' ? livreTemTexto(livres[tela.id] || '') : tela.tipo !== 'midia';
    const extra = {};
    if (tela.tipo === 'livre') extra.camada = camadaDaTela(tela);
    if (recorte) extra.recorte = recorte;
    if (pedeMaos(tela)) extra.maos = maos[tela.id] || [];
    if (maoNaFrente(tela)) extra.maoNaFrente = maoNaFrente(tela);
    info.push({ id: tela.id, sel: `#tela-${tela.id}`, tipo: tela.tipo, entrada, entra: r3(tela.entra), sai: r3(tela.sai), some, partes, itens, barra, faixa, entradaPropria, temTexto, ...extra });
  });
  return { html: htmls.join('\n'), htmlAtras: htmlsAtras.join('\n'), htmlMao: htmlsMao.join('\n'), htmlMidias: htmlsMidia.join('\n'), htmlRecortes: videosRecorte.join('\n'), htmlRecortesMao: videosMao.join('\n'), info };
}

export function montarCta(dados, telasInfo) {
  if (!dados.cta || !dados.cta.palavra || typeof dados.cta.em !== 'number') return { html: '', dados: null };
  const coberto = telasInfo.some((t) => t.tipo === 'cta' && dados.cta.em >= t.entra - 0.5 && dados.cta.em <= t.sai);
  if (coberto) return { html: '', dados: null };
  return {
    html: `<div id="cta-selo"><span>Comente</span><b>${escaparHtml(dados.cta.palavra)}</b></div>`,
    dados: { em: r3(dados.cta.em) },
  };
}

// Sombra do topo (Issue #51): o degradê escuro do alto do rosto existe para o texto que fica em cima
// dele. Ele só aparece enquanto há texto ali: o gancho, uma tela com texto solta sobre o rosto (faixa 0), a série, ou a legenda
// quando ela fica no alto do rosto (acima de 44% da altura do take, onde o degradê acaba). Trechos
// a menos de 1,2 s um do outro viram um só: a sombra leva 0,4 s para sair e 0,25 s para voltar, e
// num vão menor ela só piscaria entre um texto e outro.
export const SOMBRA_TOPO = Object.freeze({ ateY: Math.round(1920 * 0.44), junta: 1.2 });

export function trechosDaSombraTopo({ gancho = null, serie = null, telasInfo = [], legendas = [], cenas = [], rostoY } = {}) {
  const trechos = [];
  if (gancho && gancho.fim > 0) trechos.push({ de: 0, ate: gancho.fim });
  if (serie && serie.itens && serie.itens.length) trechos.push({ de: serie.itens[0].em, ate: serie.fim });
  // só a tela solta sobre o rosto (faixa 0): na faixa clara o texto fica fora do rosto
  for (const t of telasInfo) if (t.temTexto && t.faixa === 0) trechos.push({ de: t.entrada, ate: t.some });
  for (const g of legendas) {
    const faixa = faixaNoInstante(cenas, g.inicio);
    if (faixa === 100) continue;
    // altura da legenda medida no take (que desce junto com o rosto na tela dividida)
    if (legendaY(faixa, rostoY) - posicaoDaCamera(faixa) < SOMBRA_TOPO.ateY) trechos.push({ de: g.inicio, ate: g.fim });
  }
  trechos.sort((a, b) => a.de - b.de);
  const juntos = [];
  for (const t of trechos) {
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && t.de - ultimo.ate < SOMBRA_TOPO.junta) ultimo.ate = Math.max(ultimo.ate, t.ate);
    else juntos.push({ ...t });
  }
  return juntos.map((t) => ({ de: r3(t.de), ate: r3(t.ate) }));
}

// Lane do Studio para os recortes (vídeo com transparência, um por cena com recorte).
const TRILHA_RECORTE = 200;

// Valor de um campo "arquivo" dentro da composição: midia/x.png vira assets/midia/x.png.
function resolverCampos(efeito, ficha) {
  const p = {};
  for (const [nome, campo] of Object.entries(ficha.campos || {})) {
    if (efeito[nome] === undefined) continue;
    p[nome] = campo.tipo === 'arquivo' ? `assets/${efeito[nome]}` : efeito[nome];
  }
  return p;
}

// Efeitos de cena: três camadas vazias por efeito (fundo atrás do rosto inteiro, atrás da pessoa
// e na frente do rosto) e o vídeo do recorte. recortes: { idDaCena: true } das cenas com recorte pronto.
// duracao: a da composição (o fim do som); o recorte da cena fica até o fim dela, sem passar disso.
export function montarEfeitos(dados, { recortes = {}, marca = null, medidas = [], duracao = Infinity } = {}) {
  const fundo = [];
  const atras = [];
  const frente = [];
  const videos = [];
  const info = [];
  dados.cenas.forEach((c) => {
    if (!c.efeito) return;
    const ficha = fichaDoEfeito(c.efeito.nome);
    if (!ficha) return;
    const id = escaparHtml(c.id);
    const classe = `ef-camada ef-${escaparHtml(ficha.nome)}`;
    fundo.push(`<div id="ef-${id}-fundo" class="${classe} ef-fundo" data-layout-ignore></div>`);
    atras.push(`<div id="ef-${id}-atras" class="${classe} ef-atras" data-layout-ignore></div>`);
    frente.push(`<div id="ef-${id}-frente" class="${classe} ef-frente" data-layout-ignore></div>`);
    const temRecorte = ficha.recorte && recortes[c.id];
    // O efeito, as camadas e o recorte da pessoa começam e acabam no mesmo quadro inteiro (Issue #51):
    // é o quadro em que o recorte foi tirado do take (recorte.mjs, noQuadro).
    const inicio = noQuadroDaLinha(c.inicio);
    const fim = noQuadroDaLinha(c.fim);
    if (temRecorte) {
      // o trecho que o recortar cortou (o manifesto, Issue #37), no quadro inteiro (Issue #51); o vídeo
      // fica até o fim da cena mesmo que o arquivo acabe antes (para no último quadro, Issue #37)
      const fimDaCena = Math.round(c.fim * 30) / 30;
      const trecho = trechoDoRecorte(recortes[c.id], { inicio: Math.round(c.inicio * 30) / 30, fim: fimDaCena });
      const deRec = noQuadroDaLinha(trecho.inicio);
      const ateRec = noQuadroDaLinha(fimDoClipe(trecho, fimDaCena, duracao));
      videos.push(`<video id="rec-${id}" class="clip recorte" src="assets/recorte/${id}.webm" data-start="${deRec}" data-duration="${arred(ateRec - deRec, 4)}" data-track-index="${TRILHA_RECORTE + info.length}" muted playsinline></video>`);
    }
    info.push({
      id: c.id,
      nome: ficha.nome,
      inicio,
      fim,
      golpe: r3(tempoDoGolpe(c)),
      recorte: temRecorte ? `#rec-${c.id}` : null,
      foto: temRecorte ? `assets/recorte/${c.id}.png` : null,
      fundoSemPessoa: temRecorte ? `assets/recorte/${c.id}-fundo.png` : null,
      pessoa: temRecorte ? recortes[c.id].pessoa : pessoaDaCena(c.id, c.inicio, medidas),
      p: resolverCampos(c.efeito, ficha),
      marca: marca ? { nome: marca.nome || '', arroba: marca.arroba || '' } : { nome: '', arroba: '' },
    });
  });
  return { info, htmlFundo: fundo.join('\n'), htmlAtras: atras.join('\n'), htmlFrente: frente.join('\n'), htmlRecortes: videos.join('\n') };
}

// Série numerada: cabeçalho com o título, o número e o nome do item, e a barra em segmentos.
export function montarSerie(dados, duracao) {
  const s = dados.serie;
  if (!s || !Array.isArray(s.itens) || !s.itens.length) return { html: '', dados: null };
  const total = s.itens.length;
  const doisDigitos = (n) => (n < 10 ? `0${n}` : String(n));
  const numeros = s.itens.map((_, k) => `<b class="serie-num" id="serie-n${k}">${doisDigitos(k + 1)}</b>`).join('');
  const nomes = s.itens.map((it, k) => `<span class="serie-nome" id="serie-i${k}">${escaparHtml(it.nome)}</span>`).join('');
  const segmentos = s.itens.map((_, k) => `<i class="serie-seg" id="serie-s${k}"></i>`).join('');
  const titulo = s.titulo ? `<div class="serie-titulo">${escaparHtml(s.titulo)}</div>` : '';
  const fimCta = dados.cta && typeof dados.cta.em === 'number' ? dados.cta.em : duracao;
  return {
    html: `<div id="serie" data-layout-ignore>${titulo}<div class="serie-linha"><span class="serie-caixa">${numeros}</span><span class="serie-nomes">${nomes}</span></div><div class="serie-barra">${segmentos}</div></div>`,
    dados: { total, itens: s.itens.map((it, k) => ({ k, em: r3(it.em) })), fim: r3(Math.min(duracao, fimCta)) },
  };
}

// Folga depois do "entra" em que um som da cena ainda é o som da chegada da tela: 1 quadro.
const CHEGADA_FOLGA_S = 1 / 30 + 0.001;

// A tela aparece antes do "entra" (antecipação do cartão). Um som que a cena pôs no "entra" da
// tela (ou entre o quadro em que ela aparece e o "entra") é o som da chegada: vai para o quadro em
// que ela aparece. Sem isso, ele tocava 4 quadros atrasado (Issue #13). Som mais longe do "entra"
// (virada, clique, item) fica onde a cena pôs. Com duas telas perto, vale a de "entra" mais perto.
export function alinharNaChegada(em, telasInfo) {
  let melhor = null;
  for (const t of telasInfo || []) {
    if (em < t.entrada - 0.01 || em > t.entra + CHEGADA_FOLGA_S) continue;
    if (!melhor || Math.abs(em - t.entra) < Math.abs(em - melhor.entra)) melhor = t;
  }
  return melhor ? melhor.entrada : em;
}

// "golpe" é o quadro em que o som precisa bater; o começo do arquivo vem antes nos sons de passagem.
export function inicioDoSom(efeito, golpe) {
  return Math.max(0, golpe - (SFX_PICO[efeito] || 0));
}

export function planejarSons({ dados, eventosFaixa, telasInfo, zoomEv, cta, duracao, efeitosInfo = [], serie = null }) {
  const explicitos = [];
  for (const c of dados.cenas) {
    // O som do golpe da fala (virada, zoom punch) fica preso ao golpe, mesmo colado numa chegada de tela.
    const golpeDaFala = c.virada || c.zoom === 'punch' ? tempoDoGolpe(c) : null;
    for (const s of c.sons || []) {
      const noGolpe = golpeDaFala !== null && Math.abs(s.em - golpeDaFala) <= CHEGADA_FOLGA_S;
      // som preso a um gesto (./estudio gestos) bate no quadro medido, sem ir para a chegada da tela
      explicitos.push({ efeito: s.efeito, golpe: s.noGesto || noGolpe ? s.em : alinharNaChegada(s.em, telasInfo), volume: s.volume ?? 0.8, motivo: s.noGesto ? `cena ${c.id}, gesto` : `cena ${c.id}`, noGesto: Boolean(s.noGesto) });
    }
  }
  const auto = [];
  const add = (efeito, golpe, volume, motivo) => auto.push({ efeito, golpe: Math.max(0, golpe), volume, motivo });
  const abertura = zoomEv.find((z) => z.tipo === 'abertura' && z.t < 0.05);
  if (abertura) {
    add('impacto-forte', 0, 1.0, 'abertura');
    add('impacto-medio', 0, 1.0, 'abertura');
    add('whoosh-rapido', 0.21, 0.6, 'abertura');
  }
  for (const c of dados.cenas) {
    const golpe = tempoDoGolpe(c);
    if (c.virada) {
      add('impacto-forte', golpe, SOM.golpeVolume, `virada ${c.id}`);
      add('impacto-medio', golpe, SOM.golpeVolume, `virada ${c.id}`);
    } else if (c.zoom === 'punch') {
      add('impacto-medio', golpe, 0.8, `zoom ${c.id}`);
    }
  }
  // A costura da faixa anda durante f.d: o pico do whoosh cai no meio do movimento.
  for (const f of eventosFaixa) if (f.d > 0) add('whoosh-medio', f.t + f.d / 2, 0.7, 'faixa');
  for (const t of telasInfo) {
    (SOM_DE_ENTRADA[t.tipo] || [['pop', 0.7]]).forEach(([efeito, vol], k) => add(efeito, t.entrada + k * 0.05, vol, `tela ${t.id}`));
    for (const it of t.itens) {
      if (t.tipo === 'conversa') add(it.de === 'eu' ? 'notificacao-saida' : 'pop', it.t, it.de === 'eu' ? 0.8 : 0.7, `tela ${t.id}`);
      else add('pop', it.t, 0.7, `tela ${t.id}`);
    }
    // A saída acelera (power2.in, 0,35 s): o movimento maior vem perto do fim.
    if (t.sai < duracao - 0.3) add('whoosh-rapido', t.sai + 0.2, 0.5, `tela ${t.id} sai`);
  }
  for (const e of efeitosInfo) {
    const ficha = fichaDoEfeito(e.nome);
    for (const som of (ficha && ficha.sons) || []) {
      // "golpe": a palavra de ênfase; "fim": o fim da cena menos o recuo (efeito de saída); número: depois do início
      const golpe = som.em === 'golpe' ? e.golpe + (som.apos || 0) : som.em === 'fim' ? e.fim - (som.recuo || 0) : e.inicio + som.em;
      // "repetir": um som por item de um campo de lista do efeito (ex.: um pop por selo)
      const lista = som.repetir && Array.isArray(e.p[som.repetir.campo]) ? e.p[som.repetir.campo] : [null];
      lista.forEach((_, k) => {
        const t = golpe + k * (som.repetir ? som.repetir.passo : 0);
        if (t <= e.fim + 0.3) add(som.efeito, t, som.volume ?? 0.7, `efeito ${e.nome} ${e.id}`);
      });
    }
  }
  if (serie) for (const it of serie.itens) add('swish', it.em, 0.5, `série ${it.k + 1}`);
  if (cta) {
    add('brilho', cta.em, 0.55, 'pedido');
    add('pop', cta.em + 0.1, 0.85, 'pedido');
  }
  // O som preso a um gesto fica no quadro medido, sem ir para a chegada da tela. Por isso ele só
  // toma o lugar de um som automático quando bate praticamente no mesmo quadro (meia janela do QA,
  // 1 quadro). A 3 ou 4 quadros da chegada de uma tela, o pop da chegada continua: sem ele a tela
  // apareceria sem som e o QA reprovaria (checarSonsNasTrocas).
  const mesmoQuadroDoGesto = QA.somNaTrocaS / 2;
  const perto = (lista, s, janela) => lista.some((x) => {
    const d = Math.abs(x.golpe - s.golpe);
    if (x.noGesto) return d <= mesmoQuadroDoGesto;
    return d < janela && (janela > 0.1 || x.efeito === s.efeito);
  });
  const finais = [...explicitos];
  for (const s of auto) {
    if (perto(explicitos, s, 0.15)) continue;
    if (perto(finais, s, 0.08)) continue;
    finais.push(s);
  }
  return finais
    .map((s) => {
      const inicio = inicioDoSom(s.efeito, s.golpe);
      // Perto do zero o começo não recua o bastante: o pico cai depois, e o golpe registrado é o real.
      return { ...s, inicio, golpe: Math.max(s.golpe, inicio + (SFX_PICO[s.efeito] || 0)) };
    })
    .filter((s) => SFX[s.efeito] !== undefined && s.inicio < duracao - 0.02)
    .sort((a, b) => a.inicio - b.inicio)
    .map((s) => ({
      efeito: s.efeito,
      arquivo: `assets/sfx/${s.efeito}.wav`,
      inicio: r3(s.inicio),
      golpe: r3(s.golpe),
      volume: Math.min(SOM.volumeMaxHyperframes, Math.max(0, Number(s.volume))),
      duracao: r3(Math.min(SFX[s.efeito], duracao - s.inicio)),
      motivo: s.motivo,
    }));
}

export function htmlDosSons(sons) {
  return sons
    .map((s, n) => `<audio id="s${n}" class="clip" src="${s.arquivo}" data-start="${s.inicio}" data-duration="${s.duracao}" data-volume="${s.volume}" data-track-index="${10 + n}"></audio>`)
    .join('\n');
}

export function jsonParaScript(objeto) {
  return JSON.stringify(objeto).split('</').join('<\\/');
}

// Junta tudo: dados para o animacao.js, pedaços de HTML e os arquivos sons.json e legendas.json.
export function montarComposicao({ dados, transcricao, marca, duracao, livres = {}, midias = {}, recortes = {}, maos = {}, gestos = {}, medidas = [], legendaRostoY, zoomOrigem = null }) {
  const eventosFaixa = eventosDeFaixa(dados.cenas, marca, legendaRostoY ?? dados.legenda_rosto_y);
  const zoomEv = eventosDeZoom(dados.cenas, eventosFaixa);
  const legendas = montarLegendas(transcricao.palavras || [], dados.cenas);
  const gancho = montarGancho(dados);
  const telas = montarTelas(dados, marca, { livres, midias, duracao, recortes, maos });
  const cta = montarCta(dados, telas.info);
  const efeitos = montarEfeitos(dados, { recortes, marca, medidas, duracao });
  const serie = montarSerie(dados, duracao);
  const sons = planejarSons({ dados, eventosFaixa, telasInfo: telas.info, zoomEv, cta: cta.dados, duracao, efeitosInfo: efeitos.info, serie: serie.dados });
  const temGancho = Boolean(dados.titulo_gancho && String(dados.titulo_gancho.texto || '').trim());
  const sombraTopo = trechosDaSombraTopo({ gancho: temGancho ? gancho : null, serie: serie.dados, telasInfo: telas.info, legendas: legendas.dados, cenas: dados.cenas, rostoY: legendaRostoY ?? dados.legenda_rosto_y });
  const dadosReel = {
    // Em quadros inteiros: o HyperFrames grava ceil(duração x 30) quadros, e um milésimo a mais era
    // um quadro depois do fim do take (Issue #51).
    duracao: noQuadroDaLinha(duracao),
    faixas: eventosFaixa,
    zoom: zoomEv,
    // Centro do rosto medido no take: o zoom cresce dali. null: centro fixo do molde.
    zoomOrigem,
    legendas: legendas.dados,
    telas: telas.info,
    gancho: { fim: gancho.fim },
    cta: cta.dados,
    efeitos: efeitos.info,
    serie: serie.dados,
    // trechos em que a sombra do alto do rosto aparece (só com texto em cima dele)
    sombraTopo,
    ease: FAIXA.ease,
    maosBuraco: MAOS.buracoS,
    // instante medido de cada gesto do roteiro (./estudio gestos), no tempo do take: ctx.gesto('id')
    gestos,
    saidaTela: TELA_LIVRE.saidaS,
  };
  return { dadosReel, legendas, gancho, telas, cta, sons, efeitos, serie };
}

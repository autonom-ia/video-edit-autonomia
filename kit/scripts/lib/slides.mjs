// O desenho dos slides do carrossel: tema tirado da marca do aluno, HTML de cada tipo e as fotos.
// O CSS fica em kit/molde/carrossel/carrossel.css e a conferência da página em conferencia.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KIT, daRaiz } from './caminhos.mjs';
import { CARROSSEL } from './regras.mjs';
import { fontFaces } from './marca.mjs';
import { contraste, hexParaRgb, rgbParaHex } from './cores.mjs';
import { escaparHtml as e } from './texto.mjs';
import { fotografarELerDom } from './chrome.mjs';
import { falha } from './saida.mjs';
import { acharArquivo, lerHtml, linhasDoResumo } from './carrossel.mjs';

const MOLDE = path.join(KIT, 'molde', 'carrossel');
const AO_MESMO_TEMPO = 3;
const url = (arquivo) => pathToFileURL(arquivo).href;

// ---------- tema ----------

function mistura(a, b, parteDeA) {
  const x = hexParaRgb(a);
  const y = hexParaRgb(b);
  return rgbParaHex(...x.map((v, i) => v * parteDeA + y[i] * (1 - parteDeA)));
}

// A cor de texto da marca que mais se lê neste fundo. Preto e branco só entram se a marca não der conta.
function textoSobre(fundo, { papel, tinta }, minimo = 4.5) {
  const daMarca = [tinta, papel].sort((a, b) => contraste(b, fundo) - contraste(a, fundo))[0];
  if (contraste(daMarca, fundo) >= minimo) return daMarca;
  return contraste('#ffffff', fundo) >= contraste('#000000', fundo) ? '#ffffff' : '#000000';
}

// Suaviza o texto em direção ao fundo, sem deixar de ser lido.
function suave(texto, fundo, parte, minimo) {
  let p = parte;
  while (p < 1 && contraste(mistura(texto, fundo, p), fundo) < minimo) p += 0.04;
  return mistura(texto, fundo, Math.min(1, p));
}

const primeiraQueAparece = (cores, fundo, minimo) => cores.find((c) => contraste(c, fundo) >= minimo) || cores[cores.length - 1];

export function coresDoSlide(marca, tema, ehPonta) {
  const c = marca.cores;
  const deCor = tema === 'cor' && ehPonta;
  const fundo = deCor ? c.principal : tema === 'escuro' ? c.fundo : c.papel;
  const texto = textoSobre(fundo, c, 7);
  const marcador = primeiraQueAparece([c.destaque, c.principal, texto], fundo, 1.3);
  const forte = primeiraQueAparece([c.principal, c.destaque, texto], fundo, 1.6);
  const caixa = mistura(texto, fundo, 0.07);
  return {
    fundo,
    texto,
    'texto-2': suave(texto, fundo, 0.8, 5.5),
    'texto-3': suave(texto, fundo, 0.66, 4.8),
    caixa: contraste(texto, caixa) >= CARROSSEL.contrasteMinimo ? caixa : fundo,
    linha: mistura(texto, fundo, 0.24),
    marcador,
    'marcador-texto': textoSobre(marcador, c),
    forte,
    'forte-letra': primeiraQueAparece([c.principal, c.destaque, texto], fundo, 3.1),
    'forte-texto': textoSobre(forte, c),
    papel: c.papel,
    'papel-texto': textoSobre(c.papel, c, 7),
  };
}

// ---------- HTML de cada tipo ----------

const paragrafo = (classe, texto, minimo = 36) => (texto ? `<p class="${classe}" data-ajuste="${minimo}">${e(texto)}</p>` : '');

function comEnfase(texto, enfase) {
  const t = String(texto || '');
  const i = enfase ? t.indexOf(enfase) : -1;
  if (i === -1) return e(t);
  return `${e(t.slice(0, i))}<span class="enfase">${e(enfase)}</span>${e(t.slice(i + enfase.length))}`;
}

const titulo = (s, minimo = 56) => (s.titulo ? `<h2 data-ajuste="${minimo}">${comEnfase(s.titulo, s.enfase)}</h2>` : '');
const aspas = (s, html) => (s.aspas === false ? html : `“${html}”`);
const SETA = '<svg class="seta" viewBox="0 0 64 24" aria-hidden="true"><path d="M2 12h56M48 3l11 9-11 9" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Se o logo some neste fundo, a conferencia.js põe uma chapa atrás dele.
function assinatura(marca) {
  if (!marca.logo) return `<span class="nome">${e(marca.nome)}</span>`;
  return `<span class="logo"><img data-logo src="${e(url(daRaiz(marca.logo)))}" alt=""></span>`;
}

function imagem(s, campo, ctx, classe) {
  const foco = s.foco === undefined ? 20 : s.foco;
  return `<figure class="${classe}"><img src="${e(url(acharArquivo(ctx.pasta, s[campo])))}" alt="${e(s.alt)}" style="object-position:50% ${foco}%"></figure>`;
}

const desenho = (s, ctx, classe = 'desenho') => (s.desenho ? `<div class="${classe}">${lerHtml(s.desenho, ctx.pasta).conteudo}</div>` : '');

const CORPOS = {
  livre: (s, ctx) => lerHtml(s.arquivo, ctx.pasta).conteudo,
  ideia: (s, ctx) => `${titulo(s, 72)}${paragrafo('texto', s.texto)}${desenho(s, ctx)}`,
  passo: (s, ctx) => `<span class="numero-do-passo">${ctx.passo}</span>${titulo(s)}${paragrafo('texto', s.texto)}${s.imagem ? imagem(s, 'imagem', ctx, 'print') : ''}${desenho(s, ctx)}`,
  print: (s, ctx) => `${titulo(s, 48)}${imagem(s, 'imagem', ctx, 'print')}${paragrafo('texto', s.texto)}`,
  foto: (s) => `${titulo(s)}${paragrafo('texto', s.texto)}`,
  lista: (s) => `${titulo(s)}<ul class="lista">${s.itens.map((i) => `<li data-ajuste="36">${e(i)}</li>`).join('')}</ul>`,
  numero: (s) => `<p class="numero-grande" data-ajuste="96">${e(s.numero)}</p>${paragrafo('base', s.base)}${paragrafo('texto', s.texto)}`,
  par: (s) => `<h2 data-ajuste="48">${aspas(s, e(s.frase))}</h2>
    <div class="nao"><span class="marca" data-pequeno>${e(s.rotulo_nao || 'Evite')}</span><p data-ajuste="36">${e(s.nao)}</p></div>
    <div class="sim"><span class="marca" data-pequeno>${e(s.rotulo_sim || 'Prefira')}</span><p data-ajuste="36">${e(s.sim)}</p></div>`,
  conversa: (s) => `${titulo(s, 48)}<div class="conversa">${s.nome ? `<p class="quem">${e(s.nome)}</p>` : ''}${s.mensagens
    .map((m) => `<p class="balao ${m.de}" data-ajuste="34">${e(m.texto)}</p>`).join('')}</div>${paragrafo('texto', s.texto)}`,
  comando: (s) => `${titulo(s, 48)}<div class="comando" data-ajuste="32">${e(s.comando)}</div>${paragrafo('texto', s.texto)}`,
  resumo: (s, ctx) => (s.desenho ? `${titulo(s, 48)}${desenho(s, ctx)}` : `${titulo(s, 48)}<ol class="resumo">${linhasDoResumo(s, ctx.slides)
    .map((l) => `<li><div>${paragrafo('q', l.titulo, 34)}${paragrafo('r', l.texto, 34)}</div></li>`).join('')}</ol>`),
  cta: (s, ctx) => `${titulo(s, 84)}${s.palavra ? `<p class="palavra"><span>Comente</span><b data-ajuste="52">${e(s.palavra)}</b></p>` : ''}${paragrafo('texto', s.texto)}${desenho(s, ctx)}`,
};

const ROTULOS = { comando: 'Para copiar da legenda', resumo: 'Resumo para salvar' };

function rotuloDe(s, ctx) {
  if (s.rotulo) return s.rotulo;
  if (s.tipo === 'passo') return `Passo ${ctx.passo} de ${ctx.passos}`;
  return ROTULOS[s.tipo] || '';
}

function capa(s, ctx) {
  const foto = s.foto ? imagem(s, 'foto', ctx, 'retrato') : desenho(s, ctx, 'arte');
  return `<main class="slide t-capa${foto ? ' com-foto' : ''}">${foto}
    ${foto ? '' : `<div class="topo">${assinatura(ctx.marca)}</div>`}
    <div class="corpo">${s.rotulo ? `<p class="publico">${e(s.rotulo)}</p>` : ''}
      <h1 data-ajuste="76">${aspas({ aspas: s.aspas === true }, comEnfase(s.titulo, s.enfase))}</h1>
      ${s.virada ? `<p class="virada">${comEnfase(s.virada, s.enfase)}</p>` : ''}</div>
    <div class="pe"><span class="arroba" data-pequeno>${e(ctx.marca.arroba)}</span><span class="arraste" data-pequeno>arraste ${SETA}</span></div></main>`;
}

function corpoDoSlide(s, ctx) {
  const fio = `<div class="fio" style="width:${Math.round((ctx.n / ctx.total) * 100)}%"></div>`;
  if (s.tipo === 'livre' && !s.moldura) return `<main class="slide t-livre">${CORPOS.livre(s, ctx)}</main>`;
  if (s.tipo === 'capa') return capa(s, ctx);
  const retrato = s.tipo === 'foto' ? imagem(s, 'imagem', ctx, 'retrato') : '';
  return `<main class="slide ${s.tipo === 'livre' ? 't-emoldurado' : `t-${s.tipo}`}${s.imagem || s.desenho ? ' com-imagem' : ''}">${retrato}
    <div class="topo"><span class="rotulo" data-pequeno>${e(rotuloDe(s, ctx))}</span><span class="conta" data-pequeno>${ctx.n}/${ctx.total}</span></div>
    <div class="corpo"><div class="miolo">${CORPOS[s.tipo](s, ctx)}</div></div>
    <div class="pe">${assinatura(ctx.marca)}<span class="arroba" data-pequeno>${e(ctx.marca.arroba)}</span></div>${fio}</main>`;
}

// A página inteira de um slide. "corpo" vai separado para a checagem de marca, que não olha o CSS do molde.
export function paginaDoSlide(dados, n, { marca, pasta, todasSaoCapa = false }) {
  const s = dados.slides[n - 1];
  const total = dados.slides.length;
  const cores = coresDoSlide(marca, dados.tema, todasSaoCapa || n === 1 || n === total);
  const passos = dados.slides.map((x, i) => (x.tipo === 'passo' ? i + 1 : 0)).filter(Boolean);
  const corpo = corpoDoSlide(s, { n, total, marca, pasta, slides: dados.slides, passo: passos.indexOf(n) + 1, passos: passos.length });
  const tokens = Object.entries(cores).map(([k, v]) => `--${k}: ${v};`).join(' ');
  const limites = JSON.stringify({ fonte: CARROSSEL.fonteMinima, pequena: CARROSSEL.fonteMinimaPequena, contraste: CARROSSEL.contrasteMinimo, contrasteGrande: CARROSSEL.contrasteMinimoGrande, esticada: CARROSSEL.imagemEsticadaMax, printLargura: CARROSSEL.printLarguraMin });
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><base href="${e(`${url(pasta)}/`)}">
<style>${fontFaces(marca, (rel) => url(daRaiz(rel)))}
:root { ${tokens} --fonte-titulo: "${marca.fontes.titulo.familia}", sans-serif; --fonte-leitura: "${marca.fontes.leitura.familia}", sans-serif; --peso-titulo: ${marca.fontes.titulo.peso}; }
${fs.readFileSync(path.join(MOLDE, 'carrossel.css'), 'utf8')}</style></head>
<body>${corpo}<script>window.__limites = ${limites};
${fs.readFileSync(path.join(MOLDE, 'conferencia.js'), 'utf8')}</script></body></html>`;
  return { html, corpo };
}

const INICIO = '@@CONFERIDO:';
const FIM = ':FIM@@';

function problemasDoDom(dom) {
  const i = dom.lastIndexOf(INICIO);
  const f = dom.indexOf(FIM, i);
  if (i === -1 || f === -1) falha('SLIDE_NAO_ABRIU', {});
  return JSON.parse(decodeURIComponent(dom.slice(i + INICIO.length, f)));
}

export const nomeDoSlide = (n, tipo) => `${String(n).padStart(2, '0')}-${tipo}.png`;

// Desenha todos os slides em "saida". Devolve { arquivos, problemas: [{ slide, problema }] }.
export async function desenharSlides(dados, { marca, pasta, saida, todasSaoCapa = false }) {
  const temporaria = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-slides-'));
  const arquivos = dados.slides.map((s, i) => path.join(saida, nomeDoSlide(i + 1, s.tipo)));
  const porSlide = dados.slides.map(() => []);
  try {
    let proximo = 0;
    const trabalhar = async () => {
      while (proximo < arquivos.length) {
        const i = proximo;
        proximo += 1;
        const pagina = path.join(temporaria, `${i + 1}.html`);
        fs.writeFileSync(pagina, paginaDoSlide(dados, i + 1, { marca, pasta, todasSaoCapa }).html, 'utf8');
        const dom = await fotografarELerDom(pagina, arquivos[i], { largura: CARROSSEL.largura, altura: CARROSSEL.altura });
        porSlide[i] = problemasDoDom(dom);
      }
    };
    await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhar));
  } finally {
    fs.rmSync(temporaria, { recursive: true, force: true });
  }
  return { arquivos, problemas: porSlide.flatMap((lista, i) => lista.map((problema) => ({ slide: i + 1, problema }))) };
}

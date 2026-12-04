// Carrossel: confere o carrossel.json e tira dele o que não é desenho (texto alternativo, origens).
// O desenho fica em slides.mjs. As regras travam verdade, leitura e as decisões do aluno; o jeito
// de contar é livre, e o slide "livre" aceita o HTML do assistente.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PASTAS, daRaiz } from './caminhos.mjs';
import { CARROSSEL, SLIDES, SLIDES_OBRIGATORIOS, SLIDES_LISTAS, SLIDES_ORIGEM } from './regras.mjs';
import { validarCom } from './validar.mjs';
import { caminhoNoProjeto, enderecosExternos } from './telas-livres.mjs';
import { contarPalavras, palavras, terminaComPontuacao } from './texto.mjs';
import { textoVisivel } from './texto-visivel.mjs';

const IMAGENS = ['.png', '.jpg', '.jpeg', '.webp'];
const FOTOS_DA_MARCA = 'minha-marca/';
const MARCA_DE_MOLDE = '{{';

const vazio = (v) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
const temNumero = (v) => (Array.isArray(v) ? v.some(temNumero) : [...String(v || '')].some((ch) => ch >= '0' && ch <= '9'));

// Imagem dentro do projeto (midia/print.png) ou guardada na marca (minha-marca/fotos/eu.jpg).
export function acharArquivo(pastaProjeto, relativo) {
  const rel = String(relativo || '');
  if (rel.startsWith(FOTOS_DA_MARCA)) return fs.existsSync(PASTAS.marca) ? caminhoNoProjeto(PASTAS.marca, rel.slice(FOTOS_DA_MARCA.length)) : null;
  return caminhoNoProjeto(pastaProjeto, rel);
}

function textosDoSlide(s) {
  const textos = [];
  for (const valor of Object.values(s)) {
    if (typeof valor === 'string') textos.push(valor);
    else if (Array.isArray(valor)) valor.forEach((v) => textos.push(typeof v === 'string' ? v : String((v && v.texto) || '')));
  }
  return textos;
}

function conferirLista(s, anotar) {
  const regra = SLIDES_LISTAS[s.tipo];
  if (!regra || vazio(s[regra.campo])) return;
  const itens = s[regra.campo];
  if (itens.length < regra.min || itens.length > regra.max) anotar(`"${regra.campo}" tem ${itens.length}; use de ${regra.min} a ${regra.max}`);
  for (const item of itens) {
    const texto = typeof item === 'string' ? item : item.texto;
    const n = contarPalavras(texto);
    if (!n) anotar(`há um item vazio em "${regra.campo}"`);
    if (n > regra.palavras) anotar(`"${texto}" tem ${n} palavras; o limite é ${regra.palavras}`);
  }
}

function conferirArquivos(s, pasta, anotar) {
  for (const campo of ['foto', 'imagem']) {
    if (vazio(s[campo])) continue;
    const arquivo = acharArquivo(pasta, s[campo]);
    if (!arquivo || !fs.existsSync(arquivo)) anotar(`a imagem "${s[campo]}" não existe. Ponha em midia/, dentro do projeto, ou em minha-marca/fotos/`);
    else if (!IMAGENS.includes(path.extname(arquivo).toLowerCase())) anotar(`"${s[campo]}" precisa ser ${IMAGENS.join(', ')}`);
    if (vazio(s.alt)) anotar(`"${campo}" sem "alt": descreva a imagem para quem não enxerga`);
  }
}

// O HTML do assistente também segue as regras: sem internet, sem script e com a origem dos números.
function conferirHtml(s, pasta, anotar) {
  for (const campo of ['arquivo', 'desenho']) {
    if (vazio(s[campo])) continue;
    const { conteudo, problemas } = lerHtml(s[campo], pasta);
    problemas.forEach(anotar);
    if (campo === 'desenho' && vazio(s.alt)) anotar('"desenho" sem "alt": descreva o desenho para quem não enxerga');
    if (temNumero(textoVisivel(conteudo)) && vazio(s.origem)) anotar(`"${s[campo]}" mostra número e falta "origem" (de onde ele veio, ou "conta de exemplo").${campo === 'arquivo' && !s.moldura ? ' Se for só a numeração do slide, tire e use "moldura": true' : ''}`);
  }
}

function conferirSlide(s, pasta, anotar) {
  const campos = SLIDES[s.tipo];
  for (const chave of Object.keys(s)) {
    if (chave !== 'tipo' && !(chave in campos)) anotar(`não existe "${chave}" neste tipo. Aceitos: ${Object.keys(campos).join(', ')}`);
  }
  for (const campo of SLIDES_OBRIGATORIOS[s.tipo]) if (vazio(s[campo])) anotar(`falta "${campo}"`);
  for (const [campo, limite] of Object.entries(campos)) {
    const n = limite && typeof s[campo] === 'string' ? contarPalavras(s[campo]) : 0;
    if (n > limite && limite) anotar(`"${campo}" tem ${n} palavras; o limite é ${limite}`);
  }
  if (!vazio(s.enfase) && ![s.titulo, s.virada].some((t) => String(t || '').includes(s.enfase))) anotar('"enfase" precisa ser um trecho exato do título');
  conferirLista(s, anotar);
  conferirArquivos(s, pasta, anotar);
  conferirHtml(s, pasta, anotar);
  if (textosDoSlide(s).some((t) => t.includes(MARCA_DE_MOLDE))) anotar('sobrou marca {{ }} do molde');
  for (const campo of SLIDES_ORIGEM[s.tipo] || []) {
    if (temNumero(s[campo]) && vazio(s.origem)) anotar(`"${campo}" tem número e falta "origem" (de onde ele veio; não aparece no slide)`);
  }
  if (s.tipo === 'numero' && !vazio(s.numero) && !temNumero(s.numero)) anotar('"numero" precisa ter um número, como "7 de cada 10"');
  if (!vazio(s.desenho) && !vazio(s.foto || s.imagem)) anotar('use "desenho" ou a imagem, não os dois');
  if (vazio(s.extra) !== vazio(s.extra_curta)) anotar('"extra" e "extra_curta" andam juntos: a situação e o que fazer');
}

const TAGS_DE_PAGINA = ['<!doctype', '<html', '<head', '<body'];
const FIM_DO_NOME = ['>', '/', ' ', '\n', '\r', '\t'];
// "<head>" sim, "<header>" não.
const temTag = (html, tag) => html.split(tag).slice(1).some((resto) => resto === '' || FIM_DO_NOME.includes(resto[0]));

// HTML do assistente (slide livre ou desenho). Devolve { conteudo, problemas }.
export function lerHtml(relativo, pasta) {
  const arquivo = caminhoNoProjeto(pasta, relativo);
  if (!arquivo || !fs.existsSync(arquivo) || path.extname(arquivo).toLowerCase() !== '.html') {
    return { conteudo: '', problemas: [`o arquivo "${relativo}" precisa ser um .html que existe dentro do projeto`] };
  }
  const conteudo = fs.readFileSync(arquivo, 'utf8');
  const problemas = enderecosExternos(conteudo).map((e) => `busca coisa na internet (${e}): ponha o arquivo em midia/, dentro do projeto`);
  const minusculo = conteudo.toLowerCase();
  if (TAGS_DE_PAGINA.some((t) => temTag(minusculo, t))) problemas.push(`"${relativo}" é só o miolo: sem <html>, <head> nem <body>. Para o fundo, use um <div> que ocupe tudo`);
  if (conteudo.includes('../')) problemas.push(`"${relativo}" usa "../": os caminhos partem da pasta do projeto, então escreva midia/<arquivo> ou slides/<arquivo>`);
  if (temTag(minusculo, '<script')) problemas.push('slide é imagem parada: use só HTML e CSS, sem <script>');
  if (conteudo.includes(MARCA_DE_MOLDE)) problemas.push(`sobrou marca {{ }} em "${relativo}"`);
  return { conteudo, problemas };
}

const umaLinha = (texto) => palavras(texto).join(' ');

function conferirConjunto(dados, anotar) {
  const tipos = dados.slides.map((s) => s.tipo);
  if (tipos[0] !== 'capa' && tipos[0] !== 'livre') anotar('', 'o primeiro slide é a capa (ou um slide livre no lugar dela)');
  if (tipos.slice(1).includes('capa')) anotar('', 'só existe uma capa, e ela é o primeiro slide');
  const ultimo = tipos[tipos.length - 1];
  if (ultimo !== 'cta' && ultimo !== 'livre') anotar('', 'o último slide é o pedido (cta), ou um slide livre no lugar dele');
  if (tipos.slice(0, -1).includes('cta')) anotar('', 'um pedido só, no último slide');
  if (tipos.filter((t) => t === 'resumo').length > 1) anotar('', 'só um resumo por carrossel');
  const pares = tipos.filter((t) => t === 'par').length;
  dados.slides.forEach((s, i) => {
    if (s.tipo === 'resumo' && vazio(s.desenho) && vazio(s.itens) && pares < 2) anotar(i + 1, 'sem "itens" e sem "desenho", o resumo usa os slides "par": precisa de 2 ou mais');
    if (s.tipo === 'resumo' && !vazio(s.desenho) && !vazio(s.itens)) anotar(i + 1, 'no resumo, use "itens" ou "desenho", não os dois');
    if (s.tipo === 'resumo' && !vazio(s.itens) && !vazio(s.extra)) anotar(i + 1, '"extra" só entra no resumo montado com os "par"; com "itens", ponha a linha nos itens');
    // Texto dentro de imagem não se copia: o pedido para a IA vai inteiro na legenda.
    if (s.tipo === 'comando' && !vazio(s.comando) && !umaLinha(dados.legenda).includes(umaLinha(s.comando))) {
      anotar(i + 1, 'o texto de "comando" precisa estar inteiro e igual na legenda: ninguém copia texto de uma imagem');
    }
  });
  if ([...dados.legenda].length > CARROSSEL.legendaMax) anotar('', `a legenda tem ${[...dados.legenda].length} caracteres; o Instagram aceita ${CARROSSEL.legendaMax}`);
}

// Só as capas candidatas (./estudio capas): cada uma por si, sem as regras do conjunto.
export function conferirCapas(dados, pasta) {
  const doEsquema = validarCom('carrossel', { ...dados, slides: [...dados.slides, { tipo: 'cta' }] });
  if (doEsquema.length) return doEsquema.map((e) => ({ slide: 'capas', problema: `${e.caminho}: ${e.problema}` }));
  const problemas = [];
  dados.slides.forEach((s, i) => conferirSlide(s, pasta, (problema) => problemas.push({ slide: i + 1, problema })));
  return problemas;
}

// Confere tudo de uma vez. Devolve { problemas: [{ slide, problema }], avisos: [texto] }.
export function conferirCarrossel(dados, pasta) {
  const problemas = [];
  const anotar = (slide, problema) => problemas.push({ slide: slide === '' ? 'carrossel' : slide, problema });
  const doEsquema = validarCom('carrossel', dados);
  if (doEsquema.length) return { problemas: doEsquema.map((e) => ({ slide: 'carrossel', problema: `${e.caminho}: ${e.problema}` })), avisos: [] };
  dados.slides.forEach((s, i) => {
    conferirSlide(s, pasta, (p) => anotar(i + 1, p));
  });
  if (dados.legenda.includes(MARCA_DE_MOLDE)) anotar('', 'sobrou marca {{ }} do molde na legenda');
  conferirConjunto(dados, anotar);
  const avisos = [];
  const capa = dados.slides[0];
  const naCapa = contarPalavras(capa.titulo || '');
  if (naCapa > CARROSSEL.capaMeta) avisos.push(`a capa tem ${naCapa} palavras no título; a meta é até ${CARROSSEL.capaMeta}`);
  const [min, max] = CARROSSEL.slidesMeta;
  if (dados.slides.length < min || dados.slides.length > max) avisos.push(`são ${dados.slides.length} slides; o que costuma funcionar fica entre ${min} e ${max}`);
  return { problemas, avisos };
}

const comAspas = (s) => (s.aspas === false ? s.frase : `“${s.frase}”`);

// As linhas do resumo: os itens escritos ou, sem eles, uma por slide "par". Com desenho, é ele que mostra.
export function linhasDoResumo(s, slides) {
  if (!vazio(s.desenho)) return [];
  if (!vazio(s.itens)) return s.itens.map((texto) => ({ titulo: '', texto }));
  const linhas = slides.filter((x) => x.tipo === 'par').map((p) => ({ titulo: comAspas(p), texto: p.curta }));
  if (!vazio(s.extra)) linhas.push({ titulo: s.extra, texto: s.extra_curta });
  return linhas;
}

function leitura(s, slides) {
  const partes = [s.rotulo];
  if (s.tipo === 'par') partes.push(comAspas(s), `${s.rotulo_nao || 'Evite'}: ${s.nao}`, `${s.rotulo_sim || 'Prefira'}: ${s.sim}`);
  else if (s.tipo === 'numero') partes.push(s.numero, s.base, s.texto);
  else if (s.tipo === 'resumo') partes.push(s.titulo, ...linhasDoResumo(s, slides).map((l, i) => `${i + 1}. ${l.titulo ? `${l.titulo}: ` : ''}${l.texto}`));
  else if (s.tipo === 'lista') partes.push(s.titulo, ...s.itens);
  else if (s.tipo === 'conversa') partes.push(s.titulo, ...s.mensagens.map((m) => `${m.de === 'eu' ? 'Eu' : s.nome || 'A outra pessoa'}: ${m.texto}`), s.texto);
  else if (s.tipo === 'comando') partes.push(s.titulo, s.comando, s.texto);
  else if (s.tipo === 'cta') partes.push(s.titulo, s.palavra ? `Comente ${s.palavra}` : '', s.texto);
  else partes.push(s.titulo, s.virada, s.texto);
  return partes.map((p) => umaLinha(p)).filter(Boolean).join(' · ');
}

// Texto alternativo de cada slide: o que está escrito nele, mais a descrição da imagem.
export function textoAlternativo(dados) {
  return dados.slides.map((s, i) => {
    const escrito = s.tipo === 'livre' ? '' : leitura(s, dados.slides);
    const imagem = vazio(s.alt) ? '' : s.tipo === 'livre' ? s.alt : `Imagem: ${s.alt}`;
    const liga = escrito && imagem ? (terminaComPontuacao(escrito) ? ' ' : '. ') : '';
    return `Slide ${i + 1}: ${escrito}${liga}${imagem}`;
  }).join('\n');
}

export function origens(dados) {
  return dados.slides.map((s, i) => ({ slide: i + 1, origem: s.origem })).filter((o) => !vazio(o.origem));
}

const DO_SISTEMA = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];
const ehHtml = (arquivo) => path.extname(arquivo).toLowerCase() === '.html';

function arquivosDe(pasta) {
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta, { withFileTypes: true }).filter((item) => !DO_SISTEMA.includes(item.name)).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((item) => (item.isDirectory() ? arquivosDe(path.join(pasta, item.name)) : [path.join(pasta, item.name)]));
}

// O HTML dos slides e tudo o que ele pode puxar de slides/ e midia/. Rascunho de HTML e arquivo que o
// sistema cria sozinho ficam de fora. Imagem solta entra: pedir nota de novo é melhor do que entregar
// a foto antiga porque o nome dela foi escrito de outro jeito no HTML.
function arquivosDoHtml(dados, pasta) {
  const usados = dados.slides.flatMap((s) => [s.arquivo, s.desenho]).filter(Boolean).map((r) => caminhoNoProjeto(pasta, r)).filter((a) => a && fs.existsSync(a));
  if (!usados.length) return [];
  return [...new Set([...usados, ...['slides', 'midia'].flatMap((n) => arquivosDe(path.join(pasta, n))).filter((a) => !ehHtml(a))])];
}

// Muda quando muda qualquer coisa que aparece nos slides: o texto, uma imagem, um HTML, o logo ou a
// letra. A nota do avaliador e a aprovação do aluno valem para esta versão da peça, e só para ela.
export function digitalDoCarrossel(dados, pasta, marca) {
  const h = crypto.createHash('sha256');
  h.update(JSON.stringify(dados));
  h.update(JSON.stringify({ nome: marca.nome, arroba: marca.arroba, logo: marca.logo, cores: marca.cores, fontes: marca.fontes }));
  const daMarca = [marca.logo, marca.fontes.titulo.arquivo, marca.fontes.leitura.arquivo].filter(Boolean).map(daRaiz);
  const dosSlides = dados.slides.flatMap((s) => [s.foto, s.imagem]).filter(Boolean).map((r) => acharArquivo(pasta, r));
  for (const arquivo of [...daMarca, ...dosSlides]) if (arquivo && fs.existsSync(arquivo)) h.update(fs.readFileSync(arquivo));
  for (const arquivo of arquivosDoHtml(dados, pasta)) h.update(path.basename(arquivo)).update(fs.readFileSync(arquivo));
  return h.digest('hex');
}

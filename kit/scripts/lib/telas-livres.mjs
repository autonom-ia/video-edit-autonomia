// Tela livre e mídia: o assistente desenha a tela do jeito que a cena pede (HTML, CSS e GSAP)
// ou põe uma gravação de tela, um vídeo de apoio ou uma imagem. O estúdio confere o resultado,
// não a forma: arquivo dentro do projeto, animação que dá para refazer quadro a quadro,
// nada da internet na hora de montar e CSS que não vaza para o resto do vídeo (Issue #10).
import fs from 'node:fs';
import path from 'node:path';
import { MAO_NA_FRENTE, MASTER, MIDIA, PLUGINS_GSAP, RITMO, TELA_LIVRE } from './regras.mjs';

// Coisas que fazem o vídeo sair diferente a cada montagem, ou travar o navegador escondido.
const NAO_DETERMINISTICO = [
  ['Math.random', 'sorteio (Math.random): o quadro muda a cada montagem'],
  ['Date.now', 'relógio (Date.now)'],
  ['new Date', 'relógio (new Date)'],
  ['performance.now', 'relógio (performance.now)'],
  ['setTimeout', 'timer (setTimeout): anime pela linha do tempo'],
  ['setInterval', 'timer (setInterval): anime pela linha do tempo'],
  ['requestAnimationFrame', 'requestAnimationFrame: anime pela linha do tempo'],
  ['fetch(', 'busca na internet (fetch)'],
  ['XMLHttpRequest', 'busca na internet (XMLHttpRequest)'],
  ['import(', 'import dinâmico'],
  ['repeat: -1', 'repetição infinita (repeat: -1): use um número'],
  ['repeat:-1', 'repetição infinita (repeat:-1): use um número'],
  ['gsap.utils.random', 'sorteio (gsap.utils.random)'],
  ['gsap.utils.shuffle', 'sorteio (gsap.utils.shuffle)'],
  ['WebSocket', 'conexão com a internet (WebSocket)'],
  ['sendBeacon', 'envio para a internet (sendBeacon)'],
  ['ws://', 'conexão com a internet (ws://)'],
  ['wss://', 'conexão com a internet (wss://)'],
];

// "Date(" sem "new" também é relógio, mas "updateDate(" é nome de função do assistente.
function chamaRelogioSolto(conteudo) {
  let i = conteudo.indexOf('Date(');
  while (i !== -1) {
    const antes = i === 0 ? '' : conteudo[i - 1];
    const ehNome = (antes >= 'a' && antes <= 'z') || (antes >= 'A' && antes <= 'Z') || (antes >= '0' && antes <= '9') || antes === '_' || antes === '$' || antes === '.';
    if (!ehNome) return true;
    i = conteudo.indexOf('Date(', i + 1);
  }
  return false;
}

// Endereço sem protocolo ("//cdn...") só conta depois de src=, href= ou url(: em comentário
// de JavaScript, "//" é comum.
const INICIOS_DE_ENDERECO = ['src="//', "src='//", 'src=//', 'href="//', "href='//", 'href=//', 'url(//', 'url("//', "url('//"];

// Endereço que pode aparecer sem ser busca na internet (o nome do formato SVG).
const ENDERECOS_PERMITIDOS = ['http://www.w3.org/', 'https://www.w3.org/'];

export function enderecosExternos(conteudo) {
  const achados = [];
  const minusculo = conteudo.toLowerCase();
  for (const inicio of INICIOS_DE_ENDERECO) {
    let i = minusculo.indexOf(inicio);
    while (i !== -1) {
      let fim = i;
      while (fim < conteudo.length && !' >)'.includes(conteudo[fim])) fim += 1;
      achados.push(conteudo.slice(i, fim));
      i = minusculo.indexOf(inicio, i + inicio.length);
    }
  }
  for (const prefixo of ['http://', 'https://']) {
    let i = conteudo.indexOf(prefixo);
    while (i !== -1) {
      if (!ENDERECOS_PERMITIDOS.some((ok) => conteudo.startsWith(ok, i))) {
        let fim = i;
        while (fim < conteudo.length && !' "\'()<>'.includes(conteudo[fim])) fim += 1;
        achados.push(conteudo.slice(i, fim));
      }
      i = conteudo.indexOf(prefixo, i + prefixo.length);
    }
  }
  return achados;
}

// Conteúdo de cada <style> do fragmento.
export function blocosDeEstilo(html) {
  const blocos = [];
  const minusculo = html.toLowerCase();
  let i = minusculo.indexOf('<style');
  while (i !== -1) {
    const abre = html.indexOf('>', i);
    const fecha = minusculo.indexOf('</style', abre);
    if (abre === -1 || fecha === -1) break;
    blocos.push(html.slice(abre + 1, fecha));
    i = minusculo.indexOf('<style', fecha);
  }
  return blocos;
}

function semComentariosCss(css) {
  let saida = '';
  let i = 0;
  while (i < css.length) {
    if (css.startsWith('/*', i)) {
      const fim = css.indexOf('*/', i + 2);
      i = fim === -1 ? css.length : fim + 2;
    } else {
      saida += css[i];
      i += 1;
    }
  }
  return saida;
}

// "#tela-t1 .x" é da tela t1; "#tela-t10 .x" não é.
function comecaPelaTela(sel, raiz) {
  if (!sel.startsWith(raiz)) return false;
  const depois = sel[raiz.length];
  return depois === undefined || ' .#:[>+~,'.includes(depois);
}

const PASSO_DE_KEYFRAME = (sel) => sel === 'from' || sel === 'to' || (sel.endsWith('%') && !Number.isNaN(Number(sel.slice(0, -1))));

// Seletores de CSS que não começam pela própria tela (vazam para o resto do vídeo).
export function seletoresVazados(css, idDaTela) {
  const raiz = `#tela-${idDaTela}`;
  const vazados = [];
  const limpo = semComentariosCss(css);
  let atual = '';
  for (const ch of limpo) {
    if (ch === '{') {
      const cabeca = atual.trim();
      atual = '';
      if (!cabeca || cabeca.startsWith('@')) continue;
      for (const parte of cabeca.split(',')) {
        const sel = parte.trim();
        if (!sel || PASSO_DE_KEYFRAME(sel) || comecaPelaTela(sel, raiz)) continue;
        vazados.push(sel);
      }
    } else if (ch === '}' || ch === ';') {
      atual = '';
    } else {
      atual += ch;
    }
  }
  return vazados;
}

// Caminho relativo à pasta do projeto, sem sair dela.
export function caminhoNoProjeto(pastaProjeto, relativo) {
  if (typeof relativo !== 'string' || !relativo.trim()) return null;
  if (path.isAbsolute(relativo) || relativo.split('/').includes('..') || relativo.split('\\').includes('..')) return null;
  const completo = path.resolve(pastaProjeto, relativo);
  const base = path.resolve(pastaProjeto) + path.sep;
  if (!completo.startsWith(base)) return null;
  // Atalho (link simbólico) que aponta para fora do projeto não vale.
  if (fs.existsSync(completo)) {
    const real = fs.realpathSync(completo);
    const baseReal = fs.realpathSync(pastaProjeto) + path.sep;
    if (!real.startsWith(baseReal) || fs.lstatSync(completo).isSymbolicLink()) return null;
  }
  return completo;
}

export function tipoDeMidia(arquivo) {
  const ext = path.extname(String(arquivo || '')).toLowerCase();
  if (MIDIA.video.includes(ext)) return 'video';
  if (MIDIA.imagem.includes(ext)) return 'imagem';
  return null;
}

// Plugins do GSAP citados pelo nome dentro do fragmento.
export function pluginsCitados(conteudo) {
  return PLUGINS_GSAP.filter((nome) => conteudo.includes(nome));
}

// A tela livre usa o three.js (o montar copia a biblioteca só nesse caso).
export function citaThree(conteudo) {
  return String(conteudo || '').includes(TELA_LIVRE.three.citacao);
}

// Qual mão fica na frente do objeto da tela ("ambas", "maior", "esquerda" ou "direita"), ou null.
// Com "mao_na_frente", a tela vai para trás da pessoa e só a mão escolhida volta para a frente:
// o objeto cobre o corpo e passa por trás dos dedos (Issue #46).
export function maoNaFrente(tela) {
  const lado = tela && tela.tipo === 'livre' && tela.campos ? tela.campos.mao_na_frente : undefined;
  return MAO_NA_FRENTE.lados.includes(lado) ? lado : null;
}

// "frente" (o padrão) ou "atras" (cenário atrás da pessoa recortada, ou objeto atrás da mão).
export function camadaDaTela(tela) {
  if (maoNaFrente(tela)) return 'atras';
  return tela && tela.tipo === 'livre' && tela.campos && tela.campos.camada === 'atras' ? 'atras' : 'frente';
}

// A tela livre pede a posição das mãos (./estudio maos). A mão na frente do objeto também pede:
// a máscara da mão sai dos pontos medidos.
export function pedeMaos(tela) {
  if (maoNaFrente(tela)) return true;
  return Boolean(tela && tela.tipo === 'livre' && tela.campos && tela.campos.maos === true);
}

const noQuadro = (t) => Math.round(t * MASTER.fps) / MASTER.fps;

// Do quadro em que a tela aparece (4 quadros antes do "entra") até ela sumir depois da saída.
// É o trecho do take que o recorte (tela atrás) e a medida das mãos cobrem.
export function intervaloNoAr(tela) {
  return { inicio: noQuadro(Math.max(0, tela.entra - RITMO.antecipacaoCardS)), fim: noQuadro(tela.sai + TELA_LIVRE.saidaS) };
}

// As chamadas de gesto(...) no código de uma tela livre (ctx.gesto('id'), com espaço, aspas
// simples, duplas ou crase). Devolve { ids, semId }: ids escritos no código e quantas chamadas de
// ctx.gesto têm o id montado no código (variável, conta, crase com ${...}), que o estúdio não
// consegue conferir antes de montar. Leitura caractere a caractere, sem expressão regular.
const LETRA_DE_NOME = (ch) => Boolean(ch) && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '_' || ch === '$');
const ESPACO = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
export function chamadasDeGesto(conteudo) {
  const texto = String(conteudo || '');
  const ids = new Set();
  let semId = 0;
  const nome = 'gesto';
  let i = texto.indexOf(nome);
  while (i !== -1) {
    const antes = texto[i - 1];
    let j = i + nome.length;
    if (!LETRA_DE_NOME(antes) && !LETRA_DE_NOME(texto[j])) {
      while (ESPACO(texto[j])) j += 1;
      if (texto[j] === '(') {
        j += 1;
        while (ESPACO(texto[j])) j += 1;
        const aspa = texto[j];
        let id = null;
        if (aspa === "'" || aspa === '"' || aspa === '`') {
          const fim = texto.indexOf(aspa, j + 1);
          if (fim !== -1) {
            let k = fim + 1;
            while (ESPACO(texto[k])) k += 1;
            const escrito = texto.slice(j + 1, fim);
            if (texto[k] === ')' && !(aspa === '`' && escrito.includes('${'))) id = escrito;
          }
        }
        if (id !== null) ids.add(id);
        // só conta como chamada sem id a de um método (ctx.gesto(x)): "gesto (" num texto da tela não é
        else if (antes === '.') semId += 1;
      }
    }
    i = texto.indexOf(nome, i + nome.length);
  }
  return { ids: [...ids], semId };
}

// Ids citados em ctx.gesto('id') no código de uma tela livre.
export function gestosCitados(conteudo) {
  return chamadasDeGesto(conteudo).ids;
}

// Gestos que uma tela livre usa (ctx.gesto) e que acontecem com a tela fora do ar: o efeito
// aconteceria com a tela invisível. livres: { idDaTela: código }; instantes: { idDoGesto: s }.
// Devolve [{ tela, gesto, instante, no_ar: [inicio, fim] }].
export function gestosForaDaTela(telas, livres, instantes) {
  const fora = [];
  for (const tela of telas || []) {
    if (tela.tipo !== 'livre' || typeof tela.entra !== 'number' || typeof tela.sai !== 'number') continue;
    const no = intervaloNoAr(tela);
    for (const id of gestosCitados(livres[tela.id] || '')) {
      const t = instantes[id];
      if (typeof t !== 'number') continue;
      if (t < no.inicio - 1e-3 || t > no.fim + 1e-3) fora.push({ tela: tela.id, gesto: id, instante: t, no_ar: [no.inicio, no.fim] });
    }
  }
  return fora;
}

// O objeto preso na mão (Issue #48) segue as mãos medidas: sem elas, ele fica parado.
const PEDEM_MAOS = ['prender', 'papel', 'corda', 'sombraNaMao'];

// As funções do objeto preso na mão que o fragmento chama (ctx.papel(...) e afins).
export function presoCitado(conteudo) {
  return PEDEM_MAOS.filter((nome) => String(conteudo || '').includes(`.${nome}(`));
}

// Confere o HTML de uma tela livre. Devolve a lista de problemas (vazia = aprovado).
// entradaPropria: a tela faz a própria chegada, então precisa registrar a animação.
// temMaos: false quando a tela não pede as mãos ("maos": true ou "mao_na_frente"); sem dizer, não
// confere.
export function conferirFragmento(conteudo, idDaTela, { entradaPropria = false, temMaos } = {}) {
  const problemas = [];
  for (const [trecho, porque] of NAO_DETERMINISTICO) {
    if (conteudo.includes(trecho)) problemas.push(`não pode usar ${porque}`);
  }
  if (!conteudo.includes('new Date') && chamaRelogioSolto(conteudo)) problemas.push('não pode usar relógio (Date())');
  const registra = conteudo.includes('__telaLivre') && (conteudo.includes(`'${idDaTela}'`) || conteudo.includes(`"${idDaTela}"`));
  if (entradaPropria && !registra) problemas.push(`com "entrada": "propria", a tela precisa registrar a animação em window.__telaLivre['${idDaTela}']; sem isso ela fica parada`);
  for (const endereco of enderecosExternos(conteudo)) {
    problemas.push(`busca coisa na internet (${endereco}): ponha o arquivo na pasta midia do projeto e use assets/midia/<nome>`);
  }
  for (const css of blocosDeEstilo(conteudo)) {
    const vazados = seletoresVazados(css, idDaTela);
    if (vazados.length) problemas.push(`CSS que vaza para o resto do vídeo: ${vazados.slice(0, 5).join(', ')}. Comece cada regra por #tela-${idDaTela}`);
  }
  if (conteudo.includes('data-start')) problemas.push('não use data-start dentro da tela livre: o tempo vem de "entra" e "sai" no cenas.json');
  const presos = temMaos === false ? presoCitado(conteudo) : [];
  if (presos.length) problemas.push(`usa ${presos.map((n) => `ctx.${n}`).join(', ')} (objeto preso na mão), que segue as mãos medidas: ponha "maos": true (ou "mao_na_frente") nesta tela do cenas.json e rode ./estudio maos. Sem isso o objeto fica parado`);
  return problemas;
}

// Lê e confere o arquivo de uma tela livre ou de mídia. Devolve { problemas, conteudo }.
export function lerTelaDeArquivo(tela, pastaProjeto) {
  const rel = tela.campos && tela.campos.arquivo;
  const caminho = pastaProjeto ? caminhoNoProjeto(pastaProjeto, rel) : null;
  if (!pastaProjeto) return { problemas: [], conteudo: null, caminho: null };
  if (!caminho) return { problemas: [`"arquivo" precisa ser um caminho dentro da pasta do projeto, sem atalho para fora (veio "${rel}")`], conteudo: null, caminho: null };
  if (!fs.existsSync(caminho)) return { problemas: [`o arquivo "${rel}" não existe na pasta do projeto`], conteudo: null, caminho };
  if (tela.tipo === 'midia') {
    if (!tipoDeMidia(caminho)) return { problemas: [`"${rel}" não é vídeo nem imagem que o estúdio usa`], conteudo: null, caminho };
    return { problemas: [], conteudo: null, caminho };
  }
  if (path.extname(caminho).toLowerCase() !== '.html') return { problemas: [`a tela livre precisa ser um arquivo .html (veio "${rel}")`], conteudo: null, caminho };
  const conteudo = fs.readFileSync(caminho, 'utf8');
  return { problemas: conferirFragmento(conteudo, tela.id, { entradaPropria: (tela.campos || {}).entrada === 'propria', temMaos: pedeMaos(tela) }), conteudo, caminho };
}

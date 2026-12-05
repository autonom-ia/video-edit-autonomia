// O que o avaliador independente lê de cada arquivo. Ele não pode receber a meta (nota mínima),
// as notas que o assistente deu aos ganchos nem a aposta do vídeo: isso puxa a nota dele.
// Tudo por métodos de texto, sem expressão regular.

// Do título (linha que começa por ele) até o próximo título do mesmo nível ou acima.
function secao(texto, titulo) {
  const linhas = texto.split('\n');
  const inicio = linhas.findIndex((l) => l.startsWith(titulo));
  if (inicio < 0) throw new Error(`seção "${titulo}" não encontrada`);
  const nivel = titulo.indexOf(' ');
  const acima = [];
  for (let n = 2; n <= nivel; n += 1) acima.push(`${'#'.repeat(n)} `);
  let fim = linhas.length;
  for (let i = inicio + 1; i < linhas.length; i += 1) {
    if (acima.some((a) => linhas[i].startsWith(a))) {
      fim = i;
      break;
    }
  }
  return linhas.slice(inicio, fim).join('\n').trim();
}

const REGUA_DO_TIPO = {
  roteiro: '### Régua de roteiro',
  video: '### Régua de vídeo',
  carrossel: '### Régua de carrossel',
  premissa: '### Derrubador de premissa',
};

// A régua só com o que o avaliador daquele tipo usa. Fica de fora "Para quem chama o avaliador"
// (nota mínima, ruído, teto) e os modelos de brief.
export function reguaDoPacote(texto, tipo) {
  const partes = ['# Régua', ''];
  if (tipo === 'premissa') return `${[...partes, secao(texto, REGUA_DO_TIPO.premissa)].join('\n')}\n`;
  const ponderada = secao(texto, '## Nota ponderada');
  partes.push(
    secao(texto, '## Princípios'), '',
    ponderada.slice(0, ponderada.indexOf('\n### ')).trim(), '',
    secao(texto, REGUA_DO_TIPO[tipo]), '',
    secao(texto, '## As 3 perguntas fixas'), '',
    secao(texto, '## O que o avaliador devolve'),
  );
  return `${partes.join('\n')}\n`;
}

// As regras sem a abertura e sem a seção de processo: as duas falam de nota e de rodadas.
export function regrasDoPacote(guia) {
  const texto = `# Regras de produção\n\n${guia.slice(guia.indexOf('## 1. '))}`;
  const processo = secao(texto, '## 9. Processo');
  const i = texto.indexOf(processo);
  return `${texto.slice(0, i)}${texto.slice(i + processo.length).trimStart()}`;
}

const SO_DO_ASSISTENTE = ['Código:', 'Hipótese:', 'Leva:'];

// O começo da linha sem marca de lista e de negrito: "- **Nota:** 9" -> "Nota: 9".
function semMarcas(texto) {
  const limpo = texto.split('**').join('').trim();
  return limpo.startsWith('- ') ? limpo.slice(2).trim() : limpo;
}

// "2. Falado: ..." -> 2; linha que não abre item -> null.
function numeroDoItem(linha) {
  const limpa = semMarcas(linha);
  const ponto = limpa.indexOf('. ');
  const numero = ponto > 0 ? Number(limpa.slice(0, ponto)) : NaN;
  return Number.isInteger(numero) ? numero : null;
}

// O roteiro sem a aposta do vídeo, sem a nota dos ganchos e sem os ganchos preteridos.
export function roteiroDoPacote(texto) {
  const linhas = texto.split('\n').filter((l) => !SO_DO_ASSISTENTE.some((p) => semMarcas(l).startsWith(p)));
  const inicio = linhas.findIndex((l) => l.startsWith('## Ganchos'));
  if (inicio < 0) return linhas.join('\n');
  let fim = linhas.findIndex((l, i) => i > inicio && l.startsWith('## '));
  if (fim < 0) fim = linhas.length;
  const ganchos = linhas.slice(inicio + 1, fim);
  const marca = ganchos.find((l) => semMarcas(l).startsWith('Escolhido:'));
  const escolhido = marca ? parseInt(semMarcas(marca).slice('Escolhido:'.length).trim(), 10) : NaN;
  const achou = ganchos.some((l) => numeroDoItem(l) === escolhido);
  const limpos = [];
  let item = null;
  for (const l of ganchos) {
    if (l === marca) continue;
    const numero = numeroDoItem(l);
    if (numero !== null) item = numero;
    if (achou && item !== null && item !== escolhido) continue;
    limpos.push(l.split(' · ').filter((p) => !semMarcas(p).startsWith('Nota:')).join(' · '));
  }
  return [...linhas.slice(0, inicio), '## Gancho', ...limpos, '', ...linhas.slice(fim)].join('\n');
}

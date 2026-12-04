// A versão dos slides: um código que muda quando muda qualquer coisa neles, inclusive o desenho do estúdio.
// É o que liga a nota do avaliador e a aprovação do aluno aos slides que eles viram.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { KIT } from './caminhos.mjs';
import { CARROSSEL } from './regras.mjs';
import { lerJson, escreverJson } from './json.mjs';
import { falha } from './saida.mjs';
import { ehCarrossel, exigirArquivo, lerMarca } from './projeto.mjs';
import { digitalDoCarrossel } from './carrossel.mjs';

const DESENHO = [['molde', 'carrossel', 'carrossel.css'], ['molde', 'carrossel', 'conferencia.js'], ['scripts', 'lib', 'slides.mjs']];

export function codigoDaPeca(dados, pasta, marca) {
  const h = crypto.createHash('sha256').update(digitalDoCarrossel(dados, pasta, marca));
  for (const partes of DESENHO) h.update(fs.readFileSync(path.join(KIT, ...partes)));
  return h.digest('hex');
}

export function exigirCarrossel(estado) {
  if (!ehCarrossel(estado)) falha('NAO_E_CARROSSEL', { caminho: estado.caminho });
}

// O que está desenhado agora em projetos/P/carrossel/. Para com erro se o texto mudou depois.
export function carrosselDesenhado(projeto) {
  const manifesto = lerJson(exigirArquivo(projeto.arq(CARROSSEL.pasta, 'manifesto.json')));
  const dados = lerJson(projeto.arq('carrossel.json'));
  const faltam = manifesto.slides.filter((s) => !fs.existsSync(projeto.arq(CARROSSEL.pasta, s)));
  if (faltam.length || manifesto.peca !== codigoDaPeca(dados, projeto.pasta, lerMarca())) falha('CARROSSEL_DESATUALIZADO', { faltam });
  return { manifesto, dados };
}

export function pecaDesenhada(projeto, estado) {
  return ehCarrossel(estado) ? carrosselDesenhado(projeto).manifesto.peca : undefined;
}

// Cada rodada do avaliador guarda o carrossel.json e os arquivos que os slides usam. Assim dá para
// voltar à melhor versão inteira, com a nota e a aprovação que ela já tinha.
const ARQUIVOS_DA_VERSAO = ['carrossel.json', 'slides', 'midia'];
const DO_SISTEMA = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];
const pastaDaRodada = (projeto, rodada) => projeto.arq('versoes', `rodada-${rodada}`);

function copiarVersao(origem, destino) {
  for (const nome of ARQUIVOS_DA_VERSAO) {
    const para = path.join(destino, nome);
    fs.rmSync(para, { recursive: true, force: true });
    if (fs.existsSync(path.join(origem, nome))) fs.cpSync(path.join(origem, nome), para, { recursive: true });
  }
}

export function guardarRodada(projeto, rodada, peca) {
  const pasta = pastaDaRodada(projeto, rodada);
  fs.mkdirSync(pasta, { recursive: true });
  copiarVersao(projeto.pasta, pasta);
  escreverJson(path.join(pasta, 'peca.json'), { peca });
}

const conteudo = (pasta) => ARQUIVOS_DA_VERSAO.map((nome) => {
  const item = path.join(pasta, nome);
  if (!fs.existsSync(item)) return '';
  const h = crypto.createHash('sha256');
  const somar = (arquivo) => {
    if (!fs.statSync(arquivo).isDirectory()) h.update(path.basename(arquivo)).update(fs.readFileSync(arquivo));
    else fs.readdirSync(arquivo).filter((n) => !DO_SISTEMA.includes(n)).sort().forEach((n) => somar(path.join(arquivo, n)));
  };
  somar(item);
  return h.digest('hex');
}).join();

// Volta o projeto à versão da rodada e devolve a peça que o avaliador viu. O que estava no projeto e
// ainda não tinha sido guardado em rodada nenhuma fica em versoes/antes-de-voltar.
export function voltarParaRodada(projeto, rodada) {
  const pasta = pastaDaRodada(projeto, rodada);
  const { peca } = lerJson(exigirArquivo(path.join(pasta, 'peca.json')));
  const atual = conteudo(projeto.pasta);
  const guardadas = fs.readdirSync(projeto.arq('versoes')).map((n) => projeto.arq('versoes', n)).filter((p) => fs.statSync(p).isDirectory());
  if (!guardadas.some((p) => conteudo(p) === atual)) {
    const antes = projeto.arq('versoes', 'antes-de-voltar');
    fs.mkdirSync(antes, { recursive: true });
    copiarVersao(projeto.pasta, antes);
  }
  copiarVersao(pasta, projeto.pasta);
  return peca;
}

export function pecaDaRodada(projeto, estado) {
  return lerJson(exigirArquivo(path.join(pastaDaRodada(projeto, (estado.rodadas || {}).carrossel || 0), 'peca.json'))).peca;
}

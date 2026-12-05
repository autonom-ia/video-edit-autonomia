// IA paga (Issue #52): o interruptor e a chave do aluno.
//
// - Tudo fica em <estudio>/.ferramentas/ia-paga/, que está fora do git (.gitignore) e que a
//   atualização não toca. Desinstalar apaga junto.
// - Vem desligado. Ligar pede as palavras do aluno, que ficam gravadas.
// - A chave mora num arquivo de texto que o aluno abre e cola sozinho. Ela nunca passa pela
//   conversa, nunca é impressa e nunca entra em mensagem de erro: quem precisa mostrar algo que
//   veio da plataforma passa o texto por esconder().
import fs from 'node:fs';
import path from 'node:path';
import { FERR, EH_WINDOWS } from '../caminhos.mjs';
import { lerJson, escreverJson, escreverTexto } from '../json.mjs';
import { plataforma } from './catalogo.mjs';
import { falha, KitErro } from '../saida.mjs';

export const PASTA_PADRAO = path.join(FERR, 'ia-paga');
export const CONFIG = 'config.json';

export function configVazia() {
  return { versao: 1, plataformas: {} };
}

// Config estragada (o aluno mexeu, o disco cortou no meio) conta como tudo desligado: o seguro é não
// gastar. Assim o estado e o desligar sempre funcionam, e o próximo ligar ou desligar regrava o
// arquivo inteiro.
export function lerConfig(pasta = PASTA_PADRAO) {
  let c;
  try {
    c = lerJson(path.join(pasta, CONFIG), configVazia());
  } catch (erro) {
    if (erro instanceof KitErro && erro.codigo === 'ARQUIVO_INVALIDO') return configVazia();
    throw erro;
  }
  return c && typeof c === 'object' && c.plataformas && typeof c.plataformas === 'object' ? c : configVazia();
}

function salvarConfig(pasta, config) {
  garantirPastaPrivada(pasta);
  escreverJson(path.join(pasta, CONFIG), config);
  protegerArquivo(path.join(pasta, CONFIG));
}

// Ligada só quando o aluno ligou, com as palavras dele gravadas.
export function estaLigada(config, idPlataforma) {
  const p = config.plataformas[idPlataforma];
  return Boolean(p && p.ligada === true && typeof p.resposta === 'string' && p.resposta.trim());
}

export function ligar(pasta, idPlataforma, resposta, quando = new Date().toISOString()) {
  const config = lerConfig(pasta);
  config.plataformas[idPlataforma] = { ligada: true, resposta: String(resposta).trim(), quando };
  salvarConfig(pasta, config);
  return config;
}

export function desligar(pasta, idPlataforma, quando = new Date().toISOString()) {
  const config = lerConfig(pasta);
  const atual = config.plataformas[idPlataforma] || {};
  config.plataformas[idPlataforma] = { ...atual, ligada: false, desligada_em: quando };
  salvarConfig(pasta, config);
  return config;
}

export function arquivoDaChave(pasta, idPlataforma) {
  return path.join(pasta, `chave-${idPlataforma}.txt`);
}

function garantirPastaPrivada(pasta) {
  fs.mkdirSync(pasta, { recursive: true });
  if (!EH_WINDOWS) {
    try {
      fs.chmodSync(pasta, 0o700);
    } catch {
      // Pasta que não aceita permissão (disco externo): a chave continua fora do git.
    }
  }
}

function protegerArquivo(arquivo) {
  if (EH_WINDOWS) return;
  try {
    fs.chmodSync(arquivo, 0o600);
  } catch {
    // idem
  }
}

// O arquivo que o aluno abre para colar a chave. As linhas com # são a explicação.
export function textoDoArquivoDaChave(idPlataforma) {
  const p = plataforma(idPlataforma);
  return [
    `# Cole a sua chave da ${p.nome} na linha vazia logo abaixo, salve (Cmd+S no Mac, Ctrl+S no Windows) e feche.`,
    '# A chave fica só neste computador. Nunca cole a chave na conversa com o assistente.',
    `# Onde pegar a chave: ${p.onde_pegar_a_chave}`,
    '# Para tirar a chave, peça ao assistente para esquecer a chave.',
    '',
    '',
  ].join('\n');
}

// O que está no lugar do arquivo da chave: null (nada), ou o resultado do lstat.
function oQueTemNoLugar(arquivo) {
  try {
    return fs.lstatSync(arquivo);
  } catch (erro) {
    if (erro && erro.code === 'ENOENT') return null;
    throw erro;
  }
}

// Cria o arquivo da chave, se ainda não existe. Devolve o caminho. Se há outra coisa no lugar (uma
// pasta), não mexe: a leitura avisa com IA_PAGA_CHAVE_ILEGIVEL, e o esquecer-chave limpa.
export function prepararArquivoDaChave(pasta, idPlataforma) {
  garantirPastaPrivada(pasta);
  const arquivo = arquivoDaChave(pasta, idPlataforma);
  const noLugar = oQueTemNoLugar(arquivo);
  if (!noLugar) escreverTexto(arquivo, textoDoArquivoDaChave(idPlataforma));
  if (!noLugar || noLugar.isFile()) protegerArquivo(arquivo);
  return arquivo;
}

// Lê o texto como o Bloco de Notas ou o TextEdit gravaram: UTF-8 (com ou sem BOM) ou UTF-16.
function lerTextoDoAluno(arquivo) {
  const bruto = fs.readFileSync(arquivo);
  if (bruto.length >= 2 && bruto[0] === 0xff && bruto[1] === 0xfe) return bruto.subarray(2).toString('utf16le');
  if (bruto.length >= 2 && bruto[0] === 0xfe && bruto[1] === 0xff) {
    const trocado = Buffer.from(bruto.subarray(2));
    trocado.swap16();
    return trocado.toString('utf16le');
  }
  const texto = bruto.toString('utf8');
  return texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
}

// Caractere aceito numa chave: ASCII visível, sem espaço.
const caractereDeChave = (ch) => ch.charCodeAt(0) > 32 && ch.charCodeAt(0) < 127;

export const TAMANHO_DA_CHAVE = Object.freeze({ min: 8, max: 300 });

// A chave colada, ou null. Linhas com # e linhas vazias não contam; aspas em volta saem.
export function chaveDoTexto(texto) {
  for (const linha of String(texto).split('\n')) {
    let t = linha.trim();
    if (!t || t.startsWith('#')) continue;
    if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) t = t.slice(1, -1).trim();
    if (t.length < TAMANHO_DA_CHAVE.min || t.length > TAMANHO_DA_CHAVE.max) return null;
    if (![...t].every(caractereDeChave)) return null;
    return t;
  }
  return null;
}

// A chave, ou null quando o arquivo não existe ou não tem chave. Arquivo que existe e não abre
// (sem permissão, uma pasta no lugar do arquivo) para com IA_PAGA_CHAVE_ILEGIVEL: pedir para colar
// de novo não resolveria.
export function lerChave(pasta, idPlataforma) {
  const arquivo = arquivoDaChave(pasta, idPlataforma);
  let texto;
  try {
    texto = lerTextoDoAluno(arquivo);
  } catch (erro) {
    if (erro && erro.code === 'ENOENT') return null;
    falha('IA_PAGA_CHAVE_ILEGIVEL', { plataforma: idPlataforma, erro: String((erro && erro.code) || 'desconhecido') });
  }
  return chaveDoTexto(texto);
}

// 'tem', 'falta' ou 'ilegivel' (o arquivo existe e não abre). Não para: o estado e o ligar mostram a
// situação, e só o gerar e o conferir param com IA_PAGA_CHAVE_ILEGIVEL.
export function situacaoDaChave(pasta, idPlataforma) {
  try {
    return lerChave(pasta, idPlataforma) === null ? 'falta' : 'tem';
  } catch (erro) {
    if (erro instanceof KitErro && erro.codigo === 'IA_PAGA_CHAVE_ILEGIVEL') return 'ilegivel';
    throw erro;
  }
}

export function temChave(pasta, idPlataforma) {
  return situacaoDaChave(pasta, idPlataforma) === 'tem';
}

// Apaga o arquivo da chave deste aluno (a pedido dele). Devolve true se havia arquivo. Se no lugar
// do arquivo há uma pasta (o caso de IA_PAGA_CHAVE_ILEGIVEL), ela sai também: o nome é do estúdio,
// dentro de .ferramentas/ia-paga.
export function esquecerChave(pasta, idPlataforma) {
  const arquivo = arquivoDaChave(pasta, idPlataforma);
  const noLugar = oQueTemNoLugar(arquivo);
  if (!noLugar) return false;
  fs.rmSync(arquivo, { force: true, recursive: noLugar.isDirectory() });
  return true;
}

export const ESCONDIDA = '[chave escondida]';
const LIMITE_DO_DETALHE = 300;

// Tira a chave de qualquer texto antes de ele ir para a tela, o registro ou um erro.
export function esconder(texto, chave) {
  let t = String(texto === undefined || texto === null ? '' : texto);
  if (chave && chave.length >= TAMANHO_DA_CHAVE.min) t = t.split(chave).join(ESCONDIDA);
  return t.length > LIMITE_DO_DETALHE ? `${t.slice(0, LIMITE_DO_DETALHE)}...` : t;
}

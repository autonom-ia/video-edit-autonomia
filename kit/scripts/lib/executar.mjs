// Roda programas com tempo-limite, captura a saída e tira segredos do texto.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { ambienteFilhos } from './ambiente.mjs';
import { PASTAS } from './caminhos.mjs';

const LIMITE_CAPTURA = 4 * 1024 * 1024;
const CARACTERES_DE_SEGREDO = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';

// Parte o texto em trechos: os que só têm letra, número, _ e - (candidatos a segredo) e o resto.
// Laço por caractere, sem regex.
function trechos(texto) {
  const lista = [];
  let atual = null;
  for (const ch of String(texto)) {
    const candidato = CARACTERES_DE_SEGREDO.includes(ch);
    if (!atual || atual.candidato !== candidato) {
      atual = { candidato, texto: '' };
      lista.push(atual);
    }
    atual.texto += ch;
  }
  return lista;
}

// Pasta que não dá para ler fica sem nomes: a linha JSON do comando não pode depender disso, e o
// pior que acontece é o nome voltar escondido.
function listar(pasta) {
  try {
    return fs.readdirSync(pasta);
  } catch {
    return [];
  }
}

// Nomes de pasta e de arquivo do estúdio (projeto, referência, vídeo) não são segredo, mesmo
// longos: o assistente precisa deles para rodar o comando seguinte. "2026-12-02-" mais o título
// do vídeo passa fácil de 32 caracteres.
export function nomesDoEstudio(pastas = [PASTAS.projetos, PASTAS.referencias, PASTAS.brutos, PASTAS.prontos]) {
  const nomes = new Set();
  for (const pasta of pastas) {
    for (const nome of listar(pasta)) {
      for (const t of trechos(nome)) if (t.candidato) nomes.add(t.texto);
    }
  }
  return nomes;
}

// Sequências de 32+ caracteres [A-Za-z0-9_-] viram <REDACTED>, menos os nomes conhecidos.
export function sanear(texto, conhecidos = new Set()) {
  if (!texto) return '';
  return trechos(texto)
    .map((t) => (t.candidato && t.texto.length >= 32 && !conhecidos.has(t.texto) ? '<REDACTED>' : t.texto))
    .join('');
}

function anexar(atual, pedaco) {
  const novo = atual + pedaco;
  return novo.length > LIMITE_CAPTURA ? novo.slice(novo.length - LIMITE_CAPTURA) : novo;
}

export function rodar(comando, argumentos = [], opcoes = {}) {
  const { cwd, timeoutMs = 10 * 60 * 1000, env, aoReceber } = opcoes;
  return new Promise((resolve) => {
    let saida = '';
    let erro = '';
    let tempoEsgotado = false;
    let filho;
    try {
      filho = spawn(comando, argumentos, {
        cwd,
        env: env || ambienteFilhos(),
        windowsHide: true,
        shell: false,
      });
    } catch (falhou) {
      resolve({ codigo: -1, saida: '', erro: String(falhou && falhou.message), tempoEsgotado: false, naoAchou: true });
      return;
    }
    const relogio = setTimeout(() => {
      tempoEsgotado = true;
      filho.kill('SIGKILL');
    }, timeoutMs);
    filho.stdout.setEncoding('utf8');
    filho.stderr.setEncoding('utf8');
    filho.stdout.on('data', (d) => {
      saida = anexar(saida, d);
      if (aoReceber) aoReceber(d, 'saida');
    });
    filho.stderr.on('data', (d) => {
      erro = anexar(erro, d);
      if (aoReceber) aoReceber(d, 'erro');
    });
    filho.on('error', (falhou) => {
      clearTimeout(relogio);
      resolve({ codigo: -1, saida, erro: erro + String(falhou && falhou.message), tempoEsgotado, naoAchou: falhou && falhou.code === 'ENOENT' });
    });
    filho.on('close', (codigo) => {
      clearTimeout(relogio);
      resolve({ codigo: codigo === null ? -1 : codigo, saida, erro, tempoEsgotado, naoAchou: false });
    });
  });
}

export function ultimasLinhas(texto, n = 12) {
  const linhas = String(texto || '').split('\n').map((l) => l.trimEnd()).filter((l) => l.length > 0);
  return sanear(linhas.slice(-n).join('\n'), nomesDoEstudio());
}

export function progresso(mensagem) {
  process.stderr.write(`${mensagem}\n`);
}

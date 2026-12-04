// Testes da Issue #30 (roteiro que vende): o guia existe, o pacote do avaliador de roteiro
// o leva junto, e a régua de roteiro tem "Vende", a verdade como barreira e pesos que somam 10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guiasDoPacote } from '../scripts/comandos/pacote-revisor.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

// Linhas da tabela de uma seção "### ..." da régua: [critério, peso].
function tabelaDaSecao(texto, titulo) {
  const inicio = texto.indexOf(titulo);
  assert.ok(inicio >= 0, `seção ${titulo} não encontrada`);
  const resto = texto.slice(inicio + titulo.length);
  const fim = resto.indexOf('\n### ');
  const secao = fim >= 0 ? resto.slice(0, fim) : resto;
  return secao
    .split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| Critério') && !l.startsWith('|---'))
    .map((l) => {
      const celulas = l.split('|').map((c) => c.trim());
      return [celulas[1], Number(celulas[2].replace(',', '.'))];
    });
}

test('o guia roteiro-que-vende existe e traz a estrutura inteira', () => {
  const guia = ler('guias/roteiro-que-vende.md');
  for (const bloco of ['Gancho', 'Chamada', 'Cena', 'Virada', 'Mecanismo', 'Ganho', 'Pedido e fecho']) {
    assert.ok(guia.includes(`**${bloco}**`), `falta o bloco ${bloco} na tabela`);
  }
  assert.ok(guia.includes('isso me faz querer?'));
});

test('pacote do avaliador: só o roteiro leva os guias de roteiro', () => {
  const nomes = (tipo) => guiasDoPacote(tipo).map(([, nome]) => nome);
  assert.deepEqual(nomes('roteiro'), ['regras.md', 'regua.md', 'roteiro-que-vende.md', 'tipos-de-roteiro.md']);
  assert.deepEqual(nomes('video'), ['regras.md', 'regua.md']);
  assert.deepEqual(nomes('premissa'), ['regras.md', 'regua.md']);
  for (const [guia] of guiasDoPacote('roteiro')) assert.ok(fs.existsSync(path.join(RAIZ, 'guias', guia)), `guias/${guia} não existe`);
});

test('régua de roteiro: Vende pesa mais, verdade é barreira e os pesos somam 10', () => {
  const regua = ler('guias/regua-do-revisor.md');
  const linhas = tabelaDaSecao(regua, '### Régua de roteiro');
  const pesos = Object.fromEntries(linhas);
  assert.equal(linhas.reduce((s, [, p]) => s + p, 0), 10);
  assert.equal(Math.max(...linhas.map(([, p]) => p)), pesos.Vende);
  assert.equal(pesos.Verdade, undefined, 'Verdade não entra na conta: é barreira');
  assert.ok(regua.includes('**Barreira: Verdade e riscos**'));
});

test('régua de vídeo continua somando 10', () => {
  const linhas = tabelaDaSecao(ler('guias/regua-do-revisor.md'), '### Régua de vídeo');
  assert.equal(linhas.reduce((s, [, p]) => s + p, 0), 10);
});

test('molde do roteiro: a fala segue a estrutura do guia', () => {
  const molde = ler('modelos/roteiro.md');
  const fala = molde.slice(molde.indexOf('## Fala'), molde.indexOf('## Texto na tela'));
  const blocos = fala.split('\n').filter((l) => l.startsWith('> '));
  const rotulos = blocos.map((l) => l.slice(4, l.indexOf(':')));
  assert.deepEqual(rotulos, ['gancho', 'chamada', 'cena', 'virada', 'mecanismo', 'mecanismo', 'ganho', 'pedido e fecho']);
});

test('avaliação: verdade reprovada não passa, qualquer que seja a nota', async () => {
  const { registrarAvaliacao, ultimaAvaliacao, passou } = await import('../scripts/lib/decisoes.mjs');
  const base = { rodadas: { roteiro: 3 } };
  const reprovada = registrarAvaliacao(base, { tipo: 'roteiro', nota: '9,2', pareceCopia: false, verdadeReprovada: true, quando: '2026-12-01T00:00:00Z' }).estado;
  assert.equal(passou(ultimaAvaliacao(reprovada, 'roteiro')), false);
  const ok = registrarAvaliacao(base, { tipo: 'roteiro', nota: '9,2', pareceCopia: false, quando: '2026-12-01T00:00:00Z' }).estado;
  assert.equal(passou(ultimaAvaliacao(ok, 'roteiro')), true);
  assert.equal(ultimaAvaliacao(ok, 'roteiro').verdade_reprovada, false);
});

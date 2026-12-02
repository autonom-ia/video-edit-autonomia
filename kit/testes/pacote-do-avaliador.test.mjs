// Testes da Issue #33: o avaliador não recebe a meta nem as notas do assistente, e o nome do
// projeto volta inteiro na resposta do comando.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guiasDoPacote } from '../scripts/comandos/pacote-revisor.mjs';
import { reguaDoPacote, regrasDoPacote, roteiroDoPacote } from '../scripts/lib/pacote.mjs';
import { nomesDoEstudio, sanear } from '../scripts/lib/executar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8').split('\r\n').join('\n');

test('nenhum guia do pacote diz a nota mínima nem o teto', () => {
  for (const tipo of ['premissa', 'roteiro', 'video']) {
    for (const [guia, nome, filtro] of guiasDoPacote(tipo)) {
      const texto = filtro(ler(`guias/${guia}`));
      for (const meta of ['8,5', '8.5', '8,7', 'Nota mínima', 'costuma parar em 8', 'leva a uns 8']) {
        assert.ok(!texto.includes(meta), `${nome} (${tipo}) tem "${meta}"`);
      }
    }
  }
});

test('a régua do pacote traz tudo o que o brief manda usar, e só do tipo', () => {
  const guia = ler('guias/regua-do-revisor.md');
  const roteiro = reguaDoPacote(guia, 'roteiro');
  const video = reguaDoPacote(guia, 'video');
  for (const texto of [roteiro, video]) {
    for (const parte of ['## Princípios', '## Nota ponderada', 'soma dos pesos', '## As 3 perguntas fixas', '## O que o avaliador devolve', 'VERDADE E RISCOS']) {
      assert.ok(texto.includes(parte), `falta ${parte}`);
    }
    assert.ok(!texto.includes('Modelo de brief'));
    assert.ok(!texto.includes('Para quem chama o avaliador'));
  }
  assert.ok(roteiro.includes('**Barreira: Verdade e riscos**') && roteiro.includes('| Vende | 3 |'));
  assert.ok(!roteiro.includes('### Régua de vídeo'));
  assert.ok(video.includes('### Régua de vídeo') && !video.includes('### Régua de roteiro'));
  const premissa = reguaDoPacote(guia, 'premissa');
  assert.ok(premissa.includes('De pé com ajuste') && !premissa.includes('Vende'));
});

test('as regras do pacote perdem só a seção de processo', () => {
  const titulos = (texto) => texto.split('\n').filter((l) => l.startsWith('## '));
  const antes = ler('guias/regras-de-producao.md');
  const depois = regrasDoPacote(antes);
  assert.deepEqual(titulos(depois), titulos(antes).filter((t) => t !== '## 9. Processo'));
  assert.ok(depois.includes('## 10. Efeitos de cena') && depois.includes('**52.'));
  assert.ok(!depois.includes('**53.'));
});

test('régua sem a seção esperada falha alto, em vez de mandar pacote vazio', () => {
  assert.throws(() => reguaDoPacote('# Régua\n', 'roteiro'), { message: 'seção "## Nota ponderada" não encontrada' });
});

const ROTEIRO = [
  '# Roteiro: teste', '',
  '- Pauta: A · Gancho: 2 · Fórmula: 28',
  '- Premissa e prova: vale · confirmação do aluno',
  '- Código: 2026-12-02-x · Tipo: base · Variável: gancho',
  '- Hipótese: Se for bem, aprendemos que y',
  '- Leva: projetos/P/leva-de-ganchos.md (18 ganchos)', '',
  '## Ganchos', '',
  '1. Falado: "Um" · Escrito: "U" · Nota: 10/12',
  '   Visual do quadro 0: preterido',
  '2. Falado: "Dois" · Escrito: "D" · Visual do quadro 0: bolo · Nota: 11/12 (vídeo base: /10)',
  '3. Falado: "Três" · Escrito: "T" · Nota: 9/12', '',
  'Escolhido: 2', '',
  '## Fala', '', '> Dois', '', '## Texto na tela', '', '- 0,0 s · gancho escrito: "D"', '',
].join('\n');

test('o roteiro do pacote leva só o gancho escolhido, sem nota e sem hipótese', () => {
  const texto = roteiroDoPacote(ROTEIRO);
  for (const fora of ['Nota:', 'Hipótese', 'Código:', 'Leva:', '"Um"', 'preterido', '"Três"', 'Escolhido']) {
    assert.ok(!texto.includes(fora), `sobrou ${fora}`);
  }
  for (const dentro of ['2. Falado: "Dois" · Escrito: "D" · Visual do quadro 0: bolo', '- Premissa e prova: vale', '## Fala\n\n> Dois', '- 0,0 s · gancho escrito: "D"']) {
    assert.ok(texto.includes(dentro), `faltou ${dentro}`);
  }
});

test('negrito e lista nos rótulos não furam o filtro', () => {
  const texto = roteiroDoPacote(ROTEIRO.split('Nota:').join('**Nota:**').replace('Escolhido: 2', '- **Escolhido:** 2').replace('- Hipótese:', '- **Hipótese:**'));
  for (const fora of ['11/12', '"Um"', '"Três"', 'Hipótese', 'Escolhido']) assert.ok(!texto.includes(fora), `sobrou ${fora}`);
  assert.ok(texto.includes('"Dois"'));
});

test('sem "Escolhido" legível, os ganchos ficam e só a nota sai; sem a seção, o texto fica igual', () => {
  const texto = roteiroDoPacote(ROTEIRO.replace('Escolhido: 2', 'Escolhido: o segundo'));
  assert.ok(texto.includes('"Um"') && texto.includes('"Três"') && !texto.includes('Nota:'));
  const semGanchos = '# Roteiro\n\n## Fala\n\n> Oi\n';
  assert.equal(roteiroDoPacote(semGanchos), semGanchos);
});

test('nome longo de projeto, referência ou vídeo volta inteiro; segredo continua escondido', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-nomes-'));
  try {
    const projeto = '2026-12-02-quanto-cobrar-pelo-bolo-de-festa';
    fs.mkdirSync(path.join(pasta, projeto));
    fs.writeFileSync(path.join(pasta, 'gravacao_do_celular_da_ultima_terca_feira.mp4'), '');
    const nomes = nomesDoEstudio([pasta, path.join(pasta, 'nao-existe'), path.join(pasta, 'gravacao_do_celular_da_ultima_terca_feira.mp4')]);
    assert.equal(sanear(`projetos/${projeto}/estado.json`, nomes), `projetos/${projeto}/estado.json`);
    assert.equal(sanear('gravacao_do_celular_da_ultima_terca_feira.mp4', nomes), 'gravacao_do_celular_da_ultima_terca_feira.mp4');
    const segredo = 'b'.repeat(40);
    assert.equal(sanear(`chave=${segredo}`, nomes), 'chave=<REDACTED>');
    assert.equal(sanear(`${projeto}${segredo}`, nomes), '<REDACTED>');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

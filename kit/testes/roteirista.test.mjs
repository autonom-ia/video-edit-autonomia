// Testes da Issue #41: a conta do que estourou, os endereços de canal, e as skills roteirista e
// chefe-de-copy com o crédito e a licença de quem escreveu o original.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESTOURO, mediana, medirCanal, enderecoDoCanal, canaisDaBusca, juntarListas, somarCanais, semEssaAba } from '../scripts/lib/estouros.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const videos = (views) => views.map((v, i) => ({ id: `v${i}`, titulo: `vídeo ${i}`, views: v }));

test('mediana com quantidade ímpar, par e vazia', () => {
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([]), 0);
});

test('a mediana pula os 3 mais novos e usa os 12 seguintes', () => {
  // 3 novos com quase nada, 12 de 1000, e os antigos: um estouro, um no limite e um logo abaixo.
  const m = medirCanal(videos([1, 1, 1, ...Array(12).fill(1000), 9000, 3000, 2990]));
  assert.equal(m.medido, true);
  assert.equal(m.mediana, 1000);
  assert.deepEqual(m.estouros.map((v) => v.views), [9000, 3000], '2990 arredonda para 3,0 mas não chegou lá');
  assert.deepEqual(m.estouros.map((v) => v.multiplo), [9, 3]);
  assert.ok(m.fracos.every((v) => v.views > 1), 'vídeo novo não entra nos fracos');
});

test('estouro entre os mais novos conta', () => {
  const m = medirCanal(videos([8000, 1, 1, ...Array(12).fill(1000)]));
  assert.deepEqual(m.estouros.map((v) => v.views), [8000]);
});

test('canal com poucos vídeos, sem contagem ou parado em zero não é medido', () => {
  assert.equal(medirCanal(videos(Array(ESTOURO.minimo - 1).fill(1000))).medido, false);
  assert.equal(medirCanal(videos([...Array(10).fill(1000), ...Array(10).fill(undefined)])).medido, false);
  assert.equal(medirCanal(videos([...Array(10).fill(1000), ...Array(10).fill(null)])).medido, false);
  assert.equal(medirCanal(videos(Array(20).fill(0))).medido, false);
});

test('canal pequeno sai marcado como sinal fraco', () => {
  assert.equal(medirCanal(videos(Array(20).fill(100))).sinal_fraco, true);
  assert.equal(medirCanal(videos(Array(20).fill(ESTOURO.medianaPequena))).sinal_fraco, false);
});

test('endereço do canal: aceita @, nome e link do YouTube; recusa o resto', () => {
  const certo = 'https://www.youtube.com/@canal/shorts';
  for (const t of ['@canal', 'canal', ' @canal ', 'https://www.youtube.com/@canal', 'youtube.com/@canal/videos', 'https://m.youtube.com/@canal?x=1']) {
    assert.equal(enderecoDoCanal(t, 'shorts'), certo, t);
  }
  assert.equal(enderecoDoCanal('https://www.youtube.com/channel/UCabc', 'videos'), 'https://www.youtube.com/channel/UCabc/videos');
  for (const t of ['', '   ', 'https://instagram.com/canal', 'instagram.com/canal', 'https://www.youtube.com/', 'https://www.youtube.com/watch?v=abc', 'https://youtube.com.falso.com/@canal', 'dois nomes', 'file:///etc/passwd']) {
    assert.equal(enderecoDoCanal(t, 'shorts'), null, t);
  }
});

test('texto que começa com traço não vira opção do baixador', () => {
  const r = enderecoDoCanal('--exec', 'shorts');
  assert.ok(r === null || r.startsWith('https://www.youtube.com/'));
});

test('busca: junta por canal e põe na frente quem mais apareceu', () => {
  const r = canaisDaBusca([
    { channel: 'A', channel_url: 'u/a', title: 'um' },
    { channel: 'B', channel_url: 'u/b', title: 'dois' },
    { channel: 'B', channel_url: 'u/b', title: 'três' },
    { title: 'sem canal' },
    null,
  ]);
  assert.deepEqual(r.map((c) => [c.canal, c.apareceu]), [['B', 2], ['A', 1]]);
});

// Números de uma leitura real: em português o baixador devolveu 53 para "5,3 mil" e 23 para "2,3 mi".
test('views vêm da lista em inglês e o título, da lista em português', () => {
  const en = [{ id: 'a', title: 'How to', view_count: 5300 }, { id: 'b', title: 'Only here', view_count: 2300000 }, null];
  const pt = [{ id: 'b', title: 'Como fazer', view_count: 23 }, { id: 'a', title: 'O jeito', view_count: 53 }];
  assert.deepEqual(juntarListas(en, pt), [{ id: 'a', titulo: 'O jeito', views: 5300 }, { id: 'b', titulo: 'Como fazer', views: 2300000 }]);
  assert.deepEqual(juntarListas(en, []).map((v) => v.titulo), ['How to', 'Only here']);
});

test('canal sem a aba pedida é canal sem vídeos ali, não falha de leitura', () => {
  assert.equal(semEssaAba('ERROR: [youtube:tab] UC74: This channel does not have a shorts tab'), true);
  assert.equal(semEssaAba('ERROR: HTTP Error 404: Not Found'), false);
  assert.equal(semEssaAba(undefined), false);
});

test('medir de novo no mesmo dia soma canais e troca só o repetido', () => {
  const r = somarCanais([{ id: 'a', mediana: 1 }, { id: 'b', mediana: 2 }], [{ id: 'b', mediana: 9 }, { id: 'c', mediana: 3 }]);
  assert.deepEqual(r.map((c) => [c.id, c.mediana]), [['a', 1], ['b', 9], ['c', 3]]);
  assert.deepEqual(somarCanais(undefined, [{ id: 'a' }]), [{ id: 'a' }]);
});

test('as duas skills e o guia trazem o autor, e a licença está no repositório', () => {
  const pares = [
    ['.claude/skills/roteirista/SKILL.md', 'Melvyn Malherbe', 'licencas/MIT-video-agent-skills.txt'],
    ['guias/tipos-de-roteiro.md', 'Melvyn Malherbe', 'licencas/MIT-video-agent-skills.txt'],
    ['.claude/skills/chefe-de-copy/SKILL.md', 'Rob Palmer', 'licencas/CC-BY-4.0-copychief.txt'],
  ];
  const creditos = ler('CREDITOS.md');
  for (const [arquivo, autor, licenca] of pares) {
    const texto = ler(arquivo);
    assert.ok(texto.includes(autor) && texto.includes(licenca), `${arquivo} sem crédito`);
    assert.ok(ler(licenca).includes(autor), `${licenca} sem o autor`);
    assert.ok(creditos.includes(autor) && creditos.includes(licenca), `CREDITOS.md sem ${autor}`);
  }
});

test('os tipos do molde de roteiro são os do guia', () => {
  const guia = ler('guias/tipos-de-roteiro.md').toLowerCase();
  const linha = ler('modelos/roteiro.md').split('\n').find((l) => l.startsWith('- Trabalho:'));
  const [trabalhos, tipos] = linha.split('· Tipo de roteiro:').map((p) => p.slice(p.indexOf('{{') + 2, p.indexOf('}}')).split('|').map((x) => x.trim()));
  assert.equal(trabalhos.length, 3);
  assert.equal(tipos.length, 5);
  for (const nome of [...trabalhos, ...tipos]) assert.ok(guia.includes(`| **${nome}**`), `guia sem "${nome}"`);
});

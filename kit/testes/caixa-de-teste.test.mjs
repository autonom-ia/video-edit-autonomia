// Caixa de teste de quem desenvolve o estúdio (issue #62): revisar uma branch sem copiar a pasta
// de ferramentas, apagar ao terminar com sucesso ou com falha, e não deixar filho órfão.
// Também o cache comum, que só vale com ESTUDIO_CACHE_COMUM=1 (o aluno não muda).
// A caixa é coisa de Mac (e de Linux): no Windows essa parte fica pulada; o cache vale igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pastasDeCache } from '../scripts/lib/ambiente.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(RAIZ, 'instalar', 'caixa-de-teste.sh');
const AMBIENTE = path.join(RAIZ, 'instalar', 'ambiente.sh');
const semCaixa = process.platform === 'win32' ? 'a caixa de teste é só para Mac e Linux' : false;

const pastaTemp = (nome) => fs.mkdtempSync(path.join(os.tmpdir(), `estudio-62-${nome}-`));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function vivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function esperarAte(condicao, ms = 8000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (condicao()) return true;
    await esperar(100);
  }
  return condicao();
}

// Um "estúdio instalado" de mentira e uma worktree de mentira, com um arquivo commitado,
// um ainda não commitado e um ignorado pelo git.
function cenario() {
  const base = pastaTemp('cenario');
  const instalado = path.join(base, 'estudio-de-reels');
  const ferr = path.join(instalado, '.ferramentas');
  for (const d of ['bin', 'node/bin', 'python', 'uv-tools', 'venv/bin', 'cache/hf', 'ia-paga', 'versao-anterior-20261205']) {
    fs.mkdirSync(path.join(ferr, d), { recursive: true });
  }
  fs.writeFileSync(path.join(ferr, 'bin', 'ffmpeg'), 'programa');
  fs.writeFileSync(path.join(ferr, 'venv', 'bin', 'python3'), 'venv');
  fs.writeFileSync(path.join(ferr, 'cache', 'hf', 'modelo.bin'), 'modelo grande');
  fs.writeFileSync(path.join(ferr, 'ia-paga', 'chave'), 'segredo');
  fs.writeFileSync(path.join(ferr, 'instalacao.json'), '{"ok":true}');
  fs.mkdirSync(path.join(instalado, 'node_modules'));

  const wt = path.join(base, 'worktree');
  fs.mkdirSync(path.join(wt, 'kit'), { recursive: true });
  fs.writeFileSync(path.join(wt, '.gitignore'), 'projetos/*\nnode_modules/\n');
  fs.writeFileSync(path.join(wt, 'kit', 'commitado.txt'), 'v1');
  fs.writeFileSync(path.join(wt, 'kit', 'apagado.txt'), 'some');
  const git = (...a) => execFileSync('git', ['-C', wt, ...a], { stdio: 'pipe' });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=teste', '-c', 'user.email=teste@exemplo.invalid', 'commit', '-q', '-m', 'base');
  fs.writeFileSync(path.join(wt, 'kit', 'commitado.txt'), 'v2 ainda não commitado');
  fs.writeFileSync(path.join(wt, 'kit', 'novo.txt'), 'novo');
  fs.rmSync(path.join(wt, 'kit', 'apagado.txt'));
  fs.mkdirSync(path.join(wt, 'projetos', 'teste62'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'projetos', 'teste62', 'take.txt'), 'take');

  const caixas = path.join(base, 'caixas');
  const env = { ...process.env, ESTUDIO_CAIXAS: caixas, ESTUDIO_FERRAMENTAS_INSTALADAS: ferr };
  const caixa = (...args) => spawnSync('bash', [SCRIPT, ...args], { env, encoding: 'utf8' });
  return { base, instalado, ferr, wt, caixas, env, caixa };
}

// Nenhum processo da rodada sobrou (o script, o vigia, o comando e o filho levam o caminho
// do arquivo de pid na linha de comando).
const sobrou = (marca) => spawnSync('ps', ['-A', '-o', 'command='], { encoding: 'utf8' }).stdout
  .split('\n').filter((linha) => linha.includes(marca)).join('\n');

const ultimaLinha = (r) => JSON.parse(r.stdout.trim().split('\n').at(-1));

test('cache: o aluno continua com tudo dentro de .ferramentas', () => {
  const c = pastasDeCache({}, '/est/.ferramentas', '/casa');
  assert.equal(c.HF_HOME, path.join('/est/.ferramentas', 'cache', 'hf'));
  assert.equal(c.UV_CACHE_DIR, path.join('/est/.ferramentas', 'cache', 'uv'));
  assert.equal(c.EARSHOT_HOME, path.join('/est/.ferramentas', 'cache', 'earshot'));
  assert.equal(c.HYPERFRAMES_CACHE_DIR, path.join('/est/.ferramentas', 'cache', 'hyperframes'));
  // um HF_HOME global do aluno não muda o lugar sem a chave
  assert.equal(pastasDeCache({ HF_HOME: '/outro' }, '/est/.ferramentas', '/casa').HF_HOME, path.join('/est/.ferramentas', 'cache', 'hf'));
  assert.equal(pastasDeCache({ ESTUDIO_CACHE_COMUM: 'sim' }, '/est/.ferramentas', '/casa').HF_HOME, path.join('/est/.ferramentas', 'cache', 'hf'));
});

test('cache: com ESTUDIO_CACHE_COMUM=1, os caches comuns do computador', () => {
  const c = pastasDeCache({ ESTUDIO_CACHE_COMUM: '1' }, '/est/.ferramentas', '/casa');
  assert.deepEqual(c, {
    UV_CACHE_DIR: path.join('/casa', '.cache', 'uv'),
    HF_HOME: path.join('/casa', '.cache', 'huggingface'),
    EARSHOT_HOME: path.join('/casa', '.cache', 'earshot'),
    HYPERFRAMES_CACHE_DIR: path.join('/casa', '.cache', 'hyperframes'),
  });
});

test('cache: o ambiente.sh segue a mesma regra (e respeita o HF_HOME de quem desenvolve)', { skip: semCaixa }, () => {
  const ler = (extra) => {
    // sem herdar nada de quem roda o teste (dentro de uma caixa, ESTUDIO_CACHE_COMUM já vem 1)
    const env = { ...process.env, HOME: '/casa', ESTUDIO_REPO: '/est', ESTUDIO_FERRAMENTAS: '/est/.ferramentas' };
    for (const v of ['ESTUDIO_CACHE_COMUM', 'HF_HOME', 'UV_CACHE_DIR', 'EARSHOT_HOME', 'HYPERFRAMES_CACHE_DIR', 'npm_config_cache']) delete env[v];
    Object.assign(env, extra);
    const r = spawnSync('bash', ['-c', `. "${AMBIENTE}"; printf '%s|%s|%s' "$HF_HOME" "$UV_CACHE_DIR" "\${npm_config_cache:-}"`], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.split('|');
  };
  assert.deepEqual(ler({}), ['/est/.ferramentas/cache/hf', '/est/.ferramentas/cache/uv', '/est/.ferramentas/cache/npm']);
  assert.deepEqual(ler({ HF_HOME: '/global' }).slice(0, 1), ['/est/.ferramentas/cache/hf']);
  assert.deepEqual(ler({ ESTUDIO_CACHE_COMUM: '1' }), ['/casa/.cache/huggingface', '/casa/.cache/uv', '']);
  assert.deepEqual(ler({ ESTUDIO_CACHE_COMUM: '1', HF_HOME: '/meu-hf' }).slice(0, 1), ['/meu-hf']);
});

test('caixa: monta sem copiar as ferramentas, com o código de agora da worktree', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    const r = s.caixa('montar', 'rev62', '--de', s.wt, '--com', 'projetos/teste62');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const saida = ultimaLinha(r);
    assert.equal(saida.codigo, 'CAIXA_MONTADA');
    const cx = path.join(s.caixas, 'rev62');
    // código: o que não foi commitado entra; o apagado não; o ignorado só com --com
    assert.equal(fs.readFileSync(path.join(cx, 'estudio', 'kit', 'commitado.txt'), 'utf8'), 'v2 ainda não commitado');
    assert.ok(fs.existsSync(path.join(cx, 'estudio', 'kit', 'novo.txt')));
    assert.ok(!fs.existsSync(path.join(cx, 'estudio', 'kit', 'apagado.txt')));
    assert.equal(fs.readFileSync(path.join(cx, 'estudio', 'projetos', 'teste62', 'take.txt'), 'utf8'), 'take');
    // programas por link, venv por cópia, nada de cache, chave ou versão anterior
    for (const d of ['bin', 'node', 'python', 'uv-tools']) {
      assert.ok(fs.lstatSync(path.join(cx, 'ferramentas', d)).isSymbolicLink(), `${d} devia ser link`);
    }
    assert.ok(!fs.lstatSync(path.join(cx, 'ferramentas', 'venv')).isSymbolicLink());
    assert.ok(fs.existsSync(path.join(cx, 'ferramentas', 'venv', 'bin', 'python3')));
    assert.deepEqual(fs.readdirSync(path.join(cx, 'ferramentas', 'cache')), []);
    assert.ok(!fs.existsSync(path.join(cx, 'ferramentas', 'ia-paga')));
    assert.ok(!fs.existsSync(path.join(cx, 'ferramentas', 'versao-anterior-20261205')));
    assert.ok(fs.existsSync(path.join(cx, 'ferramentas', 'instalacao.json')), 'sem o marcador o estúdio diria que não está instalado');
    // node_modules: a worktree não tem, então o do estúdio instalado, por link
    assert.equal(fs.readlinkSync(path.join(cx, 'estudio', 'node_modules')), path.join(s.instalado, 'node_modules'));
    // a mesma caixa não se monta duas vezes
    const de = s.caixa('montar', 'rev62', '--de', s.wt);
    assert.equal(de.status, 1);
    assert.equal(ultimaLinha(de).codigo, 'CAIXA_JA_EXISTE');
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: avisa, com o comando, quando o modelo de fala não está no cache comum', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    const casa = path.join(s.base, 'casa');
    fs.mkdirSync(casa);
    fs.writeFileSync(path.join(s.ferr, 'kit-fala.json'), JSON.stringify({ modelo: 'small', pronto: true }));
    const env = { ...s.env, HOME: casa };
    delete env.HF_HOME;
    const montar = (nome) => spawnSync('bash', [SCRIPT, 'montar', nome, '--de', s.wt], { env, encoding: 'utf8' });
    const sem = montar('a1');
    assert.equal(sem.status, 0, sem.stderr);
    const aviso = ultimaLinha(sem).avisos.find((a) => a.includes('preparar-fala'));
    assert.ok(aviso && aviso.includes('preparar-fala --modelo small'), String(aviso));
    fs.mkdirSync(path.join(casa, '.cache', 'huggingface', 'hub', 'models--Systran--faster-whisper-small'), { recursive: true });
    assert.deepEqual(ultimaLinha(montar('a2')).avisos, []);
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: variável de cache herdada do estúdio instalado não vale dentro da caixa', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    const casa = path.join(s.base, 'casa');
    fs.mkdirSync(casa);
    const herdado = path.join(s.ferr, 'cache', 'hf');
    const env = { ...s.env, HOME: casa, HF_HOME: herdado, UV_CACHE_DIR: path.join(s.ferr, 'cache', 'uv'), EARSHOT_HOME: '/meu/earshot' };
    const r = spawnSync('bash', [SCRIPT, 'executar', 'h1', '--de', s.wt, '--', 'bash', '-c', 'printf "%s|%s|%s\\n" "${HF_HOME:-}" "${UV_CACHE_DIR:-}" "${EARSHOT_HOME:-}"'], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const linha = r.stdout.split('\n').find((l) => l.includes('|'));
    // o que apontava para o instalado sai; o de quem desenvolve fica
    assert.equal(linha, '||/meu/earshot');
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: executar não apaga uma caixa que já existia', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    assert.equal(s.caixa('montar', 'x1', '--de', s.wt).status, 0);
    const r = s.caixa('executar', 'x1', '--de', s.wt, '--', 'true');
    assert.equal(r.status, 1);
    assert.equal(ultimaLinha(r).codigo, 'CAIXA_JA_EXISTE');
    assert.ok(fs.existsSync(path.join(s.caixas, 'x1', '.caixa-de-teste')), 'a caixa da outra rodada sumiu');
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: avisa quando usa o node_modules do instalado com outro package-lock', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    fs.writeFileSync(path.join(s.instalado, 'package-lock.json'), '{"v":1}');
    fs.writeFileSync(path.join(s.wt, 'package-lock.json'), '{"v":2}');
    const avisos = (nome) => ultimaLinha(s.caixa('montar', nome, '--de', s.wt)).avisos;
    assert.ok(avisos('n1').some((a) => a.includes('npm ci')));
    fs.writeFileSync(path.join(s.wt, 'package-lock.json'), '{"v":1}');
    assert.ok(!avisos('n2').some((a) => a.includes('npm ci')));
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: apagar tira a caixa e não toca no estúdio instalado', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    assert.equal(s.caixa('montar', 'r1', '--de', s.wt).status, 0);
    const r = s.caixa('apagar', 'r1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(ultimaLinha(r).codigo, 'CAIXA_APAGADA');
    assert.ok(!fs.existsSync(path.join(s.caixas, 'r1')));
    // o rm não seguiu os links
    assert.equal(fs.readFileSync(path.join(s.ferr, 'bin', 'ffmpeg'), 'utf8'), 'programa');
    assert.ok(fs.existsSync(path.join(s.ferr, 'cache', 'hf', 'modelo.bin')));
    assert.ok(fs.existsSync(path.join(s.instalado, 'node_modules')));
    // apagar de novo não é erro
    assert.equal(ultimaLinha(s.caixa('apagar', 'r1')).codigo, 'CAIXA_NAO_EXISTE');
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: só apaga o que ela mesma montou', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    fs.mkdirSync(path.join(s.caixas, 'alheia'), { recursive: true });
    fs.writeFileSync(path.join(s.caixas, 'alheia', 'trabalho.txt'), 'de outra pessoa');
    const r = s.caixa('apagar', 'alheia');
    assert.equal(r.status, 1);
    assert.equal(ultimaLinha(r).codigo, 'CAIXA_RECUSADA');
    assert.ok(fs.existsSync(path.join(s.caixas, 'alheia', 'trabalho.txt')));
    for (const nome of ['..', '../x', 'a/b', '.escondida', '']) {
      const n = s.caixa('apagar', nome);
      assert.equal(n.status, 1, `"${nome}" devia ser recusado`);
      assert.equal(ultimaLinha(n).codigo, 'CAIXA_NOME_INVALIDO');
    }
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: executar apaga a caixa com sucesso e com falha, e devolve o código do comando', { skip: semCaixa }, () => {
  const s = cenario();
  try {
    const ok = s.caixa('executar', 'e1', '--de', s.wt, '--', 'bash', '-c', 'test -f kit/novo.txt && test "$ESTUDIO_CACHE_COMUM" = 1 && test "$ESTUDIO_FERRAMENTAS" = "$(cd .. && pwd)/ferramentas"');
    assert.equal(ok.status, 0, ok.stderr + ok.stdout);
    assert.equal(ultimaLinha(ok).caixa_apagada, true);
    assert.ok(!fs.existsSync(path.join(s.caixas, 'e1')));

    const falha = s.caixa('executar', 'e2', '--de', s.wt, '--', 'bash', '-c', 'echo quebrou >&2; exit 7');
    assert.equal(falha.status, 7);
    assert.equal(ultimaLinha(falha).saida, 7);
    assert.ok(!fs.existsSync(path.join(s.caixas, 'e2')), 'a caixa sai mesmo quando o comando falha');
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

// O comando abre um filho (como o ritmo.py abria o ffmpeg) e grava o pid dele.
function rodarComFilho(s, nome, acao) {
  const pidFilho = path.join(s.base, `${nome}.pid`);
  const p = spawn('bash', [SCRIPT, acao, nome, ...(acao === 'executar' ? ['--de', s.wt] : []), '--', 'bash', '-c', `sleep 300 & echo $! > "${pidFilho}"; wait`], { env: s.env, stdio: ['ignore', 'pipe', 'ignore'] });
  let saida = '';
  p.stdout.on('data', (d) => { saida += d; });
  return { p, pidFilho, saida: () => saida };
}

test('caixa: interromper o comando encerra os filhos e apaga a caixa', { skip: semCaixa }, async () => {
  const s = cenario();
  try {
    const { p, pidFilho, saida } = rodarComFilho(s, 'i1', 'executar');
    assert.ok(await esperarAte(() => fs.existsSync(pidFilho) && fs.readFileSync(pidFilho, 'utf8').trim()), 'o filho não começou');
    const filho = Number(fs.readFileSync(pidFilho, 'utf8'));
    assert.ok(vivo(filho));
    p.kill('SIGTERM');
    assert.ok(await esperarAte(() => !vivo(filho)), 'o filho ficou órfão depois do TERM');
    assert.ok(await esperarAte(() => !fs.existsSync(path.join(s.caixas, 'i1'))), 'a caixa ficou depois do TERM');
    assert.ok(await esperarAte(() => p.exitCode !== null), 'o script não saiu depois do TERM');
    // a última linha continua sendo o JSON, agora dizendo que foi interrompido
    const fim = JSON.parse(saida().trim().split('\n').at(-1));
    assert.deepEqual([fim.codigo, fim.saida, fim.caixa_apagada], ['COMANDO_INTERROMPIDO', 143, true]);
    assert.ok(await esperarAte(() => !sobrou(pidFilho)), `sobrou processo da rodada: ${sobrou(pidFilho)}`);
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: mesmo com o script morto à força (kill -9), o vigia encerra os filhos e apaga a caixa', { skip: semCaixa }, async () => {
  const s = cenario();
  try {
    const { p, pidFilho } = rodarComFilho(s, 'k1', 'executar');
    assert.ok(await esperarAte(() => fs.existsSync(pidFilho) && fs.readFileSync(pidFilho, 'utf8').trim()), 'o filho não começou');
    const filho = Number(fs.readFileSync(pidFilho, 'utf8'));
    p.kill('SIGKILL');
    assert.ok(await esperarAte(() => !vivo(filho), 10000), 'o filho ficou órfão depois do kill -9');
    assert.ok(await esperarAte(() => !fs.existsSync(path.join(s.caixas, 'k1')), 10000), 'a caixa ficou depois do kill -9');
    assert.ok(await esperarAte(() => !sobrou(pidFilho)), `sobrou processo da rodada: ${sobrou(pidFilho)}`);
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

test('caixa: rodar numa caixa montada encerra os filhos ao terminar, mas guarda a caixa', { skip: semCaixa }, async () => {
  const s = cenario();
  try {
    assert.equal(s.caixa('montar', 'm1', '--de', s.wt).status, 0);
    const { p, pidFilho } = rodarComFilho(s, 'm1', 'rodar');
    assert.ok(await esperarAte(() => fs.existsSync(pidFilho) && fs.readFileSync(pidFilho, 'utf8').trim()), 'o filho não começou');
    const filho = Number(fs.readFileSync(pidFilho, 'utf8'));
    p.kill('SIGINT');
    assert.ok(await esperarAte(() => !vivo(filho)), 'o filho ficou órfão depois do INT');
    assert.ok(await esperarAte(() => p.exitCode !== null), 'o script não saiu depois do INT');
    assert.ok(await esperarAte(() => !sobrou(pidFilho)), `sobrou processo da rodada: ${sobrou(pidFilho)}`);
    assert.ok(fs.existsSync(path.join(s.caixas, 'm1')), 'rodar não apaga: quem montou apaga');
    const lista = ultimaLinha(s.caixa('listar'));
    assert.deepEqual(lista.caixas, ['m1']);
  } finally {
    fs.rmSync(s.base, { recursive: true, force: true });
  }
});

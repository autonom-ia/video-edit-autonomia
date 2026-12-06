// Monta o ambiente dos processos filhos. Completa o que o wrapper não exportou (spec D.1).
import os from 'node:os';
import path from 'node:path';
import { FERR, RAIZ, EH_WINDOWS, existe } from './caminhos.mjs';

// Onde ficam os caches de modelos e downloads. Para o aluno, sempre dentro de .ferramentas.
// ESTUDIO_CACHE_COMUM=1 é só para quem desenvolve o estúdio (issue #62): os caches comuns do
// computador (~/.cache), divididos com as outras ferramentas e entre as caixas de teste.
// Quem chama decide se um valor que já existe vale (ambienteFilhos: vale).
export function pastasDeCache(env = process.env, ferr = FERR, casa = os.homedir()) {
  if (env.ESTUDIO_CACHE_COMUM === '1') {
    const comum = path.join(casa, '.cache');
    return {
      UV_CACHE_DIR: path.join(comum, 'uv'),
      HF_HOME: path.join(comum, 'huggingface'),
      EARSHOT_HOME: path.join(comum, 'earshot'),
      HYPERFRAMES_CACHE_DIR: path.join(comum, 'hyperframes'),
    };
  }
  const proprio = path.join(ferr, 'cache');
  return {
    UV_CACHE_DIR: path.join(proprio, 'uv'),
    HF_HOME: path.join(proprio, 'hf'),
    EARSHOT_HOME: path.join(proprio, 'earshot'),
    HYPERFRAMES_CACHE_DIR: path.join(proprio, 'hyperframes'),
  };
}

export function ambienteFilhos(extra = {}) {
  const env = { ...process.env };
  const def = (nome, valor) => {
    if (!env[nome]) env[nome] = valor;
  };
  const sep = EH_WINDOWS ? ';' : ':';
  const binFerr = path.join(FERR, 'bin');
  const binNode = EH_WINDOWS ? path.join(FERR, 'node') : path.join(FERR, 'node', 'bin');
  const chavePath = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const atual = env[chavePath] || '';
  const partes = atual.split(sep);
  const novo = [];
  if (!partes.includes(binFerr)) novo.push(binFerr);
  if (!partes.includes(binNode)) novo.push(binNode);
  env[chavePath] = [...novo, atual].filter(Boolean).join(sep);

  def('ESTUDIO_FERRAMENTAS', FERR);
  def('ESTUDIO_REPO', RAIZ);
  def('UV_PYTHON_INSTALL_DIR', path.join(FERR, 'python'));
  def('UV_TOOL_DIR', path.join(FERR, 'uv-tools'));
  def('UV_TOOL_BIN_DIR', binFerr);
  const caches = pastasDeCache(env);
  def('UV_CACHE_DIR', caches.UV_CACHE_DIR);
  def('UV_PROJECT_ENVIRONMENT', path.join(FERR, 'venv'));
  def('UV_NO_MODIFY_PATH', '1');
  def('HF_HOME', caches.HF_HOME);
  def('EARSHOT_HOME', caches.EARSHOT_HOME);
  def('EARSHOT_THREADS', '3');
  def('HYPERFRAMES_CACHE_DIR', caches.HYPERFRAMES_CACHE_DIR);
  def('HYPERFRAMES_NO_TELEMETRY', '1');
  env.HYPERFRAMES_NO_UPDATE_CHECK = '1';
  const ffmpeg = path.join(binFerr, EH_WINDOWS ? 'ffmpeg.exe' : 'ffmpeg');
  const ffprobe = path.join(binFerr, EH_WINDOWS ? 'ffprobe.exe' : 'ffprobe');
  if (existe(ffmpeg)) def('HYPERFRAMES_FFMPEG_PATH', ffmpeg);
  if (existe(ffprobe)) def('HYPERFRAMES_FFPROBE_PATH', ffprobe);
  env.HF_HUB_DISABLE_TELEMETRY = '1';
  env.PYTHONIOENCODING = 'utf-8';
  env.PYTHONUTF8 = '1';
  return { ...env, ...extra };
}

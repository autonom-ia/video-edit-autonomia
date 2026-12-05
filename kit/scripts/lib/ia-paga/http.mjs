// IA paga (Issue #52): a conversa com a plataforma. Só aqui o estúdio fala com a internet em nome
// do aluno, e só depois do OK dele (quem chama confere isso antes).
//
// Regras de segurança:
// - a chave só vai para os endereços oficiais da plataforma (hostsDaChave), sempre em https;
// - o arquivo pronto é baixado sem a chave;
// - nada que volta da plataforma vai para a tela sem passar por esconder().
import { falha, KitErro } from '../saida.mjs';
import { esconder } from './chave.mjs';

export const TEMPO_LIMITE_MS = Object.freeze({ pedido: 60_000, download: 5 * 60_000 });
export const LIMITE_DO_ARQUIVO = Object.freeze({ imagem: 50 * 1024 * 1024, video: 400 * 1024 * 1024 });

export function enderecoSeguro(url, hosts) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' && (!hosts || hosts.includes(u.hostname));
  } catch {
    return false;
  }
}

function comTempoLimite(ms) {
  return typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined;
}

// Erros de rede de antes de a conexão abrir: o endereço não existe (sem internet), ninguém atende,
// ou a rede não chega lá. Com eles, nada do pedido saiu do computador.
export const ANTES_DA_CONEXAO = Object.freeze(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH']);

// O código do erro de rede que o fetch do Node guarda em erro.cause (às vezes dentro de uma lista,
// quando ele tenta mais de um endereço).
export function codigoDeRede(erro) {
  const causa = erro && erro.cause;
  if (!causa) return '';
  if (typeof causa.code === 'string') return causa.code;
  const primeira = Array.isArray(causa.errors) ? causa.errors[0] : null;
  return primeira && typeof primeira.code === 'string' ? primeira.code : '';
}

// Pede e lê a resposta como JSON. Erro de rede vira IA_PAGA_SEM_INTERNET (com dados.antes_da_conexao
// true quando a conexão nem abriu); resposta de erro da plataforma vira o código certo
// (erroDaPlataforma).
export async function pedirJson(fetchar, url, { metodo = 'GET', cabecalhos = {}, corpo, chave, hosts, timeoutMs = TEMPO_LIMITE_MS.pedido } = {}) {
  if (!enderecoSeguro(url, hosts)) falha('IA_PAGA_ENDERECO_ESTRANHO', { endereco: esconder(url, chave) });
  let resposta;
  let texto;
  // A leitura do corpo também pode cair (tempo limite, conexão que fecha no meio).
  try {
    resposta = await fetchar(url, {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      redirect: 'error',
      signal: comTempoLimite(timeoutMs),
    });
    texto = await resposta.text();
  } catch (erro) {
    // Só conta como "antes da conexão" a falha do próprio fetch, não a da leitura do corpo.
    const rede = resposta === undefined ? codigoDeRede(erro) : '';
    falha('IA_PAGA_SEM_INTERNET', { detalhe: esconder(erro && erro.message, chave), rede, antes_da_conexao: ANTES_DA_CONEXAO.includes(rede) });
  }
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = null;
  }
  if (!resposta.ok) erroDaPlataforma(resposta.status, json, texto, chave);
  return json;
}

// Texto curto do erro que a plataforma mandou, sem a chave.
export function detalheDoErro(json, texto, chave) {
  if (json && typeof json === 'object') {
    const d = json.detail !== undefined ? json.detail : json.error !== undefined ? json.error : json.message;
    if (d !== undefined) return esconder(typeof d === 'string' ? d : JSON.stringify(d), chave);
  }
  return esconder(texto, chave);
}

// dados.veio_json: a resposta de erro veio em JSON (é a plataforma falando, e não uma página de
// quem fica no meio do caminho).
export function erroDaPlataforma(status, json, texto, chave) {
  const dados = { status, detalhe: detalheDoErro(json, texto, chave), veio_json: Boolean(json && typeof json === 'object') };
  if (status === 401) falha('IA_PAGA_CHAVE_RECUSADA', dados);
  if (status === 402) falha('IA_PAGA_SEM_CREDITO', dados);
  if (status === 403) falha('IA_PAGA_RECUSADA', dados);
  if (status === 429) falha('IA_PAGA_OCUPADA', dados);
  if (status >= 500) falha('IA_PAGA_FORA_DO_AR', dados);
  falha('IA_PAGA_PEDIDO_RECUSADO', dados);
}

// Lê o corpo aos pedaços e para quando passa do limite, mesmo sem o tamanho no cabeçalho.
async function lerComLimite(resposta, limite) {
  const grande = () => falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: `o arquivo pronto passou de ${Math.round(limite / 1048576)} MB` });
  if (!resposta.body || typeof resposta.body.getReader !== 'function') {
    const tudo = Buffer.from(await resposta.arrayBuffer());
    if (tudo.length > limite) grande();
    return tudo;
  }
  const leitor = resposta.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      await leitor.cancel();
      grande();
    }
    partes.push(Buffer.from(value));
  }
  return Buffer.concat(partes);
}

// Tipos que não dizem nada: aí vale o tipo que a plataforma declarou na resposta dela.
const TIPOS_GENERICOS = Object.freeze(['', 'application/octet-stream', 'binary/octet-stream']);
const soOTipo = (t) => String(t || '').split(';')[0].trim().toLowerCase();

// Baixa o arquivo pronto (sem a chave). tipoDeclarado: o tipo que a plataforma disse na resposta
// (content_mime_type, content_type), usado quando o cabeçalho do download é genérico.
// Devolve { bytes, tipoConteudo }.
export async function baixarArquivo(fetchar, url, tipo, tipoDeclarado = '') {
  if (!enderecoSeguro(url)) falha('IA_PAGA_ENDERECO_ESTRANHO', { endereco: esconder(url) });
  let resposta;
  try {
    resposta = await fetchar(url, { method: 'GET', redirect: 'follow', signal: comTempoLimite(TEMPO_LIMITE_MS.download) });
  } catch (erro) {
    falha('IA_PAGA_SEM_INTERNET', { detalhe: esconder(erro && erro.message) });
  }
  if (!resposta.ok) falha('IA_PAGA_RESULTADO_ESTRANHO', { status: resposta.status, detalhe: 'o arquivo pronto não baixou' });
  const esperado = tipo === 'video' ? 'video/' : 'image/';
  let tipoConteudo = soOTipo(resposta.headers.get('content-type'));
  if (TIPOS_GENERICOS.includes(tipoConteudo) && soOTipo(tipoDeclarado).startsWith(esperado)) tipoConteudo = soOTipo(tipoDeclarado);
  const tamanho = Number(resposta.headers.get('content-length'));
  if (Number.isFinite(tamanho) && tamanho > LIMITE_DO_ARQUIVO[tipo]) falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: `o arquivo pronto passou de ${Math.round(LIMITE_DO_ARQUIVO[tipo] / 1048576)} MB` });
  if (!tipoConteudo.startsWith(esperado)) falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: `veio ${tipoConteudo || 'um arquivo sem tipo'}, esperava ${esperado}` });
  // A conexão pode cair ou passar do tempo limite no meio do download: o pedido continua o mesmo,
  // e rodar o gerar de novo só baixa outra vez.
  let bytes;
  try {
    bytes = await lerComLimite(resposta, LIMITE_DO_ARQUIVO[tipo]);
  } catch (erro) {
    if (erro instanceof KitErro) throw erro;
    falha('IA_PAGA_SEM_INTERNET', { detalhe: esconder(erro && erro.message) });
  }
  if (!bytes.length) falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: 'o arquivo pronto veio vazio' });
  return { bytes, tipoConteudo };
}

// IA paga (Issue #52): adaptador da fal (https://fal.ai), pela fila HTTP, sem biblioteca.
//
// Documentação oficial usada:
// - fila (enviar, situação, resultado): https://fal.ai/docs/model-apis/model-endpoints/queue
//   POST https://queue.fal.run/<modelo>  ->  { request_id, status_url, response_url, ... }
//   GET status_url  ->  { status: IN_QUEUE | IN_PROGRESS | COMPLETED, error?, error_type? }
//   GET response_url  ->  a saída do modelo
// - modelo com mais de dois pedaços no nome: https://fal.ai/docs/api-reference/inference-api/queue/submit-path
// - chave: cabeçalho "Authorization: Key <chave>" (mesma página da fila)
// - preço da conta (de graça, só lê): https://fal.ai/docs/platform-apis/v1/models/pricing
//   GET https://api.fal.ai/v1/models/pricing?endpoint_id=<id>[,<id>]
// - FLUX.1 [dev]: https://fal.ai/models/fal-ai/flux/dev/api (image_size { width, height }; saída images[].url)
// - Kling 2.5 Turbo Pro: https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/pro/text-to-video/api
//   (duration "5" | "10", aspect_ratio "9:16", negative_prompt; saída video.url)
import { falha } from '../saida.mjs';
import { pedirJson, enderecoSeguro } from './http.mjs';
import { esconder } from './chave.mjs';
import { QUADRO, SEM_PESSOAS } from './catalogo.mjs';

export const FILA = 'https://queue.fal.run';
export const API = 'https://api.fal.ai/v1';
export const HOSTS_DA_CHAVE = Object.freeze(['queue.fal.run', 'api.fal.ai']);

const cabecalhos = (chave) => ({ Authorization: `Key ${chave}`, 'Content-Type': 'application/json', Accept: 'application/json' });

export function corpoDoPedido(modelo, tipo, { prompt, duracao }) {
  if (tipo === 'imagem') {
    return { prompt, image_size: { width: QUADRO.largura, height: QUADRO.altura }, num_images: 1, output_format: 'jpeg', enable_safety_checker: true };
  }
  return { prompt, duration: String(duracao), aspect_ratio: '9:16', negative_prompt: SEM_PESSOAS };
}

export async function enviar({ fetchar, chave, modelo, corpo }) {
  const json = await pedirJson(fetchar, `${FILA}/${modelo.id}`, { metodo: 'POST', cabecalhos: cabecalhos(chave), corpo, chave, hosts: HOSTS_DA_CHAVE });
  const ok = json && typeof json.request_id === 'string' && enderecoSeguro(json.status_url, HOSTS_DA_CHAVE) && enderecoSeguro(json.response_url, HOSTS_DA_CHAVE);
  if (!ok) falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: 'a fal não devolveu o número do pedido' });
  return { id: json.request_id, status_url: json.status_url, response_url: json.response_url };
}

function midiaDaSaida(saida, tipo) {
  if (tipo === 'imagem') {
    const img = saida && Array.isArray(saida.images) ? saida.images[0] : null;
    return img && typeof img.url === 'string' ? { url: img.url } : null;
  }
  const v = saida && saida.video;
  return v && typeof v.url === 'string' ? { url: v.url } : null;
}

// Um passo de acompanhamento: { estado: 'esperando' | 'pronto' | 'falhou', midia?, detalhe? }.
export async function acompanhar({ fetchar, chave, envio, tipo }) {
  const s = await pedirJson(fetchar, envio.status_url, { cabecalhos: cabecalhos(chave), chave, hosts: HOSTS_DA_CHAVE });
  const status = s && s.status;
  if (status === 'IN_QUEUE' || status === 'IN_PROGRESS') return { estado: 'esperando', fila: s.queue_position };
  if (status !== 'COMPLETED') return { estado: 'falhou', detalhe: esconder(`situação desconhecida: ${status}`, chave) };
  if (s.error) return { estado: 'falhou', motivo: s.error_type || '', detalhe: esconder(typeof s.error === 'string' ? s.error : JSON.stringify(s.error), chave) };
  const saida = await pedirJson(fetchar, envio.response_url, { cabecalhos: cabecalhos(chave), chave, hosts: HOSTS_DA_CHAVE });
  const midia = midiaDaSaida(saida, tipo);
  if (!midia) return { estado: 'falhou', detalhe: 'a fal terminou sem devolver o arquivo' };
  return { estado: 'pronto', midia };
}

// Confere a chave sem gastar nada: lê o preço dos modelos do catálogo na conta do aluno.
export async function conferir({ fetchar, chave, ids }) {
  const url = `${API}/models/pricing?endpoint_id=${encodeURIComponent(ids.join(','))}`;
  const json = await pedirJson(fetchar, url, { cabecalhos: cabecalhos(chave), chave, hosts: HOSTS_DA_CHAVE });
  const precos = json && Array.isArray(json.prices) ? json.prices : [];
  return {
    precos: precos.map((p) => ({ modelo: String(p.endpoint_id), preco: Number(p.unit_price), unidade: String(p.unit), moeda: String(p.currency) })),
  };
}

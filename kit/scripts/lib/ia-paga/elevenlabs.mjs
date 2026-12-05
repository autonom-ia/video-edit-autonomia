// IA paga (Issue #52): adaptador da ElevenLabs (https://elevenlabs.io), pela API de imagem e vídeo
// ("Flows"), sem biblioteca.
//
// Documentação oficial usada:
// - chave: cabeçalho "xi-api-key" (https://elevenlabs.io/docs/api-reference/authentication)
// - imagem: POST https://api.elevenlabs.io/v1/flows/image  ->  { id, status: "pending" }
//   https://elevenlabs.io/docs/api-reference/flows/image/create (gemini-3-pro-image: aspect_ratio "9:16", resolution "2K")
//   GET https://api.elevenlabs.io/v1/flows/image/{generation_id}
//   https://elevenlabs.io/docs/api-reference/flows/image/get
//   status pending | generating | completed (content_url, content_mime_type) | failed (failure_reason, error_message)
//   content_url é "A signed URL to download the generated media from" e vence em cerca de 1 hora:
//   baixa sem a chave; se vencer, o gerar de novo só consulta a mesma geração (sem pedido novo) e recebe outro endereço.
// - vídeo: POST https://api.elevenlabs.io/v1/flows/video e GET .../v1/flows/video/{generation_id}
//   https://elevenlabs.io/docs/api-reference/flows/video/create (veo-3.1-fast-generate-001: aspect_ratio "9:16",
//   duration_secs 4 | 6 | 8, resolution "1080p", generate_audio, negative_prompt)
//   https://elevenlabs.io/docs/api-reference/flows/video/get
// - plano: a API de imagem e vídeo pede o Pro ou maior; abaixo disso volta 402 paid_plan_required
//   (https://elevenlabs.io/docs/eleven-api/guides/cookbooks/image-and-video)
// - conferir a chave sem gastar: GET https://api.elevenlabs.io/v1/user/subscription
//   (https://elevenlabs.io/docs/api-reference/user/subscription/get)
import { falha } from '../saida.mjs';
import { pedirJson } from './http.mjs';
import { esconder } from './chave.mjs';
import { SEM_PESSOAS } from './catalogo.mjs';

export const API = 'https://api.elevenlabs.io';
export const HOSTS_DA_CHAVE = Object.freeze(['api.elevenlabs.io']);

const cabecalhos = (chave) => ({ 'xi-api-key': chave, 'Content-Type': 'application/json', Accept: 'application/json' });
const caminho = (tipo) => (tipo === 'video' ? 'video' : 'image');

export function corpoDoPedido(modelo, tipo, { prompt, duracao }) {
  if (tipo === 'imagem') return { model_id: modelo.id, prompt, aspect_ratio: '9:16', resolution: '2K' };
  return { model_id: modelo.id, prompt, aspect_ratio: '9:16', duration_secs: Number(duracao), resolution: '1080p', generate_audio: false, negative_prompt: SEM_PESSOAS };
}

export async function enviar({ fetchar, chave, corpo, tipo }) {
  const json = await pedirJson(fetchar, `${API}/v1/flows/${caminho(tipo)}`, { metodo: 'POST', cabecalhos: cabecalhos(chave), corpo, chave, hosts: HOSTS_DA_CHAVE });
  if (!json || typeof json.id !== 'string' || !json.id) falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: 'a ElevenLabs não devolveu o número do pedido' });
  return { id: json.id };
}

// Só "failed" é falha. Resposta vazia, situação que não conheço ou "completed" sem endereço param
// com IA_PAGA_RESULTADO_ESTRANHO e o pedido continua "enviado" (o próximo gerar só acompanha).
export async function acompanhar({ fetchar, chave, envio, tipo }) {
  const g = await pedirJson(fetchar, `${API}/v1/flows/${caminho(tipo)}/${encodeURIComponent(envio.id)}`, { cabecalhos: cabecalhos(chave), chave, hosts: HOSTS_DA_CHAVE });
  const status = g && g.status;
  if (status === 'pending' || status === 'generating') return { estado: 'esperando' };
  if (status === 'failed') return { estado: 'falhou', motivo: String(g.failure_reason || ''), detalhe: esconder(g.error_message, chave) };
  if (status !== 'completed') {
    const situacao = typeof status === 'string' ? status : JSON.stringify(status === undefined ? null : status);
    falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: esconder(`a ElevenLabs respondeu uma situação que não conheço: ${situacao}`, chave) });
  }
  if (typeof g.content_url !== 'string' || !g.content_url) falha('IA_PAGA_RESULTADO_ESTRANHO', { detalhe: 'a ElevenLabs terminou, mas a resposta veio sem o endereço do arquivo' });
  return { estado: 'pronto', midia: { url: g.content_url, tipo_conteudo: typeof g.content_mime_type === 'string' ? g.content_mime_type : '' } };
}

export async function conferir({ fetchar, chave }) {
  const s = await pedirJson(fetchar, `${API}/v1/user/subscription`, { cabecalhos: cabecalhos(chave), chave, hosts: HOSTS_DA_CHAVE });
  const limite = Number(s && s.character_limit);
  const usado = Number(s && s.character_count);
  return {
    plano: s && typeof s.tier === 'string' ? s.tier : '',
    creditos_restantes: Number.isFinite(limite) && Number.isFinite(usado) ? Math.max(0, limite - usado) : null,
  };
}

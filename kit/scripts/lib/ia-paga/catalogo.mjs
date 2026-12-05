// IA paga (Issue #52): as plataformas e os modelos que o estúdio sabe chamar, com o preço tirado
// da documentação oficial. Vem desligado. Só funciona com a conta do próprio aluno, depois de ele
// ligar, pôr a chave dele no computador e confirmar o custo de cada pedido.
//
// O uso é um só: gerar o cenário de um lugar (imagem ou vídeo curto, vertical, sem pessoa) para a
// tela livre com "camada": "atras" (#37). Voz sintética e rosto simulado continuam fora, pagos ou não.
//
// Preços conferidos na documentação em 05/12/2026. Quando a plataforma muda o preço, este arquivo
// muda junto (o campo "fonte" de cada modelo diz onde olhar).

export const PRECOS_CONFERIDOS_EM = '2026-12-05';

// Texto fixo que vai junto da descrição do lugar. Em inglês porque os modelos seguem melhor.
// Não interpreta nada do que o aluno escreveu: só soma ao pedido.
export const PEDIDO_DE_CENARIO = 'Vertical 9:16 background plate of an empty place, nobody in frame: no people, no faces, no hands, no text, no logos, no watermarks. Photorealistic, natural light, eye-level camera, open space in the middle where a person could stand in front.';
export const PEDIDO_DE_MOVIMENTO = 'Static scene with a slow, subtle camera drift. Nothing moves fast.';
export const SEM_PESSOAS = 'people, person, human, face, hands, crowd, text, letters, logo, watermark, blur, distortion, low quality';

export const DESCRICAO = Object.freeze({ min: 10, max: 600 });

// Quadro de um cenário: o quadro inteiro do Reel.
export const QUADRO = Object.freeze({ largura: 1080, altura: 1920 });

export const PLATAFORMAS = Object.freeze({
  fal: {
    id: 'fal',
    nome: 'fal',
    site: 'https://fal.ai',
    // https://fal.ai/docs/documentation/quickstart ("Get a key from the fal dashboard")
    onde_pegar_a_chave: 'https://fal.ai/dashboard/keys',
    cobranca: 'em dólar, no saldo da sua conta da fal',
    modelos: {
      imagem: [
        {
          id: 'fal-ai/flux/dev',
          titulo: 'FLUX.1 [dev]',
          fonte: 'https://fal.ai/models/fal-ai/flux/dev/api',
          // "$0.025 per megapixels". O estúdio conta o megapixel inteiro para cima (conta de teto).
          preco: { tipo: 'megapixel', usd_por_megapixel: 0.025 },
        },
      ],
      video: [
        {
          id: 'fal-ai/kling-video/v2.5-turbo/pro/text-to-video',
          titulo: 'Kling 2.5 Turbo Pro',
          fonte: 'https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/pro/text-to-video/api',
          // "For 5s video your request will cost $0.35. For every additional second you will be charged $0.07."
          preco: { tipo: 'segundos', usd_base: 0.35, segundos_base: 5, usd_por_segundo_extra: 0.07 },
          duracoes: [5, 10],
          duracao_padrao: 5,
        },
      ],
    },
  },
  elevenlabs: {
    id: 'elevenlabs',
    nome: 'ElevenLabs',
    site: 'https://elevenlabs.io',
    // https://elevenlabs.io/docs/eleven-api/guides/cookbooks/image-and-video ("Create an API key in the dashboard here")
    onde_pegar_a_chave: 'https://elevenlabs.io/app/api/api-keys',
    cobranca: 'em créditos do seu plano da ElevenLabs (a API de imagem e vídeo pede o plano Pro ou maior)',
    modelos: {
      imagem: [
        {
          id: 'gemini-3-pro-image',
          titulo: 'Gemini 3 Pro Image',
          fonte: 'https://elevenlabs.io/docs/api-reference/flows/image/create',
          // A ElevenLabs não publica o custo por geração da API ("Cost: Varies based on selected settings"
          // em https://elevenlabs.io/docs/overview/capabilities/image-video). Sem número inventado.
          preco: { tipo: 'nao_publicado' },
        },
      ],
      video: [
        {
          id: 'veo-3.1-fast-generate-001',
          titulo: 'Veo 3.1 Fast',
          fonte: 'https://elevenlabs.io/docs/api-reference/flows/video/create',
          preco: { tipo: 'nao_publicado' },
          duracoes: [4, 6, 8],
          duracao_padrao: 8,
        },
      ],
    },
  },
});

export const TIPOS = Object.freeze(['imagem', 'video']);

export function plataforma(id) {
  return Object.prototype.hasOwnProperty.call(PLATAFORMAS, id) ? PLATAFORMAS[id] : null;
}

export function idsDasPlataformas() {
  return Object.keys(PLATAFORMAS);
}

// Modelo do catálogo para a plataforma e o tipo. Sem "id", o primeiro (o padrão).
export function modeloDo(idPlataforma, tipo, id) {
  const p = plataforma(idPlataforma);
  if (!p || !TIPOS.includes(tipo)) return null;
  const lista = p.modelos[tipo] || [];
  if (id === undefined || id === null || id === '') return lista[0] || null;
  return lista.find((m) => m.id === id) || null;
}

export function modelosDa(idPlataforma) {
  const p = plataforma(idPlataforma);
  if (!p) return [];
  return TIPOS.flatMap((tipo) => (p.modelos[tipo] || []).map((m) => ({ tipo, id: m.id, titulo: m.titulo, duracoes: m.duracoes || null })));
}

const arredondar2 = (n) => Math.round(n * 100) / 100;

function emDolar(n) {
  return `US$ ${arredondar2(n).toFixed(2).split('.').join(',')}`;
}

// Custo estimado de um pedido, a partir do preço do catálogo.
// Devolve { usd: número ou null, texto, fonte, conferido_em }.
export function custoEstimado(idPlataforma, modelo, { duracao } = {}) {
  const p = plataforma(idPlataforma);
  const base = { fonte: modelo.fonte, conferido_em: PRECOS_CONFERIDOS_EM, cobranca: p ? p.cobranca : '' };
  const preco = modelo.preco || { tipo: 'nao_publicado' };
  if (preco.tipo === 'megapixel') {
    const megapixels = Math.ceil((QUADRO.largura * QUADRO.altura) / 1e6);
    const usd = arredondar2(megapixels * preco.usd_por_megapixel);
    return { ...base, usd, texto: `até ${emDolar(usd)} por imagem` };
  }
  if (preco.tipo === 'segundos') {
    const s = Number(duracao || modelo.duracao_padrao || preco.segundos_base);
    const usd = arredondar2(preco.usd_base + Math.max(0, s - preco.segundos_base) * preco.usd_por_segundo_extra);
    return { ...base, usd, texto: `cerca de ${emDolar(usd)} por vídeo de ${s} segundos` };
  }
  return {
    ...base,
    usd: null,
    texto: 'a plataforma não publica o custo de cada pedido; ele sai dos créditos do seu plano e aparece na sua conta',
  };
}

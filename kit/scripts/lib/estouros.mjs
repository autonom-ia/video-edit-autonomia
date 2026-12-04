// Contas da medição do que estourou: views divididas pela mediana do próprio canal.
// Adaptado do método "viral research" da skill studio-script (Melvyn Malherbe, MIT).
import { arred } from './texto.mjs';

export const ESTOURO = Object.freeze({
  videosPorCanal: 30, // os mais recentes
  pular: 3, // os mais novos ainda não juntaram as views deles
  base: 12, // os seguintes formam a mediana
  minimo: 15, // canal com menos vídeos não tem mediana confiável
  sinal: 3, // a partir daqui é estouro
  medianaPequena: 500, // com mediana menor que esta, o múltiplo engana
  canaisMax: 12,
});

export function mediana(numeros) {
  if (!numeros.length) return 0;
  const ordem = [...numeros].sort((a, b) => a - b);
  const meio = Math.floor(ordem.length / 2);
  return ordem.length % 2 ? ordem[meio] : (ordem[meio - 1] + ordem[meio]) / 2;
}

// Os vídeos vêm do mais novo para o mais antigo. Vídeo sem contagem de views fica de fora.
export function medirCanal(videos) {
  const validos = videos.filter((v) => Number.isFinite(v.views));
  if (validos.length < ESTOURO.minimo) return { medido: false, videos: validos.length };
  const base = mediana(validos.slice(ESTOURO.pular, ESTOURO.pular + ESTOURO.base).map((v) => v.views));
  if (base <= 0) return { medido: false, videos: validos.length };
  const comMultiplo = validos.map((v) => ({ ...v, multiplo: arred(v.views / base, 1) }));
  return {
    medido: true,
    videos: validos.length,
    mediana: Math.round(base),
    sinal_fraco: base < ESTOURO.medianaPequena,
    estouros: comMultiplo.filter((v) => v.views / base >= ESTOURO.sinal).sort((a, b) => b.views / base - a.views / base),
    // Os mais novos não entram aqui: ainda vão crescer.
    fracos: comMultiplo.slice(ESTOURO.pular).sort((a, b) => a.views - b.views).slice(0, 3),
  };
}

// "@canal", "canal" ou link do YouTube viram o endereço da aba pedida. Outro site volta null.
export function enderecoDoCanal(texto, aba) {
  const limpo = String(texto || '').trim();
  if (!limpo) return null;
  if (!limpo.includes('/')) {
    if (limpo.includes(' ') || limpo.includes('.com')) return null;
    return `https://www.youtube.com/${limpo.startsWith('@') ? limpo : `@${limpo}`}/${aba}`;
  }
  let url;
  try {
    url = new URL(limpo.startsWith('http') ? limpo : `https://${limpo}`);
  } catch {
    return null;
  }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
  const partes = url.pathname.split('/').filter(Boolean);
  if (!partes.length) return null;
  if (partes[0].startsWith('@')) return `https://www.youtube.com/${partes[0]}/${aba}`;
  if (['channel', 'c', 'user'].includes(partes[0]) && partes[1]) return `https://www.youtube.com/${partes[0]}/${partes[1]}/${aba}`;
  return null;
}

// Resultado de uma busca: os canais que mais apareceram vêm primeiro.
export function canaisDaBusca(entradas) {
  const porCanal = new Map();
  for (const e of entradas) {
    if (!e || !e.channel_url) continue;
    const atual = porCanal.get(e.channel_url) || { canal: e.channel || '', endereco: e.channel_url, apareceu: 0, exemplo: e.title || '' };
    atual.apareceu += 1;
    porCanal.set(e.channel_url, atual);
  }
  return [...porCanal.values()].sort((a, b) => b.apareceu - a.apareceu);
}

// Canal que não publica naquela aba (só vídeo longo, ou só Short): não é falha, é canal sem vídeos ali.
export function semEssaAba(erro) {
  const texto = String(erro || '').toLowerCase();
  return texto.includes('does not have a') && texto.includes('tab');
}

// O baixador só entende as views na página em inglês: em português ele lê "5,3 mil" como 53.
// Por isso os números vêm da lista em inglês e os títulos, da lista em português, pelo id.
export function juntarListas(comNumeros, comTitulos) {
  const titulos = new Map((comTitulos || []).filter(Boolean).map((e) => [e.id, e.title]));
  return (comNumeros || []).filter(Boolean).map((e) => ({ id: e.id, titulo: titulos.get(e.id) || e.title || '', views: e.view_count }));
}

// Medir mais canais no mesmo dia soma ao que já foi medido; o canal repetido fica com a medida nova.
export function somarCanais(antigos, novos) {
  const porCanal = new Map();
  for (const c of [...(antigos || []), ...novos]) porCanal.set(c.id, c);
  return [...porCanal.values()];
}

// O que estourou no YouTube no assunto do aluno: acha canais por busca e mede cada vídeo contra a
// mediana do próprio canal. Só lê a lista pública de títulos e views; não baixa vídeo e não pede login.
import fs from 'node:fs';
import path from 'node:path';
import { FERR, PASTAS, binario, relativoARaiz } from '../lib/caminhos.mjs';
import { escolha, exigir } from '../lib/args.mjs';
import { falha, aviso } from '../lib/saida.mjs';
import { lerJson, escreverJson } from '../lib/json.mjs';
import { rodar, ultimasLinhas, progresso } from '../lib/executar.mjs';
import { hoje } from '../lib/texto.mjs';
import { ESTOURO, medirCanal, enderecoDoCanal, canaisDaBusca, juntarListas, somarCanais, semEssaAba } from '../lib/estouros.mjs';

async function listar(endereco, quantos, idioma) {
  const conf = path.join(FERR, 'yt-dlp.conf');
  const args = ['--flat-playlist', '--playlist-end', String(quantos), '--no-warnings', '--extractor-args', `youtube:lang=${idioma}`, '--dump-single-json'];
  if (fs.existsSync(conf)) args.unshift('--config-locations', conf);
  const r = await rodar(binario('yt-dlp'), [...args, endereco], { timeoutMs: 2 * 60 * 1000 });
  if (r.naoAchou) falha('FERRAMENTA_FALTANDO', { ferramenta: 'yt-dlp' });
  if (r.tempoEsgotado) return { ok: false, detalhe: 'demorou mais de 2 minutos' };
  if (r.codigo !== 0 && semEssaAba(r.erro)) return { ok: true, dados: { entries: [] } };
  if (r.codigo !== 0) return { ok: false, detalhe: ultimasLinhas(r.erro, 2) || 'sem resposta' };
  try {
    return { ok: true, dados: JSON.parse(r.saida) };
  } catch {
    return { ok: false, detalhe: 'a lista veio incompleta' };
  }
}

async function buscar(texto) {
  const r = await listar(`ytsearch30:${texto}`, 30, 'pt');
  if (!r.ok) falha('YOUTUBE_NAO_RESPONDEU', { detalhe: r.detalhe });
  const canais = canaisDaBusca(r.dados.entries || []).slice(0, 15);
  return { ok: true, resumo: `Achei ${canais.length} canal(is) falando disso.`, dados: { busca: texto, canais } };
}

async function medirUm(endereco, pedido) {
  // Uma leitura de cada vez: duas juntas fazem o YouTube recusar mais cedo.
  const numeros = await listar(endereco, ESTOURO.videosPorCanal, 'en');
  if (!numeros.ok) return numeros;
  const titulos = await listar(endereco, ESTOURO.videosPorCanal, 'pt');
  const d = numeros.dados;
  return {
    ok: true,
    titulosEmPortugues: titulos.ok,
    canal: {
      id: d.channel_id || endereco,
      canal: d.channel || pedido,
      endereco,
      inscritos: d.channel_follower_count || null,
      ...medirCanal(juntarListas(d.entries, titulos.ok ? titulos.dados.entries : [])),
    },
  };
}

async function medir(pedidos, aba) {
  const avisos = [];
  const enderecos = new Map();
  for (const pedido of pedidos) {
    const endereco = enderecoDoCanal(pedido, aba);
    if (endereco) enderecos.set(endereco, pedido);
    else avisos.push(aviso('CANAL_NAO_LIDO', { canal: pedido, detalhe: 'não é um canal do YouTube' }));
  }
  let lidos = [];
  for (const [endereco, pedido] of enderecos) {
    progresso(`Lendo ${pedido}...`);
    const r = await medirUm(endereco, pedido);
    if (!r.ok) {
      avisos.push(aviso('CANAL_NAO_LIDO', { canal: pedido, detalhe: r.detalhe }));
      continue;
    }
    if (!r.titulosEmPortugues) avisos.push(aviso('TITULOS_TRADUZIDOS', { canal: r.canal.canal }));
    if (!r.canal.medido) avisos.push(aviso('CANAL_COM_POUCOS_VIDEOS', { canal: r.canal.canal, videos: r.canal.videos, minimo: ESTOURO.minimo }));
    lidos = somarCanais(lidos, [r.canal]);
  }
  if (!lidos.length && enderecos.size) falha('YOUTUBE_NAO_RESPONDEU', { avisos });
  const medidos = lidos.filter((c) => c.medido);
  if (!medidos.length) falha('NENHUM_CANAL_MEDIDO', { aba, avisos });

  const arquivo = path.join(PASTAS.marca, 'estouros', `${hoje()}-${aba}.json`);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const canais = somarCanais(lerJson(arquivo, { canais: [] }).canais, lidos);
  escreverJson(arquivo, { medido_em: hoje(), aba, regra: ESTOURO, canais });

  // O resultado traz só os canais deste pedido; o arquivo traz todos os do dia.
  const estouros = medidos
    .flatMap((c) => c.estouros.map((v) => ({ canal: c.canal, mediana: c.mediana, sinal_fraco: c.sinal_fraco, ...v })))
    .sort((a, b) => Number(a.sinal_fraco) - Number(b.sinal_fraco) || b.multiplo - a.multiplo);
  return {
    ok: true,
    resumo: `Medi ${medidos.length} canal(is) e achei ${estouros.length} vídeo(s) que estouraram.`,
    avisos,
    arquivos: { medicao: relativoARaiz(arquivo) },
    dados: { aba, canais_medidos: medidos.length, canais_no_dia: canais.filter((c) => c.medido).length, estouros: estouros.slice(0, 25) },
  };
}

export default async function estouros({ opcoes }) {
  if (opcoes.buscar !== undefined) return buscar(exigir(opcoes, 'buscar'));
  if (opcoes.canais === undefined) falha('ARGUMENTO_FALTANDO', { argumento: '--buscar "<assunto>" | --canais "<@um,@outro>"' });
  const aba = escolha(opcoes, 'aba', ['shorts', 'videos'], 'shorts');
  const pedidos = [...new Set(exigir(opcoes, 'canais').split(',').map((c) => c.trim()).filter(Boolean))];
  if (!pedidos.length || pedidos.length > ESTOURO.canaisMax) falha('ARGUMENTO_INVALIDO', { argumento: '--canais', valor: `${pedidos.length} canais`, opcoes: [`de 1 a ${ESTOURO.canaisMax}`] });
  return medir(pedidos, aba);
}

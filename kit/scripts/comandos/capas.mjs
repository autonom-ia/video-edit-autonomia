// Desenha as capas candidatas do carrossel, lado a lado, com as letras A, B e C, para o aluno escolher olhando.
// Lê projetos/P/capas.json: { "tema": "claro", "capas": [ { "titulo": "...", ... }, ... ] }, com os campos do slide "capa".
import fs from 'node:fs';
import { abrirProjeto, lerMarca, lerBriefing } from '../lib/projeto.mjs';
import { lerJson } from '../lib/json.mjs';
import { reprovado, falha } from '../lib/saida.mjs';
import { conferirCapas } from '../lib/carrossel.mjs';
import { desenharSlides } from '../lib/slides.mjs';
import { folhaDeQuadros } from '../lib/chrome.mjs';
import { checarMarcaDoCarrossel } from './carrossel.mjs';
import { abrir } from '../lib/abrir.mjs';

const LETRAS = ['A', 'B', 'C'];

export default async function capas({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const pedido = lerJson(projeto.arq('capas.json'));
  const marca = lerMarca();
  const lista = Array.isArray(pedido.capas) ? pedido.capas : [];
  if (lista.length < 1 || lista.length > LETRAS.length) falha('ARGUMENTO_INVALIDO', { argumento: 'capas.json, "capas"', valor: String(lista.length), opcoes: ['de 1 a 3 capas'] });
  // Três capas não são um carrossel: cada uma é conferida como a primeira de uma peça.
  const dados = { versao: 1, tema: pedido.tema, apps_reais: pedido.apps_reais || [], legenda: '-', slides: lista.map((c) => ({ ...c, tipo: 'capa' })) };
  const problemas = conferirCapas(dados, projeto.pasta);
  if (problemas.length) reprovado('CARROSSEL_INVALIDO', { problemas });
  const daMarca = checarMarcaDoCarrossel(dados, { marca, pasta: projeto.pasta, briefing: lerBriefing(false) });
  if (daMarca.length) reprovado('MARCA_REPROVADA', { problemas: daMarca.slice(0, 20) });
  const pasta = projeto.arq('capas');
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  const r = await desenharSlides(dados, { marca, pasta: projeto.pasta, saida: pasta, todasSaoCapa: true });
  const folha = projeto.arq('capas', 'capas.png');
  await folhaDeQuadros(r.arquivos, folha, { colunas: lista.length, rotulos: LETRAS, larguraCelula: 540, alturaCelula: 675 });
  if (r.problemas.length) reprovado('SLIDE_REPROVADO', { problemas: r.problemas, imagens: projeto.rel('capas') });
  if (opcoes.abrir) abrir(folha);
  return { ok: true, resumo: `${lista.length} capa(s) desenhada(s).`, arquivos: { capas: projeto.rel('capas', 'capas.png') }, dados: { capas: lista.length } };
}

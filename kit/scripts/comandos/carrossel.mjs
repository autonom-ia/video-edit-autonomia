// Confere o carrossel.json e desenha os slides prontos para postar (1080x1350), a folha com todos,
// a capa no tamanho do perfil, o texto do post e o texto alternativo.
// Se algo reprova, as imagens com defeito ficam em carrossel-reprovado/ e a última versão boa não muda.
// --abrir: abre no navegador a página para o aluno ver e aprovar.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { abrirProjeto, lerMarca, lerBriefing } from '../lib/projeto.mjs';
import { lerJson, escreverJson, escreverTexto } from '../lib/json.mjs';
import { reprovado, aviso } from '../lib/saida.mjs';
import { CARROSSEL } from '../lib/regras.mjs';
import { conferirCarrossel, digitalDoCarrossel, textoAlternativo, origens } from '../lib/carrossel.mjs';
import { desenharSlides, paginaDoSlide, nomeDoSlide } from '../lib/slides.mjs';
import { folhaDosSlides, capaNoPerfil, paginaDoCarrossel } from '../lib/carrossel-paginas.mjs';
import { checarTextos, listasProibidas } from './checar-marca.mjs';
import { analisarLegenda } from './contar-legenda.mjs';
import { lerCatalogo } from '../lib/marca.mjs';
import { normalizarHex } from '../lib/cores.mjs';
import { normalizar, contemTermo } from '../lib/texto.mjs';
import { abrir } from '../lib/abrir.mjs';
import { KIT } from '../lib/caminhos.mjs';

export const ARQUIVO_DA_PAGINA = 'ver.html';

// Nome de app famoso no slide só com apps_reais. Na legenda, citar um app é normal ("cole no app de
// IA que você usa"): ali só contam as palavras e as marcas que o próprio aluno proibiu.
export function checarMarcaDoCarrossel(dados, { marca, pasta, briefing }) {
  const padrao = lerCatalogo('proibidos-padrao.json');
  const { termos, cores } = listasProibidas({ marca, padrao, briefing, appsReais: dados.apps_reais });
  const coresDaMarca = Object.values(marca.cores).map(normalizarHex).filter(Boolean);
  const problemas = dados.slides.flatMap((s, i) => checarTextos(
    [{ nome: `slide-${i + 1}.html`, conteudo: paginaDoSlide(dados, i + 1, { marca, pasta }).corpo }],
    { cores, termos, coresDaMarca },
  ).map((p) => ({ slide: i + 1, problema: p.problema })));
  const famosas = new Set(padrao.marcas.map(normalizar));
  const legenda = normalizar(dados.legenda);
  const doAluno = [
    ...(marca.proibidos.palavras || []),
    ...((briefing && briefing.marcas_proibidas) || []),
    ...(marca.proibidos.marcas || []).filter((m) => !famosas.has(normalizar(m))),
  ];
  for (const termo of new Set(doAluno)) if (contemTermo(legenda, termo)) problemas.push({ slide: 'legenda', problema: `contém "${termo}"` });
  return problemas;
}

// O desenho também muda quando o estúdio é atualizado: aí refaz, mesmo com o mesmo texto.
function digitalDoMolde() {
  const h = crypto.createHash('sha256');
  for (const nome of ['carrossel.css', 'conferencia.js']) h.update(fs.readFileSync(path.join(KIT, 'molde', 'carrossel', nome)));
  h.update(fs.readFileSync(path.join(KIT, 'scripts', 'lib', 'slides.mjs')));
  return h.digest('hex');
}

const pastaLimpa = (pasta) => {
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
};

export default async function carrossel({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const dados = lerJson(projeto.arq('carrossel.json'));
  const marca = lerMarca();
  const briefing = lerBriefing(false);
  const { problemas, avisos: notas } = conferirCarrossel(dados, projeto.pasta);
  if (problemas.length) reprovado('CARROSSEL_INVALIDO', { problemas });
  const doPost = analisarLegenda(dados.legenda, dados.slides[dados.slides.length - 1].palavra || '');
  if (doPost.problemas.length) reprovado('LEGENDA_REPROVADA', { ...doPost, arquivo: projeto.rel('carrossel.json') });
  const daMarca = checarMarcaDoCarrossel(dados, { marca, pasta: projeto.pasta, briefing });
  if (daMarca.length) reprovado('MARCA_REPROVADA', { problemas: daMarca.slice(0, 20) });

  const pasta = projeto.arq(CARROSSEL.pasta);
  const digital = digitalDoCarrossel(dados, projeto.pasta, marca);
  const molde = digitalDoMolde();
  const arquivos = {
    slides: projeto.rel(CARROSSEL.pasta),
    folha: projeto.rel(CARROSSEL.pasta, 'folha.jpg'),
    perfil: projeto.rel(CARROSSEL.pasta, 'capa-no-perfil.png'),
    pagina: projeto.rel(CARROSSEL.pasta, ARQUIVO_DA_PAGINA),
    legenda: projeto.rel('postagem.txt'),
  };
  const avisos = notas.map((texto) => aviso('CARROSSEL_FORA_DA_META', { texto }));
  const anterior = lerJson(path.join(pasta, 'manifesto.json'), null);
  const nomes = dados.slides.map((s, i) => nomeDoSlide(i + 1, s.tipo));
  const emDia = Boolean(anterior) && anterior.digital === digital && anterior.molde === molde && nomes.every((n) => fs.existsSync(path.join(pasta, n)));
  if (!emDia) {
    const nova = pastaLimpa(projeto.arq(`${CARROSSEL.pasta}-novo`));
    const r = await desenharSlides(dados, { marca, pasta: projeto.pasta, saida: nova });
    await folhaDosSlides(r.arquivos, path.join(nova, 'folha.jpg'));
    const ruins = projeto.arq(`${CARROSSEL.pasta}-reprovado`);
    fs.rmSync(ruins, { recursive: true, force: true });
    if (r.problemas.length) {
      fs.renameSync(nova, ruins);
      reprovado('SLIDE_REPROVADO', { problemas: r.problemas, imagens: projeto.rel(`${CARROSSEL.pasta}-reprovado`) });
    }
    await capaNoPerfil(r.arquivos[0], path.join(nova, 'capa-no-perfil.png'));
    escreverTexto(path.join(nova, 'texto-alternativo.txt'), `${textoAlternativo(dados)}\n`);
    escreverTexto(path.join(nova, ARQUIVO_DA_PAGINA), paginaDoCarrossel({ nomes, legenda: dados.legenda, marca }));
    escreverJson(path.join(nova, 'manifesto.json'), { gerado_em: new Date().toISOString(), digital, molde, tema: dados.tema, slides: nomes, origens: origens(dados) });
    fs.rmSync(pasta, { recursive: true, force: true });
    fs.renameSync(nova, pasta);
  }
  escreverTexto(projeto.arq('postagem.txt'), `${dados.legenda.trim()}\n`);
  if (opcoes.abrir) abrir(path.join(pasta, ARQUIVO_DA_PAGINA));
  return {
    ok: true,
    resumo: emDia ? 'Os slides já estavam prontos e em dia.' : `Carrossel desenhado: ${nomes.length} slides.`,
    avisos,
    arquivos,
    dados: { slides: nomes, refeito: !emDia, tema: dados.tema },
  };
}

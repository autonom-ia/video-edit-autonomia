// Entrega em 3-videos-prontos. Vídeo: 3 arquivos (vídeo, capa e texto do post). Carrossel: uma pasta
// com os slides numerados, o texto do post e o texto alternativo.
// Só entrega com a prévia aprovada pelo aluno e a nota mínima do avaliador (ou o "postar assim" dele).
import fs from 'node:fs';
import path from 'node:path';
import { PASTAS, relativoARaiz } from '../lib/caminhos.mjs';
import { abrirProjeto, lerEstado, exigirArquivo, mudarEtapa, lerMarca, ehCarrossel } from '../lib/projeto.mjs';
import { reprovado, falha } from '../lib/saida.mjs';
import { conferirEntrega, conferirEntregaDoCarrossel } from '../lib/decisoes.mjs';
import { ffmpegOk } from '../lib/ffmpeg.mjs';
import { conferirMp4, salvarRelatorio } from '../lib/qa.mjs';
import { lerJson, escreverTexto } from '../lib/json.mjs';
import { abrir } from '../lib/abrir.mjs';
import { slug, hoje } from '../lib/texto.mjs';
import { progresso } from '../lib/executar.mjs';
import { digitalDoCarrossel } from '../lib/carrossel.mjs';
import { CARROSSEL } from '../lib/regras.mjs';

async function qaDoFinal(projeto, final) {
  const arq = projeto.arq('qa', 'relatorio-final.json');
  const anterior = lerJson(arq, null);
  if (anterior && anterior.ok && fs.statSync(arq).mtimeMs >= fs.statSync(final).mtimeMs) return anterior;
  progresso('Conferindo o arquivo final...');
  const rel = await conferirMp4({ arquivo: final, projeto, rapido: true });
  salvarRelatorio(projeto.arq('qa'), 'relatorio-final', rel);
  return rel;
}

function barrar(bloqueio) {
  if (!bloqueio) return;
  if (['NOTA_ABAIXO_DO_MINIMO', 'VERDADE_REPROVADA'].includes(bloqueio.codigo)) reprovado(bloqueio.codigo, bloqueio.dados);
  falha(bloqueio.codigo, bloqueio.dados);
}

// Nome livre em 3-videos-prontos: 2026-12-04-assunto, depois -2, -3...
function nomeLivre(base, fim) {
  let nome = base;
  let n = 2;
  while (fs.existsSync(path.join(PASTAS.prontos, `${nome}${fim}`))) nome = `${base}-${n++}`;
  return nome;
}

function entregarCarrossel(projeto, estado) {
  const pronto = projeto.arq(CARROSSEL.pasta);
  const manifesto = lerJson(exigirArquivo(path.join(pronto, 'manifesto.json')));
  const dados = lerJson(projeto.arq('carrossel.json'));
  if (manifesto.digital !== digitalDoCarrossel(dados, projeto.pasta, lerMarca())) falha('CARROSSEL_DESATUALIZADO', {});
  barrar(conferirEntregaDoCarrossel(estado, Date.parse(manifesto.gerado_em)));
  const nome = nomeLivre(`${hoje()}-${slug(estado.titulo || projeto.nome)}-carrossel`, '');
  const destino = path.join(PASTAS.prontos, nome);
  fs.mkdirSync(destino, { recursive: true });
  // Só o número no nome: na galeria e na hora de escolher, a ordem fica clara.
  manifesto.slides.forEach((s, i) => fs.copyFileSync(path.join(pronto, s), path.join(destino, `${String(i + 1).padStart(2, '0')}.png`)));
  escreverTexto(path.join(destino, 'legenda.txt'), `${dados.legenda.trim()}\n`);
  fs.copyFileSync(path.join(pronto, 'texto-alternativo.txt'), path.join(destino, 'texto-alternativo.txt'));
  mudarEtapa(projeto, 'postagem');
  abrir(destino);
  return {
    ok: true,
    resumo: `Carrossel entregue: ${manifesto.slides.length} slides na pasta ${nome}.`,
    arquivos: { pasta: relativoARaiz(destino), legenda: relativoARaiz(path.join(destino, 'legenda.txt')) },
    dados: { nome, slides: manifesto.slides.length },
  };
}

export default async function entregar({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  if (ehCarrossel(lerEstado(projeto))) return entregarCarrossel(projeto, lerEstado(projeto));
  const mix = projeto.arq('final-mix.mp4');
  barrar(conferirEntrega(lerEstado(projeto), fs.existsSync(mix) ? fs.statSync(mix).mtimeMs : null));
  const final = exigirArquivo(projeto.arq('final.mp4'));
  const legenda = exigirArquivo(projeto.arq('postagem.txt'));
  const rel = await qaDoFinal(projeto, final);
  if (!rel.ok) reprovado('QA_REPROVADO', { reprovados: rel.itens.filter((i) => !i.ok), relatorio: projeto.rel('qa', 'relatorio-final.md') });
  const estado = lerEstado(projeto);
  fs.mkdirSync(PASTAS.prontos, { recursive: true });
  const nome = nomeLivre(`${hoje()}-${slug(estado.titulo || projeto.nome)}`, '.mp4');
  const video = path.join(PASTAS.prontos, `${nome}.mp4`);
  const capa = path.join(PASTAS.prontos, `${nome}-capa.jpg`);
  const texto = path.join(PASTAS.prontos, `${nome}-legenda.txt`);
  fs.copyFileSync(final, video);
  await ffmpegOk(['-y', '-i', final, '-frames:v', '1', '-q:v', '2', capa]);
  fs.copyFileSync(legenda, texto);
  mudarEtapa(projeto, 'postagem');
  abrir(PASTAS.prontos);
  return {
    ok: true,
    resumo: 'Reel entregue na pasta 3-videos-prontos.',
    arquivos: { video: relativoARaiz(video), capa: relativoARaiz(capa), legenda: relativoARaiz(texto) },
    dados: { nome },
  };
}

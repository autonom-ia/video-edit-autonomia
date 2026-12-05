// Prévia em qualidade de rascunho, sem música. Antes, confere os gestos, a marca e o espaço. Depois
// de montar o vídeo e antes de abrir para o aluno, confere a boca contra a voz (sincronia.mjs):
// trecho com a boca fora da voz reprova, e o vídeo não abre.
import fs from 'node:fs';
import { abrirProjeto, lerEstado, mudarEtapa } from '../lib/projeto.mjs';
import { gateDoAluno } from '../lib/decisoes.mjs';
import { reprovado, falha, aviso } from '../lib/saida.mjs';
import { renderizar } from '../lib/hyperframes.mjs';
import { abrir } from '../lib/abrir.mjs';
import { ESPACO, GESTOS } from '../lib/regras.mjs';
import { progresso } from '../lib/executar.mjs';
import { checarProjeto } from './checar-marca.mjs';
import { espacoLivreGb } from './espaco.mjs';
import { conferirTabela } from './telas.mjs';
import { lerJson } from '../lib/json.mjs';
import { assinaturaDoTake } from '../lib/recorte.mjs';
import { lerGestos, travaDosGestos } from '../lib/gestos.mjs';
import { conferirSincroniaDoProjeto, julgarSincronia } from './sincronia.mjs';

// Gesto que dispara efeito: o detector pode errar o quadro com nota alta (mão ou direção trocada);
// quem pega é a tira conferida. Sem ela, ou com a composição montada antes do instante mudar, não
// faz prévia nem render.
function conferirGestosAntesDoRender(projeto) {
  const { dados } = conferirTabela(projeto);
  const pedidos = Array.isArray(dados.gestos) ? dados.gestos : [];
  if (!pedidos.length) return;
  const take = projeto.arq('take.mp4');
  const assinatura = fs.existsSync(take) ? assinaturaDoTake(take) : '';
  const usados = lerJson(projeto.arq('comp', GESTOS.arquivo), null);
  const trava = travaDosGestos(lerGestos(projeto.pasta), assinatura, pedidos, usados);
  if (trava.faltando.length) reprovado('GESTOS_FALTANDO', { gestos: trava.faltando });
  if (trava.semConferir.length) reprovado('GESTO_SEM_CONFERIR', { gestos: trava.semConferir, onde: 'antes da prévia e do render' });
  if (trava.mudaram.length) reprovado('GESTO_MUDOU_DEPOIS_DO_MONTAR', { gestos: trava.mudaram });
}

export async function conferirAntesDoRender(projeto) {
  conferirGestosAntesDoRender(projeto);
  const marca = await checarProjeto(projeto);
  if (marca.resultado === 'REPROVADO') reprovado('MARCA_REPROVADA', { problemas: marca.problemas.slice(0, 20) });
  const livre = espacoLivreGb();
  if (livre < ESPACO.minimoGb) falha('POUCO_ESPACO_RENDER', { livre_gb: livre });
  return livre < ESPACO.avisoRenderGb ? [aviso('POUCO_ESPACO_RENDER', { livre_gb: livre })] : [];
}

export default async function previa({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  if (!gateDoAluno(lerEstado(projeto), 'cenas', 'aprovado')) falha('CENAS_NAO_APROVADAS', {});
  const avisos = await conferirAntesDoRender(projeto);
  progresso('Fazendo a prévia...');
  const saida = projeto.arq('previa.mp4');
  await renderizar(projeto.arq('comp'), saida, 'draft');
  progresso('Conferindo a boca contra a voz, quadro a quadro...');
  const sincronia = await conferirSincroniaDoProjeto(projeto, 'previa.mp4');
  const julgado = julgarSincronia(projeto, sincronia, opcoes['boca-conferida']);
  mudarEtapa(projeto, 'previa');
  abrir(saida);
  const arquivos = { previa: projeto.rel('previa.mp4'), ...(sincronia.relatorio ? { sincronia: sincronia.relatorio } : {}) };
  return { ok: true, resumo: 'Prévia pronta e aberta.', avisos: [...avisos, ...julgado.avisos], arquivos, dados: { sincronia: julgado.dados || null } };
}

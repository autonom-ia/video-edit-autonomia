// Prévia em qualidade de rascunho, sem música. Antes, confere a marca e o espaço. Depois de montar o
// vídeo e antes de abrir para o aluno, confere a boca contra a voz (sincronia.mjs): trecho com a boca
// fora da voz reprova, e o vídeo não abre.
import { abrirProjeto, lerEstado, mudarEtapa } from '../lib/projeto.mjs';
import { gateDoAluno } from '../lib/decisoes.mjs';
import { reprovado, falha, aviso } from '../lib/saida.mjs';
import { renderizar } from '../lib/hyperframes.mjs';
import { abrir } from '../lib/abrir.mjs';
import { ESPACO } from '../lib/regras.mjs';
import { progresso } from '../lib/executar.mjs';
import { checarProjeto } from './checar-marca.mjs';
import { espacoLivreGb } from './espaco.mjs';
import { conferirSincroniaDoProjeto, julgarSincronia } from './sincronia.mjs';

export async function conferirAntesDoRender(projeto) {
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

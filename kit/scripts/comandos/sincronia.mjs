// Boca contra voz: confere, quadro a quadro, se a boca na tela é a da palavra que se ouve (Issue #50).
// A prévia roda isto sozinha antes de abrir o vídeo para o aluno. Sozinho, serve para conferir outro
// arquivo do projeto (--arquivo final.mp4) ou repetir a conferência depois de um conserto.
// Lista os trechos com mais de um quadro de diferença, o rosto de outro momento com a voz de agora e,
// quando o trecho cai numa pausa acelerada, qual emenda causou.
import fs from 'node:fs';
import path from 'node:path';
import { abrirProjeto, exigirArquivo } from '../lib/projeto.mjs';
import { lerJson, escreverJson } from '../lib/json.mjs';
import { reprovado, aviso } from '../lib/saida.mjs';
import { progresso } from '../lib/executar.mjs';
import { medirSincronia } from '../lib/boca.mjs';
import { conferirSincronia, segmentosDoCorte } from '../lib/ritmo.mjs';
import { mapaComPalavras } from '../lib/ajuste-de-corte.mjs';
import { RELOGIO_DO_ARQUIVO } from '../lib/som-do-bruto.mjs';

function lerSeExiste(arquivo) {
  try {
    return fs.existsSync(arquivo) ? lerJson(arquivo) : null;
  } catch {
    return null;
  }
}

// Com o plano do corte, a fala vem do bruto (o que se ouve em cada instante sai do plano). Sem ele
// (projeto cortado antes da #50), vale a fala medida no próprio take.
function falaParaConferir(projeto, segmentos) {
  if (segmentos.length) {
    const bruta = lerSeExiste(projeto.arq('transcricao-bruta.json'));
    if (bruta?.relogio === RELOGIO_DO_ARQUIVO && Array.isArray(bruta.fala)) return mapaComPalavras(bruta.fala, bruta.palavras || []);
    return null;
  }
  const take = lerSeExiste(projeto.arq('transcricao-take.json'));
  return Array.isArray(take?.fala) ? take.fala : null;
}

// Mede e confere. Devolve o resultado de conferirSincronia (mais o caminho do relatório) ou { erro }.
export async function conferirSincroniaDoProjeto(projeto, nomeDoArquivo = 'previa.mp4') {
  const pronto = exigirArquivo(projeto.arq(path.basename(nomeDoArquivo)));
  const take = projeto.arq('take.mp4');
  const voz = projeto.arq('voz.wav');
  // Sem o take ou a voz não há com o que comparar: a prévia segue com aviso, sem derrubar.
  if (!fs.existsSync(take) || !fs.existsSync(voz)) return { erro: 'faltou take.mp4 ou voz.wav (rode ./estudio cortar)' };
  const pasta = projeto.arq('sincronia');
  const medida = await medirSincronia({ pronto, take, voz, saida: path.join(pasta, 'medida.json'), cache: path.join(pasta, 'take-boca.npz') });
  if (medida.erro) return { erro: medida.erro };
  const segmentos = segmentosDoCorte(lerSeExiste(projeto.arq('corte', 'trechos-ajustados.json')));
  const fala = falaParaConferir(projeto, segmentos);
  const resultado = conferirSincronia(medida.medida, { segmentos, fala });
  const relatorio = { arquivo: path.basename(pronto), com_plano_do_corte: segmentos.length > 0, com_mapa_da_fala: Array.isArray(fala), ...resultado };
  escreverJson(path.join(pasta, 'relatorio.json'), relatorio);
  return { ...relatorio, relatorio: projeto.rel('sincronia', 'relatorio.json') };
}

// Como um trecho é citado em --boca-conferida: o segundo em que começa, com uma casa (30,7 ou 30.7).
export const citacaoDoTrecho = (t) => t.de_s.toFixed(1);

// Trechos que o texto de --boca-conferida não cita. Liberar sem citar seria liberar no escuro: quem
// conferiu diz o que viu em cada trecho, pelo segundo em que ele começa.
export function trechosSemCitar(trechos, texto) {
  return trechos.filter((t) => {
    const ponto = citacaoDoTrecho(t);
    return !texto.includes(ponto) && !texto.includes(ponto.replace('.', ','));
  });
}

// Resultado do comando, usado também pela prévia. "vista": o que o assistente viu nos quadros quando a
// medida acusou e a boca estava certa (falso alarme); vira aviso e fica gravado no relatório. Ela só
// libera se citar cada trecho acusado (o segundo em que começa).
export function julgarSincronia(projeto, r, vista) {
  if (r.erro) return { avisos: [aviso('SINCRONIA_NAO_CONFERIDA', { detalhe: r.erro })] };
  if (!r.trechos.length) return { avisos: [], dados: { conferidos: r.conferidos, quadros: r.quadros } };
  const semCitar = typeof vista === 'string' && vista.trim() ? trechosSemCitar(r.trechos, vista) : null;
  if (semCitar?.length) {
    reprovado('BOCA_FORA_DA_VOZ', { trechos: r.trechos, relatorio: r.relatorio, boca_conferida_sem_citar: semCitar.map(citacaoDoTrecho) });
    return null;
  }
  if (semCitar) {
    const arq = projeto.arq('sincronia', 'relatorio.json');
    escreverJson(arq, { ...lerJson(arq), conferida_a_olho: vista.trim() });
    return { avisos: [aviso('BOCA_CONFERIDA_A_OLHO', { trechos: r.trechos, o_que_viu: vista.trim() })], dados: { conferidos: r.conferidos, quadros: r.quadros } };
  }
  reprovado('BOCA_FORA_DA_VOZ', { trechos: r.trechos, relatorio: r.relatorio });
  return null;
}

export function resumoDaSincronia(r) {
  if (r.erro) return 'Não consegui conferir a boca contra a voz.';
  if (r.trechos.length) return `A medida acusou ${r.trechos.length} trecho(s); a boca foi conferida a olho.`;
  return `Boca e voz juntas: ${r.conferidos} quadros com rosto e fala conferidos.`;
}

export default async function sincronia({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const nome = typeof opcoes.arquivo === 'string' ? opcoes.arquivo : 'previa.mp4';
  progresso('Conferindo a boca contra a voz, quadro a quadro...');
  const r = await conferirSincroniaDoProjeto(projeto, nome);
  const julgado = julgarSincronia(projeto, r, opcoes['boca-conferida']);
  return {
    ok: true,
    resumo: resumoDaSincronia(r),
    avisos: julgado.avisos,
    arquivos: r.erro ? {} : { relatorio: r.relatorio },
    dados: julgado.dados || {},
  };
}

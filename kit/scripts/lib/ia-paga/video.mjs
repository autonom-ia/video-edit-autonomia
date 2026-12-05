// IA paga (Issue #52): o vídeo que a plataforma devolveu vira mídia do projeto, como no ./estudio midia:
// sem som, 30 quadros por segundo e cor normal. Também sai a foto do quadro do meio, que serve de
// cenário parado atrás da pessoa (a tela livre não toca vídeo no tempo certo; o cenário do Reel
// "Franquia em 5 segundos" também era uma foto tirada de um clipe).
import { ffmpegOk, sondar, resumoDoVideo, filtroDoQuadroDe } from '../ffmpeg.mjs';
import { filtroDaMidia } from '../../comandos/midia.mjs';
import { MIDIA } from '../regras.mjs';

export async function prepararVideo(origem, destino, quadro) {
  await ffmpegOk(['-y', '-i', origem, '-an', '-vf', filtroDaMidia({}), '-c:v', 'libx264', '-preset', 'medium', '-crf', String(MIDIA.crf), '-movflags', '+faststart', destino], 'MIDIA_FALHOU');
  const info = resumoDoVideo(await sondar(destino));
  const meio = Math.max(0, Math.round((info.duracao / 2) * 100) / 100);
  await ffmpegOk(['-y', '-ss', String(meio), '-i', destino, '-frames:v', '1', '-vf', await filtroDoQuadroDe(destino), '-q:v', '2', quadro], 'MIDIA_FALHOU');
}

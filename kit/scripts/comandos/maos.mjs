// Mede as mãos quadro a quadro nas telas livres com "maos": true (o objeto da tela segue a mão)
// e nas com "mao_na_frente" (o objeto passa por trás da mão).
// Usa o detector de palma e de pontos da mão do MediaPipe (kit/py/maos.py, modelos em kit/py/modelos).
// Tela com "mao_na_frente" ganha também o vídeo só da mão: o recorte da pessoa (./estudio recortar,
// antes deste) vezes a máscara da mão desenhada pelos pontos (kit/scripts/lib/mao-na-frente.mjs).
// Só refaz o que está faltando ou velho; --tudo refaz todas.
import fs from 'node:fs';
import path from 'node:path';
import { abrirProjeto, exigirArquivo } from '../lib/projeto.mjs';
import { conferirTabela } from './telas.mjs';
import { falha, aviso, textoDoCodigo } from '../lib/saida.mjs';
import { progresso } from '../lib/executar.mjs';
import { MAOS, RECORTE } from '../lib/regras.mjs';
import { assinaturaDoTake, conferirRecortes } from '../lib/recorte.mjs';
import { sondar, resumoDoVideo } from '../lib/ffmpeg.mjs';
import { maoNaFrente } from '../lib/telas-livres.mjs';
import { trechosDasMaos, quadrosPorTrecho, presencaDaMao, conferirMaos, lerMaos, gravarMaos, medirMaos, estadoDosVideosDaMao, gravarVideoDaMao, arquivoDoVideoDaMao, marcaDoVideoDaMao } from '../lib/maos.mjs';

export default async function maos({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const { dados, avisos } = conferirTabela(projeto);
  const take = exigirArquivo(projeto.arq('take.mp4'));
  const trechos = trechosDasMaos(dados.telas);
  if (!trechos.length) return { ok: true, resumo: 'Nenhuma tela pede as mãos. Nada a fazer.', avisos, dados: { medidas: [] } };
  const assinatura = assinaturaDoTake(take);
  const guardado = lerMaos(projeto.pasta);
  const { medir, video } = conferirMaos(guardado, assinatura, dados.telas, estadoDosVideosDaMao(projeto.pasta, dados.telas));
  const fazer = trechos.filter((t) => opcoes.tudo || medir.includes(t.id));
  const base = guardado.take === assinatura ? { ...(guardado.trechos || {}) } : {};
  // tela que saiu da tabela (ou deixou de pedir as mãos) sai do arquivo
  for (const id of Object.keys(base)) if (!trechos.some((t) => t.id === id)) delete base[id];
  const comMao = (dados.telas || []).filter(maoNaFrente);
  const videos = comMao.filter((t) => opcoes.tudo || video.includes(t.id) || fazer.some((f) => f.id === t.id));
  let modelo = guardado.modelo;
  const gravar = () => gravarMaos(projeto.pasta, { take: assinatura, ...(modelo ? { modelo } : {}), trechos: base });
  if (!fazer.length && !videos.length) {
    gravar();
    return { ok: true, resumo: 'As mãos já estavam medidas.', avisos, arquivos: { maos: projeto.rel(MAOS.arquivo) }, dados: { medidas: [], videos: [] } };
  }

  const inicio = Date.now();
  const resumo = [];
  if (fazer.length) {
    progresso(`Medindo as mãos em ${fazer.length} tela(s)...`);
    // a medida crua vai num arquivo .json à parte: o maos.py grava em <nome>.tmp e troca, então o
    // nome não pode terminar em .tmp (a troca seria do arquivo por ele mesmo)
    const temporario = projeto.arq('maos.medida.json');
    try {
      const r = await medirMaos(take, temporario, fazer);
      if (!r.medida) falha('MAOS_FALHOU', { detalhe: r.erro });
      const porTrecho = quadrosPorTrecho(r.medida.quadros, fazer);
      for (const t of fazer) {
        const quadros = porTrecho[t.id];
        base[t.id] = { inicio: t.inicio, fim: t.fim, quadros };
        const presenca = presencaDaMao(quadros);
        resumo.push({ tela: t.id, quadros: quadros.length, presenca });
        if (presenca < MAOS.presencaMinima) avisos.push(aviso('MAO_POUCO_VISTA', { tela: t.id, presenca }));
      }
      modelo = r.medida.modelo;
      // a medida fica guardada antes do vídeo da mão: se o recorte faltar, ela não se perde
      gravar();
    } finally {
      fs.rmSync(temporario, { force: true });
    }
  }

  const feitos = [];
  const semRecorte = [];
  if (videos.length) {
    // o vídeo da mão sai do recorte da tela: sem ele (ou com ele velho), primeiro o recortar
    const { prontos } = conferirRecortes(projeto.pasta, dados.cenas, assinatura, dados.telas, resumoDoVideo(await sondar(take)).duracao_imagem);
    // as telas que já têm o recorte ganham o vídeo agora; as outras ficam para depois do recortar
    semRecorte.push(...videos.filter((t) => !prontos.some((r) => r.id === t.id)).map((t) => t.id));
    const temp = projeto.arq(RECORTE.pasta, 'temp-mao');
    try {
      for (const t of videos.filter((v) => !semRecorte.includes(v.id))) {
        progresso(`Separando a mão da tela ${t.id}...`);
        const recorte = prontos.find((r) => r.id === t.id);
        const lado = maoNaFrente(t);
        const destino = arquivoDoVideoDaMao(projeto.pasta, t.id);
        // antes de sobrescrever, a marca sai: se parar no meio, o vídeo fica "velho", nunca "em dia"
        base[t.id] = { ...base[t.id] };
        delete base[t.id].mao_na_frente;
        gravar();
        await gravarVideoDaMao({ recorte, quadros: base[t.id].quadros, lado, destino, temp });
        base[t.id] = { ...base[t.id], mao_na_frente: marcaDoVideoDaMao(lado, assinaturaDoTake(recorte.video)) };
        gravar();
        feitos.push(t.id);
      }
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }
  const segundos = Math.round((Date.now() - inicio) / 1000);
  const arquivos = { maos: projeto.rel(MAOS.arquivo), ...Object.fromEntries(feitos.map((id) => [`mao-${id}`, projeto.rel(RECORTE.pasta, path.basename(arquivoDoVideoDaMao(projeto.pasta, id)))])) };
  if (semRecorte.length) {
    // pré-requisito, como o RECORTE_FALTANDO: reprovação (saída 2), com os avisos desta rodada
    // (a medida já ficou gravada e a próxima rodada não mede de novo)
    return { ok: false, sair: 2, codigo: 'MAO_NA_FRENTE_SEM_RECORTE', resumo: textoDoCodigo('MAO_NA_FRENTE_SEM_RECORTE'), avisos, arquivos, dados: { telas: semRecorte, medidas: resumo, videos: feitos, segundos } };
  }
  const partes = [];
  if (fazer.length) partes.push(`mãos medidas em ${fazer.length} tela(s)`);
  if (feitos.length) partes.push(`mão na frente do objeto em ${feitos.length} tela(s)`);
  const frase = partes.join('; ');
  return {
    ok: true,
    resumo: `${frase.charAt(0).toUpperCase()}${frase.slice(1)}, em ${segundos} s.`,
    avisos,
    arquivos,
    dados: { medidas: resumo, videos: feitos, segundos },
  };
}

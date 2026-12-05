// Mede as mãos quadro a quadro nas telas livres com "maos": true (o objeto da tela segue a mão).
// Usa o detector de palma e de pontos da mão do MediaPipe (kit/py/maos.py, modelos em kit/py/modelos).
// Só refaz o que está faltando ou velho; --tudo refaz todas.
import fs from 'node:fs';
import { abrirProjeto, exigirArquivo } from '../lib/projeto.mjs';
import { conferirTabela } from './telas.mjs';
import { falha, aviso } from '../lib/saida.mjs';
import { progresso } from '../lib/executar.mjs';
import { MAOS } from '../lib/regras.mjs';
import { assinaturaDoTake } from '../lib/recorte.mjs';
import { trechosDasMaos, quadrosPorTrecho, presencaDaMao, conferirMaos, lerMaos, gravarMaos, medirMaos } from '../lib/maos.mjs';

export default async function maos({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const { dados, avisos } = conferirTabela(projeto);
  const take = exigirArquivo(projeto.arq('take.mp4'));
  const trechos = trechosDasMaos(dados.telas);
  if (!trechos.length) return { ok: true, resumo: 'Nenhuma tela pede as mãos. Nada a fazer.', avisos, dados: { medidas: [] } };
  const assinatura = assinaturaDoTake(take);
  const guardado = lerMaos(projeto.pasta);
  const { faltando } = conferirMaos(guardado, assinatura, dados.telas);
  const fazer = trechos.filter((t) => opcoes.tudo || faltando.includes(t.id));
  const base = guardado.take === assinatura ? { ...(guardado.trechos || {}) } : {};
  // tela que saiu da tabela (ou deixou de pedir as mãos) sai do arquivo
  for (const id of Object.keys(base)) if (!trechos.some((t) => t.id === id)) delete base[id];
  if (!fazer.length) {
    gravarMaos(projeto.pasta, { take: assinatura, ...(guardado.modelo ? { modelo: guardado.modelo } : {}), trechos: base });
    return { ok: true, resumo: 'As mãos já estavam medidas.', avisos, arquivos: { maos: projeto.rel(MAOS.arquivo) }, dados: { medidas: [] } };
  }

  const inicio = Date.now();
  progresso(`Medindo as mãos em ${fazer.length} tela(s)...`);
  // a medida crua vai num arquivo .json à parte: o maos.py grava em <nome>.tmp e troca, então o
  // nome não pode terminar em .tmp (a troca seria do arquivo por ele mesmo)
  const temporario = projeto.arq('maos.medida.json');
  try {
    const r = await medirMaos(take, temporario, fazer);
    if (!r.medida) falha('MAOS_FALHOU', { detalhe: r.erro });
    const porTrecho = quadrosPorTrecho(r.medida.quadros, fazer);
    const resumo = [];
    for (const t of fazer) {
      const quadros = porTrecho[t.id];
      base[t.id] = { inicio: t.inicio, fim: t.fim, quadros };
      const presenca = presencaDaMao(quadros);
      resumo.push({ tela: t.id, quadros: quadros.length, presenca });
      if (presenca < MAOS.presencaMinima) avisos.push(aviso('MAO_POUCO_VISTA', { tela: t.id, presenca }));
    }
    gravarMaos(projeto.pasta, { take: assinatura, modelo: r.medida.modelo, trechos: base });
    const segundos = Math.round((Date.now() - inicio) / 1000);
    return {
      ok: true,
      resumo: `Mãos medidas em ${fazer.length} tela(s), em ${segundos} s.`,
      avisos,
      arquivos: { maos: projeto.rel(MAOS.arquivo) },
      dados: { medidas: resumo, segundos },
    };
  } finally {
    fs.rmSync(temporario, { force: true });
  }
}

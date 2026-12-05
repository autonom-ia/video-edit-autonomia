// Gesto dispara o efeito (Issue #47): mede no take o quadro de cada gesto da lista "gestos" do
// cenas.json (a mão fecha, abre, puxa, bate, estala ou aponta) e grava em gestos.json. Para cada
// gesto sai uma tira de quadros (gestos/<id>.jpg) para conferir antes de montar.
// Quando a medida não é segura (mão borrada ou fora do vídeo, gesto fraco, dois gestos parecidos no
// trecho), o gesto fica como "falhou" e o comando reprova pedindo o instante:
//   ./estudio gestos --projeto P --instante estalo=15.7[,tapa=21.35]
// Depois de olhar as tiras: ./estudio gestos --projeto P --conferido estalo,tapa (ou "todos").
// Só mede o que falta ou ficou velho; --tudo mede de novo (menos os instantes dados à mão, que
// valem até o trecho do gesto ou o take mudarem).
import fs from 'node:fs';
import path from 'node:path';
import { abrirProjeto, exigirArquivo } from '../lib/projeto.mjs';
import { conferirTabela } from './telas.mjs';
import { falha, reprovado, aviso } from '../lib/saida.mjs';
import { progresso, ultimasLinhas } from '../lib/executar.mjs';
import { ffmpeg, sondar, resumoDoVideo, filtroDoQuadroDe } from '../lib/ffmpeg.mjs';
import { GESTOS, MASTER } from '../lib/regras.mjs';
import { assinaturaDoTake } from '../lib/recorte.mjs';
import { medirMaos } from '../lib/maos.mjs';
import {
  medirGesto, chaveDoPedido, lerGestos, gravarGestos, lerMaosDosGestos, gravarMaosDosGestos, trechoMedido, lerInstantes,
  faixaDoInstante, trechosForaDoTake,
} from '../lib/gestos.mjs';

const r3 = (n) => Math.round(n * 1000) / 1000;
// Sobe quando o jeito de fazer a tira muda: a tira guardada de antes é refeita (a versão 1
// contornava 1 quadro depois do gesto em 2 de cada 3 casos; a 2 tinha quadros de 240 px e a tira
// de falha não mostrava a folga do trecho).
const VERSAO_DA_TIRA = 3;
const igual = (a, b) => Math.abs(a - b) < 1e-3;

// Tira de quadros de um gesto: GESTOS.tiraQuadros antes e depois do quadro do gesto, lado a lado,
// com o quadro do gesto contornado em laranja. Sem instante (falhou), a tira cobre o trecho dado
// (o comando passa o trecho medido, com a folga) em até GESTOS.tiraMaxQuadros quadros espaçados,
// para achar o gesto a olho. ultimo: o último quadro que o take tem (a tira não passa dele, e um
// quadro depois dele vira o último, que fica contornado).
export function quadrosDaTira({ quadro, de, ate, fps, ultimo = Infinity }) {
  if (Number.isInteger(quadro)) {
    const alvo = Math.max(0, Math.min(ultimo, quadro));
    const primeiro = Math.max(0, alvo - GESTOS.tiraQuadros);
    const lista = [];
    for (let q = primeiro; q <= Math.min(ultimo, alvo + GESTOS.tiraQuadros); q += 1) lista.push(q);
    return { lista, destaque: alvo - primeiro, passo: 1 };
  }
  const a = Math.round(de * fps);
  const b = Math.min(ultimo, Math.round(ate * fps));
  const passo = Math.max(1, Math.ceil((b - a + 1) / GESTOS.tiraMaxQuadros));
  const lista = [];
  for (let q = a; q <= b; q += passo) lista.push(q);
  return { lista, destaque: -1, passo };
}

export async function gravarTira(take, saida, tira, fps) {
  // o filtro desenha só com ffmpeg puro (sem texto, que nem todo ffmpeg traz): os segundos de cada
  // quadro vão no gestos.json (tira_segundos)
  const { lista, destaque, passo } = tira;
  // O corte começa meio quadro antes do primeiro: o ffmpeg só entrega quadros com tempo a partir
  // do -ss, e o tempo arredondado em milésimos (20,867 para o quadro 626, que está em 20,8667)
  // passaria do quadro e a tira começaria no seguinte, com o contorno 1 quadro depois do gesto.
  const inicio = Math.max(0, (lista[0] - 0.5) / fps);
  const filtros = [];
  if (passo > 1) filtros.push(`select=not(mod(n\\,${passo}))`);
  filtros.push(`scale=${GESTOS.tiraLarguraPx}:-2`);
  if (destaque >= 0) filtros.push(`drawbox=x=0:y=0:w=iw:h=ih:color=0xE64F18:t=10:enable=eq(n\\,${destaque})`);
  filtros.push(`tile=${lista.length}x1`);
  fs.mkdirSync(path.dirname(saida), { recursive: true });
  const r = await ffmpeg(['-y', '-v', 'error', '-ss', inicio.toFixed(3), '-i', take, '-vf', await filtroDoQuadroDe(take, filtros.join(',')), '-frames:v', '1', '-fps_mode', 'passthrough', '-q:v', '3', saida]);
  if (r.codigo !== 0 || !fs.existsSync(saida)) falha('FFMPEG_FALHOU', { detalhe: ultimasLinhas(r.erro, 6) });
}

// --conferido: ids separados por vírgula, ou "todos". Sem a opção, lista vazia. A opção sem valor
// (ou só vírgulas) e id fora da lista reprovam: ignorar deixaria a pessoa achando que conferiu.
export function listaDeConferidos(texto, ids) {
  if (texto === undefined) return [];
  const partes = texto === true ? [] : String(texto).split(',').map((p) => p.trim()).filter(Boolean);
  if (!partes.length) falha('GESTO_CONFERIDO_INVALIDO', { valores: [], ids, detalhe: 'faltou dizer quais gestos: --conferido <id>[,<id>] ou --conferido todos' });
  if (partes.includes('todos')) return [...ids];
  const semGesto = partes.filter((id) => !ids.includes(id));
  if (semGesto.length) falha('GESTO_CONFERIDO_INVALIDO', { valores: semGesto, ids, detalhe: 'não há gesto com esse id no roteiro' });
  return partes;
}

// A conferência de uma tira depois desta rodada. Tira refeita volta a "sem conferir" (precisa ser
// olhada de novo). A mesma tira guarda a conferência de antes (o mesmo --instante de novo, ou o
// --tudo que mediu o mesmo quadro) ou recebe a do --conferido desta rodada. Gesto que falhou não
// tem instante para conferir.
export function conferenciaDaTira({ mesmaTira, situacao, conferidoAntes, pedidoAgora }) {
  if (!mesmaTira || situacao === 'falhou') return false;
  return Boolean(conferidoAntes || pedidoAgora);
}

export default async function gestos({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const { dados, avisos } = conferirTabela(projeto);
  const pedidos = Array.isArray(dados.gestos) ? dados.gestos : [];
  if (!pedidos.length) return { ok: true, resumo: 'O roteiro não tem gestos. Nada a medir.', avisos, dados: { gestos: [] } };
  const ids = pedidos.map((g) => g.id);
  const manuais = lerInstantes(opcoes.instante);
  if (manuais.erros.length) falha('GESTO_INSTANTE_INVALIDO', { valores: manuais.erros });
  for (const id of Object.keys(manuais.valores)) if (!ids.includes(id)) falha('GESTO_INSTANTE_INVALIDO', { valores: [id], detalhe: `não há gesto "${id}" no roteiro` });
  const conferidos = listaDeConferidos(opcoes.conferido, ids);

  const take = exigirArquivo(projeto.arq('take.mp4'));
  const assinatura = assinaturaDoTake(take);
  const fps = MASTER.fps;
  const duracaoDaImagem = resumoDoVideo(await sondar(take)).duracao_imagem;
  const foraDoTake = trechosForaDoTake(pedidos, duracaoDaImagem, fps);
  if (foraDoTake.length) reprovado('GESTO_FORA_DO_TAKE', { gestos: foraDoTake, duracao_s: duracaoDaImagem });
  const ultimoQuadro = duracaoDaImagem > 0 ? Math.max(0, Math.round(duracaoDaImagem * fps) - 1) : Infinity;
  // instante dado à mão continua valendo (mesmo com --tudo) enquanto o pedido não muda
  const manualGuardado = (g, velho) => velho && velho.chave === chaveDoPedido(g) && velho.situacao === 'manual';
  const guardado = lerGestos(projeto.pasta);
  const antigos = guardado.take === assinatura ? guardado.gestos || {} : {};
  const cache = lerMaosDosGestos(projeto.pasta);
  const trechosGuardados = cache.take === assinatura ? cache.trechos || {} : {};

  // 1. a trilha das mãos de cada trecho (mede só o que falta)
  const precisaMedir = pedidos.filter((g) => {
    if (manuais.valores[g.id] !== undefined) return false;
    const velho = antigos[g.id];
    if (manualGuardado(g, velho)) return false;
    if (!opcoes.tudo && velho && velho.chave === chaveDoPedido(g) && ['medido', 'manual'].includes(velho.situacao)) return false;
    const t = trechoMedido(g);
    const c = trechosGuardados[g.id];
    return opcoes.tudo || !c || !igual(c.inicio, t.inicio) || !igual(c.fim, t.fim) || !Array.isArray(c.quadros);
  });
  const trechos = {};
  for (const id of ids) if (trechosGuardados[id]) trechos[id] = trechosGuardados[id];
  const inicio = Date.now();
  if (precisaMedir.length) {
    progresso(`Medindo as mãos em ${precisaMedir.length} gesto(s)...`);
    const temporario = projeto.arq(`${GESTOS.arquivoDasMaos}.medida.tmp`);
    try {
      const pedidosDeTrecho = precisaMedir.map((g) => ({ id: g.id, ...trechoMedido(g) }));
      const r = await medirMaos(take, temporario, pedidosDeTrecho);
      if (!r.medida) falha('MAOS_FALHOU', { detalhe: r.erro });
      for (const t of pedidosDeTrecho) {
        trechos[t.id] = { inicio: t.inicio, fim: t.fim, quadros: r.medida.quadros.filter((q) => q.t >= t.inicio - 1e-3 && q.t <= t.fim + 1e-3) };
      }
    } finally {
      fs.rmSync(temporario, { force: true });
    }
    gravarMaosDosGestos(projeto.pasta, { take: assinatura, trechos });
  }

  // 2. o instante de cada gesto
  const resultado = {};
  for (const g of pedidos) {
    const chave = chaveDoPedido(g);
    const velho = antigos[g.id];
    const base = { gesto: g.gesto, de: g.de, ate: g.ate, mao: g.mao || 'qualquer', ...(g.direcao ? { direcao: g.direcao } : {}), ...(g.ponto ? { ponto: g.ponto } : {}), chave };
    const manual = manuais.valores[g.id];
    if (manual !== undefined) {
      // a tira de quadros mostra até a folga da medida: um quadro visto nela é aceito
      const faixa = faixaDoInstante(g, duracaoDaImagem);
      if (manual < faixa.de - 1e-6 || manual > faixa.ate + 1e-6) falha('GESTO_INSTANTE_INVALIDO', { valores: [`${g.id}=${manual}`], detalhe: `fora do trecho do gesto com a folga da tira (${faixa.de} a ${faixa.ate} s)` });
      // o fim da faixa é o fim do take: a última metade de quadro arredonda para um quadro que não existe
      const quadro = Math.min(ultimoQuadro, Math.round(manual * fps));
      resultado[g.id] = { ...base, situacao: 'manual', instante: r3(quadro / fps), quadro, conferido: false };
      continue;
    }
    if (manualGuardado(g, velho) || (!opcoes.tudo && velho && velho.chave === chave && velho.situacao === 'medido')) {
      resultado[g.id] = velho;
      continue;
    }
    const r = medirGesto(trechos[g.id] ? trechos[g.id].quadros : [], g, fps);
    resultado[g.id] = r.ok
      ? { ...base, situacao: 'medido', instante: r.instante, quadro: r.quadro, mao_achada: r.mao, nota: r.nota, conferido: false }
      : { ...base, situacao: 'falhou', motivo: r.motivo, candidatos: r.candidatos, ...(r.presenca !== undefined ? { presenca: r.presenca } : {}) };
  }

  // 3. a tira de quadros de cada gesto (refeita quando o instante muda)
  progresso('Fazendo a tira de quadros de cada gesto...');
  for (const g of pedidos) {
    const r = resultado[g.id];
    const rel = `${GESTOS.pastaTiras}/${g.id}.jpg`;
    const arquivo = projeto.arq(GESTOS.pastaTiras, `${g.id}.jpg`);
    const velho = antigos[g.id];
    const mesmaTira = Boolean(velho && velho.tira === rel && velho.tira_versao === VERSAO_DA_TIRA && velho.quadro === r.quadro && velho.chave === r.chave && velho.situacao === r.situacao && fs.existsSync(arquivo));
    // a tira de falha mostra o trecho que a medida cobriu (com a folga): é onde o --instante é aceito
    const medido = trechoMedido(g);
    const tira = quadrosDaTira({ quadro: r.quadro, de: medido.inicio, ate: medido.fim, fps, ultimo: ultimoQuadro });
    // tira refeita (inclusive por mudança de versão) precisa ser olhada de novo
    if (!mesmaTira) await gravarTira(take, arquivo, tira, fps);
    r.tira = rel;
    r.tira_versao = VERSAO_DA_TIRA;
    r.tira_segundos = tira.lista.map((q) => r3(q / fps));
    // só confere a tira que já existia antes desta rodada (a que a pessoa olhou)
    r.conferido = conferenciaDaTira({ mesmaTira, situacao: r.situacao, conferidoAntes: Boolean(velho && velho.conferido), pedidoAgora: conferidos.includes(g.id) });
  }
  gravarGestos(projeto.pasta, { take: assinatura, gestos: resultado });

  const lista = pedidos.map((g) => {
    const r = resultado[g.id];
    return { id: g.id, gesto: g.gesto, situacao: r.situacao, ...(r.instante !== undefined ? { instante: r.instante, quadro: r.quadro } : {}), ...(r.motivo ? { motivo: r.motivo, candidatos: r.candidatos } : {}), tira: projeto.rel(r.tira), conferido: Boolean(r.conferido) };
  });
  const falharam = lista.filter((x) => x.situacao === 'falhou');
  if (falharam.length) reprovado('GESTO_NAO_MEDIDO', { gestos: falharam, arquivo: projeto.rel(GESTOS.arquivo) });
  const semConferir = lista.filter((x) => !x.conferido).map((x) => x.id);
  if (semConferir.length) avisos.push(aviso('GESTO_SEM_CONFERIR', { gestos: semConferir }));
  const segundos = Math.round((Date.now() - inicio) / 1000);
  return {
    ok: true,
    resumo: `${lista.length} gesto(s) com instante: ${lista.map((x) => `${x.id} ${x.instante} s`).join(', ')}.`,
    avisos,
    arquivos: { gestos: projeto.rel(GESTOS.arquivo), tiras: lista.map((x) => x.tira) },
    dados: { gestos: lista, segundos },
  };
}

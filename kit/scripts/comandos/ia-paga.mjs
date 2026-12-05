// IA paga, opcional e desligada (Issue #52): o aluno que tem conta na fal ou na ElevenLabs pode
// gerar o cenário de um lugar (imagem ou vídeo curto, sem pessoa) com a conta dele.
//
// ./estudio ia-paga estado
// ./estudio ia-paga ligar --plataforma fal|elevenlabs --resposta "<palavras do aluno>"
// ./estudio ia-paga conferir --plataforma P          (confere a chave sem gastar; usa a internet)
// ./estudio ia-paga orcar --projeto P --plataforma X --tipo imagem|video --descricao "<o lugar>" --nome oficina [--duracao 5] [--modelo id]
//     [--nao-chegou: depois de um envio incerto, quando o aluno olhou na conta e o pedido não está lá]
// ./estudio ia-paga gerar --projeto P --pedido oficina --orcamento <dados.orcamento do orcar> --resposta "<palavras do aluno sobre o custo>"
//     (o --orcamento só é pedido quando o pedido ainda vai ser enviado; para buscar um já enviado, não)
// ./estudio ia-paga desligar --plataforma X | --todas
// ./estudio ia-paga esquecer-chave --plataforma X
//
// Nada aqui imprime a chave. O orcar não usa a internet; só o gerar e o conferir usam, e o gerar só
// depois do OK do aluno ao custo daquele pedido.
import fs from 'node:fs';
import path from 'node:path';
import { abrirProjeto } from '../lib/projeto.mjs';
import { exigir } from '../lib/args.mjs';
import { falha, aviso } from '../lib/saida.mjs';
import { abrir } from '../lib/abrir.mjs';
import { relativoARaiz, PASTAS, nomeDeProjetoValido } from '../lib/caminhos.mjs';
import { PLATAFORMAS, plataforma, modelosDa, idsDasPlataformas, PRECOS_CONFERIDOS_EM } from '../lib/ia-paga/catalogo.mjs';
import { PASTA_PADRAO, lerConfig, estaLigada, ligar, desligar, situacaoDaChave, prepararArquivoDaChave, esquecerChave } from '../lib/ia-paga/chave.mjs';
import { orcar, gerar, conferirChave, pedidosPendentes, nomeValidoDoPedido, PASTA_DOS_PEDIDOS } from '../lib/ia-paga/conector.mjs';

export const ACOES = Object.freeze(['estado', 'ligar', 'conferir', 'orcar', 'gerar', 'desligar', 'esquecer-chave']);

function qualPlataforma(opcoes) {
  const id = exigir(opcoes, 'plataforma');
  if (!plataforma(id)) falha('ARGUMENTO_INVALIDO', { argumento: '--plataforma', valor: id, opcoes: idsDasPlataformas() });
  return id;
}

function resumoDaPlataforma(pasta, config, id) {
  const p = PLATAFORMAS[id];
  const chave = situacaoDaChave(pasta, id);
  return {
    id,
    nome: p.nome,
    ligada: estaLigada(config, id),
    tem_chave: chave === 'tem',
    chave,
    cobranca: p.cobranca,
    onde_pegar_a_chave: p.onde_pegar_a_chave,
    modelos: modelosDa(id),
  };
}

function estado(pasta) {
  const config = lerConfig(pasta);
  const lista = idsDasPlataformas().map((id) => resumoDaPlataforma(pasta, config, id));
  const ligadas = lista.filter((p) => p.ligada).map((p) => p.nome);
  const avisos = lista.filter((p) => p.chave === 'ilegivel').map((p) => aviso('IA_PAGA_CHAVE_ILEGIVEL', { plataforma: p.id }));
  return {
    ok: true,
    resumo: ligadas.length ? `IA paga ligada: ${ligadas.join(', ')}.` : 'IA paga desligada (o padrão). O estúdio faz tudo sem ela.',
    avisos,
    dados: { plataformas: lista, precos_conferidos_em: PRECOS_CONFERIDOS_EM },
  };
}

function exigirResposta(opcoes, contexto) {
  const r = opcoes.resposta;
  const texto = typeof r === 'string' ? r.trim() : '';
  if (!texto) falha('IA_PAGA_SEM_RESPOSTA', contexto);
  return texto;
}

function acaoLigar(pasta, opcoes) {
  const id = qualPlataforma(opcoes);
  const resposta = exigirResposta(opcoes, { plataforma: id });
  ligar(pasta, id, resposta);
  const arquivo = prepararArquivoDaChave(pasta, id);
  const situacao = situacaoDaChave(pasta, id);
  const chave = situacao === 'tem';
  const avisos = [];
  let aberto = false;
  if (situacao === 'ilegivel') {
    // Uma pasta (ou um arquivo sem permissão) no lugar do arquivo da chave: abrir não ajudaria.
    avisos.push(aviso('IA_PAGA_CHAVE_ILEGIVEL', { plataforma: id }));
  } else if (!chave) {
    aberto = abrir(arquivo);
    avisos.push(aviso('IA_PAGA_COLE_A_CHAVE', { plataforma: PLATAFORMAS[id].nome, onde_pegar_a_chave: PLATAFORMAS[id].onde_pegar_a_chave, arquivo_aberto: aberto }));
  }
  return {
    ok: true,
    resumo: chave ? `IA paga ligada na ${PLATAFORMAS[id].nome}, com a chave no computador.` : `IA paga ligada na ${PLATAFORMAS[id].nome}. Falta a chave.`,
    arquivos: { chave: relativoARaiz(arquivo) },
    avisos,
    dados: { plataforma: id, tem_chave: chave, arquivo_aberto: aberto },
  };
}

// Desligar e esquecer a chave sempre fazem o que o aluno pediu. Se havia cenário já pago que ainda
// não baixou, o aviso diz qual é: para buscar, ele liga de novo e roda o gerar (não cobra outra vez).
function avisosDePendentes(ids, pastaProjetos) {
  const pendentes = ids.flatMap((id) => pedidosPendentes(pastaProjetos, id).map((p) => ({ ...p, plataforma: id })));
  return pendentes.length ? [aviso('IA_PAGA_PEDIDO_PENDENTE', { pendentes })] : [];
}

function acaoDesligar(pasta, opcoes, pastaProjetos) {
  const ids = opcoes.todas === true ? idsDasPlataformas() : [qualPlataforma(opcoes)];
  for (const id of ids) desligar(pasta, id);
  return { ok: true, resumo: `IA paga desligada: ${ids.map((id) => PLATAFORMAS[id].nome).join(', ')}.`, avisos: avisosDePendentes(ids, pastaProjetos), dados: { desligadas: ids } };
}

function acaoEsquecer(pasta, opcoes, pastaProjetos) {
  const id = qualPlataforma(opcoes);
  desligar(pasta, id);
  const havia = esquecerChave(pasta, id);
  return {
    ok: true,
    resumo: havia ? `A chave da ${PLATAFORMAS[id].nome} foi apagada deste computador.` : `Não havia chave da ${PLATAFORMAS[id].nome} neste computador.`,
    avisos: avisosDePendentes([id], pastaProjetos),
    dados: { plataforma: id, apagada: havia },
  };
}

// Com tudo desligado, o gerar para antes de abrir o projeto. Se o pedido existe e já foi pago,
// o erro diz isso (só lê o arquivo do pedido, sem abrir nada além).
function pedidoJaPago(opcoes, pastaProjetos) {
  const projeto = typeof opcoes.projeto === 'string' ? opcoes.projeto : '';
  const nome = nomeValidoDoPedido(opcoes.pedido);
  if (!nomeDeProjetoValido(projeto) || !nome) return false;
  if (!fs.existsSync(path.join(pastaProjetos, projeto, PASTA_DOS_PEDIDOS, `${nome}.json`))) return false;
  return idsDasPlataformas().some((id) => pedidosPendentes(pastaProjetos, id).some((p) => p.projeto === projeto && p.pedido === nome && p.estado === 'enviado'));
}

async function acaoConferir(pasta, opcoes, deps) {
  const id = qualPlataforma(opcoes);
  const r = await conferirChave({ pasta, idPlataforma: id }, deps);
  return { ok: true, resumo: `A chave da ${PLATAFORMAS[id].nome} funciona. Nada foi cobrado.`, dados: { plataforma: id, ...r } };
}

function acaoOrcar(pasta, opcoes) {
  const projeto = abrirProjeto(opcoes);
  const pedido = orcar(projeto, {
    pasta,
    idPlataforma: qualPlataforma(opcoes),
    tipo: exigir(opcoes, 'tipo'),
    idModelo: opcoes.modelo === true ? undefined : opcoes.modelo,
    descricao: exigir(opcoes, 'descricao'),
    duracao: opcoes.duracao,
    nome: exigir(opcoes, 'nome'),
    naoChegou: opcoes['nao-chegou'] === true,
  });
  const p = PLATAFORMAS[pedido.plataforma];
  return {
    ok: true,
    resumo: `Orçamento do cenário "${pedido.nome}" na ${p.nome}: ${pedido.custo.texto}. Nada foi enviado.`,
    arquivos: { pedido: projeto.rel('ia-paga', `${pedido.nome}.json`) },
    dados: {
      pedido: pedido.nome,
      orcamento: pedido.orcamento,
      plataforma: p.nome,
      tipo: pedido.tipo,
      modelo: pedido.modelo,
      duracao_s: pedido.duracao,
      custo: pedido.custo,
      o_que_sai: pedido.o_que_sai,
      texto_enviado: pedido.texto_enviado,
      vale_ate: pedido.vale_ate,
    },
  };
}

async function acaoGerar(pasta, opcoes, deps, pastaProjetos) {
  // Desligada em tudo: para antes de abrir qualquer coisa.
  const config = lerConfig(pasta);
  if (!idsDasPlataformas().some((id) => estaLigada(config, id))) falha('IA_PAGA_DESLIGADA', { ja_pago: pedidoJaPago(opcoes, pastaProjetos) });
  const projeto = abrirProjeto(opcoes);
  const orcamento = typeof opcoes.orcamento === 'string' ? opcoes.orcamento : undefined;
  const pedido = await gerar(projeto, { pasta, nome: exigir(opcoes, 'pedido'), resposta: opcoes.resposta, orcamento }, deps);
  const arquivos = Object.fromEntries(Object.entries(pedido.arquivo).map(([k, v]) => [k, projeto.rel(...v.split('/'))]));
  return {
    ok: true,
    resumo: `Cenário pronto: ${pedido.arquivo.imagem}${pedido.arquivo.video ? ` e ${pedido.arquivo.video}` : ''}.`,
    arquivos,
    dados: {
      pedido: pedido.nome,
      plataforma: PLATAFORMAS[pedido.plataforma].nome,
      custo: pedido.custo,
      arquivo: pedido.arquivo,
      como_usar: `tela livre com "camada": "atras" e a imagem assets/${pedido.arquivo.imagem} cobrindo o quadro (guias/tela-livre.md)`,
    },
  };
}

// deps: { pasta, pastaProjetos, fetchar, esperar, prepararVideo, agora } para os testes trocarem a
// internet e as pastas.
export default async function iaPaga({ posicionais = [], opcoes = {} }, deps = {}) {
  const acao = posicionais[0];
  if (!ACOES.includes(acao)) falha('ARGUMENTO_INVALIDO', { argumento: 'ação', valor: String(acao || ''), opcoes: ACOES });
  const pasta = deps.pasta || PASTA_PADRAO;
  const pastaProjetos = deps.pastaProjetos || PASTAS.projetos;
  if (acao === 'estado') return estado(pasta);
  if (acao === 'ligar') return acaoLigar(pasta, opcoes);
  if (acao === 'desligar') return acaoDesligar(pasta, opcoes, pastaProjetos);
  if (acao === 'esquecer-chave') return acaoEsquecer(pasta, opcoes, pastaProjetos);
  if (acao === 'conferir') return acaoConferir(pasta, opcoes, deps);
  if (acao === 'orcar') return acaoOrcar(pasta, opcoes);
  return acaoGerar(pasta, opcoes, deps, pastaProjetos);
}

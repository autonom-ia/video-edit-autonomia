// Recorta a pessoa do fundo nas cenas cujo efeito pede recorte (capa de revista, papel, fundo verde...).
// Usa o "remove-background" do HyperFrames (modelo u2net_human_seg, Apache-2.0). Na primeira vez ele
// baixa o modelo (~170 MB). Só refaz o que está faltando ou velho; --tudo refaz todos.
// --cenas c03,c05 recorta também essas cenas, mesmo sem efeito (para testar um efeito antes de escolher).
//
// --motor mac, no Mac com as ferramentas da Apple, usa outro recorte (lib/recorte-mac.mjs, issue #49):
// a máscara de pessoa do próprio macOS, firmada no tempo e com a borda limpa, sem baixar nada. É
// opção, não o padrão (orelha e cabelo ainda piscam mais que no de sempre); a escolha fica guardada
// no manifesto até --motor padrao. --tronco 12.3-13,20-21.5 (segundos do take) conserta a camiseta
// só nesses trechos, no recorte do Mac, quando a máscara falhou no meio do corpo por alguns quadros.
//
// Por que em duas resoluções: o modelo custa por pixel e leva ~30 s só para carregar. Então todas as
// cenas viram um vídeo só, em 540x960, recortado de uma vez; a máscara volta ampliada para 1080x1920
// e é aplicada no take original. A borda fica igual à do recorte em 1080p, em uma fração do tempo.
import fs from 'node:fs';
import path from 'node:path';
import { abrirProjeto, exigirArquivo } from '../lib/projeto.mjs';
import { conferirTabela } from './telas.mjs';
import { ffmpegOk, ffmpegBin, sondar, contarQuadros, resumoDoVideo, filtroDoQuadroDe } from '../lib/ffmpeg.mjs';
import { hyperframes } from '../lib/hyperframes.mjs';
import { falha, aviso } from '../lib/saida.mjs';
import { progresso, ultimasLinhas } from '../lib/executar.mjs';
import { escreverJson, lerJson } from '../lib/json.mjs';
import { RECORTE, RECORTE_MAC, MASTER } from '../lib/regras.mjs';
import { MOTORES, motorDoProjeto, escolherMotor, pedidoQueVale, macIndisponivel, motorParaGuardar, pastaDasFerramentas, prepararPrograma, versaoDoPrograma, lerTrechosDoTronco, troncoDaCena, troncoForaDasCenas, relatoDoTronco, jeitoMudou, passoDaPlaca, placaServe, reduzirAlfa, argumentosDeLeitura, argumentosDeGravacao, encadear, erroDaFila } from '../lib/recorte-mac.mjs';
import { cenaForaDoTake, cenasSoParaMedir, trechosDoRecorte, conferirRecortes, assinaturaDoTake, arquivosDoTrecho, lerManifesto, MANIFESTO, AMOSTRA_ALFA, filtroDaTira, tiraDoTrecho, pessoaNoAlfa, pessoaComTrilha, PASSO_DA_TRILHA, PESSOA_PADRAO } from '../lib/recorte.mjs';

// A pessoa a cada PASSO_DA_TRILHA quadros (0,5 s), para efeitos que acompanham a cabeça.
async function medirTrilha(video, temp, id) {
  const bruto = path.join(temp, `${id}-trilha.raw`);
  const { largura, altura } = AMOSTRA_ALFA;
  await ffmpegOk(['-y', '-c:v', 'libvpx-vp9', '-i', video, '-vf', `select=not(mod(n\\,${PASSO_DA_TRILHA})),alphaextract,scale=${largura}:${altura}`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', bruto]);
  const bytes = fs.readFileSync(bruto);
  fs.rmSync(bruto, { force: true });
  return pessoaComTrilha(bytes, MASTER.fps);
}

const { largura: LARGURA, altura: ALTURA } = MASTER;

// Lê o canal de transparência de um quadro (decodificador libvpx: o nativo descarta o alfa).
// Quadro sem ninguém: lugar típico com "medida": false (o montar avisa).
async function medirPessoa(video, temp, id, quadro = 0) {
  const bruto = path.join(temp, `${id}-alfa.raw`);
  const { largura, altura } = AMOSTRA_ALFA;
  await ffmpegOk(['-y', '-c:v', 'libvpx-vp9', '-i', video, '-vf', `trim=start_frame=${quadro}:end_frame=${quadro + 1},alphaextract,scale=${largura}:${altura}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', bruto]);
  const alfa = fs.readFileSync(bruto);
  fs.rmSync(bruto, { force: true });
  const achada = pessoaNoAlfa(alfa);
  return achada ? { ...achada, medida: true } : { ...PESSOA_PADRAO, medida: false };
}

// Corta o trecho do take no quadro exato, sem som. Devolve os quadros que saíram de verdade: se o
// pedaço vier menor que o pedido, a máscara das cenas seguintes sairia fora do tempo, então reprova.
async function cortarPedaco(take, trecho, destino, escala) {
  const quadros = Math.round((trecho.fim - trecho.inicio) * MASTER.fps);
  const filtro = escala ? [`fps=${MASTER.fps}`, `scale=${escala}`].join(',') : `fps=${MASTER.fps}`;
  await ffmpegOk(['-y', '-ss', String(trecho.inicio), '-i', take, '-frames:v', String(quadros), '-an', '-vf', filtro, '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', destino]);
  const saiu = await contarQuadros(destino);
  if (saiu !== quadros) falha('RECORTE_DESALINHADO', { detalhe: `cena ${trecho.id}: ${saiu} quadros, esperado ${quadros}` });
  return quadros;
}

// Grava num arquivo ao lado e só troca o definitivo quando o ffmpeg termina: arquivo pela metade
// nunca fica com o nome de pronto.
async function gravarNoLugar(destino, gravar) {
  const parcial = `${destino}.parcial${path.extname(destino)}`;
  try {
    await gravar(parcial);
    fs.renameSync(parcial, destino);
  } finally {
    fs.rmSync(parcial, { force: true });
  }
}

// Depois do vídeo recortado: a foto do primeiro quadro, o fundo vazado e a pessoa medida no tempo.
async function fecharTrecho(p, arq, temp, avisos) {
  await gravarNoLugar(arq.foto, async (saida) => ffmpegOk(['-y', '-i', p.grande, '-frames:v', '1', '-vf', await filtroDoQuadroDe(p.grande), saida]));
  // o primeiro quadro com a pessoa vazada (transparente), um pouco alargada para não sobrar borda
  await gravarNoLugar(arq.fundo, (saida) => ffmpegOk(['-y', '-i', arq.foto, '-c:v', 'libvpx-vp9', '-i', arq.video, '-filter_complex', '[1:v]trim=end_frame=1,alphaextract,dilation,dilation,dilation,negate[a];[0:v][a]alphamerge', '-frames:v', '1', saida]));
  const pessoa = await medirTrilha(arq.video, temp, p.id);
  await gravarTira(arq.video, p.id, pessoa, p.ate - p.de, avisos);
  return pessoa;
}

// A tira de perto (orelha, cabelo, camiseta) que a régua do revisor confere. É um extra: se o ffmpeg
// falhar só nela, a cena continua pronta e vem um aviso (a tira velha sai antes, para nunca sobrar
// a de outro recorte).
async function gravarTira(video, id, pessoa, quadros, avisos) {
  const destino = tiraDoTrecho(path.dirname(video), id);
  fs.rmSync(destino, { force: true });
  const tira = filtroDaTira(pessoa, quadros);
  try {
    await gravarNoLugar(destino, (saida) => ffmpegOk(['-y', '-c:v', 'libvpx-vp9', '-i', video, '-filter_complex', tira.filtro, '-frames:v', '1', '-q:v', '3', saida]));
  } catch (erro) {
    avisos.push(aviso('RECORTE_TIRA_FALHOU', { cena: id, detalhe: (erro && erro.dados && erro.dados.detalhe) || String(erro && erro.message) }));
  }
}

// Fundo real do take (câmera parada): a mediana das amostras em que a pessoa não está nem perto.
// Feito uma vez por take e por versão do programa; fica em recorte/placa.bgr e recorte/placa.json.
async function prepararPlaca({ take, pasta, assinatura, programa, versao, duracaoDoTake }) {
  const json = path.join(pasta, 'placa.json');
  const bgr = path.join(pasta, 'placa.bgr');
  const anotada = lerJson(json, null);
  if (anotada && anotada.take === assinatura && anotada.versao === versao && fs.existsSync(bgr)) return anotada;
  const largura = MASTER.largura / 2;
  const altura = MASTER.altura / 2;
  const passo = passoDaPlaca(Math.round(duracaoDoTake * MASTER.fps));
  const parcial = `${bgr}.parcial`;
  progresso('Olhando o fundo do take inteiro (uma vez por vídeo)...');
  const r = await encadear([
    { nome: 'ffmpeg (amostras)', comando: ffmpegBin(), argumentos: ['-hide_banner', '-nostdin', '-v', 'error', '-i', take, '-an', '-vf', `select=not(mod(n\\,${passo})),scale=${largura}:${altura}:flags=area`, '-fps_mode', 'passthrough', '-pix_fmt', 'bgra', '-f', 'rawvideo', '-'] },
    { nome: 'fundo do Mac', comando: programa, argumentos: ['placa', String(largura), String(altura), parcial], guardar: true },
  ]);
  // o fundo real é um extra: se falhar, o recorte segue sem ele (quem chama avisa)
  if (!r.ok || !fs.existsSync(parcial)) {
    fs.rmSync(parcial, { force: true });
    return { erro: erroDaFila(r) };
  }
  const linhas = r.saida.toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  let medida;
  try {
    medida = JSON.parse(linhas[linhas.length - 1]);
  } catch {
    fs.rmSync(parcial, { force: true });
    return { erro: 'o fundo do Mac não devolveu a medida' };
  }
  fs.renameSync(parcial, bgr);
  const placa = { take: assinatura, versao, largura, altura, ...medida };
  escreverJson(json, placa);
  return placa;
}

// Recorte de uma cena no Mac: take -> programa -> WebM, sem arquivo cru no meio.
// Com tronco, lê mais quadros em volta da cena, para o conserto valer também nas pontas dela.
// Devolve o relato do conserto do tronco ({ pedidos, consertados }) ou null.
async function recortarCenaNoMac({ take, p, arq, programa, placa, tronco }) {
  const quadros = p.ate - p.de;
  const contexto = tronco ? RECORTE_MAC.contextoTronco : RECORTE_MAC.contexto;
  const antes = Math.min(contexto, Math.round(p.inicio * MASTER.fps));
  const argumentos = ['firme', String(MASTER.largura), String(MASTER.altura), String(antes), String(quadros)];
  if (placa) argumentos.push('--placa', placa.arquivo, String(placa.largura), String(placa.altura));
  if (tronco) argumentos.push('--tronco', tronco);
  let relato = null;
  await gravarNoLugar(arq.video, async (saida) => {
    const r = await encadear([
      { nome: 'ffmpeg (leitura)', comando: ffmpegBin(), argumentos: argumentosDeLeitura(take, { inicio: p.inicio, quadros, antes, depois: contexto }) },
      { nome: 'recorte do Mac', comando: programa, argumentos },
      { nome: 'ffmpeg (gravação)', comando: ffmpegBin(), argumentos: argumentosDeGravacao(saida, quadros, RECORTE.crf) },
    ]);
    if (!r.ok) falha('RECORTE_FALHOU', { detalhe: erroDaFila(r) });
    const saiu = await contarQuadros(saida);
    if (saiu !== quadros) falha('RECORTE_DESALINHADO', { detalhe: `cena ${p.id}: ${saiu} quadros, esperado ${quadros}` });
    relato = relatoDoTronco(r.etapas[1].erro);
  });
  return relato;
}

// Só a posição da pessoa num quadro, com a máscara do Mac (cena com efeito que não recorta).
async function medirPessoaNoMac({ take, inicio, programa }) {
  const r = await encadear([
    { nome: 'ffmpeg (leitura)', comando: ffmpegBin(), argumentos: argumentosDeLeitura(take, { inicio, quadros: 1, antes: 0, depois: 0 }) },
    { nome: 'máscara do Mac', comando: programa, argumentos: ['mascara', String(MASTER.largura), String(MASTER.altura)], guardar: true },
  ]);
  if (!r.ok || r.saida.length < MASTER.largura * MASTER.altura) falha('RECORTE_FALHOU', { detalhe: erroDaFila(r) });
  const achada = pessoaNoAlfa(reduzirAlfa(r.saida, MASTER.largura, MASTER.altura, AMOSTRA_ALFA.escala));
  return achada ? { ...achada, medida: true } : { ...PESSOA_PADRAO, medida: false };
}

// O recorte do Mac: fundo real (uma vez por take), cada cena pelo programa e as medidas.
async function recortarNoMac({ take, fazer, medir, pasta, temp, assinatura, programa, duracaoDoTake, troncos, avisos, manifesto: inicial }) {
  let manifesto = inicial;
  const placa = fazer.length ? await prepararPlaca({ take, pasta, assinatura, programa: programa.programa, versao: programa.versao, duracaoDoTake }) : null;
  if (placa && placa.erro) avisos.push(aviso('RECORTE_FUNDO_FALHOU', { detalhe: placa.erro }));
  const serve = placaServe(placa);
  if (placa && !placa.erro && !serve) avisos.push(aviso('RECORTE_CAMERA_MEXEU', { desvio: placa.desvio, desconhecido: placa.desconhecido }));
  const fundo = serve ? { arquivo: path.join(pasta, 'placa.bgr'), largura: placa.largura, altura: placa.altura } : null;
  for (const t of fazer) {
    const de = Math.round(t.inicio * MASTER.fps);
    const p = { ...t, grande: path.join(temp, `${t.id}.mp4`), de, ate: de + Math.round((t.fim - t.inicio) * MASTER.fps) };
    progresso(`Recortando a cena ${p.id} com o recorte do Mac (${Math.round(t.fim - t.inicio)} s; leva alguns minutos)...`);
    const arq = arquivosDoTrecho(pasta, p.id);
    manifesto = { ...manifesto, trechos: Object.fromEntries(Object.entries(manifesto.trechos).filter(([id]) => id !== p.id)) };
    escreverJson(path.join(pasta, MANIFESTO), manifesto);
    await cortarPedaco(take, t, p.grande, null);
    const doTronco = troncos[t.id] || '';
    const relato = await recortarCenaNoMac({ take, p, arq, programa: programa.programa, placa: fundo, tronco: doTronco });
    // o conserto pedido que não mudou nenhum quadro (furo longo demais, nada a tapar): fica anotado
    // (rodar de novo daria o mesmo), mas o aviso impede dizer ao aluno que consertou
    if (doTronco && (!relato || relato.consertados === 0)) avisos.push(aviso('RECORTE_TRONCO_SEM_CONSERTO', { cena: p.id, tronco: doTronco, quadros: relato ? relato.pedidos : null }));
    const pessoa = await fecharTrecho(p, arq, temp, avisos);
    const conserto = doTronco ? { tronco: doTronco, troncoConsertados: relato ? relato.consertados : 0 } : {};
    manifesto = { ...manifesto, trechos: { ...manifesto.trechos, [p.id]: { inicio: p.inicio, fim: p.fim, pessoa, motor: 'mac', versao: programa.versao, ...conserto } } };
    escreverJson(path.join(pasta, MANIFESTO), manifesto);
  }
  for (const m of medir) {
    const pessoa = await medirPessoaNoMac({ take, inicio: m.inicio, programa: programa.programa });
    manifesto = { ...manifesto, pessoas: { ...manifesto.pessoas, [m.id]: { inicio: m.inicio, pessoa } } };
  }
  escreverJson(path.join(pasta, MANIFESTO), manifesto);
  return manifesto;
}

// O recorte de sempre (HyperFrames): todas as cenas num vídeo só, em 540x960, para o modelo
// carregar uma vez; a máscara volta ampliada e é aplicada no take.
async function recortarComHyperframes({ take, fazer, medir, pasta, temp, avisos, manifesto: inicial }) {
  let manifesto = inicial;
  progresso(`Preparando ${fazer.length} cena(s) para o recorte...`);
  const pedacos = [];
  let quadro = 0;
  for (const t of fazer) {
    const grande = path.join(temp, `${t.id}.mp4`);
    const pequeno = path.join(temp, `${t.id}-540.mp4`);
    const quadros = await cortarPedaco(take, t, grande, null);
    await cortarPedaco(take, t, pequeno, `${LARGURA / 2}:${ALTURA / 2}`);
    pedacos.push({ ...t, grande, pequeno, de: quadro, ate: quadro + quadros });
    quadro += quadros;
  }
  const soMedir = [];
  for (const t of medir) {
    const pequeno = path.join(temp, `${t.id}-medir.mp4`);
    await cortarPedaco(take, { ...t, fim: t.inicio + 1 / MASTER.fps }, pequeno, `${LARGURA / 2}:${ALTURA / 2}`);
    soMedir.push({ ...t, pequeno, de: quadro });
    quadro += 1;
  }
  // um vídeo só com todas as cenas, para o modelo carregar uma vez
  const lista = path.join(temp, 'lista.txt');
  fs.writeFileSync(lista, [...pedacos, ...soMedir].map((p) => `file '${path.basename(p.pequeno)}'`).join('\n'));
  const junto = path.join(temp, 'junto.mp4');
  // Reprocessa em vez de copiar: colar os pedaços deixa o tempo entre quadros irregular, e o modelo
  // reamostra pelo tempo (devolvia quadros a mais e a máscara saía fora do tempo). Aqui cada quadro
  // ganha o tempo n/30 exato, então a máscara tem um quadro para cada quadro dos pedaços.
  await ffmpegOk(['-y', '-f', 'concat', '-safe', '0', '-i', lista, '-vf', `setpts=N/(${MASTER.fps}*TB)`, '-fps_mode', 'cfr', '-r', String(MASTER.fps), '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-an', junto]);
  const noJunto = await contarQuadros(junto);
  if (noJunto !== quadro) falha('RECORTE_DESALINHADO', { detalhe: `o vídeo de trabalho tem ${noJunto} quadros, esperado ${quadro}` });
  progresso(`Recortando a pessoa (${Math.round(quadro / MASTER.fps)} s de vídeo; leva alguns minutos)...`);
  const mascara = path.join(temp, 'junto.webm');
  const r = await hyperframes(['remove-background', junto, '-o', mascara, '--quality', 'fast'], { timeoutMs: 2 * 60 * 60 * 1000 });
  if (r.codigo !== 0 || !fs.existsSync(mascara)) falha('RECORTE_FALHOU', { detalhe: ultimasLinhas(`${r.saida}\n${r.erro}`, 8) });
  const naMascara = await contarQuadros(mascara);
  if (naMascara !== quadro) falha('RECORTE_DESALINHADO', { detalhe: `a máscara tem ${naMascara} quadros, esperado ${quadro}` });

  for (const p of pedacos) {
    progresso(`Aplicando o recorte na cena ${p.id}...`);
    const arq = arquivosDoTrecho(pasta, p.id);
    // antes de sobrescrever, a cena sai do manifesto: se parar no meio, ela fica "faltando", nunca "pronta"
    manifesto = { ...manifesto, trechos: Object.fromEntries(Object.entries(manifesto.trechos).filter(([id]) => id !== p.id)) };
    escreverJson(path.join(pasta, MANIFESTO), manifesto);
    const filtro = `[1:v]trim=start_frame=${p.de}:end_frame=${p.ate},setpts=PTS-STARTPTS,alphaextract,scale=${LARGURA}:${ALTURA}:flags=bicubic[a];[0:v][a]alphamerge,format=yuva420p`;
    await gravarNoLugar(arq.video, (saida) => ffmpegOk(['-y', '-i', p.grande, '-c:v', 'libvpx-vp9', '-i', mascara, '-filter_complex', filtro, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-crf', String(RECORTE.crf), '-b:v', '0', '-an', saida]));
    const pessoa = await fecharTrecho(p, arq, temp, avisos);
    manifesto = { ...manifesto, trechos: { ...manifesto.trechos, [p.id]: { inicio: p.inicio, fim: p.fim, pessoa, motor: 'padrao' } } };
    escreverJson(path.join(pasta, MANIFESTO), manifesto);
  }
  for (const m of soMedir) {
    const pessoa = await medirPessoa(mascara, temp, m.id, m.de);
    manifesto = { ...manifesto, pessoas: { ...manifesto.pessoas, [m.id]: { inicio: m.inicio, pessoa } } };
  }
  escreverJson(path.join(pasta, MANIFESTO), manifesto);
  return manifesto;
}

export default async function recortar({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const { dados, avisos } = conferirTabela(projeto);
  const take = exigirArquivo(projeto.arq('take.mp4'));
  const pasta = projeto.arq(RECORTE.pasta);
  const extras = typeof opcoes.cenas === 'string' ? opcoes.cenas.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const desconhecidas = extras.filter((id) => !dados.cenas.some((c) => c.id === id));
  if (desconhecidas.length) falha('ARGUMENTO_INVALIDO', { argumento: '--cenas', valor: desconhecidas.join(','), opcoes: dados.cenas.map((c) => c.id) });
  const pedido = typeof opcoes.motor === 'string' ? opcoes.motor.trim() : '';
  if (opcoes.motor !== undefined && !MOTORES.includes(pedido)) falha('ARGUMENTO_INVALIDO', { argumento: '--motor', valor: String(opcoes.motor), opcoes: MOTORES });
  const tronco = lerTrechosDoTronco(opcoes.tronco);
  if (tronco === null) falha('ARGUMENTO_INVALIDO', { argumento: '--tronco', valor: String(opcoes.tronco), opcoes: ['12.3-13,20-21.5 (segundos do take)'] });
  // A imagem do take acaba no último quadro, uns centésimos antes do som (Issues #37 e #51): é até ela
  // que há quadros para cortar, e é contra ela que cena e tela são conferidas. O montar e o alinhar
  // usam a mesma, então os três chegam ao mesmo último quadro.
  const duracaoDaImagem = resumoDoVideo(await sondar(take)).duracao_imagem;
  if (!Number.isFinite(duracaoDaImagem) || duracaoDaImagem <= 0) falha('VIDEO_NAO_LIDO', { detalhe: 'o take não informa a duração' });
  const trechos = trechosDoRecorte(dados.cenas, extras, dados.telas, duracaoDaImagem);
  const fora = cenaForaDoTake(dados.cenas, extras, duracaoDaImagem);
  if (fora) falha('EFEITO_FORA_DO_TAKE', fora);
  // trecho que começa depois do último quadro do take: não há o que recortar
  const vazio = trechos.find((t) => t.fim <= t.inicio);
  if (vazio) {
    const tela = (dados.telas || []).find((t) => t.id === vazio.id);
    if (tela) falha('TELA_FORA_DO_TAKE', { tela: vazio.id, entra: tela.entra, duracao_do_take: duracaoDaImagem });
    falha('EFEITO_FORA_DO_TAKE', { cena: vazio.id, inicio: vazio.inicio, duracao_do_take: duracaoDaImagem });
  }
  // efeito sem recorte também precisa da cabeça medida: só não há nada a fazer sem cena com efeito
  if (!trechos.length && !cenasSoParaMedir(dados.cenas, trechos).length) return { ok: true, resumo: 'Nenhuma cena tem efeito nem tela atrás da pessoa. Nada a fazer.', avisos, dados: { recortados: [], prontos: [] } };
  fs.mkdirSync(pasta, { recursive: true });
  const assinatura = assinaturaDoTake(take);
  const { faltando } = conferirRecortes(projeto.pasta, dados.cenas, assinatura, dados.telas, duracaoDaImagem);
  const anotados = lerManifesto(pasta);
  // Qual recorte: o de sempre, a não ser que o projeto tenha escolhido o do Mac (--motor mac agora ou
  // antes) e ele dê aqui. A compilação só acontece se houver o que fazer.
  const escolha = motorDoProjeto({ pedido, guardado: anotados.motor });
  const ferramentas = process.platform === 'darwin' && escolha === 'mac' ? await pastaDasFerramentas() : '';
  let { motor, motivo } = escolherMotor({ plataforma: process.platform, escolha, temFerramentas: Boolean(ferramentas) });
  const versao = motor === 'mac' ? versaoDoPrograma() : '';
  const daRodada = anotados.take === assinatura ? anotados.trechos || {} : {};
  // o conserto do tronco de cada cena: o pedido agora ou, sem --tronco, o que ela já tinha
  const troncos = Object.fromEntries(trechos.map((t) => [t.id, troncoDaCena(opcoes.tronco === undefined ? null : tronco, t, daRodada[t.id])]));
  const prontoNo = (t, m, p) => Boolean(daRodada[t.id]) && Math.abs(daRodada[t.id].inicio - t.inicio) < 1e-3 && Math.abs(daRodada[t.id].fim - t.fim) < 1e-3 && fs.existsSync(arquivosDoTrecho(pasta, t.id).video)
    && !jeitoMudou({ anotado: daRodada[t.id], motor: m, pedido: p, versao, tronco: troncos[t.id] });
  // o pedido de Mac que não deu (fora do Mac, sem as ferramentas) não vira pedido de refazer no de
  // sempre: o recorte do Mac já feito continua valendo
  const aFazer = (m) => trechos.filter((t) => opcoes.tudo || faltando.includes(t.id) || !prontoNo(t, m, pedidoQueVale({ pedido, motor: m })));
  let fazer = aFazer(motor);
  // Efeito sem recorte também mira no rosto: mede a pessoa num quadro só, na mesma carga do modelo.
  const medidas = anotados.take === assinatura ? anotados.pessoas || {} : {};
  const medir = cenasSoParaMedir(dados.cenas, trechos).filter((t) => opcoes.tudo || !medidas[t.id] || Math.abs(medidas[t.id].inicio - t.inicio) > 1e-3);
  let programa = null;
  if (motor === 'mac' && (fazer.length || medir.length)) {
    // pedir --motor mac tenta compilar de novo, mesmo com uma falha guardada
    programa = await prepararPrograma(versao, { forcar: pedido === 'mac', ferramentas });
    if (programa.erro) {
      avisos.push(aviso('RECORTE_MAC_INDISPONIVEL', { motivo: 'nao_compilou', detalhe: programa.erro }));
      motor = 'padrao';
      // o que ficou velho só por causa do motor do Mac continua valendo no de sempre, e o recorte do Mac
      // já feito também: o pedido de Mac não vira pedido de refazer no de sempre
      fazer = aFazer(motor);
    }
  }
  // o projeto quer o Mac e ele não está aqui: avisa sempre, até com tudo pronto
  const indisponivel = macIndisponivel({ escolha, motivo });
  if (indisponivel) avisos.push(aviso('RECORTE_MAC_INDISPONIVEL', { motivo: indisponivel }));
  const antigo = lerManifesto(pasta);
  // a escolha do motor é do projeto, não do take: sobrevive a um take regravado. Pedir o Mac num
  // computador sem ele não grava 'mac'
  const guardado = motorParaGuardar({ escolha, motivo, guardado: anotados.motor });
  const guardar = guardado ? { motor: guardado } : {};
  let manifesto = { take: assinatura, ...guardar, trechos: antigo.take === assinatura ? { ...antigo.trechos } : {}, pessoas: antigo.take === assinatura ? { ...(antigo.pessoas || {}) } : {} };
  if (motor !== 'mac' && tronco.length) avisos.push(aviso('RECORTE_TRONCO_SEM_MAC', { tronco: String(opcoes.tronco) }));
  // trecho do --tronco que não cai em nenhuma cena recortada não conserta nada: avisa, com os tempos
  const troncoFora = motor === 'mac' ? troncoForaDasCenas(tronco, trechos) : [];
  if (troncoFora.length) avisos.push(aviso('RECORTE_TRONCO_FORA', { tronco: troncoFora.map((t) => `${t.de}-${t.ate}`).join(','), cenas: trechos.map((t) => `${t.id} ${t.inicio}-${t.fim}`).join(', ') }));
  // recorte pronto de antes desta versão não tem a tira de perto: faz agora, sem refazer o recorte
  const tiras = async () => {
    for (const t of trechos) {
      const arq = arquivosDoTrecho(pasta, t.id);
      if (fazer.some((f) => f.id === t.id) || fs.existsSync(tiraDoTrecho(pasta, t.id)) || !fs.existsSync(arq.video)) continue;
      const anotado = (lerManifesto(pasta).trechos || {})[t.id];
      if (anotado) await gravarTira(arq.video, t.id, anotado.pessoa, Math.round((t.fim - t.inicio) * MASTER.fps), avisos);
    }
    return trechos.filter((t) => fs.existsSync(tiraDoTrecho(pasta, t.id))).map((t) => {
      const quadros = Math.round((t.fim - t.inicio) * MASTER.fps);
      const { inicio: q0, quadros: n } = filtroDaTira(null, quadros);
      return { cena: t.id, arquivo: projeto.rel(RECORTE.pasta, path.basename(tiraDoTrecho(pasta, t.id))), de: Math.round((t.inicio + q0 / MASTER.fps) * 1000) / 1000, ate: Math.round((t.inicio + (q0 + n - 1) / MASTER.fps) * 1000) / 1000 };
    });
  };
  if (!fazer.length && !medir.length) {
    // nada a refazer, mas a escolha do motor mudou: fica guardada para a próxima rodada
    if ((anotados.motor || '') !== (guardar.motor || '') && fs.existsSync(path.join(pasta, MANIFESTO))) escreverJson(path.join(pasta, MANIFESTO), { ...anotados, motor: guardar.motor });
  }
  if (!fazer.length && !medir.length) return { ok: true, resumo: 'Os recortes já estavam prontos.', avisos, arquivos: { recorte: projeto.rel(RECORTE.pasta) }, dados: { recortados: [], prontos: trechos.map((t) => t.id), motor, tiras: await tiras() } };

  const inicio = Date.now();
  const temp = path.join(pasta, 'temp');
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(temp, { recursive: true });
  try {
    if (motor === 'mac') manifesto = await recortarNoMac({ take, fazer, medir, pasta, temp, assinatura, programa, duracaoDoTake: duracaoDaImagem, troncos, avisos, manifesto });
    else manifesto = await recortarComHyperframes({ take, fazer, medir, pasta, temp, avisos, manifesto });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  const segundos = Math.round((Date.now() - inicio) / 1000);
  return {
    ok: true,
    resumo: `Pessoa recortada em ${fazer.length} cena(s)${medir.length ? ` e medida em mais ${medir.length}` : ''}, em ${segundos} s.`,
    avisos,
    arquivos: { recorte: projeto.rel(RECORTE.pasta) },
    dados: { recortados: fazer.map((t) => t.id), prontos: trechos.map((t) => t.id), segundos, motor, tiras: await tiras() },
  };
}

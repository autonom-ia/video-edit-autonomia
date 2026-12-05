// Corta o vídeo bruto nos trechos escolhidos (trechos.json) e gera o take 1080x1920 30 fps e a voz.
import fs from 'node:fs';
import { daRaiz } from '../lib/caminhos.mjs';
import { abrirProjeto, mudarEtapa, exigirArquivo } from '../lib/projeto.mjs';
import { lerJson } from '../lib/json.mjs';
import { validarCom } from '../lib/validar.mjs';
import { falha, reprovado, aviso } from '../lib/saida.mjs';
import { ffmpegOk, filtrosDisponiveis, sondar, resumoDoVideo } from '../lib/ffmpeg.mjs';
import { MASTER, SOM, PAUSA } from '../lib/regras.mjs';
import { arred, linhas } from '../lib/texto.mjs';
import { progresso } from '../lib/executar.mjs';
import { ajustarTrechos, mapaComPalavras } from '../lib/ajuste-de-corte.mjs';
import { planejarCorte, pausasParaMedir, janelaDaPausa, bocaMexeNaPausa } from '../lib/ritmo.mjs';
import { medirBocaNasJanelas } from '../lib/boca.mjs';
import { medirRosto, resumoDoRosto, cortePeloRosto, medirRostoDoTake } from '../lib/rosto.mjs';
import { vozLimpa } from '../lib/voz-limpa.mjs';
import { somDoBruto, RELOGIO_DO_ARQUIVO } from '../lib/som-do-bruto.mjs';

const r3 = (n) => arred(n, 3);

// O som vem sempre da segunda entrada, mono e no tempo do bruto: a voz limpa (vozLimpa) ou, sem ela,
// o som do bruto com o filtro de ruído antigo (afftdn). Nunca do vídeo: gravação com som num canal só
// sairia com a voz de um lado só.
// "pedacos" são os trechos ({inicio, fim}) ou os segmentos do plano do corte (lib/ritmo.mjs). Na pausa
// acelerada a imagem corre (setpts) e a voz fica com o rabo da palavra de antes e a respiração da
// próxima, com uma emenda de 12 ms entre as duas metades.
// Cada pedaço sai com quadros inteiros, imagem e som do mesmo tamanho: a imagem passa a 30 fps, repete
// o último quadro se faltar e para no quadro certo; o som é completado com silêncio e cortado no mesmo
// ponto. Assim o take tem os tempos do plano (planejarCorte) e o corte seco cai onde o plano diz.
const fecharImagem = (quadros) => `fps=${MASTER.fps},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${quadros}`;
const fecharSom = (quadros) => `apad=whole_dur=${r3(quadros / MASTER.fps)},atrim=end=${r3(quadros / MASTER.fps)}`;
const quadrosDe = (dur) => Math.max(1, Math.round(dur * MASTER.fps));

function grafoDaPausa(s, i) {
  const [de, ate] = s.bruto;
  const dura = s.quadros / MASTER.fps;
  const fator = r3(dura / (ate - de));
  const [[a0, a1], [b0, b1]] = s.voz;
  const k = r3(Math.min(PAUSA.vozEmendaS, (a1 - a0) / 2));
  return [
    `[0:v]trim=start=${r3(de)}:end=${r3(ate)},setpts=(PTS-STARTPTS)*${fator},${fecharImagem(s.quadros)}[v${i}]`,
    `[1:a]atrim=start=${r3(a0)}:end=${r3(a1)},asetpts=PTS-STARTPTS,afade=t=out:st=${r3(Math.max(0, a1 - a0 - k))}:d=${k}[a${i}p]`,
    `[1:a]atrim=start=${r3(b0)}:end=${r3(b1)},asetpts=PTS-STARTPTS,afade=t=in:d=${k}[a${i}q]`,
    `[a${i}p][a${i}q]concat=n=2:v=0:a=1,${fecharSom(s.quadros)}[a${i}]`,
  ];
}

export function grafoDeCorte(pedacos, { hdr = false, cortarX = null, vozLimpa = false } = {}) {
  const partes = [];
  const pares = [];
  pedacos.forEach((p, i) => {
    if (p.tipo === 'pausa') partes.push(...grafoDaPausa(p, i));
    else {
      const [inicio, fimPedido] = p.bruto || [p.inicio, p.fim];
      const quadros = p.quadros || quadrosDe(fimPedido - inicio);
      const fim = r3(inicio + quadros / MASTER.fps);
      const dur = r3(fim - inicio);
      partes.push(`[0:v]trim=start=${r3(inicio)}:end=${fim},setpts=PTS-STARTPTS,${fecharImagem(quadros)}[v${i}]`);
      partes.push(`[1:a]atrim=start=${r3(inicio)}:end=${fim},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${r3(Math.max(0, dur - 0.03))}:d=0.03,${fecharSom(quadros)}[a${i}]`);
    }
    pares.push(`[v${i}][a${i}]`);
  });
  partes.push(`${pares.join('')}concat=n=${pedacos.length}:v=1:a=1[vc][ac]`);
  const cor = hdr ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' : '';
    // Vídeo deitado: o recorte 9:16 vai para onde está o rosto (cortarX); sem medida, fica no meio.
  const recorte = cortarX === null ? `${MASTER.largura}:${MASTER.altura}` : `${MASTER.largura}:${MASTER.altura}:${cortarX}:0`;
  partes.push(`[vc]${cor}fps=${MASTER.fps},scale=${MASTER.largura}:${MASTER.altura}:force_original_aspect_ratio=increase,crop=${recorte},setsar=1,format=yuv420p[v]`);
  const ruido = vozLimpa ? '' : 'afftdn=nf=-25,';
  partes.push(`[ac]highpass=f=80,${ruido}loudnorm=I=${SOM.vozLufs}:TP=-3:LRA=11,aresample=${MASTER.taxaAudio},aformat=channel_layouts=stereo,asplit=2[a][voz]`);
  return partes.join(';\n');
}

export function conferirTrechos(dados, duracao) {
  const problemas = [];
  (dados.trechos || []).forEach((t, i) => {
    if (!(t.fim > t.inicio)) problemas.push({ onde: `trechos[${i}]`, problema: '"fim" precisa ser depois de "inicio"' });
    if (t.inicio < 0 || t.fim > duracao + 0.05) problemas.push({ onde: `trechos[${i}]`, problema: `fora do vídeo (que tem ${duracao} s)` });
  });
  if (!(dados.trechos || []).length) problemas.push({ onde: 'trechos', problema: 'nenhum trecho escolhido' });
  return problemas;
}

// Dois trechos com o mesmo pedaço do bruto repetem a fala no take. Pode ser de propósito (fechar
// repetindo o gancho), então é aviso: o assistente confere se quis repetir.
export function sobrepostos(trechos) {
  const pares = [];
  trechos.forEach((a, i) => {
    trechos.slice(i + 1).forEach((b, k) => {
      if (a.inicio < b.fim && b.inicio < a.fim) pares.push(aviso('TRECHO_REPETIDO', { trechos: [i, i + 1 + k] }));
    });
  });
  return pares;
}

// A transcrição do bruto traz o mapa da fala. Sem ela, ou se for de outro vídeo, o corte
// segue com os trechos como estão e avisa.
const TOLERANCIA_DURACAO_S = 0.5;
function mapaDaFala(projeto, duracao) {
  const arq = projeto.arq('transcricao-bruta.json');
  if (!fs.existsSync(arq)) return { transcricao: null, motivo: 'sem transcricao-bruta.json' };
  const transcricao = lerJson(arq);
  if (transcricao.relogio !== RELOGIO_DO_ARQUIVO) return { transcricao: null, motivo: 'transcrição antiga, de antes do mapa da fala' };
  if (Math.abs((transcricao.duracao_s ?? 0) - duracao) > TOLERANCIA_DURACAO_S) return { transcricao: null, motivo: 'transcrição de outro vídeo' };
  return { transcricao, motivo: null };
}

// Plano do corte com as pausas pedidas aceleradas (trechos.json, "emenda"). Antes de acelerar, mede a
// boca em cada pausa: boca mexendo (ou sem medida) fica em corte seco, com aviso.
async function planoDoCorte(projeto, bruto, info, trechos, transcricao, avisos) {
  const fala = transcricao ? mapaComPalavras(transcricao.fala || [], transcricao.palavras || []) : null;
  const pausas = pausasParaMedir(trechos, { fala });
  const quadrosPorTrecho = new Map();
  if (pausas.length) {
    progresso('Olhando a sua boca nas pausas que vão correr mais rápido...');
    const janelas = pausas.map((p) => janelaDaPausa(p));
    const r = await medirBocaNasJanelas(bruto, janelas, projeto.arq('corte', 'boca-nas-pausas.json'), { rotacao: info.rotacao || 0 });
    // A medida quebrou (uv ou Python fora do ar): as pausas ficam secas, e o detalhe vai junto.
    if (r.erro) avisos.push(aviso('BOCA_NAO_MEDIDA', { onde: 'pausas aceleradas', detalhe: r.erro }));
    pausas.forEach((p, k) => quadrosPorTrecho.set(p.trecho, r.medida?.janelas?.[k]?.quadros || null));
  }
  const bocaMexe = (i) => {
    const quadros = quadrosPorTrecho.get(i);
    const t = trechos[i];
    return quadros ? bocaMexeNaPausa(quadros, { de: trechos[i - 1].fim, ate: t.inicio }, fala) : null;
  };
  return planejarCorte(trechos, { fala, bocaMexe });
}

// Vídeo deitado: mede o rosto no bruto, só dentro dos trechos, para saber onde recortar.
async function corteDoDeitado(projeto, bruto, info, trechos, avisos) {
  if (!(info.largura > info.altura)) return null;
  progresso('Procurando o rosto para recortar o vídeo deitado...');
  const r = await medirRosto(bruto, projeto.arq('corte', 'rosto-bruto.json'), { trechos, rotacao: info.rotacao });
  const x = r.medida ? cortePeloRosto(resumoDoRosto(r.medida), info.largura, info.altura) : null;
  if (x === null) avisos.push(aviso('ROSTO_NAO_MEDIDO', { onde: 'bruto', detalhe: r.erro || 'rosto pouco visível' }));
  return x;
}

export default async function cortar({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const origem = lerJson(exigirArquivo(projeto.arq('bruto', 'origem.json')));
  const bruto = exigirArquivo(daRaiz(origem.arquivo), 'SEM_VIDEO');
  const trechos = lerJson(exigirArquivo(projeto.arq('trechos.json')));
  const erros = validarCom('trechos', trechos);
  const info = resumoDoVideo(await sondar(bruto));
  const problemas = [...erros.map((e) => ({ onde: e.caminho, problema: e.problema })), ...conferirTrechos(trechos, info.duracao)];
  if (problemas.length) reprovado('TRECHOS_INVALIDOS', { problemas });
  const mapa = mapaDaFala(projeto, info.duracao);
  const ajuste = mapa.transcricao
    ? ajustarTrechos(trechos.trechos, mapa.transcricao, info.duracao)
    : { trechos: trechos.trechos, ajustes: [], problemas: [], avisos: [aviso('SEM_MAPA_DE_FALA', { motivo: mapa.motivo })] };
  if (ajuste.problemas.length) reprovado('TRECHOS_INVALIDOS', { problemas: ajuste.problemas });
  if (!info.tem_audio) falha('VIDEO_SEM_SOM', {});
  if (info.hdr) {
    const filtros = await filtrosDisponiveis();
    if (!filtros.has('zscale') || !filtros.has('tonemap')) falha('HDR_SEM_ZSCALE', {});
  }
  const avisos = [...ajuste.avisos, ...sobrepostos(trechos.trechos)];
  fs.mkdirSync(projeto.arq('corte'), { recursive: true });
  const plano = await planoDoCorte(projeto, bruto, info, ajuste.trechos, mapa.transcricao, avisos);
  avisos.push(...plano.avisos);
  const cortarX = await corteDoDeitado(projeto, bruto, info, ajuste.trechos, avisos);
  progresso('Limpando o ruído de fundo da sua voz...');
  const somWav = await somDoBruto(projeto, bruto);
  const limpa = await vozLimpa(projeto.arq('corte'), somWav);
  if (limpa.erro) avisos.push(aviso('VOZ_SEM_LIMPEZA', { detalhe: limpa.erro }));
  const grafo = grafoDeCorte(plano.segmentos, { hdr: info.hdr, cortarX, vozLimpa: Boolean(limpa.arquivo) });
  const arqGrafo = projeto.arq('corte', 'grafo.txt');
  // O plano (segmentos) diz de onde veio cada instante do take: a conferência de sincronia lê daqui.
  fs.writeFileSync(projeto.arq('corte', 'trechos-ajustados.json'), `${JSON.stringify({ fonte: 'bruto', trechos: ajuste.trechos, ajustes: ajuste.ajustes, emendas: plano.emendas, segmentos: plano.segmentos }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(arqGrafo, linhas(grafo).join('\n'), 'utf8');
  progresso('Cortando as pausas e os erros...');
  await ffmpegOk(
    [
      '-y', '-i', bruto, '-i', limpa.arquivo || somWav, '-/filter_complex', arqGrafo,
      '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(MASTER.crfTake), '-pix_fmt', 'yuv420p',
      '-r', String(MASTER.fps), '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-c:a', 'aac', '-b:a', MASTER.bitrateAudio, '-ar', String(MASTER.taxaAudio), '-ac', '2', '-movflags', '+faststart', projeto.arq('take.mp4'),
      '-map', '[voz]', '-c:a', 'pcm_s16le', '-ar', String(MASTER.taxaAudio), '-ac', '2', projeto.arq('voz.wav'),
    ],
    'CORTE_FALHOU',
  );
  const take = resumoDoVideo(await sondar(projeto.arq('take.mp4')));
  progresso('Medindo onde fica o seu rosto...');
  const rosto = await medirRostoDoTake(projeto, avisos);
  mudarEtapa(projeto, 'corte');
  const total = plano.duracao_s;
  const aceleradas = plano.emendas.filter((e) => e.tipo === 'acelerada').length;
  return {
    ok: true,
    resumo: `Take pronto: ${Math.round(take.duracao_imagem * 10) / 10} s, em ${ajuste.trechos.length} trechos${aceleradas ? `, ${aceleradas} pausas aceleradas` : ''}.`,
    avisos,
    arquivos: { take: projeto.rel('take.mp4'), voz: projeto.rel('voz.wav'), trechos_ajustados: projeto.rel('corte', 'trechos-ajustados.json') },
    dados: { duracao_s: r3(take.duracao_imagem), trechos: ajuste.trechos.length, soma_trechos_s: r3(total), pausas_aceleradas: aceleradas, hdr_convertido: info.hdr, ajustes: ajuste.ajustes, rosto, recorte_deitado_x: cortarX, voz_limpa: Boolean(limpa.arquivo) },
  };
}

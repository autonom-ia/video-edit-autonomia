// Recorte da pessoa: um WebM com transparência (VP9 + alfa) por cena cujo efeito pede recorte,
// mais a foto do primeiro quadro da cena (o fundo parado, para efeitos que quebram ou trocam o fundo).
// Fica em projetos/<P>/recorte/. O manifesto guarda a assinatura do take e o trecho de cada cena:
// mudou o take ou o tempo da cena, o recorte está velho e o montar reprova.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MASTER, RECORTE } from './regras.mjs';
import { cenasComRecorte } from './efeitos.mjs';
import { camadaDaTela, intervaloNoAr } from './telas-livres.mjs';
import { lerJson } from './json.mjs';

export const MANIFESTO = 'manifesto.json';

// Tempo no quadro mais perto (30 fps): o recorte começa no mesmo quadro do take.
export function noQuadro(t) {
  return Math.round(t * MASTER.fps) / MASTER.fps;
}

// Trechos a recortar: { id, inicio, fim } no quadro, um por cena com efeito que pede recorte e um
// por tela livre com "camada": "atras" (o cenário fica atrás da pessoa, do quadro em que a tela
// aparece até ela sumir). Nenhum trecho passa do último quadro do take.
// extras: ids de cenas para recortar mesmo sem efeito (./estudio recortar --cenas c03,c05), para testar.
// duracaoDaImagem: até onde vai a imagem do take (resumoDoVideo(...).duracao_imagem), não a duração
// do arquivo: no take de celular o som passa um pouco da imagem, e pedir quadros até o fim do som
// fazia o recortar reprovar com RECORTE_DESALINHADO para sempre.
// A duração é arredondada em ms aqui também (como no resumoDoVideo): o recortar e o montar chegam
// ao mesmo último quadro mesmo que um passe a duração crua do ffprobe e o outro a arredondada.
// O fim que sai daqui é o mesmo que o manifesto guarda e que a composição usa no vídeo do recorte.
export function trechosDoRecorte(cenas, extras = [], telas = [], duracaoDaImagem = Infinity) {
  const ultimo = ultimoQuadro(duracaoDaImagem);
  const ids = new Set(cenasComRecorte(cenas).map((c) => c.id));
  for (const id of extras) ids.add(id);
  const dasCenas = (cenas || []).filter((c) => ids.has(c.id)).map((c) => ({ id: c.id, inicio: noQuadro(c.inicio), fim: Math.min(noQuadro(c.fim), ultimo) }));
  const dasTelas = (telas || []).filter((t) => camadaDaTela(t) === 'atras').map((t) => {
    const no = intervaloNoAr(t);
    return { id: t.id, inicio: no.inicio, fim: Math.min(no.fim, ultimo) };
  });
  return [...dasCenas, ...dasTelas];
}

// O tempo logo depois do último quadro do take (no quadro), com a duração arredondada em ms.
export function ultimoQuadro(duracaoDaImagem) {
  if (!Number.isFinite(duracaoDaImagem)) return Infinity;
  const emMs = Math.round(duracaoDaImagem * 1000) / 1000;
  return Math.floor(emMs * MASTER.fps + 1e-6) / MASTER.fps;
}

// Assinatura do take: tamanho + SHA-256 do começo, do meio e do fim (rápido mesmo em arquivo grande).
export function assinaturaDoTake(arquivo) {
  const tamanho = fs.statSync(arquivo).size;
  const bloco = 1024 * 1024;
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(arquivo, 'r');
  try {
    for (const pos of [0, Math.max(0, Math.floor(tamanho / 2) - bloco / 2), Math.max(0, tamanho - bloco)]) {
      const buf = Buffer.alloc(Math.min(bloco, tamanho));
      fs.readSync(fd, buf, 0, buf.length, pos);
      hash.update(buf);
    }
  } finally {
    fs.closeSync(fd);
  }
  return `${tamanho}:${hash.digest('hex').slice(0, 32)}`;
}

// Onde está a pessoa num quadro do recorte, em pixels do quadro (1080x1920): topo da cabeça
// e as laterais da cabeça (os 400 px de cima). alfa: bytes do canal de transparência em LARGURA x ALTURA.
// Quadro sem ninguém devolve null: quem chama decide o que fazer (nunca vira medida falsa).
export const AMOSTRA_ALFA = Object.freeze({ largura: 108, altura: 192, escala: 10, minimoNaLinha: 3 });
// Sem medida: o lugar típico de quem grava falando de perto com o celular em pé (medido em dois
// takes reais: topo da cabeça entre 740 e 880). Melhor que isto, só rodando ./estudio recortar.
export const PESSOA_PADRAO = Object.freeze({ topo: 780, esquerda: 320, direita: 800 });

export function pessoaNoAlfa(alfa) {
  const { largura, altura, escala, minimoNaLinha } = AMOSTRA_ALFA;
  const linha = (y) => {
    let esq = -1;
    let dir = -1;
    let n = 0;
    for (let x = 0; x < largura; x += 1) {
      if (alfa[y * largura + x] > 127) {
        n += 1;
        if (esq < 0) esq = x;
        dir = x;
      }
    }
    return n >= minimoNaLinha ? { esq, dir } : null;
  };
  let topo = -1;
  for (let y = 0; y < altura && topo < 0; y += 1) if (linha(y)) topo = y;
  if (topo < 0) return null;
  let esquerda = largura;
  let direita = 0;
  const fimCabeca = Math.min(altura, topo + Math.round(400 / escala));
  for (let y = topo; y < fimCabeca; y += 1) {
    const l = linha(y);
    if (!l) continue;
    esquerda = Math.min(esquerda, l.esq);
    direita = Math.max(direita, l.dir);
  }
  return { topo: topo * escala, esquerda: esquerda * escala, direita: (direita + 1) * escala };
}

// Cenas com efeito que não pedem recorte: só a posição da pessoa é medida (um quadro).
export function cenasSoParaMedir(cenas, trechos) {
  const recortadas = new Set(trechos.map((t) => t.id));
  return (cenas || []).filter((c) => c.efeito && !recortadas.has(c.id)).map((c) => ({ id: c.id, inicio: noQuadro(c.inicio) }));
}

// Uma medida guardada vale se a pessoa foi achada no quadro (manifesto antigo, sem "medida", também vale).
const medidaValida = (pessoa) => Boolean(pessoa) && pessoa.medida !== false;

// Todas as medidas válidas para este take, em ordem de tempo: [{ id, t, pessoa }].
export function medidasDaPessoa(pastaRecorte, assinatura) {
  const m = lerManifesto(pastaRecorte);
  if (m.take !== assinatura) return [];
  const lista = [];
  for (const [id, v] of Object.entries(m.trechos || {})) if (medidaValida(v.pessoa)) lista.push({ id, t: v.inicio, pessoa: v.pessoa });
  for (const [id, v] of Object.entries(m.pessoas || {})) if (medidaValida(v.pessoa)) lista.push({ id, t: v.inicio, pessoa: v.pessoa });
  return lista.sort((a, b) => a.t - b.t);
}

// A posição da pessoa numa cena: a medida da própria cena; senão, como melhor palpite, a da cena
// medida mais perto no tempo (o mesmo take, a pessoa quase não sai do lugar); senão o lugar típico.
// Só a medida da própria cena tem "medida": true. Palpite tem false, e o montar avisa EFEITO_SEM_MEDIDA
// (rode ./estudio recortar, que mede todas as cenas com efeito).
export function pessoaDaCena(id, t, medidas) {
  const propria = medidas.find((m) => m.id === id);
  if (propria) return { ...propria.pessoa, medida: true };
  let melhor = null;
  for (const m of medidas) if (!melhor || Math.abs(m.t - t) < Math.abs(melhor.t - t)) melhor = m;
  return melhor ? { ...melhor.pessoa, trilha: undefined, medida: false } : { ...PESSOA_PADRAO, medida: false };
}

// Quadros de vários instantes, em sequência: devolve a medida do primeiro e a trilha no tempo
// ([{ t, topo, esquerda, direita }], t em segundos desde o começo da cena), para quem se mexe.
export const PASSO_DA_TRILHA = 15;
// Quadro sem ninguém fica fora da trilha. Nenhum quadro com a pessoa: lugar típico com "medida": false.
export function pessoaComTrilha(bytes, fps = 30) {
  const tam = AMOSTRA_ALFA.largura * AMOSTRA_ALFA.altura;
  const trilha = [];
  for (let k = 0; (k + 1) * tam <= bytes.length; k += 1) {
    const achada = pessoaNoAlfa(bytes.subarray(k * tam, (k + 1) * tam));
    if (achada) trilha.push({ t: Math.round(((k * PASSO_DA_TRILHA) / fps) * 1000) / 1000, ...achada });
  }
  if (!trilha.length) return { ...PESSOA_PADRAO, trilha: [], medida: false };
  const { topo, esquerda, direita } = trilha[0];
  return { topo, esquerda, direita, trilha, medida: true };
}

// A primeira cena com efeito (ou pedida em --cenas) que termina depois do fim do take, ou null.
// Cortar ou medir além do fim desalinharia o recorte; o efeito mostraria o take parado.
export function cenaForaDoTake(cenas, extras, duracaoDoTake) {
  const pedidas = new Set(extras || []);
  const c = (cenas || []).find((x) => (x.efeito || pedidas.has(x.id)) && noQuadro(x.fim) > duracaoDoTake + 0.5 / MASTER.fps);
  return c ? { cena: c.id, fim: noQuadro(c.fim), duracao_do_take: Math.round(duracaoDoTake * 1000) / 1000 } : null;
}

export function arquivosDoTrecho(pastaRecorte, id) {
  return { video: path.join(pastaRecorte, `${id}.webm`), foto: path.join(pastaRecorte, `${id}.png`), fundo: path.join(pastaRecorte, `${id}-fundo.png`) };
}

// Sem manifesto: nada recortado ainda. Manifesto quebrado reprova com ARQUIVO_INVALIDO (apague o
// arquivo e rode ./estudio recortar de novo), em vez de apagar as medidas em silêncio.
export function lerManifesto(pastaRecorte) {
  return lerJson(path.join(pastaRecorte, MANIFESTO), { take: '', trechos: {}, pessoas: {} });
}

// Confere os recortes contra as cenas. Devolve { faltando: [ids], prontos: [{id, inicio, fim, video, foto}] }.
// duracaoDaImagem: a mesma do recortar (resumoDoVideo(...).duracao_imagem).
export function conferirRecortes(pastaProjeto, cenas, assinatura, telas = [], duracaoDaImagem = Infinity) {
  const pasta = path.join(pastaProjeto, RECORTE.pasta);
  const manifesto = lerManifesto(pasta);
  const faltando = [];
  const prontos = [];
  for (const t of trechosDoRecorte(cenas, [], telas, duracaoDaImagem)) {
    const arq = arquivosDoTrecho(pasta, t.id);
    const anotado = (manifesto.trechos || {})[t.id];
    const igual = anotado && Math.abs(anotado.inicio - t.inicio) < 1e-3 && Math.abs(anotado.fim - t.fim) < 1e-3;
    if (manifesto.take !== assinatura || !igual || !fs.existsSync(arq.video) || !fs.existsSync(arq.foto) || !fs.existsSync(arq.fundo)) faltando.push(t.id);
    else prontos.push({ ...t, ...arq, pessoa: anotado.pessoa ? { ...anotado.pessoa, medida: anotado.pessoa.medida !== false } : { ...PESSOA_PADRAO, medida: false } });
  }
  return { faltando, prontos };
}

// Tira para conferir o recorte de perto (régua do revisor): 6 quadros seguidos do meio da cena,
// sobre um verde forte. Em cima, a cabeça AMPLIADA (TIRA.ampliacao vezes o take, em 2 linhas de 3
// quadros), para fio de cabelo e orelha não sumirem na redução. Embaixo, o tronco na largura toda do
// take (barra e lados da camiseta, vão do braço, mãos), 6 quadros numa linha. Piscar e halo da
// parede antiga aparecem de um quadro para o outro.
// ampliacao: a cabeça sai pelo menos 1,5 vez maior que no take (até a largura do take por quadro).
// separacao: faixa branca entre os quadros, para saber onde um termina e o outro começa.
export const TIRA = Object.freeze({ quadros: 6, ampliacao: 1.5, colunas: 3, separacao: 6, cor: '0x00B140' });
const par = (v) => Math.max(2, Math.floor(v / 2) * 2);
export function filtroDaTira(pessoa, quadros, { largura: L, altura: A } = MASTER) {
  const n = Math.min(TIRA.quadros, quadros);
  const inicio = Math.max(0, Math.floor(quadros / 2) - Math.floor(n / 2));
  // a medida da trilha mais perto do começo da tira (a pessoa se mexe durante a cena)
  let p = pessoa && Number.isFinite(pessoa.topo) ? pessoa : PESSOA_PADRAO;
  for (const ponto of (pessoa && pessoa.trilha) || []) if (Math.abs(ponto.t * MASTER.fps - inicio) < Math.abs((p.t ?? 0) * MASTER.fps - inicio)) p = ponto;
  const cabeca = Math.max(120, p.direita - p.esquerda);
  // caixa dentro do quadro, com lados pares (o ffmpeg corta melhor assim)
  const caixa = (x0, y0, x1, y1) => {
    const x = Math.max(0, Math.min(L - 2, Math.round(x0)));
    const y = Math.max(0, Math.min(A - 2, Math.round(y0)));
    return { x, y, w: par(Math.min(L, x1) - x), h: par(Math.min(A, y1) - y) };
  };
  const c = caixa(p.esquerda - cabeca * 0.35, p.topo - cabeca * 0.2, p.direita + cabeca * 0.35, p.topo + cabeca * 1.3);
  const t = caixa(0, p.topo + cabeca * 1.3, L, A);
  const sep = TIRA.separacao;
  const colunas = Math.min(TIRA.colunas, n);
  const linhas = Math.ceil(n / colunas);
  // cada quadro da cabeça: ampliado, sem passar da largura do take (a caixa nunca é maior que ele)
  const larguraCabeca = par(Math.min(L, c.w * TIRA.ampliacao));
  const largura = colunas * larguraCabeca + (colunas - 1) * sep;
  const larguraTronco = par((largura - (n - 1) * sep) / n);
  const alto = (b, w) => par((b.h * w) / b.w);
  // o verde vem por baixo de cada quadro; o trim fecha nos n quadros (com overlay=shortest=1 o último
  // quadro se perdia e a tira saía com um buraco no fim)
  const fundo = (w, h, nome) => `color=c=${TIRA.cor}:s=${w}x${h}:r=${MASTER.fps},format=rgba[${nome}]`;
  // tempo exato de 30 fps depois do trim (settb + setpts=N): o WebM guarda o tempo em milissegundos
  // (0, 33, 67…) e o fundo a 30 fps cai em 66,67 ms; sem isso o overlay repetia um quadro e perdia o
  // seguinte, e a piscada de um quadro sumia da tira
  const filtro = [
    `[0:v]trim=start_frame=${inicio}:end_frame=${inicio + n},settb=1/${MASTER.fps},setpts=N,format=rgba,split=2[a][b]`,
    `[a]crop=${c.w}:${c.h}:${c.x}:${c.y},scale=${larguraCabeca}:${alto(c, larguraCabeca)}:flags=lanczos[a2]`,
    `[b]crop=${t.w}:${t.h}:${t.x}:${t.y},scale=${larguraTronco}:${alto(t, larguraTronco)}[b2]`,
    fundo(larguraCabeca, alto(c, larguraCabeca), 'fa'),
    fundo(larguraTronco, alto(t, larguraTronco), 'fb'),
    `[fa][a2]overlay,trim=end_frame=${n},tile=${colunas}x${linhas}:padding=${sep}:color=white,pad=${largura}:ih+${sep}:0:0:white[ta]`,
    `[fb][b2]overlay,trim=end_frame=${n},tile=${n}x1:padding=${sep}:color=white,pad=${largura}:ih:0:0:white[tb]`,
    '[ta][tb]vstack',
  ].join(';');
  return { inicio, quadros: n, filtro, cabeca: c, tronco: t, escala: larguraCabeca / c.w, largura, alturaCabeca: alto(c, larguraCabeca), alturaTronco: alto(t, larguraTronco) };
}

export function tiraDoTrecho(pastaRecorte, id) {
  return path.join(pastaRecorte, `${id}-tira.jpg`);
}

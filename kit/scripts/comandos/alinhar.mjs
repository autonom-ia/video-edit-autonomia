// Acerta os tempos da tabela de cenas pela fala real: início e fim de cada cena, ênfases, sons e telas.
import { abrirProjeto, mudarEtapa, exigirArquivo } from '../lib/projeto.mjs';
import { lerJson, escreverJson } from '../lib/json.mjs';
import { aviso } from '../lib/saida.mjs';
import { normalizar, palavras as separar, arred } from '../lib/texto.mjs';
import { sondar, resumoDoVideo } from '../lib/ffmpeg.mjs';
import { RITMO } from '../lib/regras.mjs';
import { TELAS_DE_ARQUIVO } from '../lib/cenas.mjs';

const r3 = (n) => arred(n, 3);
const fichas = (texto) => separar(normalizar(texto));

function casaEm(T, F, pos, k) {
  for (let j = 0; j < k; j += 1) if (T[pos + j] !== F[j]) return false;
  return true;
}

// Procura a sequência de palavras da cena na transcrição a partir do cursor.
export function acharSequencia(T, F, cursor) {
  if (!F.length) return null;
  const k = Math.min(3, F.length);
  for (let s = cursor; s + k <= T.length; s += 1) {
    if (!casaEm(T, F, s, k)) continue;
    const kf = Math.min(3, F.length);
    const finais = F.slice(F.length - kf);
    const esperado = s + F.length - 1;
    for (let d = 0; d <= 6; d += 1) {
      for (const e of [esperado + d, esperado - d]) {
        if (e < s + kf - 1 || e >= T.length) continue;
        if (casaEm(T, finais, e - kf + 1, kf)) return { inicio: s, fim: e };
      }
    }
    return { inicio: s, fim: Math.min(T.length - 1, esperado), aproximado: true };
  }
  return null;
}

export function alinharCenas(dados, transcricao, duracao) {
  const palavras = transcricao.palavras || [];
  const T = palavras.map((p) => normalizar(p.texto));
  const avisos = [];
  let cursor = 0;
  const achados = dados.cenas.map((c) => {
    const F = fichas(c.fala);
    const r = acharSequencia(T, F, cursor);
    if (!r) {
      avisos.push(aviso('CENA_SEM_CASAMENTO', { cena: c.id }));
      return null;
    }
    if (r.aproximado) avisos.push(aviso('CENA_APROXIMADA', { cena: c.id }));
    cursor = r.fim + 1;
    return { inicio: palavras[r.inicio].inicio, fim: palavras[r.fim].fim };
  });
  const cenas = dados.cenas.map((c, i) => {
    const a = achados[i];
    return { ...c, inicioAntigo: c.inicio, inicio: a ? a.inicio : c.inicio, fimFala: a ? a.fim : c.fim };
  });
  let inicio = 0;
  cenas.forEach((c, i) => {
    const prox = cenas[i + 1];
    const fimBruto = prox ? Math.min(prox.inicio, duracao) : duracao;
    const fim = Math.max(inicio + 0.2, fimBruto);
    c.inicio = r3(inicio);
    c.fim = r3(fim);
    inicio = fim;
  });
  const telasPorId = new Map((dados.telas || []).map((t) => [t.id, { ...t }]));
  const finais = cenas.map((c) => {
    const delta = c.inicio - c.inicioAntigo;
    const enfase = (c.enfase || []).map((e) => {
      const alvo = normalizar(e.palavra);
      const p = palavras.find((w) => w.inicio >= c.inicio - 0.05 && w.inicio < c.fim && normalizar(w.texto) === alvo);
      if (!p) avisos.push(aviso('ENFASE_SEM_CASAMENTO', { cena: c.id, palavra: e.palavra }));
      return { palavra: e.palavra, inicio: r3(p ? p.inicio : c.inicio) };
    });
    // som preso a um gesto segue o instante medido no take, não a fala
    const sons = (c.sons || []).map((s) => (s.gesto !== undefined ? s : { ...s, em: r3(Math.min(c.fim, Math.max(0, s.em + delta))) }));
    const { inicioAntigo, fimFala, ...resto } = c;
    return { ...resto, enfase, sons };
  });
  for (const [id, tela] of telasPorId) {
    const usadas = finais.filter((c) => c.tela === id);
    if (!usadas.length) continue;
    const entra = usadas[0].inicio;
    const fim = usadas[usadas.length - 1].fim;
    // Tela livre e mídia ficam o tempo das cenas: passando de 8 s, o motor divide (partesDaTela).
    // Só a tela do molde tem o limite de 4 s, e o corte é avisado (Issue #51).
    const limite = TELAS_DE_ARQUIVO.includes(tela.tipo) ? Infinity : entra + RITMO.telaMaxS;
    if (fim > limite + 1e-6) avisos.push(aviso('TELA_CORTADA', { tela: id, segundos: r3(fim - entra), maximo: RITMO.telaMaxS }));
    telasPorId.set(id, { ...tela, entra: r3(entra), sai: r3(Math.min(fim, limite)) });
  }
  const resultado = { ...dados, cenas: finais, telas: (dados.telas || []).map((t) => telasPorId.get(t.id)) };
  if (dados.cta && dados.cta.palavra) {
    const alvo = normalizar(dados.cta.palavra);
    const p = palavras.find((w) => w.inicio > duracao * 0.5 && normalizar(w.texto) === alvo);
    if (p) resultado.cta = { ...dados.cta, em: r3(p.inicio) };
    else avisos.push(aviso('CTA_SEM_CASAMENTO', { palavra: dados.cta.palavra }));
  }
  return { cenas: resultado, avisos };
}

// O fim da última cena é o fim da imagem do take, não o do som (que sobra uns centésimos, AAC).
// É a mesma régua do montar e do recortar (Issue #51): com o fim do som, a tela e o efeito da
// última cena passavam do último quadro e o motor recusava um tempo que o próprio Estúdio escreveu.
export function alinharComTake(dados, transcricao, take) {
  return alinharCenas(dados, transcricao, take.duracao_imagem);
}

export default async function alinhar({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const dados = lerJson(exigirArquivo(projeto.arq('cenas.json')));
  const transcricao = lerJson(exigirArquivo(projeto.arq('transcricao.json')));
  const take = resumoDoVideo(await sondar(exigirArquivo(projeto.arq('take.mp4'))));
  const r = alinharComTake(dados, transcricao, take);
  escreverJson(projeto.arq('cenas.json'), r.cenas);
  mudarEtapa(projeto, 'alinhamento');
  return {
    ok: true,
    resumo: `Tempos de ${r.cenas.cenas.length} cenas acertados pela fala.`,
    avisos: r.avisos,
    arquivos: { cenas: projeto.rel('cenas.json') },
    dados: { cenas: r.cenas.cenas.length, avisos: r.avisos.length, duracao_s: r3(take.duracao_imagem) },
  };
}

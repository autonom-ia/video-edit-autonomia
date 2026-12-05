// Valida a tabela de cenas e desenha cada tela em PNG. Texto estourado ganha faixa vermelha e reprova.
// Tela livre: a foto sai no meio da animação dela. Mídia: a foto mostra um quadro do vídeo ou a imagem.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ, daRaiz } from '../lib/caminhos.mjs';
import { abrirProjeto, exigirArquivo, lerBriefing, lerMarca, mudarEtapa } from '../lib/projeto.mjs';
import { lerJson } from '../lib/json.mjs';
import { reprovado } from '../lib/saida.mjs';
import { validarCenas, faixaNoInstante, tamanhoPorFaixa } from '../lib/cenas.mjs';
import { htmlDaTela, htmlDaMidia } from '../lib/telas.mjs';
import { paginaDeAmostra, fotografarPagina, conferirEstouro } from '../lib/amostra.mjs';
import { lerTelaDeArquivo, pluginsCitados, tipoDeMidia, citaThree, camadaDaTela, maoNaFrente } from '../lib/telas-livres.mjs';
import { ffmpegOk } from '../lib/ffmpeg.mjs';
import { FAIXA, MIDIA, TELA_LIVRE } from '../lib/regras.mjs';
import { relativoARaiz } from '../lib/caminhos.mjs';
import { progresso } from '../lib/executar.mjs';

export function conferirTabela(projeto) {
  const dados = lerJson(exigirArquivo(projeto.arq('cenas.json')));
  const { problemas, avisos } = validarCenas(dados, { briefing: lerBriefing(false), pastaProjeto: projeto.pasta });
  if (problemas.length) {
    const soOrigem = problemas.every((p) => p.tipo === 'origem');
    reprovado(soOrigem ? 'NUMERO_SEM_ORIGEM' : 'CENAS_INVALIDAS', { problemas });
  }
  return { dados, avisos };
}

const urlDe = (caminho) => pathToFileURL(caminho).href;

// Mão de exemplo da foto da tela livre (a medida de verdade só entra no montar): palma embaixo,
// à direita do rosto, do tamanho de uma mão a um palmo do peito.
const MAO_DE_EXEMPLO = Object.freeze({ x: 740, y: 1480, tamanho: 170, angulo: -12 });

// Na foto da tela livre, assets/midia aponta para a pasta midia do projeto, e a animação
// registrada roda numa linha do tempo parada no meio do tempo no ar. ctx.desenhar roda uma vez
// no instante da foto; ctx.maoEm e ctx.seguirMao usam a mão de exemplo; ctx.gesto(id) devolve um
// instante logo antes da foto (a foto mostra o depois do gesto).
export function paginaDaTelaLivre(tela, fragmento, projeto) {
  const midia = `${urlDe(projeto.arq(MIDIA.pasta))}/`;
  const html = fragmento.split('assets/midia/').join(midia);
  const gsap = path.join(RAIZ, 'node_modules', 'gsap', 'dist');
  const scripts = ['gsap', ...pluginsCitados(fragmento)].map((nome) => `<script src="${urlDe(path.join(gsap, `${nome}.min.js`))}"></script>`);
  if (citaThree(fragmento)) scripts.push(`<script src="${urlDe(daRaiz(TELA_LIVRE.three.arquivo))}"></script>`);
  const duracao = Math.max(0.5, tela.sai - tela.entra);
  const instante = Math.max(0.3, Math.min(duracao * 0.7, duracao - 0.4));
  const m = MAO_DE_EXEMPLO;
  const rodar = `<script>(function () {
  var f = (window.__telaLivre || {})[${JSON.stringify(tela.id)}];
  if (typeof f !== 'function' || typeof gsap === 'undefined') return;
  var tl = gsap.timeline({ paused: true });
  var sel = ${JSON.stringify(`#tela-${tela.id}`)};
  var desenhos = [];
  var mao = { x: ${m.x}, y: ${m.y}, tamanho: ${m.tamanho}, angulo: ${m.angulo}, pontos: [] };
  for (var k = 0; k < 21; k++) mao.pontos.push([${m.x}, ${m.y} - (k % 5) * 30]);
  f(tl, {
    sel: sel, el: document.querySelector(sel), entrada: 0, entra: 0, sai: ${duracao}, duracao: ${duracao}, camada: ${JSON.stringify(camadaDaTela(tela))}, maoNaFrente: ${JSON.stringify(maoNaFrente(tela))},
    desenhar: function (fn) { desenhos.push(fn); },
    naTela: function (x, y) { return { x: x, y: y, escala: 1 }; },
    maos: [],
    // na foto, todo gesto acabou de acontecer: mostra o depois dele
    gesto: function () { return ${instante} - 0.2; },
    maoEm: function () { return mao; },
    seguirMao: function (alvo, op) {
      op = op || {};
      var valido = typeof op.ponto === 'number' && op.ponto >= 0 && op.ponto <= 20 && Math.floor(op.ponto) === op.ponto;
      var p = valido ? mao.pontos[op.ponto] : [mao.x, mao.y];
      desenhos.push(function () { gsap.set(alvo, { left: 0, top: 0, xPercent: -50, yPercent: -50, x: p[0] + (op.dx || 0), y: p[1] + (op.dy || 0), scale: 1, rotation: op.girar ? mao.angulo : 0 }); });
    },
  });
  tl.seek(${instante});
  desenhos.forEach(function (fn) { fn(${instante}); });
})();</script>`;
  return { tela: `${scripts.join('')}${htmlDaTela(tela, { fragmento: html })}${rodar}` };
}

async function fotoDaMidia(tela, caminho, faixa, projeto) {
  let fonte = caminho;
  if (tipoDeMidia(caminho) === 'video') {
    fonte = projeto.arq('telas', `${tela.id}-quadro.jpg`);
    fs.mkdirSync(path.dirname(fonte), { recursive: true });
    await ffmpegOk(['-y', '-ss', '0.5', '-i', caminho, '-frames:v', '1', '-q:v', '3', fonte]);
  }
  return htmlDaMidia(tela, { alturaPx: faixa === 0 ? 1920 : FAIXA.alturaPx[faixa], src: urlDe(fonte) });
}

export default async function telas({ opcoes }) {
  const projeto = abrirProjeto(opcoes);
  const marca = lerMarca();
  const { dados, avisos } = conferirTabela(projeto);
  const estourados = [];
  const arquivos = {};
  for (const tela of dados.telas || []) {
    progresso(`Desenhando a tela ${tela.id}...`);
    const faixa = faixaNoInstante(dados.cenas, tela.entra + 0.2);
    let htmlTela;
    if (tela.tipo === 'livre') {
      const lido = lerTelaDeArquivo(tela, projeto.pasta);
      htmlTela = paginaDaTelaLivre(tela, lido.conteudo || '', projeto).tela;
    } else if (tela.tipo === 'midia') {
      htmlTela = await fotoDaMidia(tela, lerTelaDeArquivo(tela, projeto.pasta).caminho, faixa, projeto);
    } else {
      htmlTela = htmlDaTela(tela, { tamanho: tamanhoPorFaixa(faixa), solta: faixa === 0, marca });
    }
    const html = paginaDeAmostra({ marca, faixa, tela: htmlTela, rotulo: `${tela.id} · faixa ${faixa}` });
    const ruins = await conferirEstouro(html);
    const png = projeto.arq('telas', `${tela.id}.png`);
    await fotografarPagina(html, png);
    arquivos[tela.id] = relativoARaiz(png);
    if (ruins.length) estourados.push({ tela: tela.id, onde: ruins, imagem: relativoARaiz(png) });
  }
  if (estourados.length) reprovado('TELA_ESTOUROU', { problemas: estourados });
  if (fs.existsSync(projeto.arq('take.mp4'))) mudarEtapa(projeto, 'telas');
  return {
    ok: true,
    resumo: `Tabela de cenas aprovada; ${Object.keys(arquivos).length} tela(s) desenhada(s).`,
    avisos,
    arquivos,
    dados: { telas: Object.keys(arquivos).length, cenas: dados.cenas.length },
  };
}

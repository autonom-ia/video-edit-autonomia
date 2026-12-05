// Valida a tabela de cenas e desenha cada tela em PNG. Texto estourado ganha faixa vermelha e reprova.
// Tela livre: a foto sai no meio da animação dela. Mídia: a foto mostra um quadro do vídeo ou a imagem.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ, daRaiz } from '../lib/caminhos.mjs';
import { abrirProjeto, exigirArquivo, lerBriefing, lerMarca, mudarEtapa } from '../lib/projeto.mjs';
import { lerJson } from '../lib/json.mjs';
import { reprovado } from '../lib/saida.mjs';
import { validarCenas, faixaNoInstante, tamanhoPorFaixa, partesDaTela } from '../lib/cenas.mjs';
import { htmlDaTela, htmlDaMidia } from '../lib/telas.mjs';
import { paginaDeAmostra, fotografarPagina, conferirEstouro } from '../lib/amostra.mjs';
import { lerTelaDeArquivo, pluginsCitados, tipoDeMidia, citaThree, camadaDaTela, maoNaFrente } from '../lib/telas-livres.mjs';
import { ffmpegOk, filtroDoQuadroDe } from '../lib/ffmpeg.mjs';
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
  // a conta das mãos e do objeto preso na mão (ctx.prender, ctx.papel, ctx.corda, ctx.sombraNaMao)
  for (const nome of ['maos.js', 'preso.js']) scripts.push(`<script src="${urlDe(daRaiz(`kit/molde/reel/${nome}`))}"></script>`);
  const duracao = Math.max(0.5, tela.sai - tela.entra);
  const instante = Math.max(0.3, Math.min(duracao * 0.7, duracao - 0.4));
  const partes = JSON.stringify(partesDaTela(0, duracao).map((p) => ({ de: p.entra, ate: p.sai })));
  const m = MAO_DE_EXEMPLO;
  const rodar = `<script>(function () {
  var f = (window.__telaLivre || {})[${JSON.stringify(tela.id)}];
  if (typeof f !== 'function' || typeof gsap === 'undefined') return;
  var tl = gsap.timeline({ paused: true });
  var sel = ${JSON.stringify(`#tela-${tela.id}`)};
  var desenhos = [];
  // uma mão aberta, de pé, girada pelo ângulo: pulso embaixo, polegar e quatro dedos para cima
  // (com a forma da mão, a sombra na mão e a pinça aparecem na foto como no vídeo)
  var mao = { x: ${m.x}, y: ${m.y}, tamanho: ${m.tamanho}, angulo: ${m.angulo}, pontos: [] };
  (function () {
    var w = 0.6 * mao.tamanho, r = mao.angulo * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
    var crus = [[0, 0.9 * w]], xs = [-0.75, -0.45, -0.15, 0.15, 0.45];
    for (var d = 0; d < 5; d++) for (var j = 0; j < 4; j++) {
      crus.push(d === 0 ? [xs[0] * w * (1 + 0.25 * j), 0.4 * w - 0.25 * w * j] : [xs[d] * w, -0.1 * w - 0.32 * w * j]);
    }
    crus.forEach(function (p) { mao.pontos.push([mao.x + p[0] * cs - p[1] * sn, mao.y + p[0] * sn + p[1] * cs]); });
  })();
  var P = window.__presoNaMao;
  var comPonto = function (op, o) { var r = { ponto: op.ponto }, k; for (k in o || {}) r[k] = o[k]; return r; };
  // dx: a mesma mão de exemplo andada para o lado (as duas mãos do papel ficam a 80% da largura dele,
  // uma de cada lado da mão de exemplo, para ele não ficar preso nas duas pontas no mesmo lugar)
  var contas = function (dx) {
    dx = dx || 0;
    var q = { x: mao.x + dx, y: mao.y, tamanho: mao.tamanho, angulo: mao.angulo, pontos: mao.pontos.map(function (p) { return [p[0] + dx, p[1]]; }) };
    var a = {}, b = {}, k;
    for (k in q) { a[k] = q[k]; b[k] = q[k]; }
    a.t = 0; b.t = ${duracao};
    return P.criar([a, b], { buraco: ${duracao} + 1 });
  };
  // na foto a mão fica parada e não diz o lado do gesto: o giro vai para a direita, para aparecer
  var comLado = function (gestos) { return (gestos || []).map(function (g) { return typeof g === 'number' ? { t: g, sentido: 1 } : g.sentido ? g : { t: g.t, sentido: 1 }; }); };
  f(tl, {
    sel: sel, el: document.querySelector(sel), entrada: 0, entra: 0, sai: ${duracao}, duracao: ${duracao}, camada: ${JSON.stringify(camadaDaTela(tela))}, maoNaFrente: ${JSON.stringify(maoNaFrente(tela))}, partes:${partes},
    desenhar: function (fn) { desenhos.push(fn); },
    naTela: function (x, y) { return { x: x, y: y, escala: 1 }; },
    maos: [],
    // na foto, todo gesto acabou de acontecer: mostra o depois dele
    gesto: function () { return ${instante} - 0.2; },
    maoEm: function () { return mao; },
    prender: function (op) { op = op || {}; var c = contas(); return { em: function (t) { var p = c.preso(t, op); return p && { x: p.x, y: p.y, rad: p.rad, angulo: p.rad * 180 / Math.PI, vx: p.vx, vy: p.vy, vrad: p.vrad, velocidade: p.velocidade, largura: p.largura, visivel: p.visivel }; }, balanco: function (t, o) { return c.balanco(t, comPonto(op, o)); }, soltar: function (t, ts, o) { return c.soltar(t, ts, comPonto(op, o)); }, giro: function (t, g, o) { return c.giro(t, comLado(g), comPonto(op, o)); }, sentido: function () { return 1; } }; },
    papel: function (op) { op = op || {}; var abre = 0.4 * (op.largura || 540); var p = P.papel({ esquerda: contas(-abre), direita: contas(abre) }, op); return { em: p.em, desenhar: function (g, t, folha, o) { return p.desenhar(g, t, folha, { k: 1, ox: 0, oy: 0 }, o); }, completou: p.completou }; },
    corda: function (op) { var c = P.corda(contas(), op || {}); return { em: c.em, desenhar: function (g, t, o) { var r = c.em(t); if (r) P.desenharCorda(g, r.pontos, o); return r; } }; },
    sombraNaMao: function (t, op) { var el = document.querySelector(sel); if (!el) return null; var c = el.querySelector('canvas.sobre-a-mao'); if (!c) { c = document.createElement('canvas'); c.width = 1080; c.height = 1920; c.className = 'sobre-a-mao'; c.style.cssText = 'position:absolute;left:0;top:0;width:1080px;height:1920px'; el.appendChild(c); } return P.sombraNaMao(c.getContext('2d'), mao, op); },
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
    await ffmpegOk(['-y', '-ss', '0.5', '-i', caminho, '-frames:v', '1', '-vf', await filtroDoQuadroDe(caminho), '-q:v', '3', fonte]);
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

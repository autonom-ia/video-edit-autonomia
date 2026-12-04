// Páginas e imagens de apoio do carrossel: a folha com todos os slides, a capa no tamanho em que
// aparece no perfil e a página que o aluno abre para ver e aprovar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { folhaDeQuadros, fotografarHtml } from './chrome.mjs';
import { tokensCss } from './marca.mjs';
import { escaparHtml as e } from './texto.mjs';

export function folhaDosSlides(imagens, saida) {
  return folhaDeQuadros(imagens, saida, { colunas: Math.min(5, imagens.length), larguraCelula: 324, alturaCelula: 405, rotulos: imagens.map((_, i) => `${i + 1}`) });
}

// O perfil mostra a capa cortada em 3:4, pequena, no meio de outros posts. É ali que o título precisa ser lido.
export async function capaNoPerfil(capa, saida) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;background:#fff}main{display:grid;grid-template-columns:repeat(3,388px);gap:3px}
    div{height:517px;background:#d9dde3}img{width:388px;height:517px;object-fit:cover;display:block}
  </style></head><body><main><div></div><img src="${e(pathToFileURL(capa).href)}"><div></div></main></body></html>`;
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-perfil-'));
  try {
    const arquivo = path.join(pasta, 'perfil.html');
    fs.writeFileSync(arquivo, html, 'utf8');
    await fotografarHtml(arquivo, saida, { largura: 1170, altura: 517 });
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
  return saida;
}

export function paginaDoCarrossel({ nomes, legenda, marca }) {
  const slides = nomes.map((n, i) => `<figure><img src="${e(n)}" alt="Slide ${i + 1}"><figcaption>${i + 1} de ${nomes.length}</figcaption></figure>`).join('\n');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seu carrossel</title>
<style>
:root { ${tokensCss(marca)} }
* { box-sizing: border-box; }
body { margin: 0; background: #eceef0; color: #1a1a1a; font: 500 22px/1.5 system-ui, sans-serif; }
main { max-width: 1180px; margin: 0 auto; padding: 32px 24px 64px; }
h1 { font-size: 38px; line-height: 1.15; margin: 0 0 8px; }
h2 { font-size: 28px; margin: 48px 0 12px; }
p { margin: 0 0 12px; }
.slides { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 24px; }
figure { margin: 0; }
img { width: 100%; display: block; border-radius: 12px; box-shadow: 0 2px 14px rgba(0, 0, 0, .14); }
figcaption { text-align: center; font-size: 19px; padding-top: 8px; color: #555; }
.perfil { max-width: 560px; border-radius: 0; }
.post { white-space: pre-wrap; background: #fff; border-radius: 16px; padding: 24px 28px; max-width: 720px; overflow-wrap: anywhere; }
</style></head>
<body><main>
<h1>Seu carrossel</h1>
<p>Leia os slides na ordem, do 1 ao ${nomes.length}.</p>
<div class="slides">
${slides}
</div>
<h2>A capa no seu perfil</h2>
<p>É deste tamanho que ela aparece no celular, no meio dos seus outros posts.</p>
<img class="perfil" src="capa-no-perfil.png" alt="A capa no tamanho do perfil">
<h2>O texto do post</h2>
<div class="post">${e(legenda.trim())}</div>
<h2>Gostou?</h2>
<p>Volte para a conversa e responda. Quer mudar alguma coisa? É só dizer o número do slide e o que mudar.</p>
</main></body></html>
`;
}

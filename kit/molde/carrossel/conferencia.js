// Roda dentro de cada slide, no navegador escondido. Primeiro acerta o tamanho das letras
// (a fonte de cada aluno ocupa um espaço diferente); depois confere se tudo se lê no celular.
// O resultado fica em <body data-conferencia="...">, que o estúdio lê.
(function () {
  var LIMITES = window.__limites;
  var slide = document.querySelector('.slide');

  function textos() {
    var lista = [];
    var andar = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    while (andar.nextNode()) {
      var no = andar.currentNode;
      var pai = no.parentElement;
      if (!no.textContent.trim() || pai.closest('style')) continue;
      var faixa = document.createRange();
      faixa.selectNodeContents(no);
      var caixas = Array.prototype.slice.call(faixa.getClientRects()).filter(function (r) { return r.width > 0 && r.height > 0; });
      if (caixas.length) lista.push({ no: no, pai: pai, caixas: caixas, trecho: no.textContent.trim().slice(0, 40) });
    }
    return lista;
  }

  function cabe() {
    var corpo = slide.querySelector('.corpo');
    if (!corpo) return true;
    var area = corpo.getBoundingClientRect();
    var alto = area.top + parseFloat(getComputedStyle(corpo).paddingTop);
    return Array.prototype.every.call(corpo.querySelectorAll('*'), function (el) {
      if (el.tagName === 'SPAN' || el.tagName === 'B') return true;
      var r = el.getBoundingClientRect();
      return r.top >= alto - 1 && r.bottom <= area.bottom + 1 && r.right <= area.right + 1 && el.scrollWidth <= el.clientWidth + 1;
    });
  }

  // Diminui as letras marcadas, 4% por vez e todas juntas, até o mínimo de cada uma.
  function ajustar() {
    var alvos = Array.prototype.slice.call(slide.querySelectorAll('[data-ajuste]'));
    var mudou = true;
    while (!cabe() && mudou) {
      mudou = false;
      alvos.forEach(function (el) {
        var atual = parseFloat(getComputedStyle(el).fontSize);
        var minimo = Number(el.dataset.ajuste);
        if (atual > minimo) {
          el.style.fontSize = Math.max(minimo, Math.floor(atual * 0.96)) + 'px';
          mudou = true;
        }
      });
    }
  }

  function cor(texto) {
    var i = texto.indexOf('(');
    if (i === -1 || texto.indexOf('rgb') !== 0) return null;
    var n = texto.slice(i + 1, -1).split(',').map(Number);
    return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 };
  }
  function luz(c) {
    var l = [c.r, c.g, c.b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  // Fundo chapado atrás do texto, ou null quando há foto ou degradê (aí quem julga é o olho).
  function fundoDe(el) {
    for (var e = el; e && e !== document.documentElement; e = e.parentElement) {
      var st = getComputedStyle(e);
      if (st.backgroundImage !== 'none' || e.hasAttribute('data-sobre-foto')) return null;
      var c = cor(st.backgroundColor);
      if (c && c.a === 1) return c;
      if (c && c.a > 0) return null;
    }
    return null;
  }

  function conferir() {
    var problemas = [];
    var anotar = function (p) { if (problemas.indexOf(p) === -1) problemas.push(p); };
    textos().forEach(function (t) {
      var st = getComputedStyle(t.pai);
      var tamanho = parseFloat(st.fontSize);
      var minimo = t.pai.closest('[data-pequeno]') ? LIMITES.pequena : LIMITES.fonte;
      if (tamanho < minimo) anotar('letra pequena em "' + t.trecho + '": ' + tamanho + ' px, e o mínimo é ' + minimo);
      t.caixas.forEach(function (r) {
        if (r.left < 40 || r.right > innerWidth - 40 || r.top < 40 || r.bottom > innerHeight - 40) anotar('o texto "' + t.trecho + '" passa da borda');
      });
      var frente = cor(st.color);
      var fundo = fundoDe(t.pai);
      if (frente && fundo) {
        var a = luz(frente), b = luz(fundo);
        var contraste = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        var pede = tamanho >= 56 ? LIMITES.contrasteGrande : LIMITES.contraste;
        if (contraste < pede) anotar('pouco contraste em "' + t.trecho + '": ' + contraste.toFixed(1) + ', e o mínimo é ' + pede);
      }
    });
    if (!cabe()) anotar('o texto não cabe no slide: encurte, ou divida em dois slides');
    Array.prototype.forEach.call(slide.querySelectorAll('img'), function (img) {
      var nome = decodeURIComponent(img.src.split('/').pop());
      if (!img.complete || !img.naturalWidth) { anotar('a imagem ' + nome + ' não abriu'); return; }
      if (img.hasAttribute('data-logo')) return;
      var r = img.getBoundingClientRect();
      var sx = r.width / img.naturalWidth, sy = r.height / img.naturalHeight;
      var escala = getComputedStyle(img).objectFit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
      if (img.closest('.print') && r.width < 500 && r.height < 500) anotar('a imagem ' + nome + ' ficou pequena demais para ler: encurte o texto do slide ou recorte a imagem');
      if (escala > LIMITES.esticada) anotar('a imagem ' + nome + ' é pequena e vai sair borrada (esticada ' + escala.toFixed(1) + ' vezes): use uma maior');
    });
    document.body.setAttribute('data-conferencia', encodeURIComponent(JSON.stringify(problemas)));
  }

  window.addEventListener('load', function () {
    document.fonts.ready.then(function () { ajustar(); conferir(); });
  });
})();

// Roda dentro de cada slide, no navegador escondido. Escolhe o fundo do logo, acerta o tamanho das
// letras (a fonte de cada aluno ocupa um espaço diferente) e confere se tudo se lê no celular.
// O resultado fica num elemento no fim da página, que o estúdio lê (slides.mjs, problemasDoDom).
(function () {
  var LIMITES = window.__limites;
  var slide = document.querySelector('.slide');
  var lista = function (x) { return Array.prototype.slice.call(x); };

  // ---------- cores ----------
  // O próprio navegador converte a cor, em qualquer formato (rgb, color-mix, oklch...).
  var ponto = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  var conhecidas = {};
  function cor(texto) {
    if (!texto || texto === 'none' || texto.indexOf('url') === 0) return null;
    if (!conhecidas[texto]) {
      ponto.clearRect(0, 0, 1, 1);
      ponto.fillStyle = '#000';
      ponto.fillStyle = texto;
      ponto.fillRect(0, 0, 1, 1);
      var d = ponto.getImageData(0, 0, 1, 1).data;
      conhecidas[texto] = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    }
    return conhecidas[texto];
  }
  function sobre(frente, fundo, parte) {
    var m = function (c) { return frente[c] * parte + fundo[c] * (1 - parte); };
    return { r: m('r'), g: m('g'), b: m('b'), a: 1 };
  }
  // Transparência do elemento somada à de quem está em volta dele.
  function opacidade(el) {
    var total = 1;
    for (var e = el; e && e !== document.body; e = e.parentElement) total *= Number(getComputedStyle(e).opacity);
    return total;
  }
  function luz(c) {
    var l = [c.r, c.g, c.b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  function contraste(a, b) {
    var x = luz(a), y = luz(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  // ---------- logo ----------
  // Logo branco some no papel, e logo preto some no fundo escuro. Conta quantos pontos do logo
  // aparecem em cada fundo e, se precisar, põe uma chapa atrás dele.
  function acertarLogo(img) {
    var tela = document.createElement('canvas');
    tela.width = 120;
    tela.height = Math.max(1, Math.round(120 * img.naturalHeight / img.naturalWidth));
    var desenho = tela.getContext('2d');
    desenho.drawImage(img, 0, 0, tela.width, tela.height);
    var p = desenho.getImageData(0, 0, tela.width, tela.height).data;
    var visiveis = [];
    for (var i = 0; i < p.length; i += 4) if (p[i + 3] > 128) visiveis.push({ r: p[i], g: p[i + 1], b: p[i + 2] });
    if (!visiveis.length || visiveis.length > p.length / 4 * 0.98) return; // sem transparência, o logo já traz o próprio fundo
    var aparece = function (fundo) { return visiveis.filter(function (v) { return contraste(v, fundo) >= 1.8; }).length / visiveis.length; };
    var atual = cor(getComputedStyle(document.body).backgroundColor);
    if (aparece(atual) >= 0.6) return;
    var chapas = ['rgb(255, 255, 255)', 'rgb(20, 20, 20)'].sort(function (a, b) { return aparece(cor(b)) - aparece(cor(a)); });
    if (aparece(cor(chapas[0])) <= aparece(atual)) return;
    img.parentElement.classList.add('chapa');
    img.parentElement.style.background = chapas[0];
  }

  // ---------- tamanho das letras ----------
  // Quanto o conteúdo passa da largura do elemento. Com letra de enfeite dentro, que pode sair, conta só
  // o texto de verdade que está direto nele.
  function passaDaLargura(el) {
    if (getComputedStyle(el).display === 'inline') return 0;
    if (!el.querySelector('[data-enfeite]')) return el.scrollWidth - el.clientWidth;
    var borda = el.getBoundingClientRect().right;
    var pior = 0;
    var andar = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (andar.nextNode()) {
      var pai = andar.currentNode.parentElement;
      if (!andar.currentNode.textContent.trim() || pai.closest('[data-enfeite], style, svg')) continue;
      var caixa = pai;
      while (caixa !== el && getComputedStyle(caixa).display === 'inline') caixa = caixa.parentElement;
      if (caixa !== el) continue; // o elemento de dentro é medido na vez dele
      var faixa = document.createRange();
      faixa.selectNodeContents(andar.currentNode);
      lista(faixa.getClientRects()).forEach(function (r) { pior = Math.max(pior, r.right - borda); });
    }
    return pior;
  }

  // O que não coube: { el, quanto }, ou null.
  function naoCabe() {
    var corpo = slide.querySelector('.corpo');
    if (!corpo) return null;
    var area = corpo.getBoundingClientRect();
    var alto = area.top + parseFloat(getComputedStyle(corpo).paddingTop);
    var pior = null;
    lista(corpo.querySelectorAll('*')).forEach(function (el) {
      if (['SPAN', 'B', 'I', 'STRONG', 'EM', 'STYLE', 'BR'].indexOf(el.tagName) !== -1 || (el.ownerSVGElement)) return;
      // Letra de enfeite pode sair da área, e o que está escondido não ocupa lugar.
      if (el.closest('[data-enfeite]') || !el.getClientRects().length) return;
      var r = el.getBoundingClientRect();
      var quanto = Math.max(alto - r.top, r.bottom - area.bottom, r.right - area.right, passaDaLargura(el));
      if (quanto > 1 && (!pior || quanto > pior.quanto)) pior = { el: el, quanto: quanto };
    });
    return pior;
  }

  // Diminui as letras marcadas, 4% por vez e todas juntas, até o mínimo de cada uma.
  function ajustar() {
    var alvos = lista(slide.querySelectorAll('[data-ajuste]'));
    var mudou = true;
    while (naoCabe() && mudou) {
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

  // ---------- conferência ----------
  function textos() {
    var achados = [];
    var andar = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    while (andar.nextNode()) {
      var no = andar.currentNode;
      var pai = no.parentElement;
      if (!no.textContent.trim() || pai.closest('style, title, desc, defs')) continue;
      var st = getComputedStyle(pai);
      if (st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
      var faixa = document.createRange();
      faixa.selectNodeContents(no);
      var caixas = lista(faixa.getClientRects()).filter(function (r) { return r.width > 0 && r.height > 0; });
      if (caixas.length) achados.push({ pai: pai, st: st, caixas: caixas, trecho: no.textContent.trim().slice(0, 40) });
    }
    return achados;
  }

  // Quanto o elemento aparece maior ou menor do que a letra dele diz (SVG encaixado, transform: scale).
  function escala(el) {
    if (el.getScreenCTM && el.ownerSVGElement) {
      var m = el.getScreenCTM();
      return Math.sqrt(m.a * m.a + m.b * m.b);
    }
    var total = 1;
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      var t = getComputedStyle(e).transform;
      if (t !== 'none') {
        var d = new DOMMatrix(t);
        total *= Math.sqrt(d.a * d.a + d.b * d.b);
      }
    }
    return total;
  }

  // Cartão pintado com ::before ou ::after que ocupa o elemento todo: { cor, parte }, 'imagem' ou null.
  function pinturaDoPseudo(el) {
    var caixa = el.getBoundingClientRect();
    var achada = null;
    ['::before', '::after'].forEach(function (qual) {
      var st = getComputedStyle(el, qual);
      if (st.content === 'none' || st.content === 'normal') return;
      // Selo pequeno, ou na linha do texto (largura "auto"), não é o fundo do cartão.
      if (!(parseFloat(st.width) >= caixa.width * 0.8 && parseFloat(st.height) >= caixa.height * 0.8)) return;
      if (Number(st.opacity) === 0) return;
      if (st.backgroundImage !== 'none') achada = 'imagem';
      else if (cor(st.backgroundColor).a > 0) achada = { cor: cor(st.backgroundColor), parte: cor(st.backgroundColor).a * Number(st.opacity) };
    });
    return achada;
  }

  // A cor que está atrás do texto, ou null quando é foto ou degradê (aí quem julga é o olho).
  function fundoAtras(t) {
    var r = t.caixas[0];
    var pilha = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    var camadas = [];
    var base = null;
    for (var k = Math.max(0, pilha.indexOf(t.pai)); k < pilha.length && !base; k += 1) {
      var el = pilha[k];
      var st = getComputedStyle(el);
      if (['IMG', 'CANVAS', 'image', 'VIDEO'].indexOf(el.tagName) !== -1) return null;
      var pinturas = [];
      if (el.ownerSVGElement) {
        if (['text', 'tspan', 'g'].indexOf(el.tagName) !== -1 || st.fill === 'none') continue;
        if (!cor(st.fill)) return null;
        pinturas.push({ cor: cor(st.fill), parte: cor(st.fill).a * Number(st.fillOpacity) * opacidade(el) });
      } else {
        var pseudo = pinturaDoPseudo(el);
        if (pseudo === 'imagem' || st.backgroundImage !== 'none') return null;
        if (pseudo) pinturas.push({ cor: pseudo.cor, parte: pseudo.parte * opacidade(el) });
        pinturas.push({ cor: cor(st.backgroundColor), parte: cor(st.backgroundColor).a * opacidade(el) });
      }
      pinturas.forEach(function (c) {
        if (base || c.parte === 0) return;
        if (c.parte > 0.99) base = c.cor;
        else camadas.push(c);
      });
    }
    return camadas.reverse().reduce(function (fundo, c) { return sobre(c.cor, fundo, c.parte); }, base || cor(getComputedStyle(document.body).backgroundColor));
  }

  // Uma caixa pintada, uma imagem ou outro texto por cima deste. Risco fino, como em preço cortado, não conta.
  function coberto(t, pais) {
    return t.caixas.some(function (r) {
      var pilha = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return pilha.slice(0, Math.max(0, pilha.indexOf(t.pai))).some(function (el) {
        if (t.pai.contains(el)) return false;
        var e = el.getBoundingClientRect();
        if (Math.min(e.bottom, r.bottom) - Math.max(e.top, r.top) < r.height * 0.4) return false;
        return el.tagName === 'IMG' || pais.indexOf(el) !== -1 || (!el.ownerSVGElement && cor(getComputedStyle(el).backgroundColor).a === 1);
      });
    });
  }

  function cortado(t, tamanho) {
    for (var e = t.pai; e && e !== document.body; e = e.parentElement) {
      if (getComputedStyle(e).overflow === 'visible' || e.ownerSVGElement) continue;
      var area = e.getBoundingClientRect();
      var folga = tamanho * 0.3;
      if (t.caixas.some(function (r) { return r.right > area.right + 2 || r.left < area.left - 2 || r.bottom > area.bottom + folga || r.top < area.top - folga; })) return true;
    }
    return false;
  }

  function nomeDaImagem(img) {
    var nome = img.src.indexOf('data:') === 0 ? 'embutida' : img.src.split('/').pop();
    try { return decodeURIComponent(nome); } catch (erro) { return nome; }
  }

  // Imagem que o HTML do assistente puxa de fora de midia/ e slides/: o estúdio não percebe quando ela
  // muda, e o slide sairia com a antiga. Devolve os endereços.
  function imagensDeFora() {
    var base = document.baseURI;
    var achados = [];
    var anotar = function (endereco) {
      if (!endereco || endereco.indexOf('data:') === 0 || endereco.indexOf('#') === 0) return;
      var inteiro = new URL(endereco, base).href;
      if (inteiro.indexOf(base + 'midia/') === 0 || inteiro.indexOf(base + 'slides/') === 0 || inteiro.indexOf(base + '#') === 0) return;
      achados.push(inteiro);
    };
    var doFundo = function (st) {
      [st.backgroundImage, st.maskImage, st.borderImageSource, st.listStyleImage, st.content].forEach(function (valor) {
        String(valor || '').split('url("').slice(1).forEach(function (resto) { anotar(resto.split('")')[0]); });
      });
    };
    lista(slide.querySelectorAll('.arte, .desenho, .t-emoldurado .miolo')).concat(slide.matches('.t-livre') ? [slide] : []).forEach(function (area) {
      [area].concat(lista(area.querySelectorAll('*'))).forEach(function (el) {
        if (el.tagName === 'IMG') anotar(el.currentSrc || el.src);
        if (el.tagName === 'image') anotar(el.href.baseVal);
        [null, '::before', '::after'].forEach(function (qual) { doFundo(getComputedStyle(el, qual)); });
      });
    });
    return achados;
  }

  function conferir() {
    var problemas = [];
    var anotar = function (p) { if (problemas.indexOf(p) === -1) problemas.push(p); };
    var achados = textos();
    var imagens = lista(slide.querySelectorAll('img'));
    if (!achados.length && !imagens.length && !slide.querySelector('svg')) anotar('o slide está vazio');
    var pais = achados.map(function (t) { return t.pai; });
    achados.forEach(function (t) {
      // Letra usada como desenho (um "?" gigante) não precisa ser lida: data-enfeite.
      if (t.pai.closest('[data-enfeite]')) return;
      var tamanho = parseFloat(t.st.fontSize) * escala(t.pai);
      var minimo = t.pai.closest('[data-pequeno]') ? LIMITES.pequena : LIMITES.fonte;
      if (tamanho < minimo - 0.5) anotar('letra pequena em "' + t.trecho + '": ' + Math.round(tamanho) + ' px, e o mínimo é ' + minimo);
      if (t.caixas.some(function (r) { return r.left < 40 || r.right > innerWidth - 40 || r.top < 40 || r.bottom > innerHeight - 40; })) anotar('o texto "' + t.trecho + '" passa da borda');
      if (cortado(t, tamanho)) anotar('o texto "' + t.trecho + '" está cortado');
      if (coberto(t, pais)) anotar('tem alguma coisa por cima do texto "' + t.trecho + '"');
      var frente = cor(t.pai.ownerSVGElement ? t.st.fill : t.st.color);
      var fundo = fundoAtras(t);
      if (frente && fundo) {
        var parte = frente.a * opacidade(t.pai) * (t.pai.ownerSVGElement ? Number(t.st.fillOpacity) : 1);
        var c = contraste(sobre(frente, fundo, parte), fundo);
        var pede = tamanho >= 56 ? LIMITES.contrasteGrande : LIMITES.contraste;
        if (c < pede) anotar('pouco contraste em "' + t.trecho + '": ' + c.toFixed(1) + ', e o mínimo é ' + pede);
      }
    });
    var sobra = naoCabe();
    if (sobra) {
      var oque = achados.filter(function (t) { return sobra.el.contains(t.pai) && !t.pai.closest('[data-enfeite]'); })
        .map(function (t) { return t.trecho; }).join(' ').slice(0, 40);
      anotar('não cabe no slide: ' + (oque ? '"' + oque + '"' : 'o desenho <' + sobra.el.tagName.toLowerCase() + '>') + ' passa ' + Math.ceil(sobra.quanto) + ' px. Encurte, ou divida em dois slides');
    }
    imagensDeFora().forEach(function (endereco) {
      var nome = endereco.split('/').pop();
      try { nome = decodeURIComponent(nome); } catch (erro) { /* fica como está */ }
      anotar('a imagem ' + nome + ' está fora da pasta midia/ do projeto: copie para lá e escreva midia/<arquivo>');
    });
    imagens.forEach(function (img) {
      var nome = nomeDaImagem(img);
      if (!img.complete || !img.naturalWidth) { anotar('a imagem ' + nome + ' não abriu'); return; }
      if (img.hasAttribute('data-logo')) return;
      var r = img.getBoundingClientRect();
      var sx = r.width / img.naturalWidth, sy = r.height / img.naturalHeight;
      var esticada = getComputedStyle(img).objectFit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
      if (img.closest('.print') && r.width < LIMITES.printLargura && sx < 0.9) anotar('a imagem ' + nome + ' ficou com ' + Math.round(r.width) + ' px de largura, e a letra dela não se lê no celular: recorte só o pedaço que importa (mais largo que alto) ou refaça como conversa');
      if (esticada > LIMITES.esticada) anotar('a imagem ' + nome + ' é pequena e vai sair borrada (esticada ' + esticada.toFixed(1) + ' vezes): use uma maior');
    });
    return problemas;
  }

  function entregar(problemas) {
    var saida = document.createElement('p');
    saida.hidden = true;
    // Montado em pedaços para este código não ser confundido com o resultado.
    saida.textContent = '@@' + 'CONFERIDO:' + encodeURIComponent(JSON.stringify(problemas)) + ':FIM' + '@@';
    document.documentElement.appendChild(saida);
  }

  window.addEventListener('load', function () {
    document.fonts.ready.then(function () {
      var logo = slide.querySelector('img[data-logo]');
      if (logo && logo.naturalWidth) {
        try { acertarLogo(logo); } catch (erro) { /* sem ler os pontos do logo, ele fica como está */ }
      }
      ajustar();
      entregar(conferir());
    }).catch(function (erro) { entregar(['a conferência do slide falhou: ' + erro.message]); });
  });
})();

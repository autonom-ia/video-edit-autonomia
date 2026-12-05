/* Motor de animação do Reel. Lê os dados de <script id="dados-reel"> e monta uma linha do tempo GSAP.
   Determinístico: nada aleatório, nenhum relógio, nenhum timer, nenhuma repetição infinita, nenhum fetch.
   Gerado pelo estúdio a partir de kit/molde/reel/animacao.js. */
(function () {
  var D = JSON.parse(document.getElementById('dados-reel').textContent);
  var tl = gsap.timeline({ paused: true });
  var P = 'power3.out';
  var existe = function (sel) { return document.querySelector(sel) !== null; };

  // estados iniciais
  tl.set('.cap', { opacity: 0, visibility: 'hidden' }, 0);
  tl.set('.tela', { opacity: 0, visibility: 'hidden' }, 0);
  if (existe('#cta-selo')) tl.set('#cta-selo', { opacity: 0, visibility: 'hidden' }, 0);
  tl.set('#zoom', { scale: 1 }, 0);
  // zoom em volta do centro do rosto (medido no take); sem medida, vale o do estilo.css
  if (D.zoomOrigem) tl.set('#zoom', { transformOrigin: D.zoomOrigem.x + 'px ' + D.zoomOrigem.y + 'px' }, 0);

  // faixa clara, rosto e legenda andam juntos: a costura sobe e desce suave
  D.faixas.forEach(function (f) {
    var clip = 'inset(0px 0px ' + (1920 - f.altura) + 'px 0px)';
    var costura = f.altura > 0 && f.altura < 1920 ? 1 : 0;
    var capVars = { y: f.capY, '--cap-tx': f.capTexto, '--cap-sh': f.capSombra };
    if (f.d === 0) {
      tl.set('#faixa', { clipPath: clip }, f.t);
      tl.set('#costura', { y: f.altura, opacity: costura }, f.t);
      tl.set('#cam', { y: f.camY }, f.t);
      tl.set('#caps', capVars, f.t);
      return;
    }
    tl.to('#faixa', { clipPath: clip, duration: f.d, ease: D.ease }, f.t);
    tl.to('#costura', { y: f.altura, opacity: costura, duration: f.d, ease: D.ease }, f.t);
    if (f.altura !== 1920) tl.to('#cam', { y: f.camY, duration: f.d, ease: D.ease }, f.t);
    tl.to('#caps', { y: f.capY, duration: f.d, ease: D.ease }, f.t);
    tl.to('#caps', { '--cap-tx': f.capTexto, '--cap-sh': f.capSombra, duration: 0.12 }, f.t + f.d * 0.5);
  });

  // zoom: abertura, soco (punch) e zoom lento, nunca passando de 1,16 no pico
  D.zoom.forEach(function (z) {
    if (z.de !== undefined) tl.fromTo('#zoom', { scale: z.de }, { scale: z.para, duration: z.dur, ease: z.ease }, z.t);
    else tl.to('#zoom', { scale: z.para, duration: z.dur, ease: z.ease }, z.t);
  });

  // gancho: já está inteiro no quadro 0 e assenta
  if (existe('.gancho-titulo')) {
    tl.fromTo('.gancho-titulo', { scale: 1.04, transformOrigin: '0% 0%' }, { scale: 1, duration: 0.6, ease: 'expo.out' }, 0);
    if (existe('.enf-t')) tl.fromTo('.enf-t', { scale: 1.12 }, { scale: 1, duration: 0.35, ease: P }, 0.05);
    tl.to('#gancho', { opacity: 0, y: -20, duration: 0.3, ease: 'power2.in' }, Math.max(0.1, D.gancho.fim - 0.3));
  }

  // telas livres registram aqui a própria animação: window.__telaLivre['t03'] = function (tl, ctx) {...}
  var livres = window.__telaLivre || {};

  // Desenho por quadro (three.js, objeto que segue a mão): a tela chama ctx.desenhar(fn) e fn(t)
  // roda a cada quadro em que a tela está no ar, depois de a linha do tempo chegar em t
  // (evento hf-seek do HyperFrames). Determinístico: tudo sai do tempo t.
  // Na prévia que toca (sem hf-seek a cada quadro), o onUpdate da linha do tempo faz o mesmo.
  var SAIDA = D.saidaTela || 0.36;
  var desenhos = [];
  // Um desenho que dá erro não para os outros nem o quadro: o erro vai para o console (uma vez por
  // desenho) e o desenho segue tentando nos quadros seguintes (o resultado só depende de t).
  var desenharEm = function (t) {
    desenhos.forEach(function (d) {
      if (t < d.de - 1e-6 || t > d.ate + 1e-6) return;
      try { d.fn(t); } catch (erro) {
        if (!d.avisado) { d.avisado = true; if (window.console) window.console.error('Desenho da tela ' + d.tela + ' deu erro e foi pulado neste quadro: ' + (erro && erro.message ? erro.message : erro)); }
      }
    });
  };
  // A linha do tempo vai ao tempo antes do desenho: o desenho lê o zoom, a câmera e a chegada da
  // tela do quadro certo, mesmo que o HyperFrames avise o hf-seek antes de mover a linha do tempo.
  // No render ela já está lá (o HyperFrames move a linha do tempo primeiro), e isto não muda nada.
  window.addEventListener('hf-seek', function (ev) {
    var t = Number(ev.detail && ev.detail.time) || 0;
    var agora = desenhos.length && typeof tl.totalTime === 'function' ? tl.totalTime() : t;
    if (typeof agora === 'number' && Math.abs(agora - t) > 1e-6) tl.totalTime(t, true);
    desenharEm(t);
  });
  tl.eventCallback('onUpdate', function () { if (desenhos.length) desenharEm(tl.time()); });

  // Ponto do take (1080 x 1920) -> ponto dentro da tela agora, com o zoom e a câmera do momento.
  // A conta é feita na moldura da própria tela (é ali que left, top, x e y de um filho dela caem):
  // - tela na frente: a moldura não tem zoom, então o zoom e a câmera entram na conta;
  // - tela atrás da pessoa: a moldura já está dentro do #zoom e cresce junto, então o zoom não
  //   entra duas vezes;
  // - chegada padrão (de 94%, 26 px abaixo) e saída: o que a tela anda é descontado.
  // offsetWidth é a largura sem transformação; getBoundingClientRect, a de agora.
  var naTelaDe = function (moldura) {
    return function (x, y) {
      var caixa = moldura || document.getElementById('root');
      var ref = caixa.getBoundingClientRect();
      var take = document.getElementById('take').getBoundingClientRect();
      var k = (caixa.offsetWidth || 1080) / (ref.width || 1080);
      return { x: (take.left - ref.left + x * take.width / 1080) * k, y: (take.top - ref.top + y * take.height / 1920) * k, escala: take.width * k / 1080 };
    };
  };

  // Mãos medidas pelo ./estudio maos: quadros [{ t, maos: [{ palma, tamanho, angulo, pontos }] }].
  // qual: 'maior' (a mais perto da câmera, o padrão), 'esquerda' ou 'direita' (da tela).
  // As duas mãos são seguidas juntas, de quadro em quadro, e cada uma tem um dono fixo:
  // - com as duas no quadro, a da esquerda da tela é a esquerda e a outra é a direita;
  // - com uma só, ela fica com a mão que estava perto; longe das duas, vai para a mão ainda não vista
  //   (se está do lado dela) ou, se as duas já foram vistas, só depois de alguns quadros seguidos no
  //   mesmo lugar (um borrão de um quadro não leva o objeto embora).
  // 'maior' é a mão maior no primeiro quadro com mão; depois é sempre essa mesma.
  // Assim a outra mão nunca toma o lugar da seguida quando esta some (borrou, virou a palma para
  // cima): o quadro fica sem esta mão, em vez de o objeto pular de mão.
  var distancia = function (a, b) { return Math.hypot(a.palma[0] - b.palma[0], a.palma[1] - b.palma[1]); };
  // quanto a mesma mão anda entre dois quadros seguidos (px do take)
  var passo = function (anterior) { return Math.max(200, 2.5 * anterior.m.tamanho); };
  // quanto ela pode ter andado sem ser vista: cresce com o tempo, mas com teto, para nunca cobrir a
  // distância até a outra mão
  var ALCANCE_EXTRA_MAX = 250;
  var alcance = function (anterior, dt) { return passo(anterior) + Math.min(ALCANCE_EXTRA_MAX, 600 * Math.max(0, dt)); };
  var perto = function (anterior, m) { return Boolean(anterior) && distancia(anterior.m, m) <= passo(anterior); };
  var cabe = function (anterior, m, t) { return !anterior || distancia(anterior.m, m) <= alcance(anterior, t - anterior.t); };
  // quadros seguidos, perto um do outro, para uma mão que reaparece longe virar dona de novo
  var CONFIRMAR = 3;
  // A mesma mão achada duas vezes no quadro (uma caixa pequena dentro da grande) conta uma vez só:
  // fica a maior. Mesma regra do kit/py/maos.py (MESMA_MAO), para maos.json medidos antes dela.
  var caixaDaMao = function (m) {
    var c = [Infinity, Infinity, -Infinity, -Infinity];
    m.pontos.forEach(function (p) { c[0] = Math.min(c[0], p[0]); c[1] = Math.min(c[1], p[1]); c[2] = Math.max(c[2], p[0]); c[3] = Math.max(c[3], p[1]); });
    return c;
  };
  var area = function (c) { return Math.max(0, c[2] - c[0]) * Math.max(0, c[3] - c[1]); };
  var mesmaMao = function (a, b) {
    var ca = caixaDaMao(a), cb = caixaDaMao(b);
    var inter = Math.max(0, Math.min(ca[2], cb[2]) - Math.max(ca[0], cb[0])) * Math.max(0, Math.min(ca[3], cb[3]) - Math.max(ca[1], cb[1]));
    var menor = Math.min(area(ca), area(cb));
    return menor > 0 && inter / menor > 0.4;
  };
  var semRepetidas = function (lista) {
    var ordem = (lista || []).slice().sort(function (a, b) { return area(caixaDaMao(b)) - area(caixaDaMao(a)); });
    var ficam = [];
    ordem.forEach(function (m) { if (!ficam.some(function (f) { return mesmaMao(f, m); })) ficam.push(m); });
    return ficam;
  };
  var OUTRO = { esquerda: 'direita', direita: 'esquerda' };
  // Segue as duas mãos e devolve, por quadro, { t, esquerda: mão|null, direita: mão|null }.
  var seguirDuas = function (quadros) {
    var ult = { esquerda: null, direita: null };
    // mão que reaparece longe de onde estava, ainda sem dono: [{ t, m }] por lado
    var espera = { esquerda: [], direita: [] };
    var saida = [];
    // Uma mão longe de onde esta estava vira dela depois de CONFIRMAR quadros seguidos, perto um do
    // outro. Os quadros da espera também ganham a mão (a série sai de todos os quadros de uma vez).
    var confirmar = function (lado, q, m) {
      var lista = espera[lado];
      var ultima = lista[lista.length - 1];
      if (ultima && q.t - ultima.t <= 0.1 + 1e-6 && distancia(ultima.m, m) <= passo(ultima)) lista.push({ t: q.t, m: m });
      else espera[lado] = lista = [{ t: q.t, m: m }];
      if (lista.length < CONFIRMAR) return false;
      lista.forEach(function (x) {
        saida.forEach(function (s) { if (s.t === x.t && !s[lado] && s[OUTRO[lado]] !== x.m) s[lado] = x.m; });
      });
      espera[lado] = [];
      return true;
    };
    (quadros || []).forEach(function (q) {
      var lista = (q.maos || []).slice().sort(function (a, b) { return a.palma[0] - b.palma[0]; });
      var dono = { esquerda: null, direita: null };
      if (lista.length >= 2) {
        // as duas no quadro: a da esquerda da tela é a esquerda
        var e = lista[0], d = lista[lista.length - 1];
        if (cabe(ult.esquerda, e, q.t) || confirmar('esquerda', q, e)) dono.esquerda = e;
        if (cabe(ult.direita, d, q.t) || confirmar('direita', q, d)) dono.direita = d;
      } else if (lista.length === 1) {
        var m = lista[0];
        var pe = perto(ult.esquerda, m), pd = perto(ult.direita, m);
        var lado = null;
        if (pe && pd) lado = distancia(ult.esquerda.m, m) <= distancia(ult.direita.m, m) ? 'esquerda' : 'direita';
        else if (pe || pd) lado = pe ? 'esquerda' : 'direita';
        else if (!ult.esquerda && !ult.direita) lado = m.palma[0] < 540 ? 'esquerda' : 'direita';
        else if (!ult.esquerda || !ult.direita) {
          // uma já vista, a outra não: do lado da não vista é ela; do lado da vista, é a vista que andou
          var vista = ult.esquerda ? 'esquerda' : 'direita';
          var doLadoDaOutra = vista === 'esquerda' ? m.palma[0] > ult.esquerda.m.palma[0] : m.palma[0] < ult.direita.m.palma[0];
          if (doLadoDaOutra) lado = OUTRO[vista];
          else if (cabe(ult[vista], m, q.t) || confirmar(vista, q, m)) lado = vista;
        } else {
          var ce = cabe(ult.esquerda, m, q.t), cd = cabe(ult.direita, m, q.t);
          if (ce && cd) lado = distancia(ult.esquerda.m, m) <= distancia(ult.direita.m, m) ? 'esquerda' : 'direita';
          else if (ce || cd) lado = ce ? 'esquerda' : 'direita';
          else {
            // longe das duas: é uma delas que andou sem ser vista; vale a do lado em que ela está
            var candidato = m.palma[0] < (ult.esquerda.m.palma[0] + ult.direita.m.palma[0]) / 2 ? 'esquerda' : 'direita';
            if (confirmar(candidato, q, m)) lado = candidato;
          }
        }
        if (lado) dono[lado] = m;
      }
      ['esquerda', 'direita'].forEach(function (l) { if (dono[l]) { ult[l] = { t: q.t, m: dono[l] }; espera[l] = []; } });
      saida.push({ t: q.t, esquerda: dono.esquerda, direita: dono.direita });
    });
    return saida;
  };
  var seguirAsMaos = function (quadros, qual) {
    quadros = (quadros || []).map(function (q) { return { t: q.t, maos: semRepetidas(q.maos) }; });
    var donos = seguirDuas(quadros);
    var lado = qual === 'esquerda' || qual === 'direita' ? qual : null;
    if (!lado) {
      // 'maior': a maior no primeiro quadro com mão, e depois sempre ela
      for (var i = 0; i < donos.length && !lado; i++) {
        var e = donos[i].esquerda, d = donos[i].direita;
        if (e && d) lado = d.tamanho > e.tamanho ? 'direita' : 'esquerda';
        else if (e || d) lado = e ? 'esquerda' : 'direita';
      }
      if (!lado) return [];
    }
    var crua = [];
    donos.forEach(function (x) { if (x[lado]) crua.push({ t: x.t, m: x[lado] }); });
    return crua;
  };
  // Série suavizada (média de até 5 quadros vizinhos, pesos 1-2-3-2-1) da mão escolhida.
  // Sai de todos os quadros de uma vez: não depende da ordem em que o vídeo é montado.
  var serieDaMao = function (quadros, qual) {
    var crua = seguirAsMaos(quadros, qual);
    var PESOS = [1, 2, 3, 2, 1];
    return crua.map(function (a, i) {
      var soma = 0, x = 0, y = 0, tam = 0, sen = 0, cos = 0, pts = a.m.pontos.map(function () { return [0, 0]; });
      for (var d = -2; d <= 2; d++) {
        var b = crua[i + d];
        if (!b || Math.abs(b.t - a.t) > 0.1) continue;
        var w = PESOS[d + 2];
        soma += w; x += w * b.m.palma[0]; y += w * b.m.palma[1]; tam += w * b.m.tamanho;
        sen += w * Math.sin(b.m.angulo * Math.PI / 180); cos += w * Math.cos(b.m.angulo * Math.PI / 180);
        b.m.pontos.forEach(function (p, k) { pts[k][0] += w * p[0]; pts[k][1] += w * p[1]; });
      }
      return { t: a.t, x: x / soma, y: y / soma, tamanho: tam / soma, angulo: Math.atan2(sen, cos) * 180 / Math.PI, pontos: pts.map(function (p) { return [p[0] / soma, p[1] / soma]; }) };
    });
  };
  var mistura = function (a, b, f) {
    var lerp = function (u, v) { return u + (v - u) * f; };
    var da = ((b.angulo - a.angulo + 540) % 360) - 180;
    return { x: lerp(a.x, b.x), y: lerp(a.y, b.y), tamanho: lerp(a.tamanho, b.tamanho), angulo: a.angulo + da * f, pontos: a.pontos.map(function (p, k) { return [lerp(p[0], b.pontos[k][0]), lerp(p[1], b.pontos[k][1])]; }) };
  };
  // A mão no tempo t, no take. Entre dois quadros medidos, interpola; mais longe que D.maosBuraco
  // de um quadro com a mão, devolve null (a mão saiu do vídeo ou borrou).
  var maoNoTake = function (serie, t) {
    var B = D.maosBuraco || 0.2;
    var antes = null, depois = null;
    for (var i = 0; i < serie.length; i++) {
      if (serie[i].t <= t + 1e-6) antes = serie[i];
      else { depois = serie[i]; break; }
    }
    if (antes && t - antes.t > B) antes = null;
    if (depois && depois.t - t > B) depois = null;
    if (antes && depois) return mistura(antes, depois, (t - antes.t) / Math.max(1e-6, depois.t - antes.t));
    return antes || depois || null;
  };
  // A mesma mão, na tela agora (com zoom e câmera), pela conta naTela da tela. Use dentro de ctx.desenhar.
  // segurar: sem a mão no quadro, devolve onde ela foi vista por último (ou onde vai aparecer).
  // Ponto pedido no seguirMao: 'palma' (ou nada) é o meio da palma; um número de 0 a 20 é um dos 21
  // pontos do MediaPipe. Qualquer outro valor vale a palma (um erro de digitação não para o desenho).
  var pontoValido = function (ponto) { return typeof ponto === 'number' && ponto >= 0 && ponto <= 20 && Math.floor(ponto) === ponto; };
  var maoNaTela = function (serie, t, segurar, naTela) {
    var m = maoNoTake(serie, t);
    if (!m && segurar && serie.length) {
      var perto = serie[0];
      for (var i = 0; i < serie.length && serie[i].t <= t; i++) perto = serie[i];
      m = perto;
    }
    if (!m) return null;
    var c = naTela(m.x, m.y);
    return { x: c.x, y: c.y, tamanho: m.tamanho * c.escala, angulo: m.angulo, pontos: m.pontos.map(function (p) { var q = naTela(p[0], p[1]); return [q.x, q.y]; }) };
  };

  // telas: entram ~4 quadros antes da palavra, de 94% com leve desfoque
  D.telas.forEach(function (t) {
    tl.set(t.sel, { visibility: 'visible' }, t.entrada);
    if (t.entradaPropria) tl.set(t.sel, { opacity: 1 }, t.entrada);
    else tl.fromTo(t.sel, { opacity: 0, y: 26, scale: 0.94, filter: 'blur(8px)' }, { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 0.6, ease: P }, t.entrada);
    if (t.tipo === 'midia' && existe(t.sel + ' .midia-conteudo')) {
      // a mídia nunca fica parada: aproximação lenta durante todo o tempo no ar
      tl.fromTo(t.sel + ' .midia-conteudo', { scale: 1 }, { scale: 1.06, duration: Math.max(0.5, t.sai - t.entrada), ease: 'none' }, t.entrada);
    }
    // cenário atrás da pessoa: o recorte dela fica por cima enquanto a tela está no ar
    if (t.recorte && existe(t.recorte)) {
      tl.set(t.recorte, { opacity: 0 }, 0);
      tl.set(t.recorte, { opacity: 1 }, t.entrada);
      tl.set(t.recorte, { opacity: 0 }, t.sai + SAIDA);
    }
    if (t.tipo === 'livre' && typeof livres[t.id] === 'function') {
      var noAr = { de: t.entrada, ate: t.sai + SAIDA };
      var naTela = naTelaDe(document.querySelector(t.sel));
      var serie = {};
      var daMao = function (qual) { var q = qual || 'maior'; if (!serie[q]) serie[q] = serieDaMao(t.maos, q); return serie[q]; };
      // Uma tela livre que dá erro (ctx.gesto com id fora da lista, por exemplo) perde só a
      // animação própria dela: o resto do vídeo (as outras telas, a legenda, o zoom) continua e a
      // linha do tempo é registrada. O erro vai para o console do navegador.
      try {
      livres[t.id](tl, {
        sel: t.sel, el: document.querySelector(t.sel), entrada: t.entrada, entra: t.entra, sai: t.sai, duracao: t.sai - t.entrada,
        camada: t.camada || 'frente',
        // fn(t) a cada quadro em que a tela está no ar (three.js: renderer.render dentro dela)
        desenhar: function (fn) { desenhos.push({ de: noAr.de, ate: noAr.ate, fn: fn, tela: t.id }); },
        naTela: naTela,
        // mãos ("maos": true no cenas.json): quadros crus no take, e a mão na tela no tempo t
        maos: t.maos || [],
        // instante medido de um gesto do roteiro ("gestos" no cenas.json, ./estudio gestos), no
        // tempo do vídeo. Id fora da lista dá erro: devolver null faria o efeito disparar no
        // começo do vídeo sem aviso (t >= null é sempre verdade). O erro para só a animação própria
        // desta tela (veja o try logo abaixo), não o vídeo. O montar reprova o id escrito no código
        // antes disso; o erro pega o id montado em variável.
        gesto: function (id) {
          var g = D.gestos || {};
          if (typeof g[id] !== 'number') throw new Error('ctx.gesto: não há instante medido para o gesto "' + id + '" na tela ' + t.id + '. Ponha o gesto na lista "gestos" do cenas.json, rode ./estudio gestos e monte de novo.');
          return g[id];
        },
        maoEm: function (tempo, qual, segurar) { return maoNaTela(daMao(qual), tempo, segurar, naTela); },
        // o elemento acompanha a mão: centro na palma (ou no ponto pedido), com giro e escala opcionais
        // Sem a mão no quadro, o elemento fica onde a mão foi vista por último (ou onde ela vai
        // aparecer). Sem nenhuma mão medida no trecho, ele fica onde o CSS pôs.
        // Só depende de t: o vídeo sai igual em qualquer ordem de quadros.
        // Posição na moldura da tela: vale na frente, atrás da pessoa e na chegada padrão.
        seguirMao: function (alvo, op) {
          op = op || {};
          desenhos.push({ de: op.de !== undefined ? op.de : noAr.de, ate: op.ate !== undefined ? op.ate : noAr.ate, tela: t.id, fn: function (tempo) {
            var s = daMao(op.qual);
            if (!s.length) return;
            var m = maoNaTela(s, tempo, true, naTela);
            var base = naTela(0, 0).escala * s[0].tamanho;
            var p = pontoValido(op.ponto) && m.pontos[op.ponto] ? m.pontos[op.ponto] : [m.x, m.y];
            gsap.set(alvo, { left: 0, top: 0, xPercent: -50, yPercent: -50, x: p[0] + (op.dx || 0), y: p[1] + (op.dy || 0), scale: op.escala ? m.tamanho / base : 1, rotation: op.girar ? m.angulo : 0 });
          } });
        },
      });
      } catch (erro) {
        if (window.console) window.console.error('A animação da tela ' + t.id + ' deu erro e foi pulada: ' + (erro && erro.message ? erro.message : erro));
      }
    }
    t.itens.forEach(function (it) {
      tl.set(it.sel, { opacity: 0 }, 0);
      tl.fromTo(it.sel, { opacity: 0, y: 16, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: P }, it.t);
    });
    if (t.barra) {
      tl.set(t.barra.sel, { width: t.barra.de + '%' }, 0);
      tl.to(t.barra.sel, { width: t.barra.para + '%', duration: 0.6, ease: 'power2.inOut' }, t.barra.t);
    }
    if (t.tipo === 'prompt') {
      var pws = document.querySelectorAll(t.sel + ' .pw');
      var rws = document.querySelectorAll(t.sel + ' .rw');
      tl.set(pws, { opacity: 0 }, 0);
      tl.set(rws, { opacity: 0 }, 0);
      var passoP = Math.min(0.06, 0.9 / Math.max(1, pws.length));
      pws.forEach(function (w, k) { tl.set(w, { opacity: 1 }, t.entrada + 0.25 + k * passoP); });
      var inicioR = t.entrada + 0.35 + pws.length * passoP;
      var passoR = Math.min(0.07, Math.max(0.02, (t.sai - inicioR - 0.5) / Math.max(1, rws.length)));
      rws.forEach(function (w, k) { tl.fromTo(w, { opacity: 0 }, { opacity: 1, duration: 0.12 }, inicioR + k * passoR); });
    }
    if (t.tipo === 'checklist') {
      // contador sobe junto com cada item marcado
      tl.set(t.sel + ' .chk-n', { opacity: 0 }, 0);
      tl.set(t.sel + ' .chk-zero', { opacity: 1 }, 0);
      tl.set(t.sel + ' .chk-v', { scale: 0, transformOrigin: '50% 50%' }, 0);
      t.itens.forEach(function (it, k) {
        var tk = it.t + 0.12;
        tl.fromTo(t.sel + ' #' + t.id + '-v' + k, { scale: 0 }, { scale: 1, duration: 0.22, ease: 'back.out(2.6)' }, tk);
        tl.set(k === 0 ? t.sel + ' .chk-zero' : t.sel + ' #' + t.id + '-n' + (k - 1), { opacity: 0 }, tk);
        tl.set(t.sel + ' #' + t.id + '-n' + k, { opacity: 1 }, tk);
        tl.fromTo(t.sel + ' #' + t.id + '-n' + k, { scale: 1.25 }, { scale: 1, duration: 0.25, ease: 'expo.out' }, tk);
      });
    }
    if (t.tipo === 'numero') tl.fromTo(t.sel + ' .num-grande', { scale: 1.14 }, { scale: 1, duration: 0.5, ease: 'expo.out' }, t.entra);
    if (!t.entradaPropria) tl.to(t.sel, { opacity: 0, y: -24, scale: 0.97, filter: 'blur(6px)', duration: 0.35, ease: 'power2.in' }, t.sai);
    tl.set(t.sel, { visibility: 'hidden' }, t.sai + SAIDA);
  });

  // efeitos de cena (kit/efeitos): cada um registra window.__efeito['<nome>'] = function (tl, c) {...}
  // e anima só dentro da própria cena. Ao fim da cena, o rosto volta ao normal.
  var efeitos = window.__efeito || {};
  if ((D.efeitos || []).length) {
    tl.set('#cam', { scale: 1, rotation: 0, x: 0, clipPath: 'none', filter: 'none', borderRadius: 0 }, 0);
    tl.set('#take', { scale: 1, x: 0, y: 0, filter: 'none' }, 0);
  }
  (D.efeitos || []).forEach(function (e) {
    var camadas = ['#ef-' + e.id + '-fundo', '#ef-' + e.id + '-atras', '#ef-' + e.id + '-frente'];
    tl.set(camadas, { visibility: 'hidden' }, 0);
    tl.set(camadas, { visibility: 'visible' }, e.inicio);
    if (e.recorte) tl.set(e.recorte, { opacity: 0 }, 0);
    var anima = efeitos[e.nome];
    if (typeof anima === 'function') {
      anima(tl, {
        id: e.id, nome: e.nome, inicio: e.inicio, fim: e.fim, golpe: e.golpe, dur: e.fim - e.inicio, p: e.p || {}, marca: e.marca || {},
        fundo: document.querySelector(camadas[0]), atras: document.querySelector(camadas[1]), frente: document.querySelector(camadas[2]),
        sel: { fundo: camadas[0], atras: camadas[1], frente: camadas[2], cam: '#cam', zoom: '#zoom', take: '#take', sombra: '#sombra-rosto' },
        recorte: e.recorte, foto: e.foto, fundoSemPessoa: e.fundoSemPessoa, pessoa: e.pessoa || { topo: 780, esquerda: 320, direita: 800, medida: false },
      });
    }
    tl.set(camadas, { visibility: 'hidden' }, e.fim);
    // efeito só roda com o rosto cheio (faixa 0), onde o #cam fica em y 0
    tl.set('#cam', { scale: 1, rotation: 0, rotationX: 0, rotationY: 0, transformPerspective: 0, x: 0, y: 0, clipPath: 'none', filter: 'none', borderRadius: 0, transformOrigin: '540px 960px' }, e.fim);
    tl.set('#take', { scale: 1, x: 0, y: 0, filter: 'none', clipPath: 'none', transformOrigin: '50% 50%' }, e.fim);
    tl.set('#sombra-rosto', { opacity: 1 }, e.fim);
    if (e.recorte) tl.set(e.recorte, { opacity: 0, filter: 'none', clipPath: 'none', scale: 1, rotation: 0, x: 0, y: 0 }, e.fim);
  });

  // série numerada: o número e o nome trocam a cada item, a barra enche um segmento por vez
  if (D.serie && existe('#serie')) {
    var S = D.serie;
    tl.set('#serie', { opacity: 0, visibility: 'hidden' }, 0);
    tl.set('.serie-num, .serie-nome', { opacity: 0 }, 0);
    tl.set('.serie-seg', { '--enche': 0 }, 0);
    tl.set('#serie', { visibility: 'visible' }, S.itens[0].em);
    tl.fromTo('#serie', { opacity: 0, y: -18 }, { opacity: 1, y: 0, duration: 0.35, ease: P }, S.itens[0].em);
    S.itens.forEach(function (it, k) {
      if (k > 0) {
        tl.to(['#serie-n' + (k - 1), '#serie-i' + (k - 1)], { opacity: 0, y: -14, duration: 0.16, ease: 'power2.in' }, it.em - 0.08);
      }
      tl.fromTo(['#serie-n' + k, '#serie-i' + k], { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.26, ease: P }, it.em + 0.04);
      tl.to('#serie-s' + k, { '--enche': 1, duration: 0.35, ease: 'power2.out' }, it.em);
    });
    // tela no alto (cartão, lista, checklist...) ocupa o mesmo lugar: a série sai e volta depois.
    // Telas quase coladas viram um trecho só (a série não pisca entre elas nem volta por cima da segunda).
    var VOLTA = 0.4;
    var trechos = [];
    D.telas.filter(function (t) { return t.sai > S.itens[0].em && t.entrada < S.fim; })
      .map(function (t) { return { entrada: t.entrada, sai: t.sai }; })
      .sort(function (x, y) { return x.entrada - y.entrada; })
      .forEach(function (t) {
        var ultimo = trechos[trechos.length - 1];
        if (ultimo && t.entrada - 0.05 <= ultimo.sai + VOLTA + 0.25) ultimo.sai = Math.max(ultimo.sai, t.sai);
        else trechos.push({ entrada: t.entrada, sai: t.sai });
      });
    trechos.forEach(function (t) {
      tl.to('#serie', { autoAlpha: 0, duration: 0.2, ease: 'power2.in' }, Math.max(S.itens[0].em, t.entrada - 0.05));
      if (t.sai + VOLTA < S.fim - 0.3) tl.to('#serie', { autoAlpha: 1, duration: 0.25, ease: P }, t.sai + VOLTA);
    });
    tl.to('#serie', { opacity: 0, y: -18, duration: 0.3, ease: 'power2.in' }, Math.max(S.itens[S.itens.length - 1].em + 0.5, S.fim - 0.3));
    tl.set('#serie', { visibility: 'hidden' }, S.fim + 0.05);
  }

  // pedido no fim
  if (D.cta && existe('#cta-selo')) {
    tl.set('#cta-selo', { visibility: 'visible' }, D.cta.em);
    tl.fromTo('#cta-selo', { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(2.4)' }, D.cta.em);
    tl.to('#cta-selo', { scale: 1.06, duration: 0.2, yoyo: true, repeat: 1, ease: 'sine.inOut' }, D.cta.em + 0.8);
  }

  // legenda palavra a palavra: a primeira já está no quadro 0
  D.legendas.forEach(function (g, gi) {
    tl.set('#' + g.id, { opacity: 1, visibility: 'visible' }, g.inicio);
    g.palavras.forEach(function (p, k) {
      if (gi === 0 && k === 0) {
        tl.set('#' + p.id, { opacity: 1, y: 0, filter: 'blur(0px)' }, 0);
        return;
      }
      tl.fromTo('#' + p.id, { opacity: 0, y: 14, filter: 'blur(6px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.14, ease: 'power2.out' }, p.t);
    });
    tl.set('#' + g.id, { opacity: 0, visibility: 'hidden' }, g.fim);
  });

  tl.set({}, {}, D.duracao);
  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
})();

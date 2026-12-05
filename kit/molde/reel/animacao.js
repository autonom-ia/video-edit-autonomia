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

  // sombra do alto do rosto: só enquanto há texto em cima dele (trechos calculados pelo estúdio).
  // Os efeitos apagam a sombra inteira pelo #sombra-rosto; esta mexe só no alto.
  if (D.sombraTopo && existe('#sombra-topo')) {
    var ST = D.sombraTopo;
    tl.set('#sombra-topo', { opacity: ST.length && ST[0].de <= 0.001 ? 1 : 0 }, 0);
    ST.forEach(function (s) {
      if (s.de > 0.001) tl.to('#sombra-topo', { opacity: 1, duration: 0.25, ease: 'power1.out' }, Math.max(0, s.de - 0.25));
      if (s.ate < D.duracao - 0.05) tl.to('#sombra-topo', { opacity: 0, duration: 0.4, ease: 'power1.inOut' }, s.ate);
    });
  }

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
  // Canvas da camada por cima da mão (ctx.sombraNaMao): aparece só com a tela no ar e começa
  // limpo a cada quadro, antes dos desenhos. Ele fica fora do elemento da tela, então copia a
  // opacidade dela: na chegada e na saída padrão, a sombra some junto com o objeto.
  var sobres = [];
  var opacidadeDe = function (el) {
    if (!el || typeof gsap === 'undefined' || typeof gsap.getProperty !== 'function') return 1;
    var o = Number(gsap.getProperty(el, 'opacity'));
    return isFinite(o) ? Math.max(0, Math.min(1, o)) : 1;
  };
  var desenharEm = function (t) {
    sobres.forEach(function (s) {
      var noAr = t >= s.de - 1e-6 && t <= s.ate + 1e-6;
      s.el.style.visibility = noAr ? 'visible' : 'hidden';
      if (noAr) { s.el.style.opacity = String(opacidadeDe(s.tela)); var g = s.el.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, s.el.width, s.el.height); }
    });
    // Um desenho que dá erro não para os outros nem o quadro: o erro vai para o console (uma vez por
    // desenho) e o desenho segue tentando nos quadros seguintes (o resultado só depende de t).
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

  // Mãos medidas pelo ./estudio maos: a conta de seguir as duas mãos e a mão no tempo t ficam em
  // maos.js (o mesmo arquivo serve à máscara da mão na frente do objeto, no node).
  var MAOS = window.__maosDoReel;
  var serieDaMao = MAOS.serieDaMao;
  var maoNoTake = function (serie, t) { return MAOS.maoNoTake(serie, t, D.maosBuraco); };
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

  // Objeto preso na mão (Issue #48): as contas ficam no preso.js, em pixels do take; aqui o resultado
  // vai para a moldura da tela (a mesma do ctx.maoEm), com o zoom e a câmera do momento.
  var PRESO = window.__presoNaMao;
  var junta = function (a, b) { var r = {}, k; for (k in a || {}) r[k] = a[k]; for (k in b || {}) r[k] = b[k]; return r; };
  // take -> tela é só escala e deslocamento: { k, ox, oy }
  var baseDe = function (naTela) { var o = naTela(0, 0); return { k: o.escala, ox: o.x, oy: o.y }; };
  var poseNaTela = function (pose, naTela) { if (!pose) return pose; var q = naTela(pose.x, pose.y); return junta(pose, { x: q.x, y: q.y }); };
  var presoNaTela = function (contas, naTela, op0) {
    op0 = op0 || {};
    return {
      // posição, giro e velocidade do ponto preso, no tempo t
      em: function (t) {
        var p = contas.preso(t, op0);
        if (!p) return null;
        var q = naTela(p.x, p.y), k = q.escala;
        return { x: q.x, y: q.y, rad: p.rad, angulo: p.rad * 180 / Math.PI, vx: p.vx * k, vy: p.vy * k, vrad: p.vrad, velocidade: p.velocidade * k, largura: p.largura * k, visivel: p.visivel };
      },
      balanco: function (t, op) { return contas.balanco(t, junta({ ponto: op0.ponto }, op)); },
      soltar: function (t, tSolta, op) { return poseNaTela(contas.soltar(t, tSolta, junta({ ponto: op0.ponto }, op)), naTela); },
      giro: function (t, gestos, op) { return contas.giro(t, gestos, junta({ ponto: op0.ponto }, op)); },
      sentido: function (tg) { return contas.sentido(tg, { ponto: op0.ponto }); },
    };
  };

  // telas: entram ~4 quadros antes da palavra, de 94% com leve desfoque
  D.telas.forEach(function (t) {
    tl.set(t.sel, { visibility: 'visible' }, t.entrada);
    if (t.entradaPropria) tl.set(t.sel, { opacity: 1 }, t.entrada);
    else tl.fromTo(t.sel, { opacity: 0, y: 26, scale: 0.94, filter: 'blur(8px)' }, { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 0.6, ease: P }, t.entrada);
    if (t.tipo === 'midia' && existe(t.sel + ' .midia-conteudo')) {
      // a mídia nunca fica parada: aproximação lenta durante todo o tempo no ar. Mídia longa vem em
      // partes de até 8 s, e o movimento vai e volta a cada parte (com uma parte só, aproxima e pronto).
      var varias = t.partes.length > 1;
      t.partes.forEach(function (p, k) {
        var ida = k % 2 === 0;
        tl.fromTo(t.sel + ' .midia-conteudo', { scale: ida ? 1 : 1.06 }, { scale: ida ? 1.06 : 1, duration: Math.max(0.5, p.ate - p.de), ease: varias ? 'sine.inOut' : 'none' }, p.de);
      });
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
      // as contas de cada mão são uma só por tela: o balanço já feito fica guardado, mesmo que a tela
      // chame ctx.prender, ctx.papel ou ctx.corda de novo (até dentro do ctx.desenhar)
      var contas = {};
      var contasDe = function (qual) { var q = qual || 'maior'; if (!contas[q]) contas[q] = PRESO.criar(daMao(q), { buraco: D.maosBuraco }); return contas[q]; };
      var sobre = null;
      // o canvas por cima da mão desta tela: na camada logo acima do vídeo da mão (no molde,
      // #telas-sobre-mao); sem ela, por cima da própria tela
      var canvasSobre = function () {
        if (sobre) return sobre;
        var camadaSobre = document.getElementById('telas-sobre-mao');
        var pai = camadaSobre || document.querySelector(t.sel);
        if (!pai || typeof document.createElement !== 'function') return null;
        var c = document.createElement('canvas');
        c.width = 1080; c.height = 1920; c.className = 'sobre-a-mao'; c.id = 'sobre-' + t.id;
        c.style.position = 'absolute'; c.style.left = '0px'; c.style.top = '0px'; c.style.width = '1080px'; c.style.height = '1920px'; c.style.pointerEvents = 'none';
        pai.appendChild(c);
        sobre = c;
        sobres.push({ el: c, de: noAr.de, ate: noAr.ate, tela: camadaSobre ? document.querySelector(t.sel) : null });
        return c;
      };
      // Uma tela livre que dá erro (ctx.gesto com id fora da lista, por exemplo) perde só a
      // animação própria dela: o resto do vídeo (as outras telas, a legenda, o zoom) continua e a
      // linha do tempo é registrada. O erro vai para o console do navegador.
      try {
      livres[t.id](tl, {
        sel: t.sel, el: document.querySelector(t.sel), entrada: t.entrada, entra: t.entra, sai: t.sai, duracao: t.sai - t.entrada,
        // partes de até 8 s da tela longa (Issue #51): troque o que ela mostra a cada parte
        partes: t.partes,
        camada: t.camada || 'frente',
        // "mao_na_frente": qual mão passa na frente do objeto (a tela fica atrás da pessoa, só a mão volta)
        maoNaFrente: t.maoNaFrente || null,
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
        // Objeto preso a um ponto da mão: ctx.prender({ qual, ponto }).em(t) devolve posição, giro e
        // velocidade; .balanco, .soltar e .giro fazem o que pende, cai e gira (preso.js).
        prender: function (op) { op = op || {}; return presoNaTela(contasDe(op.qual), naTela, op); },
        // Papel preso pelas duas mãos, que rasga de cima para baixo e fica pendurado (preso.js).
        papel: function (op) {
          op = op || {};
          var p = PRESO.papel({ esquerda: contasDe(op.esquerda || 'esquerda'), direita: contasDe(op.direita || 'direita') }, op);
          return {
            em: function (tempo) { var e = p.em(tempo); return junta(e, { pose: poseNaTela(e.pose, naTela), esquerda: poseNaTela(e.esquerda, naTela), direita: poseNaTela(e.direita, naTela) }); },
            desenhar: function (g, tempo, folha, op2) { return p.desenhar(g, tempo, folha, baseDe(naTela), op2); },
            // true quando faltou mão medida no trecho e o papel usou a mão de reserva (preso.js)
            completou: p.completou,
          };
        },
        // Corda que passa entre os dedos, com a ponta pendurada do outro lado (preso.js).
        corda: function (op) {
          op = op || {};
          var c = PRESO.corda(contasDe(op.qual), op);
          var em = function (tempo) {
            var r = c.em(tempo);
            if (!r) return null;
            var nt = function (p) { var q = naTela(p[0], p[1]); return [q.x, q.y]; };
            return junta(r, { pontos: r.pontos.map(nt), pinca: nt(r.pinca), ponta: nt(r.ponta) });
          };
          return { em: em, desenhar: function (g, tempo, op2) { var r = em(tempo); if (r) PRESO.desenharCorda(g, r.pontos, op2); return r; } };
        },
        // Sombra de contato na mão, numa camada por cima dela (só a pele escurece, não a roupa).
        // op: qual, ponto, x e y (o pé do objeto, na moldura da tela), raio, raioY, rad, forca.
        sombraNaMao: function (tempo, op) {
          op = op || {};
          var c = canvasSobre();
          if (!c) return null;
          var s = daMao(op.qual);
          if (!s.length) return null;
          // x, y e raio vêm na moldura da tela (a do ctx.prender); a camada por cima da mão fica
          // dentro do zoom, então passam para a moldura dela
          var naCamada = naTelaDe(c), b1 = baseDe(naTela), b2 = baseDe(naCamada), k = b2.k / b1.k, op2 = junta(op, {});
          if (op.x !== undefined) op2.x = b2.ox + (op.x - b1.ox) * k;
          if (op.y !== undefined) op2.y = b2.oy + (op.y - b1.oy) * k;
          if (op.raio !== undefined) op2.raio = op.raio * k;
          if (op.raioY !== undefined) op2.raioY = op.raioY * k;
          return PRESO.sombraNaMao(c.getContext('2d'), maoNaTela(s, tempo, true, naCamada), op2);
        },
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
    // some no primeiro quadro inteiro depois da saída (calculado pelo estúdio)
    tl.set(t.sel, { visibility: 'hidden' }, t.some);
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

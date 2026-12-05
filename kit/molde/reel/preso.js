/* Objeto preso na mão (Issue #48): um ponto da mão (palma, pinça entre o polegar e o indicador, ou
   um dos 21 pontos) com posição, giro e velocidade; o que fica pendurado nele balança; o que ele
   solta cai com o embalo que tinha; o que ele empurra gira no sentido do gesto. Mais o papel que
   rasga de cima para baixo e fica pendurado, a corda que passa entre os dedos e a sombra de contato
   na mão.
   As contas são em pixels do take (1080 x 1920) e só dependem do tempo t e das mãos medidas: o vídeo
   sai igual em qualquer ordem de quadros. O animacao.js (ctx.prender, ctx.papel, ctx.corda e
   ctx.sombraNaMao) leva o resultado para a moldura da tela, com o zoom do momento.
   Roda no navegador e no node (os testes do kit). Usa o maos.js, carregado antes.
   Gerado pelo estúdio a partir de kit/molde/reel/preso.js. */
(function (raiz) {
  var MAOS = raiz.__maosDoReel;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var mix = function (a, b, f) { return a + (b - a) * f; };
  var liso = function (a, b, v) { var x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  var dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  // diferença de ângulos entre -PI e PI
  var difAng = function (a, b) { var d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
  // acaso com semente: o mesmo vídeo em qualquer montagem
  var acaso = function (semente) {
    var s = (semente || 1) >>> 0;
    return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };

  // ---------- a mão ----------

  var PALMA = [0, 5, 9, 13, 17];
  var temPontos = function (m) { return m && m.pontos && m.pontos.length === 21; };
  var media = function (m, ids) { var x = 0, y = 0; ids.forEach(function (i) { x += m.pontos[i][0]; y += m.pontos[i][1]; }); return [x / ids.length, y / ids.length]; };

  // O ponto da mão onde o objeto fica preso:
  // - 'palma' (o padrão): o meio da palma, média do pulso e das quatro juntas da base dos dedos;
  // - 'pinca' (ou 'pinça'): entre a ponta do polegar (4) e a do indicador (8), onde a mão segura
  //   papel e corda;
  // - um número de 0 a 20: um dos 21 pontos do MediaPipe.
  // Qualquer outro valor vale a palma (um erro de digitação não para o desenho).
  var ehPinca = function (ponto) { return ponto === 'pinca' || ponto === 'pin\u00e7a'; };
  var pontoDaMao = function (m, ponto) {
    if (!temPontos(m)) return [m.x, m.y];
    if (ehPinca(ponto)) return media(m, [4, 8]);
    if (typeof ponto === 'number' && ponto >= 0 && ponto <= 20 && Math.floor(ponto) === ponto) return m.pontos[ponto].slice();
    return media(m, PALMA);
  };
  // Para onde os dedos apontam, em radianos: 0 é para cima e positivo gira no sentido horário (o
  // mesmo sentido do rotate() do canvas e do CSS). Do pulso (0) à base do dedo médio (9).
  var anguloDaMao = function (m) {
    if (temPontos(m)) {
      var a = m.pontos[0], b = m.pontos[9];
      if (dist(a, b) > 1e-6) return Math.atan2(b[0] - a[0], a[1] - b[1]);
    }
    return ((m && m.angulo) || 0) * Math.PI / 180;
  };
  // Largura da mão, em pixels: não encolhe tanto quando a mão fica de lado.
  var larguraDaMao = function (m) {
    if (!temPontos(m)) return Math.max(1, (m && m.tamanho) || 1);
    return Math.max(dist(m.pontos[5], m.pontos[17]) * 1.35, dist(m.pontos[0], m.pontos[9]) * 0.9, 1);
  };

  // A mão no tempo t (pixels do take). Sem a mão por perto, a última vista (ou a primeira que vai
  // aparecer): o objeto fica onde a mão estava, sem pular. visivel diz se a mão estava no quadro.
  var maoSegura = function (serie, t, buraco) {
    if (!serie || !serie.length) return null;
    var m = MAOS.maoNoTake(serie, t, buraco);
    if (m) return { m: m, visivel: true };
    var perto = serie[0];
    for (var i = 0; i < serie.length && serie[i].t <= t; i++) perto = serie[i];
    return { m: perto, visivel: false };
  };

  // Gravidade em pixels por segundo ao quadrado, pela largura de mão mais comum no trecho (uma mão
  // aberta tem uns 9 cm): o pêndulo balança no tempo de verdade, perto ou longe da câmera.
  var gravidadeDa = function (serie) {
    var l = (serie || []).map(larguraDaMao).sort(function (a, b) { return a - b; });
    var px = l.length ? l[Math.floor(l.length / 2)] : 110;
    return 9.8 * clamp(px, 40, 600) / 0.09;
  };

  // ---------- o objeto preso ----------

  // criar(serie): as contas de uma mão (a série do maos.js, já escolhida a mão).
  var criar = function (serie, opcoes) {
    var buraco = (opcoes && opcoes.buraco) || 0.2;
    var G = gravidadeDa(serie);
    var guardado = {};

    // posição e giro do ponto, sem velocidade
    var estado = function (t, ponto) {
      var s = maoSegura(serie, t, buraco);
      if (!s) return null;
      var p = pontoDaMao(s.m, ponto);
      return { x: p[0], y: p[1], rad: anguloDaMao(s.m), largura: larguraDaMao(s.m), visivel: s.visivel };
    };
    // posição, giro e velocidade (px/s e rad/s), pela diferença central de ±0,05 s. Só lê o
    // op.ponto: as outras opções (o passo do giro, o embalo do soltar) não mexem na velocidade.
    var H = 0.05;
    var preso = function (t, op) {
      var ponto = op ? op.ponto : undefined;
      var c = estado(t, ponto);
      if (!c) return null;
      // Só com a mão no quadro: a posição guardada (mão sumida) não anda, e a mão que reaparece
      // longe não vira um tranco de velocidade. Na borda do sumiço, a diferença é de um lado só.
      var h = H;
      var a = estado(t - h, ponto), b = estado(t + h, ponto);
      if (!c.visivel) { a = c; b = c; }
      if (!a.visivel) a = { x: c.x, y: c.y, rad: c.rad, ha: 0 };
      if (!b.visivel) b = { x: c.x, y: c.y, rad: c.rad, ha: 0 };
      var dt = (a.ha === 0 ? 0 : h) + (b.ha === 0 ? 0 : h);
      if (!c.visivel || dt === 0) { c.vx = 0; c.vy = 0; c.vrad = 0; }
      else { c.vx = (b.x - a.x) / dt; c.vy = (b.y - a.y) / dt; c.vrad = difAng(b.rad, a.rad) / dt; }
      c.velocidade = Math.hypot(c.vx, c.vy);
      return c;
    };
    // aceleração do ponto (px/s²), suave, pela diferença segunda de ±h
    var aceleracao = function (t, ponto) {
      var h = 0.05, a = estado(t - h, ponto), b = estado(t, ponto), c = estado(t + h, ponto);
      // mão sumida (ou voltando de longe) não empurra o que está pendurado
      if (!a.visivel || !b.visivel || !c.visivel) return { x: 0, y: 0 };
      return { x: (a.x - 2 * b.x + c.x) / (h * h), y: (a.y - 2 * b.y + c.y) / (h * h) };
    };

    // O que fica pendurado no ponto balança como um pêndulo: atrasa quando a mão acelera para um
    // lado e volta ao repouso aos poucos. Devolve o giro (radianos, sentido horário positivo) para
    // usar no rotate() de algo pendurado embaixo do ponto. A mão indo para a direita joga a ponta
    // para a esquerda (giro positivo).
    // op: ponto, comprimento (px até o meio do peso, padrão 250), amortece (por segundo, padrão 3),
    //     de (quando começa a contar; antes disso fica no repouso), inicio (o giro em "de"),
    //     repouso (o giro parado, padrão 0), segue (0 a 1: quanto o repouso gira junto com a mão;
    //     papel preso firme nos dedos segue a mão, corda solta não), firme (0 a 1: quanto os dedos
    //     seguram o giro; 0 é pendurado solto, como corda; papel na pinça, uns 0,6).
    // A mão descendo mais rápido que a queda livre (ou um tranco do detector) não vira o objeto de
    // ponta-cabeça: a gravidade sentida nunca fica abaixo de 30% da de verdade.
    var PASSO = 1 / 240;
    var balanco = function (t, op) {
      op = op || {};
      if (!serie || !serie.length) return op.inicio || op.repouso || 0;
      var L = Math.max(10, op.comprimento || 250), c = op.amortece === undefined ? 3 : op.amortece;
      var de = op.de === undefined ? serie[0].t : op.de, rep = op.repouso || 0, segue = op.segue || 0;
      var ini = op.inicio === undefined ? rep : op.inicio, firme = clamp(op.firme || 0, 0, 1);
      if (t <= de || !isFinite(t) || !isFinite(de)) return ini;
      var chave = [op.ponto, L, c, de, rep, segue, ini, firme].join('|');
      var s = guardado[chave];
      // A conta anda sempre do mesmo começo, no mesmo passo: o valor em t não depende de quem
      // perguntou antes (guardar a conta é só para não repetir).
      if (!s) s = guardado[chave] = { fi: [ini], w: 0, rad0: estado(de, op.ponto).rad };
      var n = Math.ceil((t - de) / PASSO);
      while (s.fi.length <= n) {
        var k = s.fi.length - 1, tk = de + k * PASSO, fi = s.fi[k];
        var ac = aceleracao(tk, op.ponto);
        var repAgora = rep + segue * difAng(estado(tk, op.ponto).rad, s.rad0);
        var gSentida = Math.max(0.3 * G, G - ac.y);
        var alfa = -(gSentida / L) * (1 + 8 * firme) * Math.sin(fi - repAgora) + (ac.x / L) * Math.cos(fi) - c * s.w;
        s.w += alfa * PASSO;
        s.fi.push(fi + s.w * PASSO);
      }
      var x = (t - de) / PASSO, i = Math.floor(x);
      return mix(s.fi[i], s.fi[Math.min(i + 1, s.fi.length - 1)], x - i);
    };

    // O objeto solto em tSolta continua com o embalo que tinha (a velocidade e o giro do ponto) e
    // cai: freado pelo ar até a velocidade final, balançando de lado (papel) ou quase reto (cubo).
    // op: ponto, final (velocidade de queda máxima em px/s; papel 1500, objeto pesado 6000),
    //     balanco (px de vai e vem de lado, papel 70, objeto pesado 0), lado (+1 deriva para a
    //     direita, -1 para a esquerda; padrão: para onde a mão ia), giro (quanto gira caindo, rad),
    //     rad0 (o giro do objeto na hora de soltar).
    // Devolve { x, y, rad, u } (u: segundos desde que soltou). Antes de soltar, é o ponto preso.
    var soltar = function (t, tSolta, op) {
      op = op || {};
      var u = t - tSolta;
      var s0 = preso(Math.min(t, tSolta), { ponto: op.ponto });
      if (!s0) return null;
      var rad0 = op.rad0 || 0;
      if (u <= 0) return { x: s0.x, y: s0.y, rad: rad0, u: 0 };
      var vT = op.final || 1500, tau = vT / G, tauX = 0.35;
      var lado = op.lado || (s0.vx < 0 ? -1 : 1);
      var amp = op.balanco === undefined ? 70 : op.balanco, giro = op.giro === undefined ? 0.5 : op.giro;
      var y = s0.y + vT * u + (s0.vy - vT) * tau * (1 - Math.exp(-u / tau));
      var x = s0.x + s0.vx * tauX * (1 - Math.exp(-u / tauX)) + lado * (amp ? 2.1 * amp * u : 0) + amp * Math.sin(6.5 * u) * lado;
      var rad = rad0 + s0.vrad * 0.3 * (1 - Math.exp(-u / 0.3)) - lado * giro * (Math.sin(5.2 * u) + 0.6 * u);
      return { x: x, y: y, rad: rad, u: u };
    };

    // Para onde o gesto vai em tg: +1 para a direita da tela, -1 para a esquerda, 0 sem movimento
    // de lado (menos de 40 px/s em média, de 0,1 s antes a 0,2 s depois).
    // Só o op.ponto conta: o passo do giro (radianos) não muda o lado medido.
    var sentido = function (tg, op) {
      var soma = 0, n = 0, ponto = { ponto: op ? op.ponto : undefined };
      for (var u = -0.1; u <= 0.2 + 1e-9; u += 1 / 60) { var p = preso(tg + u, ponto); if (p) { soma += p.vx; n++; } }
      var v = n ? soma / n : 0;
      return Math.abs(v) < 40 ? 0 : v > 0 ? 1 : -1;
    };
    // Giro no sentido do gesto: em cada gesto (o instante em que a mão encosta e empurra), o objeto
    // dá um passo de giro (um quarto de volta, o padrão) para o lado em que a mão foi. Positivo é
    // a frente indo para a direita: rotation.y do three.js na câmera padrão; num desenho 2D, é o
    // rotate() de uma roda que rola para aquele lado.
    // gestos: [t, t, ...] ou [{ t, sentido }] (sentido +1 ou -1, quando a mão não diz).
    // op: ponto, passo (rad, padrão PI/2), duracao (s, padrão 0,58), antes (s, padrão 0,17: o
    //     objeto começa a ceder um pouco antes do quadro do toque).
    var giro = function (t, gestos, op) {
      op = op || {};
      var passo = op.passo === undefined ? Math.PI / 2 : op.passo, dur = op.duracao || 0.58, antes = op.antes === undefined ? 0.17 : op.antes;
      var total = 0;
      (gestos || []).forEach(function (g) {
        var tg = typeof g === 'number' ? g : g.t;
        if (t < tg - antes) return;
        var lado = typeof g === 'object' && g.sentido ? (g.sentido < 0 ? -1 : 1) : sentidoGuardado(tg, op);
        var u = clamp((t - tg + antes) / dur, 0, 1);
        var e = u < 0.3 ? 1.5 * u * u : 0.135 + 0.865 * (1 - Math.pow(1 - (u - 0.3) / 0.7, 2.2));
        total += lado * passo * (e + 0.07 * Math.sin(u * Math.PI) * u * u);
      });
      return total;
    };
    var sentidos = {};
    var sentidoGuardado = function (tg, op) { var k = tg + '|' + op.ponto; if (!(k in sentidos)) sentidos[k] = sentido(tg, op); return sentidos[k]; };

    // vazio: nenhuma mão medida (preso devolve null); serie e buraco servem para o papel montar a
    // mão que falta a partir da outra
    return { estado: estado, preso: preso, balanco: balanco, soltar: soltar, sentido: sentido, giro: giro, gravidade: G, vazio: !serie || !serie.length, serie: serie || [], buraco: buraco };
  };

  // ---------- papel ----------

  // A linha do rasgo, de cima (v = 0) para baixo (v = altura), em pixels do papel: torta e com
  // fiapos, sempre igual para a mesma semente. meio: onde ela passa (0 a 1 da largura).
  var linhaDoRasgo = function (largura, altura, meio, semente) {
    var r = acaso(semente || 17), m = (meio === undefined ? 0.5 : meio) * largura, l = [];
    for (var v = 0; v <= altura + 3; v += 3) l.push([m + 13 * Math.sin(v / 110 + 0.6) + 6 * Math.sin(v / 47 + 2) + (r() - 0.5) * 3.5, Math.min(v, altura)]);
    return l;
  };
  // Até onde o rasgo desceu (0 a altura): de cima para baixo, pelo tempo desde o gesto (duracao) ou
  // pelo puxão das mãos (cede: px de puxão para rasgar inteiro), o que vier primeiro. O papel cede
  // rápido: com um palmo de puxão já rasgou até embaixo.
  var pontaDoRasgo = function (t, rasga, puxao, altura, op) {
    op = op || {};
    if (t < rasga) return 0;
    var pelaHora = liso(rasga, rasga + (op.duracao || 0.22), t);
    var pelaMao = Math.pow(clamp(puxao / (op.cede || 175), 0, 1), 0.85);
    return clamp(0.03 + 0.97 * Math.max(pelaHora, pelaMao), 0, 1) * altura;
  };

  // A série de uma mão andada de dx px para o lado (a mão que falta, do lado da outra).
  var deslocada = function (serie, dx) {
    return serie.map(function (q) {
      var r = {}, k;
      for (k in q) r[k] = q[k];
      r.x = q.x + dx;
      if (q.pontos) r.pontos = q.pontos.map(function (p) { return [p[0] + dx, p[1]]; });
      return r;
    });
  };
  // Uma mão parada em (x, y), para o papel sem nenhuma mão medida.
  var paradaEm = function (x, y) {
    var pontos = [];
    for (var k = 0; k < 21; k++) pontos.push([x, y]);
    var m = { x: x, y: y, tamanho: 110, angulo: 0, pontos: pontos };
    var a = {}, b = {}, c;
    for (c in m) { a[c] = m[c]; b[c] = m[c]; }
    a.t = -1e6; b.t = 1e6;
    return [a, b];
  };
  // As duas mãos do papel, sempre com medida. Com só uma das duas medida no trecho (a outra ficou
  // fora do quadro, ou a tela não pediu as mãos), a que falta segue a outra, do lado dela, a 80% da
  // largura do papel: o papel fica inteiro preso na mão que existe e rasga pela hora. Sem nenhuma,
  // as duas ficam paradas no meio do quadro, a um terço da altura. O vídeo nunca quebra por isso.
  var maosDoPapel = function (maos, W) {
    var E = maos && maos.esquerda, D = maos && maos.direita;
    var semE = !E || E.vazio, semD = !D || D.vazio;
    if (!semE && !semD) return { E: E, D: D, completou: false };
    var abre = 0.8 * W, buraco = (!semE ? E : !semD ? D : {}).buraco || 0.2;
    if (semE && semD) {
      var y = 1920 / 3;
      return { E: criar(paradaEm(540 - abre / 2, y), { buraco: buraco }), D: criar(paradaEm(540 + abre / 2, y), { buraco: buraco }), completou: true };
    }
    if (semE) return { E: criar(deslocada(D.serie, -abre), { buraco: buraco }), D: D, completou: true };
    return { E: E, D: criar(deslocada(E.serie, abre), { buraco: buraco }), completou: true };
  };

  // O papel preso pelas duas mãos (pela pinça de cada uma): inteiro, pende do meio das duas; no
  // gesto (rasga), rasga de cima para baixo; cada metade fica pendurada na sua mão e balança; em
  // solta, as mãos abrem e as metades caem balançando, para fora do quadro (nunca somem debaixo da
  // mão). maos: { esquerda: criar(...), direita: criar(...) }.
  // op: largura e altura (px), meio (0 a 1), ancora (0 a 1 da largura: onde cada dedo segura;
  //     padrão: onde as mãos estão no gesto), firme (0 a 1, padrão 0,6: os dedos seguram o
  //     pedaço, que balança pouco), segue (0 a 1, padrão 0: quanto o pedaço gira com o punho; no
  //     rasgo o punho torce e o papel não acompanha), final (velocidade de queda, px/s), rasga (s, o instante do gesto), solta (s, ou nada), duracao e cede (o rasgo),
  //     ponto ('pinca'), semente.
  // solta antes de rasga vale rasga: o papel rasga e cai na mesma hora (nunca sai voando).
  // Devolve também completou: true quando faltou mão medida e o papel usou a mão de reserva.
  var papel = function (maos, op) {
    op = op || {};
    var W = op.largura || 540, H = op.altura || 600, AY = 0.03 * H;
    var ponto = op.ponto || 'pinca', rasga = op.rasga === undefined ? Infinity : op.rasga, solta = op.solta === undefined ? Infinity : op.solta;
    if (solta < rasga) solta = rasga;
    var duas = maosDoPapel(maos, W), E = duas.E, D = duas.D;
    var duracao = op.duracao || 0.22;
    var mao = function (lado, t) { return (lado < 0 ? E : D).preso(Math.min(t, solta), { ponto: ponto }); };
    // Onde cada dedo segura, da borda: o que foi pedido, ou a distância entre as duas mãos no gesto
    // (o papel fica preso onde as mãos estão), entre 5% e 45% da largura.
    var antesDoGesto = rasga < Infinity ? rasga : 0;
    var AX = op.ancora !== undefined ? op.ancora * W : clamp(W / 2 - Math.hypot(mao(1, antesDoGesto).x - mao(-1, antesDoGesto).x, mao(1, antesDoGesto).y - mao(-1, antesDoGesto).y) / 2, 0.05 * W, 0.45 * W);
    var linha = linhaDoRasgo(W, H, op.meio, op.semente);
    // inteiro: o meio de cima pende do meio das duas mãos e inclina pouco com elas (no máximo
    // 0,3 rad: com as mãos juntas, um punho que desce não pode virar o papel inteiro)
    var inteiro = function (t) {
      var e = mao(-1, t), d = mao(1, t);
      return { x: (e.x + d.x) / 2, y: (e.y + d.y) / 2, rad: clamp(0.6 * Math.atan2(d.y - e.y, Math.max(Math.abs(d.x - e.x), 0.5 * W)), -0.3, 0.3), ax: W / 2 };
    };
    var noMundo = function (pose, x, v) { var c = Math.cos(pose.rad), s = Math.sin(pose.rad), dx = x - pose.ax, dy = v - AY; return { x: pose.x + dx * c - dy * s, y: pose.y + dx * s + dy * c }; };
    var I0 = rasga < Infinity ? inteiro(rasga) : null;
    var puxao = function (t) {
      var e0 = mao(-1, rasga), d0 = mao(1, rasga), e = mao(-1, t), d = mao(1, t);
      return Math.hypot((d.x - e.x) - (d0.x - e0.x), (d.y - e.y) - (d0.y - e0.y));
    };
    var ponta = function (t) { return pontaDoRasgo(t, rasga, puxao(Math.min(t, solta)), H, { duracao: duracao, cede: op.cede }); };
    // cada metade presa na sua mão: o canto vai para dentro dos dedos enquanto rasga, e o pedaço
    // balança pendurado (segue o giro da mão, como papel preso firme nos dedos)
    var metade = function (lado, t) {
      var ax = lado < 0 ? AX : W - AX, f = liso(rasga - 0.02, rasga + duracao, t);
      var canto = noMundo(I0, ax, AY), m0 = mao(lado, rasga);
      var radBal = (lado < 0 ? E : D).balanco(Math.min(t, solta), { ponto: ponto, comprimento: 0.55 * H, amortece: 6, de: rasga, inicio: I0.rad, repouso: 0, segue: op.segue || 0, firme: op.firme === undefined ? 0.6 : op.firme });
      var m = mao(lado, t);
      var pose = { x: m.x + (canto.x - m0.x) * (1 - f), y: m.y + (canto.y - m0.y) * (1 - f), rad: radBal, ax: ax };
      if (t > solta) {
        var q = (lado < 0 ? E : D).soltar(t, solta, { ponto: ponto, lado: lado, rad0: radBal, final: op.final || 1500 });
        var m1 = mao(lado, solta);
        pose.x += q.x - m1.x; pose.y += q.y - m1.y; pose.rad = q.rad;
      }
      return pose;
    };
    // O estado no tempo t: inteiro ou rasgado (até onde), e a pose de cada parte.
    var em = function (t) {
      if (t < rasga) return { inteiro: true, ponta: 0, pose: inteiro(t) };
      // pose: o pedaço ainda inteiro, embaixo da ponta do rasgo, fica onde o papel estava no gesto
      return { inteiro: false, ponta: ponta(t), pose: I0, esquerda: metade(-1, t), direita: metade(1, t), solto: t > solta };
    };

    // Desenho no canvas g: folha é um canvas (ou imagem) com o papel inteiro, do tamanho W x H.
    // base: { k, ox, oy } leva o take para a moldura da tela (o animacao.js põe).
    // op2: sombra (true: a sombra do papel na roupa, atrás), fiapos (true).
    var telas = {};
    var tela = function (nome, doc) { if (!telas[nome]) { telas[nome] = doc.createElement('canvas'); telas[nome].width = 1080; telas[nome].height = 1920; } return telas[nome]; };
    // Uma metade rasgada (mt: canvas com ela, em pixels do papel) no canvas h: de cima até a ponta
    // do rasgo vai com a mão (pm); da ponta + EMENDA para baixo fica onde o papel estava (fixo);
    // no meio, a faixa de emenda em tiras finas. Cada tira é um quadrilátero com os quatro cantos
    // tirados da mesma conta da borda (a borda de baixo de uma é a de cima da seguinte), desenhado
    // em dois triângulos (o canvas só sabe transformação afim). Cada pedaço passa 1,6 px da sua
    // borda de baixo, e o seguinte fica por cima: não sobra fresta entre eles.
    var EMENDA = 40, TIRAS = 10;
    var bordasDaMetade = function (ponta) {
      if (ponta >= H) return [0, H];
      var b = [0];
      if (ponta > 0.01) b.push(ponta);
      for (var i = 1; i <= TIRAS; i++) { var v = ponta + EMENDA * i / TIRAS; if (v >= H - 0.01) break; b.push(v); }
      b.push(H);
      return b;
    };
    var desenharMetade = function (h, mt, base, pm, fixo, ponta) {
      var peso = function (v) { return ponta >= H ? 0 : liso(ponta, ponta + EMENDA, v); };
      var canto = function (x, v) { var w = peso(v), p = noMundo(pm, x, v), q = noMundo(fixo, x, v); return { x: mix(p.x, q.x, w), y: mix(p.y, q.y, w) }; };
      var mais = function (p, q, f) { return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }; };
      var caminho = function (pts) { h.beginPath(); pts.forEach(function (p, i) { if (i) h.lineTo(p.x, p.y); else h.moveTo(p.x, p.y); }); h.closePath(); };
      var b = bordasDaMetade(ponta);
      for (var k = 0; k < b.length - 1; k++) {
        var v0 = b[k], v1 = b[k + 1], dv = v1 - v0;
        if (dv < 0.01) continue;
        var sobra = v1 < H ? 1.6 : 0;
        var L0 = canto(0, v0), R0 = canto(W, v0), L1 = canto(0, v1), R1 = canto(W, v1);
        // triângulo de cima (L0, R0, L1): a afim que leva os cantos do papel para eles
        var a1 = (R0.x - L0.x) / W, b1 = (R0.y - L0.y) / W, c1 = (L1.x - L0.x) / dv, d1 = (L1.y - L0.y) / dv;
        var desenha = function (a, bb, c, d, e, f) {
          h.setTransform(base.k, 0, 0, base.k, base.ox, base.oy);
          h.transform(a, bb, c, d, e, f);
          h.drawImage(mt, 0, v0, W, dv + sobra, 0, v0, W, dv + sobra);
        };
        if (peso(v0) === peso(v1)) {
          // pedaço que não dobra (todo com a mão ou todo parado): um paralelogramo só
          h.save(); desenha(a1, b1, c1, d1, L0.x - c1 * v0, L0.y - d1 * v0); h.restore();
          continue;
        }
        // a tira, alargada 2 px para os lados (a borda do papel é a da imagem, não a do recorte) e
        // 1,6 px para baixo
        var lado = 2 / W, desce = sobra / dv;
        var Le0 = mais(R0, L0, 1 + lado), Re0 = mais(L0, R0, 1 + lado), Le1 = mais(R1, L1, 1 + lado), Re1 = mais(L1, R1, 1 + lado);
        var Leb = mais(Le0, Le1, 1 + desce), Reb = mais(Re0, Re1, 1 + desce);
        h.save();
        h.setTransform(base.k, 0, 0, base.k, base.ox, base.oy);
        caminho([Le0, Re0, Reb, Leb]); h.clip();
        desenha(a1, b1, c1, d1, L0.x - c1 * v0, L0.y - d1 * v0);
        h.restore();
        // triângulo de baixo (R1, L1, R0), por cima do de cima, recortado na diagonal
        var a2 = (R1.x - L1.x) / W, b2 = (R1.y - L1.y) / W, c2 = (R1.x - R0.x) / dv, d2 = (R1.y - R0.y) / dv;
        h.save();
        h.setTransform(base.k, 0, 0, base.k, base.ox, base.oy);
        caminho([R0, L1, Le1, Leb, Reb, Re1, Re0]); h.clip();
        desenha(a2, b2, c2, d2, R1.x - a2 * W - c2 * v1, R1.y - b2 * W - d2 * v1);
        h.restore();
      }
      h.setTransform(1, 0, 0, 1, 0, 0);
    };
    var aplicar = function (h, base, pose) { h.setTransform(base.k, 0, 0, base.k, base.ox, base.oy); h.translate(pose.x, pose.y); h.rotate(pose.rad); h.translate(-pose.ax, -AY); };
    var desenhar = function (g, t, folha, base, op2) {
      op2 = op2 || {};
      base = base || { k: 1, ox: 0, oy: 0 };
      var doc = g.canvas.ownerDocument;
      var acum = tela('acum', doc), a = acum.getContext('2d');
      a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, 1080, 1920);
      var e = em(t);
      if (e.inteiro) { a.save(); aplicar(a, base, e.pose); a.drawImage(folha, 0, 0, W, H); a.restore(); }
      else {
        [-1, 1].forEach(function (lado) {
          // a metade, recortada pela linha do rasgo, com a borda branca de papel rasgado
          var mt = tela(lado < 0 ? 'me' : 'md', doc), p = mt.getContext('2d');
          p.setTransform(1, 0, 0, 1, 0, 0); p.clearRect(0, 0, mt.width, mt.height);
          p.save(); p.beginPath(); p.moveTo(lado < 0 ? 0 : W, 0); linha.forEach(function (q) { p.lineTo(q[0], q[1]); }); p.lineTo(lado < 0 ? 0 : W, H + 3); p.closePath(); p.clip();
          p.drawImage(folha, 0, 0, W, H); p.restore();
          p.beginPath(); var feito = false;
          linha.forEach(function (q) { if (q[1] > e.ponta) return; if (feito) p.lineTo(q[0], q[1]); else { p.moveTo(q[0], q[1]); feito = true; } });
          p.strokeStyle = 'rgba(248,245,236,.96)'; p.lineWidth = lado > 0 ? 3.4 : 1.6; p.stroke();
          // Acima da ponta do rasgo, a metade vai com a sua mão; abaixo, o papel ainda está inteiro
          // e fica onde estava. Uma faixa de 40 px embaixo da ponta emenda as duas, em tiras finas.
          // Cada borda de tira tem os dois cantos (x = 0 e x = W) no lugar certo, e a tira de baixo
          // começa exatamente onde a de cima terminou: o papel dobra na emenda, sem degrau nem
          // lasca, mesmo com a mão rápida. Rasgado até embaixo (ou solto), tudo vai com a mão.
          var pm = lado < 0 ? e.esquerda : e.direita;
          desenharMetade(a, mt, base, pm, e.pose, !e.solto && e.ponta < H ? e.ponta : H);
        });
        a.setTransform(1, 0, 0, 1, 0, 0);
      }
      // a sombra do papel na roupa, atrás dele
      if (op2.sombra !== false) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.45; g.filter = 'brightness(0) blur(16px)'; g.drawImage(acum, 14 * base.k, 20 * base.k); g.restore(); }
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(acum, 0, 0); g.restore();
      // fiapos que saltam do rasgo, no começo dele
      if (op2.fiapos !== false && !e.inteiro && t < rasga + 0.9) {
        var fp = acaso(77), P0 = metade(-1, rasga + 0.05), meio = (op.meio === undefined ? 0.5 : op.meio) * W;
        for (var z = 0; z < 16; z++) {
          var hz = fp() * H * 0.95, tz = rasga + 0.02 + 0.11 * hz / H, vx = 60 + 260 * fp(), vy = -220 * fp(), gi = 9 * (fp() - 0.5), tm = 3 + 5 * fp(), uz = t - tz;
          if (uz < 0) continue;
          var pz = noMundo(P0, meio, hz);
          g.save(); g.setTransform(base.k, 0, 0, base.k, base.ox, base.oy); g.globalAlpha = 0.95 * (1 - liso(0.4, 0.75, uz));
          g.translate(pz.x + vx * uz * (1 - 0.5 * uz), pz.y + vy * uz + 1500 * uz * uz); g.rotate(gi * uz + z);
          g.fillStyle = 'rgb(246,243,235)'; g.fillRect(-tm, -tm * 0.4, 2 * tm, 0.8 * tm); g.restore();
        }
      }
      return e;
    };
    return { em: em, desenhar: desenhar, linha: linha, largura: W, altura: H, noMundo: noMundo, completou: duas.completou };
  };

  // ---------- corda ----------

  // A corda que passa entre os dedos: entra na mão por cima (de um ponto fixo, ou do alto do
  // quadro) e sai por baixo, com a ponta pendurada do outro lado, balançando com a mão. Na camada
  // de trás da mão ("mao_na_frente"), os dedos cobrem o pedaço de dentro da mão: ela fica entre os
  // dedos, nunca nas costas da mão.
  // m: criar(...) da mão. op: ponto ('pinca'), rabo (px de corda embaixo da mão, padrão 300),
  //    topo ([x, y] de onde ela vem; padrão: reto para cima, até fora do quadro), passo (px entre
  //    os pontos, padrão 15), pega (s: antes disso a mão ainda não pegou; a corda desce do alto em
  //    "desce" segundos e para onde a mão vai fechar), desce (s, padrão 0,6).
  // em(t) devolve { pontos: [[x, y], ...] de cima para a ponta, pinca: [x, y], ponta: [x, y] }.
  var corda = function (m, op) {
    op = op || {};
    var ponto = op.ponto || 'pinca', rabo = op.rabo || 300, passo = op.passo || 15, pega = op.pega === undefined ? -Infinity : op.pega, desce = op.desce || 0.6;
    var em = function (t) {
      var preso = t >= pega, p = m.preso(preso ? t : pega, { ponto: ponto });
      if (!p) return null;
      var px = p.x, py = p.y, fi;
      if (preso) fi = m.balanco(t, { ponto: ponto, comprimento: 0.6 * rabo, amortece: 2.2, de: isFinite(pega) ? pega : undefined });
      else {
        // ainda solta: desce do alto e chega quicando de leve onde a mão vai fechar
        var c = clamp((t - (pega - desce)) / desce, 0, 1), saida = 1 - Math.pow(1 - c, 3);
        py = mix(-rabo - 120, p.y, saida);
        fi = 0.08 * Math.exp(-3 * c) * Math.sin(9 * c);
      }
      var topo = op.topo || [px, -80];
      var pontos = [], n = Math.max(1, Math.round(Math.max(0, py - topo[1]) / passo));
      for (var k = 0; k < n; k++) { var f = k / n; pontos.push([mix(topo[0], px, f), mix(topo[1], py, f)]); }
      // o rabo: o giro cresce para a ponta (a corda é mole), o comprimento não muda
      var x = px, y = py, N = Math.max(2, Math.round(rabo / passo));
      pontos.push([x, y]);
      for (var j = 1; j <= N; j++) { var a = fi * j / N, ds = rabo / N; x -= Math.sin(a) * ds; y += Math.cos(a) * ds; pontos.push([x, y]); }
      return { pontos: pontos, pinca: [px, py], ponta: [x, y], presa: preso, giro: fi };
    };
    return { em: em };
  };
  // Desenha a corda (lista de pontos) no canvas g, com sombra. op: grossura (3), cor, sombra.
  var desenharCorda = function (g, pontos, op) {
    op = op || {};
    if (!pontos || pontos.length < 2) return;
    g.save();
    if (op.sombra !== false) { g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 9; g.shadowOffsetX = 7; g.shadowOffsetY = 7; }
    g.strokeStyle = op.cor || '#a99c7c'; g.lineWidth = op.grossura || 3; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(pontos[0][0], pontos[0][1]);
    for (var i = 1; i < pontos.length; i++) g.lineTo(pontos[i][0], pontos[i][1]);
    g.stroke(); g.restore();
  };

  // ---------- sombra de contato na mão ----------

  // A sombra fica na palma e no começo dos dedos (até a segunda junta): na ponta dos dedos, que
  // borra no gesto, a forma pelos pontos passa da mão de verdade e a sombra mancharia o objeto.
  var OSSOS_DA_SOMBRA = [[0, 1, 2], [0, 5, 6], [9, 10], [13, 14], [0, 17, 18]];
  // Onde vai a sombra: o meio (x, y) e os raios. Sem x e y, embaixo do objeto apoiado na palma.
  var lugarDaSombra = function (m, op) {
    op = op || {};
    var p = pontoDaMao(m, op.ponto), l = larguraDaMao(m);
    var rx = op.raio || 0.55 * l;
    return { x: op.x === undefined ? p[0] : op.x, y: op.y === undefined ? p[1] : op.y, rx: rx, ry: op.raioY || 0.32 * rx, rad: op.rad || 0, forca: op.forca === undefined ? 1 : op.forca };
  };
  // Desenha a sombra no canvas g, só onde está a mão (a palma e o começo dos dedos, pelos pontos):
  // ela escurece a pele embaixo do objeto, não a roupa. m: a mão, na mesma moldura do canvas.
  var sombraNaMao = function (g, m, op) {
    if (!m) return null;
    var s = lugarDaSombra(m, op);
    if (s.forca <= 0.01) return s;
    var doc = g.canvas.ownerDocument;
    if (!sombraNaMao.tela) { sombraNaMao.tela = doc.createElement('canvas'); sombraNaMao.tela.width = 1080; sombraNaMao.tela.height = 1920; }
    var c = sombraNaMao.tela, h = c.getContext('2d');
    h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'source-over'; h.filter = 'none'; h.clearRect(0, 0, 1080, 1920);
    h.save(); h.translate(s.x, s.y); h.rotate(s.rad); h.scale(1, s.ry / s.rx);
    var gr = h.createRadialGradient(0, 0, 0, 0, 0, s.rx);
    gr.addColorStop(0, 'rgba(20,14,10,' + 0.55 * s.forca + ')'); gr.addColorStop(0.55, 'rgba(20,14,10,' + 0.25 * s.forca + ')'); gr.addColorStop(1, 'rgba(20,14,10,0)');
    h.fillStyle = gr; h.beginPath(); h.arc(0, 0, s.rx, 0, 2 * Math.PI); h.fill(); h.restore();
    if (temPontos(m)) {
      // só onde está a mão
      var P = m.pontos, larg = larguraDaMao(m);
      h.globalCompositeOperation = 'destination-in'; h.filter = 'blur(3px)';
      h.fillStyle = '#fff'; h.strokeStyle = '#fff'; h.lineCap = 'round'; h.lineJoin = 'round'; h.lineWidth = larg * 0.22;
      h.beginPath(); OSSOS_DA_SOMBRA.forEach(function (o) { h.moveTo(P[o[0]][0], P[o[0]][1]); for (var i = 1; i < o.length; i++) h.lineTo(P[o[i]][0], P[o[i]][1]); }); h.stroke();
      h.beginPath(); [0, 1, 5, 9, 13, 17].forEach(function (i, k) { if (k) h.lineTo(P[i][0], P[i][1]); else h.moveTo(P[i][0], P[i][1]); }); h.closePath(); h.fill(); h.stroke();
      h.globalCompositeOperation = 'source-over'; h.filter = 'none';
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
    return s;
  };

  raiz.__presoNaMao = {
    pontoDaMao: pontoDaMao, anguloDaMao: anguloDaMao, larguraDaMao: larguraDaMao, maoSegura: maoSegura,
    criar: criar, linhaDoRasgo: linhaDoRasgo, pontaDoRasgo: pontaDoRasgo, papel: papel,
    corda: corda, desenharCorda: desenharCorda, lugarDaSombra: lugarDaSombra, sombraNaMao: sombraNaMao,
  };
})(typeof window !== 'undefined' ? window : globalThis);

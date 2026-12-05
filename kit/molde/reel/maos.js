/* Mãos do Reel: segue as duas mãos medidas pelo ./estudio maos e devolve a mão no tempo t, no take.
   Roda no navegador (o animacao.js usa para o ctx.maoEm e o ctx.seguirMao) e no node (a máscara da
   mão na frente do objeto, kit/scripts/lib/mao-na-frente.mjs). Assim o objeto que segue a mão e o
   furo no formato dela saem da mesma conta e andam juntos.
   Determinístico: só contas, sem DOM, sem relógio. Gerado pelo estúdio a partir de kit/molde/reel/maos.js. */
(function (raiz) {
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
  // A mão no tempo t, no take. Entre dois quadros medidos, interpola; mais longe que buraco (s)
  // de um quadro com a mão, devolve null (a mão saiu do vídeo ou borrou).
  var maoNoTake = function (serie, t, buraco) {
    var B = buraco || 0.2;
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

  raiz.__maosDoReel = { serieDaMao: serieDaMao, maoNoTake: maoNoTake };
})(typeof window !== 'undefined' ? window : globalThis);

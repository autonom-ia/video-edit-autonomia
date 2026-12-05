// O que o script de uma tela livre escreve na tela, lido pela estrutura do código e não pelas
// palavras (Issue #51). Conta o valor que vai para uma propriedade ou chave de texto
// (el.textContent = x, {text: x}, {'text': x}) ou para uma função que escreve (g.fillText(x, ...)).
// Valor de estilo montado no JS (fontFamily: 'Space Grotesk', 'circle(' + r + 'px at ...') não vai
// para nenhuma delas e fica de fora.
//
// Quando o valor é o parâmetro de uma função com nome (a biblioteca de ajuda que toda tela do Reel
// traz: G.texto = function (g, s, x, y) { g.fillText(s, x, y); }), o texto vem de quem chama: conta
// se alguma chamada passa um texto naquele lugar. Biblioteca que a tela nunca chama não escreve nada.
// O que não dá para seguir (variável de fora, callback sem nome, função passada adiante) conta como
// texto: na dúvida, sombra, porque texto sobre o rosto sem a sombra não se lê.
import { textoVisivel } from './texto-visivel.mjs';

// Propriedades e chaves que põem o valor na tela como texto: o TextPlugin ({text: 'X'} ou
// {text: {value: 'X'}}), o ScrambleText e o DOM. "value" (o campo de digitar) só vale atribuído
// (campo.value = 'X'): como chave, {value: 0} é de contador ou de configuração.
const PROPRIEDADES = new Set(['text', 'scrambleText', 'textContent', 'innerText', 'innerHTML', 'outerHTML', 'nodeValue', 'placeholder', 'value']);
const SO_ATRIBUIDA = new Set(['value']);
// Funções que escrevem o primeiro argumento na tela: o canvas e o DOM.
const FUNCOES = new Set(['fillText', 'strokeText', 'createTextNode', 'insertAdjacentText', 'insertAdjacentHTML']);
// append e prepend recebem texto ou elemento: só o texto entre aspas conta.
const FUNCOES_SO_ASPAS = new Set(['append', 'prepend']);
// Fim do valor de uma chave ou de uma atribuição, no mesmo nível de chaves e parênteses.
const FIM_DO_VALOR = new Set([',', ';', ')', '}', ']']);
const ABRE = { '(': ')', '[': ']', '{': '}' };
const PROFUNDIDADE_MAXIMA = 8;

const ehNome = (c) => Boolean(c) && ((c.toLowerCase() !== c.toUpperCase()) || (c >= '0' && c <= '9') || c === '_' || c === '$');
const ehAspa = (c) => c === "'" || c === '"' || c === '`';

// Pedaços do script: nome, texto entre aspas ou um sinal (um caractere). Comentários ficam de fora.
export function pedacosDoScript(js) {
  const fonte = String(js || '');
  const pedacos = [];
  let i = 0;
  while (i < fonte.length) {
    const ch = fonte[i];
    if (ch.trim() === '') {
      i += 1;
    } else if (ch === '/' && fonte[i + 1] === '/') {
      const fim = fonte.indexOf('\n', i);
      i = fim === -1 ? fonte.length : fim;
    } else if (ch === '/' && fonte[i + 1] === '*') {
      const fim = fonte.indexOf('*/', i + 2);
      i = fim === -1 ? fonte.length : fim + 2;
    } else if (ehAspa(ch)) {
      let texto = '';
      let j = i + 1;
      while (j < fonte.length && fonte[j] !== ch) {
        if (fonte[j] === '\\' && j + 1 < fonte.length) {
          texto += fonte[j + 1];
          j += 2;
        } else {
          texto += fonte[j];
          j += 1;
        }
      }
      // texto com ${} no meio é montado: o pedaço que vem de fora não está aqui
      pedacos.push({ tipo: 'texto', valor: texto, montado: ch === '`' && texto.includes('${') });
      i = j + 1;
    } else if (ehNome(ch)) {
      let j = i;
      while (j < fonte.length && ehNome(fonte[j])) j += 1;
      pedacos.push({ tipo: 'nome', valor: fonte.slice(i, j) });
      i = j;
    } else {
      pedacos.push({ tipo: 'sinal', valor: ch });
      i += 1;
    }
  }
  return pedacos;
}

const sinal = (p, v) => Boolean(p) && p.tipo === 'sinal' && p.valor === v;

// Posição do sinal que fecha o que abre em i ("(", "[" ou "{").
function fechamento(ps, i) {
  const abre = ps[i].valor;
  const fecha = ABRE[abre];
  let nivel = 0;
  for (let k = i; k < ps.length; k += 1) {
    if (sinal(ps[k], abre)) nivel += 1;
    else if (sinal(ps[k], fecha)) {
      nivel -= 1;
      if (nivel === 0) return k;
    }
  }
  return ps.length;
}

// Os trechos [de, ate) separados por vírgula entre os parênteses que abrem em i.
function argumentos(ps, i) {
  const fim = fechamento(ps, i);
  const lista = [];
  let de = i + 1;
  let nivel = 0;
  for (let k = i + 1; k < fim; k += 1) {
    const p = ps[k];
    if (p.tipo !== 'sinal') continue;
    if (ABRE[p.valor]) nivel += 1;
    else if (p.valor === ')' || p.valor === ']' || p.valor === '}') nivel -= 1;
    else if (p.valor === ',' && nivel === 0) {
      lista.push([de, k]);
      de = k + 1;
    }
  }
  if (fim > de) lista.push([de, fim]);
  return lista;
}

// O valor de uma chave ou atribuição que começa em i, até a vírgula, o ponto e vírgula ou o
// fechamento no mesmo nível.
function valorAte(ps, i) {
  let nivel = 0;
  for (let k = i; k < ps.length; k += 1) {
    const p = ps[k];
    if (p.tipo !== 'sinal') continue;
    if (ABRE[p.valor]) nivel += 1;
    else if (nivel > 0 && (p.valor === ')' || p.valor === ']' || p.valor === '}')) nivel -= 1;
    else if (nivel === 0 && FIM_DO_VALOR.has(p.valor)) return [i, k];
  }
  return [i, ps.length];
}

// Os nomes dos parâmetros entre os parênteses que abrem em i, cada um na sua posição.
function parametros(ps, i) {
  return argumentos(ps, i).map(([de, ate]) => (ate > de && ps[de].tipo === 'nome' ? ps[de].valor : null));
}

// O nome que recebe a função que começa em i: "G.texto = function", "texto: function",
// "var texto = function" ou "texto = (s) => {". membro: chamada como G.texto(...).
function nomeQueRecebe(ps, i) {
  const antes = ps[i - 1];
  const nome = ps[i - 2];
  if (!nome || (nome.tipo !== 'nome' && nome.tipo !== 'texto')) return null;
  if (sinal(antes, ':')) return { nome: nome.valor, membro: true, onde: i - 2 };
  if (sinal(antes, '=')) return { nome: nome.valor, membro: sinal(ps[i - 3], '.'), onde: i - 2 };
  return null;
}

// Cada função do script: o nome (se tem), os parâmetros e onde fica o corpo entre chaves.
function funcoesDoScript(ps) {
  const lista = [];
  for (let i = 0; i < ps.length; i += 1) {
    const p = ps[i];
    let params = null;
    let corpo = -1;
    let nome = null;
    if (p.tipo === 'nome' && p.valor === 'function') {
      let j = i + 1;
      if (ps[j] && ps[j].tipo === 'nome') {
        nome = { nome: ps[j].valor, membro: false, onde: j };
        j += 1;
      }
      if (!sinal(ps[j], '(')) continue;
      params = parametros(ps, j);
      corpo = fechamento(ps, j) + 1;
      nome = nomeQueRecebe(ps, i) || nome;
    } else if (sinal(p, '=') && sinal(ps[i + 1], '>')) {
      let inicio = i - 1;
      if (sinal(ps[inicio], ')')) {
        let nivel = 0;
        for (let k = inicio; k >= 0; k -= 1) {
          if (sinal(ps[k], ')')) nivel += 1;
          else if (sinal(ps[k], '(')) {
            nivel -= 1;
            if (nivel === 0) {
              inicio = k;
              break;
            }
          }
        }
        params = parametros(ps, inicio);
      } else if (ps[inicio] && ps[inicio].tipo === 'nome') {
        params = [ps[inicio].valor];
      } else continue;
      corpo = i + 2;
      nome = nomeQueRecebe(ps, inicio);
    } else continue;
    // corpo sem chaves (arrow de uma linha): não dá para saber onde acaba; quem está dentro
    // fica sem função e conta como texto
    if (!sinal(ps[corpo], '{')) continue;
    lista.push({ nome, params, de: corpo, ate: fechamento(ps, corpo) });
  }
  return lista;
}

// Cada lugar em que o script põe um valor na tela: [de, ate) do valor nos pedaços.
function escritas(ps) {
  const lista = [];
  for (let i = 0; i < ps.length; i += 1) {
    const p = ps[i];
    const a = ps[i + 1];
    const b = ps[i + 2];
    const chave = (p.tipo === 'nome' || p.tipo === 'texto') && PROPRIEDADES.has(p.valor);
    if (chave && sinal(a, ':') && !SO_ATRIBUIDA.has(p.valor)) lista.push(valorAte(ps, i + 2));
    else if (chave && p.tipo === 'nome' && sinal(a, '=') && !sinal(b, '=') && !sinal(b, '>')) lista.push(valorAte(ps, i + 2));
    else if (chave && p.tipo === 'nome' && sinal(a, '+') && sinal(b, '=')) lista.push(valorAte(ps, i + 3));
    else if (p.tipo === 'nome' && sinal(a, '(') && FUNCOES.has(p.valor)) {
      const primeiro = argumentos(ps, i + 1)[0];
      if (primeiro) lista.push(primeiro);
    } else if (p.tipo === 'nome' && sinal(a, '(') && FUNCOES_SO_ASPAS.has(p.valor)) {
      const primeiro = argumentos(ps, i + 1)[0];
      if (primeiro && primeiro[1] - primeiro[0] === 1 && ps[primeiro[0]].tipo === 'texto') lista.push(primeiro);
    }
  }
  return lista;
}

// Palavras antes de "(" que abrem uma condição, não uma chamada: if (G.texto) não passa a função.
const ABREM_CONDICAO = new Set(['if', 'while', 'switch', 'typeof']);

// O nome em k, sem "(" logo depois, entrega a função a alguém? Sim quando vira valor: atribuído
// (var f = G.texto), argumento (f(G.texto)), item de lista ou de objeto, devolvido (return G.texto)
// ou usado por .call, .apply e .bind. Conferir se existe (if (G.texto), !G.texto, typeof G.texto,
// G.texto && ...) não entrega.
function passadaAdiante(ps, k) {
  if (sinal(ps[k + 1], '.') || sinal(ps[k + 1], '[')) return true;
  let j = k - 1;
  while (sinal(ps[j], '.') && ps[j - 1] && ps[j - 1].tipo === 'nome') j -= 2;
  const antes = ps[j];
  if (!antes) return false;
  if (antes.tipo === 'nome') return antes.valor === 'return';
  if (antes.tipo !== 'sinal') return false;
  if (antes.valor === ':' || antes.valor === ',' || antes.valor === '[') return true;
  if (antes.valor === '=') {
    const anterior = ps[j - 1];
    return !(sinal(anterior, '=') || sinal(anterior, '!') || sinal(anterior, '<') || sinal(anterior, '>'));
  }
  if (antes.valor === '(') {
    const quem = ps[j - 1];
    if (quem && quem.tipo === 'nome') return !ABREM_CONDICAO.has(quem.valor);
    return sinal(quem, ')') || sinal(quem, ']');
  }
  return false;
}

function leitor(ps) {
  const funcoes = funcoesDoScript(ps);
  const emAndamento = new Set();

  // O valor [de, ate) põe texto visível na tela?
  function valorTemTexto(de, ate, profundidade) {
    if (ate <= de) return false;
    const unico = ate - de === 1 ? ps[de] : null;
    if (unico && unico.tipo === 'texto' && !unico.montado) return textoVisivel(unico.valor).trim() !== '';
    if (unico && unico.tipo === 'nome') return nomeTemTexto(unico.valor, de, profundidade);
    return true;
  }

  // O nome em "onde" é parâmetro de uma função com nome? Então o texto vem das chamadas dela.
  function nomeTemTexto(nome, onde, profundidade) {
    if (profundidade > PROFUNDIDADE_MAXIMA) return true;
    const dona = funcoes
      .filter((f) => f.de < onde && onde < f.ate && f.params.includes(nome))
      .sort((x, y) => (x.ate - x.de) - (y.ate - y.de))[0];
    if (!dona || !dona.nome) return true;
    const posicao = dona.params.indexOf(nome);
    const chave = `${dona.nome.nome}|${dona.nome.membro}|${posicao}`;
    if (emAndamento.has(chave)) return false;
    emAndamento.add(chave);
    try {
      for (let k = 0; k < ps.length; k += 1) {
        const p = ps[k];
        if (k === dona.nome.onde || p.tipo !== 'nome' || p.valor !== dona.nome.nome) continue;
        if (sinal(ps[k - 1], '.') !== dona.nome.membro) continue;
        if (!sinal(ps[k + 1], '(')) {
          // a função passada adiante pode ser chamada de outro jeito: não dá para seguir
          if (passadaAdiante(ps, k)) return true;
          continue;
        }
        const arg = argumentos(ps, k + 1)[posicao];
        if (arg && valorTemTexto(arg[0], arg[1], profundidade + 1)) return true;
      }
      return false;
    } finally {
      emAndamento.delete(chave);
    }
  }

  return { valorTemTexto };
}

// O script escreve algum texto visível na tela?
export function scriptEscreveTexto(js) {
  const ps = pedacosDoScript(js);
  const { valorTemTexto } = leitor(ps);
  return escritas(ps).some(([de, ate]) => valorTemTexto(de, ate, 0));
}

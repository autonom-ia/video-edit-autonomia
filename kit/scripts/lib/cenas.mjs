// Validação da tabela de cenas (cenas.json), com os limites da spec D.4 e D.6.
import { contarPalavras, normalizar, contemTermo, arred } from './texto.mjs';
import { RITMO, LIMITES_TELA, TITULO_GANCHO, FAIXA, ROSTO_NENHUM_MAX_PCT, LEGENDA_ROSTO_Y, EFEITOS_DE_CENA, SERIE, TELA_LIVRE, MAO_NA_FRENTE } from './regras.mjs';
import { aviso } from './saida.mjs';
import { lerTelaDeArquivo, camadaDaTela, intervaloNoAr, chamadasDeGesto } from './telas-livres.mjs';
import { validarEfeito, fichaDoEfeito } from './efeitos.mjs';
import { validarGestos } from './gestos.mjs';

const CHAVES_TOPO = ['versao', 'duracao_alvo_s', 'direcao_de_arte', 'titulo_gancho', 'legenda_rosto_y', 'apps_reais', 'serie', 'cenas', 'telas', 'cta', 'gestos'];
const CHAVES_CENA = ['id', 'fala', 'inicio', 'fim', 'rosto', 'faixa', 'zoom', 'tela', 'enfase', 'sons', 'virada', 'reconstrucao', 'efeito'];
const CHAVES_TELA = ['id', 'tipo', 'campos', 'entra', 'sai'];
const CAMPOS = {
  card: ['texto'],
  frase: ['texto', 'apoio'],
  numero: ['numero', 'apoio', 'origem'],
  lista: ['titulo', 'itens'],
  passos: ['itens', 'atual'],
  conversa: ['nome', 'status', 'mensagens'],
  prompt: ['prompt', 'resposta'],
  notificacao: ['app', 'texto'],
  cta: ['palavra', 'frase'],
  checklist: ['titulo', 'itens'],
  // Desenhada pelo assistente: HTML, CSS e animação num arquivo do projeto.
  livre: ['arquivo', 'descricao', 'entrada', 'camada', 'maos', 'mao_na_frente', 'tem_texto'],
  // Gravação de tela, vídeo de apoio ou imagem, preparada pelo comando "midia".
  midia: ['arquivo', 'descricao', 'encaixe'],
};
// Telas cujo movimento vem do próprio conteúdo (sem limite de palavras por campo).
export const TELAS_DE_ARQUIVO = ['livre', 'midia'];
export const TIPOS_DE_TELA = Object.keys(CAMPOS);
export const EFEITOS = ['impacto-forte', 'impacto-medio', 'whoosh-rapido', 'whoosh-medio', 'swish', 'pop', 'zip', 'teclado', 'brilho', 'notificacao-saida', 'notificacao-sucesso', 'vibrar', 'subida', 'cintilar'];

// Tela livre e mídia mais longas que 8 s não são recusadas: o motor divide o tempo delas em partes
// iguais de até 8 s (Issue #51). Cada parte é conferida como uma tela: a folha de quadros fotografa o
// começo de cada uma, a mídia faz um movimento lento por parte, e a tela livre recebe as partes
// (ctx.partes) para mudar o que mostra a cada uma.
export function partesDaTela(entra, sai, maximo = RITMO.telaLivreMaxS) {
  const duracao = sai - entra;
  const n = duracao > maximo + 1e-6 ? Math.ceil(duracao / maximo - 1e-9) : 1;
  const passo = duracao / n;
  const ponto = (k) => (k === 0 ? entra : k === n ? sai : arred(entra + k * passo, 3));
  return Array.from({ length: n }, (_, k) => ({ entra: ponto(k), sai: ponto(k + 1) }));
}

// O id vira nome de arquivo (telas/<id>.png) e seletor (#tela-<id>).
export function idSeguro(id) {
  if (!id || id.length > 40) return false;
  for (const ch of id) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '-' || ch === '_';
    if (!ok) return false;
  }
  return true;
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const txt = (v) => typeof v === 'string';

function chavesDesconhecidas(obj, permitidas, onde, problemas) {
  for (const chave of Object.keys(obj || {})) {
    if (chave === 'etiqueta') problemas.push({ onde, problema: 'a chave "etiqueta" é proibida (nada de faixa de "simulação")' });
    else if (!permitidas.includes(chave)) problemas.push({ onde, problema: `chave desconhecida: "${chave}"` });
  }
}

function limite(problemas, onde, campo, texto, max) {
  if (!txt(texto)) {
    problemas.push({ onde, problema: `"${campo}" precisa ser texto` });
    return;
  }
  const n = contarPalavras(texto);
  if (n > max) problemas.push({ onde, problema: `"${campo}" tem ${n} palavras; o limite é ${max}`, tipo: 'limite' });
}

export function palavrasDaTela(tela) {
  const c = tela.campos || {};
  const partes = [];
  for (const v of Object.values(c)) {
    if (txt(v)) partes.push(v);
    else if (Array.isArray(v)) for (const item of v) partes.push(txt(item) ? item : (item && item.texto) || '');
  }
  if (TELAS_DE_ARQUIVO.includes(tela.tipo)) return 0;
  if (tela.tipo === 'numero') return contarPalavras(`${c.numero || ''} ${c.apoio || ''}`);
  // O checklist é recapitulação: lê-se o contador e o título, não cada item.
  if (tela.tipo === 'checklist') return contarPalavras(c.titulo || '') + 2;
  return contarPalavras(partes.join(' '));
}

export function validarTela(tela, onde, { pastaProjeto = null } = {}) {
  const problemas = [];
  chavesDesconhecidas(tela, CHAVES_TELA, onde, problemas);
  if (!txt(tela.id) || !tela.id) problemas.push({ onde, problema: 'tela sem "id"' });
  else if (!idSeguro(tela.id)) problemas.push({ onde, problema: `"id" da tela só pode ter letras sem acento, números, "-" e "_" (veio "${tela.id}")` });
  if (!TIPOS_DE_TELA.includes(tela.tipo)) {
    problemas.push({ onde, problema: `tipo de tela desconhecido: "${tela.tipo}"` });
    return problemas;
  }
  const c = tela.campos || {};
  if (typeof c !== 'object' || Array.isArray(c)) {
    problemas.push({ onde, problema: '"campos" precisa ser um objeto' });
    return problemas;
  }
  chavesDesconhecidas(c, CAMPOS[tela.tipo], `${onde}.campos`, problemas);
  const L = LIMITES_TELA[tela.tipo];
  switch (tela.tipo) {
    case 'card':
      limite(problemas, onde, 'texto', c.texto, L.texto);
      break;
    case 'frase':
      limite(problemas, onde, 'texto', c.texto, L.texto);
      if (c.apoio !== undefined) limite(problemas, onde, 'apoio', c.apoio, L.apoio);
      break;
    case 'numero':
      limite(problemas, onde, 'numero', String(c.numero ?? ''), L.numero);
      limite(problemas, onde, 'apoio', c.apoio ?? '', L.apoio);
      if (!txt(c.origem) || !c.origem.trim()) problemas.push({ onde, problema: 'número sem "origem" (de onde vem o número)', tipo: 'origem' });
      break;
    case 'lista': {
      if (c.titulo !== undefined) limite(problemas, onde, 'titulo', c.titulo, L.titulo);
      const itens = Array.isArray(c.itens) ? c.itens : [];
      if (itens.length < L.itensMin || itens.length > L.itensMax) problemas.push({ onde, problema: `lista precisa de ${L.itensMin} a ${L.itensMax} itens`, tipo: 'limite' });
      itens.forEach((it, i) => limite(problemas, onde, `itens[${i}]`, it, L.item));
      break;
    }
    case 'passos': {
      const itens = Array.isArray(c.itens) ? c.itens : [];
      if (itens.length < L.itensMin || itens.length > L.itensMax) problemas.push({ onde, problema: `passos precisa de ${L.itensMin} a ${L.itensMax} itens`, tipo: 'limite' });
      itens.forEach((it, i) => limite(problemas, onde, `itens[${i}]`, it, L.item));
      if (!Number.isInteger(c.atual) || c.atual < 0 || c.atual >= Math.max(1, itens.length)) {
        problemas.push({ onde, problema: `"atual" conta do 0: o primeiro passo é 0, o segundo é 1, o último é ${Math.max(0, itens.length - 1)} (veio ${JSON.stringify(c.atual)})` });
      }
      break;
    }
    case 'conversa': {
      limite(problemas, onde, 'nome', c.nome, L.nome);
      if (c.status !== undefined) limite(problemas, onde, 'status', c.status, L.status);
      const msgs = Array.isArray(c.mensagens) ? c.mensagens : [];
      if (msgs.length < L.mensagensMin || msgs.length > L.mensagensMax) problemas.push({ onde, problema: `conversa precisa de ${L.mensagensMin} a ${L.mensagensMax} mensagens`, tipo: 'limite' });
      msgs.forEach((m, i) => {
        if (!m || (m.de !== 'outro' && m.de !== 'eu')) problemas.push({ onde, problema: `mensagens[${i}].de precisa ser "outro" ou "eu"` });
        limite(problemas, onde, `mensagens[${i}].texto`, m && m.texto, L.mensagem);
        chavesDesconhecidas(m, ['de', 'texto'], `${onde}.mensagens[${i}]`, problemas);
      });
      break;
    }
    case 'prompt':
      limite(problemas, onde, 'prompt', c.prompt, L.prompt);
      limite(problemas, onde, 'resposta', c.resposta, L.resposta);
      break;
    case 'notificacao':
      if (!L.apps.includes(c.app)) problemas.push({ onde, problema: `"app" precisa ser um destes: ${L.apps.join(', ')}` });
      limite(problemas, onde, 'texto', c.texto, L.texto);
      break;
    case 'cta':
      if (!txt(c.palavra) || !c.palavra.trim() || contarPalavras(c.palavra) !== 1) problemas.push({ onde, problema: '"palavra" do pedido precisa ser uma palavra só' });
      limite(problemas, onde, 'frase', c.frase ?? '', L.frase);
      break;
    case 'checklist': {
      if (c.titulo !== undefined) limite(problemas, onde, 'titulo', c.titulo, L.titulo);
      const itens = Array.isArray(c.itens) ? c.itens : [];
      if (itens.length < L.itensMin || itens.length > L.itensMax) problemas.push({ onde, problema: `checklist precisa de ${L.itensMin} a ${L.itensMax} itens`, tipo: 'limite' });
      itens.forEach((it, i) => limite(problemas, onde, `itens[${i}]`, it, L.item));
      break;
    }
    case 'livre':
    case 'midia': {
      if (!txt(c.descricao) || !c.descricao.trim()) problemas.push({ onde, problema: '"descricao" diz em uma frase o que a tela mostra (vai para o avaliador)' });
      if (tela.tipo === 'livre' && c.entrada !== undefined && !['padrao', 'propria'].includes(c.entrada)) problemas.push({ onde, problema: '"entrada" é "padrao" (o estúdio faz a chegada e a saída) ou "propria" (a sua animação faz)' });
      if (tela.tipo === 'livre' && c.camada !== undefined && !TELA_LIVRE.camadas.includes(c.camada)) problemas.push({ onde, problema: '"camada" é "frente" (por cima de tudo, o padrão) ou "atras" (cenário atrás da pessoa recortada)' });
      if (tela.tipo === 'livre' && c.maos !== undefined && typeof c.maos !== 'boolean') problemas.push({ onde, problema: '"maos" é true (a tela recebe a posição das mãos, medida pelo ./estudio maos) ou false' });
      if (tela.tipo === 'livre' && c.mao_na_frente !== undefined) {
        if (!MAO_NA_FRENTE.lados.includes(c.mao_na_frente)) problemas.push({ onde, problema: '"mao_na_frente" é "ambas", "maior", "esquerda" ou "direita" (da tela): a mão que fica na frente do objeto' });
        else if (c.camada === 'frente') problemas.push({ onde, problema: '"mao_na_frente" põe a tela atrás da pessoa, com só a mão na frente: tire "camada": "frente"' });
        else if (c.maos === false) problemas.push({ onde, problema: '"mao_na_frente" precisa das mãos medidas: tire "maos": false' });
      }
      if (tela.tipo === 'midia' && (c.camada !== undefined || c.maos !== undefined || c.mao_na_frente !== undefined)) problemas.push({ onde, problema: '"camada", "maos" e "mao_na_frente" são só da tela livre' });
      if (tela.tipo === 'livre' && c.tem_texto !== undefined && typeof c.tem_texto !== 'boolean') problemas.push({ onde, problema: '"tem_texto" é true (a tela escreve texto, e a sombra do alto do rosto aparece) ou false (não escreve)' });
      if (tela.tipo === 'midia' && c.encaixe !== undefined && !['cobrir', 'conter'].includes(c.encaixe)) problemas.push({ onde, problema: '"encaixe" é "cobrir" (enche o espaço) ou "conter" (mostra tudo)' });
      const lido = lerTelaDeArquivo(tela, pastaProjeto);
      lido.problemas.forEach((problema) => problemas.push({ onde, problema }));
      break;
    }
    default:
      break;
  }
  if (num(tela.entra) && num(tela.sai)) {
    if (tela.sai <= tela.entra) problemas.push({ onde, problema: '"sai" precisa ser depois de "entra"' });
    // tela livre e mídia longas o motor divide (partesDaTela); a tela do molde tem limite
    const deArquivo = TELAS_DE_ARQUIVO.includes(tela.tipo);
    if (!deArquivo && tela.sai - tela.entra > RITMO.telaMaxS + 1e-6) problemas.push({ onde, problema: `tela fica ${(tela.sai - tela.entra).toFixed(2)} s no ar; o máximo é ${RITMO.telaMaxS} s` });
  } else {
    problemas.push({ onde, problema: 'tela precisa de "entra" e "sai" em segundos' });
  }
  return problemas;
}

export { gestosCitados } from './telas-livres.mjs';

// Devolve {problemas: [...], avisos: [...]}. Problemas reprovam (exit 2); avisos só informam.
// Apps que o aluno usa de verdade e cita na fala: nome, de onde veio a referência e por quê.
// O app precisa aparecer na fala pelo nome ou pelo jeito que o aluno chamou ("citado_como").
function validarAppsReais(lista, cenas, problemas) {
  if (lista === undefined) return;
  if (!Array.isArray(lista)) {
    problemas.push({ onde: 'apps_reais', problema: 'precisa ser uma lista' });
    return;
  }
  const falas = normalizar(cenas.map((c) => c.fala || '').join(' '));
  lista.forEach((app, i) => {
    const onde = `apps_reais[${i}]`;
    chavesDesconhecidas(app, ['nome', 'referencia', 'porque', 'citado_como'], onde, problemas);
    for (const campo of ['nome', 'referencia', 'porque']) {
      if (!app || !txt(app[campo]) || !app[campo].trim()) problemas.push({ onde, problema: `falta "${campo}"` });
    }
    if (!app || !txt(app.nome) || !app.nome.trim()) return;
    const comoFalou = txt(app.citado_como) && app.citado_como.trim() ? app.citado_como : '';
    if (!contemTermo(falas, app.nome) && !(comoFalou && contemTermo(falas, comoFalou))) {
      problemas.push({ onde, problema: `"${app.nome}" não aparece na fala. App liberado é o que o aluno usa e cita; se ele chamou de outro jeito, ponha as palavras dele em "citado_como"` });
    }
  });
}

export function validarCenas(dados, { briefing = null, pastaProjeto = null } = {}) {
  const problemas = [];
  const avisos = [];
  if (!dados || typeof dados !== 'object') return { problemas: [{ onde: 'cenas.json', problema: 'arquivo vazio ou inválido' }], avisos };
  chavesDesconhecidas(dados, CHAVES_TOPO, 'cenas.json', problemas);
  const ly = dados.legenda_rosto_y;
  if (ly !== undefined && !(typeof ly === 'number' && ly >= LEGENDA_ROSTO_Y.min && ly <= LEGENDA_ROSTO_Y.max)) {
    problemas.push({ onde: 'legenda_rosto_y', problema: `a altura da legenda com o rosto cheio vai de ${LEGENDA_ROSTO_Y.min} a ${LEGENDA_ROSTO_Y.max} (zona segura); veio ${JSON.stringify(ly)}` });
  }
  const tg = dados.titulo_gancho;
  if (!tg || !txt(tg.texto) || !tg.texto.trim()) problemas.push({ onde: 'titulo_gancho', problema: 'falta o título do gancho (texto escrito no quadro 0)' });
  else {
    limite(problemas, 'titulo_gancho', 'texto', tg.texto, TITULO_GANCHO.texto);
    if (tg.publico !== undefined && tg.publico !== '') limite(problemas, 'titulo_gancho', 'publico', tg.publico, TITULO_GANCHO.publico);
    chavesDesconhecidas(tg, ['texto', 'publico'], 'titulo_gancho', problemas);
  }
  const cenas = Array.isArray(dados.cenas) ? dados.cenas : [];
  const telas = Array.isArray(dados.telas) ? dados.telas : [];
  if (!cenas.length) problemas.push({ onde: 'cenas', problema: 'não há nenhuma cena' });
  const idsTela = new Set(telas.map((t) => t.id));
  telas.forEach((t, i) => problemas.push(...validarTela(t, `telas[${i}] (${t.id || 'sem id'})`, { pastaProjeto })));
  // Tela atrás da pessoa: o recorte grava recorte/<id>.webm, então o id não pode ser o de uma
  // cena; e o cenário só aparece com o rosto cheio (faixa 0), onde a pessoa ocupa o quadro.
  telas.forEach((t, i) => {
    if (camadaDaTela(t) !== 'atras' || !num(t.entra)) return;
    const onde = `telas[${i}] (${t.id || 'sem id'})`;
    if (cenas.some((c) => c.id === t.id)) problemas.push({ onde, problema: `a tela atrás da pessoa não pode ter o mesmo id de uma cena ("${t.id}")` });
    // o vídeo da mão grava recorte/<id>-mao.webm, ao lado dos recortes de cena e de tela
    const daMao = `${t.id}${MAO_NA_FRENTE.sufixo}`;
    if (t.campos && t.campos.mao_na_frente && [...cenas, ...telas].some((x) => x.id === daMao)) problemas.push({ onde, problema: `o vídeo da mão desta tela se chama "${daMao}": nenhuma cena ou tela pode ter esse id. Troque um dos dois` });
    const fim = num(t.sai) ? t.sai : t.entra;
    const outraFaixa = cenas.some((c) => num(c.inicio) && num(c.fim) && c.inicio < fim && c.fim > t.entra && c.faixa !== 0);
    if (cenas.length && (faixaNoInstante(cenas, t.entra + 0.2) !== 0 || outraFaixa)) problemas.push({ onde, problema: `tela com ${t.campos && t.campos.mao_na_frente ? '"mao_na_frente"' : '"camada": "atras"'} só com o rosto cheio (faixa 0) do começo ao fim dela` });
    // Efeito de cena mexe no take (corta, inclina, encolhe) e às vezes tem o próprio recorte. O
    // recorte da tela atrás fica por cima, inteiro e parado: desfaria o efeito ou mostraria a pessoa
    // duas vezes. Os dois não dividem o mesmo trecho.
    const no = intervaloNoAr({ ...t, sai: fim });
    const comEfeito = cenas.find((c) => c.efeito && fichaDoEfeito(c.efeito.nome) && num(c.inicio) && num(c.fim) && c.inicio < no.fim && c.fim > no.inicio);
    if (comEfeito) problemas.push({ onde, problema: `tela com ${t.campos && t.campos.mao_na_frente ? '"mao_na_frente"' : '"camada": "atras"'} no mesmo trecho da cena ${comEfeito.id}, que tem o efeito "${comEfeito.efeito.nome}": o recorte da tela desfaria o efeito. Mude o tempo da tela ou tire o efeito` });
  });
  validarAppsReais(dados.apps_reais, cenas, problemas);
  problemas.push(...validarGestos(dados.gestos));
  const idsGesto = new Set((Array.isArray(dados.gestos) ? dados.gestos : []).map((g) => g && g.id));
  // tela livre que lê ctx.gesto('id') precisa do gesto na lista
  telas.forEach((t, i) => {
    if (t.tipo !== 'livre') return;
    const lido = lerTelaDeArquivo(t, pastaProjeto);
    const chamadas = chamadasDeGesto(lido.conteudo || '');
    for (const id of chamadas.ids) {
      if (!idsGesto.has(id)) problemas.push({ onde: `telas[${i}] (${t.id || 'sem id'})`, problema: `a tela usa ctx.gesto('${id}'), mas não há gesto "${id}" na lista "gestos"` });
    }
    // id montado no código (variável, conta): aqui não dá para conferir; no vídeo, id fora da
    // lista para a animação com erro
    if (chamadas.semId) avisos.push(aviso('GESTO_SEM_ID_ESCRITO', { tela: t.id, chamadas: chamadas.semId }));
  });

  let anterior = null;
  let semRosto = 0;
  let total = 0;
  let cheiaInicio = null;
  const idsCena = new Set();
  cenas.forEach((c, i) => {
    const onde = `cenas[${i}] (${c.id || 'sem id'})`;
    chavesDesconhecidas(c, CHAVES_CENA, onde, problemas);
    // o id da cena vira nome de arquivo (recorte/<id>.webm) e seletor (#ef-<id>-fundo)
    if (!txt(c.id) || !idSeguro(c.id)) problemas.push({ onde, problema: `"id" da cena só pode ter letras sem acento, números, "-" e "_" (veio ${JSON.stringify(c.id)})` });
    else if (idsCena.has(c.id)) problemas.push({ onde, problema: `id de cena repetido: "${c.id}"` });
    else idsCena.add(c.id);
    if (!num(c.inicio) || !num(c.fim)) {
      problemas.push({ onde, problema: 'cena precisa de "inicio" e "fim" em segundos' });
      return;
    }
    if (i === 0 && Math.abs(c.inicio) > 0.001) problemas.push({ onde, problema: 'a primeira cena precisa começar em 0' });
    if (c.fim <= c.inicio) problemas.push({ onde, problema: '"fim" precisa ser depois de "inicio"' });
    if (anterior) {
      const buraco = c.inicio - anterior.fim;
      if (buraco > 0.05) problemas.push({ onde, problema: `buraco de ${buraco.toFixed(2)} s depois da cena anterior` });
      if (c.inicio < anterior.inicio || buraco < -0.05) problemas.push({ onde, problema: 'tempos fora de ordem' });
    }
    if (!FAIXA.valores.includes(c.faixa)) problemas.push({ onde, problema: '"faixa" precisa ser 0, 35, 50 ou 100' });
    if (c.rosto !== undefined && !['cheio', 'dividido', 'nenhum'].includes(c.rosto)) problemas.push({ onde, problema: '"rosto" precisa ser cheio, dividido ou nenhum' });
    if (c.zoom !== undefined && !['abertura', 'punch', 'lento', 'nenhum'].includes(c.zoom)) problemas.push({ onde, problema: '"zoom" precisa ser abertura, punch, lento ou nenhum' });
    if (!txt(c.fala)) problemas.push({ onde, problema: 'falta a "fala" da cena' });
    const enf = Array.isArray(c.enfase) ? c.enfase : [];
    if (enf.length > 1) problemas.push({ onde, problema: 'mais de 1 ênfase na cena (o máximo é 1)' });
    enf.forEach((e, k) => chavesDesconhecidas(e, ['palavra', 'inicio'], `${onde}.enfase[${k}]`, problemas));
    (Array.isArray(c.sons) ? c.sons : []).forEach((s, k) => {
      chavesDesconhecidas(s, ['efeito', 'em', 'volume', 'gesto', 'depois'], `${onde}.sons[${k}]`, problemas);
      if (!EFEITOS.includes(s.efeito)) problemas.push({ onde, problema: `efeito de som desconhecido: "${s.efeito}"` });
      // o som bate num segundo fixo ("em") ou no instante medido de um gesto ("gesto", ./estudio gestos)
      if (s.gesto !== undefined) {
        if (s.em !== undefined) problemas.push({ onde, problema: `sons[${k}] tem "em" e "gesto": use um dos dois` });
        if (!idsGesto.has(s.gesto)) problemas.push({ onde, problema: `sons[${k}] usa o gesto "${s.gesto}", que não está na lista "gestos"` });
        if (s.depois !== undefined && !(num(s.depois) && Math.abs(s.depois) <= 1)) problemas.push({ onde, problema: `sons[${k}].depois é quanto o som bate depois do gesto, em segundos, de -1 a 1` });
      } else {
        if (!num(s.em)) problemas.push({ onde, problema: `sons[${k}] precisa de "em" em segundos (ou de "gesto")` });
        if (s.depois !== undefined) problemas.push({ onde, problema: `sons[${k}].depois só vale com "gesto"` });
      }
    });
    if (c.efeito !== undefined) problemas.push(...validarEfeito(c.efeito, c, `${onde}.efeito`, { pastaProjeto }));
    if (c.tela !== null && c.tela !== undefined && !idsTela.has(c.tela)) problemas.push({ onde, problema: `a tela "${c.tela}" não existe na lista de telas` });
    if (c.faixa === 100) {
      if (!c.tela) problemas.push({ onde, problema: 'faixa 100 só pode aparecer com uma tela' });
      if (cheiaInicio === null) cheiaInicio = c.inicio;
      if (c.fim - cheiaInicio > RITMO.faixaCheiaMaxS + 1e-6) problemas.push({ onde, problema: `faixa 100 seguida por ${(c.fim - cheiaInicio).toFixed(2)} s; o máximo é ${RITMO.faixaCheiaMaxS} s` });
    } else {
      cheiaInicio = null;
    }
    const dur = c.fim - c.inicio;
    total += dur;
    const rosto = c.rosto || (c.faixa === 100 ? 'nenhum' : c.faixa === 0 ? 'cheio' : 'dividido');
    if (rosto === 'nenhum') semRosto += dur;
    const mudouFaixa = anterior && anterior.faixa !== c.faixa;
    const temMovimento = c.tela || c.efeito || enf.length || (Array.isArray(c.sons) && c.sons.length) || (c.zoom && c.zoom !== 'nenhum') || mudouFaixa;
    if (dur > RITMO.paradoMaxS && !temMovimento) avisos.push(aviso('TRECHO_PARADO', { cena: c.id, segundos: Math.round(dur * 10) / 10 }));
    anterior = c;
  });
  validarEfeitosJuntos(cenas, telas, total, problemas, avisos);
  validarSerie(dados.serie, total, cenas, problemas);
  if (dados.cta) {
    chavesDesconhecidas(dados.cta, ['palavra', 'em'], 'cta', problemas);
    if (!txt(dados.cta.palavra) || dados.cta.palavra.includes(' ') || !dados.cta.palavra.trim()) problemas.push({ onde: 'cta', problema: 'a palavra do pedido precisa ser uma palavra só, sem espaço' });
  }
  for (const t of telas) {
    if (!num(t.entra) || !num(t.sai)) continue;
    const partes = TELAS_DE_ARQUIVO.includes(t.tipo) && t.sai > t.entra ? partesDaTela(t.entra, t.sai).length : 1;
    if (partes > 1) avisos.push(aviso('TELA_DIVIDIDA', { tela: t.id, segundos: Math.round((t.sai - t.entra) * 10) / 10, partes }));
    // Tela livre ou mídia longa que atravessa uma troca de faixa: o lugar e o tamanho dela são
    // medidos uma vez, logo depois de entrar, e não acompanham a faixa nova.
    if (TELAS_DE_ARQUIVO.includes(t.tipo)) {
      const faixas = [...new Set(cenas.filter((c) => num(c.inicio) && num(c.fim) && c.inicio < t.sai - 0.05 && c.fim > t.entra + 0.2).map((c) => c.faixa))];
      if (faixas.length > 1) avisos.push(aviso('TELA_CRUZA_FAIXA', { tela: t.id, faixas }));
    }
    const minimo = Math.max(RITMO.textoMinimoS, palavrasDaTela(t) * RITMO.textoSegundosPorPalavra);
    if (t.sai - t.entra < minimo - 0.05) avisos.push(aviso('TELA_RAPIDA', { tela: t.id, segundos: Math.round((t.sai - t.entra) * 10) / 10, minimo: Math.round(minimo * 10) / 10 }));
  }
  if (briefing && briefing.rosto === 'sim' && total > 0 && (semRosto / total) * 100 > ROSTO_NENHUM_MAX_PCT) {
    avisos.push(aviso('ROSTO_POUCO', { porcentagem: Math.round((semRosto / total) * 100) }));
  }
  return { problemas, avisos };
}

// Até quando o gancho escrito fica no ar: o fim da primeira cena, ou logo depois da primeira troca
// de faixa, entre 1,5 e 3,5 s.
export function fimDoGancho(cenas) {
  const primeira = (cenas && cenas[0]) || {};
  let fim = primeira.fim || 3;
  const mudaFaixa = (cenas || []).find((c) => c.faixa !== primeira.faixa);
  if (mudaFaixa) fim = Math.min(fim, mudaFaixa.inicio + 0.3);
  return Math.max(1.5, Math.min(fim, 3.5));
}

// Série numerada: título e itens com o segundo em que cada um começa.
function validarSerie(serie, duracaoTotal, cenas, problemas) {
  if (serie === undefined) return;
  const onde = 'serie';
  if (!serie || typeof serie !== 'object' || Array.isArray(serie)) {
    problemas.push({ onde, problema: '"serie" precisa ser um objeto {"titulo", "itens"}' });
    return;
  }
  chavesDesconhecidas(serie, ['titulo', 'itens'], onde, problemas);
  if (serie.titulo !== undefined) limite(problemas, onde, 'titulo', serie.titulo, SERIE.titulo);
  const itens = Array.isArray(serie.itens) ? serie.itens : [];
  if (itens.length < SERIE.itensMin || itens.length > SERIE.itensMax) problemas.push({ onde, problema: `a série precisa de ${SERIE.itensMin} a ${SERIE.itensMax} itens`, tipo: 'limite' });
  let anterior = -Infinity;
  // o cabeçalho da série fica no alto, no mesmo lugar do título do gancho
  const fimGancho = fimDoGancho(cenas);
  if (itens[0] && num(itens[0].em) && itens[0].em < fimGancho - 0.01) problemas.push({ onde: 'serie.itens[0]', problema: `a série começa depois do gancho (${fimGancho.toFixed(2)} s): o alto da tela é do título` });
  itens.forEach((it, k) => {
    const o = `serie.itens[${k}]`;
    chavesDesconhecidas(it, ['nome', 'em'], o, problemas);
    limite(problemas, o, 'nome', it && it.nome, SERIE.item);
    if (!it || !num(it.em)) problemas.push({ onde: o, problema: 'item da série precisa de "em" em segundos' });
    else {
      if (it.em <= anterior) problemas.push({ onde: o, problema: 'os itens da série vão em ordem de tempo' });
      if (duracaoTotal > 0 && it.em >= duracaoTotal) problemas.push({ onde: o, problema: 'o item começa depois do fim do vídeo' });
      anterior = it.em;
    }
  });
}

// Regras que olham todos os efeitos juntos: quantidade, repetição, gancho, telas e rosto pequeno.
function validarEfeitosJuntos(cenas, telas, total, problemas, avisos) {
  const comEfeito = cenas.filter((c) => c.efeito && fichaDoEfeito(c.efeito.nome));
  if (!comEfeito.length) return;
  const maximo = Math.max(1, Math.floor(total / EFEITOS_DE_CENA.segundosPorEfeito));
  if (comEfeito.length > maximo) {
    problemas.push({ onde: 'cenas', problema: `${comEfeito.length} efeitos de cena; o máximo para ${Math.round(total)} s é ${maximo} (1 a cada ${EFEITOS_DE_CENA.segundosPorEfeito} s). Efeito demais vira vitrine` });
  }
  const fimGancho = fimDoGancho(cenas);
  const ultima = cenas[cenas.length - 1];
  let anterior = null;
  for (const c of cenas) {
    const nome = c.efeito && fichaDoEfeito(c.efeito.nome) ? c.efeito.nome : null;
    if (nome && anterior === nome) problemas.push({ onde: `cena ${c.id}`, problema: `o efeito "${nome}" repete o da cena anterior` });
    anterior = nome;
    if (!nome) continue;
    if (num(c.inicio) && c.inicio < fimGancho - 0.01) problemas.push({ onde: `cena ${c.id}`, problema: `efeito de cena só depois do gancho (${fimGancho.toFixed(2)} s): o quadro 0 é do título` });
    const ficha = fichaDoEfeito(nome);
    if (ficha.rosto_pequeno) avisos.push(aviso('ROSTO_PEQUENO', { cena: c.id, efeito: nome }));
    if (ficha.nao_na_ultima_cena && c === ultima) problemas.push({ onde: `cena ${c.id}`, problema: `o efeito "${nome}" leva para a cena seguinte; na última cena o vídeo acabaria no meio dele` });
    // efeito que bate na palavra de ênfase (som em "golpe"): sem ênfase, o golpe cai no começo da cena
    const usaGolpe = (ficha.sons || []).some((s) => s.em === 'golpe');
    if (usaGolpe && !(Array.isArray(c.enfase) && c.enfase.length)) avisos.push(aviso('EFEITO_SEM_ENFASE', { cena: c.id, efeito: nome }));
    const tela = telas.find((t) => num(t.entra) && num(t.sai) && t.entra < c.fim && t.sai > c.inicio);
    if (tela) avisos.push(aviso('EFEITO_COM_TELA', { cena: c.id, efeito: nome, tela: tela.id }));
  }
}

export function faixaNoInstante(cenas, t) {
  for (const c of cenas) if (t >= c.inicio - 1e-6 && t < c.fim) return c.faixa;
  return cenas.length ? cenas[cenas.length - 1].faixa : 0;
}

export function tamanhoPorFaixa(faixa) {
  if (faixa === 100) return 'g';
  if (faixa === 50) return 'm';
  return 'p';
}

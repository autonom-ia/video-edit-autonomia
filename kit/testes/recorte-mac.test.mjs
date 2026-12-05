// Recorte firme no Mac (issue #49): quando usar, o que conta e como liga os programas.
// O programa Swift só é compilado e rodado neste teste num Mac com as ferramentas da Apple;
// no Windows (e num Mac sem elas) essa parte fica pulada e o resto vale igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  FONTE_SWIFT, OPCOES_SWIFT, MOTORES, motorDoProjeto, escolherMotor, pedidoQueVale, macIndisponivel, motorParaGuardar, troncoForaDasCenas, relatoDoTronco, lerTrechosDoTronco, troncoNaCena, troncoDaCena, jeitoMudou, passoDaPlaca, placaServe,
  reduzirAlfa, argumentosDeLeitura, argumentosDeGravacao, encadear, erroDaFila, versaoDoPrograma, caminhoDoPrograma,
  temFerramentasDaApple, pastaDasFerramentas, tentarDeNovo,
} from '../scripts/lib/recorte-mac.mjs';
import { RECORTE_MAC, MASTER } from '../scripts/lib/regras.mjs';
import { pessoaNoAlfa, AMOSTRA_ALFA, filtroDaTira, tiraDoTrecho, TIRA } from '../scripts/lib/recorte.mjs';
import { ffmpegBin } from '../scripts/lib/ffmpeg.mjs';

test('motor: o recorte do Mac é opção; sem pedir, é o de sempre em todo computador', () => {
  // sem pedir, nem o Mac com as ferramentas usa o recorte do Mac (orelha e cabelo ainda piscam mais)
  assert.deepEqual(escolherMotor({ plataforma: 'darwin', escolha: '', temFerramentas: true }), { motor: 'padrao', motivo: '' });
  assert.deepEqual(escolherMotor({ plataforma: 'darwin', escolha: 'mac', temFerramentas: true }), { motor: 'mac', motivo: '' });
  assert.deepEqual(escolherMotor({ plataforma: 'darwin', escolha: 'mac', temFerramentas: false }), { motor: 'padrao', motivo: 'sem_ferramentas' });
  assert.deepEqual(escolherMotor({ plataforma: 'win32', escolha: '', temFerramentas: true }), { motor: 'padrao', motivo: '' });
  // pedir o Mac no Windows não quebra: fica no de sempre
  assert.deepEqual(escolherMotor({ plataforma: 'win32', escolha: 'mac', temFerramentas: false }), { motor: 'padrao', motivo: 'sistema' });
  assert.deepEqual(escolherMotor({ plataforma: 'darwin', escolha: 'padrao', temFerramentas: true }), { motor: 'padrao', motivo: 'pedido' });
  assert.deepEqual([...MOTORES], ['mac', 'padrao']);
});

test('motor do projeto: --motor mac fica guardado até pedir o de sempre', () => {
  assert.equal(motorDoProjeto({ pedido: '', guardado: undefined }), '');
  assert.equal(motorDoProjeto({ pedido: 'mac', guardado: undefined }), 'mac');
  // rodar de novo sem --motor (ou com --tronco) continua no Mac
  assert.equal(motorDoProjeto({ pedido: '', guardado: 'mac' }), 'mac');
  assert.equal(motorDoProjeto({ pedido: 'padrao', guardado: 'mac' }), 'padrao');
  assert.equal(motorDoProjeto({ pedido: '', guardado: 'qualquer' }), '');
});

test('--motor mac onde o Mac não está disponível não apaga o recorte do Mac já pronto', () => {
  const mac = { motor: 'mac', versao: 'v1', tronco: '' };
  // pediu o Mac e ele não deu (sem as ferramentas, fora do Mac, Swift que não compila)
  const vale = pedidoQueVale({ pedido: 'mac', motor: 'padrao' });
  assert.equal(vale, '');
  assert.equal(jeitoMudou({ anotado: mac, motor: 'padrao', pedido: vale, versao: '', tronco: '' }), false);
  // sem o conserto, o pedido refazia tudo no de sempre (o defeito da revisão)
  assert.equal(jeitoMudou({ anotado: mac, motor: 'padrao', pedido: 'mac', versao: '', tronco: '' }), true);
  // quando o Mac dá, o pedido vale: o de sempre feito antes é refeito no Mac
  assert.equal(pedidoQueVale({ pedido: 'mac', motor: 'mac' }), 'mac');
  assert.equal(jeitoMudou({ anotado: { motor: 'padrao' }, motor: 'mac', pedido: 'mac', versao: 'v1', tronco: '' }), true);
  // --motor padrao vale sempre
  assert.equal(pedidoQueVale({ pedido: 'padrao', motor: 'padrao' }), 'padrao');
  assert.equal(pedidoQueVale({ pedido: '', motor: 'padrao' }), '');
});

test('--motor mac onde o Mac não está: avisa sempre, mesmo com tudo pronto, e não grava o Mac', () => {
  // o aviso não depende de haver cena a fazer (com tudo pronto, a rodada respondia ok calada)
  assert.equal(macIndisponivel({ escolha: 'mac', motivo: 'sistema' }), 'sistema');
  assert.equal(macIndisponivel({ escolha: 'mac', motivo: 'sem_ferramentas' }), 'sem_ferramentas');
  assert.equal(macIndisponivel({ escolha: 'mac', motivo: '' }), '');
  assert.equal(macIndisponivel({ escolha: 'padrao', motivo: 'pedido' }), '');
  assert.equal(macIndisponivel({ escolha: '', motivo: '' }), '');
  // pedir o Mac num computador sem ele não grava 'mac' no manifesto (era o defeito da revisão)
  assert.equal(motorParaGuardar({ escolha: 'mac', motivo: 'sem_ferramentas', guardado: undefined }), '');
  assert.equal(motorParaGuardar({ escolha: 'mac', motivo: 'sistema', guardado: undefined }), '');
  // o Mac está aqui: fica guardado (também quando o Swift não compilou: o estúdio tenta de novo depois)
  assert.equal(motorParaGuardar({ escolha: 'mac', motivo: '', guardado: undefined }), 'mac');
  // a escolha feita antes num Mac não some por abrir o projeto num computador sem ele
  assert.equal(motorParaGuardar({ escolha: 'mac', motivo: 'sistema', guardado: 'mac' }), 'mac');
  // --motor padrao apaga; sem escolha, nada
  assert.equal(motorParaGuardar({ escolha: 'padrao', motivo: 'pedido', guardado: 'mac' }), '');
  assert.equal(motorParaGuardar({ escolha: '', motivo: '', guardado: undefined }), '');
});

test('tronco fora: trecho que não cai em nenhuma cena recortada é avisado', () => {
  const cenas = [{ id: 'c01', inicio: 0, fim: 2.2 }, { id: 'c05', inicio: 10, fim: 12 }];
  assert.deepEqual(troncoForaDasCenas([{ de: 30, ate: 31 }], cenas), [{ de: 30, ate: 31 }]);
  assert.deepEqual(troncoForaDasCenas([{ de: 1, ate: 1.5 }, { de: 30, ate: 31 }], cenas), [{ de: 30, ate: 31 }]);
  assert.deepEqual(troncoForaDasCenas([{ de: 11, ate: 11.5 }], cenas), []);
  assert.deepEqual(troncoForaDasCenas([], cenas), []);
});

test('relato do tronco: a última linha JSON do erro padrão do programa', () => {
  assert.deepEqual(relatoDoTronco('{"tronco_pedidos":7,"tronco_consertados":3}\n'), { pedidos: 7, consertados: 3 });
  assert.deepEqual(relatoDoTronco('aviso do sistema\n{"tronco_pedidos":2,"tronco_consertados":0}\n'), { pedidos: 2, consertados: 0 });
  assert.equal(relatoDoTronco(''), null);
  assert.equal(relatoDoTronco('{quebrado'), null);
  assert.equal(relatoDoTronco('{"outra":1}'), null);
});

test('fora do Mac nem pergunta pelas ferramentas da Apple', async () => {
  assert.equal(await temFerramentasDaApple('win32'), false);
  assert.equal(await temFerramentasDaApple('linux'), false);
  assert.equal(await pastaDasFerramentas('win32'), '');
});

test('compilação que falhou: espera antes de tentar de novo, menos quando algo mudou', () => {
  const hora = 3600 * 1000;
  const anotada = { erro: 'x', quando: 1000 * hora, ferramentas: '/Library/Developer/CommandLineTools' };
  // logo depois da falha, com as mesmas ferramentas: não tenta (não perde tempo a cada rodada)
  assert.equal(tentarDeNovo({ anotada, agora: anotada.quando + hora, ferramentas: anotada.ferramentas, forcar: false }), false);
  // --motor mac pede de novo na hora
  assert.equal(tentarDeNovo({ anotada, agora: anotada.quando + hora, ferramentas: anotada.ferramentas, forcar: true }), true);
  // instalou ou trocou o Xcode
  assert.equal(tentarDeNovo({ anotada, agora: anotada.quando + hora, ferramentas: '/Applications/Xcode.app/Contents/Developer', forcar: false }), true);
  // passou o tempo de espera (licença aceita, bloqueio liberado)
  assert.equal(tentarDeNovo({ anotada, agora: anotada.quando + RECORTE_MAC.novaTentativaHoras * hora, ferramentas: anotada.ferramentas, forcar: false }), true);
  // falha sem hora (guardada por uma versão antiga) ou nenhuma falha: tenta
  assert.equal(tentarDeNovo({ anotada: { erro: 'x' }, agora: 0, ferramentas: '', forcar: false }), true);
  assert.equal(tentarDeNovo({ anotada: null, agora: 0, ferramentas: '', forcar: false }), true);
});

test('trechos do tronco: segundos do take, com o começo antes do fim', () => {
  assert.deepEqual(lerTrechosDoTronco(undefined), []);
  assert.deepEqual(lerTrechosDoTronco(''), []);
  assert.deepEqual(lerTrechosDoTronco('12.3-13'), [{ de: 12.3, ate: 13 }]);
  assert.deepEqual(lerTrechosDoTronco(' 1-2 , 20-21.5 '), [{ de: 1, ate: 2 }, { de: 20, ate: 21.5 }]);
  assert.equal(lerTrechosDoTronco('13-12'), null);
  assert.equal(lerTrechosDoTronco('12'), null);
  assert.equal(lerTrechosDoTronco('a-b'), null);
  assert.equal(lerTrechosDoTronco('1-2-3'), null);
  assert.equal(lerTrechosDoTronco('-1-2'), null);
  // "--tronco" sem valor chega como true: não é um trecho
  assert.deepEqual(lerTrechosDoTronco(true), []);
});

test('tronco na cena: vira quadros da própria cena e só o que cai dentro dela', () => {
  const cena = { inicio: 10, fim: 12 }; // quadros 300 a 359 do take, 60 na cena
  assert.equal(troncoNaCena([{ de: 10.5, ate: 11 }], cena), '15-30');
  // pedaço que começa antes e termina depois da cena fica cortado nas pontas
  assert.equal(troncoNaCena([{ de: 9, ate: 20 }], cena), '0-59');
  assert.equal(troncoNaCena([{ de: 1, ate: 2 }, { de: 13, ate: 14 }], cena), '');
  assert.equal(troncoNaCena([{ de: 9, ate: 10.1 }, { de: 11.9, ate: 30 }], cena), '0-3,57-59');
  assert.equal(troncoNaCena([], cena), '');
});

test('rodar de novo sem --tronco mantém o conserto; com --tronco, vale o novo só onde ele cai', () => {
  const cena = { inicio: 10, fim: 12 };
  const anotado = { inicio: 10, fim: 12, motor: 'mac', versao: 'v1', tronco: '15-30' };
  assert.equal(troncoDaCena(null, cena, anotado), '15-30');
  // "--tronco" vazio tira o conserto de todas as cenas
  assert.equal(troncoDaCena([], cena, anotado), '');
  assert.equal(troncoDaCena([{ de: 11, ate: 11.5 }], cena, anotado), '30-45');
  // --tronco de outra cena não apaga o conserto desta
  assert.equal(troncoDaCena([{ de: 20, ate: 21 }], cena, anotado), '15-30');
  assert.equal(troncoDaCena([{ de: 20, ate: 21 }], cena, undefined), '');
  // a cena mudou de tempo: o conserto antigo não vale mais
  assert.equal(troncoDaCena(null, { inicio: 10.5, fim: 12 }, anotado), '');
  assert.equal(troncoDaCena(null, cena, undefined), '');
});

test('recorte pronto: refaz só quando o jeito pedido mudou', () => {
  const mac = { motor: 'mac', versao: 'v1', tronco: '' };
  const padrao = { motor: 'padrao' };
  // nada mudou
  assert.equal(jeitoMudou({ anotado: mac, motor: 'mac', pedido: '', versao: 'v1', tronco: '' }), false);
  // programa novo
  assert.equal(jeitoMudou({ anotado: mac, motor: 'mac', pedido: '', versao: 'v2', tronco: '' }), true);
  // conserto do tronco novo
  assert.equal(jeitoMudou({ anotado: mac, motor: 'mac', pedido: '', versao: 'v1', tronco: '3-9' }), true);
  // recorte de sempre feito antes continua valendo sem pedido; com --motor mac, refaz
  assert.equal(jeitoMudou({ anotado: padrao, motor: 'mac', pedido: '', versao: 'v1', tronco: '' }), false);
  assert.equal(jeitoMudou({ anotado: padrao, motor: 'mac', pedido: 'mac', versao: 'v1', tronco: '' }), true);
  assert.equal(jeitoMudou({ anotado: padrao, motor: 'mac', pedido: '', versao: 'v1', tronco: '3-9' }), true);
  // manifesto antigo, sem motor: é o de sempre
  assert.equal(jeitoMudou({ anotado: {}, motor: 'padrao', pedido: '', versao: '', tronco: '' }), false);
  // --motor padrao depois do Mac refaz; rodar de novo sem opção mantém o de sempre
  assert.equal(jeitoMudou({ anotado: mac, motor: 'padrao', pedido: 'padrao', versao: '', tronco: '' }), true);
  assert.equal(jeitoMudou({ anotado: padrao, motor: 'mac', pedido: '', versao: 'v1', tronco: '' }), false);
  // Mac que perdeu as ferramentas: o recorte do Mac feito antes continua valendo
  assert.equal(jeitoMudou({ anotado: mac, motor: 'padrao', pedido: '', versao: '', tronco: '' }), false);
});

test('fundo real: uma amostra a cada 12 quadros, até o limite de amostras', () => {
  assert.equal(passoDaPlaca(300), 12);
  assert.equal(passoDaPlaca(1575), 12);
  assert.equal(passoDaPlaca(12 * RECORTE_MAC.amostras * 2), 24);
});

test('fundo real só vale com a câmera parada e o fundo visto', () => {
  assert.equal(placaServe({ desvio: 2.7, desconhecido: 0.45 }), true);
  assert.equal(placaServe({ desvio: RECORTE_MAC.desvioMaximo + 0.1, desconhecido: 0.45 }), false);
  assert.equal(placaServe({ desvio: 2, desconhecido: RECORTE_MAC.desconhecidoMaximo + 0.01 }), false);
  assert.equal(placaServe(null), false);
  assert.equal(placaServe({}), false);
});

test('máscara cheia reduzida para o medidor da pessoa acha a cabeça no lugar certo', () => {
  const { largura: L, altura: A } = MASTER;
  const m = Buffer.alloc(L * A);
  // "pessoa": retângulo de x 400 a 699, a partir da linha 500
  for (let y = 500; y < A; y += 1) m.fill(255, y * L + 400, y * L + 700);
  const r = reduzirAlfa(m, L, A, AMOSTRA_ALFA.escala);
  assert.equal(r.length, AMOSTRA_ALFA.largura * AMOSTRA_ALFA.altura);
  assert.deepEqual(pessoaNoAlfa(r), { topo: 500, esquerda: 400, direita: 700 });
  assert.equal(pessoaNoAlfa(reduzirAlfa(Buffer.alloc(L * A), L, A, AMOSTRA_ALFA.escala)), null);
});

test('leitura do take: começa nos quadros de contexto e pede cena + contexto', () => {
  const a = argumentosDeLeitura('take.mp4', { inicio: 10, quadros: 60, antes: 2, depois: 2 });
  assert.equal(a[a.indexOf('-ss') + 1], String(298 / 30));
  assert.equal(a[a.indexOf('-frames:v') + 1], '64');
  assert.equal(a[a.indexOf('-pix_fmt') + 1], 'bgra');
  assert.ok(a[a.indexOf('-vf') + 1].includes(`fps=${MASTER.fps}`));
  // primeira cena: sem contexto antes
  const b = argumentosDeLeitura('take.mp4', { inicio: 0, quadros: 30, antes: 0, depois: 2 });
  assert.equal(b[b.indexOf('-ss') + 1], '0');
  assert.equal(b[b.indexOf('-frames:v') + 1], '32');
});

test('gravação: WebM VP9 com transparência, cor bt709 e o número exato de quadros', () => {
  const a = argumentosDeGravacao('saida.webm', 60, 18);
  const valor = (op) => a[a.indexOf(op) + 1];
  assert.equal(valor('-c:v'), 'libvpx-vp9');
  assert.equal(valor('-pix_fmt'), 'bgra'); // entrada crua
  assert.equal(a[a.lastIndexOf('-pix_fmt') + 1], 'yuva420p');
  assert.equal(valor('-frames:v'), '60');
  assert.equal(valor('-crf'), '18');
  assert.equal(valor('-colorspace'), 'bt709');
  assert.ok(valor('-vf').includes('out_color_matrix=bt709'));
  assert.equal(a[a.length - 1], 'saida.webm');
});

test('fila de programas: a saída de um entra no próximo, e a falha diz onde foi', async () => {
  const node = process.execPath;
  const ok = await encadear([
    { nome: 'gera', comando: node, argumentos: ['-e', 'process.stdout.write(Buffer.from([1, 2, 3, 4]))'] },
    { nome: 'dobra', comando: node, argumentos: ['-e', 'const p=[];process.stdin.on("data",d=>p.push(d));process.stdin.on("end",()=>process.stdout.write(Buffer.from([...Buffer.concat(p)].map(v=>v*2))))'] },
    { nome: 'guarda', comando: node, argumentos: ['-e', 'process.stdin.pipe(process.stdout)'], guardar: true },
  ]);
  assert.equal(ok.ok, true);
  assert.deepEqual([...ok.saida], [2, 4, 6, 8]);

  const ruim = await encadear([
    { nome: 'gera', comando: node, argumentos: ['-e', 'process.stdout.write("x".repeat(1000))'] },
    { nome: 'quebra', comando: node, argumentos: ['-e', 'process.stderr.write("deu ruim aqui");process.exit(3)'] },
    { nome: 'guarda', comando: node, argumentos: ['-e', 'process.stdin.pipe(process.stdout)'], guardar: true },
  ]);
  assert.equal(ruim.ok, false);
  assert.equal(ruim.etapas[1].codigo, 3);
  assert.ok(erroDaFila(ruim).startsWith('quebra: '));
  assert.ok(erroDaFila(ruim).includes('deu ruim aqui'));

  const sumiu = await encadear([{ nome: 'nao-existe', comando: path.join(os.tmpdir(), 'programa-que-nao-existe-49'), argumentos: [] }]);
  assert.equal(sumiu.ok, false);
  assert.equal(sumiu.tempoEsgotado, false);

  // tempo esgotado: a falha diz que foi o tempo (antes saía só "saiu com -1")
  const lenta = await encadear([{ nome: 'lenta', comando: node, argumentos: ['-e', 'setTimeout(() => {}, 30000)'] }], { timeoutMs: 300 });
  assert.equal(lenta.ok, false);
  assert.equal(lenta.tempoEsgotado, true);
  assert.ok(erroDaFila(lenta).includes('tempo esgotado'), erroDaFila(lenta));
  assert.ok(!erroDaFila(ruim).includes('tempo esgotado'));
});

test('o programa do Mac vem com o estúdio e o cache muda quando ele muda', () => {
  assert.ok(fs.existsSync(FONTE_SWIFT));
  const texto = fs.readFileSync(FONTE_SWIFT, 'utf8');
  for (const modo of ['"mascara"', '"placa"', '"firme"', '--placa', '--tronco']) assert.ok(texto.includes(modo), modo);
  // nada de regex nem de rede no programa
  for (const proibido of ['NSRegularExpression', 'Regex', 'URLSession']) assert.ok(!texto.includes(proibido), proibido);
  const v = versaoDoPrograma();
  assert.equal(v.length, 12);
  // compila com checagem de limite (índice errado vira erro, não máscara lixo em silêncio)
  assert.deepEqual([...OPCOES_SWIFT], ['-O']);
  assert.ok(caminhoDoPrograma(v, path.join('x', '.ferramentas')).endsWith(path.join('cache', 'recorte-mac', v, 'recorte-firme')));
});

test('tira de perto: 6 quadros do meio da cena, cabeça e tronco dentro do quadro e com lados pares', () => {
  const t = filtroDaTira({ topo: 460, esquerda: 400, direita: 730 }, 240);
  assert.equal(t.quadros, TIRA.quadros);
  assert.equal(t.inicio, 117);
  for (const b of [t.cabeca, t.tronco]) {
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= MASTER.largura && b.y + b.h <= MASTER.altura, JSON.stringify(b));
    assert.equal(b.w % 2, 0);
    assert.equal(b.h % 2, 0);
  }
  // a cabeça pega a orelha (mais larga que a medida) e o tronco começa onde ela acaba
  assert.ok(t.cabeca.x < 400 && t.cabeca.x + t.cabeca.w > 730);
  assert.ok(t.tronco.y >= t.cabeca.y + t.cabeca.h - 2);
  assert.ok(t.filtro.includes('trim=start_frame=117:end_frame=123'));
  // a cabeça sai ampliada (fio de cabelo não some na redução), em 2 linhas de 3 quadros
  assert.ok(t.escala >= TIRA.ampliacao - 0.01, `escala ${t.escala}`);
  assert.ok(t.filtro.includes(`tile=${TIRA.colunas}x2`));
  // o tronco pega a largura toda do take (as mãos não ficam cortadas na borda), 6 quadros numa linha
  assert.equal(t.tronco.x, 0);
  assert.equal(t.tronco.w, MASTER.largura);
  assert.ok(t.filtro.includes(`tile=${TIRA.quadros}x1`));
  // cabeça grande, perto da câmera: nunca reduz (no máximo a largura do take por quadro)
  const perto = filtroDaTira({ topo: 300, esquerda: 200, direita: 880 }, 240);
  assert.ok(perto.escala >= 1, `escala ${perto.escala}`);
  // cena curta: só os quadros que existem; pessoa colada na borda continua dentro do quadro
  const curta = filtroDaTira({ topo: 1880, esquerda: 0, direita: 1080 }, 3);
  assert.equal(curta.quadros, 3);
  assert.equal(curta.inicio, 0);
  for (const b of [curta.cabeca, curta.tronco]) assert.ok(b.y + b.h <= MASTER.altura && b.w >= 2 && b.h >= 2);
  // trilha: usa a medida mais perto do começo da tira
  const comTrilha = filtroDaTira({ topo: 460, esquerda: 400, direita: 730, trilha: [{ t: 0, topo: 460, esquerda: 400, direita: 730 }, { t: 4, topo: 600, esquerda: 500, direita: 830 }] }, 240);
  assert.ok(comTrilha.cabeca.x > t.cabeca.x);
  assert.ok(tiraDoTrecho(path.join('p', 'recorte'), 'c03').endsWith(path.join('recorte', 'c03-tira.jpg')));
});

// A tira serve para achar piscada de UM quadro: os 6 quadros têm de ser seguidos e distintos de
// verdade. O WebM guarda o tempo em milissegundos (0, 33, 67…); sem dar tempo exato de 30 fps depois
// do trim, o fundo a 30 fps caía em 66,67 ms e o overlay repetia o quadro anterior (saía 12,13,13,15…).
const ffmpegComVp9 = (() => {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return r.status === 0 && String(r.stdout).includes('libvpx-vp9');
})();
test('tira de perto de verdade: 6 quadros seguidos e distintos, na cabeça e no tronco', { skip: !ffmpegComVp9 && 'sem ffmpeg com VP9' }, () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'recorte-tira-'));
  try {
    const L = 360;
    const A = 640;
    const n = 30;
    const video = path.join(pasta, 'numerado.webm');
    // cada quadro inteiro num tom de cinza que diz o número dele (20 + 7 × quadro), em WebM VP9 com alfa
    // como o recorte grava
    execFileSync(ffmpegBin(), ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${L}x${A}:r=${MASTER.fps}:d=1,format=gray,geq=lum='20+N*7'`, '-c:v', 'libvpx-vp9', '-lossless', '1', '-pix_fmt', 'yuva420p', video]);
    const t = filtroDaTira({ topo: 100, esquerda: 120, direita: 240 }, n, { largura: L, altura: A, fps: MASTER.fps });
    const img = execFileSync(ffmpegBin(), ['-v', 'error', '-c:v', 'libvpx-vp9', '-i', video, '-filter_complex', t.filtro, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    const W = t.largura;
    const H = img.length / W;
    assert.equal(H, 2 * t.alturaCabeca + 2 * TIRA.separacao + t.alturaTronco);
    const quadro = (x, y) => Math.round((img[Math.round(y) * W + Math.round(x)] - 20) / 7);
    const esperado = Array.from({ length: t.quadros }, (_, k) => t.inicio + k);
    const sep = TIRA.separacao;
    const wc = (W - (TIRA.colunas - 1) * sep) / TIRA.colunas;
    const cabeca = esperado.map((_, k) => quadro((k % TIRA.colunas) * (wc + sep) + wc / 2, Math.floor(k / TIRA.colunas) * (t.alturaCabeca + sep) + t.alturaCabeca / 2));
    const wt = (W - (t.quadros - 1) * sep) / t.quadros;
    const tronco = esperado.map((_, k) => quadro(k * (wt + sep) + wt / 2, H - t.alturaTronco / 2));
    assert.deepEqual(cabeca, esperado, `cabeça ${cabeca}`);
    assert.deepEqual(tronco, esperado, `tronco ${tronco}`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- programa de verdade (só Mac)

// Na máquina limpa (job recorte-mac), ESTUDIO_EXIGIR_SWIFT=1: lá o teste do programa nunca é pulado,
// então um Swift que não compila no Mac Intel ou num macOS diferente reprova.
const exigirSwift = process.env.ESTUDIO_EXIGIR_SWIFT === '1';
const temSwift = exigirSwift || (process.platform === 'darwin' && (await temFerramentasDaApple()));

// Compila uma vez por versão do programa (fica na pasta temporária do sistema; a próxima rodada reusa).
function compilar() {
  const programa = path.join(os.tmpdir(), 'estudio-recorte-mac-teste', versaoDoPrograma(), 'recorte-firme');
  if (fs.existsSync(programa)) return programa;
  fs.mkdirSync(path.dirname(programa), { recursive: true });
  execFileSync('swiftc', [...OPCOES_SWIFT, FONTE_SWIFT, '-o', `${programa}.parcial`], { stdio: 'pipe' });
  fs.renameSync(`${programa}.parcial`, programa);
  return programa;
}

// Quadros BGRA sintéticos: fundo listrado, sem pessoa (a máscara do Vision volta vazia).
function quadros(l, a, n, deslocar = 0) {
  const tam = l * a * 4;
  const buf = Buffer.alloc(tam * n);
  for (let k = 0; k < n; k += 1) {
    for (let y = 0; y < a; y += 1) {
      for (let x = 0; x < l; x += 1) {
        const v = (((x + k * deslocar) >> 3) + (y >> 3)) % 2 ? 200 : 60;
        const p = k * tam + (y * l + x) * 4;
        buf[p] = v;
        buf[p + 1] = v;
        buf[p + 2] = v;
        buf[p + 3] = 255;
      }
    }
  }
  return buf;
}

test('programa do Mac: firme devolve exatamente os quadros da cena, com e sem quadros depois', { skip: !temSwift && 'só no Mac com as ferramentas da Apple' }, () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'recorte-mac-'));
  try {
    const programa = compilar();
    const l = 64;
    const a = 96;
    // 2 antes + 5 da cena + 2 depois
    const saida = execFileSync(programa, ['firme', String(l), String(a), '2', '5'], { input: quadros(l, a, 9) });
    assert.equal(saida.length, l * a * 4 * 5);
    // fim do take: só 1 quadro depois; ainda sai a cena inteira
    const fim = execFileSync(programa, ['firme', String(l), String(a), '2', '5'], { input: quadros(l, a, 8) });
    assert.equal(fim.length, l * a * 4 * 5);
    // entrada curta demais: falha (o recortar reprova com RECORTE_FALHOU em vez de desalinhar)
    assert.throws(() => execFileSync(programa, ['firme', String(l), String(a), '2', '5'], { input: quadros(l, a, 4), stdio: 'pipe' }));
    // trecho de tronco inválido: falha
    assert.throws(() => execFileSync(programa, ['firme', String(l), String(a), '0', '2', '--tronco', '5-1'], { input: quadros(l, a, 4), stdio: 'pipe' }));
    // com tronco válido, mesma contagem
    const comTronco = execFileSync(programa, ['firme', String(l), String(a), '0', '5', '--tronco', '1-3'], { input: quadros(l, a, 7), stdio: 'pipe' });
    assert.equal(comTronco.length, l * a * 4 * 5);
    // sem pessoa: tudo transparente
    for (let i = 3; i < comTronco.length; i += 4) assert.equal(comTronco[i], 0);
    // com tronco e 7 quadros de contexto de cada lado: sai só a cena, e o relato diz quantos quadros
    // foram pedidos e quantos o conserto mudou (sem pessoa, nenhum)
    const ctx = spawnSync(programa, ['firme', String(l), String(a), '7', '5', '--tronco', '0-4'], { input: quadros(l, a, 19) });
    assert.equal(ctx.status, 0, String(ctx.stderr));
    assert.equal(ctx.stdout.length, l * a * 4 * 5);
    assert.deepEqual(relatoDoTronco(String(ctx.stderr)), { pedidos: 5, consertados: 0 });
    // fim do take: contexto depois mais curto que 7, ainda sai a cena inteira
    const ctxFim = spawnSync(programa, ['firme', String(l), String(a), '7', '5', '--tronco', '0-4'], { input: quadros(l, a, 13) });
    assert.equal(ctxFim.status, 0, String(ctxFim.stderr));
    assert.equal(ctxFim.stdout.length, l * a * 4 * 5);
    // sem tronco, nenhum relato
    const semRelato = spawnSync(programa, ['firme', String(l), String(a), '2', '5'], { input: quadros(l, a, 9) });
    assert.equal(relatoDoTronco(String(semRelato.stderr)), null);

    // fundo real de um fundo parado: a própria imagem, desvio zero e nada desconhecido
    const placa = path.join(pasta, 'placa.bgr');
    const linha = execFileSync(programa, ['placa', String(l), String(a), placa], { input: quadros(l, a, 6) }).toString().trim();
    const medida = JSON.parse(linha);
    assert.equal(medida.amostras, 6);
    assert.equal(medida.desconhecido, 0);
    assert.equal(medida.desvio, 0);
    const bgr = fs.readFileSync(placa);
    assert.equal(bgr.length, l * a * 3);
    const um = quadros(l, a, 1);
    for (let i = 0; i < l * a; i += 97) assert.equal(bgr[i * 3], um[i * 4]);
    // fundo que muda entre as amostras (câmera mexendo): desvio alto
    const mexendo = JSON.parse(execFileSync(programa, ['placa', String(l), String(a), placa], { input: quadros(l, a, 6, 4) }).toString().trim());
    assert.ok(mexendo.desvio > RECORTE_MAC.desvioMaximo, `desvio ${mexendo.desvio}`);
    // e o firme aceita o fundo real
    const comPlaca = execFileSync(programa, ['firme', String(l), String(a), '0', '3', '--placa', placa, String(l), String(a)], { input: quadros(l, a, 5) });
    assert.equal(comPlaca.length, l * a * 4 * 3);
    // máscara crua: um byte por ponto
    const m = execFileSync(programa, ['mascara', String(l), String(a)], { input: quadros(l, a, 2) });
    assert.equal(m.length, l * a * 2);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

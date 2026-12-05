// Recorte firme no Mac (issue #49): a máscara de pessoa do próprio macOS (Vision), firmada no tempo
// seguindo o movimento, com a cor da parede antiga trocada na borda pela cor de dentro. Nada é
// baixado. O programa é kit/mac/recorte-firme.swift, compilado na primeira vez com as ferramentas
// de linha de comando da Apple e guardado em .ferramentas/cache/recorte-mac/<versão>/.
//
// É opção, não o padrão: vale quando o aluno pede --motor mac, e a escolha fica guardada no
// manifesto do projeto até ele pedir --motor padrao. Motivo: a borda sai nítida e sem halo, mas
// orelha e cabelo ainda piscam mais que no recorte de sempre (medido no PR #54). Para virar o
// padrão, falta firmar no tempo a faixa semitransparente da borda (issue #55).
// Sem pedir, sem Mac ou sem as ferramentas da Apple, o recorte é o de sempre (HyperFrames).
// Aqui fica o que decide e o que conta; quem roda os programas é o comando recortar.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { KIT, FERR } from './caminhos.mjs';
import { MASTER, RECORTE_MAC } from './regras.mjs';
import { ambienteFilhos } from './ambiente.mjs';
import { rodar, ultimasLinhas } from './executar.mjs';

export const FONTE_SWIFT = path.join(KIT, 'mac', 'recorte-firme.swift');
export const MOTORES = Object.freeze(['mac', 'padrao']);

// O motor que o projeto quer: o --motor da rodada ou, sem ele, o que ficou guardado no manifesto
// (só 'mac' fica guardado; o de sempre é o padrão e não precisa).
export function motorDoProjeto({ pedido, guardado }) {
  if (pedido) return pedido;
  return guardado === 'mac' ? 'mac' : '';
}

// Qual recorte usar. escolha: o motor que o projeto quer (motorDoProjeto). temFerramentas: as
// ferramentas de linha de comando da Apple estão instaladas (o Swift vem com elas).
// Devolve { motor, motivo }. motivo, quando o Mac foi pedido e não deu: 'sistema' (não é Mac) ou
// 'sem_ferramentas'; 'pedido' quando o aluno pediu o de sempre; '' no resto.
export function escolherMotor({ plataforma, escolha, temFerramentas }) {
  if (escolha !== 'mac') return { motor: 'padrao', motivo: escolha === 'padrao' ? 'pedido' : '' };
  if (plataforma !== 'darwin') return { motor: 'padrao', motivo: 'sistema' };
  if (!temFerramentas) return { motor: 'padrao', motivo: 'sem_ferramentas' };
  return { motor: 'mac', motivo: '' };
}

// O --motor que ainda vale para refazer recortes prontos. Pediu o Mac e ele não está disponível
// (fora do Mac, sem as ferramentas, Swift que não compila): o pedido não vira pedido de refazer no
// de sempre, e o recorte do Mac já feito continua valendo.
export function pedidoQueVale({ pedido, motor }) {
  return pedido && pedido !== motor ? '' : pedido;
}

// O motivo do aviso RECORTE_MAC_INDISPONIVEL ('' quando não cabe): o projeto quer o Mac e ele não
// está neste computador. Vale com ou sem cena para fazer: com tudo pronto, a rodada respondia ok sem
// aviso, e quem lia achava que tinha trocado para o recorte do Mac. (Swift que não compila avisa à
// parte, com motivo nao_compilou.)
export function macIndisponivel({ escolha, motivo }) {
  return escolha === 'mac' && (motivo === 'sistema' || motivo === 'sem_ferramentas') ? motivo : '';
}

// O motor que fica guardado no manifesto ('' = nenhum, o de sempre). Pedir o Mac num computador sem
// ele (motivo sistema ou sem_ferramentas) não grava nada: o manifesto não diz um motor que não pode
// ser usado ali. Já guardado (o projeto escolheu o Mac num Mac), abrir a pasta num computador sem ele
// não apaga a escolha. Mac com as ferramentas cujo Swift não compilou continua guardado: o estúdio
// tenta compilar de novo sozinho mais tarde (RECORTE_MAC_INDISPONIVEL, nao_compilou). --motor padrao apaga.
export function motorParaGuardar({ escolha, motivo, guardado }) {
  if (escolha !== 'mac') return '';
  if (guardado === 'mac') return 'mac';
  return macIndisponivel({ escolha, motivo }) ? '' : 'mac';
}

// Ferramentas da Apple: "xcode-select -p" responde a pasta sem abrir a janela de instalação (o
// "swiftc" solto, num Mac sem elas, abre). Fora do Mac, nem pergunta.
export async function temFerramentasDaApple(plataforma = process.platform) {
  return Boolean(await pastaDasFerramentas(plataforma));
}

// A pasta que o "xcode-select -p" responde ('' sem as ferramentas ou fora do Mac). Quando ela muda
// (instalou o Xcode, trocou de versão), uma compilação que tinha falhado merece outra tentativa.
export async function pastaDasFerramentas(plataforma = process.platform) {
  if (plataforma !== 'darwin') return '';
  const r = await rodar('xcode-select', ['-p'], { timeoutMs: 15000 });
  const pasta = String(r.saida || '').trim();
  return r.codigo === 0 && pasta && fs.existsSync(pasta) ? pasta : '';
}

// Como compilar. -O, e não -Ounchecked: um índice errado vira erro (RECORTE_FALHOU e o aluno segue
// no de sempre) em vez de máscara lixo em silêncio.
export const OPCOES_SWIFT = Object.freeze(['-O']);

// Versão do programa: muda quando o arquivo Swift ou o jeito de compilar mudam, e o cache velho
// deixa de valer.
export function versaoDoPrograma(fonte = FONTE_SWIFT) {
  return crypto.createHash('sha256').update(OPCOES_SWIFT.join(' ')).update('\n').update(fs.readFileSync(fonte)).digest('hex').slice(0, 12);
}

export function caminhoDoPrograma(versao, ferramentas = FERR) {
  return path.join(ferramentas, 'cache', 'recorte-mac', versao, 'recorte-firme');
}

// Uma compilação que falhou fica guardada (erro.json, com a hora e a pasta das ferramentas), para o
// próximo recortar não perder tempo tentando de novo a cada rodada. Mas não para sempre: tenta de
// novo quando o aluno pede o Mac (--motor mac), quando a pasta das ferramentas mudou (instalou ou
// trocou o Xcode) ou depois de RECORTE_MAC.novaTentativaHoras (licença aceita, sandbox liberado).
export function tentarDeNovo({ anotada, agora, ferramentas, forcar }) {
  if (forcar || !anotada) return true;
  if (!Number.isFinite(anotada.quando) || agora - anotada.quando >= RECORTE_MAC.novaTentativaHoras * 3600 * 1000) return true;
  return (anotada.ferramentas || '') !== (ferramentas || '');
}

// Compila na primeira vez e guarda. Devolve { programa } ou { erro } (quem chama volta ao padrão).
// forcar: tenta compilar mesmo com uma falha guardada (o aluno pediu --motor mac).
export async function prepararPrograma(versao = versaoDoPrograma(), { forcar = false, ferramentas = '' } = {}) {
  const programa = caminhoDoPrograma(versao);
  const falhou = path.join(path.dirname(programa), 'erro.json');
  if (fs.existsSync(programa)) return { programa, versao };
  let anotada = null;
  try {
    anotada = JSON.parse(fs.readFileSync(falhou, 'utf8'));
  } catch {
    anotada = null;
  }
  if (anotada && !tentarDeNovo({ anotada, agora: Date.now(), ferramentas, forcar })) return { erro: String(anotada.erro || 'o Swift não compilou') };
  fs.rmSync(falhou, { force: true });
  fs.mkdirSync(path.dirname(programa), { recursive: true });
  const parcial = `${programa}.parcial`;
  const r = await rodar('swiftc', [...OPCOES_SWIFT, FONTE_SWIFT, '-o', parcial], { timeoutMs: 10 * 60 * 1000 });
  if (r.codigo !== 0 || !fs.existsSync(parcial)) {
    fs.rmSync(parcial, { force: true });
    const erro = ultimasLinhas(`${r.saida}\n${r.erro}`, 6) || 'o Swift não compilou';
    if (!r.tempoEsgotado) fs.writeFileSync(falhou, JSON.stringify({ erro, quando: Date.now(), ferramentas }));
    return { erro };
  }
  fs.renameSync(parcial, programa);
  return { programa, versao };
}

// Trechos do tronco: "12.3-13,20-21.5" (segundos do take) vira [{ de, ate }]. Texto vazio: nenhum.
// Devolve null quando algum pedaço não é "número-número" com o começo antes do fim.
export function lerTrechosDoTronco(texto) {
  if (texto === undefined || texto === null || texto === true || String(texto).trim() === '') return [];
  const lista = [];
  for (const parte of String(texto).split(',')) {
    const pedacos = parte.trim().split('-');
    if (pedacos.length !== 2 || pedacos[0].trim() === '' || pedacos[1].trim() === '') return null;
    const de = Number(pedacos[0]);
    const ate = Number(pedacos[1]);
    if (!Number.isFinite(de) || !Number.isFinite(ate) || de < 0 || ate <= de) return null;
    lista.push({ de, ate });
  }
  return lista;
}

// O tronco de uma cena, em quadros da saída do programa (0 = primeiro quadro da cena):
// "i-j,k-l", ou '' quando nenhum trecho cai na cena.
export function troncoNaCena(trechos, cena, fps = MASTER.fps) {
  const primeiro = Math.round(cena.inicio * fps);
  const quadros = Math.round((cena.fim - cena.inicio) * fps);
  const partes = [];
  for (const t of trechos || []) {
    const i = Math.max(0, Math.round(t.de * fps) - primeiro);
    const j = Math.min(quadros - 1, Math.round(t.ate * fps) - primeiro);
    if (j >= i && i < quadros && j >= 0) partes.push(`${i}-${j}`);
  }
  return partes.join(',');
}

// O conserto do tronco que vale para a cena nesta rodada. trechos: o --tronco lido, ou null quando a
// rodada não trouxe --tronco.
// - sem --tronco: o que a cena já tinha, se ela não mudou de tempo (rodar de novo não desfaz nada);
// - com trechos: vale só nas cenas em que algum trecho cai; as outras mantêm o que tinham, então
//   consertar a cena B não apaga o conserto da cena A;
// - "--tronco" vazio (lista vazia): tira o conserto de todas as cenas.
export function troncoDaCena(trechos, cena, anotado) {
  if (trechos && trechos.length === 0) return '';
  const novo = trechos ? troncoNaCena(trechos, cena) : '';
  if (novo) return novo;
  const mesmoTempo = anotado && Math.abs(anotado.inicio - cena.inicio) < 1e-3 && Math.abs(anotado.fim - cena.fim) < 1e-3;
  return mesmoTempo ? anotado.tronco || '' : '';
}

// Trechos do --tronco que não caem em nenhuma cena recortada (não consertam nada).
export function troncoForaDasCenas(trechos, cenas, fps = MASTER.fps) {
  return (trechos || []).filter((t) => !cenas.some((c) => troncoNaCena([t], c, fps)));
}

// O relato do conserto do tronco, que o programa escreve na última linha do erro padrão:
// {"tronco_pedidos":P,"tronco_consertados":C}. Devolve { pedidos, consertados } ou null.
export function relatoDoTronco(erro) {
  const linhas = String(erro || '').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('{'));
  if (!linhas.length) return null;
  try {
    const r = JSON.parse(linhas[linhas.length - 1]);
    if (!Number.isInteger(r.tronco_pedidos) || !Number.isInteger(r.tronco_consertados)) return null;
    return { pedidos: r.tronco_pedidos, consertados: r.tronco_consertados };
  } catch {
    return null;
  }
}

// Um recorte pronto precisa ser refeito por causa do jeito como foi feito? (Tempo, take e arquivo
// faltando são conferidos fora.) anotado: o trecho no manifesto. pedido: o --motor da rodada ('' sem).
// - pediu outro motor: refaz; sem pedir, um recorte do outro motor continua valendo (o de sempre feito
//   antes, ou o do Mac num Mac que perdeu as ferramentas);
// - o programa do Mac mudou de versão: refaz com o novo;
// - no Mac, o conserto do tronco mudou: refaz.
export function jeitoMudou({ anotado, motor, pedido, versao, tronco }) {
  const feito = anotado.motor || 'padrao';
  if (pedido && feito !== motor) return true;
  if (motor !== 'mac') return false;
  if (feito === 'mac' && anotado.versao !== versao) return true;
  return (feito === 'mac' ? anotado.tronco || '' : '') !== tronco;
}

// Amostras do take para o fundo real: uma a cada 12 quadros (0,4 s), no máximo RECORTE_MAC.amostras.
export function passoDaPlaca(totalDeQuadros) {
  return Math.max(12, Math.ceil(totalDeQuadros / RECORTE_MAC.amostras));
}

// O fundo real só serve com a câmera parada: com ela na mão (ou a luz mudando), o fundo das amostras
// não bate, e a borda fica só com a cor de dentro.
export function placaServe(placa) {
  return Boolean(placa) && Number.isFinite(placa.desvio) && placa.desvio <= RECORTE_MAC.desvioMaximo
    && Number.isFinite(placa.desconhecido) && placa.desconhecido <= RECORTE_MAC.desconhecidoMaximo;
}

// A máscara em tamanho cheio (bytes cinza L x A) reduzida pela média de blocos fator x fator: a
// amostra que o medidor da pessoa lê (AMOSTRA_ALFA, 108 x 192 com fator 10).
export function reduzirAlfa(bytes, largura, altura, fator) {
  const l = Math.floor(largura / fator);
  const a = Math.floor(altura / fator);
  const saida = Buffer.alloc(l * a);
  for (let y = 0; y < a; y += 1) {
    for (let x = 0; x < l; x += 1) {
      let soma = 0;
      for (let dy = 0; dy < fator; dy += 1) {
        const linha = (y * fator + dy) * largura + x * fator;
        for (let dx = 0; dx < fator; dx += 1) soma += bytes[linha + dx];
      }
      saida[y * l + x] = Math.round(soma / (fator * fator));
    }
  }
  return saida;
}

// Quadros crus de 1080x1920 a partir do take: "contexto" quadros antes da cena, os da cena e até 2
// depois. Sem conversão de cor escondida: o take é bt709 e a saída volta para bt709.
export function argumentosDeLeitura(take, { inicio, quadros, antes, depois, formato = 'bgra' }) {
  const primeiro = Math.round(inicio * MASTER.fps) - antes;
  return ['-hide_banner', '-nostdin', '-v', 'error', '-ss', String(primeiro / MASTER.fps), '-i', take,
    '-frames:v', String(antes + quadros + depois), '-an',
    '-vf', `fps=${MASTER.fps},scale=${MASTER.largura}:${MASTER.altura}:flags=accurate_rnd+full_chroma_int+full_chroma_inp+bitexact`,
    '-pix_fmt', formato, '-f', 'rawvideo', '-'];
}

// WebM com transparência a partir de quadros BGRA crus (cor limpa + alfa), no mesmo padrão do
// recorte de antes (VP9, yuva420p) e com a cor marcada bt709 nos dois sentidos.
export function argumentosDeGravacao(destino, quadros, crf) {
  return ['-hide_banner', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgra',
    '-s', `${MASTER.largura}x${MASTER.altura}`, '-r', String(MASTER.fps), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=yuva420p',
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1',
    '-crf', String(crf), '-b:v', '0', '-auto-alt-ref', '0',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-frames:v', String(quadros), '-an', destino];
}

// Liga programas em fila (a saída de um na entrada do próximo) e espera todos. A última etapa pode
// guardar a saída (guardar: true). Devolve { ok, etapas: [{ nome, codigo, erro }], saida: Buffer,
// tempoEsgotado }.
export function encadear(etapas, { timeoutMs = 2 * 60 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    const env = ambienteFilhos();
    const filhos = [];
    const resultado = etapas.map((e) => ({ nome: e.nome, codigo: null, erro: '', ordem: 0, derrubada: false }));
    let fechadas = 0;
    const pedacos = [];
    let abertos = etapas.length;
    let encerrado = false;
    // tempo esgotado: mata as etapas e diz que foi o tempo (o código -1 sozinho escondia a causa)
    let tempoEsgotado = false;
    const relogio = setTimeout(() => {
      tempoEsgotado = true;
      filhos.forEach((f) => f && f.kill('SIGKILL'));
    }, timeoutMs);
    const fechar = () => {
      if (encerrado) return;
      encerrado = true;
      clearTimeout(relogio);
      resolve({ ok: resultado.every((r) => r.codigo === 0), etapas: resultado, saida: Buffer.concat(pedacos), tempoEsgotado, timeoutMs });
    };
    etapas.forEach((e, k) => {
      let filho;
      try {
        filho = spawn(e.comando, e.argumentos, { env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
      } catch (falhou) {
        resultado[k].codigo = -1;
        resultado[k].erro = String(falhou && falhou.message);
        abertos -= 1;
        filhos.push(null);
        return;
      }
      filhos.push(filho);
      filho.stderr.setEncoding('utf8');
      filho.stderr.on('data', (d) => {
        resultado[k].erro = (resultado[k].erro + d).slice(-20000);
      });
      // quem está antes pode morrer no meio: o cano quebrado não derruba o estúdio
      filho.stdin.on('error', () => {});
      filho.stdout.on('error', () => {});
      filho.on('error', (falhou) => {
        resultado[k].codigo = -1;
        resultado[k].erro += String(falhou && falhou.message);
      });
      filho.on('close', (codigo) => {
        if (resultado[k].codigo === null) resultado[k].codigo = codigo === null ? -1 : codigo;
        fechadas += 1;
        resultado[k].ordem = fechadas;
        // se uma etapa morre, as outras não ficam esperando para sempre (e não levam a culpa)
        if (resultado[k].codigo !== 0) {
          filhos.forEach((f, j) => {
            if (f && f !== filho && f.exitCode === null && f.signalCode === null && resultado[j].codigo === null) {
              resultado[j].derrubada = true;
              f.kill('SIGKILL');
            }
          });
        }
        abertos -= 1;
        if (abertos === 0) fechar();
      });
    });
    // uma etapa nem abriu: as outras não teriam com quem falar
    if (filhos.some((f) => !f)) {
      filhos.forEach((f, j) => {
        if (f) {
          resultado[j].derrubada = true;
          f.kill('SIGKILL');
        }
      });
    }
    for (let k = 0; k < filhos.length; k += 1) {
      const atual = filhos[k];
      const proximo = filhos[k + 1];
      if (!atual) continue;
      if (k === 0) atual.stdin.end();
      if (proximo) atual.stdout.pipe(proximo.stdin);
      else if (etapas[k].guardar) atual.stdout.on('data', (d) => pedacos.push(d));
      else atual.stdout.resume();
    }
    if (abertos === 0) fechar();
  });
}

// O erro de uma fila que falhou, para o detalhe da mensagem: a primeira etapa que falhou sozinha
// (as que a fila derrubou depois, ou que só perderam o cano, vêm depois dela).
export function erroDaFila(r) {
  const falharam = r.etapas.filter((e) => e.codigo !== 0).sort((a, b) => Number(a.derrubada) - Number(b.derrubada) || a.ordem - b.ordem);
  const etapa = falharam[0] || r.etapas[r.etapas.length - 1];
  const tempo = r.tempoEsgotado ? `tempo esgotado (${Math.round(r.timeoutMs / 60000)} min); ` : '';
  return `${tempo}${etapa.nome}: ${ultimasLinhas(etapa.erro, 6) || `saiu com ${etapa.codigo}`}`;
}

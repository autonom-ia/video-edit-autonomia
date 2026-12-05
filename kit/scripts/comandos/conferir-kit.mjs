// Confere se o kit funciona de verdade: filtros do ffmpeg, fala, montador, navegador, ouvido e espelhos.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { filtrosDisponiveis, encodersDisponiveis, FILTROS_NECESSARIOS, ffmpeg } from '../lib/ffmpeg.mjs';
import { doctor, montadorInstalado } from '../lib/hyperframes.mjs';
import { acharChrome } from '../lib/chrome.mjs';
import { earshot, earshotDisponivel } from '../lib/earshot.mjs';
import { rodarTranscricao } from '../lib/fala.mjs';
import { vozLimpa } from '../lib/voz-limpa.mjs';
import { medirRosto, autotesteDoRosto } from '../lib/rosto.mjs';
import { medirMaos, autotesteDasMaos } from '../lib/maos.mjs';
import { autotesteDaBoca } from '../lib/boca.mjs';
import { desenharSlides } from '../lib/slides.mjs';
import { KIT } from '../lib/caminhos.mjs';
import { lerJson } from '../lib/json.mjs';
import { conferirEspelhos } from '../../testes/conferir-espelhos.mjs';
import { aviso } from '../lib/saida.mjs';
import { ultimasLinhas } from '../lib/executar.mjs';

async function tentar(funcao) {
  try {
    return await funcao();
  } catch (erro) {
    return { ok: false, texto: erro.codigo || String(erro.message || erro) };
  }
}

export default async function conferirKit() {
  const itens = [];
  const avisos = [];

  itens.push({ id: 'ffmpeg', ...(await tentar(async () => {
    const filtros = await filtrosDisponiveis();
    const encoders = await encodersDisponiveis();
    const faltam = FILTROS_NECESSARIOS.filter((f) => !filtros.has(f));
    if (!encoders.has('libx264')) faltam.push('libx264');
    return { ok: faltam.length === 0, texto: faltam.length ? `faltam: ${faltam.join(', ')}` : 'tesoura completa' };
  })) });

  itens.push({ id: 'fala', ...(await tentar(async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-conferir-'));
    try {
      const wav = path.join(pasta, 'silencio.wav');
      const r = await ffmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '2', wav]);
      if (r.codigo !== 0) return { ok: false, texto: 'não consegui gerar o áudio de teste' };
      const saida = path.join(pasta, 'transcricao.json');
      await rodarTranscricao(wav, saida);
      return { ok: fs.existsSync(saida), texto: 'ouvido de texto respondeu' };
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  })) });

  // Limpeza da voz e medida do rosto rodam no mesmo Python da fala; aqui se prova que rodam neste
  // computador (Windows, Mac Intel e Mac M têm onnxruntime diferentes).
  itens.push({ id: 'limpeza', ...(await tentar(async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-conferir-'));
    try {
      const wav = path.join(pasta, 'tom.wav');
      const r = await ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-t', '1', '-ac', '1', wav]);
      if (r.codigo !== 0) return { ok: false, texto: 'não consegui gerar o áudio de teste' };
      const limpa = await vozLimpa(pasta, wav);
      return { ok: Boolean(limpa.arquivo), texto: limpa.arquivo ? 'limpeza de voz respondeu' : `limpeza de voz falhou: ${limpa.erro}` };
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  })) });

  itens.push({ id: 'rosto', ...(await tentar(async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-conferir-'));
    try {
      const mp4 = path.join(pasta, 'teste.mp4');
      const r = await ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x640:r=30', '-t', '1', '-pix_fmt', 'yuv420p', mp4]);
      if (r.codigo !== 0) return { ok: false, texto: 'não consegui gerar o vídeo de teste' };
      const auto = await autotesteDoRosto();
      if (auto.erro) return { ok: false, texto: `conta do rosto errada: ${auto.erro}` };
      // A boca contra a voz (prévia) usa o mesmo detector: confere aqui o retrato da boca e a busca da voz.
      const boca = await autotesteDaBoca();
      if (boca.erro) return { ok: false, texto: `conta da boca errada: ${boca.erro}` };
      const m = await medirRosto(mp4, path.join(pasta, 'rosto.json'));
      return { ok: Boolean(m.medida), texto: m.medida ? 'medida do rosto respondeu' : `medida do rosto falhou: ${m.erro}` };
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  })) });

  // Mãos (tela livre com "maos": true): mesmo Python; as contas e os dois modelos precisam abrir aqui.
  itens.push({ id: 'maos', ...(await tentar(async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-conferir-'));
    try {
      const auto = await autotesteDasMaos();
      if (auto.erro) return { ok: false, texto: `conta das mãos errada: ${auto.erro}` };
      const mp4 = path.join(pasta, 'teste.mp4');
      const r = await ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x640:r=30', '-t', '0.2', '-pix_fmt', 'yuv420p', mp4]);
      if (r.codigo !== 0) return { ok: false, texto: 'não consegui gerar o vídeo de teste' };
      const m = await medirMaos(mp4, path.join(pasta, 'maos.json'), []);
      return { ok: Boolean(m.medida), texto: m.medida ? 'medida das mãos respondeu' : `medida das mãos falhou: ${m.erro}` };
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  })) });

  itens.push({ id: 'montador', ...(await tentar(async () => {
    if (!montadorInstalado()) return { ok: false, texto: 'montador não instalado' };
    const d = await doctor();
    return { ok: d.ok, texto: d.ok ? 'montador pronto' : `montador com problema: ${d.detalhe || 'veja hyperframes doctor'}`, falharam: d.falharam || [] };
  })) });

  itens.push({ id: 'navegador', ...(await tentar(async () => {
    const exe = await acharChrome();
    return { ok: Boolean(exe), texto: 'navegador escondido encontrado' };
  })) });

  // Desenha o carrossel de exemplo inteiro: prova a letra, a foto e a conferência dos slides aqui.
  itens.push({ id: 'carrossel', ...(await tentar(async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-conferir-'));
    try {
      const dados = lerJson(path.join(KIT, 'esquemas', 'exemplos', 'carrossel.json'));
      const marca = lerJson(path.join(KIT, 'marca-exemplo', 'marca.json'));
      const r = await desenharSlides(dados, { marca, pasta, saida: pasta });
      const ruins = r.problemas.map((p) => `slide ${p.slide}: ${p.problema}`);
      return { ok: ruins.length === 0, texto: ruins.length ? ruins.join('; ') : `${r.arquivos.length} slides desenhados` };
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  })) });

  if (earshotDisponivel()) {
    itens.push({ id: 'ouvido', ...(await tentar(async () => {
      const r = await earshot('doctor', []);
      return { ok: r.codigo === 0, texto: r.codigo === 0 ? 'ouvido de som pronto' : ultimasLinhas(r.erro || r.saida, 3) };
    })) });
  } else {
    avisos.push(aviso('OUVIDO_INDISPONIVEL', {}));
    itens.push({ id: 'ouvido', ok: true, texto: 'ouvido de som não instalado (o vídeo sai igual)', opcional: true });
  }

  itens.push({ id: 'espelhos', ...(await tentar(async () => {
    const r = conferirEspelhos();
    if (!r.ok) avisos.push(aviso('ESPELHO_DIFERENTE', { diferencas: r.diferencas.slice(0, 10) }));
    return { ok: r.ok, texto: r.ok ? 'instruções do assistente iguais nas duas cópias' : `${r.diferencas.length} diferença(s) entre as cópias` };
  })) });

  const ok = itens.every((i) => i.ok);
  return {
    ok,
    codigo: ok ? undefined : 'KIT_INCOMPLETO',
    resumo: ok ? 'O kit está completo e funcionando.' : `Faltou: ${itens.filter((i) => !i.ok).map((i) => i.id).join(', ')}.`,
    avisos,
    dados: { itens, total: itens.length, prontos: itens.filter((i) => i.ok).length },
  };
}

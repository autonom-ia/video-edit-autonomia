// Todas as constantes numéricas do estúdio. Fonte única do kit (spec D.6).
// Os guias do assistente citam os mesmos números. Mudou aqui, mude lá.

export const MASTER = Object.freeze({
  largura: 1080,
  altura: 1920,
  fps: 30,
  codecVideo: 'h264',
  codecAudio: 'aac',
  canais: 2,
  taxaAudio: 48000,
  bitrateAudio: '256k',
  crfTake: 16,
});

export const ZONA_SEGURA = Object.freeze({ topo: 250, base: 1500, esquerda: 60, direita: 230 });

export const RITMO = Object.freeze({
  ganchoMaxS: 3.0,
  golpeAteS: 2.5,
  paradoMaxS: 2.0,
  telaMaxS: 4.0,
  // Tela livre e mídia (gravação de tela, imagem): o movimento é do próprio conteúdo, então
  // podem ficar mais tempo. Passando disto, o motor divide o tempo em partes de até 8 s
  // (partesDaTela, Issue #51). Quem confere se nada fica parado é a folha de quadros e o QA.
  telaLivreMaxS: 8.0,
  faixaCheiaMaxS: 3.5,
  cardLarguraPct: 90,
  zoomMax: 1.1,
  palavrasPorSegundo: 2.75,
  textoSegundosPorPalavra: 0.3,
  textoMinimoS: 0.8,
  antecipacaoCardS: 4 / 30,
});

export const ZOOM = Object.freeze({
  abertura: { de: 1.26, para: 1.1, duracao: 0.8, ease: 'expo.out' },
  punch: { pico: 1.16, subida: 0.14, assenta: 1.1, volta: 1.0, ease: 'power2.out' },
  lentoAte: 1.1,
});

export const FAIXA = Object.freeze({
  valores: [0, 35, 50, 100],
  alturaPx: { 0: 0, 35: 672, 50: 960, 100: 1920 },
  transicaoS: { 0: 0.45, 35: 0.45, 50: 0.55, 100: 0.55 },
  ease: 'power3.inOut',
  // Topo da legenda. Ela tem até ~75 px de altura (palavra de ênfase): em 1424 termina em 1500,
  // dentro da zona segura (Issue #13).
  legendaY: { 0: 1424, 35: 700, 50: 988, 100: 1424 },
});

// Topo da legenda com o rosto cheio (faixa 0), escolhido pelo assistente olhando o take
// (cenas.json, legenda_rosto_y): abaixo da boca se couber, senão acima da cabeça. Fica sempre
// dentro da zona segura: a legenda tem até ~75 px, então o topo vai até 1424 (Issue #13).
export const LEGENDA_ROSTO_Y = Object.freeze({ min: 250, max: 1424 });

// Medida do rosto (YuNet, kit/py/rosto.py). As proporções são da caixa do rosto, que vai da
// testa ao queixo: o lábio de baixo fica ~0,12 da altura abaixo dos cantos da boca e o alto da
// cabeça (cabelo, boné) ~0,3 acima da caixa. Faixa proibida da legenda: dos olhos ao lábio.
// Zoom: a boca é conferida no maior zoom do vídeo (abertura, 1,26), porque legenda na boca é
// defeito; o alto da cabeça, no punch (1,16), porque na abertura (0,8 s, durante o gancho) a
// legenda encostar no cabelo é menos ruim que subir até o gancho escrito.
export const ROSTO = Object.freeze({
  intervaloS: 0.5,
  presencaMinima: 0.6,
  labioAbaixoDaBoca: 0.12,
  cabecaAcimaDaCaixa: 0.3,
  testaAcimaDosOlhos: 0.12,
  alturaLegendaPx: 75,
  folgaLegendaPx: 24,
  zoomBoca: Math.max(ZOOM.abertura.de, ZOOM.punch.pico),
  zoomCabeca: ZOOM.punch.pico,
});

export const LEGENDA = Object.freeze({
  maxPalavras: 3,
  maxCaracteres: 22,
  pausaQuebraS: 0.15,
  pontuacaoQuebra: '.,!?;:',
  antesS: 0.05,
  entradaS: 0.14,
  sobePx: 14,
  desfoquePx: 6,
  depoisS: 0.12,
  fontePx: 56,
  peso: 800,
  enfasePx: 64,
  maxEnfasePorCena: 1,
});

// Avaliador independente: nota mínima para entregar sem o aluno dizer "postar assim".
export const AVALIACAO = Object.freeze({
  notaMinima: 8.5,
  rodadasMax: 3,
});

export const SOM = Object.freeze({
  alvoLufs: -14,
  toleranciaLufs: 0.5,
  picoMaxDbtp: -1.0,
  // Teto do limitador final, em dBFS de amostra. Fica 1 dB abaixo do pico máximo
  // porque o limitador não vê o pico verdadeiro e o AAC sobe o pico depois.
  limiterDbfs: -2.0,
  vozLufs: -20,
  trilhaAbaixoDaVozDb: 14,
  trilhaAceitaMinDb: 12,
  trilhaAceitaMaxDb: 16,
  ganhoTrilhaMaxDb: 12,
  efeitosAbaixoDaVozLu: [3, 6],
  golpeVolume: 1.4,
  volumeEfeitoNormal: [0.6, 1.0],
  volumeMaxHyperframes: 3.98,
  ducking: { threshold: 0.15, ratio: 2.5, attackMs: 12, releaseMs: 200 },
  celular: { highpassHz: 300, passadas: 2, minimoLufs: -45, quedaMaxLu: 18, calibrado: false },
  silencioBordaMaxS: 0.6,
  lowpassMinimoHz: 900,
});

export const QA = Object.freeze({
  quadroZeroYavgMin: 16,
  congelamentoMaxS: 2,
  duracaoToleranciaPct: 15,
  // O pico do som de uma troca precisa cair até 2 quadros do quadro em que a tela aparece.
  somNaTrocaS: 2 / 30,
  silencioDb: -45,
});

export const VIDEO = Object.freeze({
  extensoes: ['.mov', '.mp4', '.m4v'],
  longoMaxS: 600,
  respiroMaxS: 0.4,
});

export const DURACAO_ALVO = Object.freeze({
  medio: { min: 30, max: 45, alvo: 40 },
  curto: { min: 15, max: 30, alvo: 25 },
});

export const ESPACO = Object.freeze({ avisoRenderGb: 4, minimoGb: 2 });

export const MUSICA = Object.freeze({ duracaoMinS: 20, duracaoMaxS: 180, licencas: ['cc0', 'by'] });

// Ajuste dos cortes pelo mapa da fala (Silero VAD, em transcricao-bruta.json "fala").
// Folga: quanto de silêncio fica antes e depois da voz em cada trecho. O detector entra uns
// 0,1 s atrasado em consoante soprada ("f", "s"), por isso a folga de antes. O fim tem mais folga
// porque a última sílaba some devagar. Esticar/recuar: o quanto o kit move sozinho uma borda
// que caiu dentro da fala. Respiro: pausa dentro do trecho que já soa como buraco.
export const CORTE_FALA = Object.freeze({
  folgaAntesS: 0.12,
  folgaDepoisS: 0.15,
  esticarFimMaxS: 0.35,
  recuarInicioMaxS: 0.2,
  respiroMaxS: 0.4,
  toleranciaS: 0.02,
  margemPalavraS: 0.03,
  // Palavra fora do mapa da fala só conta como fala se for curta: palavra perdida pelo detector
  // é curta ("é", "oi"); palavra longa ali é o Whisper esticando a palavra para dentro da pausa.
  palavraPerdidaMaxS: 0.8,
});

// Ritmo das pausas (trechos.json, "emenda": "acelerada"; Issue #50). Entre dois trechos seguidos do
// bruto, a pausa pode sair acelerada em vez de cortada seca: a imagem corre e a voz encosta na frase
// seguinte, sem salto de cabeça. Medido no Reel "Franquia em 5 segundos" (05/12/2026): pausas de 0,2 a
// 1 s saíram com uns 40% do tempo (0,45 s viraram 0,20; 0,96 viraram 0,53), sempre em quadros inteiros.
// O que foi reprovado naquele Reel e virou regra: nada acelerado com a boca mexendo; nada acelerado nem zoom
// seco nos primeiros 6 s ("o corte dos primeiros 6 segundos ainda não está natural", 04/12).
// bocaParadaMax: na pausa, a boca pode mudar de um quadro para o outro até essa fração do quanto ela
// muda falando, nos trechos dos lados (régua medida no próprio vídeo, não um número fixo de pixels).
// No take do Reel (05/12), a pausa longa de boca fechada deu 0,31 da fala; a pausa de boca aberta,
// sorrindo, 1,8; das 32 pausas medidas, 6 ficaram até 0,5.
export const PAUSA = Object.freeze({
  fator: 0.4,
  minimaS: 0.1,
  maximaS: 1.5,
  inicioProtegidoS: 6,
  bocaParadaMax: 0.5,
  reguaDeFalaS: 1.5,
  vozEmendaS: 0.012,
});

// Boca contra voz (./estudio sincronia, que a prévia roda sozinha; Issue #50). Medido em 05/12/2026 no
// take do Reel "Franquia em 5 segundos" (52 s), refeito com zoom de 1,12 e outra compressão (o jeito da
// prévia), comparando 9 quadros seguidos: a boca do mesmo instante perde para a mais parecida do take
// inteiro por 0,00 na mediana, 0,09 em 99% dos quadros e 0,24 no pior quadro solto. Com 1,5 s de rosto
// de 5,5 s depois (replay), a diferença fica entre 0,15 e 0,45 e o "mais parecido" aponta sempre o
// mesmo lugar (164 a 165 quadros adiante). Por isso "outro momento" é diferença acima de 0,15 por pelo
// menos 0,2 s, vindo de um lugar só. A imagem acha o instante com uns 2 quadros de erro; a diferença
// exata em quadros vem do plano do corte (de onde veio a imagem e de onde veio a voz).
export const SINCRONIA = Object.freeze({
  toleranciaQuadros: 1.5, // "mais de um quadro de diferença" = 2 ou mais
  minimoQuadros: 3, // menos que 0,1 s seguidos é ruído da medida
  emendaQuadros: 2, // dois pedaços ruins separados por até 2 quadros viram um trecho só
  outroMomentoMargem: 0.15,
  outroMomentoMinimoQuadros: 6,
  outroMomentoFirmeza: 0.6, // replay vem de um lugar só: 60% dos quadros com o mesmo deslocamento
  vozRmsMinimo: 0.012, // sem o mapa da fala, "tem voz" é som acima disto (o mesmo do boca.py)
  // Boca coberta não é replay (medido em 05/12/2026 em dois takes do mesmo Reel, prévia com zoom de
  // 1,12): com uma caixa lisa ou um pedaço de camiseta na frente da boca por 2 s, o contraste da boca
  // ficou entre 0 e 75% do do take (a caixa nem sempre cobre a boca toda) e o "mais parecido" do take
  // inteiro, entre 0,11 e 0,72. Nos quadros limpos, o contraste fica acima de 90% do take em 99% dos
  // quadros e a semelhança mediana com o mesmo instante é 0,92 a 0,93; no replay, o mais parecido ficou
  // entre 0,85 e 0,96. Então: contraste abaixo de 60% do take é boca coberta; e só é replay se o mais
  // parecido chega a 0,1 da semelhança mediana do próprio vídeo (as duas regras juntas: no take do
  // Reel, a caixa só deixou de virar replay com a segunda).
  texturaCobertaMax: 0.6,
  outroMomentoSimFolga: 0.1,
  // Pausa acelerada com a boca mexendo (medida no take). No take de teste de 05/12/2026, com 15 pausas
  // aceleradas de propósito, a boca mudou de um quadro para o outro, na pausa, de 1,24 a 3,3 vezes o
  // quanto muda falando nas 8 pausas em que ela mexia no bruto (o cortar teria recusado), e 0,66 a 0,8
  // vezes nas 2 em que ficava parada. Acima de 1 (mexe tanto quanto falando, sem voz) é defeito. Pausa
  // de um quadro só (um passo) não é medida: um passo solto é ruído e o olho não vê a boca em 33 ms.
  pausaBocaMexendo: 1.0,
});

// Limpeza da voz (DPDFNet 48 kHz, kit/py/limpar_voz.py). O limite deixa uns 24 dB de ruído a menos
// em vez de zerar o fundo: silêncio absoluto soa como vácuo. Medido em 13/11/2026 com dois takes
// reais e ruído de ventilador: voz acima do fundo de 11-12 dB no original, 14-15 dB com o filtro
// antigo (afftdn) e ~34 dB com esta no limite de 24, sem mudar as palavras da transcrição.
export const LIMPEZA = Object.freeze({ limiteDb: 24 });

export const FALA = Object.freeze({ memoriaMinimaGb: 8, modeloGrande: 'large-v3-turbo', modeloPequeno: 'small' });

// Duração medida (ffprobe) dos 14 sons de kit/sfx.
export const SFX = Object.freeze({
  'impacto-forte': 1.2045,
  'impacto-medio': 0.1745,
  'whoosh-rapido': 0.25,
  'whoosh-medio': 0.5425,
  swish: 0.2005,
  pop: 0.0395,
  zip: 0.349,
  teclado: 0.7295,
  brilho: 1.005,
  'notificacao-saida': 0.283,
  'notificacao-sucesso': 0.53,
  vibrar: 1.1155,
  subida: 2.1945,
  cintilar: 1.109,
});

// Sons de passagem demoram a chegar no pico de volume. Medido em kit/sfx com
// ffmpeg -af "asetnsamples=n=480,astats=metadata=1:reset=1" (janelas de 10 ms, maior RMS). O estúdio
// começa o som antes do momento pedido para o pico cair nele (Issue #13). Os outros sons batem
// já no começo, ou são longos de propósito (teclado, subida, vibrar) e começam no momento pedido.
export const SFX_PICO = Object.freeze({
  'whoosh-rapido': 0.09,
  'whoosh-medio': 0.23,
  swish: 0.07,
  zip: 0.23,
});

export const LIMITES_TELA = Object.freeze({
  card: { texto: 6 },
  frase: { texto: 8, apoio: 6 },
  numero: { numero: 4, apoio: 6 },
  lista: { titulo: 10, item: 7, itensMin: 2, itensMax: 4 },
  passos: { item: 7, itensMin: 2, itensMax: 5 },
  conversa: { nome: 3, status: 3, mensagem: 35, mensagensMin: 1, mensagensMax: 5 },
  prompt: { prompt: 40, resposta: 25 },
  notificacao: { texto: 35, apps: ['Mensagens', 'E-mail', 'Agenda'] },
  cta: { frase: 8 },
  // Fim de série: contador grande e itens marcados, em duas colunas.
  checklist: { titulo: 6, item: 4, itensMin: 2, itensMax: 20 },
});

// Efeitos de cena (kit/efeitos): um por cena, sempre com o rosto cheio (faixa 0).
export const EFEITOS_DE_CENA = Object.freeze({
  // No máximo 1 efeito de cena a cada 5 s de vídeo: efeito demais vira vitrine e cansa.
  segundosPorEfeito: 5,
  // O "porque" liga o efeito ao trecho da fala; menos que isso não explica nada.
  porqueMinPalavras: 4,
});

// Série numerada (cenas.json, "serie"): cabeçalho com número, nome do item e barra de progresso.
export const SERIE = Object.freeze({ titulo: 5, item: 3, itensMin: 2, itensMax: 20 });

// Recorte da pessoa (./estudio recortar): um WebM com transparência por cena que pede recorte.
// crf: qualidade do VP9 com transparência (menor = melhor; 18 fica igual ao take a olho nu).
export const RECORTE = Object.freeze({ pasta: 'recorte', crf: 18 });

// Recorte firme no Mac (kit/mac/recorte-firme.swift, issue #49).
// amostras: no máximo tantas amostras do take para o fundo real (uma a cada 12 quadros até lá).
// desvioMaximo: quanto o fundo pode mudar entre as amostras (média, em tons de 0 a 255) para valer
// como câmera parada. Medido no mesmo take: 2,7 parado; 6,9 com um balanço de câmera na mão
// simulado (18 e 30 px). Acima do limite a borda só puxa a cor de dentro.
// desconhecidoMaximo: fração do fundo nunca vista acima da qual o fundo real não ajuda.
// contexto: quadros antes e depois de cada cena que entram na firmeza no tempo.
// contextoTronco: quadros antes e depois quando a cena tem --tronco (igual à JANELA do Swift), para
// o conserto valer também no primeiro e no último quadro da cena.
// novaTentativaHoras: depois de uma compilação que falhou, quanto esperar para tentar de novo sozinho.
export const RECORTE_MAC = Object.freeze({ amostras: 150, desvioMaximo: 4.5, desconhecidoMaximo: 0.8, contexto: 2, contextoTronco: 7, novaTentativaHoras: 6 });

// Mídia preparada pelo comando "midia" (gravação de tela, vídeo de apoio, imagem).
export const MIDIA = Object.freeze({
  pasta: 'midia',
  video: ['.mp4', '.mov', '.m4v', '.webm', '.mkv'],
  imagem: ['.png', '.jpg', '.jpeg', '.webp', '.svg'],
  larguraMax: 1920,
  velocidadeMax: 120,
  crf: 18,
});

// Tela livre: depois do "sai", a saída leva 0,35 s e a tela some 0,36 s depois (animacao.js).
// camadas: "frente" (por cima de tudo, o padrão) ou "atras" (cenário atrás da pessoa recortada).
// three: o arquivo do three.js que vai junto com o estúdio; o montar copia quando a tela cita THREE.
export const TELA_LIVRE = Object.freeze({
  saidaS: 0.36,
  camadas: ['frente', 'atras'],
  three: { arquivo: 'kit/vendor/three/three.min.js', versao: '0.187.0', citacao: 'THREE' },
});

// Mãos quadro a quadro (./estudio maos, kit/py/maos.py) para a tela livre com "maos": true.
// buracoS: mais longe que isto de um quadro com a mão, a mão "sumiu" (maoEm devolve null).
// presencaMinima: abaixo disto, o comando avisa que a mão quase não apareceu no trecho.
export const MAOS = Object.freeze({ arquivo: 'maos.json', buracoS: 0.2, presencaMinima: 0.5 });

// Mão na frente do objeto (tela livre com "mao_na_frente"): o vídeo só da mão, o recorte da pessoa
// multiplicado pela máscara da mão, desenhada pelos pontos em meia resolução (540 x 960).
// forma: medidas em partes da largura da palma (junta do indicador à do mindinho). Raio do dedo e
// do polegar, folga da palma, raio e comprimento do punho, rampa da borda e o maior vão fechado
// preenchido (em partes da largura ao quadrado). Conferidas num take real contra uma máscara de
// referência feita por cor da pele, fora do kit (kit/testes/mao-na-frente.test.mjs).
// guiado: o filtro que encosta a borda da máscara na borda da imagem (sem regra de cor).
// someS: depois do buraco das mãos, a mão perdida some nesse tempo, em vez de sumir de uma vez.
// versao: sobe a cada mudança no desenho da máscara ou no filtro do ffmpeg; o vídeo da mão gravado
// com outra versão fica velho e o ./estudio maos refaz (2: máscara no quadro certo, sem atraso;
// 3: a rampa em volta do vão preenchido não desce pelo outro lado do dedo).
export const MAO_NA_FRENTE = Object.freeze({
  versao: 3,
  lados: Object.freeze(['ambas', 'maior', 'esquerda', 'direita']),
  largura: 540,
  altura: 960,
  someS: 0.1,
  sufixo: '-mao',
  forma: Object.freeze({ dedo: 0.13, polegar: 0.17, palma: 0.15, punho: 0.4, punhoComprimento: 0.35, borda: 0.05, vaoMaximo: 0.3 }),
  // a borda encosta na imagem (filtro guiado): janela de 2 x 6 + 1 px na máscara de 540 x 960
  guiado: Object.freeze({ raio: 6, eps: 0.002 }),
});

// Gesto dispara o efeito (./estudio gestos, Issue #47). Medidas em quadros de 30 fps e em tamanhos
// de mão (do pulso à base do dedo médio), para valer com a mão perto ou longe da câmera.
// - movimento (puxa, bate): golpe é um pico de velocidade de pelo menos golpeMinimo tamanhos de mão
//   por quadro. Começa quando a velocidade passa de inicioDoGolpe do pico; acaba quando cai abaixo
//   de fimDoGolpe do pico ou passa por um vale abaixo de "vale" do pico e volta a subir. O fim do
//   puxa é a maior freada; o do bate, o quadro em que a mão chega e volta;
// - troca de pose (fecha, abre, aponta, estala): o sinal muda de patamar (medianas de patamarS de
//   cada lado) pelo menos "salto" (graus em fecha, abre e aponta); o instante é quando o sinal passa
//   "fracao" do caminho (fecha e abre: o começo da troca; estala e aponta: o meio);
// - quadro com a mão menor que tamanhoMinimo do normal dela no trecho é mão borrada (falta); pose
//   com o médio mais longe do pulso que dedoMaisEsticado tamanhos é ponto solto (sem pose);
// - falha (pede o instante) com a mão em menos de presencaMinima dos quadros do trecho, sem gesto
//   forte o bastante, com um segundo gesto de força rivalProximo da do primeiro a mais de
//   mesmoGolpeS dele, ou com 2 faltas a até borradoPerto quadros do gesto (a mão borrou na hora).
// Calibrado no take do Reel "Franquia em 5 segundos" contra os instantes conferidos à mão. É um
// take só: o acerto (8 de 9 a até 2 quadros) é dentro da amostra, e falta um segundo take conferido
// para validar. O teste "take de teste" (kit/testes/gestos.test.mjs) guarda essa trilha e pega regressão.
export const GESTOS = Object.freeze({
  arquivo: 'gestos.json',
  arquivoDasMaos: 'gestos-maos.json',
  pastaTiras: 'gestos',
  trechoMaxS: 3,
  meioDaTela: 540,
  tamanhoMinimo: 0.6,
  buracoS: 0.2,
  folgaS: 0.4,
  presencaMinima: 0.5,
  golpeMinimo: 0.06,
  inicioDoGolpe: 0.3,
  fimDoGolpe: 0.2,
  vale: 0.7,
  mesmoGolpeS: 0.3,
  patamarS: 0.25,
  dedoMaisEsticado: 3,
  rivalProximo: 0.8,
  tiraQuadros: 4,
  // largura de cada quadro na tira (px): 1,5 vez os 240 de antes, para ver melhor a mão de um quadro
  // ao outro. Detalhe fino (o estalo do dedo) ainda pode pedir o ./estudio quadros.
  tiraLarguraPx: 360,
  // a tira do gesto que falhou cobre o trecho medido (com a folga) em até tantos quadros espaçados
  tiraMaxQuadros: 12,
  borradoPerto: 2,
  tipos: Object.freeze({
    fecha: Object.freeze({ sinal: 'abertura', sentido: -1, salto: 8, fracao: 0.15 }),
    abre: Object.freeze({ sinal: 'abertura', sentido: 1, salto: 8, fracao: 0.15 }),
    aponta: Object.freeze({ sinal: 'aponta', sentido: 1, salto: 30, fracao: 0.5 }),
    estala: Object.freeze({ sinal: 'estalo', sentido: 1, salto: 0.4, fracao: 0.5 }),
    puxa: Object.freeze({ movimento: true, ponto: 'parada' }),
    bate: Object.freeze({ movimento: true, ponto: 'batida' }),
  }),
});

// Plugins do GSAP que a tela livre pode usar. O montar copia só os que a tela cita.
export const PLUGINS_GSAP = Object.freeze([
  'CustomEase', 'CustomBounce', 'CustomWiggle', 'DrawSVGPlugin', 'EasePack', 'Flip', 'MorphSVGPlugin',
  'MotionPathPlugin', 'Physics2DPlugin', 'PhysicsPropsPlugin', 'ScrambleTextPlugin', 'SplitText', 'TextPlugin',
]);

export const TITULO_GANCHO = Object.freeze({ texto: 10, publico: 12 });

export const POSTAGEM = Object.freeze({ primeiraLinhaMax: 125, hashtagsMax: 5 });

export const ROSTO_NENHUM_MAX_PCT = 30;

// Carrossel (carrossel.json): 1080x1350. O que tem "max" é limite; o que tem "meta" só avisa.
export const CARROSSEL = Object.freeze({
  largura: 1080,
  altura: 1350,
  pasta: 'carrossel',
  slidesMax: 20, // o Instagram não aceita mais
  slidesMeta: [5, 10],
  capaMeta: 6,
  legendaMax: 2200,
  fonteMinima: 32, // menor que isso não se lê no celular
  fonteMinimaPequena: 24, // só rótulo, numeração e rodapé
  contrasteMinimo: 4.5,
  contrasteMinimoGrande: 3, // letra de 56 px ou mais
  imagemEsticadaMax: 1.05,
  printLarguraMin: 600, // print de celular inteiro, em pé, fica mais estreito que isto e não se lê
  temas: ['claro', 'escuro', 'cor'],
});

// Cada tipo de slide: campo -> máximo de palavras (null = sem limite de palavras).
export const SLIDES = Object.freeze({
  capa: { rotulo: 12, titulo: 12, aspas: null, virada: 12, enfase: null, foto: null, foco: null, desenho: null, alt: 60, origem: null },
  ideia: { rotulo: 5, titulo: 10, texto: 35, enfase: null, desenho: null, alt: 60, origem: null },
  passo: { rotulo: 5, titulo: 10, texto: 30, enfase: null, imagem: null, desenho: null, alt: 60, origem: null },
  print: { rotulo: 5, titulo: 10, imagem: null, alt: 60, texto: 20, enfase: null, origem: null },
  foto: { rotulo: 5, titulo: 10, texto: 25, imagem: null, foco: null, alt: 60, enfase: null, origem: null },
  lista: { rotulo: 5, titulo: 10, itens: null, enfase: null, origem: null },
  numero: { rotulo: 5, numero: 4, base: 16, texto: 20, origem: null },
  par: { rotulo: 5, frase: 10, aspas: null, nao: 14, sim: 25, curta: 10, rotulo_nao: 3, rotulo_sim: 3, origem: null },
  conversa: { rotulo: 5, titulo: 10, nome: 3, mensagens: null, texto: 20, enfase: null, origem: null },
  comando: { rotulo: 5, titulo: 10, comando: 80, texto: 20, enfase: null, origem: null },
  resumo: { rotulo: 5, titulo: 10, itens: null, extra: 8, extra_curta: 10, enfase: null, desenho: null, alt: 60, origem: null },
  cta: { rotulo: 5, titulo: 10, palavra: 1, texto: 25, enfase: null, desenho: null, alt: 60, origem: null },
  livre: { rotulo: 5, arquivo: null, moldura: null, alt: 60, origem: null },
});

export const SLIDES_OBRIGATORIOS = Object.freeze({
  capa: ['titulo'],
  ideia: ['titulo'],
  passo: ['titulo'],
  print: ['imagem'],
  foto: ['imagem', 'titulo'],
  lista: ['titulo', 'itens'],
  numero: ['numero', 'base', 'origem'],
  par: ['frase', 'nao', 'sim', 'curta'],
  conversa: ['mensagens'],
  comando: ['titulo', 'comando'],
  resumo: ['titulo'],
  cta: ['titulo'],
  livre: ['arquivo', 'alt'],
});

// Listas dentro do slide: mínimo e máximo de itens, e palavras por item.
export const SLIDES_LISTAS = Object.freeze({
  lista: { campo: 'itens', min: 2, max: 6, palavras: 12 },
  resumo: { campo: 'itens', min: 2, max: 7, palavras: 12 },
  conversa: { campo: 'mensagens', min: 1, max: 5, palavras: 35 },
});

// Onde um número costuma ser afirmação de dado e precisa de "origem" (não aparece no slide). Em par,
// passo, print, conversa e comando ele costuma ser exemplo ou instrução, e a origem é opcional.
// No slide livre e no desenho vale o texto que aparece (conferirHtml, em carrossel.mjs).
export const SLIDES_ORIGEM = Object.freeze({
  capa: ['rotulo', 'titulo', 'virada'],
  ideia: ['titulo', 'texto'],
  foto: ['titulo', 'texto'],
  lista: ['titulo', 'itens'],
  resumo: ['titulo', 'itens', 'extra_curta'],
  cta: ['titulo', 'texto'],
});

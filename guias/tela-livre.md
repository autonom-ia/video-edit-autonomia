# Tela livre, gravação de tela e app real

Os 9 tipos de tela do molde (`card`, `frase`, `numero`, `lista`, `passos`, `conversa`, `prompt`, `notificacao`, `cta`) são o ponto de partida. Quando a cena pede mais, você desenha a tela do jeito que ela merece. O estúdio confere o resultado, não a forma.

**A pergunta de cada cena é: o que mostra isso acontecendo?** Se a fala diz "abro o Codex", a tela mostra o Codex abrindo. Se diz "aprova as caixinhas", mostra a caixinha sendo aprovada. Prova só na fala derruba a nota do avaliador.

## Por ordem de força

1. **Gravação de tela real** do aluno fazendo a coisa. É a prova mais forte. Tipo `midia`.
2. **Tela livre redesenhada a partir da referência real** do app: o print público, a página oficial ou a própria gravação do aluno. Tipo `livre`.
3. **Tela do molde**, quando um cartão, uma lista ou uma conversa bastam.

Use quantas telas livres a cena pedir, no vídeo inteiro se precisar. O limite é o avaliador (8,5) e a verdade, não o número de telas.

## Pesquisar a referência antes de desenhar

Quando a fala cita um app, um site ou uma ação na tela:
- procure como ele é de verdade: site oficial, documentação, print público, vídeo do próprio fabricante, ou a gravação do aluno;
- anote em `apps_reais` do `cenas.json` de onde veio (`referencia`);
- redesenhe com fidelidade: a disposição, as cores, a letra parecida, os rótulos, o jeito de mexer. Uma tela genérica no lugar de um app que o aluno usa de verdade parece falsa;
- o conteúdo dentro da tela continua inventado por nós e verdadeiro no sentido: nada de cliente real, número sem prova, resultado ou depoimento.

## App real (`apps_reais`)

App que o aluno **usa de verdade e cita na fala** aparece como é: nome, logo, cores, desenho. Declare no topo do `cenas.json`:

```json
"apps_reais": [
  { "nome": "Codex", "referencia": "https://openai.com/codex e a gravação de tela do aluno", "porque": "o aluno usa o Codex e cita na fala" }
]
```

- A checagem de marca libera o nome e as cores daquele app (e do grupo dele: Codex libera OpenAI e ChatGPT) só neste vídeo.
- As `marcas_proibidas` do próprio aluno continuam valendo, mesmo que o app esteja na lista.
- Logo real só do site oficial ou da Wikimedia, salvo em `projetos/<P>/midia/`.
- Continua proibido: imitar a marca ou o visual de outro criador, e usar app que o aluno não usa só para enfeitar.
- O app precisa aparecer na fala. Se o aluno chamou de outro jeito ("o chat", "a IA"), ponha as palavras dele em `citado_como`. Sem isso, o `telas` reprova.

## Gravação de tela (`midia`)

O aluno pode ter gravado a tela do computador ou do celular fazendo o que fala. Pergunte uma vez (F-01e). Com o arquivo em mãos:

```
./estudio midia --projeto P --arquivo "<caminho do arquivo>" --nome codex-instalando --de 1196 --ate 1400 --velocidade 40 --corte 0,0,1600,1000
```

- `--de` e `--ate`: o trecho, em segundos do arquivo original.
- `--velocidade`: acelera (timelapse). 1 é normal; até 120.
- `--corte x,y,largura,altura`: recorta um pedaço da tela, em pixels do original. Use para dar zoom no que importa (a caixa de texto, o botão).
- Imagem (print, logo, foto): `./estudio midia --projeto P --arquivo print.png --nome print-site`. Ela é só copiada.

O comando grava `midia/<nome>.mp4` (sem som) e um quadro `midia/<nome>.jpg`. Na tabela:

```json
{ "id": "t05", "tipo": "midia", "campos": { "arquivo": "midia/codex-instalando.mp4", "descricao": "Gravação real do Codex instalando, acelerada", "encaixe": "conter" }, "entra": 10.65, "sai": 13.9 }
```

- A mídia ocupa a faixa de ponta a ponta (a tela toda na faixa 0 e 100) e faz uma aproximação lenta sozinha.
- `encaixe`: `cobrir` enche o espaço e corta as bordas; `conter` mostra tudo.
- Até 8 s no ar.
- **Confira cada quadro da gravação antes de usar**: senha, chave, e-mail, nome de cliente, caminho de pasta com nome da pessoa, notificação pessoal. Corte o trecho ou recorte com `--corte`. Nada disso pode ir ao ar.

## Tela livre (`livre`)

Um arquivo HTML em `projetos/<P>/telas-livres/<id>.html`, com três partes: o estilo, o desenho e a animação.

```html
<style>
#tela-t02 .janela { position: absolute; left: 70px; top: 280px; width: 940px; height: 600px; border-radius: 28px; background: #1d1d1f; }
#tela-t02 .frase { font: 500 38px/1.3 var(--fonte-leitura); color: #fff; }
</style>
<div class="janela"><span class="frase">instale o estúdio com este link</span></div>
<script>
window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['t02'] = function (tl, ctx) {
  var letras = SplitText.create(ctx.sel + ' .frase', { type: 'chars' });
  tl.fromTo(ctx.sel + ' .janela', { rotationX: 28, y: 120, opacity: 0 }, { rotationX: 0, y: 0, opacity: 1, duration: 0.7, ease: 'expo.out' }, ctx.entrada);
  tl.set(letras.chars, { opacity: 0 }, 0);
  tl.to(letras.chars, { opacity: 1, duration: 0.01, stagger: 0.035 }, ctx.entrada + 0.45);
};
</script>
```

Na tabela:

```json
{ "id": "t02", "tipo": "livre", "campos": { "arquivo": "telas-livres/t02.html", "descricao": "A janela do Codex chega e a frase é digitada", "entrada": "propria" }, "entra": 5.71, "sai": 7.69 }
```

**O que você recebe:**
- o quadro inteiro, 1080 x 1920. Posicione tudo com `position: absolute`;
- as cores e as letras da marca como variáveis: `var(--principal)`, `var(--destaque)`, `var(--papel)`, `var(--tinta)`, `var(--fundo)`, `var(--fonte-titulo)`, `var(--fonte-leitura)`, `var(--peso-titulo)`;
- o GSAP inteiro, com os plugins `SplitText`, `MorphSVGPlugin`, `DrawSVGPlugin`, `MotionPathPlugin`, `Flip`, `CustomEase`, `CustomBounce`, `CustomWiggle`, `TextPlugin`, `ScrambleTextPlugin`, `EasePack`, `Physics2DPlugin` e `PhysicsPropsPlugin`. Basta citar o nome no arquivo, e o `montar` traz o plugin;
- 3D de CSS (`perspective`, `rotationX`, `rotationY`), SVG, gradientes, máscaras, filtros;
- imagens e vídeos da pasta `midia` do projeto, pelo endereço `assets/midia/<nome>`.

**A função de animação** recebe a linha do tempo do vídeo (`tl`) e `ctx` com `sel` (o seletor da tela), `el`, `entrada` (quando a tela começa a entrar), `entra`, `sai` e `duracao`. Ponha cada movimento em `tl`, no tempo absoluto (`ctx.entrada + 0.4`).

**`entrada`:**
- `padrao`: o estúdio faz a chegada (de 94%, com leve desfoque) e a saída. Você anima o que acontece dentro.
- `propria`: a sua animação faz a chegada e a saída. Termine a saída até `ctx.sai + 0.35`.

**O que o estúdio confere (e reprova):**
- arquivo dentro da pasta do projeto;
- CSS começando sempre por `#tela-<id>`, para não vazar para o resto do vídeo;
- nada que mude a cada montagem: `Math.random`, `Date`, `setTimeout`, `setInterval`, `requestAnimationFrame`, repetição infinita (`repeat: -1`);
- nada da internet na hora de montar (`http://`, `https://`, `fetch`). Baixe antes, ponha em `midia`;
- sem `data-start` dentro da tela (o tempo vem de `entra` e `sai`);
- até 8 s no ar;
- `descricao`: uma frase sobre o que a tela mostra. Vai para o avaliador.

**O que você confere olhando os quadros** (o `telas` fotografa no meio da animação, e o `quadros` mostra o vídeo):
- texto importante dentro da zona segura (y de 250 a 1500, 60 px da borda esquerda, 230 da direita);
- letra legível no celular: título a partir de uns 60 px, texto a partir de uns 34 px;
- contraste: texto claro sobre fundo escuro ou o contrário, nunca meio-termo;
- de quem é a tela: quando ela passa de uma pessoa para outra (do seu celular para o do cliente), um rótulo curto diz isso ("No celular do cliente"). Quem assiste sem som não adivinha;
- nada parado mais de 2 s;
- legenda e rosto livres. A legenda fica por cima da tela: deixe espaço onde ela passa (na tela cheia, de y 1424 a 1500; veja `guias/regras-de-producao.md`, regra 39);
- som em cada movimento: o estúdio põe um som na entrada da tela. Para cada batida dentro dela (clique, digitação, notificação), ponha um efeito em `sons` da cena.

## 3D de verdade, cenário atrás da pessoa e objeto na mão

Cinco coisas que a tela livre também faz. Use quando a fala pede: um objeto que a pessoa "segura", um lugar que muda, uma coisa que gira de verdade, um objeto que passa por trás dos dedos, um objeto que se comporta como se estivesse na mão (rasga, pende, cai, gira com o gesto).

### Objeto 3D (three.js)

Cite `THREE` no arquivo e o `montar` traz o three.js 0.187 (com `RoundedBoxGeometry` e `RoomEnvironment`), sem internet. O 3D não anima sozinho: a cena é desenhada de novo em cada quadro, dentro de `ctx.desenhar`.

```html
<style>#tela-t04 canvas { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; }</style>
<canvas width="1080" height="1920"></canvas>
<script>
window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['t04'] = function (tl, ctx) {
  var r = new THREE.WebGLRenderer({ canvas: ctx.el.querySelector('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(1080, 1920, false);
  var cena = new THREE.Scene();
  cena.environment = new THREE.PMREMGenerator(r).fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  var cam = new THREE.PerspectiveCamera(28, 1080 / 1920, 0.1, 100);
  cam.position.set(0, 0, 14);
  var cubo = new THREE.Mesh(new THREE.RoundedBoxGeometry(2, 2, 2, 4, 0.2), new THREE.MeshStandardMaterial({ color: 0xe8622c }));
  cena.add(cubo);
  var estado = { giro: 0 };
  tl.to(estado, { giro: Math.PI, duration: 1, ease: 'expo.inOut' }, ctx.entrada + 0.5);
  ctx.desenhar(function (t) {
    cubo.rotation.y = estado.giro;
    r.render(cena, cam);
  });
};
</script>
```

- Anime números num objeto comum (`estado`) com o `tl`, e só copie para o 3D dentro de `ctx.desenhar`. Quando ele roda, a linha do tempo já está no quadro `t`.
- Tudo sai de `t` e do `estado`: nada de contar quadros nem guardar o "último" valor numa variável. O vídeo pode ser montado em qualquer ordem de quadros.
- `preserveDrawingBuffer: true` e `setPixelRatio(1)` sempre, senão o quadro sai em branco ou com o tamanho errado.
- Câmera em pixels da tela, quando o objeto tem de cair num lugar exato (na mão, num ponto do rosto): `new THREE.OrthographicCamera(0, 1080, 0, -1920, -3000, 3000)` e `objeto.position.set(x, -y, 0)`. A escala do objeto passa a ser em pixels.
- Objeto bom é feito de formas simples (caixa de canto redondo, cilindro, cone) com material de metal ou plástico e a luz do `RoomEnvironment`. Carro, casa, cubo, moeda e bola de papel saem assim.
- Cada tela com three.js abre um desenho 3D no navegador, e ele aguenta uns 16 ao mesmo tempo. Passou de 8 telas com 3D no vídeo, junte objetos de cenas seguidas numa tela só.

### Cenário atrás da pessoa (`"camada": "atras"`)

Com `"camada": "atras"` nos `campos`, a tela fica entre o vídeo e a pessoa recortada: a pessoa continua na frente, e o lugar atrás dela muda (uma oficina, uma parede de carnês, uma clínica, um estúdio escuro).

```json
{ "id": "t02", "tipo": "livre", "campos": { "arquivo": "telas-livres/t02.html", "descricao": "Uma parede de carnês entra atrás da pessoa", "entrada": "propria", "camada": "atras" }, "entra": 3.2, "sai": 7.8 }
```

- Só com o rosto cheio (faixa 0). O id da tela não pode ser o de uma cena.
- Não divide o trecho com uma cena que tem efeito (`efeito` no `cenas.json`): o efeito mexe no vídeo da pessoa, e o recorte da tela por cima desfaria o efeito ou mostraria a pessoa duas vezes. A tabela reprova; mude o tempo da tela ou tire o efeito.
- Rode `./estudio recortar --projeto P` antes do `montar`: ele recorta a pessoa do quadro em que a tela aparece até ela sumir (ou até o último quadro do take, se a tela fica no ar até o fim; vale o fim da imagem, mesmo quando o som do take dura um pouco mais). Sem isso, o `montar` reprova com `RECORTE_FALTANDO`.
- Use `"entrada": "propria"` e faça a chegada que o lugar pede: varrer de um lado, acender, cair. O cenário cobre a tela inteira (1080 x 1920); o que ficar transparente mostra o cômodo de verdade.
- Fica dentro do zoom, junto com a pessoa: quando o rosto cresce, o cenário cresce junto. Por isso `ctx.naTela`, `ctx.maoEm` e `ctx.seguirMao` já devolvem a posição na moldura da tela, sem o zoom contado duas vezes: o ponto da mão cai no mesmo lugar na frente e atrás. Atrás, o que você desenha cresce com o zoom, como o resto do cenário (o tamanho, e também `dx` e `dy` do `seguirMao`). E fica atrás da pessoa: um objeto na palma some atrás da mão. Objeto que a pessoa segura vai na camada da frente, ou com `"mao_na_frente"` (abaixo), quando os dedos dela passam na frente dele.
- Pode ser imagem da pasta `midia`, HTML e CSS, SVG ou three.js.

### Objeto que segue a mão (`"maos": true`)

Com `"maos": true` nos `campos`, a tela recebe onde estão as mãos em cada quadro. Rode `./estudio maos --projeto P` antes do `montar`. Ele mede as mãos em cada quadro do tempo da tela (leva cerca de 1 minuto para cada 5 s de tela) e avisa `MAO_POUCO_VISTA` quando a mão quase não aparece.

- `ctx.maoEm(t, qual, segurar)` devolve a mão no tempo `t`, em pixels da moldura da tela (1080 x 1920): `{ x, y, tamanho, angulo, pontos }`. `x` e `y` são o meio da palma; `tamanho` é do pulso à base do dedo médio, em pixels; `angulo` é para onde os dedos apontam (0 é para cima). `pontos` são os 21 pontos do MediaPipe: 0 é o pulso; 4, 8, 12, 16 e 20 são as pontas dos dedos; 9 é a base do dedo médio.
  - `qual`: `'maior'` (a mais perto da câmera, o padrão), `'esquerda'` ou `'direita'` (da tela). As duas mãos são seguidas juntas, de quadro em quadro: com as duas no quadro, a da esquerda da tela é a `esquerda`; com uma só, ela fica com a mão que estava perto dela. `'maior'` é a maior no primeiro quadro com mão, e depois é sempre essa mesma. Quando a mão seguida some (a palma virada para cima, como bandeja, é a que o detector mais perde), a outra mão não toma o lugar dela, mesmo que a outra tenha aparecido sozinha primeiro: `esquerda` e `direita` nunca viram a mesma mão, e o objeto não pula de mão. Se a mão seguida volta longe de onde sumiu, ela só é aceita depois de alguns quadros seguidos no mesmo lugar (um borrão de um quadro não leva o objeto).
  - Sem a mão por mais de 0,2 s, devolve `null`. Com `segurar` igual a `true`, devolve onde ela foi vista por último.
  - Para o objeto assentar na palma, use os `pontos` em vez do `x, y`: o meio da palma é a média do pulso (0) com as juntas da base dos dedos (5, 9, 13 e 17), e a largura da mão é a distância entre 5 e 17. O `tamanho` encolhe quando a mão fica de lado e não serve de escala.
  - Use dentro de `ctx.desenhar`: ali o zoom, a câmera e o movimento da própria tela no momento já estão na conta (vale para `ctx.naTela` também). Fora dele, a conta sai com o estado da hora em que a função da tela roda, que não é o do quadro.
- `ctx.seguirMao('.selo', { ponto: 8, dy: -60, girar: true, escala: true })` prende um elemento de HTML à mão: o meio dele vai para a palma (ou para o ponto pedido, um número de 0 a 20; qualquer outro valor vale a palma). Sem a mão no quadro, ele fica onde ela foi vista por último (ou onde ela vai aparecer). Sem nenhuma mão medida no trecho da tela, ele fica onde o CSS pôs: confira nos quadros.
  - Funciona com `"entrada": "padrao"` também: o estúdio desconta a chegada (de 94%, 26 px abaixo) e a saída da tela, e o elemento fica na mão. Só o tamanho dele acompanha a chegada.
- O efeito tem que cair no instante do gesto, não numa janela de tempo. Antes de montar, tenha o instante de cada gesto: peça ao aluno os segundos de cada um ou meça (pico do som para palma e estalo; maior velocidade da mão para rasgo e puxão). Depois confira cada gesto numa tira de quadros densa, de 10 por segundo.
- `ctx.maos` traz os quadros crus, no tempo do vídeo, para achar quando a mão aparece ou fecha.
- Confira nos quadros. A mão borrada (gesto rápido com pouca luz) ou fora do vídeo deixa o objeto parado. O conserto é ajustar o tempo da tela para o trecho em que a mão aparece, não inventar a posição.

### Objeto atrás da mão (`"mao_na_frente"`)

Com `"mao_na_frente"` nos `campos`, o objeto da tela cobre o corpo da pessoa e passa por trás dos dedos dela: a conta que ela segura pelos punhos, o cubo apoiado na palma, a cordinha presa entre os dedos.

```json
{ "id": "t03", "tipo": "livre", "campos": { "arquivo": "telas-livres/t03.html", "descricao": "A conta presa nos punhos, atrás dos dedos", "entrada": "propria", "mao_na_frente": "ambas" }, "entra": 2.1, "sai": 7.4 }
```

- O valor diz qual mão fica na frente: `"ambas"`, `"maior"`, `"esquerda"` ou `"direita"` (da tela). `"maior"`, `"esquerda"` e `"direita"` seguem a mesma mão do `ctx.maoEm`. A outra mão fica atrás do objeto, como o corpo. Na dúvida, `"ambas"`: num objeto seguro na frente do corpo, toda mão que passa por cima dele está na frente.
- `"ambas"` vale só para a máscara. O `ctx.maoEm` e o `ctx.seguirMao` aceitam `'maior'`, `'esquerda'` ou `'direita'`; qualquer outro valor, `"ambas"` também, vira `'maior'` sem aviso. Com `"ambas"`, prenda o objeto pedindo a mão pelo nome (`ctx.maoEm(t, 'esquerda')` e `ctx.maoEm(t, 'direita')`), não com `ctx.maoNaFrente`.
- A tela vai para trás da pessoa (vale tudo de "Cenário atrás da pessoa": rosto cheio, sem efeito no mesmo trecho, posição pela moldura da tela) e recebe as mãos (como `"maos": true`). Não precisa escrever `"camada"` nem `"maos"`.
- Rode `./estudio recortar --projeto P` e depois `./estudio maos --projeto P`. O `maos` mede as mãos e grava o vídeo só da mão: o recorte da pessoa vezes a máscara da mão, desenhada pelos 21 pontos (dedos, palma e o começo do punho) e com a borda encostada na borda da imagem. Nada de regra de cor de pele: a forma vem dos pontos, e a borda só segue onde a imagem muda de claro para escuro. Sem o recorte, ele guarda a medida, grava o vídeo das telas que já têm recorte e reprova com `MAO_NA_FRENTE_SEM_RECORTE` (rode o `recortar` e o `maos` de novo). Mudou o recorte, a mão escolhida ou o take: o `montar` reprova com `MAOS_FALTANDO`, e o `maos` refaz só o que mudou (uns 20 s por tela, se a medida já estava em dia).
- Junto com um cenário (`"camada": "atras"`) no mesmo trecho, a ordem fica: o vídeo, o cenário, a pessoa inteira, o objeto e, por cima, a mão. O objeto cobre o corpo também na frente do cenário. Duas telas com `"mao_na_frente"` no mesmo trecho: os dois objetos ficam embaixo das duas mãos.
- O vídeo da mão se chama `recorte/<id>-mao.webm`: nenhuma cena ou tela pode ter o id `<id da tela>-mao`.
- Desenhe o objeto do tamanho que ele tem: o que ficar fora da mão cobre a camiseta, e o que ficar debaixo dos dedos some atrás deles. `ctx.maoNaFrente` diz qual mão está na frente.
- O antebraço fica atrás do objeto (a máscara pega só até o começo do punho). Objeto que desce pelo braço (o papel que cai por trás do braço inteiro) pede outra solução.
- Confira numa tira de quadros densa, de 10 por segundo, olhando a borda dos dedos: fio da camiseta em volta do dedo, dedo cortado, ou a mão que some de repente quando o detector a perde (ela some em 0,1 s, depois dos 0,2 s em que a mão fica parada no último lugar). Mão borrada ou fora do vídeo passa para trás do objeto: ajuste o tempo da tela para o trecho em que a mão aparece.

### Objeto preso na mão (`ctx.prender`, `ctx.papel`, `ctx.corda`, `ctx.sombraNaMao`)

Para o objeto se comportar como se estivesse na mão: a conta que rasga e fica pendurada, o cubo que gira no sentido do empurrão e fica apoiado na palma, a cordinha que passa entre os dedos e desce com a mão. Vale em toda tela com as mãos medidas (`"maos": true` ou `"mao_na_frente"`). Com `"mao_na_frente"`, os dedos ficam na frente do objeto, e é isso que faz ele parecer seguro. Tela que chama uma dessas funções sem pedir as mãos reprova na conferência do `cenas.json`, com o caminho: ponha `"maos": true` e rode `./estudio maos`.

- `ctx.prender({ qual, ponto })` prende o objeto a um ponto da mão. `ponto`: `'palma'` (o padrão, o meio da palma), `'pinca'` ou `'pinça'` (entre a ponta do polegar e a do indicador: onde a mão segura papel e corda) ou um número de 0 a 20. Qualquer outro valor vale a palma. `qual` é como no `ctx.maoEm`.
  - `.em(t)` devolve `{ x, y, rad, angulo, vx, vy, vrad, velocidade, largura, visivel }`: a posição (na mesma moldura do `ctx.maoEm`), o giro da mão (`rad` em radianos, `angulo` em graus, 0 com os dedos para cima, positivo no sentido horário), a velocidade (px/s e rad/s) e a largura da mão. Sem a mão no quadro, fica onde ela foi vista por último, parado (`visivel: false`).
  - `.balanco(t, { comprimento, amortece, firme, de, inicio })` é o giro de algo pendurado no ponto: a mão que acelera para a direita deixa a ponta para trás, e ele volta ao repouso aos poucos. Use direto no `rotate()`. `firme` (0 a 1) é quanto os dedos seguram: corda solta 0, papel na pinça uns 0,6.
  - `.soltar(t, tSolta, { final, balanco, lado, giro, rad0 })`: o objeto solto continua com o embalo da mão e cai. Papel (o padrão): cai devagar (`final` 1500 px/s) balançando de lado. Objeto pesado: `{ final: 6000, balanco: 0, giro: 0 }`.
  - `.giro(t, gestos, { passo })`: em cada gesto, um quarto de volta para o lado em que a mão foi (`passo`, em radianos, muda o tanto; o lado continua vindo da mão). Positivo é a frente indo para a direita: no three.js, `objeto.rotation.y = ...giro(t, gestos)`; num desenho 2D, o `rotate()` de uma roda que rola para aquele lado. Prenda na mão que empurra, não na que segura: `ctx.prender({ qual: 'esquerda', ponto: 8 }).giro(t, [21.35, 23.13])`. Mão parada no gesto não diz o lado: passe `{ t, sentido: 1 }` ou `-1`.
- `ctx.papel({ largura, altura, rasga, solta })` é o papel preso pela pinça das duas mãos: inteiro, pende entre elas; no gesto (`rasga`), rasga de cima para baixo, com fiapos; cada metade fica pendurada na sua mão e balança; em `solta`, as mãos abrem e as duas caem balançando, para fora do quadro. `solta` antes de `rasga` vale `rasga` (rasga e cai na mesma hora). Desenhe o papel inteiro num canvas do tamanho dele (`folha`) e chame `conta.desenhar(g, t, folha)` dentro do `ctx.desenhar`: ele recorta as metades, faz a borda rasgada e a sombra do papel na roupa. O canvas `g` precisa ter 1080 x 1920, no canto de cima da tela (como o do exemplo abaixo). `conta.em(t)` diz o estado (inteiro, até onde rasgou, a pose de cada metade).
  - Com só uma mão medida no trecho (a outra ficou fora do quadro), a ponta que falta acompanha a mão que existe, do lado dela, e o papel rasga pela hora. Sem nenhuma mão medida, ele fica parado no meio do quadro. O vídeo não quebra, mas o papel não parece seguro: `conta.completou` fica `true`. Ajuste o tempo da tela para o trecho em que as duas mãos aparecem.
- `ctx.corda({ qual, rabo, pega, desce })` é a corda que passa pela pinça: entra na mão por cima e sai por baixo, com `rabo` px pendurados do outro lado, balançando com a mão. Antes de `pega` (a mão fecha), ela desce do alto em `desce` segundos até onde a mão vai fechar. `corda.desenhar(g, t, { grossura, cor })` desenha e devolve `{ pontos, pinca, ponta }` (a `ponta` é onde vai um pingente).
- Crie `ctx.prender`, `ctx.papel` e `ctx.corda` uma vez, no começo da função da tela, e use o resultado dentro do `ctx.desenhar` (como no exemplo abaixo). As contas de cada mão ficam guardadas na tela, então chamar de novo não refaz o balanço, mas criar fora do desenho é mais leve e fica mais fácil de ler.
- `ctx.sombraNaMao(t, { qual, x, y, raio, forca })` desenha a sombra de contato embaixo do objeto (no `x, y` do pé dele), numa camada por cima da mão, só na pele: a palma escurece embaixo do cubo, a roupa não. Ela acompanha a opacidade da tela: na chegada e na saída padrão, some junto com o objeto.

```html
<script>
window.__telaLivre = window.__telaLivre || {};
window.__telaLivre['t03'] = function (tl, ctx) {
  var g = ctx.el.querySelector('canvas').getContext('2d');
  var folha = document.createElement('canvas'); folha.width = 520; folha.height = 600;
  var conta = ctx.papel({ largura: 520, altura: 600, rasga: 4.45, solta: 7.83 });
  ctx.desenhar(function (t) {
    g.clearRect(0, 0, 1080, 1920);
    pintarAConta(folha.getContext('2d'));   // a sua conta inteira, em 520 x 600
    conta.desenhar(g, t, folha);
  });
};
</script>
```

Regras que vieram do Reel "Franquia em 5 segundos" (cada uma foi um erro reprovado):

- **Papel que some debaixo da mão parece apagar a conta.** Prenda o papel na `'pinca'`, pela borda de cima, com o texto embaixo da mão. O pedaço que fica pendurado fica à vista, embaixo da mão; quando cai, cai para fora do quadro, nunca some atrás dos dedos.
- **Corda nas costas da mão não parece segura.** A corda passa pela `'pinca'`, entre o polegar e o indicador, com `"mao_na_frente"`: os dedos cobrem o pedaço de dentro da mão, o resto entra por cima e sai por baixo. Nunca desenhe a corda por cima da mão nem presa na palma.
- **Cubo girando contra o gesto parece errado.** O giro sai do `.giro(t, gestos)`, medido na mão que empurra, no instante do gesto. Confira numa tira de 10 quadros por segundo que a face da frente sai para o lado em que a mão foi.
- O objeto apoiado na palma fica com a base no ponto da palma e a sombra de contato embaixo (`ctx.sombraNaMao`), sem flutuar acima dela.
- O instante de cada gesto (`rasga`, `solta`, `pega`, os toques) vem do aluno ou é medido, como em "Objeto que segue a mão".

## Repertório (do método bolo de camadas, do Cauhi)

Cada efeito precisa de uma função. Use os que a cena pede:

- **Texto que se mexe:** letras ou palavras entram uma a uma, com ~0,1 s entre elas, com peso e direção. A palavra de ênfase ganha cor ou escala (`SplitText`).
- **Forma virando outra:** em vez de um cartão novo surgir do nada, a forma que está na tela vira a próxima. Círculo vira estrela, barra vira curva, etiqueta vira quadro (`MorphSVGPlugin`, `Flip`).
- **Câmera em movimento:** aproximação lenta, panorâmica entre elementos, leve balanço contínuo para nada ficar parado.
- **3D:** cartão que gira no eixo, camadas em perspectiva, uma janela que se levanta (`rotationX`, `rotationY`, `perspective`).
- **Chegadas suaves:** rápido no início e assentando devagar, em 0,5 a 0,7 s, saindo de leve desfoque e de 94% do tamanho. Mola exagerada só se o nicho pedir energia.
- **Rastro:** o que viaja pela tela deixa um rastro curto; marca clara sobre fundo escuro pode ter brilho leve (`MotionPathPlugin`).
- **Desenho que se traça:** linha, seta ou gráfico que se desenha na palavra (`DrawSVGPlugin`).
- **Digitação real:** texto que se digita na caixa do app, com som de teclado só durante a digitação e só se a pessoa não estiver falando o texto.

## Princípios de movimento (a régua para conferir)

A primeira lista vem dos 12 princípios de animação da Disney (livro *The Illusion of Life*, 1981), adaptados para vídeo; o último item dela vem da prática de edição. A segunda vem de leis de usabilidade. Nada aqui passa por cima das regras de `guias/regras-de-producao.md`. São para conferir a tela nos quadros, não uma lista para encher a tela de efeito.

- **Antecipação:** antes de um movimento grande, um recuo curto (~0,1 s) para o lado oposto. O cartão desce 8 px antes de subir.
- **Peso no impacto:** o que cai ou bate amassa uns 5% e volta. Só em forma (botão, selo, bola); nunca em texto nem no rosto.
- **Uma coisa por vez:** só um elemento faz o movimento principal de cada vez (entrar, sair, crescer ou atravessar a tela). Um título com letras entrando uma a uma conta como um elemento. O resto segue com movimento leve (deslizar até 10 px, brilho, escala até 1,02) e nunca fica parado mais de 2 s (regra 33). O olho segue o que se mexe.
- **Continua depois de parar:** o que vem junto (sombra, etiqueta, ícone) chega 0,05 a 0,1 s depois do principal (`stagger`).
- **Acelera e desacelera:** nunca velocidade constante (`ease: 'none'`), a não ser em contador ou rolagem mecânica.
- **Arcos:** o que viaja longe faz curva, não linha reta (`MotionPathPlugin`).
- **Ação secundária:** um detalhe pequeno reforça a ação principal (o check pisca quando a linha é riscada).
- **Tempo:** coisa pequena de interface (botão, ícone, check) em 0,2 a 0,35 s; cartão e tela inteira em 0,5 a 0,7 s. Mais de 1 s só em revelação de propósito.
- **Exagero com sentido:** só no momento-chave (a palavra de ênfase, o erro na tela), uma vez por cena. Exagero é de movimento (velocidade, recuo, amassado), não de tamanho: o zoom continua no máximo 1,1x com cartão na tela (regra 34).
- **Volume:** uma rotação leve (`rotationY` de 8 a 15 graus) dá profundidade a cartão e aparelho.
- **Quanto mais repete, menos anima:** o terceiro cartão do mesmo tipo entra mais simples que o primeiro. O que aparece o tempo todo (legenda, série) não pula.

Quando a tela imita um app:

- **Alvo grande:** botão e campo com pelo menos 120 px de altura no quadro de 1080 px de largura (os 44 pt mínimos de toque da Apple, num celular de 390 pt de largura) e texto de 34 px ou mais. No celular de quem assiste, botão pequeno não se lê.
- **Poucas opções:** em menu, abas ou botões de app, até 4 opções por vez. Vem da lei de Hick (mais opções, decisão mais lenta) somada ao limite de uns 4 blocos do item abaixo; é escolha do estúdio, não número da lei. Mais que isso, divida em duas telas ou agrupe. Não vale para as telas prontas do kit (`passos` de 2 a 5, `checklist` e `serie`), que têm limite próprio.
- **Blocos de até 4:** a memória curta segura uns 4 blocos (os "7" de Miller, de 1956, são estimativa antiga). Número longo aparece separado: `11 9876-5432`, nunca `11987654321`.
- **Resposta em até 0,4 s:** depois de um clique mostrado na tela, algo reage em até 0,4 s. Clique sem resposta parece app travado.
- **Parecido com o que a pessoa conhece:** padrões de app comum, sem inventar interface. Vale junto com a seção "App real" acima.

Estilos por nicho, com imagens e movimentos de cada profissão: `guias/nichos/`. As cores e as letras continuam as da marca do aluno; o nicho dá o repertório.

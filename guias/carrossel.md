# Carrossel

Como escrever, desenhar e conferir um carrossel. Veio de uma peça real que passou por 4 versões até levar 9 de um avaliador independente: o que está aqui é o que fez a nota subir. O Instagram ainda não mediu nada disso no perfil do aluno, então trate como bom ponto de partida e aprenda com os números dele.

## 1. É carrossel mesmo?

| A ideia é | Formato |
|---|---|
| Lista, passo a passo, antes e depois, frases para copiar: algo que a pessoa quer reler | Carrossel |
| Tem rosto, movimento ou um resultado que precisa ser visto acontecendo | Reel |
| Uma frase só | Nenhum dos dois: vira a capa de um carrossel maior ou o gancho de um Reel |

O aluno pediu carrossel, mas a ideia pede Reel? Diga em uma frase e faça o que ele escolher.

## 2. O texto

Escreva pela vida de quem lê, com as regras de verdade do estúdio (`CLAUDE.md`, seção 8) e `guias/naturalidade.md`.

1. **A capa decide.** Título de até 6 palavras, lido no tamanho do perfil, e uma linha de baixo com a virada. Use as fórmulas de `guias/ganchos.md` (a parte "Na tela"). Escreva 5 capas ou mais, de fórmulas diferentes, e leve as 3 melhores.
   - Capa boa é a frase que a pessoa já ouviu ou pensou. Na peça de referência, uma frase de cliente entre aspas, com "não responda" logo abaixo, venceu os títulos de dica.
   - Para escolher entre as suas, olhe cada uma no tamanho do perfil por 2 segundos: fica a que diz uma coisa só, que aquela pessoa já viveu, e deixa uma pergunta aberta.
   - **Capa sem foto pede um desenho.** Um objeto da vida daquela pessoa, feito com HTML e CSS (`desenho`, na seção 3): a agenda vazia, o recibo, a etiqueta de preço. Só letra num fundo liso parece aviso.
   - A versão com a foto do dono do perfil e um print de prova levou 9,0; a mesma peça só com texto, 8,7.
2. **O slide 2 é uma segunda capa.** Quem passou direto pode ver o post de novo já aberto nele. Ele precisa funcionar sozinho: um dado forte, o erro, a consequência. Nunca "antes de começar" nem "neste post".
3. **Uma ideia por slide.** Título de até 10 palavras e, no máximo, 35 de texto. Virou parágrafo? São dois slides.
4. **De 5 a 10 slides.** Se um slide sai e ninguém sente falta, ele sai.
5. **O resumo viaja sozinho.** É o slide que a pessoa salva e manda para alguém. O título dele se entende sem o resto ("Cliente travou? Responde assim.", e não "Resumo"). Situação que não tem frase, como o cliente que some, também entra.
6. **Um pedido só, no último slide.** O mesmo da legenda. Salvar costuma ser o pedido natural de uma lista. "Comente PALAVRA" só se o aluno tem o que mandar, pronto.
7. **Número real e redondo, com a origem no campo `origem`.** Ela não aparece no slide: vai para o avaliador. Sem prova, sem número. Contagem da própria peça ("4 respostas") também leva origem: "contagem dos slides". Conta para explicar ("custa R$ 40, vende por R$ 100") é exemplo: escreva "Exemplo" em todos os slides que usam a conta, não só no primeiro (no `rotulo` ou ao lado dela), e "conta de exemplo" na `origem`.
8. **Exemplo serve para todo mundo da capa.** Pense em 3 pessoas diferentes desse público e refaça o caminho com cada uma: "as horas que o cliente paga" não quer dizer nada para quem vende bolo. O exemplo concreto fica no slide, não só na legenda. Se a capa fala com dois públicos, a frase de exemplo tem de caber nos dois.
9. **A resposta que você sugere não pode repetir o erro que critica.** Se o slide condena "qualquer coisa me chama", a resposta boa termina com data ou pergunta.

### Se o carrossel ensina um pedido para a IA

- **Teste antes, com um exemplo inventado**, numa conversa nova, sem nada do briefing: quem lê não tem isso. Se a resposta não presta, melhore o pedido. Mostre no slide seguinte o que voltou de verdade.
- O título do slide diz que aquilo é para a IA ("Pede a resposta para a IA."). Sem isso, a pessoa não entende onde usar.
- O pedido vai **inteiro na legenda**, igual ao do slide: ninguém copia texto de imagem. O estúdio confere. A legenda diz onde colar.
- Avise para apagar nome, CPF, telefone e dado de saúde antes de colar uma conversa.

### A legenda

Siga `guias/postagem.md`, "A legenda do post". No carrossel, ela mora em `carrossel.json`, no campo `legenda`, e o estúdio grava o `postagem.txt`. Se ela cita um slide pelo número ("no slide 7"), confira depois de qualquer mudança de ordem.

## 3. O arquivo `carrossel.json`

Comece por um molde de `modelos/carrossel/` ou por um carrossel que o aluno já aprovou. Molde é ponto de partida: misture tipos, tire e ponha slides. Um exemplo completo está em `kit/esquemas/exemplos/carrossel.json`.

| Molde | Serve para |
|---|---|
| `nao-responda-isso` | Frases que o público ouve e a resposta melhor para cada uma |
| `passo-a-passo` | Fazer uma coisa do começo ao fim |
| `lista-para-salvar` | Erros, cuidados, ideias, o que conferir antes de |

No topo: `versao` (1), `tema`, `molde` (opcional), `apps_reais` (apps que o aluno usa e os slides citam, com `nome` e `porque`), `legenda` e `slides`.

**Temas:** `claro`, `escuro` e `cor` (a capa e o último na cor principal, o miolo claro). As cores e as letras saem da marca do aluno, e o estúdio escolhe a cor de texto que se lê em cada fundo. Um tema só na peça inteira.

**Os tipos de slide.** Entre parênteses, o máximo de palavras. Em negrito, o que é obrigatório. Todos aceitam `rotulo` (5; na capa, 12), a linha pequena do alto, e quase todos aceitam `enfase`: um trecho exato do título que ganha o grifo. Uma ênfase por slide, só onde ajuda.

| Tipo | Campos | Quando |
|---|---|---|
| `capa` | **titulo** (12, meta 6), virada (12), aspas (true quando é fala de alguém), foto e foco, ou desenho | O primeiro |
| `ideia` | **titulo** (10), texto (35), desenho | O padrão do miolo |
| `passo` | **titulo** (10), texto (30), imagem ou desenho | Passos: o número aparece sozinho |
| `lista` | **titulo** (10), **itens** (2 a 6, 12 cada) | Coisas curtas do mesmo tipo |
| `numero` | **numero** (4), **base** (16), **origem**, texto (20) | Um dado que muda a conversa |
| `par` | **frase** (10), **nao** (14), **sim** (25), **curta** (10), rotulo_nao, rotulo_sim (3), aspas | O que evitar e o que fazer. `curta` vira a linha do resumo. `aspas: false` quando a frase não é fala |
| `conversa` | **mensagens** (1 a 5, de `eu` ou `outro`, 35 cada), titulo, nome, texto (20) | Mostrar uma troca de mensagens que se lê. Melhor que print pequeno |
| `comando` | **titulo** (10), **comando** (80), texto (20) | Texto para copiar. Vai inteiro na legenda |
| `print` | **imagem**, titulo (10), texto (20) | Prova na tela, com letra que se lê |
| `foto` | **titulo** (10), **imagem**, texto (25), foco | Um respiro com o rosto do aluno, no meio |
| `resumo` | **titulo** (10) e um destes: itens (2 a 7, 12 cada), desenho, ou nada, e ele junta os `par`. Com os `par`, aceita extra (8) e extra_curta (10) | O penúltimo |
| `cta` | **titulo** (10), palavra (1), texto (25), desenho | O último |
| `livre` | **arquivo**, **alt**, moldura, rotulo | O que nenhum tipo faz |

### Desenho e slide livre

É aqui que a peça deixa de parecer modelo pronto. Escreva um arquivo em `projetos/P/slides/<nome>.html` e use de um destes jeitos:

- **`desenho`**, dentro de um tipo pronto: o título, a moldura e a marca continuam os mesmos, e o desenho entra embaixo do texto. Na capa ele ocupa o alto, 1080 x 740. No miolo, a largura é 888, e a altura é a que sobrar.
- **`livre`** com `"moldura": true`: o miolo inteiro é seu, e a numeração, o logo e o @ aparecem sozinhos.
- **`livre`** sem moldura: os 1080 x 1350 são seus. Pode ser a capa ou o último também.

Nos três, `alt` descreve o que se vê. Número que aparece no desenho pede `origem`.

O arquivo é só o miolo: HTML, CSS e SVG, sem `<html>`, `<script>` ou internet. Dê um nome próprio para as suas classes, para não bater com as do estúdio. Imagem: `midia/<arquivo>`. As cores e as letras vêm da marca, por variáveis:

| Variável | Para quê |
|---|---|
| `--fundo`, `--caixa`, `--linha` | O fundo do slide, o fundo de um cartão e a linha fina |
| `--texto`, `--texto-2`, `--texto-3` | O texto, o texto de apoio e o mais apagado que ainda se lê, todos sobre o fundo |
| `--marcador` e `--marcador-texto` | O realce e a letra que vai em cima dele |
| `--forte` e `--forte-texto` | A cor principal e a letra que vai em cima dela |
| `--forte-letra` | A cor principal usada como letra grande, sobre o fundo |
| `--papel` e `--papel-texto` | O papel da marca (folha, recibo, cartão) e a letra que vai em cima dele |
| `--fonte-titulo`, `--peso-titulo`, `--fonte-leitura` | As letras |

Um exemplo inteiro, um recibo para o miolo:

```html
<style>
  .recibo { padding: 44px 52px; background: var(--caixa); border: 3px dashed var(--linha); border-radius: 12px; font: 600 42px/1.3 var(--fonte-leitura); color: var(--texto); }
  .recibo div { display: flex; justify-content: space-between; padding: 14px 0; border-bottom: 2px solid var(--linha); }
  .recibo .fica { margin-top: 18px; padding: 18px 24px; border: 0; background: var(--marcador); color: var(--marcador-texto); font-weight: 800; }
</style>
<div class="recibo">
  <div><span>Ingredientes</span><span>R$ 40</span></div>
  <div><span>Embalagem</span><span>R$ 8</span></div>
  <div class="fica"><span>Antes da sua hora</span><span>R$ 48</span></div>
</div>
```

Texto menor que 32 px só com `data-pequeno` na etiqueta (mínimo 24). Letra que é só enfeite, como um "?" gigante apagado no fundo, leva `data-enfeite`: ela vai para trás do resto e não entra na conferência de leitura. O desenho passa pelas mesmas conferências de leitura dos outros slides.

### Fotos e prints

- Ficam em `projetos/P/midia/` ou, se servem para outros posts, em `minha-marca/fotos/`. JPG, PNG ou WebP. Foto `.heic` do iPhone: no Mac, converta com `sips -s format jpeg <foto> --out <foto>.jpg`; no Windows, peça para o aluno abrir a foto e salvar como JPG.
- Toda imagem tem `alt`: o que ela mostra, para quem não enxerga.
- Foto do aluno: rosto claro, de perto, sem filtro. `foco` (0 a 100) sobe ou desce a foto para o rosto não ficar embaixo do título. Olhe e ajuste.
- Só gente que autorizou. Nada de foto de cliente.
- Print é prova: precisa ser lido no celular. Print de celular inteiro, em pé, reprova: fica estreito demais. Recorte até sobrar só o que importa; se ainda assim a letra ficar pequena, refaça como `conversa` ou como slide livre. Borre na própria imagem nome, telefone e tudo que identifique alguém. Compare cada valor do texto com o print: se não bater, vale o print.

## 4. Desenhar e conferir

`./estudio capas --projeto P` desenha as 3 capas lado a lado. `./estudio carrossel --projeto P` confere o texto e desenha tudo em `projetos/P/carrossel/`. Ele diminui a letra até o limite do que se lê; passou disso, reprova e diz o slide. A saída é encurtar ou dividir, nunca apertar.

Ele reprova também: texto cortado, slide vazio, número sem origem, pedido para copiar que não está na legenda, imagem pequena ou sem `alt`, pouco contraste, nome de app que não está em `apps_reais`, palavra proibida do aluno, mais de um pedido, link na legenda.

Depois, olhe você mesmo:
1. `folha.jpg`: dá para entender a história só pelos títulos? Há dois slides dizendo a mesma coisa?
2. `capa-no-perfil.png`: o título se lê neste tamanho?
3. Cada slide grande, um por um: rosto cortado, palavra sozinha na última linha, print que não se lê, frase que passou do tom.

Isso é antes do avaliador. Ele é para achar o que você não viu.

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
   - A versão com a foto do dono do perfil e um print de prova levou 9,0; a mesma peça só com texto, 8,7.
2. **O slide 2 é uma segunda capa.** Quem passou direto pode ver o post de novo já aberto nele. Ele precisa funcionar sozinho: um dado forte, o erro, a consequência. Nunca "antes de começar" nem "neste post".
3. **Uma ideia por slide.** Título de até 10 palavras e, no máximo, 35 de texto. Virou parágrafo? São dois slides.
4. **De 5 a 10 slides.** Se um slide sai e ninguém sente falta, ele sai.
5. **O resumo viaja sozinho.** É o slide que a pessoa salva e manda para alguém. O título dele se entende sem o resto ("Cliente travou? Responde assim.", e não "Resumo"). Situação que não tem frase, como o cliente que some, também entra.
6. **Um pedido só, no último slide.** O mesmo da legenda. Salvar costuma ser o pedido natural de uma lista. "Comente PALAVRA" só se o aluno tem o que mandar, pronto.
7. **Número real e redondo, com a origem no campo `origem`.** Ela não aparece no slide: vai para o avaliador. Sem prova, sem número. Contagem da própria peça ("4 respostas") também leva origem: "contagem dos slides".
8. **Exemplo serve para todo mundo da capa.** Se a capa fala com dois públicos, a frase de exemplo tem de caber nos dois.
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
| `capa` | **titulo** (12, meta 6), virada (12), aspas (true quando é fala de alguém), foto, foco | O primeiro |
| `ideia` | **titulo** (10), texto (35) | O padrão do miolo |
| `passo` | **titulo** (10), texto (30), imagem | Passos: o número aparece sozinho |
| `lista` | **titulo** (10), **itens** (2 a 6, 12 cada) | Coisas curtas do mesmo tipo |
| `numero` | **numero** (4), **base** (16), **origem**, texto (20) | Um dado que muda a conversa |
| `par` | **frase** (10), **nao** (14), **sim** (25), **curta** (10), rotulo_nao, rotulo_sim (3), aspas | O que evitar e o que fazer. `curta` vira a linha do resumo. `aspas: false` quando a frase não é fala |
| `conversa` | **mensagens** (1 a 5, de `eu` ou `outro`, 35 cada), titulo, nome, texto (20) | Mostrar uma troca de mensagens que se lê. Melhor que print pequeno |
| `comando` | **titulo** (10), **comando** (80), texto (20) | Texto para copiar. Vai inteiro na legenda |
| `print` | **imagem**, titulo (10), texto (20) | Prova na tela, com letra que se lê |
| `foto` | **titulo** (10), **imagem**, texto (25), foco | Um respiro com o rosto do aluno, no meio |
| `resumo` | **titulo** (10), itens (2 a 7, 12 cada), ou nada: ele junta os `par`. Com os `par`, aceita extra (8) e extra_curta (10) | O penúltimo |
| `cta` | **titulo** (10), palavra (1), texto (25) | O último |
| `livre` | **arquivo**, **alt** | O que nenhum tipo faz |

**Slide livre.** Quando a ideia pede outra coisa (um gráfico, uma régua, uma tela desenhada, um mapa), escreva o HTML em `projetos/P/slides/<nome>.html`: 1080x1350, só HTML e CSS, sem `<script>`, sem internet. Use as cores e as letras da marca pelas variáveis `--fundo`, `--texto`, `--texto-2`, `--caixa`, `--linha`, `--forte`, `--forte-texto`, `--marcador`, `--marcador-texto`, `--fonte-titulo` e `--fonte-leitura`. Imagem: `midia/<arquivo>`. Texto menor que 32 px só com `data-pequeno` (mínimo 24). Pode ser a capa ou o último também. O slide livre passa pelas mesmas conferências.

### Fotos e prints

- Ficam em `projetos/P/midia/` ou, se servem para outros posts, em `minha-marca/fotos/`. JPG, PNG ou WebP. Foto `.heic` do iPhone: no Mac, converta com `sips -s format jpeg <foto> --out <foto>.jpg`; no Windows, peça para o aluno abrir a foto e salvar como JPG.
- Toda imagem tem `alt`: o que ela mostra, para quem não enxerga.
- Foto do aluno: rosto claro, de perto, sem filtro. `foco` (0 a 100) sobe ou desce a foto para o rosto não ficar embaixo do título. Olhe e ajuste.
- Só gente que autorizou. Nada de foto de cliente.
- Print é prova: precisa ser lido no celular. Recorte até sobrar só o que importa; se ainda assim a letra ficar pequena, refaça como `conversa` ou como slide livre. Borre na própria imagem nome, telefone e tudo que identifique alguém. Compare cada valor do texto com o print: se não bater, vale o print.

## 4. Desenhar e conferir

`./estudio capas --projeto P` desenha as 3 capas lado a lado. `./estudio carrossel --projeto P` confere o texto e desenha tudo em `projetos/P/carrossel/`. Ele diminui a letra até o limite do que se lê; passou disso, reprova e diz o slide. A saída é encurtar ou dividir, nunca apertar.

Ele reprova também: número sem origem, pedido para copiar que não está na legenda, imagem pequena ou sem `alt`, pouco contraste, nome de app que não está em `apps_reais`, palavra proibida do aluno, mais de um pedido, link na legenda.

Depois, olhe você mesmo:
1. `folha.jpg`: dá para entender a história só pelos títulos? Há dois slides dizendo a mesma coisa?
2. `capa-no-perfil.png`: o título se lê neste tamanho?
3. Cada slide grande, um por um: rosto cortado, palavra sozinha na última linha, print que não se lê, frase que passou do tom.

Isso é antes do avaliador. Ele é para achar o que você não viu.

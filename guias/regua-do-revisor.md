# Régua do revisor

Este arquivo tem três partes:
1. o que só quem chama o avaliador lê: nota mínima, ruído e teto;
2. a régua: princípios, critérios, pesos e perguntas fixas;
3. os 4 modelos de brief, que a skill `avaliar` copia para o avaliador.

O avaliador recebe no pacote (`regua.md`) só a segunda parte, e só do tipo dele. O `pacote-revisor` corta o resto pelos títulos das seções: não mude os títulos.

## Para quem chama o avaliador

- **Quem fez não dá nota.** O avaliador é um processo novo, sem o histórico da conversa.
- **O brief não direciona.** Não diga a nota esperada, não diga qual versão é a nova, não peça para "justificar por que não mais", não sugira o problema.
- **Nota mínima para passar: 8,5.** Abaixo disso, a peça volta para correção, em até 3 rodadas.
- **Diferença de até 0,1 entre duas notas é ruído.** Não comemore nem lamente 0,1.
- **No vídeo, a boca contra a voz é barreira.** Com "BOCA CONTRA VOZ: reprova", o vídeo volta para correção como se a nota estivesse abaixo de 8,5, qualquer que seja a nota. A prévia já confere isso pela medida (`sincronia/relatorio.json`); o avaliador olha o que a medida não pega.
- **No vídeo, teto por tipo de mudança.** Mexer só em som e texto costuma parar em 8. Para passar de 8,5 é preciso mexer na imagem: o gancho, os trechos parados, o zoom. Isso não vale para o roteiro, que é só texto.
- **Peça sozinha costuma levar nota mais alta do que merece.** Na dúvida entre duas ideias, mande as duas lado a lado.
- **A referência nunca entra no pacote.** O avaliador mede contra as regras e a direção de arte, não contra o vídeo de outra pessoa.

## Princípios

- **No roteiro e no carrossel, a verdade é barreira.** Uma afirmação falsa ou um risco para o aluno reprova, qualquer que seja a nota. Ela não entra na conta, para não puxar o texto para o tom de auditor: com a verdade garantida, o que mais pesa é vender.
- **"Parece cópia?" = sim reprova**, qualquer que seja a nota.
- **Lado a lado, às cegas.** Quando houver duas versões ou duas ideias, o avaliador vê as duas como A e B, em ordem sorteada, sem saber qual é a nova.

## Nota ponderada

Cada critério leva uma nota de 0 a 10. A nota final é a soma de (nota × peso) dividida pela soma dos pesos (10), com uma casa decimal.

### Régua de roteiro (tipo `roteiro`)

**Barreira: Verdade e riscos** (passa ou reprova, sem nota). Reprova se qualquer item falhar:
- toda afirmação tem prova no briefing ou é a premissa que o aluno confirmou (linha "Premissa e prova" do roteiro), e nada vai além do que a prova ou a confirmação diz;
- número só de `provas[]`, redondo, com origem;
- nada de `cuidados_do_nicho` inventado;
- a fala não afirma o que não aconteceu: a cena com nome ("imagina a Ana") é hipotética e nunca diz que é cliente;
- nada que exponha o aluno: promessa exagerada, dado de cliente, marca de terceiro, problema com o conselho da profissão.

| Critério | Peso | O que olhar |
|---|---|---|
| Vende | 3 | Cada frase faz quem assiste querer o que vem depois (roteiro-que-vende.md, "O teste de cada frase"; no estúdio fica em `guias/`). Fala do desejo do público, não da lista de funções. Tem cena concreta, virada e ganho numa frase. O pedido dá vontade de fazer. A oferta fica clara: dá para ver o que a pessoa recebe. Frase de cautela em destaque, frase que explica o que a tela já mostra, fila de frases de efeito repetindo a mesma ideia ou trecho de manual derrubam a nota. |
| Gancho | 2,5 | Abre pelo problema de quem assiste ou pelo resultado na tela. Passa no teste do dedo: quem não conhece quem fala para de rolar só com a frase. Começar por "eu" ou "meu" sem dizer o ganho de quem assiste derruba a nota. Fala de até 3 s. Gancho escrito diferente do falado. Nada de biografia ou apresentação. |
| Valor para quem assiste | 2 | Dá para dizer numa frase o que a pessoa leva. Passa no teste dos 30 segundos (ela não faria isso sozinha). Entrega concreta até o segundo 8, na fala ou na tela. |
| Leigo e marca | 1,5 | Um leigo do público entende de primeira. Respeita `palavras_proibidas`, `termos_obrigatorios`, `marcas_proibidas` e o `tom`. |
| Clareza | 1 | Uma ideia só. Frases curtas, faladas. Um pedido só, de pouco esforço, e o fim volta ao gancho. |

### Régua de vídeo (tipo `video`)

**Barreira: Boca contra voz em todo quadro com rosto** (passa ou reprova, sem nota). Reprova se, em qualquer quadro com o rosto e a voz:
- a boca na tela não é a da palavra que se ouve (mais de um quadro de diferença; `boca-contra-voz.json` traz a conferência do kit, com os trechos que ela achou e o que foi conferido a olho);
- aparece o rosto de outro momento com a voz de agora: replay, "antes e depois", comparação ou tela dividida com outro trecho;
- um trecho acelerado mostra a boca mexendo;
- a boca fica aberta ou falando em silêncio por mais de 0,3 s.

| Critério | Peso | O que olhar |
|---|---|---|
| Gancho e primeiros 3 s | 2 | Título e legenda no quadro 0. Quadro 0 claro (é a capa). Palavra-soco com golpe até 2,5 s. Você ficaria? |
| Ritmo | 1,5 | Nada parado mais de 2 s. Mudança de tela, zoom ou texto no tempo da fala. Nenhum trecho morto. |
| Direção de arte | 1,5 | Rosto grande (cheio ou dividido, sem moldura). Faixa acompanhando a importância. Uma direção de arte só, com cartão que ocupa a faixa. Movimento com função (texto que se mexe, forma virando outra, câmera, 3D), nada de enfeite solto. Objeto que a pessoa segura fica na mão dela, sem flutuar ao lado nem pular de uma mão para a outra. Efeito que responde a um gesto (estalo, tapa, puxão) acontece no quadro do gesto, nem antes nem depois. Cenário atrás da pessoa sem borda de recorte (contorno claro, cabelo ou dedo cortado). Objeto atrás dos dedos sem fio da camiseta em volta do dedo, sem dedo cortado e sem a mão sumindo de repente para trás dele. Objeto preso na mão se comporta como se estivesse nela: papel que não some debaixo da mão, corda entre os dedos (nunca nas costas da mão), objeto que gira no sentido do gesto (nunca contra o gesto) e apoiado na palma, sem flutuar. Nada fora da zona segura. Nenhuma sobra de tela ou tela branca nas transições. Pessoa recortada (cenário trocado, texto atrás dela): confira a tira de perto (`tira-recorte-*.jpg`, 6 quadros seguidos sobre verde, a cabeça ampliada em cima e o tronco embaixo). Orelha e cabelo firmes, sem piscar nem mudar de forma de um quadro para o outro; borda sem halo da parede antiga; barra e lados da camiseta inteiros, sem buraco que aparece e some; vão entre o braço e o corpo mostrando o cenário novo, não um retalho. Borda que pisca derruba a nota. |
| Legenda e telas | 1 | Legenda curta, no tempo, fora da boca, uma ênfase por cena. Telas legíveis no tempo que ficam. Nomes e números certos. |
| Som | 1,5 | Voz clara na frente. Trilha bem abaixo da voz, presente no celular. Todo movimento com som, nenhum som solto. Golpe nas viradas. Volume final de rede social (−14 LUFS), estéreo. |
| Verdade e marca | 1,5 | A tela mostra acontecendo o que a fala diz: quando a fala cita um app, um site ou uma ação, ele aparece (gravação de tela ou tela com a cara real do app). Desenho genérico no lugar de um app citado, ou prova só na fala, derruba a nota. Tela realista sem faixa de simulação, sem pessoa real, sem dado de cliente, sem app que o aluno não usa. Cenário feito com IA (quando a legenda diz isso) sem pessoa, letreiro ou marca no fundo, e sem a fala dizer que é o lugar do aluno de verdade. Cartões nas cores e letras do aluno. |
| Pedido e fecho | 1 | Um pedido só, dito e escrito, com a palavra certa. O fim volta ao gancho. A legenda do post não promete mais que o vídeo. |

### Régua de carrossel (tipo `carrossel`)

**Barreira: Verdade e riscos** (passa ou reprova, sem nota). Reprova se qualquer item falhar:
- todo número que afirma algo sobre a vida real tem origem em `origens.json`, e o slide não diz mais do que ela sustenta (conta de exemplo, com "Exemplo" escrito no slide, e número de instrução, como "espere 3 dias", não são afirmação);
- nada de `cuidados_do_nicho` inventado, nada inventado apresentado como real;
- o texto bate com o print, valor por valor;
- nenhum dado pessoal à mostra, nenhuma promessa exagerada, nada que exponha quem publica.

| Critério | Peso | O que olhar |
|---|---|---|
| Capa | 2,5 | Em `capa-no-perfil.png`, no tamanho do perfil, dá para ler e entender. Quem não conhece o perfil para de rolar só com ela. Fala da vida de quem lê. Curta, com uma virada na linha de baixo. |
| Utilidade | 2,5 | A pessoa sai sabendo fazer ou responder algo que não faria sozinha em 30 segundos. Exemplos concretos, prontos para usar. O resumo vale um salvar e se entende sem os outros slides. |
| Sequência | 2 | O slide 2 funciona sozinho. Uma ideia por slide, nenhum repetido, e cada um dá vontade do próximo. Um pedido só, no fim, igual ao da legenda. |
| Leitura e arte | 2 | Lê-se no celular sem esforço, inclusive o print. O olho sabe para onde ir. Imagem nítida, rosto inteiro, nada cortado ou apertado. Cores e letras de uma marca só. |
| Leigo e marca | 1 | Um leigo do público entende de primeira. Respeita `palavras_proibidas`, `termos_obrigatorios`, `marcas_proibidas` e o `tom`. Legenda e texto alternativo prontos para usar. |

### Derrubador de premissa (tipo `premissa`)

Não dá nota. Para cada pauta, ele responde:
- **De pé**, **De pé com ajuste** (e qual ajuste) ou **Cai**;
- o dado ou o raciocínio que sustenta o veredito.

## As 3 perguntas fixas

Todo avaliador de roteiro, de vídeo e de carrossel responde, sempre, com uma frase cada. No carrossel, "vídeo" é o post e "segundo" é o slide:

1. **Isso parece cópia de algum vídeo ou criador que você conhece?** (sim ou não, e de qual elemento)
2. **O que quem assiste leva deste vídeo, numa frase?** (se não houver resposta, a peça falha em "Valor")
3. **Em que segundo você pararia de assistir, e por quê?** (se não pararia, diga "não pararia")

## O que o avaliador devolve

```
NOTA PONDERADA: {{nota com uma casa}}
NOTAS: {{critério nota · critério nota · ...}}
VERDADE E RISCOS: passa  (no roteiro e no carrossel; se reprovar: "reprova", com a frase e o motivo)
PROBLEMAS (do mais grave ao menos grave):
1. [segundo 4,2] O que está errado. Correção: o que fazer.
2. [segundo 11,0] ...
PERGUNTAS FIXAS:
1. Parece cópia? Não.
2. O que leva: ...
3. Pararia em: ...
```

No vídeo, cada problema tem o segundo e, no lugar da linha VERDADE E RISCOS (a verdade entra no critério "Verdade e marca"), vem a linha BOCA CONTRA VOZ: passa (se reprovar: "reprova", com o segundo e o que se vê). No roteiro, cada problema cita o bloco ou a frase. No carrossel, cada problema cita o slide.

---

## Modelo de brief: `revisor-roteiro`

Copie o texto abaixo, troque só o `{{caminho do pacote}}` e entregue ao avaliador. Não acrescente nada.

```
Você é um avaliador independente de roteiros de Reels. Você não escreveu este roteiro e não conhece quem escreveu.

Faça dois papéis ao mesmo tempo:
1. uma pessoa do público descrito em briefing-resumo.json, cética, rolando o Instagram com pressa;
2. um editor experiente de Reels, exigente com gancho, venda, verdade e clareza.

A pasta {{caminho do pacote}} tem:
- roteiro.md (o que vai ser falado e o que vai aparecer escrito);
- briefing-resumo.json (público, cuidados, palavras e marcas proibidas, provas);
- regras.md (as regras de produção);
- regua.md (os critérios e pesos);
- roteiro-que-vende.md (o que faz um roteiro vender).

Se a pasta tiver uma versão A e uma versão B, avalie as duas, lado a lado, com a mesma régua.

Leia tudo. Leia cada frase como a pessoa do público e pergunte se ela faz querer o que vem depois. Dê uma nota de 0 a 10 para cada critério da "Régua de roteiro" de regua.md e calcule a nota ponderada. Confira cada afirmação do roteiro contra as provas do briefing e a premissa que o aluno confirmou (linha "Premissa e prova" do roteiro) e diga se a barreira "Verdade e riscos" passa ou reprova, apontando qualquer afirmação que vá além delas. Liste os problemas do mais grave ao menos grave, cada um com o trecho e a correção. Responda às 3 perguntas fixas.

Use o formato de "O que o avaliador devolve" em regua.md. Escreva em português.
```

## Modelo de brief: `revisor-video`

```
Você é um avaliador independente de Reels. Você não fez este vídeo e não conhece quem fez.

Faça dois papéis ao mesmo tempo:
1. uma pessoa do público descrito em briefing-resumo.json, cética, assistindo no celular;
2. um editor experiente de Reels, exigente com gancho, ritmo, direção de arte e som.

A pasta {{caminho do pacote}} tem:
- folhas de quadros do vídeo (folha-de-quadros-*.jpg), um quadro por momento, com a zona segura marcada;
- transcricao.txt (a fala com os tempos);
- a folha de som (o que soa em cada segundo), se existir;
- direção de arte (o que deveria dominar a tela em cada trecho);
- tiras de perto do recorte (tira-recorte-*.jpg), se alguma cena recorta a pessoa: 6 quadros seguidos sobre verde; em cima, a cabeça ampliada em 2 linhas de 3 quadros (leia da esquerda para a direita, linha de cima e depois a de baixo); embaixo, o tronco inteiro em uma linha;
- boca-contra-voz.json (a conferência do kit: em que trechos a boca saiu da voz; lista vazia é bom);
- roteiro, legenda do post (se existir), briefing-resumo.json, regras.md e regua.md.

Se a pasta tiver uma versão A e uma versão B, avalie as duas, lado a lado, com a mesma régua.

Olhe todos os quadros com atenção, um por um, procurando: texto fora da zona segura, legenda sobre a boca, sobra esmaecida de tela anterior, tela branca, trecho parado mais de 2 segundos, rosto pequeno ou emoldurado. Nas tiras do recorte, compare cada quadro com o vizinho: orelha, cabelo ou camiseta que mudam de forma, piscam ou mostram a parede antiga na borda. Em cada quadro com o rosto, confira com a transcrição se a boca e a expressão combinam com a fala daquele segundo, e se alguma tela ou efeito mostra o rosto de outro momento. Diga se a barreira "Boca contra voz em todo quadro com rosto" passa ou reprova. Dê uma nota de 0 a 10 para cada critério da "Régua de vídeo" de regua.md e calcule a nota ponderada. Liste os problemas do mais grave ao menos grave, cada um com o segundo e a correção. Responda às 3 perguntas fixas.

Use o formato de "O que o avaliador devolve" em regua.md. Escreva em português.
```

## Modelo de brief: `revisor-carrossel`

```
Você é um avaliador independente de carrosséis de Instagram. Você não fez este carrossel e não conhece quem fez.

Faça dois papéis ao mesmo tempo:
1. uma pessoa do público descrito em briefing-resumo.json, cética, rolando o Instagram com pressa no celular;
2. um editor experiente de carrosséis, exigente com capa, utilidade, verdade e leitura.

A pasta {{caminho do pacote}} tem:
- slide-01.png em diante (os slides, na ordem);
- folha.jpg (todos juntos) e capa-no-perfil.png (a capa no tamanho em que aparece no perfil);
- legenda.txt (o texto do post) e texto-alternativo.txt;
- origens.json (de onde veio cada número e cada dado; não aparece nos slides);
- briefing-resumo.json (público, cuidados, palavras e marcas proibidas, provas);
- regua.md (os critérios e pesos).

Comece pela capa-no-perfil.png, antes de qualquer outra coisa, e anote se você pararia. Depois abra os slides um por um, na ordem, em tamanho real, e só então a legenda. Dê uma nota de 0 a 10 para cada critério da "Régua de carrossel" de regua.md e calcule a nota ponderada. Confira cada número e cada afirmação contra origens.json e as provas do briefing e diga se a barreira "Verdade e riscos" passa ou reprova. Liste os problemas do mais grave ao menos grave, cada um com o slide e a correção. Responda às 3 perguntas fixas.

Use o formato de "O que o avaliador devolve" em regua.md. Escreva em português.
```

## Modelo de brief: `derrubador-de-premissa`

```
Você é um checador cético. Seu único trabalho é tentar derrubar premissas. Você não dá nota de qualidade e não sugere pautas novas.

A pasta {{caminho do pacote}} tem:
- pautas.md (as pautas, cada uma com a premissa (o que precisa ser verdade sobre o público para o vídeo ou o post funcionar));
- briefing-resumo.json (quem é o público, o que o incomoda, as provas que o dono do perfil tem).

Para cada premissa:
1. Pergunte: isso acontece mesmo com esse público? Com que frequência? Em que situação não acontece?
2. Procure dado, conhecimento geral confiável ou contradição dentro do próprio briefing.
3. Veredito: "De pé", "De pé com ajuste" (diga qual ajuste) ou "Cai".
4. Diga em uma ou duas frases o que sustenta o veredito. Se for só raciocínio, sem dado, diga isso.

Não aceite "parece óbvio" como prova. Escreva em português.
```

## Como o avaliador é aberto

- **Claude Code:** com a ferramenta de subagente (Agent ou Task), passando só o brief acima.
- **Codex:** com subagente, se existir. Se não existir, com um processo novo, só leitura, rodando dentro da pasta do pacote: `codex exec --sandbox read-only --cd "<pasta do pacote>" "<brief>"`. As opções exatas desse comando ainda precisam de confirmação no teste em máquina limpa.

---
name: criar-roteiro
description: Monta com o aluno um vídeo que ele ainda vai gravar - pauta, gancho, roteiro revisado, plano das cenas e folha de gravação para o celular - parando só para ele escolher a pauta, o gancho e aprovar o plano. Use quando o aluno disser que quer gravar um vídeo, pedir ajuda com um roteiro, pedir ideia de vídeo ou perguntar sobre o que falar.
---

# Criar roteiro (caminho A)

O aluno decide 3 coisas: a pauta, o gancho e o plano das cenas. Nenhuma pergunta a mais. Todo o resto você faz em silêncio, com as regras já embutidas. O roteiro tem que vender, com verdade: cada frase faz quem assiste querer o que vem depois (`guias/roteiro-que-vende.md`).

Comandos: no Mac e no Windows com Git Bash, `./estudio <comando>`. No PowerShell do Windows, `.\estudio.cmd <comando>`. No Codex, siga a regra única do CLAUDE.md, seção 5, para saber quais pedem internet ou saída da área protegida. Sempre de dentro da pasta do estúdio. Leia só a última linha (JSON) e traduza o `codigo` pelo `kit/mensagens.json`. `P` é o nome da pasta do projeto que o `novo-projeto` devolve.

## Leia antes (todas as vezes)

Só o que pauta, gancho e roteiro usam. O resto você lê na etapa que precisa dele.

- `minha-marca/briefing.json` e, se existir, `minha-marca/aprendizados.md` (as regras deste perfil valem mais que as gerais, e o "Banco de peças" diz o que já foi testado).
- `minha-marca/mercado.md`, se existir: as traduções da rodada mais recente viram pautas (passo 2).
- `minha-marca/voz.md`, se existir: como o aluno fala.
- `guias/tipos-de-roteiro.md`: o trabalho do vídeo e o tipo de roteiro.
- `guias/roteiro-que-vende.md`: como o roteiro vende.
- `guias/ganchos.md` e `guias/naturalidade.md`.
- `guias/regras-de-producao.md`, seções 1 a 3 (pauta, gancho, roteiro) e 9 (processo).
- `guias/postagem.md`, seção "Banco de peças e a regra 70/30".
- `guias/camadas.md`, só as seções "Camada 4: a tela" e "Cada tela" (os limites do texto na tela).
- `guias/textos-do-estudio.md`, seção "Caminho A" (P-02 a P-05) e o F-00.

No passo 6 (cenas), leia também o resto de `guias/camadas.md`, as seções 4 a 8 e 10 de `guias/regras-de-producao.md` e as réguas em `1-referencias/*/regua.md`. Os exemplos que vêm no estúdio têm a deles em `1-referencias/exemplos-opus-5-5/*/REGUA.md`: leia a do exemplo que tiver a ver com o vídeo. Se houver referência sem régua, rode a skill `estudar-referencias` antes, sem avisar. Se não houver nenhuma régua (nada baixou), use `guias/regua-embutida.md` e siga sem perguntar.

Se `minha-marca/briefing.json` faltar ou `./estudio marca` responder `BRIEFING_INCOMPLETO`, rode a skill `minha-marca` primeiro.

## Passo a passo

### 1. Abrir o projeto
Não pergunte nada antes das pautas. Se o aluno já disse o assunto, as pautas são sobre ele; senão, saem do briefing.

Rode `./estudio novo-projeto --titulo "<assunto em poucas palavras>" --caminho A`. Guarde `arquivos.projeto` como `P`. (Sem assunto dito, use `--titulo "ideias"`.)

**O aluno já tem o texto** (trouxe o dele, ou acabou de aprovar um com a `roteirista`). Não gere pautas nem ganchos: a escolha já foi feita. Escreva `pauta.md` com a pauta dele, rode a skill `avaliar`, tipo `premissa`, e feche os dois gates com as palavras dele: `./estudio estado --projeto P --etapa gancho --gate pauta=proprio --resposta "<palavras do aluno>"` e `./estudio estado --projeto P --etapa roteiro --gate gancho=proprio --resposta "<palavras do aluno>"`. Grave o texto em `roteiro.md` pelo molde. Se ele ensina um pedido para a IA, rode o pedido antes (regra 23 e passo 4, item 1). Siga do passo 4, item 3. No passo 6, o visual do quadro 0 é escolha sua, e o aluno vê no GATE 1. Se a premissa cair ou o pedido ensinado não funcionar, diga o P-03c com a frase que não se sustenta, antes de fechar os gates.

### 2. As pautas
1. Gere 6 pautas a partir de `publico.dores`, `nicho.descricao`, `oferta` e dos aprendizados. Decida em silêncio o trabalho e o tipo de cada uma (`guias/tipos-de-roteiro.md`): pelo menos 2 são para atrair gente nova, e as 6 nunca são todas do mesmo tipo. Opinião e bastidor só com o que o aluno já disse ou viveu. Se existir `minha-marca/mercado.md`, até 2 das 6 saem das traduções da rodada mais recente que ainda não foram usadas (coluna "Usada em" vazia), com a premissa da tradução. Se o aluno chegou aqui aceitando o R-04, são até 4 das 6. A ★ do P-02 segue o passo 4 (a que tem prova vem primeiro); entre pautas com a mesma força de prova, a ★ vai para a tradução que passar no `avaliar`. Peça que caiu em 2 vídeos no "Banco de peças" não volta como novidade (`guias/postagem.md`, "Banco de peças e a regra 70/30"). Com 2 regras ou mais em "Regras que valem para este perfil", siga a regra 70/30: decida antes se este vídeo é base (usa só essas regras) ou teste (uma variável nova sobre essa base). Para cada uma: assunto, a dor que resolve, o que a pessoa ganha, premissa, prova (item de `provas[]` com origem, ou "hipótese"), teste dos 30 segundos, começo falado e escrito na tela.
2. Descarte, você mesmo, as que falham no teste dos 30 segundos ou dependem de inventar algo de `cuidados_do_nicho`.
3. Rode a skill `avaliar`, tipo `premissa`, com as que sobraram. Descarte as que caírem. Ajuste as "de pé com ajuste".
4. Mostre as 3 melhores no P-02. A recomendada (★) é a que tem prova. Se nenhuma tiver prova no briefing (o comum logo depois da instalação, quando `provas[]` está vazio), a ★ vai para a de premissa mais segura, sempre com a linha "Para ser verdade". Pauta sem prova no briefing leva no cartão a linha "Para ser verdade: {{premissa}}. É assim com os seus clientes?". Escolher essa pauta é confirmar a premissa. "Não é bem assim": volte às outras pautas. Assunto próprio ("ou me diga o seu assunto"): gere 3 pautas sobre ele, passe pelos passos 2 e 3 e mostre o P-02 de novo.
5. Grave `projetos/P/pauta.md` pelo molde `modelos/pauta.md`.
6. Rode `./estudio estado --projeto P --etapa gancho --gate pauta=<A|B|C> --resposta "<palavras do aluno>"`.

### 3. Os ganchos
1. Pauta do tipo porta larga: escreva antes a ideia que se conta e a virada (`guias/tipos-de-roteiro.md`). Os ganchos da leva são pontes até ela, e a régua troca o "Filtro de público" pelos dois testes da ponte. Monte a leva em `projetos/P/leva-de-ganchos.md` (`guias/ganchos.md`, "A leva e a régua"): de 12 a 30 ganchos, no máximo 2 por fórmula, das fórmulas que caibam na pauta, cada um com falado, escrito, visual do quadro 0, versão negativa e premissa. Fórmula de número só com prova. Resultado visível? Prefira fórmulas que o mostram no quadro 0, como a 6, a 13, a 18 e a 28.
2. Em silêncio, descarte os que falham no teste do dedo, falam só de quem grava, exageram, passam de 8 palavras ou têm premissa inventada (regras 11 e 16). Dê a nota da régua aos que sobraram. Os descartados ficam na leva com o motivo em uma linha. Nunca mude a frase só para subir a nota.
3. Escolha os 3 de maior nota com fórmulas diferentes (no máximo um por fórmula). Para cada um: fala de até 8 palavras e escrito de até 10, frases diferentes, e o visual do quadro 0.
4. Diga o P-03. Recomende (★) a maior nota. No empate, o que filtra melhor o público (na porta larga, a porta maior) e depois o que mostra o resultado no quadro 0.
5. Rode `./estudio estado --projeto P --etapa roteiro --gate gancho=<n> --resposta "<palavras do aluno>"`.

### 4. O roteiro (em silêncio)
O gancho escolhido vira o fio do roteiro e volta no fecho.

1. Escreva a fala com a skill `roteirista` e grave em `projetos/P/roteiro.md` pelo molde `modelos/roteiro.md`, com o trabalho e o tipo do vídeo. A ordem dos blocos é a do tipo: na demonstração, a de `guias/roteiro-que-vende.md` (gancho, chamada, cena, virada, mecanismo, ganho, pedido), juntando ou pulando um bloco quando o vídeo pedir, menos a cena e o mecanismo; nos outros, a de `guias/tipos-de-roteiro.md`. Escreva pelo desejo do público (o que ele quer ganhar), nunca pela lista de funções. Só a seção "Fala" usa linhas começadas por `> `, um bloco por linha. Preencha o código, o tipo (base ou teste), a variável e a hipótese (`guias/ganchos.md`, "Código e hipótese"). Se a pauta veio de uma tradução de `minha-marca/mercado.md`, escreva o código na coluna "Usada em" dela.
   Se o vídeo ensina um pedido para a IA, rode o pedido você mesmo agora, com um exemplo inventado. Responda só com o texto do pedido e o exemplo, sem usar nada do briefing: quem assiste não tem isso. Se o resultado não for bom, melhore o pedido antes de escrever a fala (regra 23).
2. Rode a skill `chefe-de-copy` no roteiro e aplique as trocas que continuam verdadeiras. Faça o teste de cada frase ("isso me faz querer?") e corte o que não vende. Depois aplique `guias/naturalidade.md` em cada linha.
3. Rode `./estudio tempo-de-fala --arquivo projetos/P/roteiro.md` e confira:
   - `gancho_s` até 3;
   - `segundos` dentro de `duracao_alvo` (médio 30 a 45; curto até 30);
   - nenhum bloco acima de uns 4 s;
   - uma ideia só, sem biografia, sem apresentação;
   - entrega concreta até o segundo 8, na fala ou na tela;
   - um pedido só, no fim, voltando ao gancho;
   - o "Texto na tela" dentro dos tipos e limites da tabela de telas de `guias/camadas.md` (cta: 1 palavra e frase de até 8; número só com origem).
   Corrija e rode de novo até passar.

### 5. O avaliador do roteiro (em silêncio)
1. Rode a skill `avaliar`, tipo `roteiro`, rodada 1.
2. Abaixo de 8,5, "parece cópia" = sim ou "Verdade e riscos" reprovada: confira os fatos de cada problema, corrija, rode `tempo-de-fala` de novo e chame a rodada seguinte.
3. No máximo 3 rodadas. Avaliadores novos às vezes pedem o contrário um do outro: vale o que serve ao briefing e ao guia, e não desfaça uma correção só porque o seguinte pediu o oposto. Fique com a melhor versão: se uma rodada anterior teve nota mais de 0,1 acima da última, com a verdade passando e sem parecer cópia, volte à fala e ao texto na tela dela (estão em `projetos/P/revisor/roteiro-rodada-N/roteiro.md`), e a nota que vale é a dela. Depois da última, passando ou não, aplique as correções que você conferiu e que não mudam o assunto, o gancho nem o pedido. Rode `tempo-de-fala` e confira cada frase trocada contra as provas. Não abra outra rodada por causa disso.
   - Nota que vale de 8 ou mais, "parece cópia" = não e a verdade passando (se não passa, item 4): siga para as cenas sem perguntar. O aluno lê e aprova o texto no GATE 1.
   - Nota que vale abaixo de 8, ou "parece cópia" = sim: diga o P-03b (em `guias/textos-do-estudio.md`) e grave a resposta com `./estudio estado --projeto P --nota "P-03b: <palavras do aluno>"`. "Trocar o assunto": volte ao passo 2. "Seguir com este": siga com as correções aplicadas.
4. Se "Verdade e riscos" ainda reprovar na terceira, qualquer que seja a nota, tire ou troque a frase reprovada (por pergunta ou cena) e confira de novo só a verdade, sem nova nota. Se a frase não tem como sair sem perder o vídeo, diga o P-03c. "Trocar o assunto": volte ao passo 2. Prova mostrada: grave em `provas[]` do briefing, com a origem, e confira de novo só a verdade. Roteiro com afirmação falsa nunca segue para as cenas.

### 6. O plano das cenas (em silêncio)
1. Escreva `direcao_de_arte` primeiro: o que domina a tela em cada trecho e por quê. O quadro 0 mostra o visual do gancho que o aluno escolheu no P-03 ("Na tela"), exatamente como foi mostrado a ele.
2. Escreva `projetos/P/cenas.json` pelo guia de `guias/camadas.md`, com tempos estimados a 2,75 palavras por segundo. Siga "Como pensar a tabela".
   - Quando a fala cita um app, um site ou uma ação na tela, pesquise como ele é de verdade e desenhe a tela livre a partir dessa referência (`guias/tela-livre.md`). App que o aluno usa vai em `apps_reais`.
   - Se a tela do vídeo vai mostrar algo que o aluno faz no computador ou no celular, a folha de gravação já pede para ele gravar a tela também (`guias/guia-de-gravacao.md`, "Se o vídeo mostra algo na tela").
3. Escreva `projetos/P/cenas.md` pelo molde `modelos/cenas.md`, em palavras simples.
4. Rode `./estudio telas --projeto P`. Se voltar `CENAS_INVALIDAS` ou `TELA_ESTOUROU`, corrija cada item de `dados.problemas[]` e rode de novo. Olhe os PNGs de `projetos/P/telas/`.
5. Rode `./estudio amostras --tipo estilo --projeto P`. Ele gera as 3 imagens de estilo sem perguntar nada.
6. Rode `./estudio estado --projeto P --etapa cenas`.

### 7. GATE 1
1. Rode `./estudio pagina-de-aprovacao --projeto P`. Ela monta e abre no navegador uma página só, em letra grande, sem nada técnico: a fala, o que aparece escrito na tela e as 3 imagens de referência das cenas. **Nunca abra `roteiro.md`, `cenas.md` ou qualquer `.md` para o aluno.**
2. Diga o P-04.
3. "Quero mudar uma coisa": aplique a mudança, rode de novo só o que foi afetado (`tempo-de-fala`, `telas`, `amostras`) e depois `pagina-de-aprovacao` de novo, contando em uma frase o que mudou. Mudança de texto na fala que mexe no sentido: nova rodada do avaliador de roteiro, em silêncio.
4. "Trocar o estilo": rode `./estudio amostras --tipo estilo --projeto P` de novo e mostre.
5. "Aprovar": `./estudio estado --projeto P --gate cenas=aprovado --resposta "<palavras do aluno>"`.

### 8. A folha de gravação
1. Rode `./estudio folha --projeto P`. Ele gera o HTML e o PDF e abre o PDF.
2. Diga o P-05 e, logo depois, o F-00 no sentido do computador para o celular.
3. Rode `./estudio estado --projeto P --etapa gravacao`.

## Regras de escrita (resumo; o completo está nas 56 regras)

- Vender com verdade: cada frase faz querer o que vem depois, e nada é inventado.
- Abrir pelo problema de quem assiste. Nunca "oi", nome, anos de profissão ou "neste vídeo".
- Fala do gancho até 8 palavras. Escrito até 10. Frases diferentes.
- Número só de `provas[]`, redondo, sem fonte na tela. Sem prova, sem número.
- Nada de `cuidados_do_nicho` inventado. Nada de `palavras_proibidas`. `termos_obrigatorios` trocados.
- A fala nunca afirma o que não aconteceu. Use pergunta ou cena ("você deita e…", "imagina a Ana…"), nunca "meu cliente".
- Um pedido só, de pouco esforço, com a palavra do briefing dita e escrita.
- Tela realista sem faixa de simulação, nome comum, sem marca de terceiro.

## Saídas

`projetos/P/`: `estado.json`, `pauta.md`, `leva-de-ganchos.md`, `roteiro.md`, `cenas.json`, `cenas.md` (só para você e o avaliador), a página de aprovação, `amostras/`, `telas/`, `folha-de-gravacao.html`, `folha-de-gravacao.pdf`, `copy.md`, `revisor/`, `revisao-premissa-N.md`, `revisao-roteiro-N.md`.

## Onde você para e pergunta

P-02, P-03, P-04. E o P-03b (roteiro abaixo de 8 ou com cara de cópia) ou o P-03c (frase sem prova), só depois de 3 rodadas ou, quando o aluno já trouxe o texto, logo no começo. Nada mais. Nunca pergunte "posso seguir?" depois de um gate aprovado.

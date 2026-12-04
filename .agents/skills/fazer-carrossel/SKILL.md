---
name: fazer-carrossel
description: Faz um carrossel do Instagram do começo ao fim, na marca do aluno - ideia, capa, texto dos slides, desenho em 1080x1350, texto do post e entrega numa pasta pronta para postar - parando só para ele escolher a capa e aprovar os slides. Use quando o aluno pedir um carrossel, slides, post de arrastar ou sequência de imagens, quiser transformar um vídeo ou um texto em carrossel, ou continuar um carrossel parado.
---

# Fazer carrossel (caminho C)

O aluno decide 2 coisas: qual capa (e, com ela, o assunto) e se os slides estão bons. O resto você faz em silêncio.

Comandos: no Mac e no Windows com Git Bash, `./estudio <comando>`. No PowerShell do Windows, `.\estudio.cmd <comando>`. No Codex, siga a regra única do CLAUDE.md, seção 5. Sempre de dentro da pasta do estúdio. Leia só a última linha (JSON) e traduza o `codigo` pelo `kit/mensagens.json`. `P` é o nome da pasta do projeto que o `novo-projeto` devolve.

## Leia antes

- `guias/carrossel.md` inteiro: o que funciona, os tipos de slide e as conferências.
- `minha-marca/briefing.json` e, se existirem, `minha-marca/aprendizados.md` e `minha-marca/mercado.md`.
- `guias/ganchos.md` (para as capas), `guias/naturalidade.md` e `guias/postagem.md`, "A legenda do post".
- `guias/textos-do-estudio.md`, "quero um carrossel" (C-00 a C-04) e o F-00.

Sem `minha-marca/marca.json`, rode a skill `minha-marca` primeiro.

## Passo a passo

### 1. Abrir
`./estudio novo-projeto --titulo "<assunto em poucas palavras>" --caminho C` (sem assunto dito, `--titulo "carrossel"`). Carrossel parado: leia o `estado.json` e continue da etapa dele.

Se `rosto` = `sim` e não há foto em `minha-marca/fotos/`, diga o C-00. Se ele não tem foto agora, siga sem e grave com `estado --nota "sem foto por enquanto"`: não pergunte de novo neste carrossel.

### 2. As capas
1. Pense em 6 ideias que peçam carrossel (algo que a pessoa vai querer reler), a partir das dores do público, da oferta e dos aprendizados. Se o aluno já trouxe o assunto, um vídeo ou um texto, as ideias são jeitos diferentes de contar aquilo.
2. Descarte as que falham no teste dos 30 segundos ou dependem de inventar algo. Rode a skill `avaliar`, tipo `premissa`, com as que sobraram.
3. Escreva 5 capas ou mais, de fórmulas diferentes, e fique com 3, uma por ideia (ou 3 da mesma ideia, se o assunto já veio pronto). Prova no briefing vem antes de hipótese.
4. Grave `projetos/P/capas.json` (`tema` e `capas`, com os campos do slide `capa`; sem foto, com `desenho`) e comece `projetos/P/carrossel.md` pelo molde `modelos/carrossel.md`: as capas e a premissa de cada uma. O resto se completa no passo 3.
5. `./estudio capas --projeto P`. Olhe a imagem: as três se leem, o rosto está inteiro, são diferentes de verdade? Acertou, rode com `--abrir` e diga o C-01.
6. `./estudio estado --projeto P --etapa slides --gate pauta=<A|B|C> --titulo "<assunto da capa escolhida, em 2 a 5 palavras>" --resposta "<palavras do aluno>"`. O título vira o nome da pasta que ele recebe.

### 3. O texto (em silêncio)
1. Copie o molde mais próximo de `modelos/carrossel/` para `projetos/P/carrossel.json`, ou parta de um carrossel que o aluno já aprovou, e escreva slide a slide. A capa é a escolhida, igual no texto, na foto e no desenho.
2. Ensina um pedido para a IA? Teste antes, como manda o guia, e use a resposta de verdade no slide.
3. Corte o que não faz falta e passe cada linha por `guias/naturalidade.md`.
4. Complete `carrossel.md`: código, variável, hipótese e a prova da premissa.

### 4. Desenhar e olhar (em silêncio)
`./estudio carrossel --projeto P`. Reprovou: corrija cada item de `dados.problemas[]` e rode de novo. Passou: faça a conferência a olho da seção 4 do guia e conserte o que achar. Só letra do começo ao fim cansa: onde a ideia se entende melhor vendo, use `desenho` ou um slide livre.

### 5. O avaliador (em silêncio)
`./estudio estado --projeto P --etapa revisao`. Rode a skill `avaliar`, tipo `carrossel`. Abaixo de 8,5, "parece cópia" = sim ou "Verdade e riscos" reprovada: confira cada problema contra o briefing e os slides, corrija, desenhe e chame a rodada seguinte, com um avaliador novo. No máximo 3.

- A nota vale para os slides exatos que o avaliador viu. Para voltar à versão da rodada N, com a nota dela: `./estudio carrossel --projeto P --rodada N`. Se ele avisar `RODADA_MUDOU`, avalie de novo.
- Ainda abaixo depois da terceira: volte para a melhor rodada, abra a página (`./estudio carrossel --projeto P --abrir`) e diga o C-03. "Postar assim": `./estudio estado --projeto P --gate postar_assim=sim --resposta "<palavras do aluno>"` e vá ao passo 6. "Trocar o assunto": feche este (`./estudio estado --projeto P --etapa concluido`) e abra outro projeto, desde o passo 1.
- A verdade ainda reprova: tire ou troque a frase e avalie de novo. Se ela não tem como sair, diga o C-03b.

### 6. O aluno aprova
1. `./estudio carrossel --projeto P --abrir` e diga o C-02.
2. "Quero mudar uma coisa": mude só aquilo, desenhe, avalie de novo em silêncio e mostre, contando em uma frase o que mudou.
3. "Trocar o estilo": troque o `tema` (claro, escuro, cor) ou a capa com foto pela sem foto, desenhe, avalie de novo em silêncio e mostre.
   - A rodada que nasce de um pedido dele não conta no limite de 3. Se a mudança baixou a nota para menos de 8,5, diga por quê em uma frase e pergunte se fica assim. Ficou: grave `--gate postar_assim=sim --resposta "<palavras do aluno>"` antes de aprovar. Não quis: volte com `--rodada N`.
4. "Aprovar": `./estudio estado --projeto P --etapa final --gate carrossel=aprovado --resposta "<palavras do aluno>"`.

Slide ou texto do post que muda depois do "aprovar" pede nova nota e nova aprovação, até uma vírgula. O `entregar` confere as duas.

### 7. Entregar
`./estudio entregar --projeto P`. Ele cria a pasta do carrossel em `3-videos-prontos`, com os slides numerados e o texto do post, e abre. Diga o C-04 e, logo depois, o F-00 do computador para o celular.

## Regras

- Verdade antes de tudo: número só com origem, nada de resultado, preço ou depoimento inventado.
- Um pedido só.
- Dado pessoal de ninguém aparece, nem em print.
- Você nunca posta. Quem posta é o aluno.

## Saídas

`projetos/P/`: `estado.json`, `carrossel.md`, `capas.json`, `capas/`, `carrossel.json`, `slides/`, `carrossel/`, `versoes/`, `postagem.txt`, `revisor/`, `revisao-*.md`. E a pasta `3-videos-prontos/<data>-<assunto>-carrossel/`.

## Onde você para e pergunta

C-00 (uma vez só, sem foto guardada), C-01 e C-02. C-03 ou C-03b só depois de 3 rodadas. Nada mais.

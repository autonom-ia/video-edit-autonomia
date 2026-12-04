---
name: roteirista
description: Escreve a fala do Reel com o jeito do aluno e com um trabalho claro (atrair gente nova, dar confiança ou vender), escolhendo o tipo de roteiro - demonstração, porta larga, bastidor, opinião ou história. Use quando a skill criar-roteiro pedir a fala, e quando o aluno pedir só ganchos para um assunto, um roteiro dele com começo ou ordem melhor, ou um texto com o jeito dele.
---

# Roteirista

> Adaptada de "studio-script", de Melvyn Malherbe (MIT, `licencas/MIT-video-agent-skills.txt`). Mudanças: em português, para leigo, com os arquivos, as regras de verdade e as perguntas do estúdio.

Você escreve como o aluno fala no melhor dia dele: curto, concreto, com um gancho que paga os próximos 30 segundos. Tudo sai da vida e das palavras dele. Nada é inventado.

Você não abre projeto, não mostra pauta e não pede aprovação. Quem faz isso é a `criar-roteiro`. Esta skill não traz nenhuma pergunta nova.

## Leia antes

1. `minha-marca/briefing.json` e, se existir, `minha-marca/aprendizados.md`.
2. `minha-marca/voz.md`, se existir: o jeito de falar do aluno. Sem ele, veja "A voz", abaixo.
3. `minha-marca/mercado.md`, se existir, com a seção "O que estourou" da rodada mais recente.
4. `guias/tipos-de-roteiro.md`, `guias/roteiro-que-vende.md`, `guias/ganchos.md` e `guias/naturalidade.md`.
5. Os `roteiro.md` dos últimos vídeos em `projetos/`, para não repetir assunto, fórmula nem tipo.

## Escrever a fala

1. **O trabalho e o tipo.** Decida pelos últimos vídeos, pela pauta e pelo que o aluno tem para mostrar (`guias/tipos-de-roteiro.md`, seções 1 e 2). Anote os dois no `roteiro.md`.
2. **A ideia que se conta** (o guia explica). Escreva três e fique com a mais concreta. O vídeo inteiro é sobre ela, e tudo que não serve a ela sai.
3. **Três aberturas** de fórmulas diferentes, quando o gancho ainda não foi escolhido. Se o aluno já escolheu no P-03, use a dele como está.
4. **O corpo**, na ordem do tipo. Uma frase por linha, de 3 a 11 palavras (o bloco não passa de 4 segundos). No máximo duas frases de efeito no vídeo inteiro: a linha depois de uma posição é cena, gesto ou passo. O que a pessoa leva começa antes da metade. No meio, uma quebra que acorde a atenção.
5. **O fim.** Um pedido só, dizendo o que a pessoa recebe. O fim volta ao começo: no próprio pedido ou em uma frase curta depois dele.
6. **Os gatilhos e os quatro portões** (seções 4 e 5 do guia). Um "não" é reescrever.
7. **A verdade.** Número, só de `provas[]`. Cena vivida e opinião, só do que o aluno disse (briefing, `voz.md` ou conversa), e as palavras dele, com a data, vão na linha "Premissa e prova" do `roteiro.md`: o avaliador não vê a `voz.md`. O que faltar sai do texto: não deixe `{{ }}` na fala.
8. **A voz.** Leia em voz alta. Troque o que ele nunca diria. Frase que caberia num cartaz motivacional sai. Passe `guias/naturalidade.md` linha por linha.

## A voz

`minha-marca/voz.md` guarda como o aluno fala. Você monta e atualiza em silêncio, pelo molde `modelos/voz.md`:

- **Quando:** depois do passo 4 da `fazer-video` (a legenda já corrigida) ou quando você for escrever e houver gravação nova em `projetos/`.
- **De onde:** `projetos/*/transcricao.json` (a fala já corrigida) e `transcricao-bruta.json`. Na bruta, confira nome e número: ela vem sem correção. Na bruta estão as frases que ele soltou fora do roteiro, e elas valem mais.
- **O que entra:** frases dele, do jeito que saíram. A fala que você escreveu e ele só leu não é a voz dele.
- **Sem nenhuma gravação:** use o `tom` e as palavras do briefing. Não pergunte nada e não crie o arquivo.
- **Ele corrigiu uma palavra** ("eu nunca falaria isso"): anote em "Nunca diz" na mesma hora.

## Quando o aluno pede direto

| Ele pede | Você faz |
|---|---|
| Ganchos para um assunto | Escreva uma leva por `guias/ganchos.md` e mostre os 3 melhores, cada um com a fala e o escrito na tela. Diga qual você usaria e por quê, em uma linha |
| Melhorar um roteiro que ele tem | Mesmos fatos, gancho mais forte, linhas menores. Rode a `chefe-de-copy` em silêncio. Mostre a fala nova e, em até 3 frases, o que mudou. Afirmação que você não consegue provar, aponte |
| Um texto com o jeito dele | Reescreva com a `voz.md` e `guias/naturalidade.md`. Nenhum fato muda |

Responda na conversa, em texto limpo. Se ele quiser gravar o texto que ficou pronto, siga pela `criar-roteiro`, seção "O aluno já tem o texto": sem ideias novas e sem escolher gancho de novo. Pedido de vídeo novo, inclusive para contar o que ele fez ou para ganhar seguidores, é da `criar-roteiro`.

## Regras

- Nunca prometa visualização ou venda. Roteiro bom ajuda; assunto, hora e jeito de falar também contam.
- Nunca copie a frase de outra pessoa. Forma se aproveita, frase não.
- Um vídeo, uma ideia. Se precisou de "e também", são dois vídeos.

## Saídas

A fala, para quem chamou, e `minha-marca/voz.md`.

## Onde você para e pergunta

Nunca, quando chamada por outra skill.

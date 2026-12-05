# IA paga opcional (Issue #52)

O Estúdio não usa nada pago sem o aluno ligar e confirmar. Esta pasta é a única exceção, e vem desligada: quem tem conta na fal ou na ElevenLabs pode gerar o **cenário de um lugar** (imagem ou vídeo curto, vertical, sem pessoa) com a própria conta, para a tela livre com `"camada": "atras"` (#37).

## Arquivos

| Arquivo | O que faz |
|---|---|
| `catalogo.mjs` | Plataformas, modelos, preço tirado da documentação (com a URL e a data) e o texto fixo de "lugar vazio, sem pessoa" |
| `chave.mjs` | O interruptor (`.ferramentas/ia-paga/config.json`) e a chave do aluno (`.ferramentas/ia-paga/chave-<plataforma>.txt`), fora do git. `esconder()` tira a chave de qualquer texto |
| `http.mjs` | A conversa com a plataforma: a chave só vai para o endereço oficial, em https, sem seguir redirecionamento; o arquivo pronto baixa sem a chave |
| `fal.mjs` | Fila HTTP da fal: FLUX.1 [dev] (imagem) e Kling 2.5 Turbo Pro (vídeo) |
| `elevenlabs.mjs` | API de imagem e vídeo da ElevenLabs: Gemini 3 Pro Image e Veo 3.1 Fast (pede o plano Pro ou maior) |
| `conector.mjs` | Orçamento (sem internet) e geração (só com as palavras do aluno), um pedido por arquivo em `projetos/<P>/ia-paga/` |
| `video.mjs` | Vídeo pronto vira mídia do projeto (sem som, 30 qps) e a foto do quadro do meio vira o cenário |

O comando é `./estudio ia-paga` (`kit/scripts/comandos/ia-paga.mjs`). Os testes (`kit/testes/ia-paga.test.mjs`) simulam a plataforma e nunca falam com a internet.

## O caminho de um pedido

1. `ligar` grava as palavras do aluno e abre o arquivo da chave. Ele cola, salva e fecha. A chave nunca passa pela conversa.
2. `orcar` monta o pedido (só a descrição do lugar, em texto), calcula o custo e grava, com um número de orçamento novo (`dados.orcamento`). Não usa a internet. Vale 2 horas.
3. `gerar` recebe o número do orçamento que virou o F-11 (`--orcamento`) e para com `IA_PAGA_PEDIDO_MUDOU` se não é o do último orçamento daquele nome. Refaz o pedido a partir do catálogo, confere que bate com o orçamento, grava as palavras do aluno, envia, acompanha, baixa e põe em `midia/`. Plataforma, chave e adaptador saem do pedido relido com a trava. Um pedido já enviado não precisa do número: o `gerar` só busca.
4. Estados: `orcado` → `enviando` → `enviado` → `pronto` (ou `falhou`).
   - Recusa clara no envio: volta a `orcado`, nada foi aceito. É recusa clara: 401, 402, 403 e 429; 400 ou 422 com a explicação em JSON (a plataforma validando o pedido); e falta de internet antes de a conexão abrir (`ENOTFOUND`, `EAI_AGAIN`, `ECONNREFUSED`, `ENETUNREACH`, `EHOSTUNREACH`), quando nada saiu do computador.
   - Internet que cai depois de a conexão abrir, erro 5xx, outro 4xx (de proxy, por exemplo 407, 408 ou uma página HTML) ou resposta sem número no envio: fica `enviando` (incerto). O `gerar` não manda de novo. O aluno olha na conta; se o pedido não está lá, `orcar` com o mesmo nome e `--nao-chegou` (o envio incerto fica no registro) e um OK novo.
   - Internet que cai depois do envio (no acompanhamento ou no meio do download): `gerar` de novo só acompanha o mesmo pedido, sem refazer nem pagar outra vez, mesmo que o catálogo tenha mudado.
   - 401, 402 ou 403 no acompanhamento de um pedido já aceito viram `IA_PAGA_ACOMPANHAMENTO_RECUSADO` (com `dados.recusa`): o pedido continua `enviado` e pode ter sido cobrado. Com a chave da mesma conta, ou a conta em dia, o mesmo `gerar` só busca.
   - Só a falha que a plataforma declara vira `falhou` (na fal, `COMPLETED` com `error`, ou 404, 410 e 422 no resultado; na ElevenLabs, `failed`). Resposta vazia, que não é JSON, situação desconhecida, saída sem arquivo ou outro 4xx no acompanhamento param com `IA_PAGA_RESULTADO_ESTRANHO` e o pedido continua `enviado`: o próximo `gerar` só acompanha.
   - Uma trava (`projetos/<P>/ia-paga/<nome>.trava`, com o número do processo e a hora) dá um dono por vez ao pedido. O `gerar` segura do envio até o arquivo pronto, e o `orcar` também segura. Com o dono vivo, outro `gerar` ou um `orcar --nao-chegou` param com `IA_PAGA_EM_ANDAMENTO`. Trava de processo que morreu, ou de mais de 1 hora, é solta sozinha; se o pedido ficou em `enviando`, o envio é incerto.
   - O resultado é baixado e preparado com nomes provisórios em `ia-paga/` e só vai para `midia/` quando tudo deu certo. O tipo do arquivo vem do cabeçalho do download; se ele for genérico (`application/octet-stream`), vale o tipo que a plataforma declarou na resposta.
   - `config.json` estragado conta como tudo desligado, e o próximo `ligar` ou `desligar` regrava o arquivo. Uma pasta no lugar do arquivo da chave aparece no `estado` como `chave: "ilegivel"`, e o `esquecer-chave` apaga.
   - Desligar ou esquecer a chave com um pedido `enviado` (já pago, sem baixar) faz o que o aluno pediu e avisa (`IA_PAGA_PEDIDO_PENDENTE`). Para buscar, ele liga de novo e roda o mesmo `gerar`, que não cobra outra vez.
   - Se aparecer na pasta `midia` um arquivo com o nome do pedido depois do orçamento, o `gerar` para antes de enviar. O nome é comparado sem diferenciar maiúsculas (`Balcao.jpg` ocupa o pedido `balcao`), porque o disco do Mac e do Windows não as diferencia.
   - O resultado nunca passa por cima de um arquivo da pasta `midia`: vai para lá com link ou cópia que param se o nome já existe (nunca com `rename`). Se o arquivo apareceu depois do envio, o cenário pago vai para `<nome>-2`; se nem assim houver nome livre, para com `IA_PAGA_MIDIA_OCUPADA` e o pedido continua `enviado`. No vídeo, o original baixado (`ia-paga/<nome>-original.mp4`) sai quando tudo fica pronto; se o preparo falhar, ele fica.

## Quando o preço muda

O preço da fal vem das páginas de cada modelo (`fonte` no catálogo). A ElevenLabs não publica o custo por geração da API, e o estúdio diz isso ao aluno em vez de inventar um número. Ao conferir de novo, mude os números e `PRECOS_CONFERIDOS_EM`. `./estudio ia-paga conferir --plataforma fal` mostra o preço da sua conta pela API de preços da fal, sem cobrar.

## Teste de verdade, com uma conta real

Só com a autorização do dono do estúdio, porque gasta dinheiro de verdade. Custo esperado do teste completo na fal: uns US$ 0,08 (uma imagem) mais US$ 0,35 (um vídeo de 5 s), se fizer os dois. Na ElevenLabs, sai dos créditos do plano (pede o Pro ou maior).

Rode da pasta do estúdio em teste (um checkout de desenvolvimento, não o estúdio que um aluno usa). Se ele não passou pelo instalador, o `./estudio` responde `ESTUDIO_NAO_INSTALADO`: troque `./estudio` por `node kit/scripts/estudio.mjs` nos comandos abaixo (com o Node 22 e o FFmpeg do sistema).

1. Projeto de teste:
   ```
   ./estudio novo-projeto --titulo "teste ia paga" --caminho B
   ```
   Anote o nome que voltou em `dados.projeto` (abaixo, `P`).

2. Ligar e pôr a chave sem que ela apareça na tela nem no histórico:
   ```
   ./estudio ia-paga ligar --plataforma fal --resposta "teste autorizado com a conta de teste"
   ```
   Abre o arquivo `.ferramentas/ia-paga/chave-fal.txt`. Copie a chave do painel da fal (https://fal.ai/dashboard/keys) e cole na linha vazia, salve e feche. Sem editor, no Mac: copie a chave e rode `pbpaste >> .ferramentas/ia-paga/chave-fal.txt` (no Windows, no PowerShell: `Get-Clipboard | Add-Content .ferramentas/ia-paga/chave-fal.txt`). Nunca cole a chave na conversa com o assistente, nem num comando com `echo`. Use, de preferência, uma chave criada só para o teste.

3. Conferir a chave (não cobra):
   ```
   ./estudio ia-paga estado
   ./estudio ia-paga conferir --plataforma fal
   ```
   `tem_chave` igual a true, e o preço da conta em `dados.precos`.

4. Orçar e gerar uma imagem:
   ```
   ./estudio ia-paga orcar --projeto P --plataforma fal --tipo imagem --descricao "uma oficina mecânica pequena, bancada de ferramentas, um carro ao fundo, luz de fim de tarde" --nome oficina
   ./estudio ia-paga gerar --projeto P --pedido oficina --orcamento <dados.orcamento do orcar> --resposta "pode gerar, aceito o custo"
   ```
   Confira: `projetos/P/midia/oficina.jpg` existe, é vertical (1080 x 1920) e não tem pessoa, letreiro nem marca; `projetos/P/ia-paga/oficina.json` está `pronto`, com as palavras da resposta; o custo cobrado no painel da fal bate com o orçamento.

5. Vídeo (opcional): o mesmo com `--tipo video --duracao 5 --nome oficina-video`. Saem `midia/oficina-video.mp4` (sem som) e `midia/oficina-video.jpg`.

6. ElevenLabs (opcional, conta Pro ou maior, chave com a permissão de imagem e vídeo): repita os passos 2 a 4 com `--plataforma elevenlabs`. O orçamento diz que a plataforma não publica o custo; anote quantos créditos saíram no painel.

7. Usar o cenário: tela livre com `"camada": "atras"` e `assets/midia/oficina.jpg` cobrindo o quadro (exemplo em `guias/tela-livre.md`), `./estudio recortar` e `./estudio montar` num projeto com take.

8. Conferir que a chave não vazou: procure a chave (com a busca do editor, colando do painel) nos arquivos de `projetos/P/` e nas linhas que os comandos imprimiram. Não pode aparecer.

9. Limpar:
   ```
   ./estudio ia-paga esquecer-chave --plataforma fal
   ```
   Apague a chave de teste no painel da plataforma.

Anote no PR o custo cobrado de verdade ao lado do orçamento. Se diferir, corrija o catálogo.

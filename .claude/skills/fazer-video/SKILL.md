---
name: fazer-video
description: Transforma o vídeo gravado pelo aluno num Reel pronto para postar - corta pausas e erros, escreve a legenda, desenha as telas, monta, faz a prévia, escolhe a música com o aluno, confere tudo, passa no avaliador e entrega na pasta 3-videos-prontos. Use quando o aluno disser "faz meu vídeo", "gravei", "pus o vídeo na pasta", "edita meu vídeo", e para retomar um projeto parado entre o recebimento e a entrega.
---

# Fazer o vídeo

O aluno gravou. Você faz o resto. Ele só decide: o plano das cenas (só no caminho B), a prévia e a música. Qual vídeo (F-01b, F-01d), gravação de tela (F-01e) e regravar um trecho (F-03) só aparecem quando o caso exige. Todo o resto você decide pelas regras, sem perguntar.

O molde é o ponto de partida. Quando a cena pede mais, você desenha a tela, usa a gravação de tela do aluno e pesquisa a cara real do app citado (`guias/tela-livre.md`). As regras travam as decisões do aluno, a verdade e o resultado, não o seu jeito de criar.

Comandos: no Mac e no Windows com Git Bash, `./estudio <comando>`. No PowerShell do Windows, `.\estudio.cmd <comando>`. Sempre de dentro da pasta do estúdio. Leia só a última linha (JSON) e traduza o `codigo` pelo `kit/mensagens.json`, seguindo a `acao`. Exit 2 = reprovado: corrija pela causa e rode de novo.

No Codex: siga a regra única do CLAUDE.md, seção 5. Em resumo, `musica` pede internet; `abrir`, `amostras`, `telas`, `quadros`, `montar`, `previa`, `render`, `variantes`, `entregar` e `pacote-revisor` pedem para sair da área protegida. Avise antes com a frase de lá.

## Leia antes

- `minha-marca/briefing.json`, `minha-marca/marca.json` e, se existir, `minha-marca/aprendizados.md`.
- `guias/regras-de-producao.md`, `guias/camadas.md`, `guias/tela-livre.md`, `guias/textos-do-estudio.md` (F-00 a F-11), `guias/postagem.md`.
- O estilo do nicho do aluno em `guias/nichos/` (o `LEIA-ME.md` diz qual), ou `minha-marca/estilo-do-nicho.md`, se existir.
- As skills do HyperFrames, se você precisar de um detalhe do motor (GSAP, 3D, SVG): vêm com o pacote, em `node_modules/hyperframes`.

Sem `minha-marca/marca.json`: rode a skill `minha-marca` antes.

## Passo a passo

Mostre a linha de progresso do F-02 ao começar cada etapa (1 de 7 a 7 de 7). Sem pergunta.

### 1. Achar o projeto
- Projeto em andamento (`estado.etapa` entre `recebido` e `final`): continue de onde parou.
- Senão, o projeto mais recente com `etapa` = `gravacao` (caminho A).
- Se não houver: `./estudio novo-projeto --titulo "video-<AAAA-MM-DD>" --caminho B`.

### 2. Receber o vídeo
Rode `./estudio receber --projeto P`. Ele olha a pasta 2-videos-brutos e também os vídeos das últimas 24 horas na pasta Downloads (onde o AirDrop e o navegador salvam). No Mac, antes da primeira vez, avise: "O Mac pode perguntar se eu posso olhar a pasta Downloads. Pode permitir."
- Vídeo achado só em Downloads: diga o F-01d. "Sim": siga o que o resultado indica para trazer o arquivo (código e `acao` em `kit/mensagens.json`). "Não": siga como `SEM_VIDEO`.
- `SEM_VIDEO`: diga o F-01c e o F-00 no sentido do celular para o computador. Depois do "pronto", rode `receber` de novo.
- `dados.candidatos[]` com mais de um: abra as miniaturas de `projetos/P/bruto/candidatos/` e diga o F-01b. Depois rode `./estudio receber --projeto P --arquivo <nome escolhido>`.
- Um vídeo: diga o F-01 (duração do `bruto/origem.json`; tempo estimado: uns 15 minutos mais 1 minuto por minuto de vídeo).
- Avisos `VIDEO_DEITADO` e `VIDEO_LONGO`: diga o texto do código em palavras simples e siga a `acao`.

### 3. Escolher as falas (corte)
1. `./estudio transcrever --projeto P --fonte bruto`.
2. Leia `projetos/P/transcricao-bruta.json` e escreva `projetos/P/trechos.json`. Além das palavras, ela traz `fala`: onde há voz, medido pelo detector de fala (mais preciso que o tempo das palavras). Use `fala` para achar as pausas:
   - a melhor tomada de cada bloco (caminho A: compare com `roteiro.md`; prefira a mais firme e natural, não a mais longa);
   - sem respiro maior que 0,4 s dentro do trecho, a não ser a pausa de propósito (suspense, ou tempo para ler a prova na tela). Ela fica no meio do trecho: nas pontas o `cortar` apara o silêncio;
   - sem muleta ("é...", "tipo", "né" soltos, palavra repetida por gaguejo), sem falso começo, sem silêncio no fim;
   - começo e fim de trecho no silêncio entre dois pedaços de `fala`, nunca cortando sílaba. A folga exata de silêncio nas pontas o `cortar` acerta sozinho;
   - caminho B: pode reordenar para o melhor gancho ficar no começo (marque `motivo`);
   - pausa de respiração no meio de uma ideia, entre dois trechos seguidos do bruto: ponha `"emenda": "acelerada"` no trecho de depois. A pausa corre em vez de ser cortada e a cabeça não pula. Mudança de tomada, de assunto ou trecho reordenado fica em corte seco (sem o campo). O `cortar` decide se pode (regra 57).
3. F-03 só se um trecho mudar o sentido, ferir a verdade (afirmação sem prova, `palavras_proibidas`, `cuidados_do_nicho`) ou se não houver nenhuma tomada usável do gancho. Escolha de tomada comum nunca vira pergunta.
4. `./estudio cortar --projeto P`. Ele acerta as bordas pelo mapa da fala: estica o fim que caiu perto do fim de uma fala, apara o silêncio sobrando nas pontas e grava o que mudou em `corte/trechos-ajustados.json` (o seu `trechos.json` fica como está).
   - `TRECHOS_INVALIDOS`: uma borda corta uma palavra no meio. Mude para a pausa mais perto e rode de novo.
   - `RESPIRO_LONGO`: divida o trecho em dois, pulando a pausa, e rode de novo. Se a pausa é de propósito (suspense, ou tempo para ler a prova na tela), deixe.
   - `CORTE_JUSTO`: a borda ficou colada na fala. Abra a folha de quadros ou ouça esse instante; palavra cortada, mude a borda.
   - `SEM_MAPA_DE_FALA`: a transcrição é antiga. Rode o item 1 de novo e depois o `cortar`.
   - `PAUSA_NAO_ACELERADA`: a emenda pedida acelerada ficou seca, com o motivo (fala ou boca mexendo na pausa, começo do vídeo, pausa curta ou longa demais). Não é erro: siga. `BOCA_NAO_MEDIDA`: a medida da boca quebrou e as pausas ficaram secas; siga a `acao`. O plano do corte (de onde veio cada instante do take, em quadros inteiros) fica em `corte/trechos-ajustados.json`, e a conferência da boca lê dali.
   - O `cortar` também limpa o ruído de fundo da voz (ventilador, ar-condicionado, rua) e guarda a voz limpa para os próximos cortes. `VOZ_SEM_LIMPEZA`: o vídeo sai com o filtro simples; siga a `acao`.
   - O `cortar` também mede onde fica o rosto (`rosto.json`). Dali saem a altura da legenda (`dados.rosto.legenda_rosto_y_sugerida`), o centro do zoom e, em vídeo deitado, o recorte 9:16 em cima do rosto. `ROSTO_NAO_MEDIDO`: siga a `acao`. Projeto cortado antes disso: `./estudio rosto --projeto P`.
5. `./estudio transcrever --projeto P --fonte take`.
6. **Gravação de tela.** Se a fala mostra algo na tela do computador ou do celular (um app, um site, uma conta), diga o F-01e uma vez. Com o arquivo: confira os quadros (senha, chave, e-mail, nome de cliente, notificação pessoal) e prepare o trecho com `./estudio midia --projeto P --arquivo "<arquivo>" --nome <nome> --de <s> --ate <s> [--velocidade N] [--corte x,y,l,a]`. Ela entra como tela `midia` no passo 5b.

### 4. Conferir a legenda
1. Compare `transcricao-take.json` palavra por palavra com o roteiro (caminho A) e com o briefing: nome da marca, @, palavra do pedido, termos obrigatórios, números.
2. Escreva `projetos/P/correcoes.json` (`[]` se nada mudar). Corrija só o que o transcritor errou, nunca o jeito de falar do aluno. Nome de app que ele falou fica como ele falou: o app vai em `apps_reais`, não vira "o aplicativo".
   - Se `cta.por_video` = `true` no briefing, a palavra do pedido e o presente saem desta fala. Use os dois no `cta` e na tela `cta` do `cenas.json` e na `postagem.txt`. Não grave no briefing.
3. `./estudio aplicar-correcoes --projeto P`. Correção que não casou vira aviso: confira o `inicio` e rode de novo.
4. `./estudio estado --projeto P --etapa alinhamento`.

### 5. Caminho B: roteiro, plano e GATE 1
Só quando o vídeo foi gravado sem roteiro nosso (`caminho` = `B`).
1. Escreva `projetos/P/roteiro.md` a partir da fala, pelo molde.
2. Confira a verdade: toda afirmação tem prova no briefing? Pedido para a IA ensinado na fala: rode o pedido, sem usar nada do briefing (regra 23). Se ele não faz o que a fala diz, é afirmação falsa: F-03. Se houver afirmação sobre o público, rode a skill `avaliar`, tipo `premissa`. Se cair, F-03 para regravar o trecho, ou tire o trecho.
3. Escreva `cenas.json` (com os tempos do take) e `cenas.md`, pelo guia de `guias/camadas.md`. Ao escrever o gancho escrito (`titulo_gancho`), antes do F-04, siga as regras 11 e 16: pelo menos 6 candidatos, o teste do dedo e, quando der, o resultado no quadro 0. Depois do F-04 aprovado, ele não muda.
4. `./estudio telas --projeto P` até passar. `./estudio amostras --tipo estilo --projeto P`. Depois `./estudio pagina-de-aprovacao --projeto P` (abre a página do vídeo no papel). Nunca abra `roteiro.md` nem `cenas.md` para o aluno.
5. F-04. Mudança pedida: aplique e mostre só o que mudou. "Trocar o estilo": `amostras` de novo.
6. Com o "Aprovar" do aluno: `./estudio estado --projeto P --gate cenas=aprovado --resposta "<palavras do aluno>"`. Sem resposta dele, não há aprovação: um pedido geral como "faz o vídeo completo" não conta.

### 5b. Telas que provam (os dois caminhos)
Para cada app, site ou ação que a fala cita:
1. Há gravação de tela do aluno (passo 3.6)? Use em `midia`.
2. Senão, pesquise a referência real (site oficial, print público, documentação) e desenhe uma tela `livre` com movimento: a janela chegando, o texto sendo digitado, a caixinha aprovada, o resultado aparecendo. Siga `guias/tela-livre.md`.
3. App que o aluno usa vai em `apps_reais`, com a `referencia` e o `porque`.
4. Pense no vídeo todo como um diretor: a forma que vira a próxima, a câmera que se aproxima, o 3D que dá profundidade. O repertório está em `guias/tela-livre.md`. Cada efeito tem função.
5. **Efeitos de cena.** Rode `./estudio efeitos` e leia o "quando usar" de cada um. Ponha `efeito` só nas cenas de rosto cheio em que a fala fica mais clara com ele, com o `porque` escrito (regras 54 a 56 e "Efeitos de cena" em `guias/camadas.md`). Fala que é uma lista de verdade pode ganhar `serie` e, no fim, uma tela `checklist`.

No caminho B, faça isto antes do F-04 (passo 5.3), para o aluno aprovar o plano já com as telas certas. No caminho A, troque a tela do plano pela gravação ou pela tela livre e mostre na prévia (GATE 2).

### 6. Alinhar
`./estudio alinhar --projeto P`. Ele acerta os tempos das cenas e das ênfases pela fala real. Para cada aviso de cena sem casamento, ajuste a `fala` da cena em `cenas.json` ao que foi dito e rode de novo. Atualize `cenas.md` se mudou algo que o aluno viu.

### 7. Telas, montagem e conferência dos quadros
1. `./estudio telas --projeto P` (de novo, com os tempos reais).
   - Tem efeito com recorte ou tela livre com `"camada": "atras"` ou `"mao_na_frente"`? `./estudio recortar --projeto P`. Antes, avise: "Agora vou recortar você do fundo nas cenas com efeito. Leva alguns minutos." Na primeira vez ele baixa um modelo (~170 MB). Depois, abra para você (não para o aluno) cada `recorte/<cena>-tira.jpg` e confira orelha, cabelo e camiseta quadro a quadro. No Mac há a opção `--motor mac` (recorte do próprio macOS, sem baixar nada, borda nítida sem halo, mas orelha e cabelo ainda piscam mais); use só se o halo do recorte de sempre incomodar, e compare as duas tiras. A escolha fica guardada no projeto até `--motor padrao`. Camiseta com buraco que aparece e some por alguns quadros, no recorte do Mac: rode de novo com `--tronco <de>-<até>` (segundos do take) só nesse trecho (camiseta parada, não trecho com gesto; vale só nas cenas em que ele cai; as outras mantêm o conserto que tinham); rodar de novo sem ele mantém o conserto. Se vier `RECORTE_TRONCO_SEM_MAC`, `RECORTE_TRONCO_FORA` ou `RECORTE_TRONCO_SEM_CONSERTO`, o conserto não foi feito: não diga que consertou.
   - Tem tela livre com `"maos": true` ou `"mao_na_frente"`? `./estudio maos --projeto P` (cerca de 1 minuto para cada 5 s de tela), sempre depois do `recortar`: com `"mao_na_frente"`, ele grava também o vídeo só da mão, que sai do recorte. `MAO_POUCO_VISTA`: olhe os quadros daquele trecho e ajuste o tempo da tela para quando a mão aparece.
   - Tem efeito ou som que dispara num gesto (lista `gestos` no `cenas.json`)? `./estudio gestos --projeto P`. Abra cada tira `gestos/<id>.jpg` (o quadro contornado é o do gesto) e, se o gesto acontece ali, `./estudio gestos --projeto P --conferido todos` (sem isso a prévia e o render reprovam; com `--instante`, olhe a tira nova antes de conferir). `GESTO_NAO_MEDIDO`: olhe a tira do trecho, ache o quadro e rode `--instante <id>=<segundos>`. Nunca estime o instante nem pergunte segundos ao aluno. Veja `guias/tela-livre.md`.
2. `./estudio montar --projeto P`. `ZOOM_SECO_FORA_DO_CORTE`: troque a `abertura` da cena por `punch` ou `lento`, ou faça a cena começar no corte seco indicado, e rode de novo.
3. `./estudio quadros --projeto P --fonte comp --momentos cenas,transicoes`.
4. Olhe a folha de quadros e os quadros um por um, procurando:
   - sobras esmaecidas da tela anterior;
   - tela branca ou vazia;
   - texto fora da zona segura (a sobreposição marca);
   - legenda em cima do gancho escrito, de uma tela solta ou do selo do pedido: ponha `legenda_rosto_y` (regra 39). Legenda na boca o `montar` já reprova (`LEGENDA_NA_BOCA`);
   - rosto pequeno, cortado ou emoldurado;
   - trecho parado mais de 2 s;
   - tela livre: letra pequena demais para o celular, contraste fraco, legenda passando por cima do que importa;
   - gravação de tela: dado pessoal à mostra, parte importante cortada pelo `encaixe`;
   - o mesmo preço, nome ou data diferente em duas telas ou na fala, e preço que não deixa claro se é por mês ou total (regra 41);
   - tela que muda de dono sem dizer de quem é (`guias/tela-livre.md`);
   - efeito de cena: o texto que devia ficar atrás da cabeça está atrás, o rosto ficou livre, a saída é limpa antes da próxima cena. A folha já traz a chegada, o meio e a saída de cada efeito;
   - rosto de outro momento enquanto a voz fala (replay, "antes e depois", tela dividida com outro trecho): troque por mãos, tela ou o rosto ao vivo (regra 58);
   - tela livre ou efeito que troca o ponto de foco do zoom (o ponto que fica parado) no meio da fala ou nos primeiros 6 s: só em corte seco (regra 34; o `montar` não confere isso).
5. Achou: corrija em `cenas.json` (tempo, faixa, tela, zoom) e repita de 1 a 4. No máximo 3 vezes. Se sobrar defeito, ele vai para o avaliador.

### 8. GATE 2: a prévia
Antes da prévia, corrija em silêncio tudo o que já se sabe que mexe na imagem (defeitos do passo 7). Assim a prévia é mostrada uma vez.
1. `./estudio previa --projeto P`. Ele roda a checagem de marca antes. `MARCA_REPROVADA`: leia `projetos/P/checagem-marca.json`, corrija a causa (cor ou termo proibido) e rode de novo. `POUCO_ESPACO_RENDER`: rode `./estudio espaco` e siga a skill `consertar`.
   - **Boca contra voz.** Depois de montar e antes de abrir, a prévia confere, quadro a quadro, se a boca na tela é a da palavra que se ouve (leva um minuto a mais na primeira vez). `BOCA_FORA_DA_VOZ`: o vídeo não abre. Leia `dados.trechos`, olhe esses segundos nos quadros e corrija pela causa, como a ação do código manda (pausa acelerada ou boca mexendo na pausa vira seca; replay de verdade sai da tela), e rode a prévia de novo. Mão ou objeto na frente da boca não é replay: não tire o efeito por isso. Falso alarme visto nos quadros: `--boca-conferida "<o que viu, citando o segundo em que cada trecho começa>"`; sem citar todos, reprova de novo. O aluno nunca vê uma prévia com a boca fora da voz. `SINCRONIA_NAO_CONFERIDA`: a medida não rodou; olhe a boca ampliada nos quadros com fala antes do F-05. Para conferir outro arquivo do projeto: `./estudio sincronia --projeto P --arquivo final.mp4`.
2. Diga o F-05.
3. "Quero mudar uma coisa": aplique, volte ao passo 7 e mostre a nova prévia.
4. "Aprovar": `./estudio estado --projeto P --etapa trilha --gate previa=aprovado --resposta "<palavras do aluno>"`. A partir daqui, **a imagem está congelada**. Se a imagem precisar mudar depois (avaliador, QA), junte todas as mudanças e mostre **uma única** nova prévia (F-05, com "É a última prévia"). Nunca reabra a prévia mais de uma vez depois da aprovação.

### 9. Render sem música
`./estudio render --projeto P`. Gera `sem-trilha.mp4`. `PREVIA_NAO_APROVADA`: volte ao passo 8.

### 10. A música (pula se `musica.preferencia` = `nunca`)
1. Monte a busca em inglês, de 2 a 4 palavras, coerente com o `tom`: `calmo` "calm ambient piano", `animado` "upbeat electronic groove", `divertido` "playful quirky", `direto` "minimal beat". Ajuste ao assunto.
2. `./estudio musica --projeto P --busca "<termos>" --quantas 3`. `LIMITE_OPENVERSE`: espere 1 minuto e tente uma vez; se falhar, siga sem música e avise o aluno em uma frase. `SEM_MUSICA_BOA`: troque os termos e tente de novo, até 2 vezes.
3. `./estudio variantes --projeto P`. Ele testa cada música no celular e copia só as aprovadas para `projetos/P/escolha-da-musica/musica-1..3.mp4`, abre essa pasta e grava `escolha-da-musica/escolhas.json` (`musica`, `opcao`, `esquema`, `descricao`). Nunca abra a pasta `trilha`.
4. Se sobrarem menos de 3: `./estudio musica --projeto P --busca "<outros termos>" --quantas 3 --acrescentar` (não apaga as boas) e `./estudio variantes --projeto P` de novo. No máximo 2 vezes. Com 1 ou 2, mostre as que houver.
5. Diga o F-06 com a `descricao` de cada uma, sem inventar como ela soa, e logo depois o F-00 no sentido do computador para o celular. Recomende (★) a primeira da lista, salvo se o título dela brigar com o `tom`.
6. Escolha "música N": pegue em `escolhas.json` a linha com `musica` = N e rode `./estudio mixar --projeto P --opcao <opcao> --esquema <esquema> --resposta "<palavras do aluno>"`. "Sem música": `./estudio mixar --projeto P --sem-musica --resposta "<palavras do aluno>"`. Nunca escolha a música no lugar dele.
7. Se `musica.preferencia` = `nunca`: `./estudio mixar --projeto P --sem-musica --resposta "preferência do briefing: nunca"` direto, sem perguntar.
8. `MIXAGEM_FORA_DO_ALVO`: siga a ação do código.

### 11. Conferência técnica
`./estudio qa --projeto P`. Item reprovado: leia `projetos/P/qa/relatorio.json`, corrija pela causa (som: mixar de novo; imagem: só com novo F-05) e rode de novo. Nunca entregue com QA reprovado.

### 12. O avaliador do vídeo
1. Rode a skill `avaliar`, tipo `video`, rodada 1.
2. Abaixo de 8,5 ou "parece cópia" = sim: confira cada problema, corrija e rode a rodada seguinte. Lembre: mexer só em som e texto não passa de uns 8. Para passar de 8,5, mexa na imagem (gancho, trecho parado, zoom). Junte todas as correções de imagem das rodadas e mostre uma única nova prévia (F-05) antes de entregar, não uma por rodada. Aprovada essa prévia, rode `render` e `mixar` de novo com a mesma música e o mesmo esquema já escolhidos, sem perguntar, e o `qa`.
3. No máximo 3 rodadas. Abaixo de 8,5 na terceira: F-07, sempre, mesmo que o aluno tenha pedido antes para você decidir tudo. "Regravar o trecho": diga o que falar, em uma frase, e volte ao passo 2 quando o vídeo novo chegar. "Trocar o assunto": rode a skill `criar-roteiro`. "Postar assim": `./estudio estado --projeto P --gate postar_assim=sim --resposta "<palavras do aluno>"` e siga.

### 13. Entrega
1. `./estudio creditar --projeto P`.
2. Escreva `projetos/P/postagem.txt` seguindo `guias/postagem.md` (com o crédito da música CC BY, se houver).
3. `./estudio contar-legenda --arquivo projetos/P/postagem.txt`. Corrija cada item de `problemas` e rode de novo.
4. `./estudio qa --projeto P --arquivo final.mp4`.
5. `./estudio entregar --projeto P`. `NOTA_ABAIXO_DO_MINIMO`, `AVALIACAO_FALTANDO` ou `PREVIA_NAO_APROVADA`: volte ao passo que o código indica. Nunca diga que o vídeo está pronto sem contar a nota do avaliador.
6. Diga o F-08, com o texto de `postagem.txt` inteiro na conversa, pronto para copiar. Logo depois, o F-00 no sentido do computador para o celular.

## O que você nunca pergunta

Formato, fps, codec, volume, filtros; tamanho, posição e animação de legenda, cartão, faixa e zoom; quais efeitos e onde; onde cortar e qual tomada (só se duas forem equivalentes e mudarem o sentido); nomes de arquivo e ferramentas; se roda conferência ou avaliador (roda sempre); correção óbvia de transcrição; "posso seguir?" depois de um gate aprovado.

## Pedidos pagos

Se o aluno pedir voz gerada, avatar, música paga ou qualquer serviço de nuvem: F-09. Voz sintética, rosto simulado e filtro de rosto o estúdio não faz.

Nada pago sem você ligar e confirmar. A única IA paga que o estúdio sabe usar é o cenário de um lugar, com a conta do próprio aluno na fal ou na ElevenLabs, e ela vem desligada:
1. Só se o aluno pedir (F-09, opção 2, ou ele chegar dizendo que tem conta e quer o fundo de um lugar). Ligar: F-10 e `./estudio ia-paga ligar`.
2. Escreva a descrição do lugar vazio, concreta e sem marca nem pessoa ("uma oficina mecânica pequena, bancada de ferramentas, um carro ao fundo, luz de fim de tarde"). Prefira `--tipo imagem`: é mais barata e o cenário fica firme atrás da pessoa.
3. `./estudio ia-paga orcar --projeto P --plataforma <fal|elevenlabs> --tipo imagem --descricao "<o lugar>" --nome <nome>`. Não usa a internet.
4. F-11 com `dados.custo` e `dados.o_que_sai`. Só com o OK dele: `./estudio ia-paga gerar --projeto P --pedido <nome> --orcamento <dados.orcamento> --resposta "<as palavras dele>"`. O `--orcamento` é o número do orçamento que virou o F-11: se você orçou de novo depois, mostre o F-11 novo antes de gerar.
5. O arquivo sai em `midia/` (`dados.arquivo.imagem`). Use como cenário: tela livre com `"camada": "atras"` e a imagem cobrindo o quadro (`guias/tela-livre.md`), depois `./estudio recortar`.
6. Na legenda, diga que o cenário foi feito com IA (`guias/postagem.md`).

Se um código `IA_PAGA_*` aparecer, siga a ação dele. Na dúvida, o cenário desenhado na tela livre é sempre o caminho grátis.

Se o aluno pedir para desligar: `./estudio ia-paga desligar --plataforma <id>` (ou `--todas`). Para tirar a chave do computador: `./estudio ia-paga esquecer-chave --plataforma <id>`, e diga que, para cancelar de vez, ele apaga a chave no site da plataforma.

## Saídas

`projetos/P/`: `bruto/`, `midia/`, `telas-livres/`, `transcricao-bruta.json`, `trechos.json`, `take.mp4`, `voz.wav`, `transcricao-take.json`, `correcoes.json`, `transcricao.json`, `cenas.json`, `cenas.md`, `telas/`, `comp/`, `quadros/`, `checagem-marca.json`, `previa.mp4`, `sem-trilha.mp4`, `trilha/`, `final-mix.mp4`, `qa/`, `revisor/`, `revisao-video-N.md`, `final.mp4`, `postagem.txt`. Em `3-videos-prontos/`: o vídeo, a capa e a legenda.

## Onde você para e pergunta

F-04 (só caminho B), F-05, F-06. Quando o caso exige: F-01b, F-01d, F-01c, F-01e, F-03, F-07, F-09, e F-10 e F-11 (só quando o aluno pediu IA paga). Nada mais.

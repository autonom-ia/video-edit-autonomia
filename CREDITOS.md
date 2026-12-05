# Créditos

O Estúdio de Reels é MIT, © 2026 Autonom.ia (veja `LICENSE`).
Ele usa peças de outras pessoas. Cada uma segue a própria licença.

- **Versionado**: o arquivo está dentro deste repositório.
- **Baixado**: o arquivo não está aqui. Ele é baixado na máquina do aluno, na instalação ou no uso, e só com a licença do aluno.

Os textos integrais das licenças das peças versionadas, e das que exigem aviso, ficam em `licencas/`.

## Peças versionadas

| Peça | O que faz aqui | Licença | Origem | Texto da licença |
|---|---|---|---|---|
| SFX Kit (14 sons) | Sons dos movimentos do vídeo, em `kit/sfx/` (só renomeados; mapa em `kit/sfx/LEIA-ME.txt`) | CC0 1.0 | Wyzowl, https://huggingface.co/datasets/wyzowl/sfx-kit | `licencas/CC0-wyzowl-sfx-kit.txt` |
| Space Grotesk | Fonte de título (par de fontes) | SIL OFL 1.1 | Google Fonts, https://github.com/google/fonts/tree/main/ofl/spacegrotesk | `licencas/OFL-space-grotesk.txt` e `kit/fontes/space-grotesk/OFL.txt` |
| Inter | Fonte de leitura (par de fontes) | SIL OFL 1.1 | Google Fonts, https://github.com/google/fonts/tree/main/ofl/inter | `licencas/OFL-inter.txt` e `kit/fontes/inter/OFL.txt` |
| Fraunces | Fonte de título (par de fontes) | SIL OFL 1.1 | Google Fonts, https://github.com/google/fonts/tree/main/ofl/fraunces | `licencas/OFL-fraunces.txt` e `kit/fontes/fraunces/OFL.txt` |
| Nunito | Fonte de título e leitura (par de fontes) | SIL OFL 1.1 | Google Fonts, https://github.com/google/fonts/tree/main/ofl/nunito | `licencas/OFL-nunito.txt` e `kit/fontes/nunito/OFL.txt` |
| bolo-de-camadas | Método das 5 camadas de edição, adaptado no molde de composição (`kit/molde/reel/`) e nos guias `guias/camadas.md` e `guias/tela-livre.md` (repertório de movimento); estilos por nicho copiados em `guias/nichos/`, só com um cabeçalho a mais | MIT, © 2026 Cauhi (cauhi.com) | https://github.com/pcauhi/bolo-de-camadas | `licencas/MIT-bolo-de-camadas.txt` |
| instagram-agent-skill | Fórmulas de gancho (1 a 26) e regras de naturalidade, traduzidas e adaptadas nos guias (`guias/ganchos.md`, `guias/naturalidade.md`). As fórmulas 27 e 28 e as variantes da 14 e da 26 são do estúdio | MIT, © 2026 Jake Schincariol | https://github.com/Jakeschincariol/instagram-agent-skill | `licencas/MIT-instagram-agent-skill.txt` |
| Registro de peças do HyperFrames | Tempo, curvas e técnica de várias peças (camcorder-hud, paper-collage-reveal, headline-slam, vfx-shatter, vfx-liquid-glass, camera-dolly-zoom e outras; a lista por efeito está no campo `referencia` de cada `kit/efeitos/*.json`), refeitos do zero em CSS, SVG e GSAP nos efeitos de cena. Nenhum arquivo do registro foi copiado | Apache 2.0 | https://github.com/heygen-com/hyperframes (registry) | `licencas/Apache-2.0-hyperframes.txt` |
| YuNet (`face_detection_yunet_2023mar.onnx`, 227 KB, sha256 `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`) | Acha o rosto no take (`kit/py/rosto.py`): altura da legenda, centro do zoom e recorte de vídeo deitado | MIT, © 2020 Shiqi Yu | OpenCV Zoo, https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet | `licencas/MIT-yunet.txt` |
| three.js 0.187.0 (`kit/vendor/three/three.min.js`, 736 KB, sha256 `436e195925bd7ed4b03fed6680e5ba51a10b50a3d48f1a8962bbcd071668db01`) | Objeto 3D na tela livre. É o pacote npm `three` num arquivo só, com `RoundedBoxGeometry` e `RoomEnvironment` dos exemplos oficiais (como foi feito: `kit/vendor/three/LEIA-ME.txt`). O `montar` copia para o vídeo só quando a tela cita `THREE` | MIT, © 2010-2026 three.js authors | https://github.com/mrdoob/three.js | `licencas/MIT-three.txt` |
| MediaPipe Hands, versão ONNX (`palm_detection_mediapipe_2023feb.onnx`, 3,9 MB, sha256 `78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c`; `handpose_estimation_mediapipe_2023feb.onnx`, 4,1 MB, sha256 `db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c`) | Acha as mãos em cada quadro (`kit/py/maos.py`), para o objeto da tela livre seguir a mão. As contas de antes e depois do modelo foram refeitas só com numpy, a partir do `mp_palmdet.py` e do `mp_handpose.py` do OpenCV Zoo | Apache 2.0 (modelos do Google MediaPipe, convertidos pelo OpenCV Zoo) | OpenCV Zoo, https://github.com/opencv/opencv_zoo/tree/main/models/palm_detection_mediapipe e https://github.com/opencv/opencv_zoo/tree/main/models/handpose_estimation_mediapipe | `licencas/Apache-2.0-mediapipe-hands.txt` |

As fontes são variáveis (`*-Variable.ttf`). Foram copiadas sem modificação.

## Peças baixadas na máquina do aluno

| Peça | Versão | O que faz aqui | Licença | Quem baixa | Texto da licença |
|---|---|---|---|---|---|
| HyperFrames | 0.9.20 (npm `hyperframes`) | Motor de render do vídeo (HTML para MP4) | Apache 2.0 | npm, pelo `package.json` | `licencas/Apache-2.0-hyperframes.txt` (com aviso de dependência) |
| Skills do HyperFrames | as da versão acima | Instruções do motor para o assistente | as do HyperFrames | o próprio HyperFrames | no pacote |
| Modelo de recorte `u2net_human_seg` (~170 MB) e onnxruntime-node | os que o `hyperframes remove-background` pedir | Recorta a pessoa do fundo nos efeitos de cena (`./estudio recortar`) | Apache 2.0 (modelo U²-Net) e MIT (onnxruntime) | o próprio HyperFrames, no primeiro recorte | no pacote baixado |
| Recorte de pessoa e movimento do macOS (Vision) | os do macOS do aluno (12 ou mais) | Recorte firme no Mac (`kit/mac/recorte-firme.swift`, compilado no computador do aluno com as ferramentas da Apple) | parte do macOS | o próprio sistema; nada é baixado | não se aplica |
| chrome-headless-shell | a que o HyperFrames pedir | Navegador escondido que fotografa cada quadro e as telas | licenças do Chromium (BSD-3 e outras) | o próprio HyperFrames | no pacote baixado |
| GSAP | 3.14.2 (npm `gsap`) | Animação da composição e das telas livres (com os plugins SplitText, MorphSVG, DrawSVG e outros, que fazem parte do mesmo pacote); copiado de `node_modules` para a pasta do vídeo na montagem, só o que o vídeo usa | GSAP Standard "no charge" License, https://gsap.com/standard-license | npm, pelo `package.json` | no pacote |
| faster-whisper | 1.2.1 (PyPI) | Transcrição palavra por palavra, no computador do aluno | MIT, © 2023 SYSTRAN | uv, pelo `pyproject.toml` | `licencas/MIT-faster-whisper.txt` |
| Silero VAD (modelo `silero_vad_v6.onnx`) | o que vem dentro do faster-whisper acima | Mapa de onde há voz no vídeo bruto; o `cortar` usa para acertar as bordas dos trechos | MIT | vem com o faster-whisper | https://github.com/snakers4/silero-vad/blob/master/LICENSE |
| DPDFNet (`onnx/dpdfnet2_48khz_hr.onnx`, 10 MB, revisão `dd6818d00f50c836fed43a6243ebe49116de5964`, sha256 `7f0575a5cec0ba4ffd8f8bd657e06d007e4ccdd955d76faab922b9d3291dc14b`) | o da revisão fixa | Limpa o ruído de fundo da voz no `cortar` (`kit/py/limpar_voz.py`, inferência refeita só com numpy e onnxruntime) | Apache-2.0, Ceva | `./estudio preparar-fala` (ou o `cortar`, na primeira vez), do Hugging Face `Ceva-IP/DPDFNet` | `licencas/Apache-2.0-dpdfnet.txt` |
| Modelo de fala (large-v3-turbo ou small) | conversão para faster-whisper | O "ouvido de texto" usado pelo faster-whisper | MIT (pesos Whisper da OpenAI) | `./estudio preparar-fala` | no repositório do modelo |
| earshot | commit `4ac3d2ac2b151e1c23376f9ce7f3047a17050013` | "Ouvido de som": critica a mixagem e escolhe trilha (opcional) | MIT, © 2026 Leon Lin | instalador, via `uv tool install` | `licencas/MIT-earshot.txt` |
| Modelos do earshot | os que `earshot doctor --fetch` pedir | Usados pelo earshot | conforme o projeto earshot | `earshot doctor --fetch` | no projeto earshot |
| Música da trilha | uma por vídeo | Trilha de fundo | só CC0 ou CC BY (sem NC e sem ND) | `./estudio musica`, pela API do Openverse (https://openverse.org) | o crédito vai no texto do post e nos metadados do MP4 (`./estudio creditar`) |
| Vídeos de referência | os da lista `1-referencias/links.json` | Estudo de ritmo e edição ("referência é régua, não molde") | dos criadores; não são redistribuídos | `./estudio referencias`, com o yt-dlp | não se aplica |
| Node.js | `NODE_VERSAO` em `instalar/versoes.env` | Roda os comandos do estúdio | MIT | instalador | no pacote |
| uv e Python 3.12 | `UV_VERSAO` em `instalar/versoes.env` | Ambiente da transcrição | uv: MIT ou Apache 2.0; Python: PSF | instalador | nos pacotes |
| FFmpeg e FFprobe | `FFMPEG_VERSAO` em `instalar/versoes.env` (no Windows ARM, ramo 8.1 da BtbN: `FFMPEG_WIN_URL_ARM64`) | Corte, mixagem, medição e conferência do vídeo | builds GPL (martin-riedl no Mac, Gyan e BtbN no Windows) | instalador | no pacote |
| yt-dlp | `YTDLP_VERSAO` em `instalar/versoes.env` | Baixa os vídeos de referência | Unlicense | instalador | no pacote |
| GitHub CLI (gh) | `GH_VERSAO` em `instalar/versoes.env` | Baixa o estúdio de um repositório privado (só quando preciso) | MIT | comando único de instalação | no pacote |

## O que nunca entra

- Vídeo, música ou imagem de terceiros dentro do repositório.
- Voz sintética, rosto simulado ou serviço pago ligado sem o aluno ligar e confirmar. A IA paga opcional (`./estudio ia-paga`, cenário de um lugar) usa a conta do próprio aluno na fal ou na ElevenLabs: o estúdio não traz chave, crédito nem conta de ninguém, e o que a plataforma gera segue os termos dela.

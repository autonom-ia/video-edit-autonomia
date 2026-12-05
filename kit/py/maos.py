"""Onde estão as mãos em cada quadro: detector de palma e pontos da mão do MediaPipe,
na versão ONNX do OpenCV Zoo (Apache-2.0), rodando no onnxruntime. Sem OpenCV, sem rede, sem GPU.

Uso:
  python maos.py --entrada take.mp4 --saida maos.json [--trechos 0.5-5.7,6.1-11.2]
                 [--passo 1] [--rotacao 90]

Saída (posições em pixels do vídeo já girado; t em segundos do arquivo):
  {"modelo": "mediapipe-hands-2023feb", "largura": 1080, "altura": 1920, "fps": 30.0,
   "quadros": [{"t": 0.0, "maos": [{"conf": 0.97, "palma": [520, 1400], "tamanho": 180,
                "angulo": -12.5, "pontos": [[x, y], ... 21 pontos]}]},
               {"t": 0.033, "maos": []}]}

- "pontos" segue a numeração do MediaPipe: 0 é o pulso, 4 a ponta do polegar, 8 a do indicador,
  12 a do médio, 16 a do anelar e 20 a do mindinho. 5, 9, 13 e 17 são as juntas da base dos dedos.
- "palma" é o meio da palma (média do pulso e das quatro juntas da base).
- "tamanho" é a distância do pulso à base do dedo médio, em pixels: cresce quando a mão chega perto.
- "angulo" é para onde os dedos apontam, em graus: 0 é para cima, positivo gira no sentido horário.
- As mãos de cada quadro vêm da esquerda para a direita da tela.

Os dois modelos (4 MB cada) vêm com o estúdio em kit/py/modelos.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import av
import numpy as np
import onnxruntime as ort

PASTA_MODELOS = Path(__file__).parent / "modelos"
MODELO_PALMA = PASTA_MODELOS / "palm_detection_mediapipe_2023feb.onnx"
MODELO_MAO = PASTA_MODELOS / "handpose_estimation_mediapipe_2023feb.onnx"

LADO_PALMA = 192  # entrada fixa do detector de palma
LADO_MAO = 224  # entrada fixa do modelo de pontos
NOTA_PALMA = 0.5
NOTA_MAO = 0.6
# Palma vista de lado ou para cima (a "bandeja") sai com nota baixa no detector de palma, mas o
# modelo de pontos confirma a mão com certeza alta. Palma fraca vale se o modelo de pontos passar
# desta nota mais alta. Medido no teste de gestos de 04/12: bandeja com palma 0,06 a 0,15 e mão
# 0,8 a 0,95; quadros sem mão nenhuma não passam.
NOTA_PALMA_FRACA = 0.05
NOTA_MAO_COM_PALMA_FRACA = 0.8
CANDIDATAS = 4
SOBREPOSICAO_MAXIMA = 0.3
# parte da caixa menor dentro da maior a partir da qual as duas são a mesma mão
MESMA_MAO = 0.4
MAOS_POR_QUADRO = 2
# Da palma à mão inteira (valores do MediaPipe, os mesmos do OpenCV Zoo): a caixa dos pontos da
# palma, já endireitada, sobe 0,4 do próprio tamanho na direção dos dedos e cresce 3 vezes.
DESLOCAR_PARA_OS_DEDOS = 0.4
AUMENTAR_CAIXA = 3.0
PULSO, BASE_DO_MEDIO = 0, 2  # índices entre os 7 pontos que o detector de palma devolve
PONTOS_DA_PALMA = (0, 5, 9, 13, 17)  # índices entre os 21 pontos da mão


def ancoras():
    """As 2016 âncoras do detector de palma (MediaPipe SSD, entrada 192): grade 24x24 com 2 por
    célula e grade 12x12 com 6 por célula, centro de cada célula, em fração da imagem."""
    lista = []
    for celulas, por_celula in ((24, 2), (12, 6)):
        for lin in range(celulas):
            for col in range(celulas):
                for _ in range(por_celula):
                    lista.append(((col + 0.5) / celulas, (lin + 0.5) / celulas))
    return np.array(lista, dtype=np.float32)


ANCORAS = ancoras()


def preparar_palma(rgb_pequeno):
    """Quadro já encolhido (lado maior 192) no meio de um quadrado preto 192x192.
    Devolve a entrada do modelo e a sobra à esquerda e em cima, em pixels da entrada."""
    a, l = rgb_pequeno.shape[:2]
    esq, topo = (LADO_PALMA - l) // 2, (LADO_PALMA - a) // 2
    tela = np.zeros((LADO_PALMA, LADO_PALMA, 3), dtype=np.float32)
    tela[topo : topo + a, esq : esq + l] = rgb_pequeno.astype(np.float32) / 255.0
    return tela[None], (esq, topo)


def decodificar_palmas(caixas_delta, notas_brutas, escala, sobra):
    """Caixas [x1, y1, x2, y2] e os 7 pontos de cada palma, em pixels do quadro original.
    escala: pixels do original por pixel da entrada. sobra: (esquerda, topo) da entrada."""
    notas = 1.0 / (1.0 + np.exp(-np.clip(notas_brutas.astype(np.float64), -80, 80)))
    centro = caixas_delta[:, 0:2] / LADO_PALMA + ANCORAS
    meio = caixas_delta[:, 2:4] / LADO_PALMA / 2
    sobra = np.array(sobra, dtype=np.float64)
    para_original = lambda frac: (frac * LADO_PALMA - sobra) * escala  # noqa: E731
    caixas = np.concatenate([para_original(centro - meio), para_original(centro + meio)], axis=1)
    pontos = caixas_delta[:, 4:18].reshape(-1, 7, 2) / LADO_PALMA + ANCORAS[:, None, :]
    pontos = (pontos * LADO_PALMA - sobra) * escala
    return caixas, pontos, notas


def sem_repetidos(caixas, notas):
    """NMS simples: fica a caixa de nota maior entre as que se sobrepõem. caixas: [x1, y1, x2, y2]."""
    ordem = list(np.argsort(-notas))
    ficam = []
    while ordem:
        i = ordem.pop(0)
        ficam.append(i)
        resto = []
        for j in ordem:
            iw = max(0.0, min(caixas[i][2], caixas[j][2]) - max(caixas[i][0], caixas[j][0]))
            ih = max(0.0, min(caixas[i][3], caixas[j][3]) - max(caixas[i][1], caixas[j][1]))
            inter = iw * ih
            area = lambda c: max(0.0, c[2] - c[0]) * max(0.0, c[3] - c[1])  # noqa: E731
            uniao = area(caixas[i]) + area(caixas[j]) - inter
            if uniao <= 0 or inter / uniao <= SOBREPOSICAO_MAXIMA:
                resto.append(j)
        ordem = resto
    return ficam


def sobrepoe(caixa, outras) -> bool:
    """A caixa é a mesma mão que alguma das outras? Vale a parte da caixa menor que fica dentro da
    maior: duas palmas candidatas da mesma mão dão uma caixa grande e outra pequena dentro dela,
    e pela sobreposição comum (interseção sobre união) a pequena passava como outra mão."""
    area = lambda c: max(0.0, c[2] - c[0]) * max(0.0, c[3] - c[1])  # noqa: E731
    for o in outras:
        iw = max(0.0, min(caixa[2], o[2]) - max(caixa[0], o[0]))
        ih = max(0.0, min(caixa[3], o[3]) - max(caixa[1], o[1]))
        menor = min(area(caixa), area(o))
        if menor > 0 and iw * ih / menor > MESMA_MAO:
            return True
    return False


def nota_minima_da_mao(nota_palma: float) -> float:
    """Palma forte pede a nota normal do modelo de pontos; palma fraca pede certeza maior."""
    return NOTA_MAO if nota_palma >= NOTA_PALMA else NOTA_MAO_COM_PALMA_FRACA


def regiao_da_mao(caixa, pontos_palma):
    """O quadrado (já girado) onde a mão inteira cabe: centro, lado e o ângulo que deixa os
    dedos para cima. A conta é a do MediaPipe: gira a palma em volta do centro da caixa."""
    p1, p2 = pontos_palma[PULSO], pontos_palma[BASE_DO_MEDIO]
    giro = math.pi / 2 - math.atan2(-(p2[1] - p1[1]), p2[0] - p1[0])
    giro = giro - 2 * math.pi * math.floor((giro + math.pi) / (2 * math.pi))
    centro = np.array([(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2])
    girados = girar_pontos(pontos_palma, centro, giro)
    menor, maior = girados.min(axis=0), girados.max(axis=0)
    tamanho = maior - menor
    meio = (menor + maior) / 2 + np.array([0.0, -DESLOCAR_PARA_OS_DEDOS]) * tamanho
    lado = float(max(tamanho)) * AUMENTAR_CAIXA
    return {"centro_giro": centro, "giro": giro, "meio": meio, "lado": lado}


def girar_pontos(pontos, centro, giro):
    """Gira pontos em volta do centro como o getRotationMatrix2D do OpenCV (giro em radianos,
    positivo no sentido anti-horário da tela)."""
    c, s = math.cos(giro), math.sin(giro)
    d = np.asarray(pontos, dtype=np.float64) - centro
    return np.stack([c * d[:, 0] + s * d[:, 1], -s * d[:, 0] + c * d[:, 1]], axis=1) + centro


def desgirar_pontos(pontos, centro, giro):
    return girar_pontos(pontos, centro, -giro)


def recortar_regiao(rgb, regiao):
    """Amostra o quadrado da mão (girado) direto do quadro inteiro, em 224x224, com interpolação
    bilinear. Fora do quadro fica preto, como no MediaPipe."""
    a, l = rgb.shape[:2]
    passos = (np.arange(LADO_MAO) + 0.5) / LADO_MAO - 0.5
    gx, gy = np.meshgrid(passos * regiao["lado"], passos * regiao["lado"])
    no_giro = np.stack([gx.ravel(), gy.ravel()], axis=1) + regiao["meio"]
    origem = desgirar_pontos(no_giro, regiao["centro_giro"], regiao["giro"]) - 0.5
    x, y = origem[:, 0], origem[:, 1]
    x0, y0 = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    saida = np.zeros((x.size, 3), dtype=np.float32)
    for dx, dy, peso in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi, yi = x0 + dx, y0 + dy
        dentro = (xi >= 0) & (xi < l) & (yi >= 0) & (yi < a)
        valor = np.zeros((x.size, 3), dtype=np.float32)
        valor[dentro] = rgb[yi[dentro], xi[dentro]]
        saida += valor * peso
    return (saida.reshape(LADO_MAO, LADO_MAO, 3) / 255.0).astype(np.float32)


def pontos_no_quadro(pontos_224, regiao):
    """Os 21 pontos da saída do modelo (pixels da entrada 224) de volta ao quadro original."""
    no_giro = (np.asarray(pontos_224, dtype=np.float64) / LADO_MAO - 0.5) * regiao["lado"] + regiao["meio"]
    return desgirar_pontos(no_giro, regiao["centro_giro"], regiao["giro"])


def resumo_da_mao(pontos, conf):
    palma = pontos[list(PONTOS_DA_PALMA)].mean(axis=0)
    pulso, base = pontos[0], pontos[9]
    tamanho = float(np.hypot(*(base - pulso)))
    # 0 grau = dedos para cima; positivo = sentido horário na tela (y cresce para baixo)
    angulo = math.degrees(math.atan2(base[0] - pulso[0], -(base[1] - pulso[1])))
    return {
        "conf": round(float(conf), 3),
        "palma": [round(float(palma[0])), round(float(palma[1]))],
        "tamanho": round(tamanho),
        "angulo": round(angulo, 1),
        "pontos": [[round(float(px)), round(float(py))] for px, py in pontos],
    }


class Detector:
    def __init__(self):
        opcoes = ort.SessionOptions()
        opcoes.log_severity_level = 3
        self.palma = ort.InferenceSession(str(MODELO_PALMA), opcoes, providers=["CPUExecutionProvider"])
        self.mao = ort.InferenceSession(str(MODELO_MAO), opcoes, providers=["CPUExecutionProvider"])
        self.entrada_palma = self.palma.get_inputs()[0].name
        self.entrada_mao = self.mao.get_inputs()[0].name

    def palmas(self, rgb_pequeno, escala):
        entrada, sobra = preparar_palma(rgb_pequeno)
        caixas_delta, notas_brutas = self.palma.run(None, {self.entrada_palma: entrada})
        caixas, pontos, notas = decodificar_palmas(caixas_delta[0], notas_brutas[0, :, 0], escala, sobra)
        boas = notas >= NOTA_PALMA_FRACA
        if not boas.any():
            return []
        caixas, pontos, notas = caixas[boas], pontos[boas], notas[boas]
        ficam = sem_repetidos(caixas, notas)[:CANDIDATAS]
        return [(caixas[i], pontos[i], float(notas[i])) for i in ficam]

    def maos(self, rgb, rgb_pequeno, escala):
        achadas = []
        caixas = []
        for caixa, pontos_palma, nota_palma in self.palmas(rgb_pequeno, escala):
            if len(achadas) >= MAOS_POR_QUADRO:
                break
            regiao = regiao_da_mao(caixa, pontos_palma)
            entrada = recortar_regiao(rgb, regiao)[None]
            pontos, conf, _lado, _mundo = self.mao.run(None, {self.entrada_mao: entrada})
            conf = float(np.asarray(conf).ravel()[0])
            if conf < nota_minima_da_mao(nota_palma):
                continue
            no_quadro = pontos_no_quadro(np.asarray(pontos).reshape(21, 3)[:, :2], regiao)
            # duas palmas candidatas podem achar a mesma mão: fica a primeira (a de nota maior)
            caixa_mao = np.r_[no_quadro.min(axis=0), no_quadro.max(axis=0)]
            if sobrepoe(caixa_mao, caixas):
                continue
            caixas.append(caixa_mao)
            achadas.append(resumo_da_mao(no_quadro, conf))
        return sorted(achadas, key=lambda m: m["palma"][0])


def girar(rgb, rotacao):
    """Gira como o ffprobe manda (matriz de exibição, graus no sentido anti-horário, 0 a 359)."""
    voltas = (rotacao // 90) % 4
    return np.rot90(rgb, voltas) if voltas else rgb


def ler_trechos(texto):
    if not texto:
        return None
    pares = []
    for parte in texto.split(","):
        de, ate = parte.split("-")
        pares.append((float(de), float(ate)))
    return pares


def no_trecho(t, trechos):
    return trechos is None or any(de - 1e-6 <= t <= ate + 1e-6 for de, ate in trechos)


def medir(entrada: Path, trechos, passo: int, rotacao: int):
    detector = Detector()
    quadros = []
    largura = altura = 0
    fps = 0.0
    with av.open(str(entrada)) as video:
        fluxo = video.streams.video[0]
        fluxo.thread_type = "AUTO"
        fps = float(fluxo.average_rate or 30)
        contagem = 0
        for quadro in video.decode(fluxo):
            if quadro.time is None or not no_trecho(quadro.time, trechos):
                continue
            contagem += 1
            if (contagem - 1) % passo:
                continue
            rgb = girar(quadro.to_ndarray(format="rgb24"), rotacao)
            altura, largura = rgb.shape[:2]
            escala = max(largura, altura) / LADO_PALMA
            pequeno = girar(
                quadro.to_ndarray(
                    width=round(quadro.width / escala), height=round(quadro.height / escala), format="rgb24"
                ),
                rotacao,
            )
            quadros.append({"t": round(float(quadro.time), 3), "maos": detector.maos(rgb, pequeno, escala)})
    return {"modelo": "mediapipe-hands-2023feb", "largura": largura, "altura": altura, "fps": round(fps, 3), "quadros": quadros}


def autoteste() -> None:
    """Confere as âncoras, a decodificação, o NMS e as contas de giro, com dados sintéticos.
    O conferir-kit roda isto em cada computador; erro aqui sai como AssertionError."""
    assert ANCORAS.shape == (2016, 2), ANCORAS.shape
    assert np.allclose(ANCORAS[0], [0.5 / 24, 0.5 / 24]) and np.allclose(ANCORAS[1], ANCORAS[0])
    assert np.allclose(ANCORAS[2], [1.5 / 24, 0.5 / 24])
    assert np.allclose(ANCORAS[1152], [0.5 / 12, 0.5 / 12]) and np.allclose(ANCORAS[-1], [11.5 / 12, 11.5 / 12])
    # uma palma de 48x48 px da entrada no centro da âncora 1152 (8 px, 8 px), sem sobra e escala 10
    delta = np.zeros((2016, 18), np.float32)
    delta[1152, 2:4] = 48
    notas = np.full(2016, -20.0, np.float32)
    notas[1152] = 5.0
    caixas, pontos, nota = decodificar_palmas(delta, notas, 10.0, (0, 0))
    assert nota[1152] > 0.99 and nota[0] < 1e-6
    assert np.allclose(caixas[1152], [-160, -160, 320, 320]), caixas[1152]
    assert np.allclose(pontos[1152][0], [80, 80]), pontos[1152][0]
    caixas_nms = np.array([[0, 0, 100, 100], [5, 5, 105, 105], [300, 300, 350, 350]], float)
    assert sem_repetidos(caixas_nms, np.array([0.9, 0.8, 0.7])) == [0, 2]
    # a mesma mão achada por duas palmas é descartada; outra mão longe fica
    assert sobrepoe(np.array([5, 5, 105, 105]), [np.array([0, 0, 100, 100])])
    assert not sobrepoe(np.array([300, 300, 350, 350]), [np.array([0, 0, 100, 100])])
    assert not sobrepoe(np.array([0, 0, 100, 100]), [])
    # a mesma mão achada pequena, dentro da grande (bandeja de 04/12): é a mesma
    assert sobrepoe(np.array([40, 40, 70, 70]), [np.array([0, 0, 200, 200])])
    # duas mãos encostadas (palma com palma) não viram uma
    assert not sobrepoe(np.array([100, 0, 200, 200]), [np.array([0, 0, 110, 200])])
    # palma fraca (bandeja) só vale com o modelo de pontos bem certo
    assert nota_minima_da_mao(0.9) == NOTA_MAO and nota_minima_da_mao(0.1) == NOTA_MAO_COM_PALMA_FRACA
    assert NOTA_MAO_COM_PALMA_FRACA > NOTA_MAO and NOTA_PALMA_FRACA < NOTA_PALMA
    # girar e desgirar volta ao mesmo ponto
    p = np.array([[10.0, 20.0], [-5.0, 7.0]])
    assert np.allclose(desgirar_pontos(girar_pontos(p, np.array([3.0, 4.0]), 0.7), np.array([3.0, 4.0]), 0.7), p)
    # mão de pé (pulso embaixo, dedos para cima): sem giro, o quadrado sobe para os dedos
    palma = np.array([[100, 200], [80, 140], [100, 130], [120, 140], [130, 150], [70, 190], [75, 170]], float)
    r = regiao_da_mao(np.array([60, 120, 140, 210]), palma)
    assert abs(r["giro"]) < 1e-9, r["giro"]
    assert r["meio"][1] < 165 and abs(r["lado"] - 70 * AUMENTAR_CAIXA) < 1e-6, r
    # o meio da entrada 224 cai no meio do quadrado
    assert np.allclose(pontos_no_quadro([[112, 112]], r)[0], r["meio"])
    m = resumo_da_mao(np.array([[100, 200]] + [[100, 120]] * 20, float), 0.9)
    assert m["angulo"] == 0.0 and m["tamanho"] == 80, m
    for modelo in (MODELO_PALMA, MODELO_MAO):
        assert modelo.exists(), modelo
    d = Detector()
    assert [o.shape for o in d.palma.get_outputs()] == [[1, 2016, 18], [1, 2016, 1]]
    assert len(d.mao.get_outputs()) == 4


def main() -> int:
    p = argparse.ArgumentParser(description="Posição das mãos quadro a quadro (MediaPipe Hands).")
    p.add_argument("--autoteste", action="store_true", help="só confere as contas")
    p.add_argument("--entrada", type=Path)
    p.add_argument("--saida", type=Path)
    p.add_argument("--trechos", default="")
    p.add_argument("--passo", type=int, default=1, help="1 mede todo quadro; 2, um sim e um não")
    p.add_argument("--rotacao", type=int, default=0)
    a = p.parse_args()
    if a.autoteste:
        autoteste()
        print(json.dumps({"ok": True}))
        return 0
    if not a.entrada or not a.saida:
        p.error("informe --entrada e --saida")
    if not a.entrada.exists():
        print(json.dumps({"ok": False, "erro": "arquivo de entrada não existe"}))
        return 1
    resultado = medir(a.entrada, ler_trechos(a.trechos), max(1, a.passo), a.rotacao)
    a.saida.parent.mkdir(parents=True, exist_ok=True)
    temporario = a.saida.with_suffix(".tmp")
    temporario.write_text(json.dumps(resultado, ensure_ascii=False) + "\n", encoding="utf-8")
    temporario.replace(a.saida)
    com_mao = sum(1 for x in resultado["quadros"] if x["maos"])
    print(json.dumps({"ok": True, "quadros": len(resultado["quadros"]), "com_mao": com_mao}))
    return 0


if __name__ == "__main__":
    sys.exit(main())

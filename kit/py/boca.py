"""Boca contra voz: mede a boca quadro a quadro com o YuNet (o mesmo detector do rosto.py).

A boca de cada quadro vira um "retrato": a região da boca e do queixo, amostrada numa grade pequena
e alinhada pelos olhos e pela boca (a distância dos olhos à boca dá o tamanho, a linha dos olhos dá o
giro). Dois retratos parecidos são a mesma boca no mesmo instante, mesmo com zoom ou com o rosto em
outro lugar da tela. Os pontos do detector tremem 1 ou 2 pixels de um quadro para o outro, então a
comparação procura o melhor encaixe com até 2 casas da grade para cada lado.

Uso:
  python boca.py --sincronia --pronto previa.mp4 --take take.mp4 --voz voz.wav --saida sincronia.json
                 [--cache-take take-boca.npz]
      Para cada quadro do vídeo pronto: se achou rosto, o quanto a boca parece a do mesmo quadro do
      take, a dos quadros vizinhos (até 0,4 s), a mais parecida do take inteiro, a textura da boca (o
      contraste dela, para saber se algo liso a cobre) e de onde veio a voz. Para cada quadro do take:
      o quanto a boca mudou desde o quadro anterior (take_mov), que mostra boca mexendo em pausa acelerada.
  python boca.py --movimento --entrada bruto.mov --janelas 10.0-12.5,20-22 --saida movimento.json
                 [--rotacao 90]
      Para cada quadro dentro das janelas: o quanto a boca mudou desde o quadro anterior.
  python boca.py --autoteste

Quem decide o que é defeito é o kit (kit/scripts/lib/ritmo.mjs). Aqui só se mede. Sem rede, sem GPU.
"""

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import av
import numpy as np
import onnxruntime as ort

# O rosto.py é importado daqui: sem isso o Python deixaria uma pasta __pycache__ dentro do kit do aluno.
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from rosto import CONFIANCA_MINIMA, LADO, MODELO, decodificar, girar, preparar_quadro, sem_repetidos  # noqa: E402

FPS = 30
GRADE = (20, 32)  # linhas e colunas do retrato da boca
MARGEM = 2  # casas a mais em volta, para procurar o encaixe
LARGURA_X = (-0.7, 0.7)  # da boca para os lados, em distâncias olhos-boca
ALTURA_Y = (-0.35, 0.55)  # da boca para cima e para baixo (pega o lábio de cima e o queixo)
JANELA_QUADROS = 12  # vizinhos do mesmo instante: até 0,4 s para cada lado
SEQUENCIA = 4  # o "de onde veio" compara 9 quadros seguidos (4 para cada lado), não um só
# Acima disto (quadros do pronto x quadros do take, uns 3,5 min contra 3,5 min) a busca no take
# inteiro pesaria demais na memória: fica só a comparação com o mesmo instante e os vizinhos.
BUSCA_GLOBAL_MAX = 40_000_000
TAXA_VOZ = 16000
VOZ_JANELA_S = 0.1  # meia janela de voz comparada (0,2 s no total)
VOZ_BUSCA_S = 0.15  # quanto a voz pode ter andado para cada lado
VOZ_RMS_MINIMO = 0.012
VOZ_CORRELACAO_MINIMA = 0.8
DIM = GRADE[0] * GRADE[1]
VERSAO_DO_CACHE = 3


def pontos_do_rosto(sessao, bgr_det):
    """Os 5 pontos do maior rosto (olho d, olho e, nariz, boca d, boca e), em pixels da imagem de
    detecção e sem arredondar, ou None."""
    nomes = [o.name for o in sessao.get_outputs()]
    saidas = dict(zip(nomes, sessao.run(nomes, {"input": preparar_quadro(bgr_det.astype(np.float32))})))
    caixas, pontos, notas = decodificar(saidas)
    boas = notas >= CONFIANCA_MINIMA
    if not boas.any():
        return None
    caixas, pontos, notas = caixas[boas], pontos[boas], notas[boas]
    ficam = sem_repetidos(caixas, notas)
    i = max(ficam, key=lambda k: caixas[k][2] * caixas[k][3])
    return pontos[i].astype(np.float64)


def amostrar(cinza, xs, ys):
    """Leitura bilinear de "cinza" nos pontos (xs, ys), presos dentro da imagem."""
    alt, larg = cinza.shape
    xs = np.clip(xs, 0, larg - 1.001)
    ys = np.clip(ys, 0, alt - 1.001)
    x0, y0 = np.floor(xs).astype(int), np.floor(ys).astype(int)
    fx, fy = xs - x0, ys - y0
    a = cinza[y0, x0] * (1 - fx) + cinza[y0, x0 + 1] * fx
    b = cinza[y0 + 1, x0] * (1 - fx) + cinza[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def grade_da_boca(cinza, pontos, margem=MARGEM):
    """Grade (linhas + 2*margem, colunas + 2*margem) da região da boca, alinhada pelos olhos e pela
    boca. Cada casa é a média de 4 leituras. None se o rosto for pequeno demais para medir."""
    olho_d, olho_e, _, boca_d, boca_e = (np.asarray(p, float) for p in pontos)
    eixo = olho_e - olho_d
    distancia_olhos = float(np.hypot(*eixo))
    if distancia_olhos < 6:
        return None
    u = eixo / distancia_olhos
    v = np.array([-u[1], u[0]])  # para baixo na imagem
    centro = (boca_d + boca_e) / 2
    tamanho = float(np.dot(centro - (olho_d + olho_e) / 2, v))
    if tamanho < 6:
        return None
    linhas, colunas = GRADE[0] + 2 * margem, GRADE[1] + 2 * margem
    passo_x = (LARGURA_X[1] - LARGURA_X[0]) / GRADE[1]
    passo_y = (ALTURA_Y[1] - ALTURA_Y[0]) / GRADE[0]
    # centro de cada leitura: 2 por casa em cada direção
    a = LARGURA_X[0] + (np.arange(colunas * 2) / 2 - margem + 0.25) * passo_x
    b = ALTURA_Y[0] + (np.arange(linhas * 2) / 2 - margem + 0.25) * passo_y
    aa, bb = np.meshgrid(a * tamanho, b * tamanho)
    xs = centro[0] + aa * u[0] + bb * v[0]
    ys = centro[1] + aa * u[1] + bb * v[1]
    return amostrar(cinza, xs, ys).reshape(linhas, 2, colunas, 2).mean(axis=(1, 3)).astype(np.float32)


def normalizar(grade):
    vetor = grade.ravel().astype(np.float64)
    vetor = vetor - vetor.mean()
    norma = float(np.linalg.norm(vetor))
    return None if norma < 1e-6 else (vetor / norma).astype(np.float32)


def retrato(grade):
    """O miolo da grade (sem a margem), normalizado."""
    if grade is None:
        return None
    return normalizar(grade[MARGEM:MARGEM + GRADE[0], MARGEM:MARGEM + GRADE[1]])


def encaixes(grade):
    """O miolo deslocado de -MARGEM a +MARGEM casas nas duas direções: ((2*MARGEM+1)^2, DIM)."""
    if grade is None:
        return None
    vs = []
    for dy in range(-MARGEM, MARGEM + 1):
        for dx in range(-MARGEM, MARGEM + 1):
            v = normalizar(grade[MARGEM + dy:MARGEM + dy + GRADE[0], MARGEM + dx:MARGEM + dx + GRADE[1]])
            vs.append(v if v is not None else np.zeros(DIM, np.float32))
    return np.stack(vs)


def textura(grade):
    """Contraste da boca: o desvio dos tons do miolo da grade, em tons de cinza (0 a 255). Lábios,
    dentes e sombra dão contraste; uma mão parada ou um objeto liso na frente da boca, bem menos."""
    if grade is None:
        return None
    return float(np.std(grade[MARGEM:MARGEM + GRADE[0], MARGEM:MARGEM + GRADE[1]]))


def mudanca(grade, anterior):
    """O quanto a boca mudou de um quadro para o seguinte (0 = igual), com o melhor encaixe. None sem
    as duas bocas."""
    if grade is None or anterior is None:
        return None
    base = retrato(anterior)
    if base is None:
        return None
    return round(float(1.0 - (encaixes(grade) @ base).max()), 5)


def mudancas_seguidas(grades):
    """mudanca() de cada quadro contra o anterior, numa lista por quadro (tempo x 30). O primeiro
    quadro e o quadro depois de um buraco ficam None."""
    por = por_quadro(grades)
    return [mudanca(por[k], por[k - 1]) if k else None for k in range(len(por))]


def _quadros(arquivo, rotacao, janelas):
    """Quadros decodificados (ou só os de dentro das janelas), com o tamanho da imagem de detecção."""
    with av.open(str(arquivo)) as video:
        fluxo = video.streams.video[0]
        fluxo.thread_type = "AUTO"
        for quadro in video.decode(fluxo):
            t = quadro.time
            if t is None or (janelas is not None and not any(de <= t <= ate for de, ate in janelas)):
                continue
            girado = (quadro.height, quadro.width) if rotacao in (90, 270) else (quadro.width, quadro.height)
            escala = LADO / max(girado)
            yield float(t), quadro, round(quadro.width * escala), round(quadro.height * escala)


def suavizar(pontos):
    """Média de 5 quadros de cada ponto, sem atravessar pulo (corte ou rosto sumindo): o detector treme
    uns 2 pixels de um quadro para o outro e isso, na boca, parecia a boca mexendo."""
    saida = list(pontos)
    blocos, atual = [], []
    for k, p in enumerate(pontos):
        anterior = pontos[k - 1] if k else None
        if p is None:
            if atual:
                blocos.append(atual)
            atual = []
            continue
        if atual and anterior is not None:
            tamanho = float(np.hypot(*(p[1] - p[0])))
            if float(np.hypot(*(p.mean(axis=0) - anterior.mean(axis=0)))) > 0.25 * tamanho:
                blocos.append(atual)
                atual = []
        atual.append(k)
    if atual:
        blocos.append(atual)
    for bloco in blocos:
        for n, k in enumerate(bloco):
            vizinhos = bloco[max(0, n - 2):n + 3]
            saida[k] = np.mean([pontos[v] for v in vizinhos], axis=0)
    return saida


def grades_do_video(arquivo, rotacao=0, janelas=None):
    """Para cada quadro (ou só os de dentro das janelas): (tempo, grade da boca ou None).
    Duas passadas: a primeira acha os pontos do rosto, a segunda lê a boca com os pontos suavizados.
    O detector roda com 1 linha de execução: medido em 05/12/2026, sai mais rápido que com todas
    (elas brigam com a decodificação), e assim take e vídeo pronto rodam juntos, um em cada núcleo."""
    opcoes = ort.SessionOptions()
    opcoes.intra_op_num_threads = 1
    sessao = ort.InferenceSession(str(MODELO), opcoes, providers=["CPUExecutionProvider"])
    tempos, pontos = [], []
    for t, quadro, la, lb in _quadros(arquivo, rotacao, janelas):
        det = girar(quadro.to_ndarray(width=la, height=lb, format="bgr24", interpolation="FAST_BILINEAR"), rotacao)
        p = pontos_do_rosto(sessao, det)
        tempos.append(t)
        pontos.append(p * 2 if p is not None else None)
    lisos = suavizar(pontos)
    saida = []
    for k, (t, quadro, la, lb) in enumerate(_quadros(arquivo, rotacao, janelas)):
        if k >= len(lisos):
            break
        grade = None
        if lisos[k] is not None:
            cinza = girar(quadro.to_ndarray(width=la * 2, height=lb * 2, format="gray", interpolation="FAST_BILINEAR"), rotacao)
            grade = grade_da_boca(cinza.astype(np.float32), lisos[k])
        saida.append((t, grade))
    return saida


def por_quadro(lista, total=None):
    """Põe cada item no índice do quadro (tempo x 30). Quadro sem rosto fica None."""
    n = total if total is not None else (max((round(t * FPS) for t, _ in lista), default=-1) + 1)
    out = [None] * n
    for t, g in lista:
        q = round(t * FPS)
        if 0 <= q < n:
            out[q] = g
    return out


def ler_som(arquivo):
    """Som mono a 16 kHz, de -1 a 1. Arquivo sem som devolve vetor vazio."""
    with av.open(str(arquivo)) as cont:
        if not cont.streams.audio:
            return np.zeros(0, np.float32)
        conversor = av.AudioResampler(format="flt", layout="mono", rate=TAXA_VOZ)
        partes = []
        for quadro in cont.decode(cont.streams.audio[0]):
            for q in conversor.resample(quadro):
                partes.append(q.to_ndarray().reshape(-1))
        for q in conversor.resample(None):
            partes.append(q.to_ndarray().reshape(-1))
    return np.concatenate(partes).astype(np.float32) if partes else np.zeros(0, np.float32)


def deslocamento_da_voz(janela, referencia, inicio):
    """Onde "janela" (som do vídeo pronto) aparece em "referencia" (voz do take), procurando perto de
    "inicio" (em amostras). Devolve (deslocamento em amostras, correlação normalizada)."""
    n = len(janela)
    busca = int(VOZ_BUSCA_S * TAXA_VOZ)
    de = inicio - busca
    ate = inicio + busca + n
    if de < 0 or ate > len(referencia) or n == 0:
        return None, 0.0
    trecho = referencia[de:ate].astype(np.float64)
    w = janela.astype(np.float64)
    tam = 1
    while tam < len(trecho) + n:
        tam *= 2
    corr = np.fft.irfft(np.fft.rfft(trecho, tam) * np.conj(np.fft.rfft(w, tam)), tam)[: len(trecho) - n + 1]
    energia = np.concatenate([[0.0], np.cumsum(trecho**2)])
    local = energia[n:] - energia[:-n]
    corr = corr / (np.sqrt(np.maximum(local, 1e-12)) * (np.linalg.norm(w) + 1e-12))
    k = int(np.argmax(corr))
    return k - busca, float(corr[k])


def assinatura(arquivo):
    st = Path(arquivo).stat()
    return f"{st.st_size}-{st.st_mtime_ns}"


def ler_cache(take, cache):
    """O take muda pouco entre uma prévia e outra: os retratos dele ficam guardados em "cache"."""
    if not cache or not cache.exists():
        return None
    try:
        dados = np.load(cache, allow_pickle=False)
        if str(dados["assinatura"]) != assinatura(take) or int(dados["versao"]) != VERSAO_DO_CACHE:
            return None
        retratos = [r if ok else None for r, ok in zip(dados["retratos"], dados["tem"])]
        volta = lambda v: [None if np.isnan(x) else float(x) for x in v]  # noqa: E731
        return retratos, volta(dados["mov"]), volta(dados["textura"])
    except (OSError, KeyError, ValueError):
        return None


def gravar_cache(take, cache, retratos, mov, texturas):
    if not cache:
        return
    ida = lambda v: np.array([np.nan if x is None else x for x in v], np.float32)  # noqa: E731
    cache.parent.mkdir(parents=True, exist_ok=True)
    temporario = cache.with_name(cache.stem + "-tmp.npz")
    np.savez_compressed(
        temporario,
        versao=np.array(VERSAO_DO_CACHE),
        assinatura=np.array(assinatura(take)),
        retratos=np.stack([r if r is not None else np.zeros(DIM, np.float32) for r in retratos]) if retratos else np.zeros((0, DIM), np.float32),
        tem=np.array([r is not None for r in retratos], bool),
        mov=ida(mov),
        textura=ida(texturas),
    )
    temporario.replace(cache)


def em_sequencia(S, lado=SEQUENCIA):
    """Média de S ao longo das diagonais (quadros seguidos do pronto contra quadros seguidos do take).
    Um quadro sozinho acha boca parecida em muito lugar; 9 seguidos só batem onde o vídeo veio mesmo.
    Casas sem medida (NaN) ficam de fora da média."""
    n, m = S.shape
    P = np.full((n + 2 * lado, m + 2 * lado), np.nan, np.float32)
    P[lado:lado + n, lado:lado + m] = S
    soma = np.zeros((n, m), np.float32)
    validos = np.zeros((n, m), np.int16)
    for k in range(-lado, lado + 1):
        fatia = P[lado + k:lado + k + n, lado + k:lado + k + m]
        ok = ~np.isnan(fatia)
        soma += np.where(ok, fatia, 0)
        validos += ok
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(validos >= lado + 1, soma / np.maximum(validos, 1), np.nan).astype(np.float32)


def sincronia(pronto, take, voz, cache=None):
    guardado = ler_cache(take, cache)
    if guardado is None:
        with ProcessPoolExecutor(max_workers=2) as fila:
            de_take = fila.submit(grades_do_video, take)
            de_pronto = fila.submit(grades_do_video, pronto)
            grades_take, grades_pronto = de_take.result(), de_pronto.result()
        por_take = por_quadro(grades_take)
        retratos_take = [retrato(g) for g in por_take]
        mov_take = mudancas_seguidas(grades_take)
        textura_take = [textura(g) for g in por_take]
        gravar_cache(take, cache, retratos_take, mov_take, textura_take)
    else:
        retratos_take, mov_take, textura_take = guardado
        grades_pronto = grades_do_video(pronto)
    R = por_quadro(grades_pronto)
    m = len(retratos_take)
    tem_t = np.array([r is not None for r in retratos_take], bool)
    MT = np.stack([r if r is not None else np.zeros(DIM, np.float32) for r in retratos_take]) if m else np.zeros((0, DIM), np.float32)
    n = len(R)
    busca_global = n * m <= BUSCA_GLOBAL_MAX
    if busca_global:
        S = np.full((n, m), np.nan, np.float32)
    else:  # só a faixa do mesmo instante e dos vizinhos: S[q, k] = semelhança com o quadro q - JANELA + k
        S = np.full((n, 2 * JANELA_QUADROS + 1), np.nan, np.float32)
    tem_r = np.zeros(n, bool)
    for q, grade in enumerate(R):
        variantes = encaixes(grade)
        if variantes is None or not m:
            continue
        tem_r[q] = True
        if busca_global:
            S[q] = (variantes @ MT.T).max(axis=0)
            continue
        js = [j for j in range(q - JANELA_QUADROS, q + JANELA_QUADROS + 1) if 0 <= j < m and tem_t[j]]
        if js:
            S[q, [j - q + JANELA_QUADROS for j in js]] = (variantes @ MT[js].T).max(axis=0)
    if busca_global:
        S[:, ~tem_t] = np.nan
        Sseq = em_sequencia(S)
    sim = (lambda q, j: S[q, j]) if busca_global else (lambda q, j: S[q, j - q + JANELA_QUADROS] if abs(j - q) <= JANELA_QUADROS else np.nan)  # noqa: E731
    som = ler_som(pronto)
    ref = ler_som(voz)
    meia = int(VOZ_JANELA_S * TAXA_VOZ)
    arred = lambda v: None if v is None or np.isnan(v) else round(float(v), 4)  # noqa: E731
    quadros = []
    for q in range(n):
        item = {"q": q, "rosto": bool(tem_r[q])}
        if tem_r[q]:
            item["textura"] = arred(textura(R[q]))
            if q < m and textura_take[q] is not None:
                item["textura_take"] = arred(textura_take[q])
        if tem_r[q] and tem_t.any():
            if q < m:
                item["mesmo"] = arred(sim(q, q))
            de = q - JANELA_QUADROS
            item["janela_de"] = de
            item["janela"] = [arred(sim(q, j)) if 0 <= j < m else None for j in range(de, q + JANELA_QUADROS + 1)]
            if busca_global:
                if q < m:
                    item["mesmo_seq"] = arred(Sseq[q, q])
                linha = Sseq[q]
                if not np.all(np.isnan(linha)):
                    g = int(np.nanargmax(linha))
                    item["melhor_take"] = g
                    item["melhor_sim"] = arred(linha[g])
            elif item.get("mesmo") is not None:
                # sem a busca no take inteiro, o "mais parecido" é o próprio instante (sem acusar replay)
                item["melhor_take"] = q
                item["melhor_sim"] = item["mesmo"]
        c = int(q / FPS * TAXA_VOZ)
        w = som[max(0, c - meia):c + meia]
        if len(w) == 2 * meia:
            rms = float(np.sqrt(np.mean(w.astype(np.float64) ** 2)))
            item["voz_rms"] = round(rms, 4)
            if rms > VOZ_RMS_MINIMO:
                d, corr = deslocamento_da_voz(w, ref, c - meia)
                if d is not None and corr >= VOZ_CORRELACAO_MINIMA:
                    item["voz_take_s"] = round(q / FPS + d / TAXA_VOZ, 4)
                    item["voz_corr"] = round(corr, 3)
        quadros.append(item)
    return {
        "fps": FPS,
        "janela_quadros": JANELA_QUADROS,
        "busca_global": busca_global,
        "quadros_take": m,
        "take_com_rosto": int(tem_t.sum()),
        "take_mov": [arred(x) for x in mov_take],
        "quadros": quadros,
    }


def movimento(entrada, janelas, rotacao):
    lista = grades_do_video(entrada, rotacao, janelas)
    saida = []
    for de, ate in janelas:
        dentro = [(t, g) for t, g in lista if de <= t <= ate]
        pontos = []
        for k, (t, g) in enumerate(dentro):
            anterior = dentro[k - 1] if k else None
            d = mudanca(g, anterior[1]) if anterior is not None and t - anterior[0] < 1.6 / FPS else None
            pontos.append([round(t, 4), d])
        saida.append({"de": de, "ate": ate, "quadros": pontos})
    return {"janelas": saida}


def ler_janelas(texto):
    pares = []
    for parte in (texto or "").split(","):
        if not parte.strip():
            continue
        de, ate = parte.split("-")
        pares.append((float(de), float(ate)))
    return pares


def autoteste():
    """Confere o retrato, o encaixe e a busca da voz com dados sintéticos. Erro sai como AssertionError."""
    # imagem lisa e sem repetição (ruído sorteado, ampliado), para "outro lugar" não parecer igual
    sorteio = np.random.default_rng(3).uniform(0, 255, (41, 41)).astype(np.float32)
    yy, xx = np.mgrid[0:400, 0:400].astype(np.float32)
    imagem = amostrar(sorteio, xx / 10, yy / 10)
    # olhos em y 100, boca em y 200: distância 100
    pontos = [(150, 100), (250, 100), (200, 150), (170, 200), (230, 200)]
    a = retrato(grade_da_boca(imagem, pontos))
    assert a is not None and a.shape == (DIM,)
    assert abs(float(np.linalg.norm(a)) - 1) < 1e-4
    # a mesma boca com zoom de 1,2 em volta de (200, 200): continua igual
    maior = amostrar(sorteio, ((xx - 200) / 1.2 + 200) / 10, ((yy - 200) / 1.2 + 200) / 10)
    pontos_maior = [(200 + (x - 200) * 1.2, 200 + (y - 200) * 1.2) for x, y in pontos]
    b = encaixes(grade_da_boca(maior, pontos_maior))
    assert float((b @ a).max()) > 0.97, float((b @ a).max())
    # os pontos tremendo uma casa da grade (4 pixels aqui): sem encaixe parece outra boca; com, a mesma
    tremido = grade_da_boca(imagem, [(x + 4, y + 4) for x, y in pontos])
    assert float(retrato(tremido) @ a) < 0.85
    assert float((encaixes(tremido) @ a).max()) > 0.97
    # a boca de outro lugar não é parecida
    longe = [(x + 37, y + 61) for x, y in pontos]
    assert float((encaixes(grade_da_boca(imagem, longe)) @ a).max()) < 0.9
    assert grade_da_boca(imagem, [(150, 100), (152, 100), (151, 101), (150, 102), (152, 102)]) is None
    # a boca parada não muda; a de outro lugar muda; algo liso na frente da boca não tem contraste
    g = grade_da_boca(imagem, pontos)
    assert mudanca(g, g) < 0.01 and mudanca(grade_da_boca(imagem, longe), g) > 0.1
    assert mudancas_seguidas([(0.0, g), (1 / FPS, g), (3 / FPS, g)]) == [None, mudanca(g, g), None, None]
    assert textura(np.full_like(g, 180.0)) < 0.5 < 10 < textura(g)
    # 9 quadros seguidos acham de onde o vídeo veio, mesmo com quadros soltos mais parecidos em outro lugar
    S = np.full((40, 60), 0.85, np.float32)
    for q in range(40):
        S[q, q + 12] = 0.93  # o vídeo veio 12 quadros adiante
        S[q, (q * 7) % 60] = 0.97  # boca parecida solta, cada quadro num lugar
    Sseq = em_sequencia(S)
    assert all(int(np.nanargmax(Sseq[q])) == q + 12 for q in range(4, 36))
    # a voz deslocada 40 ms é achada no lugar certo
    ref = np.random.default_rng(7).standard_normal(TAXA_VOZ * 2).astype(np.float32) * 0.1
    janela = ref[TAXA_VOZ + 640:TAXA_VOZ + 640 + 3200]
    d, corr = deslocamento_da_voz(janela, ref, TAXA_VOZ)
    assert d == 640 and corr > 0.99, (d, corr)
    nomes = [o.name for o in ort.InferenceSession(str(MODELO), providers=["CPUExecutionProvider"]).get_outputs()]
    assert "cls_8" in nomes, nomes


def gravar(saida, dados):
    saida.parent.mkdir(parents=True, exist_ok=True)
    temporario = saida.with_suffix(".tmp")
    temporario.write_text(json.dumps(dados, ensure_ascii=False) + "\n", encoding="utf-8")
    temporario.replace(saida)


def main() -> int:
    p = argparse.ArgumentParser(description="Boca contra voz (YuNet).")
    p.add_argument("--autoteste", action="store_true")
    p.add_argument("--sincronia", action="store_true")
    p.add_argument("--movimento", action="store_true")
    p.add_argument("--pronto", type=Path)
    p.add_argument("--take", type=Path)
    p.add_argument("--voz", type=Path)
    p.add_argument("--cache-take", type=Path)
    p.add_argument("--entrada", type=Path)
    p.add_argument("--janelas", default="")
    p.add_argument("--rotacao", type=int, default=0)
    p.add_argument("--saida", type=Path)
    a = p.parse_args()
    if a.autoteste:
        autoteste()
        print(json.dumps({"ok": True}))
        return 0
    if a.sincronia:
        faltando = [n for n, v in (("pronto", a.pronto), ("take", a.take), ("voz", a.voz), ("saida", a.saida)) if not v]
        if faltando:
            p.error("faltou --" + ", --".join(faltando))
        for arq in (a.pronto, a.take, a.voz):
            if not arq.exists():
                print(json.dumps({"ok": False, "erro": f"não existe: {arq.name}"}))
                return 1
        dados = sincronia(a.pronto, a.take, a.voz, a.cache_take)
        gravar(a.saida, dados)
        com_rosto = sum(1 for x in dados["quadros"] if x["rosto"])
        print(json.dumps({"ok": True, "quadros": len(dados["quadros"]), "com_rosto": com_rosto}))
        return 0
    if a.movimento:
        if not a.entrada or not a.saida:
            p.error("informe --entrada e --saida")
        if not a.entrada.exists():
            print(json.dumps({"ok": False, "erro": "arquivo de entrada não existe"}))
            return 1
        dados = movimento(a.entrada, ler_janelas(a.janelas), a.rotacao)
        gravar(a.saida, dados)
        print(json.dumps({"ok": True, "janelas": len(dados["janelas"])}))
        return 0
    p.error("escolha --sincronia, --movimento ou --autoteste")
    return 2


if __name__ == "__main__":
    sys.exit(main())

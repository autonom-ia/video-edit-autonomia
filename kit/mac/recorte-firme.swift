// Recorte firme no Mac: a máscara de pessoa do próprio macOS (Vision), firmada no tempo seguindo o
// movimento, com a cor da parede antiga trocada na borda pela cor de dentro. Nada é baixado: o
// ./estudio recortar compila este arquivo na primeira vez (precisa das ferramentas de linha de
// comando da Apple) e guarda o programa em .ferramentas/cache/recorte-mac/.
//
// Issue #49: o recorte de antes piscava na orelha, no cabelo e na barra da camiseta. Vale para
// câmera parada: o fundo real sai da mediana do take.
//
// Modos (quadros crus pela entrada padrão, todos no tamanho L x A):
//   mascara L A
//       entrada BGRA, saída cinza: a máscara crua do Vision, quadro a quadro.
//   placa L A <arquivo.bgr>
//       entrada BGRA: amostras espalhadas pelo take. Grava em <arquivo.bgr> o fundo real (em cada
//       ponto, a mediana das amostras em que a pessoa não está nem perto) e escreve uma linha JSON:
//       { "amostras", "desconhecido" (fração do fundo nunca visto), "desvio" (quanto o fundo muda
//       entre as amostras; câmera na mão ou luz mudando dão desvio alto) }.
//   firme L A <antes> <quadros> [--placa <arquivo.bgr> <l> <a>] [--tronco i-j,k-l]
//       entrada BGRA: <antes> quadros de contexto, os <quadros> a recortar e alguns depois (2; até 7
//       com --tronco). Saída BGRA (cor limpa e transparência) só dos <quadros>.
//       --placa: o fundo real; sem ele, a borda só puxa a cor de dentro.
//       --tronco: quadros da saída (0 = o primeiro) em que a máscara falhou no meio da camiseta.
//       Só nesses: no vídeo todo, a regra também tapa o vão entre o braço e o corpo. É para camiseta
//       parada; em quadro com gesto rápido o conserto pode deixar retalho. Os quadros de contexto
//       (até 7 antes e depois) entram na conta, para o conserto valer nas pontas da cena. No fim,
//       escreve no erro padrão a linha {"tronco_pedidos":P,"tronco_consertados":C}.
import CoreImage
import CoreVideo
import Foundation
import Vision

func falhar(_ msg: String) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(1)
}

let ARGS = CommandLine.arguments
let L = ARGS.count >= 4 ? Int(ARGS[2]) ?? 0 : 0
let A = ARGS.count >= 4 ? Int(ARGS[3]) ?? 0 : 0
if L < 8 || A < 8 { falhar("uso: recorte-firme mascara|placa|firme <largura> <altura> ...") }
let MODO = ARGS[1]
let N = L * A
let entrada = FileHandle.standardInput
let saida = FileHandle.standardOutput

// Um quadro inteiro da entrada, ou nil no fim (quadro pela metade conta como fim).
func lerQuadro(_ bytes: Int) -> [UInt8]? {
  var d = Data(capacity: bytes)
  while d.count < bytes {
    let x = entrada.readData(ofLength: bytes - d.count)
    if x.isEmpty { return nil }
    d.append(x)
  }
  return [UInt8](d)
}

func escrever(_ bytes: [UInt8]) {
  bytes.withUnsafeBufferPointer { saida.write(Data(buffer: $0)) }
}

// ---------------------------------------------------------------- Vision

func pixelBuffer(_ bgra: [UInt8], _ l: Int, _ a: Int) -> CVPixelBuffer {
  var pb: CVPixelBuffer?
  let st = CVPixelBufferCreate(nil, l, a, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &pb)
  guard st == kCVReturnSuccess, let p = pb else { falhar("sem memória para o quadro") }
  CVPixelBufferLockBaseAddress(p, [])
  let base = CVPixelBufferGetBaseAddress(p)!
  let linha = CVPixelBufferGetBytesPerRow(p)
  bgra.withUnsafeBytes { o in
    for y in 0..<a { memcpy(base + y * linha, o.baseAddress! + y * l * 4, l * 4) }
  }
  CVPixelBufferUnlockBaseAddress(p, [])
  return p
}

let contexto = CIContext(options: [.cacheIntermediates: false, .workingColorSpace: NSNull()])
let pedidoPessoa: VNGeneratePersonSegmentationRequest = {
  let p = VNGeneratePersonSegmentationRequest()
  p.qualityLevel = .accurate
  p.outputPixelFormat = kCVPixelFormatType_OneComponent8
  return p
}()

// Máscara da pessoa (0 a 255) no tamanho do quadro.
func mascaraDoVision(_ pb: CVPixelBuffer, _ l: Int, _ a: Int) -> [UInt8] {
  do {
    try VNImageRequestHandler(cvPixelBuffer: pb, options: [:]).perform([pedidoPessoa])
  } catch {
    falhar("o recorte do macOS falhou: \(error.localizedDescription)")
  }
  var out = [UInt8](repeating: 0, count: l * a)
  guard let m = pedidoPessoa.results?.first?.pixelBuffer else { return out }
  let e = CIImage(cvPixelBuffer: m).transformed(by: CGAffineTransform(scaleX: CGFloat(l) / CGFloat(CVPixelBufferGetWidth(m)), y: CGFloat(a) / CGFloat(CVPixelBufferGetHeight(m))))
  out.withUnsafeMutableBytes {
    contexto.render(e, toBitmap: $0.baseAddress!, rowBytes: l, bounds: CGRect(x: 0, y: 0, width: l, height: a), format: .R8, colorSpace: nil)
  }
  return out
}

// Movimento de cada ponto do quadro "de" até cada quadro de "paras" (em pixels): de(p) ~ para(p + fluxo).
// A revisão 1 do Vision leva centésimos de segundo; a 2 levava segundos por par.
// Os pedidos ao Vision vão um de cada vez, nesta thread: cada pedido de movimento cria uma VNSession,
// e o Vision guarda as sessões numa lista que não aguenta duas threads ao mesmo tempo. Com os 4 em
// paralelo (concurrentPerform), de vez em quando o programa caía com SIGABRT (NSMutableArray
// removeObjectsAtIndexes, PR #54). Os 4 num perform só também não serve: o resultado de um pedido
// virava ponteiro solto (SIGSEGV). Só a leitura do resultado, que é memória do CoreVideo, vai em paralelo.
func fluxos(_ de: CVPixelBuffer, _ paras: [CVPixelBuffer], _ l: Int, _ a: Int) -> [(x: [Float], y: [Float])] {
  if paras.isEmpty { return [] }
  let saidas = paras.map { para -> CVPixelBuffer? in
    let r = VNGenerateOpticalFlowRequest(targetedCVPixelBuffer: para, options: [:])
    r.revision = VNGenerateOpticalFlowRequestRevision1
    r.computationAccuracy = .medium
    r.outputPixelFormat = kCVPixelFormatType_TwoComponent32Float
    do {
      try VNImageRequestHandler(cvPixelBuffer: de, options: [:]).perform([r])
    } catch {
      falhar("o movimento do macOS falhou: \(error.localizedDescription)")
    }
    return r.results?.first?.pixelBuffer
  }
  var resultado = [(x: [Float], y: [Float])](repeating: ([], []), count: saidas.count)
  resultado.withUnsafeMutableBufferPointer { destino in
    DispatchQueue.concurrentPerform(iterations: saidas.count) { k in destino[k] = lerFluxo(saidas[k], l, a) }
  }
  return resultado
}

func lerFluxo(_ saida: CVPixelBuffer?, _ l: Int, _ a: Int) -> (x: [Float], y: [Float]) {
  var fx = [Float](repeating: 0, count: l * a)
  var fy = [Float](repeating: 0, count: l * a)
  guard let o = saida else { return (fx, fy) }
  CVPixelBufferLockBaseAddress(o, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(o, .readOnly) }
  let ol = CVPixelBufferGetWidth(o)
  let oa = CVPixelBufferGetHeight(o)
  let linha = CVPixelBufferGetBytesPerRow(o)
  let base = CVPixelBufferGetBaseAddress(o)!
  // a saída costuma vir no tamanho da entrada; se não vier, reamostra e corrige a escala
  let sx = Float(ol) / Float(l)
  let sy = Float(oa) / Float(a)
  for y in 0..<a {
    let oy = min(oa - 1, Int((Float(y) + 0.5) * sy))
    let p = (base + oy * linha).assumingMemoryBound(to: Float.self)
    for x in 0..<l {
      let ox = min(ol - 1, Int((Float(x) + 0.5) * sx))
      let vx = p[ox * 2]
      let vy = p[ox * 2 + 1]
      fx[y * l + x] = vx.isFinite ? vx / sx : 0
      fy[y * l + x] = vy.isFinite ? vy / sy : 0
    }
  }
  return (fx, fy)
}

// ---------------------------------------------------------------- imagem

@inline(__always) func lim(_ v: Float) -> Float { v < 0 ? 0 : (v > 1 ? 1 : v) }

// Divide 0..<n em blocos e roda nos núcleos do Mac. Cada bloco escreve só nas suas linhas.
let NUCLEOS = max(1, ProcessInfo.processInfo.activeProcessorCount)
func paralelo(_ n: Int, _ corpo: (Range<Int>) -> Void) {
  let blocos = min(n, NUCLEOS * 2)
  if blocos <= 1 { corpo(0..<n); return }
  DispatchQueue.concurrentPerform(iterations: blocos) { b in corpo((n * b / blocos)..<(n * (b + 1) / blocos)) }
}

// Valor no ponto (x, y) com interpolação; fora do quadro, repete a borda.
@inline(__always) func amostra(_ d: UnsafePointer<Float>, _ l: Int, _ a: Int, _ x: Float, _ y: Float) -> Float {
  let xc = min(max(x, 0), Float(l - 1))
  let yc = min(max(y, 0), Float(a - 1))
  let x0 = Int(xc)
  let y0 = Int(yc)
  let x1 = min(x0 + 1, l - 1)
  let y1 = min(y0 + 1, a - 1)
  let tx = xc - Float(x0)
  let ty = yc - Float(y0)
  let v0 = d[y0 * l + x0] + (d[y0 * l + x1] - d[y0 * l + x0]) * tx
  let v1 = d[y1 * l + x0] + (d[y1 * l + x1] - d[y1 * l + x0]) * tx
  return v0 + (v1 - v0) * ty
}

// Média de uma janela (2r+1) na horizontal e depois na vertical, repetindo a borda.
func caixa(_ s: [Float], _ l: Int, _ a: Int, _ r: Int) -> [Float] {
  if r <= 0 { return s }
  var tmp = [Float](repeating: 0, count: l * a)
  var out = [Float](repeating: 0, count: l * a)
  let inv = 1 / Float(2 * r + 1)
  s.withUnsafeBufferPointer { src in
    tmp.withUnsafeMutableBufferPointer { t in
      paralelo(a) { linhas in
        for y in linhas {
          let o = y * l
          var acc: Float = 0
          for k in -r...r { acc += src[o + min(max(k, 0), l - 1)] }
          for x in 0..<l {
            t[o + x] = acc * inv
            acc += src[o + min(x + r + 1, l - 1)] - src[o + max(x - r, 0)]
          }
        }
      }
    }
  }
  tmp.withUnsafeBufferPointer { t in
    out.withUnsafeMutableBufferPointer { d in
      paralelo(l) { colunas in
        var acc = [Float](repeating: 0, count: colunas.count)
        let c0 = colunas.lowerBound
        for k in -r...r {
          let o = min(max(k, 0), a - 1) * l
          for x in colunas { acc[x - c0] += t[o + x] }
        }
        for y in 0..<a {
          let o = y * l
          let mais = min(y + r + 1, a - 1) * l
          let menos = max(y - r, 0) * l
          for x in colunas {
            d[o + x] = acc[x - c0] * inv
            acc[x - c0] += t[mais + x] - t[menos + x]
          }
        }
      }
    }
  }
  return out
}

// Desfoque gaussiano: núcleo direto quando é pequeno; três caixas quando é grande (mesma forma, bem
// mais rápido).
func desfoque(_ s: [Float], _ l: Int, _ a: Int, _ sigma: Float) -> [Float] {
  if sigma <= 0 { return s }
  if sigma < 2 {
    let r = Int((sigma * 3).rounded(.up))
    var k = [Float](repeating: 0, count: 2 * r + 1)
    var soma: Float = 0
    for i in -r...r {
      let v = expf(-Float(i * i) / (2 * sigma * sigma))
      k[i + r] = v
      soma += v
    }
    for i in 0..<k.count { k[i] /= soma }
    var tmp = [Float](repeating: 0, count: l * a)
    var out = [Float](repeating: 0, count: l * a)
    s.withUnsafeBufferPointer { src in
      tmp.withUnsafeMutableBufferPointer { t in
        paralelo(a) { linhas in
          for y in linhas {
            let o = y * l
            for x in 0..<l {
              var acc: Float = 0
              for i in -r...r { acc += src[o + min(max(x + i, 0), l - 1)] * k[i + r] }
              t[o + x] = acc
            }
          }
        }
      }
    }
    tmp.withUnsafeBufferPointer { t in
      out.withUnsafeMutableBufferPointer { d in
        paralelo(a) { linhas in
          for y in linhas {
            for x in 0..<l {
              var acc: Float = 0
              for i in -r...r { acc += t[min(max(y + i, 0), a - 1) * l + x] * k[i + r] }
              d[y * l + x] = acc
            }
          }
        }
      }
    }
    return out
  }
  // larguras das três caixas que somam a variância da gaussiana
  let n: Float = 3
  var wl = Int(sqrtf(12 * sigma * sigma / n + 1))
  if wl % 2 == 0 { wl -= 1 }
  let m = Int(((12 * sigma * sigma - n * Float(wl * wl) - 4 * n * Float(wl) - 3 * n) / (-4 * Float(wl) - 4)).rounded())
  var out = s
  for i in 0..<3 {
    let largura = i < m ? wl : wl + 2
    out = caixa(out, l, a, (largura - 1) / 2)
  }
  return out
}

// Contagem de pontos ligados numa janela quadrada (2r+1): base da dilatação e da erosão de máscara
// de sim ou não, no mesmo tempo para qualquer raio.
func contagem(_ b: [Bool], _ l: Int, _ a: Int, _ r: Int) -> [Float] {
  let f = b.map { $0 ? Float(1) : Float(0) }
  let media = caixa(f, l, a, r)
  let area = Float((2 * r + 1) * (2 * r + 1))
  return media.map { $0 * area }
}
func dilata(_ b: [Bool], _ l: Int, _ a: Int, _ r: Int) -> [Bool] {
  r <= 0 ? b : contagem(b, l, a, r).map { $0 > 0.5 }
}
func erode(_ b: [Bool], _ l: Int, _ a: Int, _ r: Int) -> [Bool] {
  if r <= 0 { return b }
  let area = Float((2 * r + 1) * (2 * r + 1))
  return contagem(b, l, a, r).map { $0 > area - 0.5 }
}
func fecha(_ b: [Bool], _ l: Int, _ a: Int, _ r: Int) -> [Bool] { erode(dilata(b, l, a, r), l, a, r) }
func abre(_ b: [Bool], _ l: Int, _ a: Int, _ r: Int) -> [Bool] { dilata(erode(b, l, a, r), l, a, r) }

// Menor valor numa janela quadrada (erosão de tons de cinza), separável.
func minimo(_ s: [Float], _ l: Int, _ a: Int, _ r: Int) -> [Float] {
  var tmp = [Float](repeating: 0, count: l * a)
  var out = [Float](repeating: 0, count: l * a)
  s.withUnsafeBufferPointer { src in
    tmp.withUnsafeMutableBufferPointer { t in
      paralelo(a) { linhas in
        for y in linhas {
          for x in 0..<l {
            var v = Float.greatestFiniteMagnitude
            for i in max(0, x - r)...min(l - 1, x + r) { v = min(v, src[y * l + i]) }
            t[y * l + x] = v
          }
        }
      }
    }
  }
  tmp.withUnsafeBufferPointer { t in
    out.withUnsafeMutableBufferPointer { d in
      paralelo(a) { linhas in
        for y in linhas {
          for x in 0..<l {
            var v = Float.greatestFiniteMagnitude
            for j in max(0, y - r)...min(a - 1, y + r) { v = min(v, t[j * l + x]) }
            d[y * l + x] = v
          }
        }
      }
    }
  }
  return out
}

// Metade do tamanho (média de 2x2): o quadro em BGRA, para o movimento, e em cinza, para comparar.
func metade(_ bgra: [UInt8], _ l: Int, _ a: Int) -> (bgra: [UInt8], cinza: [Float]) {
  let l2 = l / 2
  let a2 = a / 2
  var out = [UInt8](repeating: 255, count: l2 * a2 * 4)
  var cinza = [Float](repeating: 0, count: l2 * a2)
  bgra.withUnsafeBufferPointer { s in
   out.withUnsafeMutableBufferPointer { out in
   cinza.withUnsafeMutableBufferPointer { cinza in
   paralelo(a2) { linhas in
    for y in linhas {
      for x in 0..<l2 {
        var c0: Float = 0, c1: Float = 0, c2: Float = 0
        for dy in 0..<2 {
          for dx in 0..<2 {
            let p = ((2 * y + dy) * l + 2 * x + dx) * 4
            c0 += Float(s[p])
            c1 += Float(s[p + 1])
            c2 += Float(s[p + 2])
          }
        }
        let q = (y * l2 + x) * 4
        out[q] = UInt8(c0 / 4 + 0.5)
        out[q + 1] = UInt8(c1 / 4 + 0.5)
        out[q + 2] = UInt8(c2 / 4 + 0.5)
        cinza[y * l2 + x] = (0.114 * c0 + 0.587 * c1 + 0.299 * c2) / 4
      }
    }
   }
   }
   }
  }
  return (out, cinza)
}

// Tabela para subir de tamanho com interpolação: para cada coluna e linha do tamanho grande, os dois
// vizinhos do tamanho pequeno e o peso (centro do pixel na mesma convenção do redimensionar comum).
struct Tabela {
  let x0: [Int], x1: [Int], wx: [Float], y0: [Int], y1: [Int], wy: [Float]
  init(_ l2: Int, _ a2: Int, _ l: Int, _ a: Int) {
    func eixo(_ n2: Int, _ n: Int) -> ([Int], [Int], [Float]) {
      var i0 = [Int](repeating: 0, count: n), i1 = i0, w = [Float](repeating: 0, count: n)
      let f = Float(n2) / Float(n)
      for i in 0..<n {
        let v = min(max((Float(i) + 0.5) * f - 0.5, 0), Float(n2 - 1))
        i0[i] = Int(v)
        i1[i] = min(i0[i] + 1, n2 - 1)
        w[i] = v - Float(i0[i])
      }
      return (i0, i1, w)
    }
    (x0, x1, wx) = eixo(l2, l)
    (y0, y1, wy) = eixo(a2, a)
  }
  @inline(__always) func valor(_ d: UnsafePointer<Float>, _ l2: Int, _ x: Int, _ y: Int) -> Float {
    let a = y0[y] * l2, b = y1[y] * l2
    let v0 = d[a + x0[x]] + (d[a + x1[x]] - d[a + x0[x]]) * wx[x]
    let v1 = d[b + x0[x]] + (d[b + x1[x]] - d[b + x0[x]]) * wx[x]
    return v0 + (v1 - v0) * wy[y]
  }
}

func dobra(_ s: [Float], _ l2: Int, _ a2: Int, _ l: Int, _ a: Int, escala: Float = 1, tabela: Tabela? = nil) -> [Float] {
  let t = tabela ?? Tabela(l2, a2, l, a)
  var out = [Float](repeating: 0, count: l * a)
  s.withUnsafeBufferPointer { src in
    out.withUnsafeMutableBufferPointer { d in
      paralelo(a) { linhas in
        for y in linhas {
          for x in 0..<l { d[y * l + x] = t.valor(src.baseAddress!, l2, x, y) * escala }
        }
      }
    }
  }
  return out
}

// ---------------------------------------------------------------- modo mascara

if MODO == "mascara" {
  while let q = lerQuadro(N * 4) {
    autoreleasepool { escrever(mascaraDoVision(pixelBuffer(q, L, A), L, A)) }
  }
  exit(0)
}

// ---------------------------------------------------------------- modo placa

// Preenche o que nunca foi visto com a cor dos arredores (pirâmide: média ponderada que desce e sobe).
func preencher(_ cor: [Float], _ peso: [Float], _ l: Int, _ a: Int) -> [Float] {
  if l <= 1 && a <= 1 { return cor }
  let l2 = max(1, (l + 1) / 2)
  let a2 = max(1, (a + 1) / 2)
  var c2 = [Float](repeating: 0, count: l2 * a2 * 3)
  var p2 = [Float](repeating: 0, count: l2 * a2)
  for y in 0..<a {
    for x in 0..<l {
      let i = y * l + x
      let j = (y / 2) * l2 + x / 2
      p2[j] += peso[i]
      for c in 0..<3 { c2[j * 3 + c] += cor[i * 3 + c] * peso[i] }
    }
  }
  for j in 0..<(l2 * a2) where p2[j] > 0 {
    for c in 0..<3 { c2[j * 3 + c] /= p2[j] }
    p2[j] = min(1, p2[j])
  }
  let grosso = preencher(c2, p2, l2, a2)
  // sobe com interpolação, para o preenchimento não sair em blocos
  var canais: [[Float]] = []
  for c in 0..<3 { canais.append(dobra((0..<(l2 * a2)).map { grosso[$0 * 3 + c] }, l2, a2, l, a)) }
  var out = cor
  for i in 0..<(l * a) {
    let w = min(1, peso[i])
    for c in 0..<3 { out[i * 3 + c] = cor[i * 3 + c] * w + canais[c][i] * (1 - w) }
  }
  return out
}

if MODO == "placa" {
  guard ARGS.count >= 5 else { falhar("uso: recorte-firme placa L A <arquivo.bgr>") }
  var amostras: [[UInt8]] = []
  var perto: [[Bool]] = []
  // "nem perto": 22 px nesta escala (no original, metade de 1080x1920)
  let raio = max(1, Int((22 * Float(L) / 540).rounded()))
  while let q = lerQuadro(N * 4) {
    autoreleasepool {
      let m = mascaraDoVision(pixelBuffer(q, L, A), L, A)
      perto.append(dilata(m.map { $0 > 6 }, L, A, raio))
      var bgr = [UInt8](repeating: 0, count: N * 3)
      for i in 0..<N {
        bgr[i * 3] = q[i * 4]
        bgr[i * 3 + 1] = q[i * 4 + 1]
        bgr[i * 3 + 2] = q[i * 4 + 2]
      }
      amostras.append(bgr)
    }
  }
  if amostras.isEmpty { falhar("nenhuma amostra do take para o fundo") }
  var cor = [Float](repeating: 0, count: N * 3)
  var conhecido = [Float](repeating: 0, count: N)
  var hist = [Int32](repeating: 0, count: 256)
  var valores = [UInt8](repeating: 0, count: amostras.count)
  var somaDesvio: Double = 0
  var pontosDesvio = 0
  for i in 0..<N {
    var vistos = 0
    for k in 0..<amostras.count where !perto[k][i] { vistos += 1 }
    if vistos < 4 { continue }
    conhecido[i] = 1
    for c in 0..<3 {
      var n = 0
      for k in 0..<amostras.count where !perto[k][i] {
        let v = amostras[k][i * 3 + c]
        valores[n] = v
        hist[Int(v)] += 1
        n += 1
      }
      var acc: Int32 = 0
      var med = 0
      let meio = Int32((n + 1) / 2)
      while med < 255 {
        acc += hist[med]
        if acc >= meio { break }
        med += 1
      }
      var desvio = 0
      for k in 0..<n {
        desvio += abs(Int(valores[k]) - med)
        hist[Int(valores[k])] = 0
      }
      cor[i * 3 + c] = Float(med)
      somaDesvio += Double(desvio) / Double(n)
      pontosDesvio += 1
    }
  }
  var placa = preencher(cor, conhecido, L, A)
  // onde o fundo nunca apareceu, só a cor geral: desfocada, para não inventar desenho
  let falta = conhecido.map { 1 - $0 }
  if falta.contains(where: { $0 > 0 }) {
    for c in 0..<3 {
      let canal = (0..<N).map { placa[$0 * 3 + c] }
      let liso = desfoque(canal, L, A, 12 * Float(L) / 540)
      for i in 0..<N where falta[i] > 0 { placa[i * 3 + c] = liso[i] }
    }
  }
  let bytes = placa.map { UInt8(min(255, max(0, $0.rounded()))) }
  do {
    try bytes.withUnsafeBufferPointer { try Data(buffer: $0).write(to: URL(fileURLWithPath: ARGS[4])) }
  } catch {
    falhar("não consegui gravar o fundo: \(error.localizedDescription)")
  }
  let desconhecido = Double(falta.reduce(0, +)) / Double(N)
  let desvio = pontosDesvio > 0 ? somaDesvio / Double(pontosDesvio) : 0
  print("{\"amostras\":\(amostras.count),\"desconhecido\":\((desconhecido * 1000).rounded() / 1000),\"desvio\":\((desvio * 100).rounded() / 100)}")
  exit(0)
}

// ---------------------------------------------------------------- modo firme

guard MODO == "firme" else { falhar("modo desconhecido: \(MODO)") }
guard ARGS.count >= 6, let ANTES = Int(ARGS[4]), let QUADROS = Int(ARGS[5]), ANTES >= 0, QUADROS > 0 else {
  falhar("uso: recorte-firme firme L A <antes> <quadros> [--placa arq l a] [--tronco i-j]")
}
var PLACA: [Float]? = nil
var TRONCO: [(Int, Int)] = []
var k = 6
while k < ARGS.count {
  if ARGS[k] == "--placa", k + 3 < ARGS.count, let pl = Int(ARGS[k + 2]), let pa = Int(ARGS[k + 3]) {
    guard let dados = FileManager.default.contents(atPath: ARGS[k + 1]), dados.count == pl * pa * 3 else { falhar("fundo real inválido: \(ARGS[k + 1])") }
    let bytes = [UInt8](dados)
    var placa = [Float](repeating: 0, count: N * 3)
    for c in 0..<3 {
      let canal = desfoque((0..<(pl * pa)).map { Float(bytes[$0 * 3 + c]) }, pl, pa, 2 * Float(pl) / Float(L))
      let grande = dobra(canal, pl, pa, L, A)
      for i in 0..<N { placa[i * 3 + c] = grande[i] }
    }
    PLACA = placa
    k += 4
  } else if ARGS[k] == "--tronco", k + 1 < ARGS.count {
    for parte in ARGS[k + 1].split(separator: ",") {
      let ab = parte.split(separator: "-")
      guard ab.count == 2, let i = Int(ab[0]), let j = Int(ab[1]), i <= j else { falhar("trecho de tronco inválido: \(parte)") }
      TRONCO.append((i, j))
    }
    k += 2
  } else {
    falhar("opção desconhecida: \(ARGS[k])")
  }
}

let L2 = L / 2
let A2 = A / 2
let SOBE = Tabela(L2, A2, L, A)
let ESCALA = Float(N) / Float(1080 * 1920)  // áreas medidas em 1080x1920

final class Bruto {
  let bgra: [UInt8]
  let mascara: [Float]
  let cinza: [Float]
  let meio: CVPixelBuffer
  init(_ q: [UInt8]) {
    bgra = q
    mascara = mascaraDoVision(pixelBuffer(q, L, A), L, A).map { Float($0) }
    let m = metade(q, L, A)
    cinza = m.cinza
    meio = pixelBuffer(m.bgra, L2, A2)
  }
}

final class Firme {
  let bgra: [UInt8]
  var alfa: [Float]   // 0 a 1
  var cor: [Float]    // BGR, 0 a 255
  init(bgra: [UInt8], alfa: [Float], cor: [Float]) {
    self.bgra = bgra
    self.alfa = alfa
    self.cor = cor
  }
}

// Fase 2 e 3 num quadro: a máscara dos vizinhos, levada pelo movimento até este quadro, entra na
// média só onde a cor levada bate (onde o movimento acertou). Depois, a cor da borda.
func firmar(_ t: Int, _ brutos: [Int: Bruto]) -> Firme {
  let b = brutos[t]!
  var soma = b.mascara
  var peso = [Float](repeating: 1, count: N)
  // vizinhos que valem (sem corte de cena no meio) e o movimento até cada um (o Vision, um de cada vez)
  var vizinhos: [(Bruto, Float)] = []
  for (passo, p) in [(-2, Float(0.35)), (-1, 0.8), (1, 0.8), (2, 0.35)] {
    guard let b2 = brutos[t + passo] else { continue }
    var dif: Float = 0
    for i in 0..<(L2 * A2) { dif += abs(b.cinza[i] - b2.cinza[i]) }
    if dif / Float(L2 * A2) <= 9 { vizinhos.append((b2, p)) }
  }
  let movimentos = fluxos(b.meio, vizinhos.map { $0.0.meio }, L2, A2)
  for (k, (b2, p)) in vizinhos.enumerated() {
    let (fx, fy) = movimentos[k]
    var erro = [Float](repeating: 0, count: L2 * A2)
    b2.cinza.withUnsafeBufferPointer { c2 in
      erro.withUnsafeMutableBufferPointer { erro in
        paralelo(A2) { linhas in
          for y in linhas {
            for x in 0..<L2 {
              let i = y * L2 + x
              erro[i] = abs(amostra(c2.baseAddress!, L2, A2, Float(x) + fx[i], Float(y) + fy[i]) - b.cinza[i])
            }
          }
        }
      }
    }
    let conf = desfoque(erro, L2, A2, 3).map { p * lim(1.4 - $0 / 9) }
    // em tamanho cheio: o movimento (dobrado) e a confiança sobem na mesma conta da máscara levada
    b2.mascara.withUnsafeBufferPointer { m2 in
      fx.withUnsafeBufferPointer { px in
        fy.withUnsafeBufferPointer { py in
          conf.withUnsafeBufferPointer { pc in
            soma.withUnsafeMutableBufferPointer { soma in
              peso.withUnsafeMutableBufferPointer { peso in
                paralelo(A) { linhas in
                  for y in linhas {
                    for x in 0..<L {
                      let cf = SOBE.valor(pc.baseAddress!, L2, x, y)
                      if cf < 1e-4 { continue }
                      let i = y * L + x
                      let mx = SOBE.valor(px.baseAddress!, L2, x, y) * 2
                      let my = SOBE.valor(py.baseAddress!, L2, x, y) * 2
                      soma[i] += amostra(m2.baseAddress!, L, A, Float(x) + mx, Float(y) + my) * cf
                      peso[i] += cf
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  var alfa = [Float](repeating: 0, count: N)
  for i in 0..<N { alfa[i] = soma[i] / peso[i] / 255 }
  alfa = desfoque(alfa, L, A, 0.7).map { lim(($0 - 0.14) / 0.72) }

  // cor verdadeira da borda: desconta a parede (fundo real) pela transparência e puxa a cor do miolo
  // onde a transparência é fraca
  // As médias da cor de dentro são lisas: saem na metade do tamanho (4 vezes menos conta) e sobem.
  let dentro = erode(alfa.map { $0 > 0.97 }, L, A, 5).map { $0 ? Float(1) : Float(0) }
  var meiaDentro = [Float](repeating: 0, count: L2 * A2)
  var meiaCor = [[Float]](repeating: [Float](repeating: 0, count: L2 * A2), count: 3)
  for y in 0..<A2 {
    for x in 0..<L2 {
      var w: Float = 0, c0: Float = 0, c1: Float = 0, c2: Float = 0
      for dy in 0..<2 {
        for dx in 0..<2 {
          let i = (2 * y + dy) * L + 2 * x + dx
          let d = dentro[i]
          w += d
          c0 += Float(b.bgra[i * 4]) * d
          c1 += Float(b.bgra[i * 4 + 1]) * d
          c2 += Float(b.bgra[i * 4 + 2]) * d
        }
      }
      let j = y * L2 + x
      meiaDentro[j] = w / 4
      meiaCor[0][j] = c0 / 4
      meiaCor[1][j] = c1 / 4
      meiaCor[2][j] = c2 / 4
    }
  }
  // a cor de dentro (D) e o quanto há miolo por perto (tem) já saem prontas na metade; só elas sobem
  let e1 = desfoque(meiaDentro, L2, A2, 2.5)
  let e2 = desfoque(meiaDentro, L2, A2, 8)
  var meiaD: [[Float]] = []
  for c in 0..<3 {
    let d1 = desfoque(meiaCor[c], L2, A2, 2.5)
    let d2 = desfoque(meiaCor[c], L2, A2, 8)
    meiaD.append((0..<(L2 * A2)).map { e1[$0] > 0.02 ? d1[$0] / max(e1[$0], 1e-3) : d2[$0] / max(e2[$0], 1e-3) })
  }
  let corDentro = meiaD.map { dobra($0, L2, A2, L, A, tabela: SOBE) }
  let temPerto = dobra(e2.map { lim($0 * 14) }, L2, A2, L, A, tabela: SOBE)
  // faixa de dentro, 3 a 4 px: o desfoque do celular já misturou a parede aqui
  let erodido = minimo(alfa, L, A, 3)
  let faixa = desfoque((0..<N).map { alfa[$0] > 0.6 ? lim(1 - erodido[$0]) : 0 }, L, A, 1)
  var cor = [Float](repeating: 0, count: N * 3)
  let dc0 = corDentro[0], dc1 = corDentro[1], dc2 = corDentro[2]
  let placa = PLACA ?? []
  let temPlaca = PLACA != nil
  cor.withUnsafeMutableBufferPointer { cor in
   paralelo(N) { faixaDePontos in
    for i in faixaDePontos {
    let z = alfa[i]
    let tem = temPerto[i]
    let b1 = lim((0.97 - z) / 0.35) * tem * 0.85
    let fxa = faixa[i] * 0.45 * tem
    for c in 0..<3 {
      let I = Float(b.bgra[i * 4 + c])
      let D = c == 0 ? dc0[i] : (c == 1 ? dc1[i] : dc2[i])
      var C: Float
      C = temPlaca ? min(255, max(0, (I - (1 - z) * placa[i * 3 + c]) / max(z, 0.35))) : I
      C = C * (1 - b1) + D * b1
      C = C * (1 - fxa) + D * fxa
      // longe da pessoa a cor não aparece: volta a do vídeo, que comprime melhor
      let perto = lim(z * 20)
      cor[i * 3 + c] = C * perto + I * (1 - perto)
    }
    }
   }
  }

  // furo pequeno cercado de pessoa (unha clara, botão, brilho) fecha
  fecharFuros(&alfa, &cor, b.bgra)
  return Firme(bgra: b.bgra, alfa: alfa, cor: cor)
}

// Furo pequeno e fechado de "fundo" no meio da pessoa vira pessoa. Mas um vão de verdade (o círculo
// do gesto de OK, o espaço entre o braço e o corpo) também é fechado e pequeno: com o fundo real,
// furo cuja cor é a do fundo naquele ponto fica aberto; sem ele, só fecha furo bem pequeno.
func fecharFuros(_ alfa: inout [Float], _ cor: inout [Float], _ bgra: [UInt8]) {
  let limite = Int((PLACA == nil ? 600 : 1500) * ESCALA)
  var marca = [Int32](repeating: 0, count: N)
  var pilha: [Int] = []
  var membros: [Int] = []
  var rotulo: Int32 = 0
  let corte: Float = 235.0 / 255
  for inicio in 0..<N where alfa[inicio] < corte && marca[inicio] == 0 {
    rotulo += 1
    marca[inicio] = rotulo
    pilha.append(inicio)
    membros.removeAll(keepingCapacity: true)
    var x0 = L, y0 = A, x1 = 0, y1 = 0
    while let i = pilha.popLast() {
      membros.append(i)
      let x = i % L
      let y = i / L
      x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y)
      if x > 0 && marca[i - 1] == 0 && alfa[i - 1] < corte { marca[i - 1] = rotulo; pilha.append(i - 1) }
      if x < L - 1 && marca[i + 1] == 0 && alfa[i + 1] < corte { marca[i + 1] = rotulo; pilha.append(i + 1) }
      if y > 0 && marca[i - L] == 0 && alfa[i - L] < corte { marca[i - L] = rotulo; pilha.append(i - L) }
      if y < A - 1 && marca[i + L] == 0 && alfa[i + L] < corte { marca[i + L] = rotulo; pilha.append(i + L) }
    }
    if membros.count >= limite || x0 <= 2 || y0 <= 2 || x1 >= L - 3 || y1 >= A - 3 { continue }
    if let placa = PLACA {
      var dif: Float = 0
      for i in membros {
        var d: Float = 0
        for c in 0..<3 { d = max(d, abs(Float(bgra[i * 4 + c]) - placa[i * 3 + c])) }
        dif += d
      }
      if dif / Float(membros.count) < 24 { continue }
    }
    // o furo e 2 px em volta viram pessoa, com a cor do próprio vídeo
    for i in membros {
      let x = i % L
      let y = i / L
      for dy in -2...2 {
        for dx in -2...2 where dx * dx + dy * dy <= 5 {
          let nx = x + dx
          let ny = y + dy
          if nx < 0 || ny < 0 || nx >= L || ny >= A { continue }
          let j = ny * L + nx
          alfa[j] = 1
          for c in 0..<3 { cor[j * 3 + c] = Float(bgra[j * 4 + c]) }
        }
      }
    }
  }
}

// Fase extra, só nos trechos pedidos: o que é pessoa antes e depois, com a mesma cor, é pessoa agora.
// JANELA: quadros olhados de cada lado (o recortar lê até 7 de contexto antes e depois da cena).
let JANELA = TRONCO.isEmpty ? 0 : 7
let ANTES_FIRMES = min(ANTES, JANELA)        // quadros de contexto antes da cena que também são firmados
let LIMITE_FIRMES = QUADROS + JANELA          // até onde firmar depois da cena (se a entrada tiver)
func noTronco(_ t: Int) -> Bool { TRONCO.contains { $0.0 <= t && t <= $0.1 } }
var troncoPedidos = 0
var troncoConsertados = 0

// Devolve uma cópia consertada; os vizinhos continuam com a máscara de antes do conserto.
func consertarTronco(_ t: Int, _ firmes: [Int: Firme]) -> Firme {
  let f = firmes[t]!
  let original = f
  let y0 = Int(Float(A) * 0.6)
  let la = L
  let aa = A - y0
  let n = la * aa
  let antes = ((t - JANELA)..<t).compactMap { firmes[$0] }
  let depois = ((t + 1)...(t + JANELA)).compactMap { firmes[$0] }
  if antes.isEmpty || depois.isEmpty { return original }
  var fechado = [Float](repeating: 0, count: n)
  var falta = [Bool](repeating: false, count: n)
  var quantos = 0
  for i in 0..<n {
    let g = y0 * L + i
    var ma: Float = 0
    var md: Float = 0
    for x in antes { ma = max(ma, x.alfa[g]) }
    for x in depois { md = max(md, x.alfa[g]) }
    fechado[i] = min(ma, md)
    if (fechado[i] - f.alfa[g]) * 255 > 10 {
      falta[i] = true
      quantos += 1
    }
  }
  let minimoArea = Int(150 * ESCALA)
  if quantos <= minimoArea { return original }
  var igual = [Bool](repeating: false, count: n)
  for x in antes + depois {
    for i in 0..<n where !igual[i] {
      let g = y0 * L + i
      if x.alfa[g] * 255 > 240 {
        var d = 0
        for c in 0..<3 { d = max(d, abs(Int(x.bgra[g * 4 + c]) - Int(f.bgra[g * 4 + c]))) }
        if d < 16 { igual[i] = true }
      }
    }
  }
  var kk = fecha((0..<n).map { falta[$0] && igual[$0] }, la, aa, 4)
  // só falha larga; a borda fina fica como está
  let larga = dilata(abre(kk, la, aa, 7), la, aa, 14)
  // ponto com a cor do fundo real é fundo (uma cadeira atrás do braço, a parede no vão): não vira pessoa
  var fundo = [Bool](repeating: false, count: n)
  if let placa = PLACA {
    for i in 0..<n {
      let g = y0 * L + i
      var d: Float = 0
      for c in 0..<3 { d = max(d, abs(Float(f.bgra[g * 4 + c]) - placa[g * 3 + c])) }
      fundo[i] = d < 20
    }
  }
  kk = (0..<n).map { kk[$0] && fechado[$0] * 255 > 10 && larga[$0] && !fundo[$0] }
  if kk.filter({ $0 }).count <= minimoArea { return original }
  let novo = Firme(bgra: f.bgra, alfa: f.alfa, cor: f.cor)
  var subiu = [Bool](repeating: false, count: n)
  for i in 0..<n where kk[i] {
    let g = y0 * L + i
    let alfaAntes = novo.alfa[g]
    novo.alfa[g] = max(alfaAntes, fechado[i])
    subiu[i] = novo.alfa[g] - alfaAntes > 0.02
  }
  let suave = desfoque(dilata(kk, la, aa, 7).map { $0 ? Float(1) : Float(0) }, la, aa, 3)
  for i in 0..<n {
    let g = y0 * L + i
    // onde a transparência subiu, a cor é a do vídeo: a cor limpa de um ponto que era quase
    // transparente sai escura e viraria um bloco preto agora que aparece
    if subiu[i] {
      for c in 0..<3 { novo.cor[g * 3 + c] = Float(f.bgra[g * 4 + c]) }
      continue
    }
    let z = lim(suave[i] * 1.3) * (novo.alfa[g] * 255 > 200 ? 1 : 0)
    if z <= 0 { continue }
    for c in 0..<3 { novo.cor[g * 3 + c] = novo.cor[g * 3 + c] * (1 - z) + Float(f.bgra[g * 4 + c]) * z }
  }
  troncoConsertados += 1
  return novo
}

func emitir(_ f: Firme) {
  var out = [UInt8](repeating: 0, count: N * 4)
  for i in 0..<N {
    out[i * 4] = UInt8(min(255, max(0, f.cor[i * 3].rounded())))
    out[i * 4 + 1] = UInt8(min(255, max(0, f.cor[i * 3 + 1].rounded())))
    out[i * 4 + 2] = UInt8(min(255, max(0, f.cor[i * 3 + 2].rounded())))
    out[i * 4 + 3] = UInt8(min(255, max(0, (f.alfa[i] * 255).rounded())))
  }
  escrever(out)
}

// Fila: uma linha à parte lê os quadros e já faz a máscara do Vision (até 8 à frente), enquanto
// esta firma os anteriores. Cada fase guarda só a janela que precisa e solta o resto.
var brutos: [Int: Bruto] = [:]
var firmes: [Int: Firme] = [:]
var lidos = 0
let condicao = NSCondition()
var adiantados: [Int: Bruto] = [:]
var feitosNaFrente = 0
var entradaAcabou = false
let leitor = Thread {
  var i = 0
  while true {
    condicao.lock()
    while adiantados.count >= 8 { condicao.wait() }
    condicao.unlock()
    guard let q = lerQuadro(N * 4) else { break }
    let b = autoreleasepool { Bruto(q) }
    condicao.lock()
    adiantados[i] = b
    i += 1
    feitosNaFrente = i
    condicao.broadcast()
    condicao.unlock()
  }
  condicao.lock()
  entradaAcabou = true
  condicao.broadcast()
  condicao.unlock()
}
leitor.stackSize = 8 << 20
leitor.start()

func garantirLido(_ i: Int) {
  condicao.lock()
  defer { condicao.unlock() }
  while lidos <= i {
    while adiantados[lidos] == nil && !(entradaAcabou && feitosNaFrente <= lidos) { condicao.wait() }
    guard let b = adiantados.removeValue(forKey: lidos) else { return }
    brutos[lidos] = b
    lidos += 1
    condicao.broadcast()
  }
}

var emitidos = 0
// índice de saída do próximo quadro a firmar; negativo = contexto antes da cena (só com --tronco)
var proximoFirme = -ANTES_FIRMES
while emitidos < QUADROS {
  // firma até JANELA quadros à frente do que vai sair (com --tronco, também os de contexto depois)
  while proximoFirme < LIMITE_FIRMES && proximoFirme <= emitidos + JANELA {
    let t = ANTES + proximoFirme
    garantirLido(t + 2)
    if brutos[t] == nil { break }
    autoreleasepool { firmes[proximoFirme] = firmar(t, brutos) }
    for velho in brutos.keys where velho < t - 1 { brutos.removeValue(forKey: velho) }
    proximoFirme += 1
  }
  guard firmes[emitidos] != nil else { break }
  if JANELA > 0 && noTronco(emitidos) {
    troncoPedidos += 1
    emitir(consertarTronco(emitidos, firmes))
  } else {
    emitir(firmes[emitidos]!)
  }
  for velho in firmes.keys where velho < emitidos - JANELA { firmes.removeValue(forKey: velho) }
  emitidos += 1
}
if emitidos < QUADROS { falhar("a entrada acabou antes: \(emitidos) de \(QUADROS) quadros") }
if !TRONCO.isEmpty {
  FileHandle.standardError.write("{\"tronco_pedidos\":\(troncoPedidos),\"tronco_consertados\":\(troncoConsertados)}\n".data(using: .utf8)!)
}

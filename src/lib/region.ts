export interface Point {
  x: number
  y: number
}

/** 物体認識モデルの入力は1辺1024、出力マスクは1辺256(どちらも右と下に余白を足した正方形) */
export const SAM_SIDE = 1024
export const SAM_MASK_SIDE = 256

/** 長辺が1024になる大きさ */
export function samSize(width: number, height: number) {
  const scale = SAM_SIDE / Math.max(width, height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/**
 * モデルの出力(0より大きいほど選択範囲らしい値)を、なめらかに拡大して不透明度にする。
 * 値のまま拡大してから境界を決めるので、粗いマスクでも輪郭が階段状にならない。
 */
export function logitsToPixels(logits: Float32Array, width: number, height: number) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const scale = SAM_MASK_SIDE / SAM_SIDE
  const last = SAM_MASK_SIDE - 1
  let area = 0
  for (let y = 0; y < height; y++) {
    const sy = Math.min(last, Math.max(0, (y + 0.5) * scale - 0.5))
    const y0 = Math.floor(sy)
    const row0 = y0 * SAM_MASK_SIDE
    const row1 = Math.min(last, y0 + 1) * SAM_MASK_SIDE
    for (let x = 0; x < width; x++) {
      const sx = Math.min(last, Math.max(0, (x + 0.5) * scale - 0.5))
      const x0 = Math.floor(sx)
      const x1 = Math.min(last, x0 + 1)
      const dx = sx - x0
      const top = logits[row0 + x0] * (1 - dx) + logits[row0 + x1] * dx
      const bottom = logits[row1 + x0] * (1 - dx) + logits[row1 + x1] * dx
      const value = top + (bottom - top) * (sy - y0)
      const i = (y * width + x) * 4
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 255
      pixels[i + 3] = (value / 2 + 0.5) * 255
      if (value > 0) area++
    }
  }
  return { pixels, area }
}

/** なぞった線から、両端を含めて等間隔に最大 max 個の点を選ぶ */
export function samplePoints(points: Point[], max: number) {
  if (points.length <= max) return points
  return Array.from({ length: max }, (_, i) => points[Math.round((i * (points.length - 1)) / (max - 1))])
}

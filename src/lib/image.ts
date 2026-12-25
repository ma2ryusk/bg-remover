export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** これ以下の不透明度は「透明」とみなす(マスクの薄いノイズを余白に含めるため) */
const ALPHA_THRESHOLD = 16

/** iOS Safari の Canvas 上限(約1678万画素)に収める */
const MAX_SIDE = 4096
const MAX_PIXELS = 16_000_000

export function fitSize(width: number, height: number, maxSide = MAX_SIDE, maxPixels = MAX_PIXELS) {
  const scale = Math.min(1, maxSide / Math.max(width, height), Math.sqrt(maxPixels / (width * height)))
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  }
}

/** RGBA画素の帯から、不透明画素の外周を求める。1つもなければ null */
export function opaqueBounds(data: Uint8ClampedArray, width: number, offsetY = 0): Rect | null {
  const height = data.length / 4 / width
  let left = width
  let right = -1
  let top = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= ALPHA_THRESHOLD) continue
      if (x < left) left = x
      if (x > right) right = x
      if (top < 0) top = y
      bottom = y
    }
  }
  if (right < 0) return null
  return { x: left, y: top + offsetY, width: right - left + 1, height: bottom - top + 1 }
}

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a || !b) return a ?? b
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}

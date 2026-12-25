import type { Rect } from './image'

/** 被写体の範囲を広げる割合。輪郭の外側の背景も見せたほうが、AIが境目を判断しやすい */
const MARGIN = 0.08
/** 範囲が画像のこの割合を超えるなら、拡大しても細かくならないので2回目を省く */
const MAX_COVERAGE = 0.9
/** 2回目の被写体が1回目のこの割合を下回ったら、見失ったとみなして1回目を使う */
const MIN_KEPT = 0.3

const LOW = 0.35
const HIGH = 0.85

/** 背景に残る薄いムラを消し、被写体の中の透けを埋める。境目のなめらかさは残す。被写体の画素数を返す */
export function cleanAlpha(data: Uint8ClampedArray) {
  let area = 0
  for (let i = 3; i < data.length; i += 4) {
    const t = Math.min(1, Math.max(0, (data[i] / 255 - LOW) / (HIGH - LOW)))
    data[i] = t * t * (3 - 2 * t) * 255
    if (data[i] > 127) area++
  }
  return area
}

/** 1回目のマスク(1辺 side)で見つけた範囲から、2回目に拡大する元画像の範囲を決める。不要なら null */
export function focusRect(found: Rect | null, side: number, width: number, height: number): Rect | null {
  if (!found) return null
  const sx = width / side
  const sy = height / side
  const margin = MARGIN * Math.max(found.width * sx, found.height * sy)
  const x = Math.max(0, found.x * sx - margin)
  const y = Math.max(0, found.y * sy - margin)
  const rect = {
    x,
    y,
    width: Math.min(width, (found.x + found.width) * sx + margin) - x,
    height: Math.min(height, (found.y + found.height) * sy + margin) - y,
  }
  return (rect.width * rect.height) / (width * height) > MAX_COVERAGE ? null : rect
}

/** 2回目の結果を採用してよいか。面積はどちらも1辺が同じマスク上の画素数 */
export function keepsSubject(firstArea: number, secondArea: number, rect: Rect, width: number, height: number) {
  return secondArea * ((rect.width * rect.height) / (width * height)) >= firstArea * MIN_KEPT
}

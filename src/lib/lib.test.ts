import { describe, expect, it } from 'vitest'
import { isSupported, outputName } from './files'
import { fitSize, opaqueBounds, unionRect } from './image'
import { cleanAlpha, focusRect, keepsSubject } from './refine'
import { logitsToPixels, SAM_MASK_SIDE, samplePoints, samSize } from './region'
import { clampView, MAX_ZOOM, zoomView } from './view'

function pixels(width: number, height: number, opaque: [number, number, number][]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (const [x, y, alpha] of opaque) data[(y * width + x) * 4 + 3] = alpha
  return data
}

describe('opaqueBounds', () => {
  it('不透明画素の外周を返す', () => {
    const data = pixels(6, 5, [[1, 2, 255], [4, 3, 200]])
    expect(opaqueBounds(data, 6)).toEqual({ x: 1, y: 2, width: 4, height: 2 })
  })
  it('薄いノイズは無視する', () => {
    expect(opaqueBounds(pixels(4, 4, [[0, 0, 16], [2, 2, 17]]), 4)).toEqual({ x: 2, y: 2, width: 1, height: 1 })
  })
  it('すべて透明なら null', () => {
    expect(opaqueBounds(pixels(3, 3, []), 3)).toBeNull()
  })
  it('帯に分けても全体と同じ結果になる', () => {
    const points: [number, number, number][] = [[1, 0, 255], [3, 3, 255]]
    const data = pixels(5, 4, points)
    const half = 5 * 2 * 4
    const joined = unionRect(opaqueBounds(data.slice(0, half), 5), opaqueBounds(data.slice(half), 5, 2))
    expect(joined).toEqual(opaqueBounds(data, 5))
  })
})

describe('fitSize', () => {
  it('上限内なら変えない', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 4000, height: 3000 })
  })
  it('長辺と総画素数の両方を守る', () => {
    const { width, height } = fitSize(8064, 6048)
    expect(Math.max(width, height)).toBeLessThanOrEqual(4096)
    expect(width * height).toBeLessThanOrEqual(16_000_000)
    expect(width / height).toBeCloseTo(4 / 3, 2)
    const square = fitSize(5000, 5000)
    expect(square.width * square.height).toBeLessThanOrEqual(16_000_000)
  })
})

describe('outputName', () => {
  it('拡張子を _nobg.png に替える', () => {
    expect(outputName('跳馬.演技.JPG')).toBe('跳馬.演技_nobg.png')
  })
  it('重複には番号を付ける', () => {
    const used = new Set<string>()
    expect(['a.jpg', 'A.png', 'a.webp'].map((n) => outputName(n, used))).toEqual([
      'a_nobg.png',
      'A_nobg_2.png',
      'a_nobg_3.png',
    ])
  })
})

describe('isSupported', () => {
  it('対応形式だけを通す', () => {
    expect(isSupported(new File([], 'a.webp', { type: 'image/webp' }))).toBe(true)
    expect(isSupported(new File([], 'a.JPG'))).toBe(true)
    expect(isSupported(new File([], 'a.gif', { type: 'image/gif' }))).toBe(false)
  })
})

describe('編集画面の表示位置', () => {
  const image = { width: 300, height: 200 }
  const stage = { width: 300, height: 400 }
  it('収まる軸は中央、はみ出す軸は端で止まる', () => {
    expect(clampView({ x: 50, y: 0, zoom: 1 }, image, stage)).toEqual({ x: 0, y: 100, zoom: 1 })
    expect(clampView({ x: -999, y: 0, zoom: 2 }, image, stage)).toEqual({ x: -300, y: 0, zoom: 2 })
  })
  it('拡大しても指の下の点は動かない', () => {
    const before = { x: -40, y: -10, zoom: 2 }
    const at = { x: 120, y: 80 }
    const after = zoomView(before, 1.5, at)
    expect((at.x - after.x) / after.zoom).toBeCloseTo((at.x - before.x) / before.zoom)
    expect((at.y - after.y) / after.zoom).toBeCloseTo((at.y - before.y) / before.zoom)
  })
  it('拡大率の上限を超えない', () => {
    const at = { x: 10, y: 10 }
    const view = zoomView({ x: 0, y: 0, zoom: MAX_ZOOM }, 4, at)
    expect(view).toEqual({ x: 0, y: 0, zoom: MAX_ZOOM })
  })
})

describe('自動選択', () => {
  it('長辺を1024に合わせる', () => {
    expect(samSize(3000, 1500)).toEqual({ width: 1024, height: 512 })
    expect(samSize(100, 200)).toEqual({ width: 512, height: 1024 })
  })
  it('出力を拡大し、範囲の内側を不透明、外側を透明にする', () => {
    const logits = new Float32Array(SAM_MASK_SIDE ** 2).fill(-8)
    for (let y = 0; y < 64; y++) logits.fill(8, y * SAM_MASK_SIDE, y * SAM_MASK_SIDE + 64)
    const { pixels, area } = logitsToPixels(logits, 1024, 512)
    const alpha = (x: number, y: number) => pixels[(y * 1024 + x) * 4 + 3]
    expect(alpha(100, 100)).toBe(255)
    expect(alpha(400, 100)).toBe(0)
    expect(alpha(100, 400)).toBe(0)
    // 補間で角がわずかに丸まる
    expect(Math.abs(area - 256 * 256)).toBeLessThan(10)
  })
  it('線の両端を含めて点を間引く', () => {
    const line = Array.from({ length: 50 }, (_, x) => ({ x, y: 0 }))
    const picked = samplePoints(line, 6)
    expect(picked).toHaveLength(6)
    expect([picked[0].x, picked[5].x]).toEqual([0, 49])
    expect(samplePoints(line.slice(0, 1), 6)).toHaveLength(1)
  })
})

describe('切り抜きの仕上げ', () => {
  it('薄いムラを消し、濃いところは不透明にして、被写体の画素数を返す', () => {
    const data = pixels(5, 1, [[0, 0, 80], [1, 0, 153], [2, 0, 220], [3, 0, 255]])
    expect(cleanAlpha(data)).toBe(3)
    expect([3, 11, 15, 19].map((i) => data[i])).toEqual([0, 255, 255, 0])
    expect(data[7]).toBeGreaterThan(100)
    expect(data[7]).toBeLessThan(160)
  })
  it('被写体の周りに余白を付け、画像の外には出ない', () => {
    const rect = focusRect({ x: 0, y: 256, width: 256, height: 512 }, 1024, 2048, 1024)!
    expect(rect.x).toBe(0)
    expect(rect.y).toBeCloseTo(256 - 512 * 0.08)
    expect(rect.width).toBeCloseTo(512 + 512 * 0.08)
    expect(rect.height).toBeCloseTo(512 + 2 * 512 * 0.08)
  })
  it('被写体がない、または画面いっぱいなら2回目を省く', () => {
    expect(focusRect(null, 1024, 800, 600)).toBeNull()
    expect(focusRect({ x: 20, y: 20, width: 980, height: 980 }, 1024, 800, 600)).toBeNull()
  })
  it('被写体を見失った2回目は使わない', () => {
    const rect = { x: 0, y: 0, width: 50, height: 50 }
    expect(keepsSubject(1000, 4000, rect, 100, 100)).toBe(true)
    expect(keepsSubject(1000, 1000, rect, 100, 100)).toBe(false)
  })
})

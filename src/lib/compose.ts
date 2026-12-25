import { fitSize, opaqueBounds, unionRect, type Rect } from './image'
import type { Output, Variant } from './protocol'
import { drawStroke, type Stroke } from './strokes'

const PREVIEW_SIDE = 960
const STRIP_ROWS = 512
/** 手直しを描くマスクの長辺。元の解像度では使用メモリが倍になるため抑える */
const EDIT_MASK_SIDE = 2048

export function canvasOf(width: number, height: number, willReadFrequently = false) {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently })
  if (!ctx) throw new Error('Canvasを作成できません')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

export function release(canvas: OffscreenCanvas) {
  canvas.width = canvas.height = 1
}

function findBounds(ctx: OffscreenCanvasRenderingContext2D, width: number, height: number) {
  let bounds: Rect | null = null
  for (let y = 0; y < height; y += STRIP_ROWS) {
    const rows = Math.min(STRIP_ROWS, height - y)
    bounds = unionRect(bounds, opaqueBounds(ctx.getImageData(0, y, width, rows).data, width, y))
  }
  return bounds
}

async function crop(source: CanvasImageSource, rect: Rect, width: number, height: number) {
  const { canvas, ctx } = canvasOf(width, height)
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  release(canvas)
  return blob
}

async function createVariant(original: ImageBitmap, cutout: OffscreenCanvas, rect: Rect): Promise<Variant> {
  const preview = fitSize(rect.width, rect.height, PREVIEW_SIDE)
  // original は縮小前の寸法のままなので、切り出す範囲を換算する
  const sx = original.width / cutout.width
  const sy = original.height / cutout.height
  const originalRect = { x: rect.x * sx, y: rect.y * sy, width: rect.width * sx, height: rect.height * sy }
  return {
    png: await crop(cutout, rect, rect.width, rect.height),
    width: rect.width,
    height: rect.height,
    cutout: await crop(cutout, rect, preview.width, preview.height),
    original: await crop(original, originalRect, preview.width, preview.height),
  }
}

/** 元画像をマスクで切り抜き、保存用と表示用の画像を作る */
export async function compose(
  original: ImageBitmap,
  mask: CanvasImageSource,
  strokes: Stroke[] = [],
): Promise<Omit<Output, 'mask'>> {
  const { width, height } = fitSize(original.width, original.height)
  const { canvas, ctx } = canvasOf(width, height)
  ctx.drawImage(original, 0, 0, width, height)
  ctx.globalCompositeOperation = 'destination-in'
  if (strokes.length) {
    const size = fitSize(width, height, EDIT_MASK_SIDE)
    const edited = canvasOf(size.width, size.height)
    edited.ctx.drawImage(mask, 0, 0, size.width, size.height)
    for (const stroke of strokes) drawStroke(edited.ctx, stroke)
    ctx.drawImage(edited.canvas, 0, 0, width, height)
    release(edited.canvas)
  } else {
    ctx.drawImage(mask, 0, 0, width, height)
  }

  const bounds = findBounds(ctx, width, height)
  const full = await createVariant(original, canvas, { x: 0, y: 0, width, height })
  const hasMargin = bounds && (bounds.width < width || bounds.height < height)
  const trimmed = hasMargin ? await createVariant(original, canvas, bounds) : full
  release(canvas)
  return { full, trimmed, empty: !bounds, downscaled: width < original.width }
}

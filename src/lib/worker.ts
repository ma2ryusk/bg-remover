/// <reference lib="webworker" />
import { preload, segmentForeground, type Config } from '@imgly/background-removal'
import { fitSize, opaqueBounds, unionRect, type Rect } from './image'
import type { ErrorKind, Output, Request, Response, Variant } from './protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope
const send = (message: Response) => scope.postMessage(message)

/** モデルの入力寸法。先にこの大きさへ縮めて渡し、ライブラリ側で巨大な配列を作らせない */
const MODEL_SIDE = 1024
const PREVIEW_SIDE = 960
const STRIP_ROWS = 512

/** モデル + WASM の合計バイト数(配信元 1.7.0 の resources.json より) */
const DOWNLOAD_BYTES = 88_152_708 + 11_819_815 + 25_539

let current: Request | null = null
const downloaded = new Map<string, number>()

// ライブラリは最初に渡した progress を使い続けるため、処理中の画像は current から引く
function onProgress(key: string, loaded: number) {
  if (!current || !key.startsWith('fetch:')) return
  downloaded.set(key, loaded)
  const sum = [...downloaded.values()].reduce((a, b) => a + b, 0)
  send({ type: 'download', id: current.id, ratio: Math.min(1, sum / DOWNLOAD_BYTES) })
}

function canvasOf(width: number, height: number, willReadFrequently = false) {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently })
  if (!ctx) throw new Error('Canvasを作成できません')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

function release(canvas: OffscreenCanvas) {
  canvas.width = canvas.height = 1
}

async function createMask(source: ImageBitmap, config: Config) {
  const { canvas, ctx } = canvasOf(MODEL_SIDE, MODEL_SIDE, true)
  ctx.drawImage(source, 0, 0, MODEL_SIDE, MODEL_SIDE)
  const { data } = ctx.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE)
  const type = `image/x-rgba8;width=${MODEL_SIDE};height=${MODEL_SIDE}`
  const mask = await segmentForeground(new Blob([data], { type }), config)
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(await mask.arrayBuffer()), MODEL_SIDE, MODEL_SIDE),
    0,
    0,
  )
  return canvas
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

async function run(request: Request): Promise<Output> {
  let kind: ErrorKind = 'decode'
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(request.file)

    kind = 'model'
    const config: Config = {
      // 軽量版の isnet_quint8 は背景にムラが残るため使わない
      model: 'isnet_fp16',
      device: 'cpu',
      output: { format: 'image/x-rgba8' },
      progress: onProgress,
    }
    await preload(config)

    kind = 'process'
    send({ type: 'compute', id: request.id })
    const mask = await createMask(bitmap, config)
    const { width, height } = fitSize(bitmap.width, bitmap.height)
    const { canvas, ctx } = canvasOf(width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(mask, 0, 0, width, height)
    release(mask)

    const whole = { x: 0, y: 0, width, height }
    const bounds = findBounds(ctx, width, height)
    const full = await createVariant(bitmap, canvas, whole)
    const hasMargin = bounds && (bounds.width < width || bounds.height < height)
    const trimmed = hasMargin ? await createVariant(bitmap, canvas, bounds) : full
    release(canvas)
    return { full, trimmed, empty: !bounds, downscaled: width < bitmap.width }
  } catch (cause) {
    throw Object.assign(new Error(String(cause)), { kind })
  } finally {
    bitmap?.close()
  }
}

scope.onmessage = async ({ data }: MessageEvent<Request>) => {
  current = data
  try {
    send({ type: 'done', id: data.id, output: await run(data) })
  } catch (error) {
    const { kind, message } = error as Error & { kind: ErrorKind }
    send({ type: 'error', id: data.id, kind, message })
  } finally {
    current = null
  }
}

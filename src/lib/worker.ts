/// <reference lib="webworker" />
import { preload, segmentForeground, type Config } from '@imgly/background-removal'
import { canvasOf, compose, release } from './compose'
import { fitSize, opaqueBounds, type Rect } from './image'
import type { ErrorKind, Output, Request, Response } from './protocol'
import { cleanAlpha, focusRect, keepsSubject } from './refine'

const scope = self as unknown as DedicatedWorkerGlobalScope
const send = (message: Response) => scope.postMessage(message)

/** モデルの入力寸法。先にこの大きさへ縮めて渡し、ライブラリ側で巨大な配列を作らせない */
const MODEL_SIDE = 1024
/** 保存しておくマスクの長辺の上限 */
const MASK_SIDE = 3072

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

/** 元画像の rect の範囲だけをAIに渡して、マスクを得る */
async function segment(source: ImageBitmap, rect: Rect, config: Config) {
  const { canvas, ctx } = canvasOf(MODEL_SIDE, MODEL_SIDE, true)
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, MODEL_SIDE, MODEL_SIDE)
  const { data } = ctx.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE)
  const type = `image/x-rgba8;width=${MODEL_SIDE};height=${MODEL_SIDE}`
  const result = await segmentForeground(new Blob([data], { type }), config)
  const pixels = new Uint8ClampedArray(await result.arrayBuffer())
  const area = cleanAlpha(pixels)
  ctx.putImageData(new ImageData(pixels, MODEL_SIDE, MODEL_SIDE), 0, 0)
  return { canvas, area, bounds: opaqueBounds(pixels, MODEL_SIDE) }
}

/** 全体から被写体を見つけ、その周りを拡大してもう一度切り抜く。小さく写った人ほど輪郭が細かくなる */
async function createMask(source: ImageBitmap, config: Config) {
  const { width, height } = source
  const first = await segment(source, { x: 0, y: 0, width, height }, config)
  const rect = focusRect(first.bounds, MODEL_SIDE, width, height)
  if (!rect) return first.canvas
  const second = await segment(source, rect, config)
  if (!keepsSubject(first.area, second.area, rect, width, height)) {
    release(second.canvas)
    return first.canvas
  }
  release(first.canvas)

  // 拡大した分の細かさを失わない大きさのマスクに置く
  const zoom = Math.min(1, MODEL_SIDE / Math.max(rect.width, rect.height))
  const size = fitSize(width, height, Math.max(MODEL_SIDE, Math.min(MASK_SIDE, Math.max(width, height) * zoom)))
  const { canvas, ctx } = canvasOf(size.width, size.height)
  const sx = size.width / width
  const sy = size.height / height
  ctx.drawImage(second.canvas, rect.x * sx, rect.y * sy, rect.width * sx, rect.height * sy)
  release(second.canvas)
  return canvas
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
    const output = { ...(await compose(bitmap, mask)), mask: await mask.convertToBlob({ type: 'image/png' }) }
    release(mask)
    return output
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

/// <reference lib="webworker" />
import { preload, segmentForeground, type Config } from '@imgly/background-removal'
import { canvasOf, compose, release } from './compose'
import type { ErrorKind, Output, Request, Response } from './protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope
const send = (message: Response) => scope.postMessage(message)

/** モデルの入力寸法。先にこの大きさへ縮めて渡し、ライブラリ側で巨大な配列を作らせない */
const MODEL_SIDE = 1024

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

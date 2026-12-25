/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web'
import ortModule from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url'
import ortBinary from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import { canvasOf, release } from './compose'
import type { SelectRequest, SelectResponse } from './protocol'
import { logitsToPixels, SAM_MASK_SIDE, SAM_SIDE, samSize, type Point } from './region'

const scope = self as unknown as DedicatedWorkerGlobalScope
const send = (message: SelectResponse, transfer: Transferable[] = []) => scope.postMessage(message, transfer)

/** SlimSAM(Apache-2.0)。内容が変わらないよう版を固定する */
const MODEL_URL =
  'https://huggingface.co/Xenova/slimsam-77-uniform/resolve/5850ab45f587c112167512ffef949107115e26a0/onnx/'
const ENCODER = { name: 'vision_encoder_fp16.onnx', bytes: 12_170_657 }
const DECODER = { name: 'prompt_encoder_mask_decoder_fp16.onnx', bytes: 8_550_118 }
const CACHE = 'slimsam-77-uniform'

const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]

ort.env.logLevel = 'error'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = {
  mjs: new URL(ortModule, self.location.href).href,
  wasm: new URL(ortBinary, self.location.href).href,
}

/** 配信元は転送のたびにURLが変わりブラウザのキャッシュが効かないため、自分で保存する */
async function openCache() {
  try {
    return await caches.open(CACHE)
  } catch {
    return null // プライベートブラウズなどでは使えない
  }
}

async function fetchModel({ name, bytes }: typeof ENCODER, onLoad: (length: number) => void) {
  const url = MODEL_URL + name
  const cache = await openCache()
  const cached = await cache?.match(url)
  if (cached) {
    onLoad(bytes)
    return cached.arrayBuffer()
  }
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`${name}: HTTP ${response.status}`)
  const data = new Uint8Array(bytes)
  let offset = 0
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) break
    data.set(value, offset)
    offset += value.length
    onLoad(value.length)
  }
  if (offset !== bytes) throw new Error(`${name}: ${bytes}バイトのうち${offset}バイトしか届きませんでした`)
  await cache?.put(url, new Response(data)).catch(() => undefined) // 空き容量不足なら保存しない
  return data.buffer
}

interface Session {
  decoder: ort.InferenceSession
  features: Record<string, ort.Tensor>
  width: number
  height: number
}

let session: Session | null = null

async function open(file: File) {
  let loaded = 0
  const onLoad = (length: number) => {
    loaded += length
    send({ type: 'download', ratio: loaded / (ENCODER.bytes + DECODER.bytes) })
  }
  const [encoderData, decoderData] = await Promise.all([
    fetchModel(ENCODER, onLoad),
    fetchModel(DECODER, onLoad),
  ])
  send({ type: 'analyze' })

  const bitmap = await createImageBitmap(file)
  const { width, height } = samSize(bitmap.width, bitmap.height)
  const { canvas, ctx } = canvasOf(width, height, true)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const { data } = ctx.getImageData(0, 0, width, height)
  release(canvas)

  const plane = SAM_SIDE * SAM_SIDE
  const input = new Float32Array(plane * 3)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++)
        input[c * plane + y * SAM_SIDE + x] = (data[(y * width + x) * 4 + c] / 255 - MEAN[c]) / STD[c]

  const encoder = await ort.InferenceSession.create(encoderData)
  const features = await encoder.run({
    pixel_values: new ort.Tensor('float32', input, [1, 3, SAM_SIDE, SAM_SIDE]),
  })
  await encoder.release()
  const decoder = await ort.InferenceSession.create(decoderData)
  session = { decoder, features, width, height }
  send({ type: 'ready' })
}

async function pick(points: Point[]) {
  if (!session) return
  const { decoder, features, width, height } = session
  const count = points.length
  const output = await decoder.run({
    image_embeddings: features.image_embeddings,
    image_positional_embeddings: features.image_positional_embeddings,
    input_points: new ort.Tensor(
      'float32',
      Float32Array.from(points.flatMap(({ x, y }) => [x * width, y * width])),
      [1, 1, count, 2],
    ),
    input_labels: new ort.Tensor('int64', new BigInt64Array(count).fill(1n), [1, 1, count]),
  })
  const masks = output.pred_masks.data as Float32Array
  const scores = output.iou_scores.data as Float32Array

  const size = SAM_MASK_SIDE * SAM_MASK_SIDE
  const found = [...scores]
    .map((score, i) => ({ score, ...logitsToPixels(masks.subarray(i * size, (i + 1) * size), width, height) }))
    .filter(({ area }) => area > 0)
    .sort((a, b) => a.area - b.area)
  const best = found.reduce((top, item, i) => (item.score > found[top].score ? i : top), 0)
  const choices = await Promise.all(
    found.map(({ pixels }) => createImageBitmap(new ImageData(pixels, width, height))),
  )
  send({ type: 'picked', choices, best }, choices)
}

scope.onmessage = async ({ data }: MessageEvent<SelectRequest>) => {
  try {
    if (data.type === 'open') await open(data.file)
    else await pick(data.points)
  } catch (error) {
    send({ type: 'error', message: String(error) })
  }
}

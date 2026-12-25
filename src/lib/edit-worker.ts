/// <reference lib="webworker" />
import { compose } from './compose'
import type { EditRequest, EditResponse } from './protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async ({ data: { file, mask, strokes } }: MessageEvent<EditRequest>) => {
  let response: EditResponse
  try {
    const [original, auto] = await Promise.all([createImageBitmap(file), createImageBitmap(mask)])
    response = { ok: true, output: { ...(await compose(original, auto, strokes)), mask } }
  } catch (error) {
    response = { ok: false, message: String(error) }
  }
  scope.postMessage(response)
}

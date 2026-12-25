import type { EditRequest, EditResponse, ErrorKind, Output, Request, Response } from './protocol'
import type { Stroke } from './strokes'

export type Progress = { stage: 'prepare' } | { stage: 'download'; ratio: number } | { stage: 'compute' }

export class RemoveError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string,
  ) {
    super(message)
  }
}

let worker: Worker | null = null

function discardWorker() {
  worker?.terminate()
  worker = null
}

/** 1枚を処理する。同時に呼び出さないこと */
export function removeBackground(id: string, file: File, onProgress: (p: Progress) => void) {
  return new Promise<Output>((resolve, reject) => {
    worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

    const fail = (kind: ErrorKind, message: string) => {
      // ライブラリはモデル取得の失敗も記憶するので、作り直さないと再試行できない
      if (kind !== 'decode') discardWorker()
      reject(new RemoveError(kind, message))
    }
    worker.onerror = (event) => fail('process', event.message)
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.id !== id) return
      if (data.type === 'download') onProgress({ stage: 'download', ratio: data.ratio })
      else if (data.type === 'compute') onProgress({ stage: 'compute' })
      else if (data.type === 'done') resolve(data.output)
      else fail(data.kind, data.message)
    }

    onProgress({ stage: 'prepare' })
    worker.postMessage({ id, file } satisfies Request)
  })
}

/** 手直しを反映する。AIの処理を待たずに済むよう、別のWorkerで行う */
export function applyStrokes(file: File, mask: Blob, strokes: Stroke[]) {
  const editor = new Worker(new URL('./edit-worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Output>((resolve, reject) => {
    editor.onerror = (event) => reject(new RemoveError('process', event.message))
    editor.onmessage = ({ data }: MessageEvent<EditResponse>) =>
      data.ok ? resolve(data.output) : reject(new RemoveError('process', data.message))
    editor.postMessage({ file, mask, strokes } satisfies EditRequest)
  }).finally(() => editor.terminate())
}

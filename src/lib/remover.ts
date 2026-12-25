import type { ErrorKind, Output, Request, Response } from './protocol'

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

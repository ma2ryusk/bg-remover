import { useCallback, useEffect, useRef, useState } from 'react'
import type { SelectRequest, SelectResponse } from './lib/protocol'
import type { Point } from './lib/region'

export type SelectorState =
  | { stage: 'off' }
  | { stage: 'download'; ratio: number }
  | { stage: 'analyze' }
  | { stage: 'ready' }
  | { stage: 'picking' }
  | { stage: 'error' }

/** 物体認識のWorker。start で準備を始め、画面を閉じると破棄してメモリを空ける */
export function useSelector(file: File, onPicked: (choices: ImageBitmap[], best: number) => void) {
  const [state, setState] = useState<SelectorState>({ stage: 'off' })
  const worker = useRef<Worker | null>(null)
  const handler = useRef(onPicked)
  handler.current = onPicked

  const stop = useCallback(() => {
    worker.current?.terminate()
    worker.current = null
  }, [])

  useEffect(() => stop, [stop])

  const start = useCallback(() => {
    if (worker.current) return
    const created = new Worker(new URL('./lib/select-worker.ts', import.meta.url), { type: 'module' })
    worker.current = created
    const fail = (message: string) => {
      console.error(message)
      stop()
      setState({ stage: 'error' })
    }
    created.onerror = (event) => fail(event.message)
    created.onmessage = ({ data }: MessageEvent<SelectResponse>) => {
      if (data.type === 'download') setState({ stage: 'download', ratio: data.ratio })
      else if (data.type === 'analyze') setState({ stage: 'analyze' })
      else if (data.type === 'error') fail(data.message)
      else {
        setState({ stage: 'ready' })
        if (data.type === 'picked') handler.current(data.choices, data.best)
      }
    }
    setState({ stage: 'download', ratio: 0 })
    created.postMessage({ type: 'open', file } satisfies SelectRequest)
  }, [file, stop])

  const pick = useCallback((points: Point[]) => {
    setState({ stage: 'picking' })
    worker.current?.postMessage({ type: 'pick', points } satisfies SelectRequest)
  }, [])

  return { state, start, pick }
}

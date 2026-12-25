import { useCallback, useRef, useState } from 'react'
import type { ErrorKind, Output, Variant } from './lib/protocol'
import { applyStrokes, RemoveError, removeBackground, type Progress } from './lib/remover'
import type { Stroke } from './lib/strokes'

export interface View {
  png: Blob
  width: number
  height: number
  cutoutUrl: string
  originalUrl: string
}

export interface Result {
  full: View
  trimmed: View
  mask: Blob
  strokes: Stroke[]
  empty: boolean
  downscaled: boolean
}

type State =
  | { status: 'waiting'; sourceUrl: string }
  | { status: 'processing'; sourceUrl: string; progress: Progress }
  | { status: 'error'; sourceUrl: string; reason: ErrorKind }
  | { status: 'done'; result: Result }

export type Job = { id: string; file: File } & State

function toView(variant: Variant): View {
  return {
    png: variant.png,
    width: variant.width,
    height: variant.height,
    cutoutUrl: URL.createObjectURL(variant.cutout),
    originalUrl: URL.createObjectURL(variant.original),
  }
}

function toResult(output: Output, strokes: Stroke[] = []): Result {
  const full = toView(output.full)
  // 余白がないときは同じ画像なので、URLも共有する
  const same =
    output.trimmed.width === output.full.width && output.trimmed.height === output.full.height
  return {
    full,
    trimmed: same ? full : toView(output.trimmed),
    mask: output.mask,
    strokes,
    empty: output.empty,
    downscaled: output.downscaled,
  }
}

function releaseUrls(job: Job) {
  if (job.status !== 'done') {
    URL.revokeObjectURL(job.sourceUrl)
    return
  }
  for (const view of [job.result.full, job.result.trimmed]) {
    URL.revokeObjectURL(view.cutoutUrl)
    URL.revokeObjectURL(view.originalUrl)
  }
}

export function useJobs() {
  const [jobs, setJobs] = useState<Job[]>([])
  // 順番待ちの処理は再描画をまたいで続くため、最新の一覧を ref でも持つ
  const latest = useRef<Job[]>([])
  const running = useRef(false)

  const commit = useCallback((next: Job[]) => {
    latest.current = next
    setJobs(next)
  }, [])

  /** 途中で削除された画像には何もしない */
  const patch = useCallback(
    (id: string, state: State) =>
      commit(latest.current.map((job) => (job.id === id ? { id, file: job.file, ...state } : job))),
    [commit],
  )

  const pump = useCallback(async () => {
    if (running.current) return
    running.current = true
    for (;;) {
      const job = latest.current.find((j) => j.status === 'waiting')
      if (job?.status !== 'waiting') break
      const { id, file, sourceUrl } = job
      try {
        const output = await removeBackground(id, file, (progress) =>
          patch(id, { status: 'processing', sourceUrl, progress }),
        )
        if (latest.current.some((j) => j.id === id)) {
          patch(id, { status: 'done', result: toResult(output) })
          URL.revokeObjectURL(sourceUrl)
        }
      } catch (error) {
        console.error(error)
        patch(id, {
          status: 'error',
          sourceUrl,
          reason: error instanceof RemoveError ? error.kind : 'process',
        })
      }
    }
    running.current = false
  }, [patch])

  const add = useCallback(
    (files: File[]) => {
      const added = files.map(
        (file): Job => ({
          id: crypto.randomUUID(),
          file,
          status: 'waiting',
          sourceUrl: URL.createObjectURL(file),
        }),
      )
      commit([...latest.current, ...added])
      void pump()
    },
    [commit, pump],
  )

  const retry = useCallback(
    (id: string) => {
      const job = latest.current.find((j) => j.id === id)
      if (job?.status !== 'error') return
      patch(id, { status: 'waiting', sourceUrl: job.sourceUrl })
      void pump()
    },
    [patch, pump],
  )

  const edit = useCallback(
    async (id: string, strokes: Stroke[]) => {
      const find = () => latest.current.find((j) => j.id === id)
      const job = find()
      if (job?.status !== 'done') return
      const output = await applyStrokes(job.file, job.result.mask, strokes)
      const old = find()
      if (!old) return
      patch(id, { status: 'done', result: toResult(output, strokes) })
      releaseUrls(old)
    },
    [patch],
  )

  const remove = useCallback(
    (id: string) => {
      latest.current.filter((j) => j.id === id).forEach(releaseUrls)
      commit(latest.current.filter((j) => j.id !== id))
    },
    [commit],
  )

  const clear = useCallback(() => {
    latest.current.forEach(releaseUrls)
    commit([])
  }, [commit])

  return { jobs, add, retry, edit, remove, clear }
}

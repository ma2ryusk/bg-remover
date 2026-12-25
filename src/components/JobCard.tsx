import { useState, type CSSProperties } from 'react'
import { outputName, saveBlob } from '../lib/files'
import type { ErrorKind } from '../lib/protocol'
import type { Progress } from '../lib/remover'
import type { Stroke } from '../lib/strokes'
import type { Job } from '../useJobs'
import { Editor } from './Editor'
import { ProgressBar } from './ProgressBar'
import type { Backdrop } from './Settings'

interface Props {
  job: Job
  trim: boolean
  backdrop: Backdrop
  color: string
  onRetry: (id: string) => void
  onEdit: (id: string, strokes: Stroke[]) => Promise<void>
  onRemove: (id: string) => void
}

const STATUS = {
  waiting: { label: '待機中', style: 'bg-mist text-navy-soft' },
  processing: { label: '処理中', style: 'bg-navy text-white' },
  done: { label: '完了', style: 'bg-white text-navy ring-2 ring-inset ring-navy' },
  error: { label: 'エラー', style: 'bg-red-100 text-red-900' },
}

const ERRORS: Record<ErrorKind, string> = {
  decode: '画像を開けませんでした。ファイルが壊れていないか確認してください。',
  model: 'AIモデルをダウンロードできませんでした。通信環境を確認して、もう一度試してください。',
  process: '処理中に問題が起きました。ほかのアプリやタブを閉じて、もう一度試してください。',
}

function JobProgress({ progress }: { progress: Progress }) {
  if (progress.stage === 'download' && progress.ratio < 1)
    return <ProgressBar label="AIモデルをダウンロード中（初回のみ）" ratio={progress.ratio} />
  if (progress.stage === 'compute') return <ProgressBar label="背景を切り抜いています" />
  return <ProgressBar label="AIを準備しています" />
}

export function JobCard({ job, trim, backdrop, color, onRetry, onEdit, onRemove }: Props) {
  const [comparing, setComparing] = useState(false)
  const [editing, setEditing] = useState(false)
  const status = STATUS[job.status]
  const view = job.status === 'done' ? (trim ? job.result.trimmed : job.result.full) : null
  // 開けない画像は、表示も再試行もできない
  const unreadable = job.status === 'error' && job.reason === 'decode'
  const showsCutout = view && !comparing

  const surface = !showsCutout || backdrop === 'checker' ? 'checker' : ''
  const surfaceStyle: CSSProperties | undefined = surface
    ? undefined
    : { backgroundColor: backdrop === 'custom' ? color : backdrop }

  const hold = {
    onPointerDown: () => setComparing(true),
    onPointerUp: () => setComparing(false),
    onPointerLeave: () => setComparing(false),
    onPointerCancel: () => setComparing(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  }

  const src = view
    ? comparing
      ? view.originalUrl
      : view.cutoutUrl
    : job.status !== 'done'
      ? job.sourceUrl
      : undefined

  return (
    <li className="overflow-hidden rounded-2xl bg-white">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className={`shrink-0 rounded px-2 py-0.5 text-sm font-bold ${status.style}`}>{status.label}</span>
        <span className="min-w-0 flex-1 truncate" title={job.file.name}>
          {job.file.name}
        </span>
        <button
          type="button"
          className="-mr-2 min-h-11 shrink-0 px-2 text-sm underline underline-offset-4"
          aria-label={`${job.file.name}を削除`}
          onClick={() => onRemove(job.id)}
        >
          削除
        </button>
      </div>

      {!unreadable && (
        <div
          className={`relative flex h-72 items-center justify-center sm:h-96 ${surface} ${view ? 'hold-target' : ''}`}
          style={surfaceStyle}
          {...(view ? hold : {})}
        >
          <img
            src={src}
            alt={showsCutout ? `${job.file.name}の透過結果` : `${job.file.name}の元画像`}
            decoding="async"
            draggable={false}
            className={`pointer-events-none max-h-full max-w-full object-contain ${view ? '' : 'opacity-60'}`}
          />
          {view && comparing && (
            <span className="absolute top-3 left-3 rounded bg-navy px-2 py-0.5 text-sm font-bold text-white">
              元画像
            </span>
          )}
        </div>
      )}

      <div className="space-y-3 p-4">
        {job.status === 'waiting' && <p className="text-sm text-navy-soft">順番が来ると自動で始まります。</p>}
        {job.status === 'processing' && <JobProgress progress={job.progress} />}

        {job.status === 'error' && (
          <>
            <p role="alert">{ERRORS[job.reason]}</p>
            {!unreadable && (
              <button
                type="button"
                className="min-h-12 w-full rounded-lg bg-accent px-4 text-[1.1875rem] font-bold text-white hover:bg-accent-deep"
                onClick={() => onRetry(job.id)}
              >
                もう一度試す
              </button>
            )}
          </>
        )}

        {job.status === 'done' && view && (
          <>
            {job.result.empty && (
              <p role="alert">残る部分がありません。「残す・消すところを選ぶ」で、残したいところを塗ってください。</p>
            )}
            <p className="text-sm text-navy-soft tabular-nums">
              {view.width} × {view.height} px
              {job.result.downscaled && '（大きな画像のため縮小しました）'}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                className="min-h-12 rounded-lg border-2 border-navy px-4 font-bold active:bg-mist"
                onClick={() => setEditing(true)}
              >
                残す・消すところを選ぶ
              </button>
              <button
                type="button"
                className="hold-target min-h-12 touch-manipulation rounded-lg border-2 border-navy px-4 font-bold active:bg-mist"
                {...hold}
                onKeyDown={(e) => {
                  if (e.key !== ' ' && e.key !== 'Enter') return
                  e.preventDefault()
                  setComparing(true)
                }}
                onKeyUp={() => setComparing(false)}
                onBlur={() => setComparing(false)}
              >
                押している間、元画像を表示
              </button>
              <button
                type="button"
                className="min-h-12 rounded-lg bg-accent px-4 text-[1.1875rem] font-bold text-white hover:bg-accent-deep sm:col-span-2"
                onClick={() => saveBlob(view.png, outputName(job.file.name))}
              >
                PNGを保存
              </button>
            </div>
            {editing && (
              <Editor
                file={job.file}
                mask={job.result.mask}
                initial={job.result.strokes}
                onApply={(strokes) => onEdit(job.id, strokes)}
                onClose={() => setEditing(false)}
              />
            )}
          </>
        )}
      </div>
    </li>
  )
}

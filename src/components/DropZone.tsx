import { useEffect, useRef, useState } from 'react'
import { ACCEPT } from '../lib/files'

interface Props {
  compact: boolean
  onFiles: (files: File[]) => void
}

export function DropZone({ compact, onFiles }: Props) {
  const [dragging, setDragging] = useState(false)
  const handler = useRef(onFiles)
  handler.current = onFiles

  // 枠の外に落としても画像がブラウザで開いてしまわないよう、画面全体で受け取る
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(false)
      handler.current([...e.dataTransfer!.files])
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  return (
    <label
      className={`relative block overflow-hidden rounded-2xl bg-navy text-white ${
        dragging ? 'ring-4 ring-accent' : ''
      }`}
    >
      <span aria-hidden className="checker cut-corner absolute inset-y-0 right-0 w-2/5" />
      <span
        className={`relative flex flex-col items-start gap-4 px-5 sm:px-8 ${compact ? 'py-6' : 'py-12 sm:py-16'}`}
      >
        {!compact && (
          <span className="max-w-[13em] text-2xl leading-snug font-bold sm:text-3xl">
            写真を選ぶと、背景が自動で消えます
          </span>
        )}
        <span className="rounded-lg bg-accent px-6 py-3 text-[1.1875rem] font-bold">
          {dragging ? 'ここに放して追加' : compact ? '写真を追加' : '写真を選ぶ'}
        </span>
        <span className="max-w-[62%] text-sm">
          PNG・JPG・WebP。まとめて選べます。
          <span className="hidden sm:inline">ドラッグ＆ドロップでも追加できます。</span>
        </span>
      </span>
      <input
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = '' // 同じ画像をもう一度選べるようにする
        }}
      />
    </label>
  )
}

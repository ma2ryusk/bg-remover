import { useState } from 'react'
import { DropZone } from './components/DropZone'
import { JobCard } from './components/JobCard'
import { ProgressBar } from './components/ProgressBar'
import { Settings, type Backdrop } from './components/Settings'
import { isSupported, outputName, saveBlob } from './lib/files'
import { useJobs } from './useJobs'

export default function App() {
  const { jobs, add, retry, edit, remove, clear } = useJobs()
  const [backdrop, setBackdrop] = useState<Backdrop>('checker')
  const [color, setColor] = useState('#7DB8E8')
  const [trim, setTrim] = useState(false)
  const [notice, setNotice] = useState('')
  const [zipping, setZipping] = useState(false)

  const done = jobs.filter((job) => job.status === 'done')
  const finished = jobs.filter((job) => job.status === 'done' || job.status === 'error').length

  function handleFiles(files: File[]) {
    const rejected = files.filter((file) => !isSupported(file))
    setNotice(
      rejected.length
        ? `読み込めない形式です：${rejected.map((f) => f.name).join('、')}。PNG・JPG・WebPを選んでください。`
        : '',
    )
    const supported = files.filter(isSupported)
    if (supported.length) add(supported)
  }

  async function saveZip() {
    setZipping(true)
    setNotice('')
    try {
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()
      const used = new Set<string>()
      for (const { file, result } of done)
        zip.file(outputName(file.name, used), (trim ? result.trimmed : result.full).png)
      // PNGは圧縮済みなので、まとめるだけにする
      saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), 'nobg_images.zip')
    } catch (error) {
      console.error(error)
      setNotice('ZIPを作成できませんでした。枚数を減らすか、1枚ずつ保存してください。')
    } finally {
      setZipping(false)
    }
  }

  function handleClear() {
    if (!window.confirm(`${jobs.length}枚の画像をすべて消します。保存していない結果は元に戻せません。`)) return
    clear()
    setNotice('')
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 py-6 sm:py-10">
        <header>
          <h1 className="text-2xl font-bold">背景透過</h1>
          <p className="text-sm text-navy-soft">鯖江高校体操部作成</p>
        </header>

        <main className="space-y-4">
          <DropZone compact={jobs.length > 0} onFiles={handleFiles} />

          {notice && (
            <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 wrap-anywhere text-red-900">
              {notice}
            </p>
          )}

          {jobs.length === 0 ? (
            <div className="space-y-2 text-sm">
              <p>写真は端末の中だけで処理され、外部には送信されません。</p>
              <p>
                初めて使うときは、AIモデル（約100MB）をダウンロードします。Wi-Fiでの利用をおすすめします。
              </p>
            </div>
          ) : (
            <>
              <Settings
                backdrop={backdrop}
                color={color}
                trim={trim}
                onBackdrop={setBackdrop}
                onColor={setColor}
                onTrim={setTrim}
              />
              <ul className="space-y-4">
                {jobs.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    trim={trim}
                    backdrop={backdrop}
                    color={color}
                    onRetry={retry}
                    onEdit={edit}
                    onRemove={remove}
                  />
                ))}
              </ul>
            </>
          )}
        </main>

        <footer className="text-sm text-navy-soft">
          <a
            href="https://github.com/ma2ryusk/bg-remover"
            target="_blank"
            rel="noreferrer"
            className="inline-block py-2 underline underline-offset-4"
          >
            ソースコード（AGPL-3.0）
          </a>
        </footer>
      </div>

      {jobs.length > 0 && (
        <div className="sticky bottom-0 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-2xl space-y-3 px-4 py-3">
            {finished < jobs.length && (
              <ProgressBar label={`${jobs.length}枚中 ${finished}枚が終わりました`} ratio={finished / jobs.length} />
            )}
            <div className="flex gap-2">
              <button type="button" className="min-h-12 shrink-0 rounded-lg border-2 border-navy px-4 font-bold" onClick={handleClear}>
                全クリア
              </button>
              <button
                type="button"
                className="min-h-12 flex-1 rounded-lg bg-accent px-3 text-[1.1875rem] leading-tight font-bold text-white hover:bg-accent-deep disabled:bg-line disabled:text-navy-soft"
                disabled={done.length === 0 || zipping}
                onClick={saveZip}
              >
                {zipping ? 'ZIPを作成中' : done.length ? `${done.length}枚をZIPで保存` : 'ZIPで保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

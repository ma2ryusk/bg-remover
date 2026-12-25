import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { fitSize } from '../lib/image'
import { drawStroke, type BrushMode, type Stroke } from '../lib/strokes'
import { clampView, MAX_ZOOM, zoomView, type Size, type View } from '../lib/view'

interface Props {
  file: File
  mask: Blob
  initial: Stroke[]
  onApply: (strokes: Stroke[]) => Promise<void>
  onClose: () => void
}

const WORK_SIDE = 1600
const MODES: { value: BrushMode; label: string }[] = [
  { value: 'keep', label: '残す' },
  { value: 'erase', label: '消す' },
]

function layer({ width, height }: Size) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

interface Layers {
  original: CanvasRenderingContext2D
  /** AIが作ったマスク */
  auto: CanvasRenderingContext2D
  /** 手直しを加えたマスク */
  mask: CanvasRenderingContext2D
  cutout: CanvasRenderingContext2D
}

const outlineButton =
  'min-h-11 rounded-lg border-2 border-navy px-1 font-bold whitespace-nowrap disabled:border-line disabled:text-navy-soft'

export function Editor({ file, mask, initial, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const layers = useRef<Layers | null>(null)
  const drawing = useRef<Stroke | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const frame = useRef(0)

  const [work, setWork] = useState<Size | null>(null)
  const [stageSize, setStageSize] = useState<Size>({ width: 0, height: 0 })
  const [rawView, setRawView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const [mode, setMode] = useState<BrushMode>('erase')
  const [brush, setBrush] = useState(32)
  const [strokes, setStrokes] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const fit = work ? Math.min(stageSize.width / work.width, stageSize.height / work.height) : 0
  const image = { width: (work?.width ?? 0) * fit, height: (work?.height ?? 0) * fit }
  const view = clampView(rawView, image, stageSize)

  /** 消える部分は元画像を薄く見せ、どこを残せるか分かるようにする */
  const paint = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const ctx = screen.current?.getContext('2d')
      if (!ctx || !layers.current) return
      const { original, mask, cutout } = layers.current
      const { width, height } = ctx.canvas
      cutout.globalCompositeOperation = 'copy'
      cutout.drawImage(original.canvas, 0, 0)
      cutout.globalCompositeOperation = 'destination-in'
      cutout.drawImage(mask.canvas, 0, 0)
      ctx.clearRect(0, 0, width, height)
      ctx.globalAlpha = 0.25
      ctx.drawImage(original.canvas, 0, 0)
      ctx.globalAlpha = 1
      ctx.drawImage(cutout.canvas, 0, 0)
    })
  }, [])

  const rebuild = useCallback(
    (list: Stroke[]) => {
      if (!layers.current) return
      const { auto, mask } = layers.current
      mask.clearRect(0, 0, mask.canvas.width, mask.canvas.height)
      mask.drawImage(auto.canvas, 0, 0)
      for (const stroke of list) drawStroke(mask, stroke)
      paint()
    },
    [paint],
  )

  useEffect(() => {
    dialog.current?.showModal()
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setStageSize({ width, height })
    })
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([createImageBitmap(file), createImageBitmap(mask)])
      .then(([original, auto]) => {
        if (active) {
          const size = fitSize(original.width, original.height, WORK_SIDE)
          const made = { original: layer(size), auto: layer(size), mask: layer(size), cutout: layer(size) }
          made.original.drawImage(original, 0, 0, size.width, size.height)
          made.auto.drawImage(auto, 0, 0, size.width, size.height)
          layers.current = made
          setWork(size)
        }
        original.close()
        auto.close()
      })
      .catch((error) => {
        console.error(error)
        if (active) setMessage('画像を開けませんでした。ほかのタブを閉じて、もう一度開いてください。')
      })
    return () => {
      active = false
      cancelAnimationFrame(frame.current)
      // iOS Safari は Canvas のメモリを解放するのが遅いので、すぐに縮める
      for (const ctx of Object.values(layers.current ?? {})) ctx.canvas.width = ctx.canvas.height = 0
      layers.current = null
    }
  }, [file, mask])

  useEffect(() => rebuild(strokes), [work, strokes, rebuild])

  const position = (e: { clientX: number; clientY: number }) => {
    const rect = stage.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const displayedWidth = image.width * view.zoom
  const toImage = (p: { x: number; y: number }) => ({
    x: (p.x - view.x) / displayedWidth,
    y: (p.y - view.y) / displayedWidth,
  })
  const moveRing = (p: { x: number; y: number } | null) => {
    if (!ring.current) return
    ring.current.style.visibility = p ? 'visible' : 'hidden'
    if (p) ring.current.style.transform = `translate(${p.x - brush / 2}px, ${p.y - brush / 2}px)`
  }

  function handleDown(e: PointerEvent) {
    if (!work || busy || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = position(e)
    pointers.current.set(e.pointerId, p)
    if (pointers.current.size === 1) {
      drawing.current = { mode, size: brush / displayedWidth, points: [toImage(p)] }
      drawStroke(layers.current!.mask, drawing.current)
      moveRing(p)
      paint()
    } else if (drawing.current) {
      // 2本目の指が触れたら拡大・移動に切り替え、描きかけの線は取り消す
      drawing.current = null
      moveRing(null)
      rebuild(strokes)
    }
  }

  function handleMove(e: PointerEvent) {
    const p = position(e)
    const previous = pointers.current.get(e.pointerId)
    if (!previous) {
      if (e.pointerType === 'mouse') moveRing(p)
      return
    }
    if (drawing.current) {
      const { mode, size, points } = drawing.current
      const next = toImage(p)
      drawStroke(layers.current!.mask, { mode, size, points: [points[points.length - 1], next] })
      points.push(next)
      moveRing(p)
      paint()
    } else if (pointers.current.size === 2) {
      const [other] = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, q]) => q)
      const middle = (a: { x: number; y: number }) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 })
      const distance = (a: { x: number; y: number }) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y))
      const factor = distance(p) / distance(previous)
      const [from, to] = [middle(previous), middle(p)]
      setRawView((v) => zoomView(clampView(v, image, stageSize), factor, from, to))
    }
    pointers.current.set(e.pointerId, p)
  }

  function handleUp(e: PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return
    if (e.pointerType !== 'mouse') moveRing(null)
    const stroke = drawing.current
    drawing.current = null
    if (!stroke) return
    if (e.type === 'pointercancel') rebuild(strokes)
    else setStrokes((list) => [...list, stroke])
  }

  const zoomBy = (factor: number, at = { x: stageSize.width / 2, y: stageSize.height / 2 }) =>
    setRawView((v) => zoomView(clampView(v, image, stageSize), factor, at))

  function close() {
    if (busy) return
    if (strokes !== initial && !window.confirm('修正した内容を保存せずに閉じます。')) return
    onClose()
  }

  async function apply() {
    setBusy(true)
    setMessage('')
    try {
      await onApply(strokes)
      onClose()
    } catch (error) {
      console.error(error)
      setMessage('修正を反映できませんでした。ほかのタブを閉じて、もう一度試してください。')
      setBusy(false)
    }
  }

  const canvasStyle: CSSProperties = {
    width: image.width,
    height: image.height,
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="editor-title"
      className="m-0 h-dvh max-h-none w-full max-w-none bg-white text-navy"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="flex h-full flex-col">
        <header className="px-4 py-3">
          <h2 id="editor-title" className="text-lg font-bold">
            残す・消すところを選ぶ
          </h2>
          <p className="text-sm text-navy-soft">
            なぞって塗ります。薄く見えるところは保存されません。
            <span className="pointer-coarse:hidden">ホイールで拡大できます。</span>
            <span className="hidden pointer-coarse:inline">2本指で拡大・移動できます。</span>
          </p>
        </header>

        <div
          ref={stage}
          data-testid="stage"
          className="checker hold-target relative min-h-0 flex-1 cursor-crosshair touch-none overflow-hidden"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          onPointerLeave={() => moveRing(null)}
          onWheel={(e) => zoomBy(Math.exp(-e.deltaY / 400), position(e))}
        >
          {work ? (
            <canvas
              ref={screen}
              width={work.width}
              height={work.height}
              className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
              style={canvasStyle}
            />
          ) : (
            !message && <p className="absolute inset-0 grid place-items-center">画像を開いています</p>
          )}
          <div
            ref={ring}
            aria-hidden
            className={`pointer-events-none invisible absolute top-0 left-0 rounded-full border-2 border-white outline-2 ${
              mode === 'keep' ? 'outline-navy' : 'outline-dashed outline-red-700'
            }`}
            style={{ width: brush, height: brush }}
          />
        </div>

        <div className="mx-auto w-full max-w-2xl space-y-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {message && (
            <p role="alert" className="text-red-900">
              {message}
            </p>
          )}
          <fieldset className="grid grid-cols-2 gap-1 rounded-lg bg-mist p-1">
            <legend className="sr-only">なぞったところをどうするか</legend>
            {MODES.map(({ value, label }) => (
              <label
                key={value}
                className={`grid min-h-11 place-items-center rounded-md font-bold ${mode === value ? 'bg-navy text-white' : ''}`}
              >
                <input
                  type="radio"
                  name="brush-mode"
                  className="sr-only"
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-3">
            <span className="shrink-0">太さ</span>
            <input
              type="range"
              min={6}
              max={96}
              value={brush}
              onChange={(e) => setBrush(Number(e.target.value))}
              className="h-11 min-w-0 flex-1 accent-navy"
            />
          </label>
          <div className="grid grid-cols-4 gap-2 text-sm">
            <button
              type="button"
              className={outlineButton}
              disabled={busy || !strokes.length}
              onClick={() => setStrokes(strokes.slice(0, -1))}
            >
              1つ戻す
            </button>
            <button
              type="button"
              className={outlineButton}
              disabled={busy || !strokes.length}
              onClick={() => setStrokes([])}
            >
              全部戻す
            </button>
            <button type="button" className={outlineButton} disabled={view.zoom <= 1} onClick={() => zoomBy(1 / 1.6)}>
              縮小
            </button>
            <button type="button" className={outlineButton} disabled={view.zoom >= MAX_ZOOM} onClick={() => zoomBy(1.6)}>
              拡大
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" className={`${outlineButton} min-h-12 shrink-0 px-3`} disabled={busy} onClick={close}>
              キャンセル
            </button>
            <button
              type="button"
              className="min-h-12 flex-1 rounded-lg bg-accent px-3 text-[1.1875rem] font-bold text-white hover:bg-accent-deep disabled:bg-line disabled:text-navy-soft"
              disabled={busy || !work || strokes === initial}
              onClick={apply}
            >
              {busy ? '反映しています' : '反映する'}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}

export type BrushMode = 'keep' | 'erase'

/** なぞった線。座標と太さは画像の幅を1とした値なので、どの解像度にも描ける */
export interface Stroke {
  mode: BrushMode
  size: number
  points: { x: number; y: number }[]
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** マスクに線を描く。残す線は不透明に、消す線は透明にする */
export function drawStroke(ctx: Context, { mode, size, points }: Stroke) {
  const unit = ctx.canvas.width
  ctx.save()
  ctx.globalCompositeOperation = mode === 'keep' ? 'source-over' : 'destination-out'
  ctx.fillStyle = ctx.strokeStyle = '#fff'
  ctx.beginPath()
  if (points.length === 1) {
    // 長さ0の線は描かれないブラウザがあるため、点は円で描く
    ctx.arc(points[0].x * unit, points[0].y * unit, (size * unit) / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.lineWidth = size * unit
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const { x, y } of points) ctx.lineTo(x * unit, y * unit)
    ctx.stroke()
  }
  ctx.restore()
}

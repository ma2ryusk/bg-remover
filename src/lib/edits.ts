export type BrushMode = 'keep' | 'erase'

/** なぞった線。座標と太さは画像の幅を1とした値なので、どの解像度にも描ける */
export interface Stroke {
  mode: BrushMode
  size: number
  points: { x: number; y: number }[]
}

/** 自動で選んだ範囲。choices は狭い順の候補で、画像全体と同じ縦横比のマスク */
export interface Region {
  mode: BrushMode
  choices: ImageBitmap[]
  index: number
}

export type Edit = Stroke | Region

export const isRegion = (edit: Edit | undefined): edit is Region => !!edit && 'choices' in edit

/** 使わない候補を捨てて、メモリを空ける */
export const settle = (edit: Edit): Edit =>
  isRegion(edit) ? { ...edit, choices: [edit.choices[edit.index]], index: 0 } : edit

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** マスクに手直しを描く。残すところは不透明に、消すところは透明にする */
export function drawEdit(ctx: Context, edit: Edit) {
  const { width: unit, height } = ctx.canvas
  ctx.save()
  ctx.globalCompositeOperation = edit.mode === 'keep' ? 'source-over' : 'destination-out'
  if (isRegion(edit)) {
    ctx.drawImage(edit.choices[edit.index], 0, 0, unit, height)
    ctx.restore()
    return
  }
  const { size, points } = edit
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

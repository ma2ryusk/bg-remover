export interface Size {
  width: number
  height: number
}

/** 編集画面での画像の位置(左上)と拡大率 */
export interface View {
  x: number
  y: number
  zoom: number
}

export const MAX_ZOOM = 8

/** 画像が画面に収まる軸は中央に、はみ出す軸は端に隙間ができない位置に直す */
export function clampView(view: View, image: Size, stage: Size): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom))
  const place = (offset: number, length: number, room: number) =>
    length <= room ? (room - length) / 2 : Math.min(0, Math.max(room - length, offset))
  return {
    zoom,
    x: place(view.x, image.width * zoom, stage.width),
    y: place(view.y, image.height * zoom, stage.height),
  }
}

/** from の下にある画像の点が to に来るように拡大・移動する */
export function zoomView(
  view: View,
  factor: number,
  from: { x: number; y: number },
  to = from,
): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom * factor))
  const actual = zoom / view.zoom
  return { zoom, x: to.x - (from.x - view.x) * actual, y: to.y - (from.y - view.y) * actual }
}

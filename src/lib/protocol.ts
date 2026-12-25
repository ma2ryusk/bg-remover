import type { Edit } from './edits'
import type { Point } from './region'

export interface Request {
  id: string
  file: File
}

export interface Variant {
  /** 保存用の透過PNG */
  png: Blob
  width: number
  height: number
  /** 画面表示用の縮小画像 */
  cutout: Blob
  original: Blob
}

export interface Output {
  full: Variant
  /** 余白を切り落とした版。余白がなければ full と同じ */
  trimmed: Variant
  /** AIが作ったマスク。手直しはいつもこれを元に行う */
  mask: Blob
  /** 残る部分がなく、全面が透明になった */
  empty: boolean
  /** 上限を超えたため縮小した */
  downscaled: boolean
}

export type ErrorKind = 'decode' | 'model' | 'process'

export type Response =
  | { type: 'download'; id: string; ratio: number }
  | { type: 'compute'; id: string }
  | { type: 'done'; id: string; output: Output }
  | { type: 'error'; id: string; kind: ErrorKind; message: string }

export interface EditRequest {
  file: File
  mask: Blob
  edits: Edit[]
}

export type EditResponse = { ok: true; output: Output } | { ok: false; message: string }

export type SelectRequest = { type: 'open'; file: File } | { type: 'pick'; points: Point[] }

export type SelectResponse =
  | { type: 'download'; ratio: number }
  | { type: 'analyze' }
  | { type: 'ready' }
  | { type: 'picked'; choices: ImageBitmap[]; best: number }
  | { type: 'error'; message: string }

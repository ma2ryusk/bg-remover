export const ACCEPT = 'image/png,image/jpeg,image/webp'

const TYPES = new Set(ACCEPT.split(','))

export function isSupported(file: File) {
  // OSによっては type が空になるため、拡張子でも判定する
  return file.type ? TYPES.has(file.type) : /\.(png|jpe?g|webp)$/i.test(file.name)
}

/** 元ファイル名_nobg.png。used にある名前とは重ならないよう番号を付ける */
export function outputName(original: string, used?: Set<string>) {
  const base = `${original.replace(/\.[^.]+$/, '')}_nobg`
  let name = `${base}.png`
  // Windows / macOS は大文字と小文字を区別しない
  for (let n = 2; used?.has(name.toLowerCase()); n++) name = `${base}_${n}.png`
  used?.add(name.toLowerCase())
  return name
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  // すぐに解放すると、保存が始まる前にURLが無効になるブラウザがある
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

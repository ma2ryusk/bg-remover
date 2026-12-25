export type Backdrop = 'checker' | 'white' | 'black' | 'custom'

interface Props {
  backdrop: Backdrop
  color: string
  trim: boolean
  onBackdrop: (value: Backdrop) => void
  onColor: (value: string) => void
  onTrim: (value: boolean) => void
}

const CHOICES: { value: Exclude<Backdrop, 'custom'>; label: string; swatch: string }[] = [
  { value: 'checker', label: '透過', swatch: 'checker' },
  { value: 'white', label: '白', swatch: 'bg-white' },
  { value: 'black', label: '黒', swatch: 'bg-black' },
]

const choiceClass = (selected: boolean) =>
  `relative flex min-h-11 flex-col items-center gap-1 rounded-lg border-2 px-1 py-2 text-sm ${
    selected ? 'border-navy bg-mist font-bold' : 'border-transparent'
  }`
const swatchClass = 'block size-8 rounded-full border border-navy-soft'

export function Settings({ backdrop, color, trim, onBackdrop, onColor, onTrim }: Props) {
  return (
    <section aria-label="表示と保存の設定" className="rounded-2xl bg-white p-4 sm:p-6">
      <fieldset>
        <legend className="font-bold">プレビューの背景</legend>
        <div className="mt-2 grid grid-cols-4 gap-1">
          {CHOICES.map(({ value, label, swatch }) => (
            <label key={value} className={choiceClass(backdrop === value)}>
              <input
                type="radio"
                name="backdrop"
                className="sr-only"
                checked={backdrop === value}
                onChange={() => onBackdrop(value)}
              />
              <span aria-hidden className={`${swatchClass} ${swatch}`} />
              {label}
            </label>
          ))}
          <label className={choiceClass(backdrop === 'custom')}>
            <input
              type="color"
              aria-label="プレビューの背景色を選ぶ"
              className="absolute inset-0 size-full opacity-0"
              value={color}
              onClick={() => onBackdrop('custom')}
              onChange={(e) => {
                onColor(e.target.value)
                onBackdrop('custom')
              }}
            />
            <span aria-hidden className={swatchClass} style={{ backgroundColor: color }} />
            色を選ぶ
          </label>
        </div>
        <p className="mt-2 text-sm text-navy-soft">見え方の確認用です。保存した画像の背景は透明になります。</p>
      </fieldset>

      <label className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
        <span>
          <span className="block font-bold">余白を自動トリミング</span>
          <span className="block text-sm text-navy-soft">被写体に合わせて周りを切り落として保存します。</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={trim}
          onChange={(e) => onTrim(e.target.checked)}
        />
        <span
          aria-hidden
          className="h-8 w-14 shrink-0 rounded-full bg-navy-soft p-1 transition-colors before:block before:size-6 before:rounded-full before:bg-white before:transition-transform peer-checked:bg-navy peer-checked:before:translate-x-6"
        />
      </label>
    </section>
  )
}

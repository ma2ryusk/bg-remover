interface Props {
  label: string
  /** 0〜1。省略すると、進み具合が分からない処理として表示する */
  ratio?: number
}

export function ProgressBar({ label, ratio }: Props) {
  const percent = ratio === undefined ? undefined : Math.round(ratio * 100)
  return (
    <div>
      <div className="flex justify-between gap-4 text-sm">
        <span>{label}</span>
        {percent !== undefined && <span className="tabular-nums">{percent}%</span>}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-1 h-2.5 overflow-hidden rounded-full bg-line"
      >
        <div
          className={`h-full rounded-full bg-navy ${percent === undefined ? 'bar-busy' : 'transition-[width]'}`}
          style={percent === undefined ? undefined : { width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

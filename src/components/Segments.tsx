interface Props<T extends string> {
  legend: string
  name: string
  choices: { value: T; label: string }[]
  value: T
  disabled?: boolean
  onChange: (value: T) => void
}

/** 2つのうち1つを選ぶ切り替え */
export function Segments<T extends string>({ legend, name, choices, value, disabled, onChange }: Props<T>) {
  return (
    <fieldset className="grid grid-cols-2 gap-1 rounded-lg bg-mist p-1" disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className={`grid min-h-11 place-items-center rounded-md font-bold ${value === choice.value ? 'bg-navy text-white' : ''}`}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  )
}

import { usePieceLabels, type PieceLabelStyle } from '@/lib/piece-labels';

const options: Array<[PieceLabelStyle, string]> = [['numbers', '1 2 3 4'], ['letters', 'A B C D'], ['none', 'None']];

export function PieceLabelChoice() {
  const { style, choose } = usePieceLabels();
  return <fieldset className="my-3 rounded-xl border border-foreground/25 bg-card px-3 py-2 text-sm">
    <legend className="px-1 font-bold">Labels on the men</legend>
    <div className="flex gap-2">
      {options.map(([value, label]) => <label key={value} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border-2 border-[#163b30] font-bold ${style === value ? 'bg-[#163b30] text-white' : 'bg-white text-[#163b30]'}`}>
        <input type="radio" name="piece-labels" className="sr-only" checked={style === value} onChange={() => choose(value)} data-testid={`radio-piece-labels-${value}`} />
        {label}
      </label>)}
    </div>
  </fieldset>;
}

import { Btn } from './ui'

interface FoundationNextProps {
  hasHybridSeed: boolean
  onContinue: () => void
  onCodex: () => void
}

export default function FoundationNext({ hasHybridSeed, onContinue, onCodex }: FoundationNextProps) {
  return (
    <section aria-label="筑基后的修行" className="w-full rounded-2xl border border-gold bg-gold-pale px-5 py-5 text-gold-ink">
      <p className="text-xs tracking-widest">新的种植目标</p>
      <h2 className="mt-2 font-serif text-xl">培育杂交灵植</h2>
      <p className="mt-2 text-sm leading-6">
        {hasHybridSeed ? '你已拥有杂交种子。回到灵田，选择空田即可尝试播种。' : '让可相融的父本相邻、同时成熟，收获其中一株即可获得杂交种子。'}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Btn className="min-h-11" variant="gold" onClick={onContinue}>回到灵田</Btn>
        <Btn className="min-h-11" variant="secondary" onClick={onCodex}>查看图鉴</Btn>
      </div>
    </section>
  )
}

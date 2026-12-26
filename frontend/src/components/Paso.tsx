import type { ReactNode } from 'react'
import { Card } from './ui'

/** Tarjeta numerada "1, 2, 3" para guiar a usuarias con poca experiencia. */
export default function Paso({ n, titulo, children, hecho }: { n: number; titulo: string; children: ReactNode; hecho?: boolean }) {
  return (
    <Card className="mb-3">
      <div className="mb-3 flex items-center gap-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${hecho ? 'bg-marca-600 text-white' : 'bg-marca-100 text-marca-800'}`}>
          {hecho ? '✓' : n}
        </span>
        <h2 className="text-base font-semibold text-slate-800">{titulo}</h2>
      </div>
      {children}
    </Card>
  )
}

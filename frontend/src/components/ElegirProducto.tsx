import { useState } from 'react'
import { ChevronRight, FileText, Search } from 'lucide-react'
import { useDatos } from '../hooks'
import { getStock } from '../services/api'
import type { Producto } from '../types'
import { Badge } from './ui'

/**
 * Elegir un producto de forma manual: lista completa visible que se filtra
 * mientras se escribe (nombre, principio activo o laboratorio).
 */
export default function ElegirProducto({ onElegir }: { onElegir: (p: Producto) => void }) {
  const [q, setQ] = useState('')
  const { data } = useDatos(() => getStock('todas', q), [q])

  return (
    <div>
      <div className="relative">
        <Search size={22} className="absolute left-3 top-3 text-slate-400" />
        <input
          className="input pl-11 text-lg"
          placeholder="Escriba el nombre del producto…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
      </div>
      <p className="mt-1.5 text-sm text-slate-500">Puede escribir el nombre comercial (Panadol), el principio activo (paracetamol) o el laboratorio.</p>

      <div className="mt-3 max-h-[26rem] overflow-y-auto rounded-xl border border-slate-200 bg-white">
        {data && data.length === 0 && (
          <div className="p-6 text-center text-slate-500">No se encontró “{q}”. Revise cómo está escrito o pruebe con el principio activo.</div>
        )}
        {data?.map((s) => (
          <button
            key={s.producto.id}
            type="button"
            onClick={() => onElegir(s.producto)}
            className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 hover:bg-marca-50"
          >
            <div className="min-w-0">
              <div className="font-semibold">
                {s.producto.nombre} <span className="font-normal text-slate-500">{s.producto.concentracion}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
                {s.producto.dci} · {s.producto.laboratorio}
                {s.producto.requiereReceta && <Badge tono="info"><FileText size={12} /> Receta</Badge>}
              </div>
            </div>
            <span className="flex shrink-0 items-center gap-1 rounded-lg bg-marca-700 px-3 py-1.5 text-sm font-semibold text-white">
              Elegir <ChevronRight size={16} />
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

import { useState } from 'react'
import { CheckCircle2, ClipboardCheck } from 'lucide-react'
import ElegirProducto from '../components/ElegirProducto'
import Paso from '../components/Paso'
import SedeOperacion from '../components/SedeOperacion'
import { BadgeVencimiento, Card, ErrorMsg, Titulo, Vacio } from '../components/ui'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import { getLotesSede, registrarConteo } from '../services/api'
import type { Producto } from '../types'
import { fechaCorta } from '../utils/format'

interface Hecho { producto: string; ajustes: number; diferencia: number }

export default function Conteo() {
  const { usuario } = useAuth()
  const [sede, setSede] = useState(String(usuario?.boticaId ?? ''))
  const [producto, setProducto] = useState<Producto | null>(null)
  const [hechos, setHechos] = useState<Hecho[]>([])

  return (
    <div className="mx-auto max-w-3xl">
      <Titulo>Contar stock</Titulo>
      <p className="-mt-2 mb-4 text-slate-600">
        Cuente lo que hay en el estante y compárelo con el sistema. Si no coincide, el sistema corrige el stock y deja registrado quién y cuándo.
      </p>

      <Paso n={1} titulo="Sede donde está contando" hecho={!!sede}>
        <div className="max-w-xs"><SedeOperacion valor={sede} cambiar={setSede} /></div>
      </Paso>

      <Paso n={2} titulo="Busque el producto" hecho={!!producto}>
        {producto && sede ? (
          <ContarProducto
            key={producto.id}
            producto={producto}
            sede={sede}
            cancelar={() => setProducto(null)}
            listo={(h) => { setHechos([h, ...hechos]); setProducto(null) }}
          />
        ) : sede ? (
          <ElegirProducto onElegir={setProducto} />
        ) : (
          <p className="text-slate-500">Primero elija la sede.</p>
        )}
      </Paso>

      {hechos.length > 0 && (
        <Card>
          <div className="mb-2 font-semibold">Contados en esta sesión ({hechos.length})</div>
          <div className="divide-y divide-slate-100">
            {hechos.map((h, i) => (
              <div key={i} className="flex items-center justify-between py-2">
                <span>{h.producto}</span>
                {h.ajustes === 0 ? (
                  <span className="flex items-center gap-1 text-sm font-medium text-emerald-700"><CheckCircle2 size={16} /> Coincide</span>
                ) : (
                  <span className={`text-sm font-semibold ${h.diferencia < 0 ? 'text-red-700' : 'text-amber-700'}`}>
                    {h.diferencia > 0 ? '+' : ''}{h.diferencia} und ajustadas
                  </span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function ContarProducto({ producto: p, sede, cancelar, listo }: { producto: Producto; sede: string; cancelar: () => void; listo: (h: Hecho) => void }) {
  const { data: lotes, error } = useDatos(() => getLotesSede(p.id, sede), [p.id, sede])
  const [contado, setContado] = useState<Record<number, string>>({})
  const [obs, setObs] = useState('')
  const [err, setErr] = useState('')

  const completos = lotes?.every((l) => contado[l.id] !== undefined && contado[l.id] !== '')
  const diffTotal = (lotes ?? []).reduce((s, l) => s + (contado[l.id] ? Number(contado[l.id]) - l.cantidad : 0), 0)

  async function guardar() {
    try {
      const r = await registrarConteo(Number(sede), p.id, (lotes ?? []).map((l) => ({ loteId: l.id, contado: Number(contado[l.id]) })), obs)
      listo({ producto: `${p.nombre} ${p.concentracion}`, ajustes: r.ajustes, diferencia: r.diferenciaTotal })
    } catch (e) { setErr((e as Error).message) }
  }

  return (
    <div className="rounded-xl bg-marca-50 p-4 ring-1 ring-marca-200">
      <div className="mb-1 text-lg font-bold">{p.nombre} {p.concentracion}</div>
      <p className="mb-3 text-sm text-slate-600">Escriba cuántas <b>unidades sueltas</b> (tabletas, frascos, sobres) hay de cada lote.</p>
      {error && <ErrorMsg msg={error} />}
      {lotes && lotes.length === 0 && <Vacio>El sistema no tiene lotes de este producto en la sede. Si encontró unidades, regístrelas en "Ingresar mercadería".</Vacio>}
      <div className="space-y-2">
        {lotes?.map((l) => {
          const v = contado[l.id]
          const dif = v ? Number(v) - l.cantidad : null
          return (
            <div key={l.id} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200 sm:grid-cols-[1fr_auto_auto]">
              <div>
                <div className="font-semibold">Lote {l.numero}</div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                  vence {fechaCorta(l.vencimiento)} <BadgeVencimiento fecha={l.vencimiento} />
                </div>
                <div className="text-sm text-slate-600">Según sistema: <b>{l.cantidad} und</b></div>
              </div>
              <label className="text-right">
                <span className="block text-xs font-medium text-slate-500">Contado</span>
                <input className="input w-24 text-center text-lg" inputMode="numeric" value={v ?? ''}
                  onChange={(e) => setContado({ ...contado, [l.id]: e.target.value.replace(/\D/g, '') })} />
              </label>
              <div className="col-span-2 text-right text-sm font-semibold sm:col-span-1 sm:w-24">
                {dif === null ? '' : dif === 0 ? <span className="text-emerald-700">✓ Coincide</span> : <span className={dif < 0 ? 'text-red-700' : 'text-amber-700'}>{dif > 0 ? 'Sobran' : 'Faltan'} {Math.abs(dif)}</span>}
              </div>
            </div>
          )
        })}
      </div>
      {lotes && lotes.length > 0 && (
        <>
          {diffTotal !== 0 && completos && (
            <input className="input mt-3" placeholder="Motivo de la diferencia (ej. blíster roto, venta no registrada)" value={obs} onChange={(e) => setObs(e.target.value)} />
          )}
          {err && <div className="mt-2"><ErrorMsg msg={err} /></div>}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button className="btn-secundario" onClick={cancelar}>Cancelar</button>
            <button className="btn-primario" disabled={!completos} onClick={guardar}><ClipboardCheck size={18} /> Guardar conteo</button>
          </div>
        </>
      )}
    </div>
  )
}

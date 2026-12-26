import { useState } from 'react'
import { Link } from 'react-router-dom'
import BoticaSelector from '../components/BoticaSelector'
import { BadgeVencimiento, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../components/ui'
import { desglose } from '../utils/format'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import { getVencimientos, registrarMerma, type LoteVencimiento, type MotivoMerma } from '../services/api'
import { diasHasta, fechaCorta, S } from '../utils/format'

const TABS = [
  { k: 'vencido', label: 'Vencidos', ok: (d: number) => d <= 0 },
  { k: '30', label: '≤ 30 días', ok: (d: number) => d > 0 && d <= 30 },
  { k: '60', label: '31–60', ok: (d: number) => d > 30 && d <= 60 },
  { k: '90', label: '61–90', ok: (d: number) => d > 60 && d <= 90 },
]

export default function Vencimientos() {
  const { boticaSel } = useAuth()
  const [tab, setTab] = useState('30')
  const { data, error, cargando, recargar } = useDatos(() => getVencimientos(boticaSel), [boticaSel])
  const [baja, setBaja] = useState<LoteVencimiento | null>(null)
  const t = TABS.find((x) => x.k === tab)!
  const lista = (data ?? []).filter((l) => t.ok(diasHasta(l.vencimiento)))
  const valor = lista.reduce((s, l) => s + (l.valorCosto ?? 0), 0)

  return (
    <div>
      <Titulo>Vencimientos</Titulo>
      <BoticaSelector />
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-200/70 p-1 text-sm">
        {TABS.map((x) => {
          const n = (data ?? []).filter((l) => x.ok(diasHasta(l.vencimiento))).length
          return (
            <button key={x.k} onClick={() => setTab(x.k)} className={`rounded-lg px-1 py-1.5 font-medium ${tab === x.k ? 'bg-white shadow-sm' : 'text-slate-600'}`}>
              {x.label} <span className="text-xs text-slate-500">({n})</span>
            </button>
          )
        })}
      </div>
      {tab === 'vencido' && lista.length > 0 && (
        <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
          Retirar del estante. El sistema ya <b>bloquea su venta</b>. Separar para devolución o baja (DIGEMID).
        </div>
      )}
      {data && data[0]?.valorCosto !== undefined && lista.length > 0 && (
        <div className="mb-3 text-sm text-slate-600">Valor a costo en riesgo: <b className="text-slate-900">{S(valor)}</b></div>
      )}
      {error && <ErrorMsg msg={error} />}
      {cargando && !data && <Cargando />}
      {data && lista.length === 0 && <Vacio>No hay lotes en este rango. 👍</Vacio>}
      <div className="space-y-2">
        {lista.map((l) => (
          <div key={l.loteId}>
            <Card className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <div className="font-semibold">{l.producto.nombre} <span className="font-normal text-slate-500">{l.producto.concentracion}</span></div>
                <div className="text-xs text-slate-500">Lote {l.numero} · {l.boticaNombre} · vence {fechaCorta(l.vencimiento)}</div>
              </div>
              <div className="text-right">
                <div className="tabular text-sm font-semibold">{l.cantidad} und</div>
                <BadgeVencimiento fecha={l.vencimiento} />
                <div className="mt-1 flex justify-end gap-3 text-xs font-medium">
                  <Link to={`/stock/${l.producto.id}`} className="text-marca-700 underline">Ver</Link>
                  <button className="text-red-700 underline" onClick={() => setBaja(l)}>Dar de baja</button>
                </div>
              </div>
            </Card>
          </div>
        ))}
      </div>
      {tab !== 'vencido' && lista.length > 0 && (
        <p className="mt-4 text-xs text-slate-500">Sugerencia: ofrecer en promoción, trasladar a otra sede o gestionar canje con la droguería antes de que venzan.</p>
      )}
      {baja && <DarDeBaja l={baja} cerrar={() => setBaja(null)} listo={() => { setBaja(null); recargar() }} />}
    </div>
  )
}

const MOTIVOS: [MotivoMerma, string][] = [['vencido', 'Vencido'], ['roto', 'Roto / dañado'], ['devolucion_proveedor', 'Devuelto a la droguería'], ['robo', 'Robo / pérdida'], ['otro', 'Otro']]

/** Saca unidades del stock con motivo (queda en kardex, contabilidad como pérdida y auditoría) */
function DarDeBaja({ l, cerrar, listo }: { l: LoteVencimiento; cerrar: () => void; listo: () => void }) {
  const [unidades, setUnidades] = useState(String(l.cantidad))
  const [motivo, setMotivo] = useState<MotivoMerma>(diasHasta(l.vencimiento) <= 0 ? 'vencido' : 'roto')
  const [obs, setObs] = useState('')
  const [error, setError] = useState('')
  const n = Number(unidades)
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <h2 className="text-lg font-bold">Dar de baja</h2>
        <p className="text-sm text-slate-600">{l.producto.nombre} {l.producto.concentracion} · lote {l.numero} · {l.boticaNombre}<br />En el lote: {desglose(l.cantidad, l.producto)} ({l.cantidad} und)</p>
        <label className="block"><span className="mb-1 block text-sm font-medium">Unidades a retirar</span>
          <input className="input" inputMode="numeric" value={unidades} onChange={(e) => setUnidades(e.target.value.replace(/\D/g, ''))} /></label>
        <select className="input" value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoMerma)}>
          {MOTIVOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <input className="input" placeholder="Observación (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
        {error && <ErrorMsg msg={error} />}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secundario" onClick={cerrar}>Cancelar</button>
          <button className="btn bg-red-700 text-white" disabled={!(n > 0 && n <= l.cantidad)}
            onClick={async () => { try { await registrarMerma({ boticaId: l.boticaId, loteId: l.loteId, unidades: n, motivo, observacion: obs }); listo() } catch (e) { setError((e as Error).message) } }}>
            Retirar del stock
          </button>
        </div>
      </div>
    </div>
  )
}

import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import { getBoticas } from '../services/api'

/** La vendedora opera siempre en su sede (fijo). La administradora elige en cuál. */
export default function SedeOperacion({ valor, cambiar }: { valor: string; cambiar: (v: string) => void }) {
  const { usuario } = useAuth()
  const { data } = useDatos(getBoticas, [])
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">Sede</span>
      {usuario?.rol === 'vendedora' ? (
        <div className="input bg-slate-50 text-slate-700">{usuario.boticaNombre ?? data?.[0]?.nombre ?? '…'}</div>
      ) : (
        <select className="input" value={valor} onChange={(e) => cambiar(e.target.value)}>
          <option value="">Elegir…</option>
          {data?.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
      )}
    </label>
  )
}

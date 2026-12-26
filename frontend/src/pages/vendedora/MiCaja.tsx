import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, EyeOff, LockOpen, MinusCircle } from 'lucide-react'
import { BadgeDiferencia, Card, Cargando, ErrorMsg, KPI, Modal, Seccion, Titulo } from '../../components/ui'
import { ResumenMedios } from '../../components/Medios'
import { useDatos } from '../../hooks'
import { abrirCaja, cerrarCaja, getMiCaja, registrarEgreso } from '../../services/api'
import type { ResumenCaja } from '../../types'
import { hora, S } from '../../utils/format'

const DENOMINACIONES = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1]

export default function MiCaja() {
  const { data, error, cargando, recargar } = useDatos(getMiCaja, [])
  const [cerrada, setCerrada] = useState<ResumenCaja | null>(null)

  if (cerrada) return <ResultadoCierre r={cerrada} nueva={() => { setCerrada(null); recargar() }} />
  if (cargando && !data) return <Cargando />
  return (
    <div>
      {error && <ErrorMsg msg={error} />}
      {data ? <CajaAbierta r={data} recargar={recargar} alCerrar={setCerrada} /> : <AbrirCaja listo={recargar} />}
    </div>
  )
}

function AbrirCaja({ listo }: { listo: () => void }) {
  const [monto, setMonto] = useState('100')
  const [error, setError] = useState('')
  return (
    <div>
      <Titulo>Abrir caja</Titulo>
      <Card className="space-y-3">
        <div className="flex items-center gap-2 text-slate-600"><LockOpen size={18} /> No hay caja abierta en tu sede.</div>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Monto inicial en efectivo (sencillo)</span>
          <input className="input tabular text-2xl font-bold" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} />
        </label>
        {error && <ErrorMsg msg={error} />}
        <button
          className="btn-primario w-full"
          onClick={async () => {
            try { await abrirCaja(Number(monto)); listo() } catch (e) { setError((e as Error).message) }
          }}
        >
          Abrir caja
        </button>
      </Card>
    </div>
  )
}

function CajaAbierta({ r, recargar, alCerrar }: { r: ResumenCaja; recargar: () => void; alCerrar: (r: ResumenCaja) => void }) {
  const [egreso, setEgreso] = useState({ concepto: '', monto: '' })
  const [error, setError] = useState('')
  const [cerrando, setCerrando] = useState(false)

  if (cerrando) return <CierreCiego volver={() => setCerrando(false)} alCerrar={alCerrar} />

  return (
    <div>
      <Titulo>Mi caja</Titulo>
      <Card className="mb-3 text-sm text-slate-600">Abierta desde las <b>{hora(r.caja.apertura)}</b> · inicial {S(r.caja.montoInicial)}</Card>
      <div className="grid grid-cols-2 gap-3">
        <KPI label="Tickets" valor={String(r.numVentas)} />
        <KPI label="Egresos" valor={S(r.totalEgresos)} />
      </div>
      <Seccion>Lo vendido en este turno</Seccion>
      <ResumenMedios porMedio={r.porMedio} />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Link to="/vender" className="btn-primario">Ir a vender</Link>
        <Link to={`/caja/${r.caja.id}`} className="btn-secundario">Ver mis tickets</Link>
      </div>

      <Seccion>Registrar egreso (gasto con dinero de caja)</Seccion>
      <Card className="space-y-2">
        <input className="input" placeholder="Concepto (ej. movilidad delivery)" value={egreso.concepto} onChange={(e) => setEgreso({ ...egreso, concepto: e.target.value })} />
        <div className="flex gap-2">
          <input className="input tabular" placeholder="Monto S/" inputMode="decimal" value={egreso.monto} onChange={(e) => setEgreso({ ...egreso, monto: e.target.value })} />
          <button
            className="btn-secundario shrink-0"
            onClick={async () => {
              try {
                await registrarEgreso(egreso.concepto, Number(egreso.monto))
                setEgreso({ concepto: '', monto: '' })
                setError('')
                recargar()
              } catch (e) { setError((e as Error).message) }
            }}
          >
            <MinusCircle size={16} /> Agregar
          </button>
        </div>
        {error && <ErrorMsg msg={error} />}
      </Card>

      <button className="btn-primario mt-6 w-full" onClick={() => setCerrando(true)}>Cerrar caja</button>
    </div>
  )
}

/** La vendedora cuenta billetes y monedas SIN ver cuánto debería haber. */
function CierreCiego({ volver, alCerrar }: { volver: () => void; alCerrar: (r: ResumenCaja) => void }) {
  const [conteo, setConteo] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const total = DENOMINACIONES.reduce((s, d) => s + d * (Number(conteo[d]) || 0), 0)
  return (
    <div>
      <Titulo>Cerrar caja</Titulo>
      <Card className="mb-3 flex gap-2 bg-sky-50 text-sm text-sky-900">
        <EyeOff size={18} className="shrink-0" /> Cuenta el efectivo de la gaveta. Por seguridad no se muestra el monto esperado: la diferencia la revisa la administradora.
      </Card>
      <Card className="divide-y divide-slate-100 p-0">
        {DENOMINACIONES.map((d) => (
          <div key={d} className="flex items-center justify-between px-4 py-2">
            <span className="text-sm font-medium">{d >= 10 ? 'Billete' : 'Moneda'} S/ {d.toFixed(d < 1 ? 2 : 0)}</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">x</span>
              <input
                className="input tabular w-20 py-1.5 text-center"
                inputMode="numeric"
                value={conteo[d] ?? ''}
                onChange={(e) => setConteo({ ...conteo, [d]: e.target.value.replace(/\D/g, '') })}
              />
              <span className="tabular w-20 text-right text-sm text-slate-600">{S(d * (Number(conteo[d]) || 0))}</span>
            </div>
          </div>
        ))}
      </Card>
      <Card className="mt-3 flex items-center justify-between">
        <span className="font-semibold">Total contado</span>
        <span className="tabular text-2xl font-bold">{S(total)}</span>
      </Card>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button className="btn-secundario" onClick={volver}>Cancelar</button>
        <button className="btn-primario" onClick={() => { setError(''); setConfirmando(true) }}>Cerrar caja</button>
      </div>
      {confirmando && (
        <Modal titulo="¿Cerrar la caja?" cerrar={() => !enviando && setConfirmando(false)}>
          <div className="rounded-2xl bg-emerald-50 p-4 text-center ring-1 ring-emerald-200">
            <div className="text-sm font-medium text-emerald-800">Usted contó en efectivo</div>
            <div className="tabular text-4xl font-bold text-emerald-900">{S(total)}</div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" /> Revise bien antes de cerrar: después de cerrar ya no se puede cambiar el monto.
          </div>
          {error && <ErrorMsg msg={error} />}
          <div className="grid grid-cols-2 gap-3">
            <button className="btn-secundario" disabled={enviando} onClick={() => setConfirmando(false)}>Volver a contar</button>
            <button className="btn-primario" disabled={enviando} onClick={async () => {
              setEnviando(true)
              try { alCerrar(await cerrarCaja(total)) } catch (e) { setError((e as Error).message); setEnviando(false) }
            }}>{enviando ? 'Cerrando…' : 'Sí, cerrar caja'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function ResultadoCierre({ r, nueva }: { r: ResumenCaja; nueva: () => void }) {
  return (
    <div className="text-center">
      <CheckCircle2 size={56} className="mx-auto mt-6 text-marca-600" />
      <h1 className="mt-2 text-xl font-bold">Caja cerrada</h1>
      <p className="text-sm text-slate-500">{hora(r.caja.apertura)} – {r.caja.cierre && hora(r.caja.cierre)} · {r.numVentas} tickets</p>
      <Card className="mt-4 space-y-2 text-left text-sm">
        <div className="flex justify-between"><span>Total vendido</span><b className="tabular">{S(r.totalVentas)}</b></div>
        <div className="flex justify-between"><span>Efectivo declarado</span><b className="tabular">{S(r.caja.efectivoContado ?? 0)}</b></div>
        <div className="flex justify-between"><span>Resultado</span><BadgeDiferencia d={r.diferencia} /></div>
      </Card>
      <p className="mt-3 text-xs text-slate-500">La administradora ya puede ver este cierre desde su celular.</p>
      <button className="btn-secundario mt-4 w-full" onClick={nueva}>Abrir nuevo turno</button>
    </div>
  )
}

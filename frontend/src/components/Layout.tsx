import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  ArrowLeftRight, BarChart3, CalendarClock, ClipboardCheck, FileText, KeyRound, LayoutDashboard, LogOut, Menu, Package, PackagePlus,
  Pill, ShoppingCart, Users, Wallet, X, type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../context/Auth'
import { getTrasladosPendientes } from '../services/api'

interface Item {
  to: string
  label: string
  ayuda: string // explica en palabras simples para qué sirve
  icon: LucideIcon
  color: string // fondo del ícono
}

// La administradora (jefa) NO vende ni opera caja. Todo lo informativo (ventas y descuentos,
// caja, inventario en cantidades, comprobantes, auditoría) está junto en "Reportes"; además controla inventario, precios y traslados.
const ADMIN: Item[] = [
  { to: '/inicio', label: 'Inicio', ayuda: 'Cuánto se vendió hoy', icon: LayoutDashboard, color: 'bg-emerald-100 text-emerald-700' },
  { to: '/reportes', label: 'Reportes', ayuda: 'Ventas, caja, inventario, auditoría', icon: BarChart3, color: 'bg-indigo-100 text-indigo-700' },
  { to: '/stock', label: 'Stock', ayuda: 'Qué productos hay', icon: Package, color: 'bg-violet-100 text-violet-700' },
  { to: '/productos', label: 'Productos y precios', ayuda: 'Catálogo, precios y descuento', icon: Pill, color: 'bg-rose-100 text-rose-700' },
  { to: '/traslados', label: 'Traslados', ayuda: 'Enviar entre sedes y ver envíos', icon: ArrowLeftRight, color: 'bg-amber-100 text-amber-700' },
  { to: '/vencimientos', label: 'Por vencer', ayuda: 'Lotes que vencen pronto', icon: CalendarClock, color: 'bg-rose-100 text-rose-700' },
  { to: '/conteo', label: 'Contar stock', ayuda: 'Revisar el estante', icon: ClipboardCheck, color: 'bg-teal-100 text-teal-700' },
  { to: '/ingreso', label: 'Ingresar mercadería', ayuda: 'Cuando llega una compra', icon: PackagePlus, color: 'bg-amber-100 text-amber-700' },
]
const VENDEDORA: Item[] = [
  { to: '/vender', label: 'Vender', ayuda: 'Cobrar a un cliente', icon: ShoppingCart, color: 'bg-emerald-100 text-emerald-700' },
  { to: '/mi-caja', label: 'Mi caja', ayuda: 'Abrir, gastos y cerrar', icon: Wallet, color: 'bg-sky-100 text-sky-700' },
  { to: '/traslados', label: 'Traslados', ayuda: 'Enviar y recibir de otra sede', icon: ArrowLeftRight, color: 'bg-amber-100 text-amber-700' },
  { to: '/stock', label: 'Stock', ayuda: 'Buscar un producto', icon: Package, color: 'bg-violet-100 text-violet-700' },
  { to: '/comprobantes', label: 'Comprobantes', ayuda: 'Boletas y facturas SUNAT', icon: FileText, color: 'bg-indigo-100 text-indigo-700' },
  { to: '/ingreso', label: 'Ingresar mercadería', ayuda: 'Cuando llega una compra', icon: PackagePlus, color: 'bg-amber-100 text-amber-700' },
  { to: '/conteo', label: 'Contar stock', ayuda: 'Revisar el estante', icon: ClipboardCheck, color: 'bg-teal-100 text-teal-700' },
  { to: '/vencimientos', label: 'Por vencer', ayuda: 'Lotes que vencen pronto', icon: CalendarClock, color: 'bg-rose-100 text-rose-700' },
]
const SOPORTE: Item[] = [
  { to: '/usuarios', label: 'Licencia y usuarios', ayuda: 'Sedes, límites y accesos', icon: Users, color: 'bg-amber-100 text-amber-700' },
]
// En el celular, la barra de abajo muestra solo lo más usado + "Más"
const INFERIOR = { admin: ['/inicio', '/reportes', '/stock'], vendedora: ['/vender', '/mi-caja', '/traslados', '/stock'], soporte: ['/usuarios'] }

export default function Layout() {
  const { usuario, config, salir } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const [porRecibir, setPorRecibir] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => setAbierto(false), [pathname])
  // Aviso de traslados que esperan confirmación de ingreso en la sede.
  // Para no gastar backend/BD en Railway: solo consulta si la pestaña está a la vista y alguien
  // la usó en los últimos 10 minutos (una PC olvidada con el sistema abierto no hace consultas).
  useEffect(() => {
    if (usuario?.rol !== 'vendedora' || config.sedesActivas < 2) return
    let ultimoUso = Date.now()
    const uso = () => { ultimoUso = Date.now() }
    const ver = () => getTrasladosPendientes().then((r) => setPorRecibir(r.porRecibir)).catch(() => {})
    const tic = () => { if (document.visibilityState === 'visible' && Date.now() - ultimoUso < 10 * 60_000) ver() }
    const alVolver = () => { if (document.visibilityState === 'visible') { uso(); ver() } }
    ver()
    const t = setInterval(tic, 2 * 60_000)
    window.addEventListener('pointerdown', uso)
    window.addEventListener('keydown', uso)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(t)
      window.removeEventListener('pointerdown', uso)
      window.removeEventListener('keydown', uso)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [usuario, pathname, config.sedesActivas])

  // Con una sola sede activa no hay a dónde trasladar: se oculta la opción
  const hayTraslados = config.sedesActivas > 1
  const items = (usuario?.rol === 'admin' ? ADMIN : usuario?.rol === 'soporte' ? SOPORTE : VENDEDORA).filter((i) => hayTraslados || i.to !== '/traslados')
  const inferior = INFERIOR[usuario!.rol].map((to) => items.find((i) => i.to === to)).filter((i): i is Item => !!i).slice(0, 3)
  const sede = usuario?.rol === 'vendedora' ? usuario.boticaNombre ?? '' : usuario?.rol === 'soporte' ? 'Soporte técnico' : 'Administración'
  const insignia = (to: string) => (to === '/traslados' && porRecibir > 0 ? porRecibir : 0)

  const menu = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 py-4 pr-12 lg:pr-4 bajo:py-3 enano:py-2 acostado:py-1.5">
        <img src="/icon.svg" alt="" className="h-10 w-10 shrink-0 rounded-xl bajo:h-8 bajo:w-8" />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-base font-bold text-slate-900">{config.nombreNegocio}</div>
          <div className="truncate text-sm text-slate-500">{sede}</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 acostado:grid acostado:grid-cols-2 acostado:content-start acostado:gap-0.5 acostado:space-y-0">
        {items.map(({ to, label, ayuda, icon: Icon, color }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-2.5 py-1.5 transition enano:py-1 ${isActive ? 'bg-marca-700 text-white shadow-md' : 'text-slate-800 hover:bg-slate-100'}`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bajo:h-8 bajo:w-8 ${isActive ? 'bg-white/20 text-white' : color}`}>
                  <Icon size={20} />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[15px] font-semibold">{label}</span>
                  {/* La ayuda se oculta en pantallas bajas para que todo el menú entre sin desplazarse */}
                  <span className={`block truncate text-xs bajo:hidden ${isActive ? 'text-white/80' : 'text-slate-500'}`}>{ayuda}</span>
                </span>
                {insignia(to) > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{insignia(to)}</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {/* Usuario y salir en una sola fila para ahorrar espacio */}
      <div className="space-y-1 border-t border-slate-200 p-2.5">
        {usuario?.rol === 'soporte' && (
          <NavLink to="/clave" className="flex w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100"><KeyRound size={16} /></span>
            Cambiar mi contraseña
          </NavLink>
        )}
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-marca-100 text-sm font-bold text-marca-800">
            {usuario?.nombre.split(' ').map((x) => x[0]).join('').slice(0, 2)}
          </div>
          <div className="min-w-0 flex-1 text-sm leading-tight">
            <div className="truncate font-semibold">{usuario?.nombre}</div>
            <div className="truncate text-xs text-slate-500">{usuario?.rol === 'admin' ? 'Administradora' : usuario?.rol === 'soporte' ? 'SOFTEVOLUTION' : 'Vendedora'}</div>
          </div>
          <button onClick={salir} title="Cerrar sesión" className="flex shrink-0 items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">
            <LogOut size={18} /> Salir
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Laptop: menú lateral fijo */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">{menu}</aside>

      {/* Celular: menú lateral deslizable */}
      <div className={`fixed inset-0 z-40 lg:hidden ${abierto ? '' : 'pointer-events-none'}`}>
        <div className={`absolute inset-0 bg-black/40 transition-opacity ${abierto ? 'opacity-100' : 'opacity-0'}`} onClick={() => setAbierto(false)} />
        <aside className={`absolute inset-y-0 left-0 w-[85%] max-w-xs bg-white acostado:max-w-xl shadow-2xl transition-transform ${abierto ? 'translate-x-0' : '-translate-x-full'}`}>
          <button onClick={() => setAbierto(false)} className="absolute right-2 top-3 z-10 rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Cerrar menú">
            <X size={24} />
          </button>
          {menu}
        </aside>
      </div>

      {/* Celular: barra superior */}
      <header className="fondo-marca sticky top-0 z-20 text-white shadow lg:hidden" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex items-center justify-between px-4 py-3">
          <button onClick={() => setAbierto(true)} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 font-semibold">
            <Menu size={22} /> Menú
          </button>
          <div className="text-right leading-tight">
            <div className="font-semibold">{config.nombreNegocio}</div>
            <div className="text-xs text-white/75">{usuario?.nombre.split(' ')[0]} · {sede}</div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4 pb-28 lg:px-8 lg:py-8 lg:pb-8">
        <Outlet />
      </main>

      {/* Celular: barra inferior con lo más usado */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="flex">
          {inferior.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold ${isActive ? 'text-marca-700' : 'text-slate-500'}`}>
              {({ isActive }) => (
                <>
                  <span className={`relative rounded-full px-4 py-1 ${isActive ? 'bg-marca-100' : ''}`}>
                    <Icon size={24} />
                    {insignia(to) > 0 && <span className="absolute -right-0.5 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{insignia(to)}</span>}
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
          <button onClick={() => setAbierto(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold text-slate-500">
            <span className="rounded-full px-4 py-1"><Menu size={24} /></span>
            Más
          </button>
        </div>
      </nav>
    </div>
  )
}

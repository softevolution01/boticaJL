// Cliente de la API. El frontend NO tiene lógica de negocio ni funciones serverless:
// todo se calcula y valida en el backend (Node.js en Railway). Aquí solo hay llamadas fetch.
import type {
  Botica, Config, Descuento, Lote, MedioPago, Presentacion, Producto, ProductoStock, ResumenCaja, Traslado, TrasladoDetalle, Usuario,
} from '../types'

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/$/, '') + '/api'
const KEY_TOKEN = 'botica-token'

let token: string | null = (() => { try { return sessionStorage.getItem(KEY_TOKEN) } catch { return null } })()
let alExpirar: (() => void) | null = null

export function setToken(t: string | null) {
  token = t
  try { if (t) sessionStorage.setItem(KEY_TOKEN, t); else sessionStorage.removeItem(KEY_TOKEN) } catch { /* sin almacenamiento */ }
}
export const hayToken = () => !!token
/** El contexto de sesión se suscribe para volver al login si el token vence o el usuario es desactivado. */
export const onSesionExpirada = (fn: () => void) => { alExpirar = fn }

type Q = Record<string, string | number | boolean | null | undefined>
function qs(q?: Q) {
  if (!q) return ''
  const p = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== '')
  return p.length ? '?' + new URLSearchParams(p.map(([k, v]) => [k, String(v)])).toString() : ''
}

async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown, q?: Q): Promise<T> {
  let r: Response
  try {
    r = await fetch(BASE + ruta + qs(q), {
      method: metodo,
      headers: { ...(cuerpo !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    })
  } catch {
    throw new Error('Sin conexión con el servidor. Revise su internet e intente de nuevo.')
  }
  const datos = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && ruta !== '/auth/login') { setToken(null); alExpirar?.() }
    throw new Error(datos?.error ?? `Error ${r.status}`)
  }
  return datos as T
}
const get = <T,>(ruta: string, q?: Q) => pedir<T>('GET', ruta, undefined, q)
const post = <T,>(ruta: string, cuerpo: unknown = {}) => pedir<T>('POST', ruta, cuerpo)
const put = <T,>(ruta: string, cuerpo: unknown) => pedir<T>('PUT', ruta, cuerpo)
const patch = <T,>(ruta: string, cuerpo: unknown) => pedir<T>('PATCH', ruta, cuerpo)

/** 'todas' o el id de la sede como texto (lo que guarda el selector) */
const sede = (b?: string | number) => (b === undefined || b === 'todas' ? undefined : b)

// ---------- Sesión ----------
export interface Perfil { usuario: Usuario; config: Config }
export async function login(usuario: string, clave: string) {
  const r = await post<Perfil & { token: string }>('/auth/login', { usuario, clave })
  setToken(r.token)
  return r
}
export const getPerfil = () => get<Perfil>('/auth/yo')
export async function cambiarClave(actual: string, nueva: string) {
  const r = await post<Perfil & { token: string }>('/auth/clave', { actual, nueva })
  setToken(r.token)
  return r
}
export async function logout() {
  await post('/auth/salir').catch(() => {})
  setToken(null)
}

// ---------- Sedes, usuarios, licencia ----------
export const getBoticas = () => get<Botica[]>('/boticas')
export const getDestinos = () => get<Botica[]>('/boticas/destinos')
export const crearBotica = (d: { nombre: string; direccion: string }) => post<Botica>('/boticas', d)
export const editarBotica = (id: number, d: Partial<Botica>) => patch<Botica>(`/boticas/${id}`, d)

export interface Licencia {
  nombreNegocio: string; ruc: string | null; maxSedes: number; maxEmpleados: number
  sedesActivas: number; empleadosActivos: number; descuentoMaxPct: number
}
export const getLicencia = () => get<Licencia>('/licencia')
export const setLicencia = (maxSedes: number, maxEmpleados: number) => put('/licencia', { maxSedes, maxEmpleados })
export const setConfiguracion = (d: { descuentoMaxPct: number; nombreNegocio?: string; ruc?: string }) => put('/configuracion', d)

export const getUsuarios = () => get<Usuario[]>('/usuarios')
export const crearUsuario = (d: { rol: 'vendedora' | 'admin'; nombre: string; usuario: string; boticaId: number | null; clave: string }) => post<Usuario>('/usuarios', d)
export const editarUsuario = (id: number, d: { activo?: boolean; boticaId?: number; nombre?: string }) => patch<Usuario>(`/usuarios/${id}`, d)
export const resetClave = (id: number, clave: string) => post(`/usuarios/${id}/clave`, { clave })

// ---------- Productos ----------
export const getProductos = (q = '', todos = false) => get<Producto[]>('/productos', { q, todos: todos ? 1 : undefined })
export type DatosProducto = Omit<Producto, 'id'>
export const crearProducto = (d: DatosProducto) => post<Producto>('/productos', d)
export const editarProducto = (id: number, d: DatosProducto) => put<Producto>(`/productos/${id}`, d)

// ---------- Stock ----------
export const getStock = (botica: string | number = 'todas', q = '') => get<ProductoStock[]>('/stock', { botica: sede(botica), q })

export interface DetalleProducto {
  producto: Producto
  lotes: Lote[]
  kardex: { id: number; fecha: string; tipo: string; cantidad: number; referencia: string; boticaId: number; boticaNombre: string; lote: string; usuario: string }[]
}
export const getProducto = (id: number | string, botica: string | number = 'todas') => get<DetalleProducto>(`/stock/${id}`, { botica: sede(botica) })

export interface LoteVencimiento {
  loteId: number; numero: string; vencimiento: string; cantidad: number; boticaId: number; boticaNombre: string; producto: Producto; valorCosto?: number
}
export const getVencimientos = (botica: string | number = 'todas') => get<LoteVencimiento[]>('/vencimientos', { botica: sede(botica) })
export const getLotesSede = (productoId: number, botica: string | number) => get<Lote[]>('/lotes', { producto: productoId, botica })

export interface Proveedor { id: number; nombre: string; ruc: string | null }
export const getProveedores = () => get<Proveedor[]>('/proveedores')
export const crearProveedor = (nombre: string, ruc = '') => post<Proveedor>('/proveedores', { nombre, ruc })

export interface ItemIngreso { productoId: number; presentacion: Presentacion; cantidad: number; lote: string; vencimiento: string; costoTotal: number | null }
export const registrarIngreso = (d: { boticaId: number | null; documento: string; items: ItemIngreso[] }) =>
  post<{ productos: number; unidades: number; referencia: string }>('/compras', d)

export const registrarConteo = (boticaId: number | null, productoId: number, conteos: { loteId: number; contado: number }[], observacion: string) =>
  post<{ ajustes: number; diferenciaTotal: number }>('/conteos', { boticaId, productoId, conteos, observacion })

export type MotivoMerma = 'vencido' | 'roto' | 'robo' | 'devolucion_proveedor' | 'otro'
export const registrarMerma = (d: { boticaId: number | null; loteId: number; unidades: number; motivo: MotivoMerma; observacion?: string }) => post('/mermas', d)

// ---------- Caja ----------
export const getMiCaja = () => get<ResumenCaja | null>('/caja/mia')
export const abrirCaja = (montoInicial: number) => post<ResumenCaja>('/caja/abrir', { montoInicial })
export const registrarEgreso = (concepto: string, monto: number) => post<ResumenCaja>('/caja/egresos', { concepto, monto })
export const cerrarCaja = (efectivoContado: number) => post<ResumenCaja>('/caja/cerrar', { efectivoContado })
export const getCierres = (botica: string | number, r: Rango) => get<ResumenCaja[]>('/cajas', { botica: sede(botica), ...r })

export interface VentaCaja {
  id: number; numero: string; fecha: string; total: number; bruto: number; descuento: number
  medioPago: MedioPago; anulada: boolean; motivoAnulacion: string | null; detalle: string
}
export interface DetalleCaja { resumen: ResumenCaja; ventas: VentaCaja[]; egresos: { id: number; fecha: string; concepto: string; monto: number }[] }
export const getCaja = (id: number | string) => get<DetalleCaja>(`/cajas/${id}`)

// ---------- Ventas ----------
export interface ItemCarrito { productoId: number; presentacion: Presentacion; cantidad: number; descuento?: Descuento | null }
export interface Ticket {
  venta: { id: number; numero: string; fecha: string; bruto: number; descuentoItems: number; descuentoGlobal: number; total: number; medioPago: MedioPago; montoRecibido: number | null; vuelto: number | null }
  items: { producto: string; presentacion: Presentacion; cantidad: number; precio: number; descuento: number; total: number }[]
  lotesUsados: { loteId: number; numero: string; vencimiento: string; unidades: number; producto: string }[]
}
export const registrarVenta = (d: { items: ItemCarrito[]; motivoDescuento?: string; medioPago: MedioPago; montoRecibido: number | null }) =>
  post<Ticket>('/ventas', d)

// ---------- Traslados ----------
export const getTraslados = (vista: 'recibir' | 'enviados' | 'todos', botica: string | number = 'todas') =>
  get<Traslado[]>('/traslados', { vista, botica: sede(botica) })
export const getTrasladosPendientes = () => get<{ porRecibir: number }>('/traslados/pendientes')
export const getTraslado = (id: number) => get<TrasladoDetalle>(`/traslados/${id}`)
export const enviarTraslado = (d: { origenId?: number; destinoId: number; observacion: string; items: { productoId: number; presentacion: Presentacion; cantidad: number }[] }) =>
  post<TrasladoDetalle>('/traslados', d)
export const recibirTraslado = (id: number, items: { itemId: number; unidadesRecibidas: number }[], observacion: string) =>
  post<TrasladoDetalle>(`/traslados/${id}/recibir`, { items, observacion })
export const rechazarTraslado = (id: number, motivo: string) => post<TrasladoDetalle>(`/traslados/${id}/rechazar`, { motivo })
export const anularTraslado = (id: number, motivo: string) => post<TrasladoDetalle>(`/traslados/${id}/anular`, { motivo })

// ---------- Administradora: dashboard, reportes, contabilidad, auditoría ----------
export interface Dashboard {
  ventasHoy: number; ventasAyer: number; numVentasHoy: number; ticketPromedio: number; descuentosHoy: number
  porMedio: Record<MedioPago, number>
  cajas: { botica: Botica; abierta: ResumenCaja | null }[]
  alertas: { stockBajo: number; porVencer30: number; vencidos: number; diferenciasSemana: number; trasladosEnTransito: number; trasladosConDiferencia: number; anuladasHoy: number }
  serie: { dia: string; [boticaId: string]: number | string }[]
  top: { producto: string; unidades: number; total: number }[]
}
export const getDashboard = (botica: string | number) => get<Dashboard>('/dashboard', { botica: sede(botica) })

export interface Rango { desde?: string; hasta?: string }
export interface Resultados {
  desde: string; hasta: string; ventasBrutas: number; descuentos: number; ventasNetas: number; tickets: number
  anuladas: { cantidad: number; total: number }; igvIncluido: number; costoVentas: number; unidadesSinCosto: number
  utilidadBruta: number; margenBrutoPct: number; egresosCaja: number; gastosGenerales: number
  gastosPorCategoria: { categoria: string; total: number }[]
  perdidas: { mermas: number; ajustesConteo: number; faltantesTraslado: number; total: number }
  utilidadNeta: number; compras: { cantidad: number; total: number }
}
export const getResultados = (botica: string | number, r: Rango) => get<Resultados>('/contabilidad/resultados', { botica: sede(botica), ...r })

export interface ReporteVentas {
  desde: string; hasta: string
  porDia: { dia: string; tickets: number; total: number; descuentos: number }[]
  porMedio: { medio: MedioPago; tickets: number; total: number }[]
  porVendedora: { nombre: string; tickets: number; total: number; descuentos: number }[]
  porSede: { id: number; nombre: string; tickets: number; total: number }[]
  productos: { producto: string; unidades: number; total: number; descuentos: number; utilidad: number }[]
}
export const getReporteVentas = (botica: string | number, r: Rango) => get<ReporteVentas>('/reportes/ventas', { botica: sede(botica), ...r })

export interface Inventario {
  sedes: { id: number; nombre: string; unidades: number; productos: number; porVencer30: number; vencidas: number; stockBajo: number; sinStock: number }[]
  enTransito: number
  productos: { id: number; nombre: string; concentracion: string; unidadesPorBlister: number; blistersPorCaja: number; stockMinimo: number; total: number; porSede: { boticaId: number; stock: number }[]; bajo: boolean }[]
}
export const getInventario = (botica: string | number) => get<Inventario>('/reportes/inventario', { botica: sede(botica) })

export interface VentaListado {
  id: number; numero: string; fecha: string; bruto: number; descuento: number; total: number; medioPago: MedioPago
  anulada: boolean; motivoAnulacion: string | null; motivoDescuento: string | null; botica: string; vendedora: string
}
export const getVentas = (botica: string | number, r: Rango) => get<VentaListado[]>('/ventas', { botica: sede(botica), ...r })

export interface Libro {
  desde: string; hasta: string; ingresos: number; egresos: number; saldo: number
  movimientos: { id: number; fecha: string; tipo: 'ingreso' | 'egreso'; categoria: string; descripcion: string; monto: number; medioPago: string | null; botica: string; usuario: string | null }[]
}
export const getLibro = (botica: string | number, r: Rango) => get<Libro>('/contabilidad/libro', { botica: sede(botica), ...r })

export const CATEGORIAS_GASTO = ['alquiler', 'servicios', 'sueldos', 'impuestos', 'mantenimiento', 'marketing', 'transporte', 'otros'] as const
export interface Gasto { id: number; fecha: string; categoria: string; descripcion: string; monto: number; comprobante: string | null; boticaId: number | null; botica: string; usuario: string; anulado: boolean }
export const getGastos = (botica: string | number, r: Rango) => get<Gasto[]>('/gastos', { botica: sede(botica), ...r })
export const registrarGasto = (d: { boticaId: number | null; fecha: string; categoria: string; descripcion: string; monto: number; comprobante?: string }) => post('/gastos', d)
export const anularGasto = (id: number, motivo: string) => post(`/gastos/${id}/anular`, { motivo })

export interface RegistroAuditoria {
  id: number; fecha: string; usuarioId: number | null; usuario: string; rol: string | null; accion: string; accionTexto: string
  sensible: boolean; entidad: string | null; entidadId: string | null; detalle: Record<string, unknown> | null; ip: string | null; botica: string | null
}
export const getAuditoria = (f: Rango & { accion?: string; usuario?: number; sensibles?: boolean; pagina?: number }) =>
  get<{ pagina: number; hayMas: boolean; acciones: Record<string, string>; registros: RegistroAuditoria[] }>('/auditoria', {
    ...f, sensibles: f.sensibles ? 1 : undefined,
  })

// ---------- Comprobantes ----------
export const http = { get, post }

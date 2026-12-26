export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.statusCode = status
  }
}
export const fallo = (msg, status = 400) => new HttpError(status, msg)

export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

export function unidadesDe(p, presentacion, cantidad) {
  if (presentacion === 'caja') return cantidad * p.unidades_por_blister * p.blisters_por_caja
  if (presentacion === 'blister') return cantidad * p.unidades_por_blister
  return cantidad
}

export function precioDe(p, presentacion) {
  if (presentacion === 'caja') return Number(p.precio_caja ?? p.precio_unidad * p.unidades_por_blister * p.blisters_por_caja)
  if (presentacion === 'blister') return Number(p.precio_blister ?? p.precio_unidad * p.unidades_por_blister)
  return Number(p.precio_unidad)
}

/** Medios de pago que se usan al vender: Efectivo, Yape/Plin (se guarda como 'yape') y Tarjeta */
export const MEDIOS = ['efectivo', 'yape', 'tarjeta']
/** Ventas antiguas con 'plin' o 'transferencia' se suman a Yape/Plin y Tarjeta */
export const grupoMedio = (m) => (m === 'plin' ? 'yape' : m === 'transferencia' ? 'tarjeta' : m)
export const PRESENTACIONES = ['unidad', 'blister', 'caja']

/** Producto en el formato que usa el frontend (camelCase). Los costos solo para la admin. */
export function productoDTO(p, conCosto) {
  const o = {
    id: p.id,
    nombre: p.nombre,
    dci: p.dci,
    concentracion: p.concentracion,
    forma: p.forma,
    laboratorio: p.laboratorio,
    registroSanitario: p.registro_sanitario,
    requiereReceta: p.requiere_receta,
    afectacion: p.afectacion,
    unidadesPorBlister: p.unidades_por_blister,
    blistersPorCaja: p.blisters_por_caja,
    precioUnidad: p.precio_unidad,
    precioBlister: p.precio_blister,
    precioCaja: p.precio_caja,
    stockMinimo: p.stock_minimo,
    activo: p.activo,
  }
  if (conCosto) o.costoUnidad = p.costo_unidad
  return o
}

/** Fecha 'YYYY-MM-DD' válida o null */
export function fechaParam(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
}

/** Rango desde/hasta (por defecto: este mes en hora de Lima) */
export function rango(q) {
  const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10) // Lima = UTC−5, sin horario de verano
  const desde = fechaParam(q.desde) ?? hoy.slice(0, 8) + '01'
  const hasta = fechaParam(q.hasta) ?? hoy
  if (desde > hasta) throw fallo('La fecha "desde" es posterior a "hasta"')
  return { desde, hasta }
}

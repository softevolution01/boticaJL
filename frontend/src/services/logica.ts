// Solo cálculos de PANTALLA (mostrar precios y totales mientras se arma el carrito).
// El backend vuelve a calcular todo y es el que decide: si algo no cuadra, la venta se rechaza allá.
import type { Descuento, MedioPago, Presentacion, Producto } from '../types'

export const MEDIOS: MedioPago[] = ['efectivo', 'yape', 'tarjeta']

export function unidadesDe(p: Producto, pres: Presentacion, cantidad: number) {
  if (pres === 'caja') return cantidad * p.unidadesPorBlister * p.blistersPorCaja
  if (pres === 'blister') return cantidad * p.unidadesPorBlister
  return cantidad
}

export function precioDe(p: Producto, pres: Presentacion) {
  if (pres === 'caja') return p.precioCaja ?? p.precioUnidad * p.unidadesPorBlister * p.blistersPorCaja
  if (pres === 'blister') return p.precioBlister ?? p.precioUnidad * p.unidadesPorBlister
  return p.precioUnidad
}

export const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Descuento en soles, sin pasar del precio de la línea */
export function montoDescuento(base: number, d?: Descuento | null) {
  if (!d || !d.valor) return 0
  return redondear(Math.min(d.valor, base))
}

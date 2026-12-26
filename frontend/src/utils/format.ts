import type { Producto } from '../types'

const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', minimumFractionDigits: 2 })
export const S = (n: number) => soles.format(n)

/** Fecha/hora local sin zona (evita que de noche "salte" al día siguiente por UTC). */
export function isoLocal(d: Date = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
export const hoyStr = () => isoLocal().slice(0, 10)

/** "2026-12-30" sin hora se interpretaría en UTC (día anterior en Perú): se fija al mediodía local. */
const leer = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso)

export function fecha(iso: string) {
  return leer(iso).toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short' })
}
export function fechaCorta(iso: string) {
  return leer(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
export function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
}
export function diasHasta(iso: string) {
  const a = new Date(hoyStr() + 'T00:00:00').getTime()
  const b = new Date(iso.slice(0, 10) + 'T00:00:00').getTime()
  return Math.round((b - a) / 86400000)
}

/** 245 tabletas → "2 cajas · 4 blíst. · 5 und" */
export function desglose(unidades: number, p: Producto) {
  const porCaja = p.unidadesPorBlister * p.blistersPorCaja
  if (porCaja <= 1) return `${unidades} und`
  const cajas = Math.floor(unidades / porCaja)
  let resto = unidades % porCaja
  const bl = p.unidadesPorBlister > 1 ? Math.floor(resto / p.unidadesPorBlister) : 0
  resto -= bl * p.unidadesPorBlister
  const partes = []
  if (cajas) partes.push(`${cajas} caja${cajas > 1 ? 's' : ''}`)
  if (bl) partes.push(`${bl} blíst.`)
  if (resto || partes.length === 0) partes.push(`${resto} und`)
  return partes.join(' · ')
}

export const NOMBRE_MEDIO: Record<string, string> = {
  efectivo: 'Efectivo',
  yape: 'Yape / Plin',
  plin: 'Yape / Plin',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
}

/** Color fijo por sede (sigue al id, no al orden). Sirve para N sedes. */
const PALETA_SEDES = ['#2a78d6', '#eb6834', '#1a9e6e', '#9b59b6', '#d4a017', '#e0457b', '#3fa7b5', '#7a8a2e']
export const colorSede = (id: number) => PALETA_SEDES[(id - 1) % PALETA_SEDES.length]

export const NOMBRE_PRESENTACION: Record<string, string> = { unidad: 'und', blister: 'blíst.', caja: 'caja' }

export const ESTADO_TRASLADO: Record<string, { texto: string; tono: 'ok' | 'alerta' | 'peligro' | 'neutro' | 'info' }> = {
  en_transito: { texto: 'En camino', tono: 'info' },
  recibido: { texto: 'Recibido', tono: 'ok' },
  recibido_con_diferencia: { texto: 'Recibido con faltante', tono: 'alerta' },
  rechazado: { texto: 'Rechazado', tono: 'peligro' },
  anulado: { texto: 'Anulado', tono: 'neutro' },
}

/** Fecha y hora completas: "24/12/2026 15:30" */
export const fechaHora = (iso: string) => `${fechaCorta(iso)} ${hora(iso)}`

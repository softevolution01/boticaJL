// Comprobantes electrónicos: el backend numera, calcula IGV y envía a SUNAT. Aquí solo hay llamadas.
import type { Afectacion, MedioPago, Presentacion } from '../types'
import { http } from './api'

export type TipoComprobante = 'BOLETA' | 'FACTURA'
export type EstadoComprobante = 'PENDING' | 'ACCEPTED' | 'OBSERVED' | 'REJECTED' | 'FAILED' | 'VOIDED'
export type TipoDocCliente = 'DNI' | 'RUC' | 'SIN_DOCUMENTO'

export interface ClienteComprobante { tipoDoc: TipoDocCliente; numeroDoc: string; nombre: string }

export interface Comprobante {
  id: number; ventaId: number; ventaNumero: string; boticaId: number; boticaNombre: string
  tipo: TipoComprobante; numero: string; fecha: string; estado: EstadoComprobante; sunatDescripcion: string | null; intentos: number
  cliente: ClienteComprobante; gravado: number; exonerado: number; inafecto: number; igv: number; total: number; reemplaza: number | null
}

export interface VentaPendiente {
  venta: { id: number; numero: string; fecha: string; total: number; medioPago: MedioPago; boticaId: number }
  boticaNombre: string
  lineas: { descripcion: string; presentacion: Presentacion; cantidad: number; precio: number; subtotal: number; afectacion: Afectacion }[]
  rechazado: Comprobante | null
}

export const getPendientes = () => http.get<VentaPendiente[]>('/comprobantes/pendientes')
export const getComprobantes = () => http.get<Comprobante[]>('/comprobantes')
export const getAtencion = () => http.get<Comprobante[]>('/comprobantes/atencion')
export const emitirComprobante = (req: { ventaId: number; tipo: TipoComprobante; cliente: ClienteComprobante; enviar?: boolean }) =>
  http.post<Comprobante>('/comprobantes', req)
export const enviarComprobante = (id: number) => http.post<Comprobante>(`/comprobantes/${id}/enviar`)

// Tipos que devuelve la API (backend Node.js en Railway).

export type Rol = 'admin' | 'vendedora' | 'soporte' // soporte = SOFTEVOLUTION
/** Efectivo, Yape / Plin (se guarda como 'yape') y Tarjeta */
export type MedioPago = 'efectivo' | 'yape' | 'tarjeta'
export type Presentacion = 'unidad' | 'blister' | 'caja'
export type TipoMovimiento = 'compra' | 'venta' | 'anulacion_venta' | 'ajuste' | 'merma' | 'traslado_salida' | 'traslado_ingreso' | 'traslado_devolucion'
export type Afectacion = 'gravado' | 'exonerado' | 'inafecto'
export type TipoDescuento = 'monto' // descuento solo en soles

export interface Descuento {
  tipo: TipoDescuento
  valor: number
}

export interface Botica {
  id: number
  nombre: string
  direccion: string
  activa?: boolean
  serieBoleta?: string
  serieFactura?: string
}

export interface Usuario {
  id: number
  nombre: string
  usuario: string
  rol: Rol
  boticaId: number | null // null = administradora (ve todas)
  boticaNombre?: string | null
  activo: boolean
  debeCambiarClave?: boolean
}

export interface Config {
  nombreNegocio: string
  descuentoMaxPct: number
  sedesActivas: number // con menos de 2 sedes activas, Traslados se oculta
}

export interface Producto {
  id: number
  nombre: string
  dci: string
  concentracion: string
  forma: string
  laboratorio: string
  registroSanitario: string
  requiereReceta: boolean
  afectacion: Afectacion
  unidadesPorBlister: number
  blistersPorCaja: number
  precioUnidad: number
  precioBlister: number | null
  precioCaja: number | null
  costoUnidad?: number | null // solo visible para la administradora
  stockMinimo: number
  activo: boolean
}

export interface Lote {
  id: number
  productoId: number
  boticaId: number
  boticaNombre?: string
  numero: string
  vencimiento: string
  cantidad: number
  costoUnidad?: number | null
}

export interface Caja {
  id: number
  boticaId: number
  usuarioId: number
  apertura: string
  cierre: string | null
  montoInicial: number
  efectivoContado: number | null
  estado: 'abierta' | 'cerrada'
}

export interface ResumenCaja {
  caja: Caja
  boticaNombre: string
  usuarioNombre: string
  porMedio: Record<MedioPago, number>
  numVentas: number
  numAnuladas: number
  totalVentas: number
  totalDescuentos: number
  totalEgresos: number
  efectivoEsperado: number | null // null para la vendedora con caja abierta (cierre ciego)
  diferencia: number | null
}

export interface ProductoStock {
  producto: Producto
  stock: number
  porBotica: { boticaId: number; stock: number }[]
  proximoVencimiento: string | null
  bajo: boolean
}

export type EstadoTraslado = 'en_transito' | 'recibido' | 'recibido_con_diferencia' | 'rechazado' | 'anulado'

export interface Traslado {
  id: number
  numero: string
  estado: EstadoTraslado
  origenId: number
  origenNombre: string
  destinoId: number
  destinoNombre: string
  usuarioEnvia: string
  fechaSalida: string
  observacionEnvio: string | null
  usuarioRecibe: string | null
  fechaIngreso: string | null
  observacionRecepcion: string | null
  numItems: number
  unidades: number
}

export interface TrasladoDetalle extends Traslado {
  items: {
    id: number
    productoId: number
    producto: string
    presentacion: Presentacion
    cantidad: number
    unidadesEnviadas: number
    unidadesRecibidas: number | null
    unidadesPorBlister: number
    blistersPorCaja: number
    lotes: { numero: string; vencimiento: string; unidades: number; recibidas: number | null }[]
  }[]
}

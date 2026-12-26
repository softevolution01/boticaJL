// Ventas (POS) con descuento en soles por producto y FEFO
import { many, one, siguiente, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { alcance, NEGOCIO, SOLO_VENDEDORA } from '../auth.js'
import { asiento, descontarFEFO } from '../inventario.js'
import { fallo, grupoMedio, MEDIOS, precioDe, r2, rango, unidadesDe } from '../util.js'

// Descuento por producto, SOLO en soles (sin porcentaje ni descuento a toda la venta)
const descuentoSchema = {
  type: ['object', 'null'],
  required: ['tipo', 'valor'],
  properties: { tipo: { type: 'string', enum: ['monto'] }, valor: { type: 'number', minimum: 0, maximum: 100000 } },
}

/**
 * Calcula la venta completa. Reglas:
 *  - cada producto puede llevar un descuento en soles, que no supera precio x cantidad de ese producto
 *  - no hay descuento a toda la venta ni tope en porcentaje
 */
export function calcularVenta(lineas) {
  let bruto = 0
  let descuentoItems = 0
  const items = lineas.map(({ p, it }) => {
    const precio = precioDe(p, it.presentacion)
    const b = r2(precio * it.cantidad)
    const d = it.descuento?.valor ? r2(it.descuento.valor) : 0
    if (d > b) throw fallo(`El descuento de ${p.nombre} es mayor que su precio (${b.toFixed(2)})`)
    bruto += b
    descuentoItems += d
    return { p, it, precio, bruto: b, descuento: d, subtotal: r2(b - d), descuentoGlobal: 0, total: r2(b - d), unidades: unidadesDe(p, it.presentacion, it.cantidad) }
  })
  bruto = r2(bruto)
  descuentoItems = r2(descuentoItems)
  const subtotal = r2(bruto - descuentoItems)
  return { items, bruto, descuentoItems, subtotal, descuentoGlobal: 0, total: subtotal }
}

export default async function ventasRoutes(app) {
  app.post('/ventas', {
    onRequest: SOLO_VENDEDORA,
    schema: {
      body: {
        type: 'object', required: ['items', 'medioPago'],
        properties: {
          items: {
            type: 'array', minItems: 1, maxItems: 100,
            items: {
              type: 'object', required: ['productoId', 'presentacion', 'cantidad'],
              properties: {
                productoId: { type: 'integer' },
                presentacion: { type: 'string', enum: ['unidad', 'blister', 'caja'] },
                cantidad: { type: 'integer', minimum: 1, maximum: 10000 },
                descuento: descuentoSchema,
              },
            },
          },
          motivoDescuento: { type: 'string', maxLength: 150 },
          medioPago: { type: 'string', enum: MEDIOS },
          montoRecibido: { type: ['number', 'null'], minimum: 0 },
        },
      },
    },
  }, async (req) => {
    const u = req.user
    const b = req.body
    return tx(async (t) => {
      // Bloquear la caja serializa las ventas del turno y evita vender mientras se cierra
      const caja = await t.one(`SELECT id FROM cajas WHERE botica_id = $1 AND estado = 'abierta' FOR UPDATE`, [u.boticaId])
      if (!caja) throw fallo('Debe abrir caja antes de vender')
      const lineas = []
      for (const it of b.items) {
        const p = await t.one('SELECT * FROM productos WHERE id = $1 AND activo', [it.productoId])
        if (!p) throw fallo('Producto inválido o desactivado')
        if (it.presentacion !== 'unidad' && p.unidades_por_blister * p.blisters_por_caja <= 1) throw fallo(`${p.nombre} solo se vende por unidad`)
        lineas.push({ p, it })
      }
      const calc = calcularVenta(lineas)
      const hayDescuento = calc.descuentoItems > 0
      if (hayDescuento && (b.motivoDescuento ?? '').trim().length < 3) throw fallo('Explique el motivo del descuento')
      if (b.medioPago === 'efectivo' && b.montoRecibido != null && b.montoRecibido > 0 && b.montoRecibido < calc.total) throw fallo('El monto recibido es menor al total')

      const n = await siguiente(t, `VENTA-${u.boticaId}`)
      const numero = `T${u.boticaId}-${String(n).padStart(6, '0')}`
      const v = await t.one(
        `INSERT INTO ventas (numero, botica_id, caja_id, usuario_id, bruto, descuento_items, subtotal,
                             descuento_global_tipo, descuento_global_valor, descuento_global, total, motivo_descuento, medio_pago, monto_recibido)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id, fecha`,
        [numero, u.boticaId, caja.id, u.id, calc.bruto, calc.descuentoItems, calc.subtotal,
          null, null, calc.descuentoGlobal, calc.total,
          hayDescuento ? (b.motivoDescuento ?? '').trim() || null : null, b.medioPago, b.medioPago === 'efectivo' ? b.montoRecibido ?? null : null],
      )
      const lotesUsados = []
      for (const x of calc.items) {
        const vi = await t.one(
          `INSERT INTO venta_items (venta_id, producto_id, presentacion, cantidad, unidades, precio_unitario, descuento_tipo, descuento_valor,
                                    descuento, subtotal, descuento_global, total)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [v.id, x.p.id, x.it.presentacion, x.it.cantidad, x.unidades, x.precio,
            x.descuento ? x.it.descuento.tipo : null, x.descuento ? x.it.descuento.valor : null, x.descuento, x.subtotal, x.descuentoGlobal, x.total],
        )
        const usados = await descontarFEFO(t, {
          productoId: x.p.id, boticaId: u.boticaId, unidades: x.unidades, tipo: 'venta', usuarioId: u.id,
          referencia: `Venta ${numero}`, refTabla: 'ventas', refId: v.id, nombre: x.p.nombre,
        })
        for (const l of usados) {
          await t.q('INSERT INTO venta_item_lotes (venta_item_id, lote_id, unidades, costo_unidad) VALUES ($1,$2,$3,$4)', [vi.id, l.loteId, l.unidades, l.costoUnidad])
          lotesUsados.push({ ...l, producto: x.p.nombre })
        }
      }
      await asiento(t, { botica: u.boticaId, tipo: 'ingreso', categoria: 'venta', descripcion: `Venta ${numero}`, monto: calc.total, medio: b.medioPago, refTabla: 'ventas', refId: v.id, usuarioId: u.id })
      await auditar(req, hayDescuento ? 'VENTA_CON_DESCUENTO' : 'VENTA', {
        entidad: 'venta', entidadId: v.id,
        detalle: {
          numero, total: calc.total, medioPago: b.medioPago,
          ...(hayDescuento ? { bruto: calc.bruto, descuentoItems: calc.descuentoItems, descuentoGlobal: calc.descuentoGlobal, motivo: b.motivoDescuento ?? null } : {}),
        },
      }, t)
      return {
        venta: {
          id: v.id, numero, fecha: v.fecha, bruto: calc.bruto, descuentoItems: calc.descuentoItems, descuentoGlobal: calc.descuentoGlobal,
          total: calc.total, medioPago: b.medioPago, montoRecibido: b.montoRecibido ?? null,
          vuelto: b.medioPago === 'efectivo' && b.montoRecibido ? r2(b.montoRecibido - calc.total) : null,
        },
        items: calc.items.map((x) => ({
          producto: `${x.p.nombre} ${x.p.concentracion}`.trim(), presentacion: x.it.presentacion, cantidad: x.it.cantidad,
          precio: x.precio, descuento: r2(x.descuento + x.descuentoGlobal), total: x.total,
        })),
        lotesUsados,
      }
    })
  })

  // Los tickets NO se anulan (decisión del negocio). Para reactivarlo, recuperar la ruta de la versión anterior.
  app.post('/ventas/:id/anular', { onRequest: NEGOCIO }, async () => {
    throw fallo('Los tickets no se pueden anular', 403)
  })

  /** Listado de ventas (reportes). La vendedora solo ve su sede. */
  app.get('/ventas', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req, req.query.botica)
    const { desde, hasta } = rango(req.query)
    const filas = await many(
      `SELECT v.id, v.numero, v.fecha, v.bruto, v.descuento_items, v.descuento_global, v.total, v.medio_pago, v.anulada, v.motivo_anulacion,
              v.motivo_descuento, b.nombre AS botica, u.nombre AS vendedora
         FROM ventas v JOIN boticas b ON b.id = v.botica_id JOIN usuarios u ON u.id = v.usuario_id
        WHERE v.botica_id = ANY($1) AND v.fecha::date BETWEEN $2 AND $3
        ORDER BY v.fecha DESC LIMIT 1000`,
      [ids, desde, hasta],
    )
    return filas.map((v) => ({
      id: v.id, numero: v.numero, fecha: v.fecha, bruto: v.bruto, descuento: r2(v.descuento_items + v.descuento_global), total: v.total,
      medioPago: grupoMedio(v.medio_pago), anulada: v.anulada, motivoAnulacion: v.motivo_anulacion, motivoDescuento: v.motivo_descuento, botica: v.botica, vendedora: v.vendedora,
    }))
  })

  app.get('/ventas/:id', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    const v = await one(
      `SELECT v.*, b.nombre AS botica, u.nombre AS vendedora FROM ventas v JOIN boticas b ON b.id = v.botica_id JOIN usuarios u ON u.id = v.usuario_id WHERE v.id = $1`,
      [Number(req.params.id)],
    )
    if (!v || !ids.includes(v.botica_id)) throw fallo('Venta no encontrada', 404)
    const items = await many(
      `SELECT vi.*, p.nombre, p.concentracion FROM venta_items vi JOIN productos p ON p.id = vi.producto_id WHERE vi.venta_id = $1 ORDER BY vi.id`,
      [v.id],
    )
    return {
      id: v.id, numero: v.numero, fecha: v.fecha, botica: v.botica, vendedora: v.vendedora, medioPago: grupoMedio(v.medio_pago), montoRecibido: v.monto_recibido,
      bruto: v.bruto, descuentoItems: v.descuento_items, descuentoGlobal: v.descuento_global, total: v.total,
      motivoDescuento: v.motivo_descuento, anulada: v.anulada, motivoAnulacion: v.motivo_anulacion,
      items: items.map((i) => ({
        producto: `${i.nombre} ${i.concentracion}`.trim(), presentacion: i.presentacion, cantidad: i.cantidad, precio: i.precio_unitario,
        descuento: i.descuento, descuentoGlobal: i.descuento_global, total: i.total,
      })),
    }
  })
}

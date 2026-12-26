// Dashboard, contabilidad (estado de resultados, libro de ingresos/egresos, gastos) y reportes. Solo administradora.
import { many, one, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { alcance, SOLO_ADMIN } from '../auth.js'
import { asiento } from '../inventario.js'
import { fallo, grupoMedio, MEDIOS, r2, rango } from '../util.js'
import { cajaAbierta, resumirCajas } from './caja.js'
import { calcularStock } from './stock.js'

const CATEGORIAS_GASTO = ['alquiler', 'servicios', 'sueldos', 'impuestos', 'mantenimiento', 'marketing', 'transporte', 'otros']

/** Si se consulta una sede, los gastos generales (sin sede) no se incluyen; con "todas", sí. */
const filtroGastos = (todas) => (todas ? '(g.botica_id = ANY($1) OR g.botica_id IS NULL)' : 'g.botica_id = ANY($1)')

export default async function contabilidadRoutes(app) {
  // ---------- Dashboard ----------
  app.get('/dashboard', { onRequest: SOLO_ADMIN }, async (req) => {
    const ids = await alcance(req, req.query.botica)
    const hoy = await one(
      `SELECT COALESCE(sum(total),0) AS total, count(*)::int AS n, COALESCE(sum(descuento_items + descuento_global),0) AS descuentos,
              max(fecha::time) AS ultima
         FROM ventas WHERE botica_id = ANY($1) AND NOT anulada AND fecha::date = current_date`,
      [ids],
    )
    // Ayer hasta la misma hora (comparación justa)
    const ayer = await one(
      `SELECT COALESCE(sum(total),0) AS total FROM ventas
        WHERE botica_id = ANY($1) AND NOT anulada AND fecha::date = current_date - 1 AND fecha::time <= COALESCE($2::time, localtime)`,
      [ids, hoy.ultima],
    )
    const medios = await many(
      `SELECT medio_pago, sum(total) AS total FROM ventas WHERE botica_id = ANY($1) AND NOT anulada AND fecha::date = current_date GROUP BY medio_pago`,
      [ids],
    )
    const porMedio = Object.fromEntries(MEDIOS.map((m) => [m, 0]))
    for (const x of medios) porMedio[grupoMedio(x.medio_pago)] = r2(porMedio[grupoMedio(x.medio_pago)] + x.total)
    const boticas = await many('SELECT id, nombre, direccion FROM boticas WHERE id = ANY($1) ORDER BY id', [ids])
    const cajas = []
    for (const b of boticas) {
      const c = await cajaAbierta(b.id)
      cajas.push({ botica: b, abierta: c ? (await resumirCajas([c]))[0] : null })
    }
    const serieRows = await many(
      `SELECT d::date AS dia, v.botica_id, COALESCE(sum(v.total),0) AS total
         FROM generate_series(current_date - 6, current_date, '1 day') d
         LEFT JOIN ventas v ON v.fecha::date = d::date AND NOT v.anulada AND v.botica_id = ANY($1)
        GROUP BY d, v.botica_id ORDER BY d`,
      [ids],
    )
    const dias = [...new Set(serieRows.map((r) => r.dia))]
    const serie = dias.map((d) => {
      const fila = { dia: new Date(d + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' }) }
      for (const b of ids) fila[b] = r2(serieRows.find((r) => r.dia === d && r.botica_id === b)?.total ?? 0)
      return fila
    })
    const top = await many(
      `SELECT p.nombre AS producto, sum(vi.unidades)::int AS unidades, sum(vi.total) AS total
         FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id JOIN productos p ON p.id = vi.producto_id
        WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date = current_date
        GROUP BY p.id ORDER BY total DESC LIMIT 5`,
      [ids],
    )
    const stock = await calcularStock(ids, '', true)
    const lotes = await one(
      `SELECT count(*) FILTER (WHERE vencimiento > current_date AND vencimiento <= current_date + 30)::int AS por_vencer,
              count(*) FILTER (WHERE vencimiento <= current_date)::int AS vencidos
         FROM lotes WHERE botica_id = ANY($1) AND cantidad > 0`,
      [ids],
    )
    const cerradas = await many(
      `SELECT c.*, NULL AS botica_nombre, NULL AS usuario_nombre FROM cajas c
        WHERE c.botica_id = ANY($1) AND c.estado = 'cerrada' AND c.apertura >= current_date - 7`,
      [ids],
    )
    const diferencias = (await resumirCajas(cerradas)).filter((r) => r.diferencia !== null && r.diferencia < 0).length
    const tras = await one(
      `SELECT count(*) FILTER (WHERE estado = 'en_transito')::int AS en_transito,
              count(*) FILTER (WHERE estado = 'recibido_con_diferencia' AND fecha_ingreso >= current_date - 7)::int AS con_diferencia
         FROM traslados WHERE origen_id = ANY($1) OR destino_id = ANY($1)`,
      [ids],
    )
    const anuladas = await one(`SELECT count(*)::int AS n FROM ventas WHERE botica_id = ANY($1) AND anulada AND anulada_en::date = current_date`, [ids])
    return {
      ventasHoy: r2(hoy.total),
      ventasAyer: r2(ayer.total),
      numVentasHoy: hoy.n,
      ticketPromedio: hoy.n ? r2(hoy.total / hoy.n) : 0,
      descuentosHoy: r2(hoy.descuentos),
      porMedio,
      cajas,
      alertas: {
        stockBajo: stock.filter((s) => s.bajo).length,
        porVencer30: lotes.por_vencer,
        vencidos: lotes.vencidos,
        diferenciasSemana: diferencias,
        trasladosEnTransito: tras.en_transito,
        trasladosConDiferencia: tras.con_diferencia,
        anuladasHoy: anuladas.n,
      },
      serie,
      top,
    }
  })

  // ---------- Estado de resultados ----------
  app.get('/contabilidad/resultados', { onRequest: SOLO_ADMIN }, async (req) => {
    const todas = !req.query.botica || req.query.botica === 'todas'
    const ids = await alcance(req, req.query.botica)
    const { desde, hasta } = rango(req.query)
    const p = [ids, desde, hasta]
    const v = await one(
      `SELECT COALESCE(sum(bruto),0) AS bruto, COALESCE(sum(descuento_items + descuento_global),0) AS descuentos,
              COALESCE(sum(total),0) AS netas, count(*)::int AS tickets
         FROM ventas WHERE botica_id = ANY($1) AND NOT anulada AND fecha::date BETWEEN $2 AND $3`, p)
    const anuladas = await one(
      `SELECT count(*)::int AS n, COALESCE(sum(total),0) AS total FROM ventas WHERE botica_id = ANY($1) AND anulada AND fecha::date BETWEEN $2 AND $3`, p)
    const igv = await one(
      `SELECT COALESCE(sum(vi.total - vi.total / 1.18) FILTER (WHERE pr.afectacion = 'gravado'),0) AS igv
         FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id JOIN productos pr ON pr.id = vi.producto_id
        WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date BETWEEN $2 AND $3`, p)
    const costo = await one(
      `SELECT COALESCE(sum(vil.unidades * vil.costo_unidad),0) AS costo, COALESCE(sum(vil.unidades) FILTER (WHERE vil.costo_unidad IS NULL),0)::int AS sin_costo
         FROM venta_item_lotes vil JOIN venta_items vi ON vi.id = vil.venta_item_id JOIN ventas v ON v.id = vi.venta_id
        WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date BETWEEN $2 AND $3`, p)
    const egCaja = await one(
      `SELECT COALESCE(sum(e.monto),0) AS total FROM egresos_caja e JOIN cajas c ON c.id = e.caja_id
        WHERE c.botica_id = ANY($1) AND e.fecha::date BETWEEN $2 AND $3`, p)
    const gastos = await many(
      `SELECT g.categoria, sum(g.monto) AS total FROM gastos g
        WHERE ${filtroGastos(todas)} AND NOT g.anulado AND g.fecha BETWEEN $2 AND $3 GROUP BY g.categoria ORDER BY total DESC`, p)
    const perdidas = await one(
      `SELECT COALESCE(sum(-m.cantidad * COALESCE(m.costo_unidad,0)) FILTER (WHERE m.tipo = 'merma'),0) AS mermas,
              COALESCE(sum(-m.cantidad * COALESCE(m.costo_unidad,0)) FILTER (WHERE m.tipo = 'ajuste'),0) AS ajustes
         FROM movimientos m WHERE m.botica_id = ANY($1) AND m.fecha::date BETWEEN $2 AND $3 AND m.tipo IN ('merma','ajuste')`, p)
    const faltTras = await one(
      `SELECT COALESCE(sum((l.unidades - l.unidades_recibidas) * COALESCE(l.costo_unidad,0)),0) AS total
         FROM traslado_item_lotes l JOIN traslado_items i ON i.id = l.traslado_item_id JOIN traslados t ON t.id = i.traslado_id
        WHERE t.estado = 'recibido_con_diferencia' AND t.origen_id = ANY($1) AND t.fecha_ingreso::date BETWEEN $2 AND $3`, p)
    const compras = await one(
      `SELECT COALESCE(sum(total),0) AS total, count(*)::int AS n FROM compras WHERE botica_id = ANY($1) AND fecha::date BETWEEN $2 AND $3`, p)

    const ventasNetas = r2(v.netas)
    const costoVentas = r2(costo.costo)
    const utilidadBruta = r2(ventasNetas - costoVentas)
    const gastosGenerales = r2(gastos.reduce((s, g) => s + g.total, 0))
    const perdidasInv = r2(perdidas.mermas + perdidas.ajustes + faltTras.total)
    const utilidadNeta = r2(utilidadBruta - egCaja.total - gastosGenerales - perdidasInv)
    return {
      desde, hasta,
      ventasBrutas: r2(v.bruto),
      descuentos: r2(v.descuentos),
      ventasNetas,
      tickets: v.tickets,
      anuladas: { cantidad: anuladas.n, total: r2(anuladas.total) },
      igvIncluido: r2(igv.igv),
      costoVentas,
      unidadesSinCosto: costo.sin_costo,
      utilidadBruta,
      margenBrutoPct: ventasNetas ? r2((utilidadBruta / ventasNetas) * 100) : 0,
      egresosCaja: r2(egCaja.total),
      gastosGenerales,
      gastosPorCategoria: gastos.map((g) => ({ categoria: g.categoria, total: r2(g.total) })),
      perdidas: { mermas: r2(perdidas.mermas), ajustesConteo: r2(perdidas.ajustes), faltantesTraslado: r2(faltTras.total), total: perdidasInv },
      utilidadNeta,
      compras: { cantidad: compras.n, total: r2(compras.total) },
    }
  })

  // ---------- Reporte de ventas ----------
  app.get('/reportes/ventas', { onRequest: SOLO_ADMIN }, async (req) => {
    const ids = await alcance(req, req.query.botica)
    const { desde, hasta } = rango(req.query)
    const p = [ids, desde, hasta]
    const base = `FROM ventas v WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date BETWEEN $2 AND $3`
    const [porDia, porMedio, porVendedora, porSede, productos] = await Promise.all([
      many(`SELECT v.fecha::date AS dia, count(*)::int AS tickets, sum(v.total) AS total, sum(v.descuento_items + v.descuento_global) AS descuentos ${base} GROUP BY 1 ORDER BY 1`, p),
      many(`SELECT v.medio_pago AS medio, count(*)::int AS tickets, sum(v.total) AS total ${base} GROUP BY 1 ORDER BY total DESC`, p),
      many(`SELECT u.nombre, count(*)::int AS tickets, sum(v.total) AS total, sum(v.descuento_items + v.descuento_global) AS descuentos
              FROM ventas v JOIN usuarios u ON u.id = v.usuario_id WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date BETWEEN $2 AND $3
             GROUP BY u.id ORDER BY total DESC`, p),
      many(`SELECT b.id, b.nombre, count(*)::int AS tickets, sum(v.total) AS total
              FROM ventas v JOIN boticas b ON b.id = v.botica_id WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date BETWEEN $2 AND $3
             GROUP BY b.id ORDER BY b.id`, p),
      many(`SELECT pr.nombre || ' ' || pr.concentracion AS producto, sum(vi.unidades)::int AS unidades, sum(vi.total) AS total,
                   sum(vi.descuento + vi.descuento_global) AS descuentos,
                   sum(vi.total) - COALESCE(sum((SELECT sum(l.unidades * COALESCE(l.costo_unidad,0)) FROM venta_item_lotes l WHERE l.venta_item_id = vi.id)),0) AS utilidad
              FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id JOIN productos pr ON pr.id = vi.producto_id
             WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.fecha::date BETWEEN $2 AND $3
             GROUP BY pr.id ORDER BY total DESC LIMIT 30`, p),
    ])
    const n = (rows) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, typeof x === 'number' && !Number.isInteger(x) ? r2(x) : x])))
    const medios = MEDIOS.map((m) => ({ medio: m, tickets: 0, total: 0 }))
    for (const r of porMedio) { const x = medios.find((y) => y.medio === grupoMedio(r.medio)); x.tickets += r.tickets; x.total = r2(x.total + r.total) }
    return { desde, hasta, porDia: n(porDia), porMedio: medios.filter((x) => x.tickets).sort((a, b) => b.total - a.total), porVendedora: n(porVendedora), porSede: n(porSede), productos: n(productos) }
  })

  // ---------- Inventario valorizado ----------
  // Inventario en CANTIDADES (no en soles): por sede y por producto
  app.get('/reportes/inventario', { onRequest: SOLO_ADMIN }, async (req) => {
    const ids = await alcance(req, req.query.botica)
    const filas = await many(
      `SELECT b.id, b.nombre,
              COALESCE(sum(l.cantidad) FILTER (WHERE l.vencimiento > current_date),0)::int AS unidades,
              count(DISTINCT l.producto_id) FILTER (WHERE l.vencimiento > current_date)::int AS productos,
              COALESCE(sum(l.cantidad) FILTER (WHERE l.vencimiento > current_date AND l.vencimiento <= current_date + 30),0)::int AS por_vencer,
              COALESCE(sum(l.cantidad) FILTER (WHERE l.vencimiento <= current_date),0)::int AS vencidas
         FROM boticas b LEFT JOIN lotes l ON l.botica_id = b.id AND l.cantidad > 0
        WHERE b.id = ANY($1) GROUP BY b.id ORDER BY b.id`,
      [ids],
    )
    const enTransito = await one(
      `SELECT COALESCE(sum(i.unidades_enviadas),0)::int AS unidades FROM traslado_items i JOIN traslados t ON t.id = i.traslado_id
        WHERE t.estado = 'en_transito' AND (t.origen_id = ANY($1) OR t.destino_id = ANY($1))`,
      [ids],
    )
    const stock = await calcularStock(ids)
    const bajoEn = (bid) => stock.filter((s) => s.porBotica.find((x) => x.boticaId === bid).stock < s.producto.stockMinimo).length
    const sinStockEn = (bid) => stock.filter((s) => s.porBotica.find((x) => x.boticaId === bid).stock === 0).length
    return {
      sedes: filas.map((f) => ({
        id: f.id, nombre: f.nombre, unidades: f.unidades, productos: f.productos, porVencer30: f.por_vencer, vencidas: f.vencidas,
        stockBajo: bajoEn(f.id), sinStock: sinStockEn(f.id),
      })),
      enTransito: enTransito.unidades,
      productos: stock.map((s) => ({
        id: s.producto.id, nombre: s.producto.nombre, concentracion: s.producto.concentracion,
        unidadesPorBlister: s.producto.unidadesPorBlister, blistersPorCaja: s.producto.blistersPorCaja,
        stockMinimo: s.producto.stockMinimo, total: s.stock, porSede: s.porBotica, bajo: s.bajo,
      })),
    }
  })

  // ---------- Libro de ingresos y egresos ----------
  app.get('/contabilidad/libro', { onRequest: SOLO_ADMIN }, async (req) => {
    const todas = !req.query.botica || req.query.botica === 'todas'
    const ids = await alcance(req, req.query.botica)
    const { desde, hasta } = rango(req.query)
    const cond = todas ? '(l.botica_id = ANY($1) OR l.botica_id IS NULL)' : 'l.botica_id = ANY($1)'
    const filas = await many(
      `SELECT l.id, l.fecha, l.tipo, l.categoria, l.descripcion, l.monto, l.medio_pago, b.nombre AS botica, u.nombre AS usuario
         FROM libro_contable l LEFT JOIN boticas b ON b.id = l.botica_id LEFT JOIN usuarios u ON u.id = l.usuario_id
        WHERE ${cond} AND l.fecha::date BETWEEN $2 AND $3 ORDER BY l.fecha DESC, l.id DESC LIMIT 2000`,
      [ids, desde, hasta],
    )
    const ingresos = r2(filas.filter((f) => f.tipo === 'ingreso').reduce((s, f) => s + f.monto, 0))
    const egresos = r2(filas.filter((f) => f.tipo === 'egreso').reduce((s, f) => s + f.monto, 0))
    return {
      desde, hasta, ingresos, egresos, saldo: r2(ingresos - egresos),
      movimientos: filas.map((f) => ({ id: f.id, fecha: f.fecha, tipo: f.tipo, categoria: f.categoria, descripcion: f.descripcion, monto: f.monto, medioPago: f.medio_pago, botica: f.botica ?? 'General', usuario: f.usuario })),
    }
  })

  // ---------- Gastos del negocio ----------
  app.get('/gastos', { onRequest: SOLO_ADMIN }, async (req) => {
    const todas = !req.query.botica || req.query.botica === 'todas'
    const ids = await alcance(req, req.query.botica)
    const { desde, hasta } = rango(req.query)
    const filas = await many(
      `SELECT g.*, b.nombre AS botica, u.nombre AS usuario FROM gastos g LEFT JOIN boticas b ON b.id = g.botica_id JOIN usuarios u ON u.id = g.usuario_id
        WHERE ${filtroGastos(todas)} AND g.fecha BETWEEN $2 AND $3 ORDER BY g.fecha DESC, g.id DESC`,
      [ids, desde, hasta],
    )
    return filas.map((g) => ({
      id: g.id, fecha: g.fecha, categoria: g.categoria, descripcion: g.descripcion, monto: g.monto, comprobante: g.comprobante,
      boticaId: g.botica_id, botica: g.botica ?? 'General', usuario: g.usuario, anulado: g.anulado,
    }))
  })

  app.post('/gastos', {
    onRequest: SOLO_ADMIN,
    schema: {
      body: {
        type: 'object', required: ['fecha', 'categoria', 'descripcion', 'monto'],
        properties: {
          boticaId: { type: ['integer', 'null'] },
          fecha: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          categoria: { type: 'string', enum: CATEGORIAS_GASTO },
          descripcion: { type: 'string', minLength: 3, maxLength: 150 },
          monto: { type: 'number', exclusiveMinimum: 0, maximum: 10000000 },
          comprobante: { type: 'string', maxLength: 40 },
        },
      },
    },
  }, async (req) => {
    const b = req.body
    if (b.boticaId != null && !(await one('SELECT 1 FROM boticas WHERE id = $1', [b.boticaId]))) throw fallo('Sede inválida')
    const { hoy } = await one('SELECT current_date::text AS hoy')
    if (b.fecha > hoy) throw fallo('La fecha del gasto no puede ser futura')
    return tx(async (t) => {
      const g = await t.one(
        `INSERT INTO gastos (botica_id, fecha, categoria, descripcion, monto, comprobante, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [b.boticaId ?? null, b.fecha, b.categoria, b.descripcion.trim(), r2(b.monto), (b.comprobante ?? '').trim() || null, req.user.id],
      )
      await asiento(t, { botica: b.boticaId ?? null, tipo: 'egreso', categoria: 'gasto', descripcion: `${b.categoria}: ${b.descripcion.trim()}`, monto: r2(b.monto), refTabla: 'gastos', refId: g.id, usuarioId: req.user.id, fecha: b.fecha + 'T12:00:00-05:00' })
      await auditar(req, 'GASTO_REGISTRAR', { entidad: 'gasto', entidadId: g.id, detalle: b }, t)
      return { id: g.id }
    })
  })

  app.post('/gastos/:id/anular', {
    onRequest: SOLO_ADMIN,
    schema: { body: { type: 'object', required: ['motivo'], properties: { motivo: { type: 'string', minLength: 5, maxLength: 200 } } } },
  }, async (req) => {
    return tx(async (t) => {
      const g = await t.one('SELECT * FROM gastos WHERE id = $1 FOR UPDATE', [Number(req.params.id)])
      if (!g) throw fallo('Gasto no encontrado', 404)
      if (g.anulado) throw fallo('El gasto ya está anulado')
      await t.q('UPDATE gastos SET anulado = true WHERE id = $1', [g.id])
      await asiento(t, { botica: g.botica_id, tipo: 'ingreso', categoria: 'anulacion_gasto', descripcion: `Anulación de gasto: ${g.descripcion} (${req.body.motivo.trim()})`, monto: g.monto, refTabla: 'gastos', refId: g.id, usuarioId: req.user.id })
      await auditar(req, 'GASTO_ANULAR', { entidad: 'gasto', entidadId: g.id, detalle: { descripcion: g.descripcion, monto: g.monto, motivo: req.body.motivo.trim() } }, t)
      return { ok: true }
    })
  })
}

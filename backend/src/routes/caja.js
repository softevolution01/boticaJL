// Caja (turno): apertura, egresos, cierre ciego y cuadre
import { many, one, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { alcance, NEGOCIO, SOLO_VENDEDORA } from '../auth.js'
import { asiento } from '../inventario.js'
import { fallo, grupoMedio, MEDIOS, r2, rango } from '../util.js'

/** Resume varias cajas con 3 consultas (no una por caja) */
export async function resumirCajas(cajas, db = { many }) {
  if (!cajas.length) return []
  const ids = cajas.map((c) => c.id)
  const ventas = await db.many(
    `SELECT caja_id, medio_pago, count(*)::int AS n, sum(total) AS total, sum(descuento_items + descuento_global) AS descuentos
       FROM ventas WHERE caja_id = ANY($1) AND NOT anulada GROUP BY caja_id, medio_pago`,
    [ids],
  )
  const anuladas = await db.many(`SELECT caja_id, count(*)::int AS n FROM ventas WHERE caja_id = ANY($1) AND anulada GROUP BY caja_id`, [ids])
  const egresos = await db.many(`SELECT caja_id, sum(monto) AS total FROM egresos_caja WHERE caja_id = ANY($1) GROUP BY caja_id`, [ids])
  return cajas.map((c) => {
    const porMedio = Object.fromEntries(MEDIOS.map((m) => [m, 0]))
    let numVentas = 0
    let totalDescuentos = 0
    for (const v of ventas.filter((x) => x.caja_id === c.id)) {
      const m = grupoMedio(v.medio_pago)
      porMedio[m] = r2((porMedio[m] ?? 0) + v.total)
      numVentas += v.n
      totalDescuentos += v.descuentos
    }
    const totalVentas = r2(Object.values(porMedio).reduce((s, x) => s + x, 0))
    const totalEgresos = r2(egresos.find((e) => e.caja_id === c.id)?.total ?? 0)
    const efectivoEsperado = c.efectivo_esperado ?? r2(c.monto_inicial + porMedio.efectivo - totalEgresos)
    return {
      caja: {
        id: c.id, boticaId: c.botica_id, usuarioId: c.usuario_id, apertura: c.apertura, cierre: c.cierre,
        montoInicial: c.monto_inicial, efectivoContado: c.efectivo_contado, estado: c.estado,
      },
      boticaNombre: c.botica_nombre,
      usuarioNombre: c.usuario_nombre,
      porMedio,
      numVentas,
      numAnuladas: anuladas.find((a) => a.caja_id === c.id)?.n ?? 0,
      totalVentas,
      totalDescuentos: r2(totalDescuentos),
      totalEgresos,
      efectivoEsperado,
      diferencia: c.efectivo_contado == null ? null : r2(c.efectivo_contado - efectivoEsperado),
    }
  })
}

const SELECT_CAJA = `SELECT c.*, b.nombre AS botica_nombre, u.nombre AS usuario_nombre
                       FROM cajas c JOIN boticas b ON b.id = c.botica_id JOIN usuarios u ON u.id = c.usuario_id`

export const cajaAbierta = (boticaId, db = { one }) => db.one(`${SELECT_CAJA} WHERE c.botica_id = $1 AND c.estado = 'abierta'`, [boticaId])

/** La vendedora no ve el efectivo esperado mientras la caja está abierta (cierre ciego) */
function ocultarEsperado(r) {
  return { ...r, efectivoEsperado: null }
}

export default async function cajaRoutes(app) {
  app.get('/caja/mia', { onRequest: SOLO_VENDEDORA }, async (req) => {
    const c = await cajaAbierta(req.user.boticaId)
    if (!c) return null
    return ocultarEsperado((await resumirCajas([c]))[0])
  })

  app.post('/caja/abrir', {
    onRequest: SOLO_VENDEDORA,
    schema: { body: { type: 'object', required: ['montoInicial'], properties: { montoInicial: { type: 'number', minimum: 0, maximum: 100000 } } } },
  }, async (req) => {
    const u = req.user
    const c = await tx(async (t) => {
      const r = await t.one('INSERT INTO cajas (botica_id, usuario_id, monto_inicial) VALUES ($1,$2,$3) RETURNING id', [u.boticaId, u.id, r2(req.body.montoInicial)])
      await auditar(req, 'CAJA_ABRIR', { entidad: 'caja', entidadId: r.id, detalle: { montoInicial: r2(req.body.montoInicial) } }, t)
      return r
    })
    return ocultarEsperado((await resumirCajas([await one(`${SELECT_CAJA} WHERE c.id = $1`, [c.id])]))[0])
  })

  app.post('/caja/egresos', {
    onRequest: SOLO_VENDEDORA,
    schema: { body: { type: 'object', required: ['concepto', 'monto'], properties: { concepto: { type: 'string', minLength: 3, maxLength: 120 }, monto: { type: 'number', exclusiveMinimum: 0, maximum: 100000 } } } },
  }, async (req) => {
    const u = req.user
    await tx(async (t) => {
      const c = await t.one(`SELECT id FROM cajas WHERE botica_id = $1 AND estado = 'abierta' FOR UPDATE`, [u.boticaId])
      if (!c) throw fallo('No hay caja abierta')
      const monto = r2(req.body.monto)
      const e = await t.one('INSERT INTO egresos_caja (caja_id, usuario_id, concepto, monto) VALUES ($1,$2,$3,$4) RETURNING id', [c.id, u.id, req.body.concepto.trim(), monto])
      await asiento(t, { botica: u.boticaId, tipo: 'egreso', categoria: 'egreso_caja', descripcion: req.body.concepto.trim(), monto, medio: 'efectivo', refTabla: 'egresos_caja', refId: e.id, usuarioId: u.id })
      await auditar(req, 'CAJA_EGRESO', { entidad: 'caja', entidadId: c.id, detalle: { concepto: req.body.concepto.trim(), monto } }, t)
    })
    return ocultarEsperado((await resumirCajas([await cajaAbierta(u.boticaId)]))[0])
  })

  /** Cierre ciego: la vendedora declara lo contado sin ver lo esperado */
  app.post('/caja/cerrar', {
    onRequest: SOLO_VENDEDORA,
    schema: { body: { type: 'object', required: ['efectivoContado'], properties: { efectivoContado: { type: 'number', minimum: 0, maximum: 1000000 } } } },
  }, async (req) => {
    const u = req.user
    const id = await tx(async (t) => {
      const c = await t.one(`${SELECT_CAJA} WHERE c.botica_id = $1 AND c.estado = 'abierta' FOR UPDATE OF c`, [u.boticaId])
      if (!c) throw fallo('No hay caja abierta')
      const [r] = await resumirCajas([c], t)
      const contado = r2(req.body.efectivoContado)
      await t.q(
        `UPDATE cajas SET estado = 'cerrada', cierre = now(), efectivo_contado = $2, efectivo_esperado = $3 WHERE id = $1`,
        [c.id, contado, r.efectivoEsperado],
      )
      await auditar(req, 'CAJA_CERRAR', {
        entidad: 'caja', entidadId: c.id,
        detalle: { totalVentas: r.totalVentas, efectivoEsperado: r.efectivoEsperado, efectivoContado: contado, diferencia: r2(contado - r.efectivoEsperado) },
      }, t)
      return c.id
    })
    return (await resumirCajas([await one(`${SELECT_CAJA} WHERE c.id = $1`, [id])]))[0]
  })

  app.get('/cajas', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req, req.query.botica)
    const propias = req.user.rol === 'vendedora'
    // Por fechas (desde/hasta, día de apertura) o, si no se indican, los últimos N días
    const conFechas = req.query.desde || req.query.hasta
    const { desde, hasta } = conFechas ? rango(req.query) : {}
    const dias = Math.min(Number(req.query.dias) || 31, 366)
    const cajas = await many(
      `${SELECT_CAJA} WHERE c.botica_id = ANY($1) AND ($3::int IS NULL OR c.usuario_id = $3)
         AND ${conFechas ? 'c.apertura::date BETWEEN $2::date AND $4::date' : 'c.apertura >= current_date - $2::int'}
        ORDER BY c.apertura DESC LIMIT 500`,
      conFechas ? [ids, desde, propias ? req.user.id : null, hasta] : [ids, dias, propias ? req.user.id : null],
    )
    const r = await resumirCajas(cajas)
    return propias ? r.map((x) => (x.caja.estado === 'abierta' ? ocultarEsperado(x) : x)) : r
  })

  app.get('/cajas/:id', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    const c = await one(`${SELECT_CAJA} WHERE c.id = $1`, [Number(req.params.id)])
    if (!c || !ids.includes(c.botica_id) || (req.user.rol === 'vendedora' && c.usuario_id !== req.user.id)) throw fallo('Caja no encontrada', 404)
    let [resumen] = await resumirCajas([c])
    if (req.user.rol === 'vendedora' && c.estado === 'abierta') resumen = ocultarEsperado(resumen)
    const ventas = await many(
      `SELECT v.*, (SELECT string_agg(vi.cantidad || ' ' || CASE vi.presentacion WHEN 'unidad' THEN 'und' WHEN 'blister' THEN 'blíst.' ELSE 'caja' END || ' ' || p.nombre, ', ' ORDER BY vi.id)
                      FROM venta_items vi JOIN productos p ON p.id = vi.producto_id WHERE vi.venta_id = v.id) AS detalle
         FROM ventas v WHERE v.caja_id = $1 ORDER BY v.fecha DESC`,
      [c.id],
    )
    const egresos = await many('SELECT id, fecha, concepto, monto FROM egresos_caja WHERE caja_id = $1 ORDER BY fecha', [c.id])
    return {
      resumen,
      ventas: ventas.map((v) => ({
        id: v.id, numero: v.numero, fecha: v.fecha, total: v.total, medioPago: grupoMedio(v.medio_pago), anulada: v.anulada,
        motivoAnulacion: v.motivo_anulacion, descuento: r2(v.descuento_items + v.descuento_global), bruto: v.bruto, detalle: v.detalle ?? '',
      })),
      egresos,
    }
  })
}

// Reglas de stock compartidas (ventas, traslados, mermas). Siempre dentro de una transacción.
import { fallo } from './util.js'

/**
 * FEFO: descuenta primero del lote que vence antes; nunca de lotes vencidos.
 * Bloquea los lotes (FOR UPDATE) para que dos ventas simultáneas no vendan la misma unidad.
 * Deja un movimiento de kardex por cada lote tocado.
 */
export async function descontarFEFO(t, { productoId, boticaId, unidades, tipo, usuarioId, referencia, refTabla, refId, nombre }) {
  const lotes = await t.many(
    `SELECT id, numero, vencimiento, cantidad, costo_unidad FROM lotes
      WHERE producto_id = $1 AND botica_id = $2 AND cantidad > 0 AND vencimiento > current_date
      ORDER BY vencimiento, id FOR UPDATE`,
    [productoId, boticaId],
  )
  const disponible = lotes.reduce((s, l) => s + l.cantidad, 0)
  if (disponible < unidades) throw fallo(`Stock insuficiente de ${nombre ?? 'un producto'}: hay ${disponible} und vendibles`, 409)
  let pendiente = unidades
  const usados = []
  for (const l of lotes) {
    if (pendiente === 0) break
    const toma = Math.min(l.cantidad, pendiente)
    pendiente -= toma
    await t.q('UPDATE lotes SET cantidad = cantidad - $2 WHERE id = $1', [l.id, toma])
    await t.q(
      `INSERT INTO movimientos (producto_id, botica_id, lote_id, tipo, cantidad, costo_unidad, usuario_id, referencia, ref_tabla, ref_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [productoId, boticaId, l.id, tipo, -toma, l.costo_unidad, usuarioId, referencia, refTabla, refId],
    )
    usados.push({ loteId: l.id, numero: l.numero, vencimiento: l.vencimiento, costoUnidad: l.costo_unidad, unidades: toma })
  }
  return usados
}

/** Suma unidades a un lote (lo crea si no existe en esa sede) y registra el movimiento. */
export async function ingresarLote(t, { productoId, boticaId, numero, vencimiento, costoUnidad, unidades, tipo, usuarioId, referencia, refTabla, refId }) {
  const l = await t.one(
    `INSERT INTO lotes (producto_id, botica_id, numero, vencimiento, cantidad, costo_unidad)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (producto_id, botica_id, numero)
     DO UPDATE SET cantidad = lotes.cantidad + EXCLUDED.cantidad,
                   costo_unidad = COALESCE(EXCLUDED.costo_unidad, lotes.costo_unidad)
     RETURNING id, costo_unidad`,
    [productoId, boticaId, numero, vencimiento, unidades, costoUnidad],
  )
  await t.q(
    `INSERT INTO movimientos (producto_id, botica_id, lote_id, tipo, cantidad, costo_unidad, usuario_id, referencia, ref_tabla, ref_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [productoId, boticaId, l.id, tipo, unidades, l.costo_unidad, usuarioId, referencia, refTabla, refId],
  )
  return l.id
}

/** Devuelve unidades a un lote existente (anulación de venta, traslado rechazado/anulado). */
export async function devolverALote(t, { loteId, unidades, tipo, usuarioId, referencia, refTabla, refId }) {
  const l = await t.one('UPDATE lotes SET cantidad = cantidad + $2 WHERE id = $1 RETURNING producto_id, botica_id, costo_unidad', [loteId, unidades])
  await t.q(
    `INSERT INTO movimientos (producto_id, botica_id, lote_id, tipo, cantidad, costo_unidad, usuario_id, referencia, ref_tabla, ref_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [l.producto_id, l.botica_id, loteId, tipo, unidades, l.costo_unidad, usuarioId, referencia, refTabla, refId],
  )
}

/** Asiento en el libro de ingresos y egresos */
export async function asiento(t, { botica, tipo, categoria, descripcion, monto, medio = null, refTabla, refId, usuarioId, fecha = null }) {
  await t.q(
    `INSERT INTO libro_contable (fecha, botica_id, tipo, categoria, descripcion, monto, medio_pago, ref_tabla, ref_id, usuario_id)
     VALUES (COALESCE($1, now()), $2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [fecha, botica, tipo, categoria, descripcion, monto, medio, refTabla, refId, usuarioId],
  )
}

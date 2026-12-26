-- =====================================================================
--  Stock de PRUEBA (opcional). Carga 2 lotes por producto en cada sede activa.
--  Úselo solo para probar; en producción el stock entra por "Ingresar mercadería".
--  Se puede ejecutar una sola vez (no hace nada si ya hay lotes).
-- =====================================================================
DO $$
DECLARE
  adm int := (SELECT id FROM usuarios WHERE rol = 'admin' ORDER BY id LIMIT 1);
BEGIN
  IF EXISTS (SELECT 1 FROM lotes) THEN
    RAISE NOTICE 'Ya hay lotes: no se cargan datos de prueba';
    RETURN;
  END IF;

  INSERT INTO lotes (producto_id, botica_id, numero, vencimiento, cantidad, costo_unidad)
  SELECT p.id, b.id, 'L' || p.id || b.id || n.k,
         (date_trunc('month', current_date) + ((CASE n.k WHEN 1 THEN 2 ELSE 14 END) + (p.id % 6)) * interval '1 month' - interval '1 day')::date,
         GREATEST(p.stock_minimo, 20) * (CASE n.k WHEN 1 THEN 1 ELSE 2 END) + (p.id * 7 % 50),
         p.costo_unidad
    FROM productos p CROSS JOIN boticas b CROSS JOIN (VALUES (1), (2)) AS n(k)
   WHERE p.activo AND b.activa;

  INSERT INTO movimientos (producto_id, botica_id, lote_id, tipo, cantidad, costo_unidad, usuario_id, referencia, ref_tabla)
  SELECT producto_id, botica_id, id, 'compra', cantidad, costo_unidad, adm, 'Stock inicial (datos de prueba)', 'carga_inicial'
    FROM lotes;
END $$;

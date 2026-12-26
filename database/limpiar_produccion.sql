-- =====================================================================
--  LIMPIAR LA BASE ANTES DE EMPEZAR A TRABAJAR DE VERDAD
--  Borra TODO lo de prueba: productos, stock (lotes y vencimientos), ingresos de
--  mercadería, ventas, cajas, traslados, comprobantes, gastos, libro contable y auditoría.
--  Los números de ticket, traslado y boleta vuelven a empezar desde 1.
--
--  SE CONSERVA: usuarios y sus claves, sedes, licencia y configuración del negocio.
--
--  ¡NO SE PUEDE DESHACER! Ejecútelo una sola vez, antes del primer ingreso de mercadería.
-- =====================================================================
BEGIN;

TRUNCATE TABLE
  venta_item_lotes, venta_items, comprobantes, ventas,
  egresos_caja, cajas,
  compra_items, compras,
  traslado_item_lotes, traslado_items, traslados,
  movimientos, gastos, libro_contable, auditoria,
  lotes, productos
RESTART IDENTITY CASCADE;

-- Numeración desde cero (se conserva la marca que evita recargar el catálogo de ejemplo)
DELETE FROM correlativos WHERE clave <> 'CATALOGO_BASE';
INSERT INTO correlativos (clave, ultimo) VALUES ('CATALOGO_BASE', 1) ON CONFLICT (clave) DO NOTHING;

COMMIT;

-- Comprobación: todo en 0 salvo usuarios y sedes
SELECT 'productos' AS tabla, count(*) FROM productos
UNION ALL SELECT 'lotes (stock)', count(*) FROM lotes
UNION ALL SELECT 'ventas', count(*) FROM ventas
UNION ALL SELECT 'cajas', count(*) FROM cajas
UNION ALL SELECT 'traslados', count(*) FROM traslados
UNION ALL SELECT 'auditoria', count(*) FROM auditoria
UNION ALL SELECT 'usuarios (se conservan)', count(*) FROM usuarios
UNION ALL SELECT 'sedes (se conservan)', count(*) FROM boticas;

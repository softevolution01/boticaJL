# Plan: Sistema de gestión para boticas (2 locales) — Demo + Roadmap

## Contexto
La dueña de 2 boticas en Perú quiere controlar desde su celular, sobre todo, el **cuadre de caja** y el **stock** de ambos locales. Cada botica tiene trabajadoras que necesitan su propio usuario. Mañana hay que presentarle una **demo visual (solo frontend con datos falsos)** para que vea cómo sería. Después se construye el sistema real: React (Vercel gratis) + Node.js (Railway) + PostgreSQL (Railway), priorizando seguridad, rapidez, bajo consumo y fácil mantenimiento.

La carpeta del proyecto `e:\Negocios\SOFTEVOLUTION\BOTICA` está vacía: se parte desde cero.

---

## 1. El negocio de una botica, explicado (para entender qué construimos)

| Concepto | Qué es | Por qué importa en el sistema |
|---|---|---|
| **Producto** | El medicamento en sí: nombre comercial, principio activo (DCI), concentración, forma (tableta, jarabe), laboratorio. | Se busca por nombre o principio activo (el cliente pide "paracetamol", no "Panadol"). |
| **Presentación / unidad** | Una caja trae blísteres y cada blíster tabletas. En Perú se vende mucho **por unidad o por blíster**. | Un producto tiene varios precios: caja, blíster, unidad. El stock se guarda en la unidad mínima (tabletas). |
| **Lote** | Grupo de unidades fabricado junto. Tiene **número de lote** y **fecha de vencimiento**. Un mismo producto puede tener 3 lotes distintos en estante. | El stock NO es solo "50 cajas de Amoxicilina", es "20 del lote A (vence 03/2027) + 30 del lote B (vence 11/2027)". |
| **FEFO** | *First Expired, First Out*: se vende primero lo que vence antes. | Al vender, el sistema descuenta automáticamente del lote más próximo a vencer. |
| **Vencimientos** | Producto vencido no se puede vender (multa DIGEMID) y es pérdida directa. | Alertas: vence en 30/60/90 días → la dueña puede rematar, devolver al proveedor o trasladar al otro local. |
| **Registro sanitario** | Código que DIGEMID asigna a cada medicamento autorizado. | Se guarda en la ficha del producto (lo piden en inspecciones). |
| **Receta / controlados** | Algunos medicamentos requieren receta médica; psicotrópicos/estupefacientes tienen libro de control especial. | Marcar producto como "requiere receta" y avisar al vender. Controlados: fase posterior. |
| **Kardex** | Historial de cada entrada y salida de un producto (compra, venta, ajuste, traslado, merma). | Es lo que permite saber *por qué* falta stock. Ningún stock se modifica sin dejar movimiento. |
| **Compras / ingreso de mercadería** | Llega factura del distribuidor (droguería) con productos, lotes, vencimientos y costo. | Es donde nacen los lotes. Permite calcular la ganancia real (precio venta − costo). |
| **Traslado entre locales** | Pasar stock de la Botica 1 a la Botica 2. | Muy útil con 2 locales: mover lo que se va a vencer donde más se vende. |
| **Stock mínimo** | Cantidad por debajo de la cual hay que reponer. | Alerta de "productos por agotarse" por local. |
| **Merma / ajuste** | Producto roto, vencido, robado o error de conteo. | Se registra con motivo y usuario (control de pérdidas). |
| **Inventario físico** | Conteo real del estante vs lo que dice el sistema. | Fase posterior: conteo desde el celular. |
| **Caja (turno)** | Apertura con monto inicial (sencillo) → ventas → gastos/egresos → cierre. | Es el corazón del pedido de la dueña. |
| **Cuadre de caja** | Al cerrar: *efectivo esperado* = inicial + ventas en efectivo − egresos. La trabajadora cuenta el *efectivo real*. Diferencia = sobrante/faltante. | Se separa por medio de pago: **efectivo, Yape, Plin, tarjeta, transferencia**. La dueña ve en el celular cada cierre y sus diferencias. |
| **Comprobantes SUNAT** | Boleta / factura electrónica, ticket. | **Fase posterior** (vía un OSE/PSE como Nubefact). En la demo solo "ticket de venta". |
| **Anulación / devolución** | Revertir una venta. | Solo con permiso; devuelve stock al lote y queda auditada (fuente común de fraude interno). |

---

## 2. Roles y usuarios

- **Dueña (Administradora):** ve las 2 boticas, dashboard consolidado, todos los cierres de caja, stock, vencimientos, usuarios, precios, reportes.
- **Trabajadora (Vendedora/Cajera):** asignada a **una** botica. Abre/cierra su caja, vende, consulta stock de su local, registra egresos. No ve costos ni ganancias, no edita precios, no anula sin autorización.
- (Opcional luego) **Encargada de local:** como trabajadora + recibir compras y hacer ajustes de su local.

---

## 3. Demo de mañana (lo que se construye ahora)

**Enfoque:** React con datos falsos, pero organizado para que mañana mismo se reemplacen los datos falsos por la API real sin rehacer pantallas.

### Stack de la demo
- **Vite + React + TypeScript** (rápido de compilar, liviano).
- **Tailwind CSS** — diseño *mobile-first* (se presenta desde el celular).
- **React Router** para navegación; **Recharts** para gráficos del dashboard.
- **Capa `services/`** con funciones tipo `getCierresCaja()`, `getStock(boticaId)` que hoy leen de `mock/*.ts` y mañana harán `fetch` a la API. Las pantallas nunca importan los mocks directamente.
- Instalable como **PWA** (icono en el celular, se ve como app) — `vite-plugin-pwa`, opcional si sobra tiempo.
- Deploy en **Vercel** (gratis) para que la dueña abra el link desde su teléfono.

### Estructura
```
BOTICA/
  frontend/
    src/
      mock/          # productos, lotes, boticas, usuarios, ventas, cajas (datos realistas peruanos)
      services/      # api falsa con la misma firma que tendrá la real
      context/       # AuthContext (usuario logueado, rol, botica)
      components/    # BottomNav, Card, KPI, Badge de vencimiento, BoticaSelector
      pages/
        Login.tsx
        admin/  Dashboard.tsx, CuadreCaja.tsx, CierreDetalle.tsx, Stock.tsx,
                ProductoDetalle.tsx (lotes + kardex), Vencimientos.tsx, Usuarios.tsx
        vendedora/ AbrirCaja.tsx, Venta.tsx (POS), CerrarCaja.tsx
  backend/           # (fase 1, después de la demo)
```

### Pantallas (prioridad en orden)
1. **Login** con 3 usuarios de prueba: dueña, trabajadora Botica 1, trabajadora Botica 2 → muestra que cada rol ve cosas distintas.
2. **Dashboard dueña:** selector "Todas / Botica 1 / Botica 2"; ventas de hoy, por medio de pago, cajas abiertas/cerradas, alertas (stock bajo, por vencer), gráfico de ventas 7 días.
3. **Cuadre de caja (dueña):** lista de cierres por día y local; detalle: monto inicial, ventas por medio de pago, egresos, esperado vs contado, **diferencia en rojo/verde**, trabajadora y hora.
4. **Stock:** buscador por nombre/principio activo, stock por local, badge de stock bajo; detalle de producto con **lotes y vencimientos** y kardex.
5. **Vencimientos:** semáforo 30/60/90 días por local.
6. **Flujo trabajadora:** abrir caja → venta rápida (buscar, elegir caja/blíster/unidad, medio de pago, descuenta FEFO en el mock) → cerrar caja con conteo de efectivo.
7. **Usuarios** (solo vista): lista de trabajadoras por local, activar/desactivar.

### Orden de trabajo para hoy
1. Scaffold Vite + Tailwind + Router (≈30 min)
2. Mocks realistas (≈20 productos con lotes, 2 boticas, 7 días de ventas y cierres con alguna diferencia) + services
3. Login + layout móvil con barra inferior
4. Dashboard y Cuadre de caja (lo que más le importa)
5. Stock + lotes + vencimientos
6. Flujo trabajadora (POS y cierre)
7. Deploy Vercel y prueba en celular real

---

## 4. Sistema real (después de que la dueña apruebe)

### Arquitectura
- **Frontend:** el mismo de la demo, en Vercel.
- **Backend:** **Node.js + Fastify + TypeScript** en Railway — más rápido y con menos RAM que Express, validación de esquemas incorporada (~60–90 MB en reposo, muy por debajo de Spring Boot).
- **ORM:** **Drizzle** (liviano, sin motor binario extra, consultas tipadas) + migraciones versionadas.
- **BD:** PostgreSQL en Railway, con backups automáticos.
- **Proxy:** usar *rewrites* de Vercel (`/api/*` → Railway) para que front y API compartan dominio → cookies seguras sin problemas de CORS.

### Modelo de datos (núcleo)
`boticas`, `usuarios` (rol, botica_id, activo), `productos` (DCI, laboratorio, registro_sanitario, requiere_receta, unidades_por_blister, blisters_por_caja), `precios` (por botica y presentación), `lotes` (producto, botica, n° lote, vencimiento, costo, cantidad), `movimientos_stock` (kardex: tipo, lote, cantidad, usuario, referencia), `cajas` (turno: apertura, cierre, monto_inicial, efectivo_contado, diferencia), `ventas` + `venta_detalle` (con lote descontado), `pagos` (medio de pago), `egresos_caja`, `compras` + `compra_detalle`, `traslados`, `auditoria`.

**Regla clave:** venta, descuento de lote y movimiento de kardex se graban en **una sola transacción** (si algo falla, no se guarda nada). Stock nunca negativo (constraint en BD).

### Seguridad
- Contraseñas con **argon2** (o bcrypt); política mínima y cambio obligatorio al primer ingreso.
- Sesión: **access token corto (15 min) + refresh token en cookie `httpOnly`, `Secure`, `SameSite=Strict`**, rotación y revocación (desactivar trabajadora = cierra su sesión).
- **Autorización en el backend**, no solo en el front: cada consulta filtra por `botica_id` del usuario; la trabajadora no puede pedir datos del otro local ni aunque modifique la petición.
- Validación de toda entrada (esquemas Fastify/Zod); ORM con consultas parametrizadas (evita SQL injection); React escapa HTML (evita XSS).
- `@fastify/helmet`, `@fastify/rate-limit` (sobre todo en login: bloqueo tras intentos fallidos), CORS restringido al dominio propio.
- Secretos en variables de entorno de Railway, nunca en el repo. HTTPS siempre (Railway/Vercel lo dan).
- **Auditoría:** anulaciones, ajustes de stock, cambios de precio y cierres quedan registrados con usuario, fecha e IP.
- Dependencias revisadas con `npm audit` / Dependabot.

### Roadmap
- **Fase 1 (≈2–3 semanas):** auth + roles, productos, lotes, compras, ventas POS con FEFO, caja y cuadre, dashboard, alertas.
- **Fase 2:** traslados entre locales, ajustes/mermas, inventario físico, reportes (ganancia, más vendidos, por trabajadora), exportar a Excel/PDF.
- **Fase 3:** boleta/factura electrónica SUNAT (vía Nubefact u otro PSE), lector de código de barras, control de recetas/controlados, notificaciones push a la dueña al cerrar caja.

---

## 5. Verificación de la demo
- `npm run dev` en `frontend/` y revisar en modo móvil del navegador (375 px de ancho).
- Probar los 3 usuarios: la trabajadora de Botica 1 no ve datos de Botica 2 ni el dashboard de la dueña.
- Hacer una venta en el POS y comprobar que baja el stock del lote que vence primero y aparece en el cuadre de caja.
- Cerrar caja con un monto distinto y ver la diferencia reflejada en la vista de la dueña.
- `npm run build` sin errores → deploy a Vercel → abrir el link en un celular real antes de la reunión.

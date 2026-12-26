# Botica — Sistema de ventas, caja, stock, traslados y contabilidad

```
BOTICA/
  database/schema.sql      ← script de tablas para PostgreSQL (Railway)
  database/seed_demo.sql   ← stock de prueba (opcional, solo para probar)
  backend/                 ← API Node.js (Fastify + pg). TODA la lógica vive aquí
  frontend/                ← React + Vite. Solo pantallas: no tiene funciones serverless
```

## Roles

| Rol | Qué hace | Qué NO hace |
|---|---|---|
| **Administradora** (`maria`, jefa) | Inicio; **Reportes** (ventas y descuentos, cuadre de caja, inventario en cantidades, comprobantes, auditoría por fecha y persona); stock de todas las sedes; productos y **cambio de precios**; **enviar y anular traslados** eligiendo la sede de origen (Traslados solo aparece con 2 o más sedes activas); conteo/ajustes; ingreso de mercadería | No vende, no abre caja, no emite comprobantes (no se sabría de qué sede vende) |
| **Vendedora** (`rosa`, `lucia`) | Vender (solo puede dar descuentos, que salen en los reportes de la administradora), su caja (los tickets no se anulan), enviar y recibir traslados, ingreso de mercadería, conteo, bajas, comprobantes | Solo ve su sede. No ve costos ni ganancias, no cambia precios |
| **Soporte** (`soporte`, SOFTEVOLUTION) | Licencia (máx. sedes/vendedoras), crear sedes, editar nombre y dirección, activar/desactivar sedes, crear vendedoras y administradoras, restablecer claves | No ve ventas, caja ni stock |

Claves iniciales (la administradora y las vendedoras **no pueden cambiar su clave**: se la asigna soporte desde Usuarios → Restablecer clave; soporte cambia la suya en el primer ingreso): `maria / Admin2026!`, `rosa / Venta2026!`, `lucia / Venta2026!`, `soporte / Soporte2026!`. **Cámbielas en `database/schema.sql` antes de crear la base de producción.**

## Funciones principales

- **Descuentos**: solo por producto y solo en soles (sin porcentaje ni descuento a toda la venta). El campo aparece solo en cada producto del carrito. El backend valida que no supere el precio de la línea, exige motivo y lo registra en auditoría.
- **Medios de pago**: Efectivo (verde), Yape / Plin (morado; se guarda como `yape`) y Tarjeta (azul). Las ventas antiguas con `plin` o `transferencia` se suman a Yape / Plin y Tarjeta en los reportes.
- **Tickets**: no se anulan (`POST /ventas/:id/anular` responde 403).
- **Traslados** (N sedes): la sede origen registra la **salida** (hora de salida; el stock sale de sus lotes, primero lo que vence antes) → queda **en camino** → la sede destino ve el aviso, cuenta lo que llegó y **confirma el ingreso** (hora de ingreso; los lotes entran con su número, vencimiento y costo). Si llega menos, exige explicación y queda como faltante. El destino puede rechazar y el origen (o la administradora) anular antes de que llegue: el stock vuelve al origen. La administradora también envía traslados eligiendo la sede de origen; la confirmación del ingreso siempre la hace el personal de la sede destino.
- **Contabilidad**: estado de resultados (ventas, descuentos, costo de lo vendido por lote, ganancia bruta, gastos de caja, gastos del negocio, pérdidas por bajas/ajustes/faltantes de traslado, ganancia neta), libro de ingresos y egresos automático, registro de gastos (alquiler, luz, sueldos…), inventario valorizado.
- **Auditoría**: ingresos al sistema, intentos fallidos, ventas, descuentos, anulaciones, cierres de caja, ajustes, bajas, traslados, cambios de precio, usuarios. Con filtro "solo lo que conviene revisar". No se puede borrar.
- Caja con **cierre ciego**, stock por lotes con **FEFO**, vencimientos, kardex, comprobantes (modo simulado hasta conectar el servicio de facturación).

## Probar en local

Requiere Node 20+ y un PostgreSQL (local o el de Railway).

```bash
# 1) Base de datos
cd backend
npm install
cp .env.example .env            # edite DATABASE_URL y JWT_SECRET
DATABASE_URL=postgresql://... npm run db:demo   # tablas + datos iniciales + stock de prueba

# 2) API
npm run dev                     # http://localhost:3000/api/salud

# 3) Pantallas (otra terminal)
cd ../frontend
npm install
npm run dev                     # http://localhost:5173 (usa VITE_API_URL de .env.development)
```

## Publicar

### 1. Railway — base de datos
1. En el proyecto de Railway: **New → Database → PostgreSQL**.
2. Crear las tablas (una sola vez), de cualquiera de estas formas:
   - Postgres → pestaña **Data** → **Query** → pegar todo `database/schema.sql` → ejecutar; o
   - Desde su PC: copie la URL pública (Postgres → **Connect** → *Public Network*) y ejecute
     `cd backend && DATABASE_URL="<url>" npm run db:init`
3. **No** ejecute `seed_demo.sql` en producción (es stock inventado).

### 2. Railway — backend
1. **New → GitHub Repo** → elija el repositorio → en *Settings* ponga **Root Directory: `backend`**. `railway.json` ya define el arranque (`npm start`) y el chequeo de salud (`/api/salud`).
2. En **Variables**:
   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (referencia al servicio Postgres) |
   | `JWT_SECRET` | cadena aleatoria de 48+ caracteres: `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
   | `CORS_ORIGIN` | el dominio de Vercel, p. ej. `https://botica.vercel.app` |
   | `FACTURACION_MODO` | `simulado` |
3. **Settings → Networking → Generate Domain** → anote la URL (p. ej. `https://botica-api.up.railway.app`).

El backend usa un pool de 5 conexiones y no tiene procesos en segundo plano: consume poco (Railway cobra por uso).

### 3. Vercel — frontend
1. **New Project** → importar el repo → **Root Directory: `frontend`** (Vite se detecta solo).
2. **Environment Variables**: `VITE_API_URL` = URL del backend de Railway (sin `/api`).
3. Deploy. El frontend es 100 % estático: no hay carpeta `api/` ni funciones serverless, así que Vercel no cobra por funciones. `vercel.json` solo redirige las rutas a `index.html`.

## Seguridad
- Contraseñas con bcrypt; las claves de administradora y vendedoras solo las asigna soporte; bloqueo de 15 min tras 5 intentos fallidos.
- Sesión JWT de 12 h; en cada petición se vuelve a validar al usuario: desactivarlo o cambiarle la clave corta su sesión al instante.
- Permisos en el servidor: la vendedora queda limitada a su sede aunque manipule la petición.
- Operaciones de stock y dinero en transacciones con bloqueo de filas; la base impide stock negativo y dos cajas abiertas en una sede.
- `helmet`, límite de peticiones, CORS restringido al dominio del frontend.

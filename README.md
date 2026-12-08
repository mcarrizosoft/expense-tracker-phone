# Mis Gastos

Web app personal (Next.js + shadcn/ui + Neon Postgres) para llevar los gastos del mes **sin cargar nada a mano**: el iPhone manda cada movimiento automáticamente mediante **Atajos de iOS**.

- **Apple Pay (Wallet):** cada pago se registra solo (monto + comercio).
- **Mercado Pago / Lemon / Galicia:** al cerrar la app, el iPhone pregunta *¿Qué hiciste?* (pago, transferencia, ingreso o "solo consulté el saldo") y el monto.
- Dashboard mensual con total gastado, ingresos, balance, comparación mensual, gráfico por categoría y por medio de pago.
- Búsqueda, filtros combinados, agrupación diaria y exportación CSV de movimientos.
- Presupuesto mensual total y por categoría, con ritmo comparado contra el mes anterior y tendencia de 6 meses.
- Edición completa de categorías, reglas por comercio y cuentas fijas.
- Reglas por comercio para categorizar automáticamente; lo que llega sin categoría queda "Por revisar".
- Instalable como app en el iPhone (Safari → Compartir → *Agregar a inicio*).

## Puesta en marcha

1. **Base de datos:** creá un proyecto gratis en [Neon](https://console.neon.tech) y copiá el connection string (*pooled*).
2. **Variables:** copiá `.env.example` a `.env.local` y completá los valores.
3. Instalar y preparar la base:

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

4. Levantar en local:

```bash
npm run dev
```

## Deploy en Vercel

1. Subí el repo a GitHub e importalo en [vercel.com/new](https://vercel.com/new).
2. En *Environment Variables* cargá `DATABASE_URL`, `APP_PASSWORD`, `SESSION_SECRET` e `INGEST_TOKEN`.
3. Deploy. Entrá a `https://tu-app.vercel.app`, iniciá sesión y andá a **Ajustes**: ahí tenés la URL del endpoint, el token y la guía paso a paso para crear los Atajos (también en [docs/atajos-ios.md](docs/atajos-ios.md)).

## API para Atajos

```
POST /api/ingest
Authorization: Bearer <INGEST_TOKEN>
Content-Type: application/json

{ "amount": "12.500,00", "type": "expense", "source": "apple_pay", "merchant": "Coto" }
```

| Campo | Valores | Default |
|---|---|---|
| `amount` (obligatorio) | número o texto (`"$ 1.234,56"`, `"12500"`, `"1,234.56"`) | — |
| `type` | `expense`, `transfer_out`, `income`, `transfer_in` | `expense` |
| `source` | `apple_pay`, `mercadopago`, `lemon`, `galicia`, `manual`, `other` | `other` |
| `merchant`, `description` | texto libre | — |
| `category` | nombre exacto de una categoría | regla por comercio |
| `occurredAt` | fecha ISO 8601 | ahora |
| `eventId` | UUID único y estable por evento, recomendado para reintentos seguros | sin deduplicación |

Respuestas: `201` creado · `200` evento ya registrado (`duplicate: true`) · `400` datos inválidos · `401` token incorrecto.

Para evitar duplicados, generá un `eventId` una sola vez al comenzar el evento y reutilizalo en todos los reintentos del mismo envío. Un evento nuevo debe usar un ID distinto.

## Indicador de OpenCode Go

Creá una [clave personal en OpenCode Console](https://opencode.ai/console) y agregala a `.env.local` (este archivo está ignorado por Git):

```bash
OPENCODE_API_KEY="tu-clave"
```

Consultar uso compartido de 5 horas, semana y mes:

```bash
npm run go:usage
```

Dejar el indicador actualizándose en una terminal al costado (cada 60 segundos):

```bash
npm run go:usage -- --watch
```

También admite `--json` y `--interval=30` (entre 30 y 3600 segundos). La clave nunca se imprime ni se guarda en el código.

### Panel lateral del TUI

El plugin `.opencode/plugins/go-usage/tui.tsx` muestra los mismos datos debajo de **Context**, en el panel derecho de OpenCode. Se descubre automáticamente y se actualiza cada 60 segundos usando la clave de `.env.local`. Si no aparece al instalarlo, ejecutá `/reload` en OpenCode.

## Scripts

- `npm test` — pruebas unitarias de importes, fechas, CSV, indicador Go y reparto del cierre
- `npm run go:usage` — uso y renovaciones de OpenCode Go
- `npm run db:generate` — generar migración tras cambiar `src/db/schema.ts`
- `npm run db:migrate` — aplicar migraciones
- `npm run db:seed` — cargar categorías por defecto
- `npm run db:studio` — explorar la base

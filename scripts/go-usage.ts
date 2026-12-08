import { config } from "dotenv"
import { goUsageSchema, renderGoUsage } from "../src/lib/go-usage"

config({ path: [".env.local", ".env"], quiet: true })

const USAGE_URL = "https://opencode.ai/inference/go/v1/usage"
const args = process.argv.slice(2)
const watch = args.includes("--watch")
const json = args.includes("--json")
const help = args.includes("--help") || args.includes("-h")
const intervalArg = args.find((arg) => arg.startsWith("--interval="))
const interval = intervalArg ? Number(intervalArg.split("=")[1]) : 60

if (help) {
  console.log(`Uso de OpenCode Go

npm run go:usage
npm run go:usage -- --watch
npm run go:usage -- --json
npm run go:usage -- --watch --interval=30

Requiere OPENCODE_API_KEY en el entorno o en .env.local.
--interval acepta entre 30 y 3600 segundos (predeterminado: 60).`)
  process.exit(0)
}

if (!Number.isInteger(interval) || interval < 30 || interval > 3600) {
  console.error("--interval debe ser un número entre 30 y 3600 segundos")
  process.exit(1)
}

const token = process.env.OPENCODE_API_KEY
if (!token) {
  console.error("Falta OPENCODE_API_KEY. Agregala en .env.local o en el entorno; no la escribas en el código.")
  process.exit(1)
}

async function showUsage() {
  const response = await fetch(USAGE_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": "expense-tracker-phone-go-usage/1.0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  })
  if (response.status === 401) throw new Error("La clave de OpenCode no es válida")
  if (response.status === 403) throw new Error("La clave no tiene una suscripción activa de OpenCode Go")
  if (!response.ok) throw new Error(`OpenCode respondió HTTP ${response.status}`)

  const data = goUsageSchema.parse(await response.json())
  if (watch) console.clear()
  console.log(json ? JSON.stringify(data, null, 2) : renderGoUsage(data))
  if (watch && !json) console.log(`\nActualizando cada ${interval} s · Ctrl+C para salir`)
}

async function main() {
  do {
    try {
      await showUsage()
    } catch (error) {
      if (!watch) throw error
      console.error(error instanceof Error ? error.message : "No se pudo consultar el uso")
    }
    if (watch) await new Promise((resolve) => setTimeout(resolve, interval * 1000))
  } while (watch)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "No se pudo consultar el uso")
  process.exitCode = 1
})

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createSignal } from "solid-js"
import { Plugin } from "@opencode/plugin/tui"
import { goUsageSchema, relativeReset, type GoUsage } from "../../../src/lib/go-usage"

const USAGE_URL = "https://opencode.ai/inference/go/v1/usage"

function readToken(directory: string) {
  if (process.env.OPENCODE_API_KEY) return process.env.OPENCODE_API_KEY
  try {
    const env = readFileSync(join(directory, ".env.local"), "utf8")
    const raw = env.match(/^\s*OPENCODE_API_KEY\s*=\s*(.+?)\s*$/m)?.[1]
    if (!raw) return undefined
    if (raw.startsWith('"')) return JSON.parse(raw) as string
    if (raw.startsWith("'")) return raw.slice(1, -1)
    return raw.split(/\s+#/)[0].trim()
  } catch {
    return undefined
  }
}

export default Plugin.define({
  id: "go-usage",
  setup(context) {
    const [usage, setUsage] = createSignal<GoUsage>()
    const [message, setMessage] = createSignal("Cargando uso de Go…")
    const directory = (context.location ?? context.data.location.default()).directory
    const token = readToken(directory)
    let refreshing = false
    let disposed = false

    async function refresh() {
      if (refreshing || disposed) return
      if (!token) {
        setMessage("Falta OPENCODE_API_KEY")
        return
      }
      refreshing = true
      try {
        const response = await fetch(USAGE_URL, {
          headers: {
            Authorization: `Bearer ${token}`,
            "User-Agent": "expense-tracker-phone-go-usage/1.0",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        })
        if (response.status === 401) throw new Error("Clave inválida")
        if (response.status === 403) throw new Error("Sin Go activo")
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = goUsageSchema.parse(await response.json())
        if (disposed) return
        setUsage(data)
        setMessage("")
      } catch (error) {
        if (!disposed) setMessage(error instanceof Error ? error.message : "Sin conexión")
      } finally {
        refreshing = false
      }
    }

    void refresh()
    const timer = setInterval(refresh, 60_000)
    const disposeSlot = context.ui.slot({
      append: "sidebar.content",
      render: () => (
        <box flexDirection="column" marginTop={1}>
          <text fg={context.theme.text.base}>OpenCode Go</text>
          {usage() ? (
            <>
              <text>5 h     {usage()!.usage.rolling.percent}% · {usage()!.usage.rolling.status === "ok" ? "disponible" : "límite"}</text>
              <text>Semana  {usage()!.usage.weekly.percent}%</text>
              <text>Mes     {usage()!.usage.monthly.percent}%</text>
              <text>{relativeReset(usage()!.usage.rolling.resetsAt)}</text>
            </>
          ) : (
            <text>{message()}</text>
          )}
        </box>
      ),
    })

    return () => {
      disposed = true
      clearInterval(timer)
      disposeSlot()
    }
  },
})

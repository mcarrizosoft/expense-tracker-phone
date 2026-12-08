import { z } from "zod"

const meterSchema = z.object({
  status: z.enum(["ok", "rate-limited"]),
  percent: z.number().int().min(0).max(100),
  resetsAt: z.iso.datetime(),
})

export const goUsageSchema = z.object({
  usage: z.object({
    rolling: meterSchema,
    weekly: meterSchema,
    monthly: meterSchema,
  }),
})

export type GoUsage = z.infer<typeof goUsageSchema>
export type GoUsageMeter = z.infer<typeof meterSchema>

const resetFormatter = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Argentina/Buenos_Aires",
})

export function relativeReset(iso: string, now = new Date()) {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60000)
  if (minutes === 0) return "renueva ahora"
  const absolute = Math.abs(minutes)
  const hours = Math.floor(absolute / 60)
  const remainingMinutes = absolute % 60
  const duration = hours > 0 ? `${hours} h ${remainingMinutes} min` : `${remainingMinutes} min`
  return minutes > 0 ? `renueva en ${duration}` : `venció hace ${duration}`
}

export function renderGoUsage(data: GoUsage, now = new Date()) {
  const meters = [
    ["5 horas", data.usage.rolling],
    ["Semana", data.usage.weekly],
    ["Mes", data.usage.monthly],
  ] as const
  const lines = meters.map(([label, meter]) => {
    const status = meter.status === "ok" ? "disponible" : "límite alcanzado"
    const reset = resetFormatter.format(new Date(meter.resetsAt))
    return `${label.padEnd(8)} ${String(meter.percent).padStart(3)}% · ${status} · ${reset} (${relativeReset(meter.resetsAt, now)})`
  })
  return ["OpenCode Go · uso compartido", ...lines].join("\n")
}

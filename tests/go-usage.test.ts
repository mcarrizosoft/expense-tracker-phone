import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { goUsageSchema, relativeReset, renderGoUsage } from "../src/lib/go-usage"

const now = new Date("2026-12-07T15:00:00.000Z")
const usage = goUsageSchema.parse({
  usage: {
    rolling: { status: "ok", percent: 73, resetsAt: "2026-12-07T17:30:00.000Z" },
    weekly: { status: "ok", percent: 41, resetsAt: "2026-12-14T00:00:00.000Z" },
    monthly: { status: "rate-limited", percent: 100, resetsAt: "2027-01-01T00:00:00.000Z" },
  },
})

describe("indicador de OpenCode Go", () => {
  it("muestra los tres límites y sus porcentajes", () => {
    const output = renderGoUsage(usage, now)
    assert.match(output, /5 horas\s+73% · disponible/)
    assert.match(output, /Semana\s+41% · disponible/)
    assert.match(output, /Mes\s+100% · límite alcanzado/)
  })

  it("explica el tiempo hasta la renovación", () => {
    assert.equal(relativeReset("2026-12-07T17:30:00.000Z", now), "renueva en 2 h 30 min")
    assert.equal(relativeReset("2026-12-07T14:45:00.000Z", now), "venció hace 15 min")
  })

  it("rechaza respuestas incompletas", () => {
    assert.throws(() => goUsageSchema.parse({ usage: {} }))
  })
})

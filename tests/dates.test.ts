import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { arDate, fromLocalInputValue, isValidMonth, monthRange, shiftMonth, toLocalInputValue } from "../src/lib/dates"

describe("fechas de Argentina", () => {
  it("valida meses", () => {
    assert.equal(isValidMonth("2026-12"), true)
    assert.equal(isValidMonth("2026-13"), false)
    assert.equal(isValidMonth("12-2026"), false)
    assert.equal(isValidMonth(undefined), false)
  })

  it("cambia meses atravesando años", () => {
    assert.equal(shiftMonth("2026-01", -1), "2025-12")
    assert.equal(shiftMonth("2026-12", 1), "2027-01")
  })

  it("usa límites UTC−3 para el rango mensual", () => {
    const range = monthRange("2026-12")
    assert.equal(range.start.toISOString(), "2026-12-01T03:00:00.000Z")
    assert.equal(range.end.toISOString(), "2027-01-01T03:00:00.000Z")
  })

  it("convierte fecha local sin depender de la zona del servidor", () => {
    const date = fromLocalInputValue("2026-12-07T23:30")
    assert.equal(date.toISOString(), "2026-12-08T02:30:00.000Z")
    assert.equal(toLocalInputValue(date), "2026-12-07T23:30")
    assert.equal(arDate(date), "2026-12-07")
  })
})

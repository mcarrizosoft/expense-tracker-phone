import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { canSubtractAmount, closeMonthMath, toCents } from "../src/lib/close-month"

describe("closeMonthMath", () => {
  it("mantiene todo el sobrante cuando no hay asignaciones", () => {
    const result = closeMonthMath(12500.75, [])
    assert.equal(result.allocatedCents, 0)
    assert.equal(result.remainingCents, 1250075)
    assert.equal(result.exceedsClosing, false)
  })

  it("acepta un reparto que consume exactamente el sobrante", () => {
    const result = closeMonthMath(1000, [
      { goalId: 1, amount: 600 },
      { goalId: 2, amount: 400 },
    ])
    assert.equal(result.remainingCents, 0)
    assert.equal(result.exceedsClosing, false)
  })

  it("rechaza un reparto superior por un centavo", () => {
    const result = closeMonthMath(100, [{ goalId: 1, amount: 100.01 }])
    assert.equal(result.remainingCents, -1)
    assert.equal(result.exceedsClosing, true)
  })

  it("evita errores de punto flotante", () => {
    const result = closeMonthMath(0.3, [
      { goalId: 1, amount: 0.1 },
      { goalId: 2, amount: 0.2 },
    ])
    assert.equal(result.remainingCents, 0)
    assert.equal(result.exceedsClosing, false)
  })

  it("convierte importes a centavos enteros", () => {
    assert.equal(toCents(1234.56), 123456)
    assert.equal(toCents(0.1 + 0.2), 30)
  })
})

describe("canSubtractAmount", () => {
  it("permite revertir un aporte que todavía está disponible", () => {
    assert.equal(canSubtractAmount(150, 100), true)
    assert.equal(canSubtractAmount(100, 100), true)
  })

  it("bloquea la reapertura si el aporte ya fue retirado", () => {
    assert.equal(canSubtractAmount(0, 100), false)
    assert.equal(canSubtractAmount(99.99, 100), false)
  })
})

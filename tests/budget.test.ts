import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { budgetStatus, paceStatus } from "../src/lib/budget"

describe("budgetStatus", () => {
  it("calcula restante y porcentaje", () => {
    const status = budgetStatus(25000, 100000)
    assert.equal(status.percent, 25)
    assert.equal(status.remaining, 75000)
    assert.equal(status.over, false)
  })

  it("detecta presupuesto superado por un centavo", () => {
    const status = budgetStatus(100.01, 100)
    assert.equal(status.over, true)
    assert.equal(status.remaining, -0.01)
  })

  it("evita división por cero", () => {
    assert.equal(budgetStatus(100, 0).percent, 0)
  })
})

describe("paceStatus", () => {
  it("proyecta el gasto del mes completo", () => {
    const status = paceStatus(50000, 45000, 10, 30)
    assert.equal(status.projected, 150000)
    assert.equal(status.change !== null && status.change > 0, true)
    assert.equal(status.projectedOverPrevious, true)
  })

  it("marca un ritmo más de 10% más rápido", () => {
    assert.equal(paceStatus(56000, 50000, 10, 30).faster, true)
    assert.equal(paceStatus(54000, 50000, 10, 30).faster, false)
  })

  it("rechaza fechas inválidas", () => {
    assert.throws(() => paceStatus(100, 100, 0, 30))
  })
})

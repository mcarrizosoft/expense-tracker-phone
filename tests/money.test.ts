import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { formatARS, formatUSD, parseAmount } from "../src/lib/money"

describe("parseAmount", () => {
  it("interpreta formato argentino", () => {
    assert.equal(parseAmount("$ 1.234.567,89"), 1234567.89)
    assert.equal(parseAmount("ARS 12.500"), 12500)
    assert.equal(parseAmount("12500,50"), 12500.5)
  })

  it("interpreta formato con decimales en punto", () => {
    assert.equal(parseAmount("1,234.56"), 1234.56)
    assert.equal(parseAmount("1234.5"), 1234.5)
  })

  it("redondea a dos decimales", () => {
    assert.equal(parseAmount("10,999"), 10999)
    assert.equal(parseAmount(10.129), 10.13)
  })

  it("rechaza valores vacíos, cero o inválidos", () => {
    assert.equal(parseAmount(""), null)
    assert.equal(parseAmount("abc"), null)
    assert.equal(parseAmount("0"), null)
    assert.equal(parseAmount(Number.NaN), null)
  })
})

describe("formatos monetarios", () => {
  it("formatea pesos y dólares para es-AR", () => {
    assert.match(formatARS(1234.5), /1\.234,50/)
    assert.equal(formatUSD(1234.5), "US$ 1.234,50")
  })
})

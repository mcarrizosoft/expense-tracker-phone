import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { makeCsv } from "../src/lib/csv"

describe("makeCsv", () => {
  it("escapa separadores, comillas y saltos de línea", () => {
    const csv = makeCsv(["Comercio", "Nota"], [["Coto; Centro", 'Dijo "hola"\nGracias']])
    assert.match(csv, /"Coto; Centro";"Dijo ""hola""\nGracias"/)
    assert.ok(csv.startsWith("﻿"))
  })

  it("neutraliza fórmulas de hojas de cálculo", () => {
    const csv = makeCsv(["Comercio"], [["=1+1"], ["+cmd"], ["@suma"]])
    assert.match(csv, /"'=1\+1"/)
    assert.match(csv, /"'\+cmd"/)
    assert.match(csv, /"'@suma"/)
  })

  it("conserva números como valores y vacía null", () => {
    const csv = makeCsv(["Monto", "Categoría"], [[1234.5, null]])
    assert.match(csv, /"1234.5";""/)
  })
})

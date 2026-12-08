export type CsvValue = string | number | null | undefined

function csvCell(value: CsvValue) {
  let text = value === null || value === undefined ? "" : String(value)
  // Evita que un texto externo se ejecute como fórmula al abrir Excel.
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

/** CSV con separador habitual en Excel es-AR y BOM para conservar tildes/emojis. */
export function makeCsv(headers: string[], rows: CsvValue[][]) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(";"))
  return `﻿${lines.join("\r\n")}\r\n`
}

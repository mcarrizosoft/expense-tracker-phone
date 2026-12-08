import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { txSourceEnum, txTypeEnum, type TxSource, type TxType } from "@/db/schema"
import { verifySessionToken, SESSION_COOKIE } from "@/lib/auth"
import { makeCsv } from "@/lib/csv"
import { getFixedBillOptions, getTransactions, type TransactionFilters } from "@/lib/data"
import { currentMonth, isValidMonth } from "@/lib/dates"
import { SOURCE_LABELS, TYPE_LABELS } from "@/lib/labels"

export const dynamic = "force-dynamic"
const BATCH_SIZE = 500

export async function GET(req: NextRequest) {
  const store = await cookies()
  if (!(await verifySessionToken(store.get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  }

  const sp = req.nextUrl.searchParams
  const monthParam = sp.get("month") ?? undefined
  const sourceParam = sp.get("source")
  const typeParam = sp.get("type")
  const categoryParam = sp.get("category")
  const filters: TransactionFilters = {
    month: isValidMonth(monthParam) ? monthParam : currentMonth(),
    pendingOnly: sp.get("pending") === "1",
    source: txSourceEnum.enumValues.includes(sourceParam as TxSource) ? (sourceParam as TxSource) : undefined,
    type: txTypeEnum.enumValues.includes(typeParam as TxType) ? (typeParam as TxType) : undefined,
    categoryId:
      categoryParam === "none" ? "none" : categoryParam ? Number(categoryParam) || undefined : undefined,
    query: sp.get("q")?.trim().slice(0, 100) || undefined,
  }

  const [fixedBills, items] = await Promise.all([
    getFixedBillOptions(),
    (async () => {
      const all = []
      while (true) {
        const batch = await getTransactions({ ...filters, limit: BATCH_SIZE, offset: all.length })
        all.push(...batch)
        if (batch.length < BATCH_SIZE) return all
      }
    })(),
  ])
  const billNames = new Map(fixedBills.map((bill) => [bill.id, bill.name]))
  const csv = makeCsv(
    ["ID", "Fecha ISO", "Tipo", "Medio", "Comercio / destinatario", "Nota", "Categoría", "Monto ARS", "Cuenta fija", "Pendiente de revisión"],
    items.map((tx) => [
      tx.id,
      tx.occurredAt.toISOString(),
      TYPE_LABELS[tx.type],
      SOURCE_LABELS[tx.source],
      tx.merchant,
      tx.description,
      tx.category ? `${tx.category.emoji} ${tx.category.name}` : "Sin categoría",
      Number(tx.amount).toFixed(2),
      tx.fixedBillId ? billNames.get(tx.fixedBillId) : null,
      tx.needsReview ? "Sí" : "No",
    ])
  )
  const filename = filters.pendingOnly ? "movimientos-pendientes.csv" : `movimientos-${filters.month}.csv`

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  })
}

import Link from "next/link"
import { after } from "next/server"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MonthSwitcher } from "@/components/month-switcher"
import { TransactionFilters } from "@/components/transaction-filters"
import { TransactionList } from "@/components/transaction-list"
import { txSourceEnum, type TxSource } from "@/db/schema"
import { getCategories, getFixedBillOptions, getTransactions, getTransactionStats } from "@/lib/data"
import { arDate, currentMonth, isValidMonth, monthRange } from "@/lib/dates"
import { ensureRates, getRateLookup, getUsdKind, withUsd } from "@/lib/fx"
import { formatARS, formatUSD } from "@/lib/money"

type SearchParams = { month?: string; source?: string; category?: string; pending?: string; page?: string }

const PAGE_SIZE = 50

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const sp = await searchParams
  const month = isValidMonth(sp.month) ? sp.month : currentMonth()
  const pendingOnly = sp.pending === "1"
  const source = txSourceEnum.enumValues.includes(sp.source as TxSource)
    ? (sp.source as TxSource)
    : undefined
  const categoryId =
    sp.category === "none" ? ("none" as const) : sp.category ? Number(sp.category) || undefined : undefined

  after(ensureRates)
  const usdKind = await getUsdKind()
  const filters = { month, source, categoryId, pendingOnly }
  const stats = await getTransactionStats(filters, usdKind)
  const pageCount = Math.max(1, Math.ceil(stats.count / PAGE_SIZE))
  const requestedPage = Number(sp.page)
  const page = Math.min(
    pageCount,
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  )
  const [items, categories, fixedBills, rateOn] = await Promise.all([
    getTransactions({ ...filters, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    getCategories(),
    getFixedBillOptions(),
    // "Por revisar" muestra todos los meses: buscamos el historial desde el inicio.
    getRateLookup(usdKind, pendingOnly ? "2000-01-01" : arDate(monthRange(month).start)),
  ])
  const rows = withUsd(items, rateOn)
  const pageHref = (target: number) => {
    const params = new URLSearchParams()
    if (pendingOnly) params.set("pending", "1")
    else params.set("month", month)
    if (sp.source) params.set("source", sp.source)
    if (sp.category) params.set("category", sp.category)
    if (target > 1) params.set("page", String(target))
    return `/transactions?${params}`
  }

  return (
    <div className="grid gap-4">
      <h1 className="sr-only">Movimientos</h1>
      <Tabs value={pendingOnly ? "pending" : "month"}>
        <TabsList className="h-10 w-full">
          <TabsTrigger value="month" asChild>
            <Link href={`/transactions?month=${month}`}>Del mes</Link>
          </TabsTrigger>
          <TabsTrigger value="pending" asChild>
            <Link href="/transactions?pending=1">Por revisar</Link>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {!pendingOnly && (
        <>
          <MonthSwitcher
            month={month}
            basePath="/transactions"
            params={{ source: sp.source, category: sp.category }}
          />
          <TransactionFilters categories={categories} />
        </>
      )}

      <Card>
        <CardContent>
          {!pendingOnly && stats.count > 0 && (
            <div className="flex justify-between border-b pb-3 text-sm">
              <span className="text-muted-foreground">
                {stats.count} {stats.count === 1 ? "movimiento" : "movimientos"}
              </span>
              <span>
                Gastos: <b className="tabular-nums">{formatARS(stats.spent)}</b>
                {stats.spentUsd > 0 && (
                  <span className="block text-right text-xs text-muted-foreground tabular-nums">
                    ≈ {formatUSD(stats.spentUsd)}
                  </span>
                )}
              </span>
            </div>
          )}
          <TransactionList
            items={rows}
            categories={categories}
            fixedBills={fixedBills}
            emptyText={pendingOnly ? "Nada por revisar 🎉" : "No hay movimientos con estos filtros."}
          />
          {pageCount > 1 && (
            <nav className="mt-4 flex items-center justify-between border-t pt-4" aria-label="Páginas de movimientos">
              {page > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={pageHref(page - 1)}>Anterior</Link>
                </Button>
              ) : (
                <span />
              )}
              <span className="text-xs text-muted-foreground">
                Página {page} de {pageCount}
              </span>
              {page < pageCount ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={pageHref(page + 1)}>Siguiente</Link>
                </Button>
              ) : (
                <span />
              )}
            </nav>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

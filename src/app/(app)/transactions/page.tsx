import Link from "next/link"
import { after } from "next/server"
import { DownloadIcon, SearchIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MonthSwitcher } from "@/components/month-switcher"
import { TransactionFilters } from "@/components/transaction-filters"
import { TransactionList } from "@/components/transaction-list"
import { txSourceEnum, txTypeEnum, type TxSource, type TxType } from "@/db/schema"
import { getCategories, getFixedBillOptions, getTransactions, getTransactionStats } from "@/lib/data"
import { arDate, currentMonth, isValidMonth, monthRange } from "@/lib/dates"
import { ensureRates, getRateLookup, getUsdKind, withUsd } from "@/lib/fx"
import { SOURCE_LABELS, TYPE_LABELS } from "@/lib/labels"
import { formatARS, formatUSD } from "@/lib/money"

type SearchParams = {
  month?: string
  source?: string
  category?: string
  type?: string
  q?: string
  pending?: string
  page?: string
}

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
  const type = txTypeEnum.enumValues.includes(sp.type as TxType) ? (sp.type as TxType) : undefined
  const query = sp.q?.trim().slice(0, 100) || undefined
  const categoryId =
    sp.category === "none" ? ("none" as const) : sp.category ? Number(sp.category) || undefined : undefined

  after(ensureRates)
  const usdKind = await getUsdKind()
  const filters = { month, source, type, categoryId, query, pendingOnly }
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

  function currentParams() {
    const params = new URLSearchParams()
    if (pendingOnly) params.set("pending", "1")
    else params.set("month", month)
    if (source) params.set("source", source)
    if (type) params.set("type", type)
    if (sp.category) params.set("category", sp.category)
    if (query) params.set("q", query)
    return params
  }

  const pageHref = (target: number) => {
    const params = currentParams()
    if (target > 1) params.set("page", String(target))
    return `/transactions?${params}`
  }
  const removeFilterHref = (key: string) => {
    const params = currentParams()
    params.delete(key)
    return `/transactions?${params}`
  }
  const exportParams = currentParams()
  const exportHref = `/api/export/transactions?${exportParams}`
  const activeFilters = [
    query ? { key: "q", label: `Búsqueda: “${query}”` } : null,
    source ? { key: "source", label: SOURCE_LABELS[source] } : null,
    type ? { key: "type", label: TYPE_LABELS[type] } : null,
    categoryId === "none"
      ? { key: "category", label: "Sin categoría" }
      : categoryId
        ? { key: "category", label: categories.find((category) => category.id === categoryId)?.name ?? "Categoría" }
        : null,
  ].filter((filter): filter is { key: string; label: string } => Boolean(filter))

  return (
    <div className="grid gap-4">
      <h1 className="sr-only">Movimientos</h1>
      <Tabs value={pendingOnly ? "pending" : "month"}>
        <TabsList className="h-11 w-full">
          <TabsTrigger value="month" asChild>
            <Link href={`/transactions?month=${month}`}>Del mes</Link>
          </TabsTrigger>
          <TabsTrigger value="pending" asChild>
            <Link href="/transactions?pending=1">Por revisar</Link>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {!pendingOnly && (
        <MonthSwitcher
          month={month}
          basePath="/transactions"
          params={{ source, category: sp.category, type, q: query }}
        />
      )}

      <form action="/transactions" className="flex gap-2" role="search">
        {Array.from(currentParams().entries())
          .filter(([key]) => key !== "q")
          .map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            key={query ?? ""}
            name="q"
            defaultValue={query}
            maxLength={100}
            placeholder="Comercio, destinatario o nota"
            aria-label="Buscar movimientos"
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="secondary">Buscar</Button>
        {stats.count > 0 && (
          <Button asChild variant="outline" size="icon">
            <Link href={exportHref} aria-label="Exportar movimientos filtrados en CSV" title="Exportar CSV">
              <DownloadIcon />
            </Link>
          </Button>
        )}
      </form>

      {!pendingOnly && <TransactionFilters categories={categories} />}

      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Filtros activos">
          {activeFilters.map((filter) => (
            <Link
              key={filter.key}
              href={removeFilterHref(filter.key)}
              className="flex min-h-8 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium hover:bg-muted/70"
              aria-label={`Quitar filtro ${filter.label}`}
            >
              {filter.label}
              <XIcon className="size-3" />
            </Link>
          ))}
          <Link
            href={pendingOnly ? "/transactions?pending=1" : `/transactions?month=${month}`}
            className="min-h-8 content-center px-2 text-xs text-muted-foreground underline underline-offset-2"
          >
            Limpiar todo
          </Link>
        </div>
      )}

      <Card>
        <CardContent>
          {stats.count > 0 && (
            <div className="flex justify-between gap-3 border-b pb-3 text-sm">
              <span className="text-muted-foreground">
                {stats.count} {stats.count === 1 ? "movimiento" : "movimientos"}
              </span>
              <span className="text-right">
                Gastos: <b className="tabular-nums">{formatARS(stats.spent)}</b>
                {stats.spentUsd > 0 && (
                  <span className="block text-xs text-muted-foreground tabular-nums">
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
            groupByDate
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

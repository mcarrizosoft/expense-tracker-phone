"use client"

import { useMemo, useState, useTransition } from "react"
import { PencilIcon } from "lucide-react"
import { toast } from "sonner"
import { saveBudgets } from "@/app/actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { budgetStatus } from "@/lib/budget"
import type { Category } from "@/db/schema"
import { formatARS, parseAmount } from "@/lib/money"
import { cn } from "@/lib/utils"

const amountFormatter = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2 })

type CategoryBudget = {
  categoryId: number
  amount: number
  name: string
  emoji: string
  color: string
}

export function BudgetPanel({
  month,
  monthLabel,
  categories,
  total,
  categoryBudgets,
  spent,
  spentByCategory,
}: {
  month: string
  monthLabel: string
  categories: Category[]
  total: number | null
  categoryBudgets: CategoryBudget[]
  spent: number
  spentByCategory: { categoryId: number | null; total: number }[]
}) {
  const [pending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const [totalInput, setTotalInput] = useState(total === null ? "" : amountFormatter.format(total))
  const [amounts, setAmounts] = useState<Record<number, string>>(() =>
    Object.fromEntries(categoryBudgets.map((budget) => [budget.categoryId, amountFormatter.format(budget.amount)]))
  )

  const spentByCategoryMap = useMemo(
    () => new Map(spentByCategory.map((item) => [item.categoryId ?? "none", item.total])),
    [spentByCategory]
  )
  const hasBudgets = total !== null || categoryBudgets.length > 0
  const totalStatus = total === null ? null : budgetStatus(spent, total)

  function save() {
    const totalValue = totalInput.trim() ? parseAmount(totalInput) : null
    if (totalInput.trim() && totalValue === null) return void toast.error("Presupuesto total inválido")

    const allocations = categories.map((category) => {
      const raw = amounts[category.id]?.trim()
      const amount = raw ? parseAmount(raw) : null
      return { categoryId: category.id, amount }
    })
    if (allocations.some((item) => item.amount === null && amounts[item.categoryId]?.trim())) {
      return void toast.error("Revisá los presupuestos por categoría")
    }

    startTransition(async () => {
      try {
        const result = await saveBudgets(month, { total: totalValue, categoryBudgets: allocations })
        if (!result.ok) return void toast.error(result.error)
        toast.success("Presupuesto guardado")
        setOpen(false)
      } catch {
        toast.error("No se pudo guardar el presupuesto. Probá de nuevo.")
      }
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Presupuesto de {monthLabel}</CardTitle>
        <CardDescription>
          {hasBudgets
            ? "Controlá el total del mes y las categorías con límite definido."
            : "Definí un límite para el mes o por categoría."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {totalStatus && total !== null && (
          <div className="grid gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-2xl font-semibold tabular-nums">{formatARS(spent)}</span>
              <span className={cn("text-sm tabular-nums", totalStatus.over && "text-destructive")}>
                de {formatARS(total)}
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Uso del presupuesto total"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.round(totalStatus.percent))}
              aria-valuetext={`${Math.round(totalStatus.percent)}% del presupuesto`}
            >
              <div
                className={cn("h-full rounded-full", totalStatus.over ? "bg-destructive" : "bg-primary")}
                style={{ width: `${Math.min(100, totalStatus.percent)}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>{Math.round(totalStatus.percent)}% usado</span>
              <span>{totalStatus.over ? `Excedido por ${formatARS(Math.abs(totalStatus.remaining))}` : `Queda ${formatARS(totalStatus.remaining)}`}</span>
            </div>
          </div>
        )}

        {categoryBudgets.length > 0 && (
          <ul className="grid gap-3">
            {categoryBudgets.map((budget) => {
              const categorySpent = spentByCategoryMap.get(budget.categoryId) ?? 0
              const status = budgetStatus(categorySpent, budget.amount)
              return (
                <li key={budget.categoryId} className="grid gap-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      {budget.emoji} {budget.name}
                    </span>
                    <span className={cn("font-medium tabular-nums", status.over && "text-destructive")}>
                      {formatARS(categorySpent)} / {formatARS(budget.amount)}
                    </span>
                  </div>
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={`Presupuesto de ${budget.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(100, Math.round(status.percent))}
                    aria-valuetext={`${Math.round(status.percent)}% del presupuesto`}
                  >
                    <div
                      className={cn("h-full rounded-full", status.over && "bg-destructive")}
                      style={{
                        width: `${Math.min(100, status.percent)}%`,
                        backgroundColor: status.over ? undefined : budget.color,
                      }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <Button variant={hasBudgets ? "outline" : "default"} onClick={() => setOpen(true)} disabled={pending}>
          {hasBudgets ? <PencilIcon /> : null}
          {hasBudgets ? "Editar presupuesto" : "Definir presupuesto"}
        </Button>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Presupuesto de {monthLabel}</DialogTitle>
              <DialogDescription>
                Dejá un campo vacío para borrar ese límite. Los movimientos no cambian.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="budget-total">Total del mes</Label>
                <Input
                  id="budget-total"
                  inputMode="decimal"
                  placeholder="Sin límite"
                  value={totalInput}
                  onChange={(event) => setTotalInput(event.target.value)}
                  className="tabular-nums"
                />
              </div>

              <div className="grid gap-3">
                <span className="text-sm font-medium">Por categoría</span>
                {categories.map((category) => (
                  <div key={category.id} className="grid gap-1">
                    <Label htmlFor={`budget-category-${category.id}`} className="text-muted-foreground">
                      {category.emoji} {category.name}
                    </Label>
                    <Input
                      id={`budget-category-${category.id}`}
                      inputMode="decimal"
                      placeholder="Sin límite"
                      value={amounts[category.id] ?? ""}
                      onChange={(event) =>
                        setAmounts((current) => ({ ...current, [category.id]: event.target.value }))
                      }
                      className="tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <Button type="button" size="lg" onClick={save} disabled={pending}>
                {pending ? "Guardando…" : "Guardar presupuesto"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}

"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { createTransaction, updateTransaction, type ActionResult } from "@/app/actions"
import type { Category, TxSource, TxType } from "@/db/schema"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { FixedBillOption, TransactionWithCategory } from "@/lib/data"
import { toLocalInputValue } from "@/lib/dates"
import { SOURCE_LABELS, TYPE_LABELS } from "@/lib/labels"
import { cn } from "@/lib/utils"

const amountFormatter = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2 })

export type TransactionDefaults = {
  categoryId?: number
  merchant?: string
  amount?: number
  type?: TxType
  source?: TxSource
}

export function TransactionForm({
  categories,
  initial,
  defaults,
  fixedBills = [],
  onDone,
}: {
  categories: Category[]
  initial?: TransactionWithCategory
  /** Valores precargados para un alta (por ejemplo, desde una cuenta fija). */
  defaults?: TransactionDefaults
  /** Cuentas fijas para vincular el movimiento como su pago. */
  fixedBills?: FixedBillOption[]
  onDone?: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const initialCategory = initial?.categoryId ?? defaults?.categoryId
  const [categoryId, setCategoryId] = useState<string>(initialCategory ? String(initialCategory) : "none")
  const [merchant, setMerchant] = useState(initial?.merchant ?? defaults?.merchant ?? "")
  const [type, setType] = useState<TxType>(initial?.type ?? defaults?.type ?? "expense")
  const initialAmount = initial ? Number(initial.amount) : defaults?.amount
  const [fixedBillId, setFixedBillId] = useState<string>(
    initial?.fixedBillId ? String(initial.fixedBillId) : "none"
  )

  function chooseBill(value: string) {
    setFixedBillId(value)
    const bill = fixedBills.find((b) => String(b.id) === value)
    if (bill && categoryId === "none") setCategoryId(String(bill.categoryId))
  }
  const [formKey, setFormKey] = useState(0)

  function submit(formData: FormData) {
    formData.set("categoryId", categoryId)
    formData.set("fixedBillId", fixedBillId)
    startTransition(async () => {
      let result: ActionResult
      try {
        result = initial
          ? await updateTransaction(initial.id, formData)
          : await createTransaction(formData)
      } catch {
        result = { ok: false, error: "No se pudo guardar. Probá de nuevo." }
      }
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(initial ? "Movimiento actualizado" : "Movimiento guardado")
      if (!initial && defaults) {
        router.push("/")
        return
      }
      if (!initial) {
        setCategoryId("none")
        setFixedBillId("none")
        setType("expense")
        setMerchant("")
        setFormKey((k) => k + 1)
      }
      onDone?.()
    })
  }

  return (
    <form key={formKey} action={submit} className="grid gap-5">
      <div className="grid gap-2">
        <Label htmlFor="amount">Monto</Label>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-2xl text-muted-foreground">
            $
          </span>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            required
            autoFocus={!initial}
            defaultValue={initialAmount ? amountFormatter.format(initialAmount) : ""}
            className="h-14 pl-8 text-2xl font-semibold tabular-nums md:text-2xl"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="transaction-type">Tipo</Label>
          <Select
            name="type"
            value={type}
            onValueChange={(value) => {
              setType(value as TxType)
              if (value !== "expense") setFixedBillId("none")
            }}
          >
            <SelectTrigger id="transaction-type" className="w-full min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(TYPE_LABELS) as TxType[]).map((t) => (
                <SelectItem key={t} value={t}>
                  {TYPE_LABELS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="transaction-source">Medio</Label>
          <Select name="source" defaultValue={initial?.source ?? defaults?.source ?? "manual"}>
            <SelectTrigger id="transaction-source" className="w-full min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SOURCE_LABELS) as TxSource[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-2">
        <Label id="transaction-category-label">Categoría</Label>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="transaction-category-label">
          {categories.map((c) => {
            const selected = categoryId === String(c.id)
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategoryId(selected ? "none" : String(c.id))}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm transition-colors",
                  selected
                    ? "border-transparent bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                )}
              >
                <span>{c.emoji}</span>
                {c.name}
              </button>
            )
          })}
        </div>
      </div>

      {type === "expense" && fixedBills.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="transaction-fixed-bill">Pago de cuenta fija</Label>
          <Select value={fixedBillId} onValueChange={chooseBill}>
            <SelectTrigger id="transaction-fixed-bill" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No es una cuenta fija</SelectItem>
              {fixedBills.map((b) => (
                <SelectItem key={b.id} value={String(b.id)}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="merchant">Comercio / destinatario</Label>
        <Input
          id="merchant"
          name="merchant"
          placeholder="Ej: Coto, Juan Pérez"
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
        />
        {merchant.trim() && categoryId !== "none" && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" name="rememberMerchant" className="size-4 accent-primary" />
            Usar siempre esta categoría para &quot;{merchant.trim()}&quot;
          </label>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="description">Nota</Label>
        <Textarea
          id="description"
          name="description"
          rows={2}
          placeholder="Opcional"
          defaultValue={initial?.description ?? ""}
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="occurredAt">Fecha y hora</Label>
        <Input
          id="occurredAt"
          name="occurredAt"
          type="datetime-local"
          defaultValue={toLocalInputValue(initial?.occurredAt ?? new Date())}
        />
      </div>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Guardando…" : initial ? "Guardar cambios" : "Agregar movimiento"}
      </Button>
    </form>
  )
}

"use client"

import { useRef, useState, useTransition } from "react"
import { CheckIcon, CopyIcon, EyeIcon, EyeOffIcon, PencilIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import {
  createCategory,
  createFixedBill,
  createMerchantRule,
  deleteCategory,
  deleteFixedBill,
  deleteMerchantRule,
  setUsdKind,
  updateCategory,
  updateFixedBill,
  updateMerchantRule,
} from "@/app/actions"
import type { Category } from "@/db/schema"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { FixedBillStatus } from "@/lib/data"
import type { UsdQuote } from "@/lib/fx"
import { USD_KINDS, USD_KIND_LABELS, type UsdKind } from "@/lib/labels"
import { formatARS } from "@/lib/money"

const fmtAmount = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2 })

export function CopyField({ value, secret = false }: { value: string; secret?: boolean }) {
  const [visible, setVisible] = useState(!secret)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error("No se pudo copiar. Seleccionalo y copialo manualmente.")
    }
  }

  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2.5 font-mono text-xs">
        {visible ? value : "•".repeat(24)}
      </code>
      {secret && (
        <Button variant="ghost" size="icon" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Ocultar" : "Mostrar"} aria-pressed={visible}>
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
      )}
      <Button variant="ghost" size="icon" onClick={copy} aria-label={copied ? "Copiado" : "Copiar"}>
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
      <span className="sr-only" aria-live="polite">{copied ? "Copiado al portapapeles" : ""}</span>
    </div>
  )
}

export function CategoryManager({ categories }: { categories: Category[] }) {
  const [pending, startTransition] = useTransition()
  const [editing, setEditing] = useState<Category | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  function add(formData: FormData) {
    startTransition(async () => {
      const res = await createCategory(formData)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Categoría creada")
      formRef.current?.reset()
    })
  }

  function saveEdit(formData: FormData) {
    if (!editing) return
    startTransition(async () => {
      const res = await updateCategory(editing.id, formData)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Categoría actualizada")
      setEditing(null)
    })
  }

  function remove(c: Category) {
    if (!confirm(`¿Borrar "${c.name}"? Los movimientos quedan sin categoría.`)) return
    startTransition(async () => {
      const res = await deleteCategory(c.id)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Categoría borrada")
      setEditing(null)
    })
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <span
            key={c.id}
            className="flex items-center gap-1 rounded-full border py-1.5 pr-1 pl-3 text-sm"
            style={{ borderColor: c.color }}
          >
            {c.emoji} {c.name}
            <button
              type="button"
              disabled={pending}
              onClick={() => setEditing(c)}
              className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:size-8"
              aria-label={`Editar ${c.name}`}
            >
              <PencilIcon className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => remove(c)}
              className="-my-3 -mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:-my-1 md:size-8"
              aria-label={`Borrar ${c.name}`}
            >
              <XIcon className="size-3.5" />
            </button>
          </span>
        ))}
      </div>
      <form ref={formRef} action={add} className="grid gap-3 rounded-xl border border-dashed p-3">
        <div className="text-xs font-medium text-muted-foreground">Nueva categoría</div>
        <div className="flex gap-2">
          <Input name="emoji" defaultValue="💸" className="w-14 shrink-0 text-center text-lg" aria-label="Emoji" />
          <Input name="name" placeholder="Nombre, ej: Mascotas" required className="min-w-0 flex-1" />
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="color"
              name="color"
              defaultValue="#737373"
              className="size-10 cursor-pointer rounded-lg border bg-transparent p-1"
            />
            Color
          </label>
          <Button type="submit" className="ml-auto" disabled={pending}>
            Agregar categoría
          </Button>
        </div>
      </form>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar categoría</DialogTitle>
            <DialogDescription>Cambian los movimientos ya guardados con esta categoría.</DialogDescription>
          </DialogHeader>
          {editing && (
            <form action={saveEdit} className="grid gap-3">
              <div className="flex gap-2">
                <Input name="emoji" defaultValue={editing.emoji} className="w-14 shrink-0 text-center text-lg" aria-label="Emoji" />
                <Input name="name" defaultValue={editing.name} required className="min-w-0 flex-1" />
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="color"
                  name="color"
                  defaultValue={editing.color}
                  className="size-10 cursor-pointer rounded-lg border bg-transparent p-1"
                />
                Color
              </label>
              <Button type="submit" size="lg" disabled={pending}>
                Guardar cambios
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function RuleList({
  rules,
  categories,
}: {
  rules: { id: number; pattern: string; categoryId: number; categoryName: string; categoryEmoji: string }[]
  categories: Category[]
}) {
  const [pending, startTransition] = useTransition()
  const [editing, setEditing] = useState<(typeof rules)[number] | null>(null)
  const [newCategoryId, setNewCategoryId] = useState("")
  const [editCategoryId, setEditCategoryId] = useState("")
  const [formKey, setFormKey] = useState(0)

  function add(formData: FormData) {
    formData.set("categoryId", newCategoryId)
    startTransition(async () => {
      const res = await createMerchantRule(formData)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Regla creada")
      setNewCategoryId("")
      setFormKey((key) => key + 1)
    })
  }

  function saveEdit(formData: FormData) {
    if (!editing) return
    formData.set("categoryId", editCategoryId)
    startTransition(async () => {
      const res = await updateMerchantRule(editing.id, formData)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Regla actualizada")
      setEditing(null)
    })
  }

  return (
    <div className="grid gap-4">
      {rules.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no hay reglas. Podés crearlas acá o marcar &quot;Usar siempre esta categoría&quot;
          al editar un movimiento con comercio.
        </p>
      ) : (
        <ul className="divide-y">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                Contiene <b>&quot;{r.pattern}&quot;</b> → {r.categoryEmoji} {r.categoryName}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={pending}
                aria-label={`Editar regla ${r.pattern}`}
                onClick={() => {
                  setEditing(r)
                  setEditCategoryId(String(r.categoryId))
                }}
              >
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={pending}
                aria-label={`Borrar regla ${r.pattern}`}
                onClick={() =>
                  startTransition(async () => {
                    const res = await deleteMerchantRule(r.id)
                    if (!res.ok) return void toast.error(res.error)
                    toast.success("Regla borrada")
                  })
                }
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form key={formKey} action={add} className="grid gap-3 rounded-xl border border-dashed p-3">
        <div className="text-xs font-medium text-muted-foreground">Nueva regla</div>
        <Input name="pattern" placeholder="Texto del comercio, ej: Coto" required />
        <Select value={newCategoryId} onValueChange={setNewCategoryId}>
          <SelectTrigger className="w-full" aria-label="Categoría de la regla">
            <SelectValue placeholder="Categoría" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.emoji} {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" disabled={pending || !newCategoryId}>
          Crear regla
        </Button>
      </form>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar regla</DialogTitle>
            <DialogDescription>Los pagos cuyo comercio contenga este texto se categorizan solos.</DialogDescription>
          </DialogHeader>
          {editing && (
            <form action={saveEdit} className="grid gap-3">
              <Input name="pattern" defaultValue={editing.pattern} required />
              <Select value={editCategoryId} onValueChange={setEditCategoryId}>
                <SelectTrigger className="w-full" aria-label="Categoría de la regla">
                  <SelectValue placeholder="Categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.emoji} {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="submit" size="lg" disabled={pending}>
                Guardar regla
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function FixedBillManager({
  bills,
  categories,
}: {
  bills: FixedBillStatus[]
  categories: Category[]
}) {
  const [pending, startTransition] = useTransition()
  const [categoryId, setCategoryId] = useState<string>("")
  const [editing, setEditing] = useState<FixedBillStatus | null>(null)
  const [editCategoryId, setEditCategoryId] = useState("")
  const [formKey, setFormKey] = useState(0)

  function add(formData: FormData) {
    formData.set("categoryId", categoryId)
    startTransition(async () => {
      const res = await createFixedBill(formData)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Cuenta fija agregada")
      setCategoryId("")
      setFormKey((k) => k + 1)
    })
  }

  function saveEdit(formData: FormData) {
    if (!editing) return
    formData.set("categoryId", editCategoryId)
    startTransition(async () => {
      const res = await updateFixedBill(editing.id, formData)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Cuenta fija actualizada")
      setEditing(null)
    })
  }

  function remove(b: FixedBillStatus) {
    if (!confirm(`¿Quitar "${b.name}" de las cuentas fijas? Los pagos ya registrados no se borran.`)) return
    startTransition(async () => {
      const res = await deleteFixedBill(b.id)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Cuenta fija quitada")
      setEditing(null)
    })
  }

  return (
    <div className="grid gap-4">
      {bills.length > 0 && (
        <ul className="divide-y">
          {bills.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-3 first:pt-0">
              <span className="text-lg">{b.categoryEmoji}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{b.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {[
                    b.categoryName,
                    b.pattern && `empieza con "${b.pattern}"`,
                    b.dueDay && `vence el ${b.dueDay}`,
                    b.expectedAmount !== null && `~${formatARS(b.expectedAmount)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={pending}
                aria-label={`Editar ${b.name}`}
                onClick={() => {
                  setEditing(b)
                  setEditCategoryId(String(b.categoryId))
                }}
              >
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={pending}
                aria-label={`Quitar ${b.name}`}
                onClick={() => remove(b)}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form key={formKey} action={add} className="grid gap-3 rounded-xl border border-dashed p-3">
        <div className="text-xs font-medium text-muted-foreground">Nueva cuenta fija</div>
        <Input name="name" placeholder="Nombre, ej: Internet" required />
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger className="w-full" aria-label="Categoría de la cuenta fija">
            <SelectValue placeholder="Categoría" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.emoji} {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Input name="expectedAmount" inputMode="decimal" placeholder="Monto aprox." />
          <Input name="dueDay" inputMode="numeric" placeholder="Vence el día…" />
        </div>
        <Input name="pattern" placeholder="El comercio empieza con… (opcional)" />
        <p className="text-xs text-muted-foreground">
          Se marca pagada cuando tocás «Pagar» en el inicio, o cuando llega un gasto de los Atajos
          cuyo comercio empieza con el nombre (ej: «Luz depto» → Luz). Si el comercio se llama
          distinto, completá con qué empieza.
        </p>
        <Button type="submit" disabled={pending || !categoryId}>
          Agregar cuenta fija
        </Button>
      </form>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar cuenta fija</DialogTitle>
            <DialogDescription>Los pagos ya registrados no cambian.</DialogDescription>
          </DialogHeader>
          {editing && (
            <form action={saveEdit} className="grid gap-3">
              <Input name="name" defaultValue={editing.name} required />
              <Select value={editCategoryId} onValueChange={setEditCategoryId}>
                <SelectTrigger className="w-full" aria-label="Categoría de la cuenta fija">
                  <SelectValue placeholder="Categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.emoji} {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  name="expectedAmount"
                  inputMode="decimal"
                  placeholder="Monto aprox."
                  defaultValue={editing.expectedAmount === null ? "" : fmtAmount.format(editing.expectedAmount)}
                />
                <Input
                  name="dueDay"
                  inputMode="numeric"
                  placeholder="Vence el día…"
                  defaultValue={editing.dueDay ?? ""}
                />
              </div>
              <Input name="pattern" placeholder="El comercio empieza con… (opcional)" defaultValue={editing.pattern ?? ""} />
              <Button type="submit" size="lg" disabled={pending || !editCategoryId}>
                Guardar cambios
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

const USD_KIND_HINTS: Record<UsdKind, string> = {
  bolsa: "El que comprás por el banco o broker. Recomendado.",
  blue: "El de la calle.",
  cripto: "USDT en Lemon u otro exchange.",
  oficial: "El del Banco Nación, sin impuestos.",
}

export function UsdKindPicker({ value, quotes }: { value: UsdKind; quotes: UsdQuote[] }) {
  const [pending, startTransition] = useTransition()

  function choose(kind: UsdKind) {
    if (kind === value) return
    startTransition(async () => {
      const res = await setUsdKind(kind)
      if (!res.ok) return void toast.error(res.error)
      toast.success(`Ahora usás el dólar ${USD_KIND_LABELS[kind]}`)
    })
  }

  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Dólar de referencia">
      {USD_KINDS.map((kind) => {
        const quote = quotes.find((q) => q.kind === kind)
        const selected = kind === value
        return (
          <label
            key={kind}
            className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50 ${
              selected ? "border-primary bg-primary/5" : "hover:bg-muted/50"
            }`}
          >
            <input
              type="radio"
              name="usd-kind"
              value={kind}
              checked={selected}
              disabled={pending}
              onChange={() => choose(kind)}
              className="peer sr-only"
            />
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full border peer-checked:border-primary">
              {selected && <span className="size-2.5 rounded-full bg-primary" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{USD_KIND_LABELS[kind]}</span>
              <span className="block text-xs text-muted-foreground">{USD_KIND_HINTS[kind]}</span>
            </span>
            {quote && <span className="shrink-0 text-sm font-medium tabular-nums">{formatARS(quote.sell)}</span>}
          </label>
        )
      })}
    </div>
  )
}

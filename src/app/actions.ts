"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { and, asc, count, eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction, type DbTransaction } from "@/db"
import {
  appSettings,
  budgets,
  categories,
  categoryBudgets,
  fixedBills,
  merchantRules,
  monthBalances,
  savingsGoals,
  savingsMovements,
  transactions,
  txSourceEnum,
  txTypeEnum,
} from "@/db/schema"
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
  safeEqual,
  verifySessionToken,
} from "@/lib/auth"
import { getMonthBalance } from "@/lib/balance"
import { canSubtractAmount, closeMonthMath, type CloseAllocation } from "@/lib/close-month"
import { currentMonth, fromLocalInputValue, isValidMonth } from "@/lib/dates"
import { isOutgoing, isUsdKind } from "@/lib/labels"
import { parseAmount } from "@/lib/money"

export type ActionResult = { ok: true } | { ok: false; error: string }

async function requireSession() {
  const store = await cookies()
  if (!(await verifySessionToken(store.get(SESSION_COOKIE)?.value))) {
    throw new Error("No autorizado")
  }
}

function refresh() {
  revalidatePath("/", "layout")
}

// --- Sesión ---------------------------------------------------------------

export async function login(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const password = String(formData.get("password") ?? "")
  const expected = process.env.APP_PASSWORD
  if (!expected || !(await safeEqual(password, expected))) {
    return { ok: false, error: "Contraseña incorrecta" }
  }
  const store = await cookies()
  store.set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  })
  // Volver a donde ibas (ej: el formulario que abre MacroDroid). Solo rutas internas.
  const next = String(formData.get("next") ?? "")
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/")
}

export async function logout() {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
  redirect("/login")
}

// --- Movimientos ----------------------------------------------------------

const txSchema = z.object({
  amount: z.string().min(1, "Ingresá un monto"),
  type: z.enum(txTypeEnum.enumValues),
  source: z.enum(txSourceEnum.enumValues),
  merchant: z.string().trim().max(200).optional(),
  description: z.string().trim().max(500).optional(),
  categoryId: z.string().optional(),
  occurredAt: z.string().optional(),
  rememberMerchant: z.string().optional(),
  fixedBillId: z.string().optional(),
})

function parseTxForm(formData: FormData) {
  const parsed = txSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" } as const

  const d = parsed.data
  const amount = parseAmount(d.amount)
  if (amount === null) return { error: "Monto inválido" } as const

  const categoryId = d.categoryId && d.categoryId !== "none" ? Number(d.categoryId) : null
  const fixedBillId = d.fixedBillId && d.fixedBillId !== "none" ? Number(d.fixedBillId) : null
  const occurredAt = d.occurredAt ? fromLocalInputValue(d.occurredAt) : new Date()
  if (Number.isNaN(occurredAt.getTime())) return { error: "Fecha inválida" } as const
  if (fixedBillId !== null && d.type !== "expense") {
    return { error: "Solo un gasto puede pagar una cuenta fija" } as const
  }

  return {
    values: {
      amount: amount.toFixed(2),
      type: d.type,
      source: d.source,
      merchant: d.merchant || null,
      description: d.description ?? "",
      categoryId,
      fixedBillId,
      occurredAt,
      needsReview: isOutgoing(d.type) && categoryId === null,
    },
    rememberMerchant: d.rememberMerchant === "on",
  } as const
}

async function saveMerchantRule(tx: DbTransaction, merchant: string | null, categoryId: number | null) {
  if (!merchant || !categoryId) return
  await tx
    .insert(merchantRules)
    .values({ pattern: merchant.trim(), categoryId })
    .onConflictDoUpdate({ target: merchantRules.pattern, set: { categoryId } })
}

export async function createTransaction(formData: FormData): Promise<ActionResult> {
  await requireSession()
  const result = parseTxForm(formData)
  if ("error" in result) return { ok: false, error: result.error! }

  await withTransaction(async (tx) => {
    await tx.insert(transactions).values(result.values)
    if (result.rememberMerchant) {
      await saveMerchantRule(tx, result.values.merchant, result.values.categoryId)
    }
  })
  refresh()
  return { ok: true }
}

export async function updateTransaction(id: number, formData: FormData): Promise<ActionResult> {
  await requireSession()
  const result = parseTxForm(formData)
  if ("error" in result) return { ok: false, error: result.error! }

  await withTransaction(async (tx) => {
    await tx.update(transactions).set(result.values).where(eq(transactions.id, id))
    if (result.rememberMerchant) {
      await saveMerchantRule(tx, result.values.merchant, result.values.categoryId)
    }
  })
  refresh()
  return { ok: true }
}

export async function deleteTransaction(id: number): Promise<ActionResult> {
  await requireSession()
  await db.delete(transactions).where(eq(transactions.id, id))
  refresh()
  return { ok: true }
}

export async function quickCategorize(id: number, categoryId: number): Promise<ActionResult> {
  await requireSession()
  await db
    .update(transactions)
    .set({ categoryId, needsReview: false })
    .where(eq(transactions.id, id))
  refresh()
  return { ok: true }
}

// --- Categorías y reglas --------------------------------------------------

const categorySchema = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(40),
  emoji: z.string().trim().min(1).max(8).default("💸"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color inválido").default("#737373"),
})

export async function createCategory(formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = categorySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const inserted = await db.insert(categories).values(parsed.data).onConflictDoNothing().returning()
  if (inserted.length === 0) return { ok: false, error: "Ya existe una categoría con ese nombre" }
  refresh()
  return { ok: true }
}

export async function updateCategory(id: number, formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = categorySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const [current] = await db.select().from(categories).where(eq(categories.id, id))
  if (!current) return { ok: false, error: "La categoría ya no existe" }

  if (current.name.toLowerCase() !== parsed.data.name.toLowerCase()) {
    const [duplicate] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(sql`lower(${categories.name}) = lower(${parsed.data.name})`)
      .limit(1)
    if (duplicate) return { ok: false, error: "Ya existe una categoría con ese nombre" }
  }

  await db.update(categories).set(parsed.data).where(eq(categories.id, id))
  refresh()
  return { ok: true }
}

export async function deleteCategory(id: number): Promise<ActionResult> {
  await requireSession()
  const [[rules], [bills]] = await Promise.all([
    db.select({ total: count() }).from(merchantRules).where(eq(merchantRules.categoryId, id)),
    db.select({ total: count() }).from(fixedBills).where(eq(fixedBills.categoryId, id)),
  ])
  if (rules.total > 0 || bills.total > 0) {
    const dependencies = [
      rules.total > 0 ? `${rules.total} ${rules.total === 1 ? "regla" : "reglas"}` : null,
      bills.total > 0 ? `${bills.total} ${bills.total === 1 ? "cuenta fija" : "cuentas fijas"}` : null,
    ]
      .filter(Boolean)
      .join(" y ")
    return {
      ok: false,
      error: `Primero reasigná o eliminá ${dependencies} que usan esta categoría`,
    }
  }
  await db.delete(categories).where(eq(categories.id, id))
  refresh()
  return { ok: true }
}

const merchantRuleSchema = z.object({
  pattern: z.string().trim().min(1, "Poné el texto del comercio").max(60),
  categoryId: z.coerce.number().int().positive("Elegí una categoría"),
})

export async function createMerchantRule(formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = merchantRuleSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, parsed.data.categoryId))
  if (!category) return { ok: false, error: "La categoría ya no existe" }

  const inserted = await db
    .insert(merchantRules)
    .values(parsed.data)
    .onConflictDoNothing({ target: merchantRules.pattern })
    .returning({ id: merchantRules.id })
  if (inserted.length === 0) return { ok: false, error: "Ya existe una regla con ese texto" }
  refresh()
  return { ok: true }
}

export async function updateMerchantRule(id: number, formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = merchantRuleSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const [current] = await db.select().from(merchantRules).where(eq(merchantRules.id, id))
  if (!current) return { ok: false, error: "La regla ya no existe" }
  const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, parsed.data.categoryId))
  if (!category) return { ok: false, error: "La categoría ya no existe" }

  if (current.pattern !== parsed.data.pattern) {
    const [duplicate] = await db
      .select({ id: merchantRules.id })
      .from(merchantRules)
      .where(eq(merchantRules.pattern, parsed.data.pattern))
      .limit(1)
    if (duplicate) return { ok: false, error: "Ya existe una regla con ese texto" }
  }
  await db.update(merchantRules).set(parsed.data).where(eq(merchantRules.id, id))
  refresh()
  return { ok: true }
}

export async function deleteMerchantRule(id: number): Promise<ActionResult> {
  await requireSession()
  await db.delete(merchantRules).where(eq(merchantRules.id, id))
  refresh()
  return { ok: true }
}

// --- Cuentas fijas --------------------------------------------------------

const fixedBillSchema = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(60),
  categoryId: z.coerce.number().int().positive("Elegí una categoría"),
  pattern: z.string().trim().max(60).optional(),
  expectedAmount: z.string().optional(),
  dueDay: z.string().optional(),
})

type FixedBillParse =
  | { error: string }
  | {
      values: {
        name: string
        categoryId: number
        pattern: string | null
        expectedAmount: string | null
        dueDay: number | null
      }
    }

function parseFixedBill(d: z.infer<typeof fixedBillSchema>): FixedBillParse {
  let expectedAmount: string | null = null
  if (d.expectedAmount?.trim()) {
    const amount = parseAmount(d.expectedAmount)
    if (amount === null) return { error: "Monto estimado inválido" } as const
    expectedAmount = amount.toFixed(2)
  }

  let dueDay: number | null = null
  if (d.dueDay?.trim()) {
    dueDay = Number(d.dueDay)
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      return { error: "El día de vencimiento va de 1 a 31" } as const
    }
  }

  return {
    values: {
      name: d.name,
      categoryId: d.categoryId,
      pattern: d.pattern || null,
      expectedAmount,
      dueDay,
    },
  }
}

export async function createFixedBill(formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = fixedBillSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const result = parseFixedBill(parsed.data)
  if ("error" in result) return { ok: false, error: result.error }
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, result.values.categoryId))
  if (!category) return { ok: false, error: "La categoría ya no existe" }

  await db.insert(fixedBills).values(result.values)
  refresh()
  return { ok: true }
}

export async function updateFixedBill(id: number, formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = fixedBillSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const result = parseFixedBill(parsed.data)
  if ("error" in result) return { ok: false, error: result.error }
  const [bill] = await db.select({ id: fixedBills.id }).from(fixedBills).where(eq(fixedBills.id, id))
  if (!bill) return { ok: false, error: "La cuenta fija ya no existe" }
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, result.values.categoryId))
  if (!category) return { ok: false, error: "La categoría ya no existe" }

  await db.update(fixedBills).set(result.values).where(eq(fixedBills.id, id))
  refresh()
  return { ok: true }
}
const payBillSchema = z.object({
  billId: z.number().int().positive(),
  amount: z.string().min(1, "Ingresá un monto"),
  source: z.enum(txSourceEnum.enumValues),
})

/** Registra el pago de una cuenta fija con un toque: crea el gasto ya vinculado. */
export async function payFixedBill(input: { billId: number; amount: string; source: string }): Promise<ActionResult> {
  await requireSession()
  const parsed = payBillSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const amount = parseAmount(parsed.data.amount)
  if (amount === null) return { ok: false, error: "Monto inválido" }

  const [bill] = await db.select().from(fixedBills).where(eq(fixedBills.id, parsed.data.billId))
  if (!bill) return { ok: false, error: "Esa cuenta fija ya no existe" }

  await db.insert(transactions).values({
    amount: amount.toFixed(2),
    type: "expense",
    source: parsed.data.source,
    merchant: bill.name,
    description: "Cuenta fija",
    categoryId: bill.categoryId,
    fixedBillId: bill.id,
    occurredAt: new Date(),
  })
  refresh()
  return { ok: true }
}

export async function deleteFixedBill(id: number): Promise<ActionResult> {
  await requireSession()
  await db.delete(fixedBills).where(eq(fixedBills.id, id))
  refresh()
  return { ok: true }
}

// --- Saldo y cierre de mes ------------------------------------------------

export async function setOpeningBalance(month: string, raw: string): Promise<ActionResult> {
  await requireSession()
  if (!isValidMonth(month)) return { ok: false, error: "Mes inválido" }

  let openingBalance: string | null = null
  if (raw.trim()) {
    const negative = raw.trim().startsWith("-")
    const amount = parseAmount(raw)
    if (amount === null && !/^0+$/.test(raw.replace(/\D/g, ""))) {
      return { ok: false, error: "Monto inválido" }
    }
    openingBalance = ((negative ? -1 : 1) * (amount ?? 0)).toFixed(2)
  }

  await db
    .insert(monthBalances)
    .values({ month, openingBalance })
    .onConflictDoUpdate({ target: monthBalances.month, set: { openingBalance } })
  refresh()
  return { ok: true }
}

const allocationSchema = z.array(
  z.object({
    goalId: z.number().int().positive(),
    amount: z.number().finite().positive(),
    usd: z.number().finite().positive().optional(),
  })
)

async function lockMonth(tx: DbTransaction, month: string) {
  await tx.insert(monthBalances).values({ month }).onConflictDoNothing()
  const [row] = await tx.select().from(monthBalances).where(eq(monthBalances.month, month)).for("update")
  return row
}

/** Reparte lo que sobró del mes en sobres y marca el mes como cerrado. */
export async function closeMonth(
  month: string,
  allocations: CloseAllocation[]
): Promise<ActionResult> {
  await requireSession()
  if (!isValidMonth(month)) return { ok: false, error: "Mes inválido" }
  const parsed = allocationSchema.safeParse(allocations)
  if (!parsed.success) return { ok: false, error: "Montos inválidos" }
  if (new Set(parsed.data.map((a) => a.goalId)).size !== parsed.data.length) {
    return { ok: false, error: "Hay sobres repetidos en el reparto" }
  }

  const result = await withTransaction(async (tx): Promise<ActionResult> => {
    const locked = await lockMonth(tx, month)
    if (locked.closedAt) return { ok: false, error: "El mes ya está cerrado. Reabrilo antes de repartir de nuevo." }

    const goalIds = parsed.data.map((a) => a.goalId)
    const goalRows = goalIds.length
      ? await tx.select().from(savingsGoals).where(inArray(savingsGoals.id, goalIds))
      : []
    const goalsById = new Map(goalRows.map((goal) => [goal.id, goal]))
    for (const allocation of parsed.data) {
      const goal = goalsById.get(allocation.goalId)
      if (!goal) return { ok: false, error: "Uno de los sobres ya no existe" }
      if (goal.isUsd && !allocation.usd) {
        return { ok: false, error: `Falta la cotización para ${goal.name}` }
      }
      if (!goal.isUsd && allocation.usd) {
        return { ok: false, error: `${goal.name} no es un sobre en dólares` }
      }
    }

    const [previous] = await tx
      .select({ total: sql<string>`coalesce(sum(${savingsMovements.amount}), 0)` })
      .from(savingsMovements)
      .where(and(eq(savingsMovements.month, month), eq(savingsMovements.source, "month_close")))
    const balance = await getMonthBalance(month, tx)
    const available = balance.closing + Number(previous.total)
    const math = closeMonthMath(available, parsed.data)
    if (math.exceedsClosing) return { ok: false, error: "El reparto supera lo que sobró del mes" }

    await tx
      .delete(savingsMovements)
      .where(and(eq(savingsMovements.month, month), eq(savingsMovements.source, "month_close")))
    if (parsed.data.length > 0) {
      await tx.insert(savingsMovements).values(
        parsed.data.map((allocation) => ({
          goalId: allocation.goalId,
          month,
          amount: allocation.amount.toFixed(2),
          usd: allocation.usd?.toFixed(2) ?? null,
          note: "Cierre de mes",
          source: "month_close",
        }))
      )
    }
    await tx.update(monthBalances).set({ closedAt: new Date() }).where(eq(monthBalances.month, month))
    return { ok: true }
  })

  if (result.ok) refresh()
  return result
}

export async function reopenMonth(month: string): Promise<ActionResult> {
  await requireSession()
  if (!isValidMonth(month)) return { ok: false, error: "Mes inválido" }
  const result = await withTransaction(async (tx): Promise<ActionResult> => {
    await lockMonth(tx, month)
    const closingAllocations = await tx
      .select({
        goalId: savingsMovements.goalId,
        amount: sql<string>`sum(${savingsMovements.amount})`,
        usd: sql<string>`coalesce(sum(${savingsMovements.usd}), 0)`,
      })
      .from(savingsMovements)
      .where(and(eq(savingsMovements.month, month), eq(savingsMovements.source, "month_close")))
      .groupBy(savingsMovements.goalId)

    const goalIds = closingAllocations.map((allocation) => allocation.goalId)
    if (goalIds.length > 0) {
      const [goals, balances] = await Promise.all([
        tx
          .select({ id: savingsGoals.id, name: savingsGoals.name })
          .from(savingsGoals)
          .where(inArray(savingsGoals.id, goalIds))
          .orderBy(asc(savingsGoals.id))
          .for("update"),
        tx
          .select({
            goalId: savingsMovements.goalId,
            balance: sql<string>`sum(${savingsMovements.amount})`,
            usd: sql<string>`coalesce(sum(${savingsMovements.usd}), 0)`,
          })
          .from(savingsMovements)
          .where(inArray(savingsMovements.goalId, goalIds))
          .groupBy(savingsMovements.goalId),
      ])
      const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]))
      const balancesByGoal = new Map(balances.map((balance) => [balance.goalId, balance]))
      for (const allocation of closingAllocations) {
        const balance = balancesByGoal.get(allocation.goalId)
        const name = goalNames.get(allocation.goalId) ?? "Un sobre"
        if (!balance || !canSubtractAmount(Number(balance.balance), Number(allocation.amount))) {
          return {
            ok: false,
            error: `No se puede reabrir: ${name} ya usó parte del aporte y quedaría en negativo`,
          }
        }
        if (!canSubtractAmount(Number(balance.usd), Number(allocation.usd))) {
          return {
            ok: false,
            error: `No se puede reabrir: ${name} ya usó parte de los dólares del aporte`,
          }
        }
      }
    }

    await tx
      .delete(savingsMovements)
      .where(and(eq(savingsMovements.month, month), eq(savingsMovements.source, "month_close")))
    await tx.update(monthBalances).set({ closedAt: null }).where(eq(monthBalances.month, month))
    return { ok: true }
  })
  if (result.ok) refresh()
  return result
}

// --- Sobres de ahorro -----------------------------------------------------

const goalSchema = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(40),
  emoji: z.string().trim().min(1).max(8).default("💰"),
  target: z.string().optional(),
  isUsd: z.string().optional(),
})

export async function createSavingsGoal(formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = goalSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const d = parsed.data

  let target: string | null = null
  if (d.target?.trim()) {
    const amount = parseAmount(d.target)
    if (amount === null) return { ok: false, error: "Meta inválida" }
    target = amount.toFixed(2)
  }

  const inserted = await db
    .insert(savingsGoals)
    .values({ name: d.name, emoji: d.emoji, target, isUsd: d.isUsd === "on" })
    .onConflictDoNothing()
    .returning()
  if (inserted.length === 0) return { ok: false, error: "Ya existe un sobre con ese nombre" }
  refresh()
  return { ok: true }
}

export async function updateSavingsTarget(id: number, raw: string): Promise<ActionResult> {
  await requireSession()
  let target: string | null = null
  if (raw.trim()) {
    const amount = parseAmount(raw)
    if (amount === null) return { ok: false, error: "Meta inválida" }
    target = amount.toFixed(2)
  }
  await db.update(savingsGoals).set({ target }).where(eq(savingsGoals.id, id))
  refresh()
  return { ok: true }
}

export async function deleteSavingsGoal(id: number): Promise<ActionResult> {
  await requireSession()
  await db.delete(savingsGoals).where(eq(savingsGoals.id, id))
  refresh()
  return { ok: true }
}

const savingsMoveSchema = z.object({
  goalId: z.coerce.number().int().positive(),
  kind: z.enum(["deposit", "withdraw"]),
  amount: z.string().min(1, "Ingresá un monto"),
  usd: z.string().optional(),
  note: z.string().trim().max(200).optional(),
})

/** Depositar o retirar de un sobre. Afecta el disponible del mes actual. */
export async function moveSavings(formData: FormData): Promise<ActionResult> {
  await requireSession()
  const parsed = savingsMoveSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const d = parsed.data

  const amount = parseAmount(d.amount)
  if (amount === null) return { ok: false, error: "Monto inválido" }
  let usd: number | null = null
  if (d.usd?.trim()) {
    usd = parseAmount(d.usd)
    if (usd === null) return { ok: false, error: "Monto en dólares inválido" }
  }
  const sign = d.kind === "deposit" ? 1 : -1
  const result = await withTransaction(async (tx): Promise<ActionResult> => {
    const [goal] = await tx.select().from(savingsGoals).where(eq(savingsGoals.id, d.goalId)).for("update")
    if (!goal) return { ok: false, error: "El sobre ya no existe" }
    if (goal.isUsd && usd === null) return { ok: false, error: "Ingresá el monto en dólares" }
    if (!goal.isUsd && usd !== null) return { ok: false, error: "Este sobre no usa dólares" }

    const [totals] = await tx
      .select({
        balance: sql<string>`coalesce(sum(${savingsMovements.amount}), 0)`,
        usdBalance: sql<string>`coalesce(sum(${savingsMovements.usd}), 0)`,
      })
      .from(savingsMovements)
      .where(eq(savingsMovements.goalId, goal.id))
    if (d.kind === "withdraw" && !canSubtractAmount(Number(totals.balance), amount)) {
      return { ok: false, error: "No podés retirar más de lo que tiene el sobre" }
    }
    if (d.kind === "withdraw" && usd !== null && !canSubtractAmount(Number(totals.usdBalance), usd)) {
      return { ok: false, error: "No podés retirar más dólares de los que tiene el sobre" }
    }

    await tx.insert(savingsMovements).values({
      goalId: goal.id,
      month: currentMonth(),
      amount: (sign * amount).toFixed(2),
      usd: usd === null ? null : (sign * usd).toFixed(2),
      note: d.note ?? "",
      source: "manual",
    })
    return { ok: true }
  })
  if (result.ok) refresh()
  return result
}

export async function deleteSavingsMovement(id: number): Promise<ActionResult> {
  await requireSession()
  const result = await withTransaction(async (tx): Promise<ActionResult> => {
    const [movement] = await tx.select().from(savingsMovements).where(eq(savingsMovements.id, id))
    if (!movement) return { ok: false, error: "El movimiento ya no existe" }
    if (movement.source === "month_close") {
      return { ok: false, error: "Los aportes del cierre se modifican al reabrir el mes" }
    }

    const [goal] = await tx.select().from(savingsGoals).where(eq(savingsGoals.id, movement.goalId)).for("update")
    if (!goal) return { ok: false, error: "El sobre ya no existe" }
    const [totals] = await tx
      .select({
        balance: sql<string>`coalesce(sum(${savingsMovements.amount}), 0)`,
        usdBalance: sql<string>`coalesce(sum(${savingsMovements.usd}), 0)`,
      })
      .from(savingsMovements)
      .where(eq(savingsMovements.goalId, goal.id))
    if (!canSubtractAmount(Number(totals.balance), Number(movement.amount))) {
      return { ok: false, error: "Deshacer este depósito dejaría el sobre en negativo" }
    }
    if (!canSubtractAmount(Number(totals.usdBalance), Number(movement.usd ?? 0))) {
      return { ok: false, error: "Deshacer este depósito dejaría los dólares del sobre en negativo" }
    }

    await tx.delete(savingsMovements).where(eq(savingsMovements.id, id))
    return { ok: true }
  })
  if (result.ok) refresh()
  return result
}

// --- Presupuestos ----------------------------------------------------------

export type BudgetAllocationInput = {
  categoryId: number
  amount: number | null
}

export type BudgetsInput = {
  total: number | null
  categoryBudgets: BudgetAllocationInput[]
}

const budgetsSchema = z.object({
  total: z.number().finite().nonnegative().nullable(),
  categoryBudgets: z
    .array(
      z.object({
        categoryId: z.number().int().positive(),
        amount: z.number().finite().nonnegative().nullable(),
      })
    )
    .max(100),
})

/** Guarda o borra el presupuesto total y por categorías de un mes, en una transacción. */
export async function saveBudgets(month: string, input: BudgetsInput): Promise<ActionResult> {
  await requireSession()
  if (!isValidMonth(month)) return { ok: false, error: "Mes inválido" }
  const parsed = budgetsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  if (new Set(parsed.data.categoryBudgets.map((item) => item.categoryId)).size !== parsed.data.categoryBudgets.length) {
    return { ok: false, error: "Hay categorías repetidas" }
  }

  const result = await withTransaction(async (tx): Promise<ActionResult> => {
    if (parsed.data.categoryBudgets.length > 0) {
      const rows = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(inArray(categories.id, parsed.data.categoryBudgets.map((item) => item.categoryId)))
      if (rows.length !== parsed.data.categoryBudgets.length) {
        return { ok: false, error: "Una de las categorías ya no existe" }
      }
    }

    if (parsed.data.total === null) {
      await tx.delete(budgets).where(eq(budgets.month, month))
    } else {
      await tx
        .insert(budgets)
        .values({ month, amount: parsed.data.total.toFixed(2) })
        .onConflictDoUpdate({ target: budgets.month, set: { amount: parsed.data.total.toFixed(2) } })
    }

    for (const item of parsed.data.categoryBudgets) {
      if (item.amount === null) {
        await tx
          .delete(categoryBudgets)
          .where(and(eq(categoryBudgets.month, month), eq(categoryBudgets.categoryId, item.categoryId)))
      } else {
        await tx
          .insert(categoryBudgets)
          .values({ month, categoryId: item.categoryId, amount: item.amount.toFixed(2) })
          .onConflictDoUpdate({
            target: [categoryBudgets.month, categoryBudgets.categoryId],
            set: { amount: item.amount.toFixed(2) },
          })
      }
    }
    return { ok: true }
  })
  if (!result.ok) return result
  refresh()
  return { ok: true }
}

// --- Dólar ----------------------------------------------------------------

export async function setUsdKind(kind: string): Promise<ActionResult> {
  await requireSession()
  if (!isUsdKind(kind)) return { ok: false, error: "Dólar inválido" }
  await db
    .insert(appSettings)
    .values({ key: "usd_kind", value: kind })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: kind } })
  refresh()
  return { ok: true }
}

export type CloseAllocation = {
  goalId: number
  amount: number
  usd?: number
}

export function toCents(value: number) {
  return Math.round(value * 100)
}

export function canSubtractAmount(balance: number, amount: number) {
  return toCents(balance) - toCents(amount) >= 0
}

/** Calcula con enteros para evitar errores de punto flotante al validar el sobrante. */
export function closeMonthMath(closing: number, allocations: CloseAllocation[]) {
  const closingCents = toCents(closing)
  const allocatedCents = allocations.reduce((total, allocation) => total + toCents(allocation.amount), 0)
  const remainingCents = closingCents - allocatedCents
  return {
    closingCents,
    allocatedCents,
    remainingCents,
    remaining: remainingCents / 100,
    exceedsClosing: remainingCents < 0,
  }
}

export function budgetStatus(spent: number, budget: number) {
  const budgetCents = Math.round(budget * 100)
  const spentCents = Math.round(spent * 100)
  const remainingCents = budgetCents - spentCents
  const percent = budgetCents > 0 ? (spentCents / budgetCents) * 100 : 0
  return {
    percent,
    remaining: remainingCents / 100,
    over: remainingCents < 0,
    usedAll: remainingCents === 0,
  }
}

export function previousPaceCutoff(
  currentStart: Date,
  previousStart: Date,
  previousEnd: Date,
  now: Date
) {
  const cutoff = new Date(previousStart.getTime() + (now.getTime() - currentStart.getTime()))
  return new Date(Math.min(cutoff.getTime(), previousEnd.getTime()))
}

export function paceStatus(spent: number, previousSpent: number, day: number, daysInMonth: number) {
  if (day < 1 || daysInMonth < 1) throw new Error("Fechas inválidas para calcular el ritmo")
  const projected = (spent / day) * daysInMonth
  const change = previousSpent > 0 ? ((spent - previousSpent) / previousSpent) * 100 : null
  return {
    projected,
    change,
    faster: change !== null && change > 10,
    projectedOverPrevious: previousSpent > 0 && projected > previousSpent,
  }
}

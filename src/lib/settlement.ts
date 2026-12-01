import type {
  CategoryTotal,
  Deposit,
  Expense,
  ExpenseCategory,
  MemberBalance,
  Settlement,
  SettlementSuggestion,
  TourMember,
  TourSummary,
} from '@/types/tour'

const EPSILON = 0.5

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function getMemberPartySize(member: { party_size?: number | null }): number {
  const n = Number(member.party_size)
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1
}

export function calculateTourSummary(
  members: TourMember[],
  deposits: Deposit[],
  expenses: Expense[],
  settlements: Settlement[]
): TourSummary {
  const balanceMap = new Map<string, MemberBalance>()
  let totalHeadcount = 0

  for (const m of members) {
    const partySize = getMemberPartySize(m)
    totalHeadcount += partySize
    balanceMap.set(m.user_id, {
      userId: m.user_id,
      profile: m.profile,
      role: m.role,
      partySize,
      companionNames: m.companion_names ?? null,
      totalDeposited: 0,
      totalPersonalPaid: 0,
      totalFundSpentBy: 0,
      totalContributed: 0,
      totalShare: 0,
      settledOut: 0,
      settledIn: 0,
      rawNetBalance: 0,
      currentBalance: 0,
    })
  }

  let totalFundDeposited = 0
  for (const d of deposits) {
    const amt = Number(d.amount) || 0
    totalFundDeposited += amt
    const entry = balanceMap.get(d.member_id)
    if (entry) {
      entry.totalDeposited += amt
    }
  }

  let totalExpense = 0
  let totalFundSpent = 0
  let totalPersonalSpent = 0

  const categoryMap = new Map<ExpenseCategory, { amount: number; count: number }>()

  for (const e of expenses) {
    const amt = Number(e.amount) || 0
    totalExpense += amt

    const catStats = categoryMap.get(e.category) ?? { amount: 0, count: 0 }
    catStats.amount += amt
    catStats.count += 1
    categoryMap.set(e.category, catStats)

    const payer = balanceMap.get(e.paid_by)
    if (e.payment_source === 'fund') {
      totalFundSpent += amt
      if (payer) payer.totalFundSpentBy += amt
    } else {
      totalPersonalSpent += amt
      if (payer) payer.totalPersonalPaid += amt
    }

    if (e.splits && e.splits.length > 0) {
      for (const s of e.splits) {
        const shareAmt = Number(s.share_amount) || 0
        const memberEntry = balanceMap.get(s.member_id)
        if (memberEntry) {
          memberEntry.totalShare += shareAmt
        }
      }
    } else if (totalHeadcount > 0) {
      for (const entry of balanceMap.values()) {
        entry.totalShare += (amt * entry.partySize) / totalHeadcount
      }
    }
  }

  let fundSettledOut = 0
  let fundSettledIn = 0

  for (const st of settlements) {
    const amt = Number(st.amount) || 0
    if (st.from_type === 'fund') {
      fundSettledOut += amt
    } else if (st.from_member_id) {
      const sender = balanceMap.get(st.from_member_id)
      if (sender) sender.settledOut += amt
    }

    if (st.to_type === 'fund') {
      fundSettledIn += amt
    } else if (st.to_member_id) {
      const receiver = balanceMap.get(st.to_member_id)
      if (receiver) receiver.settledIn += amt
    }
  }

  const remainingFundBeforeSettlements = round2(totalFundDeposited - totalFundSpent)
  const remainingFundCash = round2(
    remainingFundBeforeSettlements - fundSettledOut + fundSettledIn
  )

  const memberBalances: MemberBalance[] = []
  for (const entry of balanceMap.values()) {
    entry.totalDeposited = round2(entry.totalDeposited)
    entry.totalPersonalPaid = round2(entry.totalPersonalPaid)
    entry.totalFundSpentBy = round2(entry.totalFundSpentBy)
    entry.totalContributed = round2(entry.totalDeposited + entry.totalPersonalPaid)
    entry.totalShare = round2(entry.totalShare)
    entry.settledOut = round2(entry.settledOut)
    entry.settledIn = round2(entry.settledIn)
    entry.rawNetBalance = round2(entry.totalContributed - entry.totalShare)
    entry.currentBalance = round2(
      entry.rawNetBalance + entry.settledOut - entry.settledIn
    )
    memberBalances.push(entry)
  }

  memberBalances.sort((a, b) => b.currentBalance - a.currentBalance)

  type Node = {
    type: 'member' | 'fund'
    id: string | null
    name: string
    amount: number
  }

  const payers: Node[] = []
  const receivers: Node[] = []

  if (remainingFundCash > EPSILON) {
    payers.push({
      type: 'fund',
      id: null,
      name: 'Tour Fund (Remaining Cash)',
      amount: remainingFundCash,
    })
  } else if (remainingFundCash < -EPSILON) {
    receivers.push({
      type: 'fund',
      id: null,
      name: 'Tour Fund Deficit',
      amount: Math.abs(remainingFundCash),
    })
  }

  for (const mb of memberBalances) {
    if (mb.currentBalance > EPSILON) {
      receivers.push({
        type: 'member',
        id: mb.userId,
        name: mb.profile.full_name,
        amount: mb.currentBalance,
      })
    } else if (mb.currentBalance < -EPSILON) {
      payers.push({
        type: 'member',
        id: mb.userId,
        name: mb.profile.full_name,
        amount: Math.abs(mb.currentBalance),
      })
    }
  }

  payers.sort((a, b) => {
    if (a.type === 'fund' && b.type !== 'fund') return -1
    if (b.type === 'fund' && a.type !== 'fund') return 1
    return b.amount - a.amount
  })
  receivers.sort((a, b) => b.amount - a.amount)

  const suggestedTransfers: SettlementSuggestion[] = []
  let i = 0
  let j = 0

  while (i < payers.length && j < receivers.length) {
    const payer = payers[i]
    const receiver = receivers[j]
    const transfer = round2(Math.min(payer.amount, receiver.amount))

    if (transfer >= EPSILON) {
      suggestedTransfers.push({
        fromType: payer.type,
        fromMemberId: payer.id,
        fromName: payer.name,
        toType: receiver.type,
        toMemberId: receiver.id,
        toName: receiver.name,
        amount: transfer,
      })
    }

    payer.amount = round2(payer.amount - transfer)
    receiver.amount = round2(receiver.amount - transfer)

    if (payer.amount < EPSILON) i++
    if (receiver.amount < EPSILON) j++
  }

  const categoryBreakdown: CategoryTotal[] = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({
      category,
      amount: round2(stats.amount),
      count: stats.count,
      percentage: totalExpense > 0 ? round2((stats.amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  const isFullySettled =
    suggestedTransfers.length === 0 &&
    Math.abs(remainingFundCash) < EPSILON &&
    memberBalances.every((m) => Math.abs(m.currentBalance) < EPSILON)

  return {
    totalExpense: round2(totalExpense),
    totalFundDeposited: round2(totalFundDeposited),
    totalFundSpent: round2(totalFundSpent),
    totalPersonalSpent: round2(totalPersonalSpent),
    remainingFundBeforeSettlements,
    remainingFundCash,
    totalHeadcount,
    perPersonAverage:
      totalHeadcount > 0 ? round2(totalExpense / totalHeadcount) : 0,
    memberBalances,
    suggestedTransfers,
    categoryBreakdown,
    isFullySettled,
  }
}

export function buildWeightedSplits(
  amount: number,
  participants: Array<{ member_id: string; weight: number }>
): Array<{ member_id: string; share_amount: number }> {
  const valid = participants
    .map((p) => ({
      member_id: p.member_id,
      weight: Math.max(1, Math.floor(Number(p.weight) || 1)),
    }))
  if (valid.length === 0) return []

  const totalWeight = valid.reduce((sum, p) => sum + p.weight, 0)
  const totalPaisa = Math.round(amount * 100)

  const raw = valid.map((p) => {
    const exact = (totalPaisa * p.weight) / totalWeight
    const floorVal = Math.floor(exact)
    return {
      member_id: p.member_id,
      paisa: floorVal,
      remainder: exact - floorVal,
    }
  })

  let leftover = totalPaisa - raw.reduce((s, r) => s + r.paisa, 0)
  const order = raw
    .map((r, idx) => ({ idx, remainder: r.remainder }))
    .sort((a, b) => b.remainder - a.remainder)

  for (let k = 0; k < leftover && k < order.length; k++) {
    raw[order[k].idx].paisa += 1
  }

  return raw.map((r) => ({
    member_id: r.member_id,
    share_amount: r.paisa / 100,
  }))
}

export function buildEqualSplits(
  amount: number,
  memberIds: string[]
): Array<{ member_id: string; share_amount: number }> {
  return buildWeightedSplits(
    amount,
    memberIds.map((member_id) => ({ member_id, weight: 1 }))
  )
}

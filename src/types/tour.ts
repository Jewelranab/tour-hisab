export type TourStatus = 'active' | 'completed'
export type MemberRole = 'admin' | 'member'
export type PaymentSource = 'personal' | 'fund'
export type SplitType = 'equal_all' | 'selected' | 'custom'
export type ExpenseCategory =
  | 'transport'
  | 'hotel'
  | 'food'
  | 'activity'
  | 'shopping'
  | 'other'

export interface Profile {
  id: string
  full_name: string
  email: string
  phone: string | null
  avatar_color: string
  created_at: string
}

export interface Tour {
  id: string
  title: string
  destination: string | null
  description: string | null
  start_date: string | null
  end_date: string | null
  status: TourStatus
  invite_code: string
  created_by: string
  created_at: string
}

export interface TourMember {
  id: string
  tour_id: string
  user_id: string
  role: MemberRole
  party_size: number
  companion_names: string | null
  joined_at: string
  profile: Profile
}

export interface Deposit {
  id: string
  tour_id: string
  member_id: string
  amount: number
  note: string | null
  deposited_at: string
  recorded_by: string
  created_at: string
}

export interface ExpenseSplit {
  id: string
  expense_id: string
  tour_id: string
  member_id: string
  share_amount: number
}

export interface Expense {
  id: string
  tour_id: string
  title: string
  category: ExpenseCategory
  amount: number
  payment_source: PaymentSource
  paid_by: string
  split_type: SplitType
  expense_at: string
  note: string | null
  created_by: string
  created_at: string
  splits: ExpenseSplit[]
}

export interface Settlement {
  id: string
  tour_id: string
  from_type: 'member' | 'fund'
  from_member_id: string | null
  to_type: 'member' | 'fund'
  to_member_id: string | null
  amount: number
  note: string | null
  settled_at: string
  recorded_by: string
  created_at: string
}

export interface MemberBalance {
  userId: string
  profile: Profile
  role: MemberRole
  partySize: number
  companionNames: string | null
  totalDeposited: number
  totalPersonalPaid: number
  totalFundSpentBy: number
  totalContributed: number
  totalShare: number
  settledOut: number
  settledIn: number
  rawNetBalance: number
  currentBalance: number
}

export interface SettlementSuggestion {
  fromType: 'member' | 'fund'
  fromMemberId: string | null
  fromName: string
  toType: 'member' | 'fund'
  toMemberId: string | null
  toName: string
  amount: number
}

export interface CategoryTotal {
  category: ExpenseCategory
  amount: number
  percentage: number
  count: number
}

export interface TourSummary {
  totalExpense: number
  totalFundDeposited: number
  totalFundSpent: number
  totalPersonalSpent: number
  remainingFundBeforeSettlements: number
  remainingFundCash: number
  totalHeadcount: number
  perPersonAverage: number
  memberBalances: MemberBalance[]
  suggestedTransfers: SettlementSuggestion[]
  categoryBreakdown: CategoryTotal[]
  isFullySettled: boolean
}

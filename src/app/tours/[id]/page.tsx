import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireUserProfile } from '@/lib/supabase/profile'
import { TourDashboardClient } from '@/components/TourDashboardClient'
import type {
  Deposit,
  Expense,
  ExpenseSplit,
  Profile,
  Settlement,
  Tour,
  TourMember,
} from '@/types/tour'

export const dynamic = 'force-dynamic'

export default async function TourDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { userId, profile } = await requireUserProfile()
  const { id: tourId } = await params
  const supabase = await createClient()

  const { data: tourData } = await supabase
    .from('tours')
    .select('*')
    .eq('id', tourId)
    .maybeSingle()

  if (!tourData) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-light-surface">
        <div className="max-w-md w-full bg-light-surface-container-lowest rounded-2xl border border-light-outline-variant/60 p-8 text-center flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
              warning
            </span>
          </div>
          <h1 className="text-[20px] font-semibold text-light-on-surface">
            Tour Not Found
          </h1>
          <p className="text-[14px] text-light-on-surface-variant">
            You may not be a member of this tour, or it has been deleted. Join with an invite code from the home page.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container text-[14px] font-semibold transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_back
            </span>
            Back to Home
          </Link>
        </div>
      </main>
    )
  }

  const [membersRes, depositsRes, expensesRes, splitsRes, settlementsRes] =
    await Promise.all([
      supabase
        .from('tour_members')
        .select('id, tour_id, user_id, role, party_size, companion_names, joined_at, profile:profiles(*)')
        .eq('tour_id', tourId)
        .order('joined_at', { ascending: true }),
      supabase
        .from('deposits')
        .select('*')
        .eq('tour_id', tourId)
        .order('deposited_at', { ascending: false }),
      supabase
        .from('expenses')
        .select('*')
        .eq('tour_id', tourId)
        .order('expense_at', { ascending: false }),
      supabase.from('expense_splits').select('*').eq('tour_id', tourId),
      supabase
        .from('settlements')
        .select('*')
        .eq('tour_id', tourId)
        .order('settled_at', { ascending: false }),
    ])

  const members: TourMember[] = (membersRes.data ?? [])
    .map((row) => {
      const prof = Array.isArray(row.profile) ? row.profile[0] : row.profile
      if (!prof) return null
      return {
        id: row.id,
        tour_id: row.tour_id,
        user_id: row.user_id,
        role: row.role as 'admin' | 'member',
        party_size: Math.max(1, Number(row.party_size) || 1),
        companion_names: row.companion_names ?? null,
        joined_at: row.joined_at,
        profile: prof as Profile,
      }
    })
    .filter((item): item is TourMember => item !== null)

  const deposits: Deposit[] = (depositsRes.data ?? []).map((d) => ({
    ...d,
    amount: Number(d.amount),
  })) as Deposit[]

  const splitsByExpense = new Map<string, ExpenseSplit[]>()
  for (const s of splitsRes.data ?? []) {
    const arr = splitsByExpense.get(s.expense_id) ?? []
    arr.push({ ...s, share_amount: Number(s.share_amount) } as ExpenseSplit)
    splitsByExpense.set(s.expense_id, arr)
  }

  const expenses: Expense[] = (expensesRes.data ?? []).map((e) => ({
    ...e,
    amount: Number(e.amount),
    splits: splitsByExpense.get(e.id) ?? [],
  })) as Expense[]

  const settlements: Settlement[] = (settlementsRes.data ?? []).map((st) => ({
    ...st,
    amount: Number(st.amount),
  })) as Settlement[]

  return (
    <TourDashboardClient
      currentUserId={userId}
      currentProfile={profile}
      initialTour={tourData as Tour}
      initialMembers={members}
      initialDeposits={deposits}
      initialExpenses={expenses}
      initialSettlements={settlements}
    />
  )
}

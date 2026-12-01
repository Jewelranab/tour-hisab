import { createClient } from '@/lib/supabase/server'
import { requireUserProfile } from '@/lib/supabase/profile'
import { ToursHomeClient, type TourCardItem } from '@/components/ToursHomeClient'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const { userId, profile } = await requireUserProfile()
  const supabase = await createClient()

  const { data: toursData } = await supabase
    .from('tours')
    .select('*')
    .order('created_at', { ascending: false })

  const tours = toursData ?? []
  const tourIds = tours.map((t) => t.id)

  const memberCounts = new Map<string, number>()
  const expenseTotals = new Map<string, number>()
  const depositTotals = new Map<string, number>()
  const myRoles = new Map<string, 'admin' | 'member'>()

  if (tourIds.length > 0) {
    const [membersRes, expensesRes, depositsRes] = await Promise.all([
      supabase
        .from('tour_members')
        .select('tour_id, user_id, role, party_size')
        .in('tour_id', tourIds),
      supabase
        .from('expenses')
        .select('tour_id, amount')
        .in('tour_id', tourIds),
      supabase
        .from('deposits')
        .select('tour_id, amount')
        .in('tour_id', tourIds),
    ])

    for (const m of membersRes.data ?? []) {
      const size = Math.max(1, Number(m.party_size) || 1)
      memberCounts.set(m.tour_id, (memberCounts.get(m.tour_id) ?? 0) + size)
      if (m.user_id === userId) {
        myRoles.set(m.tour_id, m.role as 'admin' | 'member')
      }
    }

    for (const e of expensesRes.data ?? []) {
      expenseTotals.set(
        e.tour_id,
        (expenseTotals.get(e.tour_id) ?? 0) + Number(e.amount || 0)
      )
    }

    for (const d of depositsRes.data ?? []) {
      depositTotals.set(
        d.tour_id,
        (depositTotals.get(d.tour_id) ?? 0) + Number(d.amount || 0)
      )
    }
  }

  const items: TourCardItem[] = tours.map((t) => ({
    ...t,
    memberCount: memberCounts.get(t.id) ?? 1,
    totalExpense: expenseTotals.get(t.id) ?? 0,
    totalDeposited: depositTotals.get(t.id) ?? 0,
    myRole: myRoles.get(t.id) ?? 'member',
  }))

  return <ToursHomeClient profile={profile} initialTours={items} />
}

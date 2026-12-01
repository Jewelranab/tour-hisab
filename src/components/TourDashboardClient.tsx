'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  buildWeightedSplits,
  calculateTourSummary,
  getMemberPartySize,
} from '@/lib/settlement'
import {
  EXPENSE_CATEGORIES,
  formatDate,
  formatDateTime,
  formatNumber,
  formatTaka,
  getInitials,
} from '@/lib/format'
import { LanguageToggle, useLanguage } from '@/lib/i18n'
import { TourEntryView } from '@/components/TourEntryView'
import type {
  Deposit,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  Profile,
  Settlement,
  SettlementSuggestion,
  Tour,
  TourMember,
} from '@/types/tour'

type SectionId = 'dashboard' | 'entry' | 'settlement'

interface TourDashboardClientProps {
  currentUserId: string
  currentProfile: Profile
  initialTour: Tour
  initialMembers: TourMember[]
  initialDeposits: Deposit[]
  initialExpenses: Expense[]
  initialSettlements: Settlement[]
}

export function TourDashboardClient({
  currentUserId,
  currentProfile,
  initialTour,
  initialMembers,
  initialDeposits,
  initialExpenses,
  initialSettlements,
}: TourDashboardClientProps) {
  const router = useRouter()
  const { lang, t } = useLanguage()
  const [tour, setTour] = useState<Tour>(initialTour)
  const [members, setMembers] = useState<TourMember[]>(initialMembers)
  const [deposits, setDeposits] = useState<Deposit[]>(initialDeposits)
  const [expenses, setExpenses] = useState<Expense[]>(initialExpenses)
  const [settlements, setSettlements] = useState<Settlement[]>(initialSettlements)

  const [activeSection, setActiveSection] = useState<SectionId>('dashboard')
  const [entryDefaultMode, setEntryDefaultMode] = useState<'expense' | 'deposit'>('expense')
  const [copiedShare, setCopiedShare] = useState(false)
  const [togglingStatus, setTogglingStatus] = useState(false)
  const [settlingKey, setSettlingKey] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [expandedExpenseId, setExpandedExpenseId] = useState<string | null>(null)

  // Companion / Party size modal state
  const [editingMember, setEditingMember] = useState<TourMember | null>(null)
  const [extraCompanions, setExtraCompanions] = useState(0)
  const [companionNamesInput, setCompanionNamesInput] = useState('')
  const [recalcExisting, setRecalcExisting] = useState(true)
  const [savingCompanions, setSavingCompanions] = useState(false)
  const [companionError, setCompanionError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [filterCategory, setFilterCategory] = useState<'all' | ExpenseCategory>('all')

  const memberMap = useMemo(() => {
    const map = new Map<string, TourMember>()
    for (const m of members) map.set(m.user_id, m)
    return map
  }, [members])

  const isAdmin = memberMap.get(currentUserId)?.role === 'admin'

  const summary = useMemo(
    () => calculateTourSummary(members, deposits, expenses, settlements),
    [members, deposits, expenses, settlements]
  )

  const myBalance = useMemo(
    () => summary.memberBalances.find((m) => m.userId === currentUserId),
    [summary.memberBalances, currentUserId]
  )

  const reloadTourData = useCallback(async () => {
    const supabase = createClient()
    const [
      tourRes,
      membersRes,
      depositsRes,
      expensesRes,
      splitsRes,
      settlementsRes,
    ] = await Promise.all([
      supabase.from('tours').select('*').eq('id', tour.id).single(),
      supabase
        .from('tour_members')
        .select('id, tour_id, user_id, role, party_size, companion_names, joined_at, profile:profiles(*)')
        .eq('tour_id', tour.id)
        .order('joined_at', { ascending: true }),
      supabase
        .from('deposits')
        .select('*')
        .eq('tour_id', tour.id)
        .order('deposited_at', { ascending: false }),
      supabase
        .from('expenses')
        .select('*')
        .eq('tour_id', tour.id)
        .order('expense_at', { ascending: false }),
      supabase.from('expense_splits').select('*').eq('tour_id', tour.id),
      supabase
        .from('settlements')
        .select('*')
        .eq('tour_id', tour.id)
        .order('settled_at', { ascending: false }),
    ])

    if (tourRes.data) setTour(tourRes.data as Tour)

    if (membersRes.data) {
      const normalized: TourMember[] = membersRes.data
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
      setMembers(normalized)
    }

    if (depositsRes.data) {
      setDeposits(
        depositsRes.data.map((d) => ({ ...d, amount: Number(d.amount) })) as Deposit[]
      )
    }

    if (expensesRes.data) {
      const splitsByExpense = new Map<string, ExpenseSplit[]>()
      for (const s of splitsRes.data ?? []) {
        const arr = splitsByExpense.get(s.expense_id) ?? []
        arr.push({ ...s, share_amount: Number(s.share_amount) } as ExpenseSplit)
        splitsByExpense.set(s.expense_id, arr)
      }
      setExpenses(
        expensesRes.data.map((e) => ({
          ...e,
          amount: Number(e.amount),
          splits: splitsByExpense.get(e.id) ?? [],
        })) as Expense[]
      )
    }

    if (settlementsRes.data) {
      setSettlements(
        settlementsRes.data.map((st) => ({
          ...st,
          amount: Number(st.amount),
        })) as Settlement[]
      )
    }
  }, [tour.id])

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel(`tour-live-${tour.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses', filter: `tour_id=eq.${tour.id}` },
        () => reloadTourData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expense_splits', filter: `tour_id=eq.${tour.id}` },
        () => reloadTourData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'deposits', filter: `tour_id=eq.${tour.id}` },
        () => reloadTourData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'settlements', filter: `tour_id=eq.${tour.id}` },
        () => reloadTourData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tour_members', filter: `tour_id=eq.${tour.id}` },
        () => reloadTourData()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tours', filter: `id=eq.${tour.id}` },
        () => reloadTourData()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [tour.id, reloadTourData])

  function openCompanionModal(member: TourMember) {
    setEditingMember(member)
    setExtraCompanions(Math.max(0, getMemberPartySize(member) - 1))
    setCompanionNamesInput(member.companion_names ?? '')
    setRecalcExisting(true)
    setCompanionError(null)
  }

  async function handleSaveCompanions(e: React.FormEvent) {
    e.preventDefault()
    if (!editingMember) return

    const newPartySize = Math.max(1, Math.min(50, 1 + Math.max(0, Math.floor(extraCompanions))))
    setSavingCompanions(true)
    setCompanionError(null)

    try {
      const supabase = createClient()
      const { error: updErr } = await supabase
        .from('tour_members')
        .update({
          party_size: newPartySize,
          companion_names: companionNamesInput.trim() || null,
        })
        .eq('id', editingMember.id)

      if (updErr) {
        setCompanionError(
          updErr.message ||
            t('Could not update companions.', 'সাথীর তথ্য আপডেট করতে সমস্যা হয়েছে।')
        )
        return
      }

      // Recalculate existing equal_all & selected expense splits using updated headcount weights
      if (recalcExisting && expenses.length > 0) {
        const updatedMembers = members.map((m) =>
          m.id === editingMember.id ? { ...m, party_size: newPartySize } : m
        )
        const weightByUser = new Map<string, number>()
        for (const m of updatedMembers) {
          weightByUser.set(m.user_id, getMemberPartySize(m))
        }

        const expensesToRecalc = expenses.filter(
          (exp) => exp.split_type === 'equal_all' || exp.split_type === 'selected'
        )

        for (const exp of expensesToRecalc) {
          const participantIds =
            exp.split_type === 'equal_all'
              ? updatedMembers.map((m) => m.user_id)
              : exp.splits.length > 0
                ? exp.splits.map((s) => s.member_id)
                : updatedMembers.map((m) => m.user_id)

          const newSplits = buildWeightedSplits(
            exp.amount,
            participantIds.map((uid) => ({
              member_id: uid,
              weight: weightByUser.get(uid) ?? 1,
            }))
          )

          await supabase.from('expense_splits').delete().eq('expense_id', exp.id)
          if (newSplits.length > 0) {
            await supabase.from('expense_splits').insert(
              newSplits.map((s) => ({
                expense_id: exp.id,
                tour_id: tour.id,
                member_id: s.member_id,
                share_amount: s.share_amount,
              }))
            )
          }
        }
      }

      setEditingMember(null)
      await reloadTourData()
    } catch {
      setCompanionError(
        t('Could not save changes.', 'পরিবর্তন সেভ করতে সমস্যা হয়েছে।')
      )
    } finally {
      setSavingCompanions(false)
    }
  }

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  async function handleShareLink() {
    const link = `${window.location.origin}/join/${tour.invite_code}`
    const shareText = `${tour.title} — ${t('Code', 'কোড')}: ${tour.invite_code}\n${link}`
    try {
      await navigator.clipboard.writeText(link)
      setCopiedShare(true)
      setTimeout(() => setCopiedShare(false), 2400)
    } catch {
      window.prompt(t('Copy invite link:', 'লিংক কপি করুন:'), shareText)
    }
  }

  async function toggleTourStatus() {
    if (!isAdmin) return
    setTogglingStatus(true)
    try {
      const nextStatus = tour.status === 'active' ? 'completed' : 'active'
      const supabase = createClient()
      const { error } = await supabase
        .from('tours')
        .update({ status: nextStatus })
        .eq('id', tour.id)

      if (!error) {
        setTour((prev) => ({ ...prev, status: nextStatus }))
        if (nextStatus === 'completed') setActiveSection('settlement')
      }
    } finally {
      setTogglingStatus(false)
    }
  }

  async function handleRecordSettlement(item: SettlementSuggestion, idx: number) {
    const key = `${item.fromType}-${item.fromMemberId ?? 'fund'}-${item.toType}-${item.toMemberId ?? 'fund'}-${idx}`
    setSettlingKey(key)
    try {
      const supabase = createClient()
      const { error } = await supabase.from('settlements').insert({
        tour_id: tour.id,
        from_type: item.fromType,
        from_member_id: item.fromMemberId,
        to_type: item.toType,
        to_member_id: item.toMemberId,
        amount: item.amount,
        note: 'Settlement recorded from dashboard',
        recorded_by: currentUserId,
      })
      if (!error) await reloadTourData()
    } finally {
      setSettlingKey(null)
    }
  }

  async function handleDeleteExpense(expenseId: string) {
    if (
      !window.confirm(
        t('Delete this expense entry?', 'এই খরচের এন্ট্রিটি কি মুছে ফেলতে চান?')
      )
    )
      return
    setDeletingId(expenseId)
    try {
      const supabase = createClient()
      await supabase.from('expenses').delete().eq('id', expenseId)
      await reloadTourData()
    } finally {
      setDeletingId(null)
    }
  }

  async function handleDeleteDeposit(depositId: string) {
    if (
      !window.confirm(
        t('Delete this deposit entry?', 'এই জমার এন্ট্রিটি কি মুছে ফেলতে চান?')
      )
    )
      return
    setDeletingId(depositId)
    try {
      const supabase = createClient()
      await supabase.from('deposits').delete().eq('id', depositId)
      await reloadTourData()
    } finally {
      setDeletingId(null)
    }
  }

  async function handleDeleteSettlement(settlementId: string) {
    if (
      !window.confirm(
        t('Undo this settlement payment?', 'এই পরিশোধের রেকর্ডটি কি বাতিল করতে চান?')
      )
    )
      return
    setDeletingId(settlementId)
    try {
      const supabase = createClient()
      await supabase.from('settlements').delete().eq('id', settlementId)
      await reloadTourData()
    } finally {
      setDeletingId(null)
    }
  }

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return expenses.filter((e) => {
      if (filterCategory !== 'all' && e.category !== filterCategory) return false
      if (q) {
        const payerName =
          e.payment_source === 'fund'
            ? t('tour fund', 'ট্যুর ফান্ড')
            : memberMap.get(e.paid_by)?.profile.full_name.toLowerCase() ?? ''
        const match =
          e.title.toLowerCase().includes(q) ||
          (e.note ?? '').toLowerCase().includes(q) ||
          payerName.includes(q)
        if (!match) return false
      }
      return true
    })
  }, [expenses, filterCategory, searchQuery, memberMap, t])

  const getMemberName = (userId: string | null, type: 'member' | 'fund' = 'member') => {
    if (type === 'fund' || !userId) return t('Tour Fund', 'ট্যুর ফান্ড')
    return memberMap.get(userId)?.profile.full_name ?? t('Unknown Member', 'অজানা সদস্য')
  }

  const getTransferPartyName = (
    type: 'member' | 'fund',
    memberId: string | null,
    fallback: string
  ) => {
    if (type === 'fund') {
      return t('Tour Fund (Remaining Cash)', 'ট্যুর ফান্ড (অবশিষ্ট ক্যাশ)')
    }
    return memberId ? getMemberName(memberId) : fallback
  }

  const dateSubtitle = useMemo(() => {
    const suffix = t('Shared ledger visible to all members', 'সবার জন্য উন্মুক্ত হিসাব')
    if (tour.start_date && tour.end_date) {
      return `${formatDate(tour.start_date, lang)} – ${formatDate(tour.end_date, lang)} • ${suffix}`
    }
    if (tour.start_date) {
      return `${formatDate(tour.start_date, lang)} • ${suffix}`
    }
    return `${tour.destination ? `${tour.destination} • ` : ''}${suffix}`
  }, [tour.start_date, tour.end_date, tour.destination, lang, t])

  const openEntry = (mode: 'expense' | 'deposit' = 'expense') => {
    setEntryDefaultMode(mode)
    setActiveSection('entry')
  }

  const avatarStyleForBalance = (balance: number, isSelf: boolean) => {
    if (isSelf) return 'bg-light-primary-container text-light-on-primary-container'
    if (balance >= 0.5) return 'bg-light-secondary-container text-light-on-secondary-container'
    if (balance <= -0.5) return 'bg-light-error-container text-light-on-error-container'
    return 'bg-light-surface-container-high text-light-on-surface'
  }

  const headcountBadge =
    summary.totalHeadcount !== members.length
      ? `${formatNumber(summary.totalHeadcount, lang)} ${t('people', 'জন')} (${formatNumber(members.length, lang)} ${t('groups', 'গ্রুপ')})`
      : `${formatNumber(summary.totalHeadcount, lang)} ${t('people', 'জন')}`

  return (
    <div className="min-h-screen flex bg-light-surface pb-20 lg:pb-0">
      {/* Persistent Left Sidebar */}
      <aside className="no-print hidden lg:flex w-64 shrink-0 min-h-screen sticky top-0 h-screen bg-light-surface-container-lowest border-r border-light-outline-variant/60 flex-col justify-between p-6">
        <div className="flex flex-col gap-7">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                luggage
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[16px] font-semibold text-light-on-surface leading-tight">
                {t('TourHishab', 'ভ্রমণহিসাব')}
              </span>
              <span className="text-[11px] font-medium text-light-on-surface-variant">
                {t('Tour Ledger', 'TourHishab')}
              </span>
            </div>
          </Link>

          {/* Active Tour Pill */}
          <div className="p-4 rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-light-on-surface-variant">
                {tour.status === 'completed'
                  ? t('Completed Tour', 'সম্পন্ন ট্যুর')
                  : t('Active Tour', 'চলমান ট্যুর')}
              </span>
              <span
                role="status"
                aria-label="Tour status"
                className={`inline-block w-2.5 h-2.5 rounded-full ${
                  tour.status === 'completed' ? 'bg-light-outline' : 'bg-success'
                }`}
              />
            </div>
            <p className="text-[15px] font-semibold text-light-on-surface line-clamp-1">
              {tour.title}
            </p>
            <span className="font-mono text-[13px] font-medium text-light-primary">
              {tour.invite_code} • {formatNumber(summary.totalHeadcount, lang)}{' '}
              {t('people', 'জন')}
            </span>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Primary" className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setActiveSection('dashboard')}
              className={`flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-[14px] font-semibold transition-colors cursor-pointer text-left ${
                activeSection === 'dashboard'
                  ? 'bg-light-secondary-container text-light-on-secondary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[20px] ${
                  activeSection === 'dashboard' ? 'material-symbols-filled' : ''
                }`}
                aria-hidden="true"
              >
                dashboard
              </span>
              <span>{t('Dashboard', 'ড্যাশবোর্ড')}</span>
            </button>

            <button
              type="button"
              onClick={() => openEntry('expense')}
              className={`flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-[14px] font-semibold transition-colors cursor-pointer text-left ${
                activeSection === 'entry'
                  ? 'bg-light-secondary-container text-light-on-secondary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[20px] ${
                  activeSection === 'entry' ? 'material-symbols-filled' : ''
                }`}
                aria-hidden="true"
              >
                add_circle
              </span>
              <span>{t('Add Expense / Deposit', 'খরচ ও জমা এন্ট্রি')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('settlement')}
              className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-lg text-[14px] font-semibold transition-colors cursor-pointer text-left ${
                activeSection === 'settlement'
                  ? 'bg-light-secondary-container text-light-on-secondary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span
                  className={`material-symbols-outlined text-[20px] ${
                    activeSection === 'settlement' ? 'material-symbols-filled' : ''
                  }`}
                  aria-hidden="true"
                >
                  account_balance_wallet
                </span>
                <span>{t('Settlements & Fund', 'সেটেলমেন্ট ও জমা')}</span>
              </span>
              {summary.suggestedTransfers.length > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container tabular-nums">
                  {formatNumber(summary.suggestedTransfers.length, lang)}
                </span>
              )}
            </button>

            <Link
              href="/"
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-[14px] font-semibold text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                explore
              </span>
              <span>{t('All Tours', 'সব ট্যুর')}</span>
            </Link>
          </nav>
        </div>

        {/* Logged-in Member Block */}
        <div className="pt-4 border-t border-light-outline-variant/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
              <span className="text-[12px] font-semibold">
                {getInitials(currentProfile.full_name)}
              </span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[14px] font-semibold text-light-on-surface truncate">
                {currentProfile.full_name}
              </span>
              <span className="text-[11px] text-light-on-surface-variant">
                {t('Signed in', 'লগইন করা আছে')}
              </span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title={t('Sign out', 'লগআউট')}
            className="p-2 rounded-lg text-light-outline hover:text-light-error hover:bg-light-error-container/50 transition-colors cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              logout
            </span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile App Header */}
        <header className="no-print lg:hidden sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/"
              className="w-9 h-9 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0"
              title={t('All Tours', 'সব ট্যুর')}
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                luggage
              </span>
            </Link>
            <div className="flex flex-col min-w-0">
              <span className="text-[15px] font-semibold text-light-on-surface leading-tight truncate">
                {tour.title}
              </span>
              <span className="text-[11px] text-light-on-surface-variant truncate">
                {tour.invite_code} • {formatNumber(summary.totalHeadcount, lang)}{' '}
                {t('people', 'জন')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <LanguageToggle compact />
            <button
              onClick={handleShareLink}
              aria-label={t('Share invite link', 'শেয়ার লিংক')}
              className="w-9 h-9 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {copiedShare ? 'check' : 'share'}
              </span>
            </button>
          </div>
        </header>

        {/* Desktop Header */}
        <header className="no-print hidden lg:flex bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-8 py-4 items-center justify-between gap-4">
          <div className="flex flex-col">
            <h1 className="text-[24px] leading-[32px] font-semibold text-light-on-surface">
              {activeSection === 'dashboard'
                ? t('Tour Dashboard & Balances', 'ট্যুর ড্যাশবোর্ড ও হিসাব')
                : activeSection === 'entry'
                  ? t('Add Expense & Deposit', 'নতুন খরচ ও জমা এন্ট্রি')
                  : t('Final Settlements & Deposits', 'চূড়ান্ত সেটেলমেন্ট ও জমার হিসাব')}
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              {activeSection === 'entry'
                ? t(
                    'Record when, who, and how much was spent or deposited',
                    'কখন, কে এবং কত টাকা খরচ বা জমা দিয়েছেন তা এন্ট্রি করুন'
                  )
                : dateSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageToggle />

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low transition-colors cursor-pointer"
              title={t('Print / Save PDF', 'প্রিন্ট বা PDF')}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
            </button>

            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-lg bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {copiedShare ? 'check' : 'share'}
              </span>
              <span className="text-[14px] font-semibold">
                {copiedShare
                  ? t('Link Copied', 'লিংক কপি হয়েছে')
                  : t('Share Link', 'শেয়ার লিংক')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openEntry('expense')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                add
              </span>
              <span className="text-[14px] font-semibold">
                {t('Add Expense', 'খরচ যোগ করুন')}
              </span>
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto flex flex-col gap-6 lg:gap-8">
          {/* ==================== SECTION 1: DASHBOARD ==================== */}
          {activeSection === 'dashboard' && (
            <>
              {/* Mobile Featured Summary Card */}
              <article className="lg:hidden bg-light-primary text-light-on-primary rounded-2xl p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-light-on-primary-container">
                    {t('Total Tour Spend', 'মোট ট্যুর খরচ')}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container text-[11px] font-medium">
                    {formatNumber(summary.totalHeadcount, lang)} {t('people', 'জন')}
                  </span>
                </div>
                <p className="text-[28px] leading-[36px] font-bold tabular-nums">
                  {formatTaka(summary.totalExpense, false, lang)}
                </p>
                <div className="pt-3 border-t border-light-on-primary/20 grid grid-cols-2 gap-4">
                  <div className="flex flex-col">
                    <span className="text-[11px] text-light-on-primary-container">
                      {t('Per person', 'জনপ্রতি গড় খরচ')}
                    </span>
                    <span className="text-[16px] font-semibold tabular-nums">
                      {formatTaka(summary.perPersonAverage, false, lang)}
                    </span>
                  </div>
                  <div className="flex flex-col text-right">
                    <span className="text-[11px] text-light-on-primary-container">
                      {t('You', 'আপনি')}
                      {myBalance && myBalance.partySize > 1
                        ? ` (${formatNumber(myBalance.partySize, lang)})`
                        : ''}{' '}
                      {!myBalance || Math.abs(myBalance.currentBalance) < 0.5
                        ? t('settled', 'সমান')
                        : myBalance.currentBalance > 0
                          ? t('receivable', 'পাওনা')
                          : t('due', 'বাকি')}
                    </span>
                    <span className="text-[16px] font-semibold tabular-nums">
                      {!myBalance || Math.abs(myBalance.currentBalance) < 0.5
                        ? formatTaka(0, false, lang)
                        : formatTaka(myBalance.currentBalance, true, lang)}
                    </span>
                  </div>
                </div>
              </article>

              {/* Desktop Top 3 KPI Cards */}
              <section
                aria-label="Tour summary"
                className="hidden lg:grid grid-cols-3 gap-6 items-stretch"
              >
                <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 flex flex-col justify-between gap-2">
                  <header className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-light-on-surface-variant">
                      {t('Total Tour Spend', 'মোট ট্যুর খরচ')}
                    </h2>
                    <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                      receipt_long
                    </span>
                  </header>
                  <div className="flex flex-col gap-1">
                    <p className="text-[32px] leading-[40px] font-bold text-light-on-surface tabular-nums">
                      {formatTaka(summary.totalExpense, false, lang)}
                    </p>
                    <p className="text-[14px] text-light-on-surface-variant tabular-nums">
                      {formatNumber(expenses.length, lang)}{' '}
                      {t('entries', 'টি এন্ট্রি')} • {t('From fund', 'ফান্ড থেকে')}{' '}
                      {formatTaka(summary.totalFundSpent, false, lang)}
                    </p>
                  </div>
                </article>

                <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 flex flex-col justify-between gap-2">
                  <header className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-light-on-surface-variant">
                      {t('Per-Person Cost', 'জনপ্রতি গড় খরচ')}
                    </h2>
                    <span className="material-symbols-outlined text-[20px] text-light-tertiary" aria-hidden="true">
                      group
                    </span>
                  </header>
                  <div className="flex flex-col gap-1">
                    <p className="text-[32px] leading-[40px] font-bold text-light-on-surface tabular-nums">
                      {formatTaka(summary.perPersonAverage, false, lang)}
                    </p>
                    <p className="text-[14px] text-light-on-surface-variant tabular-nums">
                      {headcountBadge} • {t('Fund cash', 'ফান্ড ক্যাশ')}{' '}
                      {formatTaka(summary.remainingFundCash, false, lang)}
                    </p>
                  </div>
                </article>

                <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 flex flex-col justify-between gap-2">
                  <header className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-light-on-surface-variant truncate">
                      {currentProfile.full_name}
                      {myBalance && myBalance.partySize > 1
                        ? ` (${formatNumber(myBalance.partySize, lang)} ${t('people', 'জন')})`
                        : ` ${t('(You)', '(আপনি)')}`}
                    </h2>
                    {!myBalance || Math.abs(myBalance.currentBalance) < 0.5 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant text-[12px] font-semibold shrink-0">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          check_circle
                        </span>
                        {t('Settled', 'পরিশোধিত')}
                      </span>
                    ) : myBalance.currentBalance > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container text-[12px] font-semibold shrink-0">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          arrow_downward
                        </span>
                        {t('Receivable', 'পাওনা')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container text-[12px] font-semibold shrink-0">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          arrow_upward
                        </span>
                        {t('Due', 'বাকি')}
                      </span>
                    )}
                  </header>
                  <div className="flex flex-col gap-1">
                    <p
                      className={`text-[32px] leading-[40px] font-bold tabular-nums ${
                        !myBalance || Math.abs(myBalance.currentBalance) < 0.5
                          ? 'text-light-on-surface'
                          : myBalance.currentBalance > 0
                            ? 'text-success'
                            : 'text-light-error'
                      }`}
                    >
                      {!myBalance || Math.abs(myBalance.currentBalance) < 0.5
                        ? formatTaka(0, false, lang)
                        : formatTaka(myBalance.currentBalance, true, lang)}
                    </p>
                    <p className="text-[14px] text-light-on-surface-variant tabular-nums">
                      {t('Deposit', 'জমা')}{' '}
                      {formatTaka(myBalance?.totalDeposited ?? 0, false, lang)} +{' '}
                      {t('Pocket', 'নিজ খরচ')}{' '}
                      {formatTaka(myBalance?.totalPersonalPaid ?? 0, false, lang)}
                    </p>
                  </div>
                </article>
              </section>

              {/* Member Settlement Table */}
              <section className="flex flex-col gap-3 lg:gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col min-w-0">
                    <h2 className="text-[16px] lg:text-[20px] font-semibold text-light-on-surface">
                      {t('Member-wise Balances & Group Headcount', 'সদস্য ও সাথীভিত্তিক চূড়ান্ত হিসাব')}
                    </h2>
                    <p className="hidden sm:block text-[14px] text-light-on-surface-variant">
                      {t(
                        'Add accompanying family/guests under any member — deposits & expenses calculate together automatically',
                        'যেকোনো মেম্বারের সাথে থাকা সাথী/পরিবার যুক্ত করুন — জমা ও খরচ একসাথে স্বয়ংক্রিয়ভাবে হিসাব হবে'
                      )}
                    </p>
                  </div>
                  <span className="inline-flex items-center justify-center px-3.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[12px] font-semibold tabular-nums shrink-0">
                    {headcountBadge}
                  </span>
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl">
                  <table className="w-full min-w-[760px] text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline-variant/60 bg-light-surface-container-low">
                        <th scope="col" className="px-6 py-3 text-[12px] font-semibold text-light-on-surface-variant">
                          {t('Member & Companions', 'সদস্য ও সাথী')}
                        </th>
                        <th scope="col" className="px-4 py-3 text-[12px] font-semibold text-light-on-surface-variant text-right">
                          {t('Deposited', 'জমা দিয়েছে')}
                        </th>
                        <th scope="col" className="px-4 py-3 text-[12px] font-semibold text-light-on-surface-variant text-right">
                          {t('Out of Pocket', 'নিজ হাতে খরচ')}
                        </th>
                        <th scope="col" className="px-4 py-3 text-[12px] font-semibold text-light-on-surface-variant text-right">
                          {t('Total Paid', 'মোট অবদান')}
                        </th>
                        <th scope="col" className="px-4 py-3 text-[12px] font-semibold text-light-on-surface-variant text-right">
                          {t('Group Share', 'মোট ভাগ')}
                        </th>
                        <th scope="col" className="px-6 py-3 text-[12px] font-semibold text-light-on-surface-variant text-right">
                          {t('Status (Receivable / Due)', 'অবস্থা (পাওনা / বাকি)')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/40">
                      {summary.memberBalances.map((mb) => {
                        const isSelf = mb.userId === currentUserId
                        const isSettled = Math.abs(mb.currentBalance) < 0.5
                        const isCreditor = mb.currentBalance >= 0.5
                        const memberObj = memberMap.get(mb.userId)
                        const canEditGuests = Boolean(memberObj && (isAdmin || isSelf))

                        return (
                          <tr
                            key={mb.userId}
                            className="hover:bg-light-surface-container-low/60 transition-colors"
                          >
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-[12px] font-semibold ${avatarStyleForBalance(
                                    mb.currentBalance,
                                    isSelf
                                  )}`}
                                >
                                  {getInitials(mb.profile.full_name)}
                                </div>
                                <div className="flex flex-col min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[14px] text-light-on-surface font-medium">
                                      {mb.profile.full_name}
                                      {isSelf ? t(' (You)', ' (আপনি)') : ''}
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant tabular-nums">
                                      {formatNumber(mb.partySize, lang)}{' '}
                                      {mb.partySize > 1
                                        ? t('people', 'জন')
                                        : t('person', 'জন')}
                                    </span>
                                    {canEditGuests && memberObj && (
                                      <button
                                        type="button"
                                        onClick={() => openCompanionModal(memberObj)}
                                        className="no-print inline-flex items-center gap-0.5 text-[11px] font-semibold text-light-primary hover:underline px-1.5 py-0.5 rounded hover:bg-light-secondary-container/50 cursor-pointer"
                                        title={t('Add or edit companions', 'সাথী যোগ বা পরিবর্তন করুন')}
                                      >
                                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                          group_add
                                        </span>
                                        <span>
                                          {mb.partySize > 1
                                            ? t('Edit', 'এডিট')
                                            : t('+ Guests', '+ সাথী')}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                  {mb.companionNames && (
                                    <span className="text-[11px] text-light-on-surface-variant">
                                      {t('With:', 'সাথী:')} {mb.companionNames}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-4 text-right text-[14px] text-light-on-surface tabular-nums">
                              {formatTaka(mb.totalDeposited, false, lang)}
                            </td>
                            <td
                              className={`px-4 py-4 text-right text-[14px] tabular-nums ${
                                mb.totalPersonalPaid > 0
                                  ? 'text-light-on-surface'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {formatTaka(mb.totalPersonalPaid, false, lang)}
                            </td>
                            <td className="px-4 py-4 text-right text-[14px] font-semibold text-light-on-surface tabular-nums">
                              {formatTaka(mb.totalContributed, false, lang)}
                            </td>
                            <td className="px-4 py-4 text-right text-[14px] text-light-on-surface-variant tabular-nums">
                              {formatTaka(mb.totalShare, false, lang)}
                            </td>
                            <td className="px-6 py-4 text-right tabular-nums">
                              {isSettled ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant text-[12px] font-semibold">
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    check_circle
                                  </span>
                                  {t('Settled', 'পরিশোধিত')} {formatTaka(0, false, lang)}
                                </span>
                              ) : isCreditor ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container text-[12px] font-semibold">
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    arrow_downward
                                  </span>
                                  {t('Receivable', 'পাওনা')}{' '}
                                  {formatTaka(mb.currentBalance, true, lang)}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container text-[12px] font-semibold">
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    arrow_upward
                                  </span>
                                  {t('Due', 'বাকি')}{' '}
                                  {formatTaka(mb.currentBalance, true, lang)}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Member Cards */}
                <div className="md:hidden flex flex-col gap-2">
                  {summary.memberBalances.map((mb) => {
                    const isSelf = mb.userId === currentUserId
                    const isSettled = Math.abs(mb.currentBalance) < 0.5
                    const isCreditor = mb.currentBalance >= 0.5
                    const memberObj = memberMap.get(mb.userId)
                    const canEditGuests = Boolean(memberObj && (isAdmin || isSelf))

                    return (
                      <div
                        key={mb.userId}
                        className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-4 flex flex-col gap-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[12px] font-semibold ${avatarStyleForBalance(
                                mb.currentBalance,
                                isSelf
                              )}`}
                            >
                              {getInitials(mb.profile.full_name)}
                            </div>
                            <div className="flex flex-col min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[14px] font-semibold text-light-on-surface truncate">
                                  {mb.profile.full_name}
                                  {isSelf ? t(' (You)', ' (আপনি)') : ''}
                                </span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant shrink-0">
                                  {formatNumber(mb.partySize, lang)} {t('p', 'জন')}
                                </span>
                              </div>
                              <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                                {t('Deposit', 'জমা')}{' '}
                                {formatTaka(mb.totalDeposited, false, lang)} •{' '}
                                {t('Share', 'ভাগ')}{' '}
                                {formatTaka(mb.totalShare, false, lang)}
                              </span>
                            </div>
                          </div>

                          {isSettled ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant text-[12px] font-semibold shrink-0 tabular-nums">
                              {t('Settled', 'পরিশোধিত')} {formatTaka(0, false, lang)}
                            </span>
                          ) : isCreditor ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container text-[12px] font-semibold shrink-0 tabular-nums">
                              {t('Gets', 'পাওনা')} {formatTaka(mb.currentBalance, true, lang)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container text-[12px] font-semibold shrink-0 tabular-nums">
                              {t('Due', 'বাকি')} {formatTaka(mb.currentBalance, true, lang)}
                            </span>
                          )}
                        </div>

                        {(mb.companionNames || canEditGuests) && (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/30 text-[11px]">
                            <span className="text-light-on-surface-variant truncate">
                              {mb.companionNames
                                ? `${t('With:', 'সাথী:')} ${mb.companionNames}`
                                : t(
                                    `${formatNumber(mb.partySize, lang)} member in group`,
                                    `এই একাউন্টে মোট ${formatNumber(mb.partySize, lang)} জন`
                                  )}
                            </span>
                            {canEditGuests && memberObj && (
                              <button
                                type="button"
                                onClick={() => openCompanionModal(memberObj)}
                                className="no-print inline-flex items-center gap-1 font-semibold text-light-primary shrink-0 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                  group_add
                                </span>
                                {mb.partySize > 1
                                  ? t('Edit Guests', 'সাথী এডিট')
                                  : t('Add Guests', 'সাথী যোগ করুন')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* Recent Expense Entries */}
              <section className="flex flex-col gap-3 lg:gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h2 className="text-[16px] lg:text-[20px] font-semibold text-light-on-surface">
                      {t('Recent Expense Log', 'সাম্প্রতিক খরচের তালিকা (Expense Log)')}
                    </h2>
                    <span className="text-[12px] font-semibold text-light-primary tabular-nums">
                      {formatNumber(expenses.length, lang)} {t('entries', 'টি এন্ট্রি')}
                    </span>
                  </div>

                  {expenses.length > 0 && (
                    <div className="no-print flex items-center gap-2 w-full sm:w-auto">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t('Search expenses...', 'খরচ খুঁজুন...')}
                        className="flex-1 sm:w-44 px-3 py-1.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-[13px] outline-none focus:border-light-primary"
                      />
                      <select
                        value={filterCategory}
                        onChange={(e) =>
                          setFilterCategory(e.target.value as 'all' | ExpenseCategory)
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-[13px] outline-none focus:border-light-primary"
                      >
                        <option value="all">{t('All Categories', 'সব খাত')}</option>
                        {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                          <option key={k} value={k}>
                            {lang === 'bn' ? v.bn : v.en}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {filteredExpenses.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-8 text-center flex flex-col items-center gap-3">
                    <span className="material-symbols-outlined text-[36px] text-light-outline" aria-hidden="true">
                      receipt_long
                    </span>
                    <p className="text-[14px] text-light-on-surface-variant">
                      {t('No expense entries yet.', 'এখনো কোনো খরচের এন্ট্রি নেই।')}
                    </p>
                    <button
                      onClick={() => openEntry('expense')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-[13px] font-semibold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        add
                      </span>
                      {t('Add First Expense', 'প্রথম খরচ যোগ করুন')}
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-light-outline-variant/60 bg-light-surface-container-low">
                            <th scope="col" className="px-6 py-3 text-[12px] font-semibold text-light-on-surface-variant">
                              {t('When (Date & Time)', 'কখন (তারিখ ও সময়)')}
                            </th>
                            <th scope="col" className="px-5 py-3 text-[12px] font-semibold text-light-on-surface-variant">
                              {t('Description', 'খরচের বিবরণ')}
                            </th>
                            <th scope="col" className="px-5 py-3 text-[12px] font-semibold text-light-on-surface-variant">
                              {t('Paid By', 'কে খরচ করেছে')}
                            </th>
                            <th scope="col" className="px-6 py-3 text-[12px] font-semibold text-light-on-surface-variant text-right">
                              {t('Amount', 'পরিমাণ')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant/40">
                          {filteredExpenses.map((exp) => {
                            const cat = EXPENSE_CATEGORIES[exp.category]
                            const payerLabel =
                              exp.payment_source === 'fund'
                                ? t('Tour Fund', 'ট্যুর ফান্ড')
                                : getMemberName(exp.paid_by)
                            const canDelete = isAdmin || exp.created_by === currentUserId
                            const expanded = expandedExpenseId === exp.id

                            return (
                              <tr
                                key={exp.id}
                                onClick={() =>
                                  setExpandedExpenseId(expanded ? null : exp.id)
                                }
                                className="hover:bg-light-surface-container-low/60 transition-colors cursor-pointer"
                              >
                                <td className="px-6 py-4 text-[14px] text-light-on-surface-variant tabular-nums whitespace-nowrap">
                                  {formatDateTime(exp.expense_at, lang)}
                                </td>
                                <td className="px-5 py-4">
                                  <div className="flex flex-col gap-1">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[14px] text-light-on-surface font-medium">
                                        {exp.title}
                                      </span>
                                      <span
                                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                                        style={{ backgroundColor: cat.bg, color: cat.color }}
                                      >
                                        {lang === 'bn' ? cat.shortBn : cat.shortEn}
                                      </span>
                                    </div>
                                    {expanded && exp.splits.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5 pt-1">
                                        {exp.splits.map((s) => (
                                          <span
                                            key={s.id}
                                            className="text-[11px] bg-light-surface-container-low border border-light-outline-variant/50 px-2 py-0.5 rounded-md tabular-nums"
                                          >
                                            {getMemberName(s.member_id)}:{' '}
                                            <strong>
                                              {formatTaka(s.share_amount, false, lang)}
                                            </strong>
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </td>
                                <td className="px-5 py-4 text-[14px] text-light-on-surface">
                                  {payerLabel}
                                </td>
                                <td className="px-6 py-4 text-right tabular-nums whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    <span className="text-[14px] font-semibold text-light-on-surface">
                                      {formatTaka(exp.amount, false, lang)}
                                    </span>
                                    {canDelete && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          handleDeleteExpense(exp.id)
                                        }}
                                        disabled={deletingId === exp.id}
                                        className="no-print p-1 rounded text-light-outline hover:text-light-error hover:bg-light-error-container/50 cursor-pointer"
                                        title={t('Delete', 'মুছে ফেলুন')}
                                      >
                                        <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                                          delete
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile List */}
                    <div className="md:hidden bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl divide-y divide-light-outline-variant/40">
                      {filteredExpenses.map((exp) => {
                        const payerLabel =
                          exp.payment_source === 'fund'
                            ? t('Tour Fund', 'ট্যুর ফান্ড')
                            : getMemberName(exp.paid_by)
                        const canDelete = isAdmin || exp.created_by === currentUserId
                        return (
                          <div
                            key={exp.id}
                            className="p-4 flex items-center justify-between gap-2"
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="text-[14px] font-medium text-light-on-surface truncate">
                                {exp.title}
                              </span>
                              <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                                {formatDateTime(exp.expense_at, lang)} • {payerLabel}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[14px] font-semibold text-light-on-surface tabular-nums">
                                {formatTaka(exp.amount, false, lang)}
                              </span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExpense(exp.id)}
                                  className="no-print p-1 text-light-outline hover:text-light-error cursor-pointer"
                                  aria-label={t('Delete', 'মুছে ফেলুন')}
                                >
                                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                    delete
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </section>
            </>
          )}

          {/* ==================== SECTION 2: ADD EXPENSE / DEPOSIT ==================== */}
          {activeSection === 'entry' && (
            <div className="flex flex-col gap-4">
              <div className="lg:hidden flex flex-col gap-0.5">
                <h1 className="text-[24px] leading-[32px] font-bold text-light-on-surface">
                  {t('New Entry', 'নতুন এন্ট্রি দিন')}
                </h1>
                <p className="text-[14px] text-light-on-surface-variant">
                  {t('Record an expense or fund deposit', 'খরচ বা জমা দেওয়ার হিসাব যোগ করুন')}
                </p>
              </div>

              <TourEntryView
                tourId={tour.id}
                currentUserId={currentUserId}
                members={members}
                summary={summary}
                defaultMode={entryDefaultMode}
                onSaved={async () => {
                  await reloadTourData()
                  setActiveSection('dashboard')
                }}
                onCancel={() => setActiveSection('dashboard')}
              />
            </div>
          )}

          {/* ==================== SECTION 3: SETTLEMENT & DEPOSITS ==================== */}
          {activeSection === 'settlement' && (
            <div className="flex flex-col gap-6">
              <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 sm:p-6 flex flex-col gap-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] lg:text-[20px] font-semibold text-light-on-surface">
                      {t('End-of-Tour Settlement Plan', 'ট্যুর শেষে চূড়ান্ত লেনদেন (কে কাকে দিবে)')}
                    </h2>
                    <p className="text-[13px] text-light-on-surface-variant">
                      {t(
                        'Minimum transactions to settle everyone — click Mark Paid once transferred',
                        'সর্বনিম্ন লেনদেনে সবার হিসাব মেলানোর তালিকা — পরিশোধ হয়ে গেলে বাটনে ক্লিক করুন'
                      )}
                    </p>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={toggleTourStatus}
                      disabled={togglingStatus}
                      className="no-print inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-[13px] font-semibold text-light-on-surface cursor-pointer shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {tour.status === 'active' ? 'task_alt' : 'replay'}
                      </span>
                      {tour.status === 'active'
                        ? t('Mark Tour Completed', 'ট্যুর সম্পন্ন মার্ক করুন')
                        : t('Reopen Tour', 'পুনরায় চলমান করুন')}
                    </button>
                  )}
                </div>

                {summary.isFullySettled ? (
                  <div className="rounded-xl bg-success-container/60 border border-success/20 p-6 text-center flex flex-col items-center gap-2">
                    <span className="material-symbols-outlined text-[36px] text-success" aria-hidden="true">
                      check_circle
                    </span>
                    <h3 className="text-[17px] font-semibold text-on-success-container">
                      {t('Everyone is fully settled!', 'সবার হিসাব সম্পূর্ণ পরিশোধ হয়েছে!')}
                    </h3>
                    <p className="text-[13px] text-on-success-container/90">
                      {t(
                        'No remaining dues or receivables for any member.',
                        'কোনো সদস্যের কাছে আর কোনো পাওনা বা বাকি নেই।'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {summary.suggestedTransfers.map((tr, idx) => {
                      const key = `${tr.fromType}-${tr.fromMemberId ?? 'fund'}-${tr.toType}-${tr.toMemberId ?? 'fund'}-${idx}`
                      const busy = settlingKey === key
                      return (
                        <div
                          key={key}
                          className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[14px]">
                            <span className="font-semibold px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container">
                              {getTransferPartyName(tr.fromType, tr.fromMemberId, tr.fromName)}
                            </span>
                            <span className="material-symbols-outlined text-[18px] text-light-outline" aria-hidden="true">
                              arrow_forward
                            </span>
                            <span className="font-semibold px-3 py-1 rounded-full bg-success-container text-on-success-container">
                              {getTransferPartyName(tr.toType, tr.toMemberId, tr.toName)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3">
                            <span className="text-[18px] font-bold text-light-on-surface tabular-nums">
                              {formatTaka(tr.amount, false, lang)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRecordSettlement(tr, idx)}
                              disabled={busy}
                              className="no-print inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[13px] font-semibold cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                check
                              </span>
                              {busy
                                ? t('Saving...', 'সেভ হচ্ছে...')
                                : t('Mark Paid', 'পরিশোধিত')}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              {/* Deposits Log + Recorded Settlements */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl overflow-hidden flex flex-col">
                  <div className="px-5 py-4 border-b border-light-outline-variant/50 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[16px] font-semibold text-light-on-surface">
                        {t('Fund Deposits Log', 'ফান্ডে জমার তালিকা')}
                      </h3>
                      <p className="text-[12px] text-light-on-surface-variant tabular-nums">
                        {t('Total', 'মোট জমা')}:{' '}
                        {formatTaka(summary.totalFundDeposited, false, lang)} •{' '}
                        {t('Remaining', 'অবশিষ্ট')}:{' '}
                        {formatTaka(summary.remainingFundCash, false, lang)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEntry('deposit')}
                      className="no-print inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-secondary-container text-light-on-secondary-container text-[12px] font-semibold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        add
                      </span>
                      {t('Add Deposit', 'জমা দিন')}
                    </button>
                  </div>

                  {deposits.length === 0 ? (
                    <p className="p-6 text-center text-[13px] text-light-on-surface-variant">
                      {t('No fund deposits recorded yet.', 'এখনো কোনো টাকা জমা দেওয়া হয়নি।')}
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline-variant/40">
                      {deposits.map((dep) => {
                        const canDelete = isAdmin || dep.recorded_by === currentUserId
                        return (
                          <div
                            key={dep.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-[14px] font-medium text-light-on-surface truncate">
                                {getMemberName(dep.member_id)}
                              </p>
                              <p className="text-[11px] text-light-on-surface-variant tabular-nums">
                                {formatDateTime(dep.deposited_at, lang)}
                                {dep.note ? ` • ${dep.note}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[14px] font-semibold text-light-tertiary tabular-nums">
                                +{formatTaka(dep.amount, false, lang)}
                              </span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDeposit(dep.id)}
                                  className="no-print p-1 text-light-outline hover:text-light-error cursor-pointer"
                                  title={t('Delete', 'মুছে ফেলুন')}
                                >
                                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                    delete
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>

                <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl overflow-hidden flex flex-col">
                  <div className="px-5 py-4 border-b border-light-outline-variant/50">
                    <h3 className="text-[16px] font-semibold text-light-on-surface">
                      {t('Settlement History', 'পরিশোধিত লেনদেনের ইতিহাস')}
                    </h3>
                    <p className="text-[12px] text-light-on-surface-variant">
                      {t('Recorded end-of-tour repayments', 'ট্যুর শেষে রেকর্ডকৃত সব পরিশোধের তালিকা')}
                    </p>
                  </div>

                  {settlements.length === 0 ? (
                    <p className="p-6 text-center text-[13px] text-light-on-surface-variant">
                      {t('No settlement payments recorded yet.', 'এখনো কোনো সেটেলমেন্ট পরিশোধ রেকর্ড করা হয়নি।')}
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline-variant/40">
                      {settlements.map((st) => {
                        const canDelete = isAdmin || st.recorded_by === currentUserId
                        return (
                          <div
                            key={st.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-[14px] font-medium text-light-on-surface flex items-center gap-1.5 flex-wrap">
                                <span>{getMemberName(st.from_member_id, st.from_type)}</span>
                                <span className="material-symbols-outlined text-[15px] text-success" aria-hidden="true">
                                  arrow_forward
                                </span>
                                <span>{getMemberName(st.to_member_id, st.to_type)}</span>
                              </p>
                              <p className="text-[11px] text-light-on-surface-variant tabular-nums">
                                {formatDateTime(st.settled_at, lang)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[14px] font-semibold text-success tabular-nums">
                                {formatTaka(st.amount, false, lang)}
                              </span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSettlement(st.id)}
                                  className="no-print p-1 text-light-outline hover:text-light-error cursor-pointer"
                                  title={t('Undo', 'বাতিল করুন')}
                                >
                                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                    delete
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Manage Member Companions / Party Size Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-light-on-surface/40 flex items-center justify-center p-4">
          <div className="bg-light-surface-container-lowest rounded-2xl w-full max-w-md border border-light-outline-variant/70 overflow-hidden">
            <div className="px-6 py-4 border-b border-light-outline-variant/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[22px] text-light-primary" aria-hidden="true">
                  group_add
                </span>
                <h3 className="text-[17px] font-semibold text-light-on-surface">
                  {t('Companions & Group Size', 'মেম্বারের সাথী ও জনসংখ্যা')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 rounded-lg text-light-outline hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleSaveCompanions} className="p-6 flex flex-col gap-4">
              <div className="rounded-xl bg-light-surface-container-low p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[14px] font-semibold text-light-on-surface">
                    {editingMember.profile.full_name}
                  </p>
                  <p className="text-[12px] text-light-on-surface-variant">
                    {t(
                      'Deposits & expenses for this group stay under this account',
                      'এই সাথীদের জমা ও খরচ এই একাউন্টেই একসাথে হিসাব হবে'
                    )}
                  </p>
                </div>
              </div>

              {companionError && (
                <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2.5 text-[13px]">
                  {companionError}
                </div>
              )}

              {/* Extra Companions Stepper */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Extra People Coming With Member', 'উক্ত মেম্বারের সাথে অতিরিক্ত সদস্য সংখ্যা')}
                </span>
                <div className="flex items-center justify-between gap-3 bg-light-surface-container-low rounded-xl p-3 border border-light-outline-variant/50">
                  <button
                    type="button"
                    onClick={() => setExtraCompanions((n) => Math.max(0, n - 1))}
                    className="w-10 h-10 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container flex items-center justify-center cursor-pointer"
                    aria-label="Decrease"
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      remove
                    </span>
                  </button>

                  <div className="text-center">
                    <p className="text-[22px] font-bold text-light-primary tabular-nums leading-none">
                      +{formatNumber(extraCompanions, lang)}
                    </p>
                    <p className="text-[11px] text-light-on-surface-variant mt-1">
                      {t(
                        `Total: ${formatNumber(1 + extraCompanions, lang)} people (1 self + ${formatNumber(extraCompanions, lang)} extra)`,
                        `মোট: ${formatNumber(1 + extraCompanions, lang)} জন (নিজে ১ + সাথী ${formatNumber(extraCompanions, lang)})`
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExtraCompanions((n) => Math.min(49, n + 1))}
                    className="w-10 h-10 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container flex items-center justify-center cursor-pointer"
                    aria-label="Increase"
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      add
                    </span>
                  </button>
                </div>
              </div>

              {/* Companion Names */}
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Companion Names (Optional)', 'সাথীদের নাম (ঐচ্ছিক)')}
                </span>
                <input
                  type="text"
                  value={companionNamesInput}
                  onChange={(e) => setCompanionNamesInput(e.target.value)}
                  placeholder={t('e.g. Wife, Son, Rakib', 'যেমন: স্ত্রী, ছেলে, রাকিব')}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                />
              </label>

              {/* Recalculate existing shared expenses */}
              {expenses.length > 0 && (
                <label className="flex items-start gap-2.5 text-[13px] text-light-on-surface-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recalcExisting}
                    onChange={(e) => setRecalcExisting(e.target.checked)}
                    className="mt-0.5 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                  />
                  <span>
                    {t(
                      'Automatically recalculate existing shared expenses with the new headcount',
                      'আগের শেয়ার্ড খরচগুলো নতুন জনসংখ্যা অনুযায়ী স্বয়ংক্রিয়ভাবে রিক্যালকুলেট করুন'
                    )}
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 min-h-[44px] rounded-lg border border-light-outline-variant text-[14px] font-semibold text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={savingCompanions}
                  className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  {savingCompanions
                    ? t('Saving...', 'সেভ হচ্ছে...')
                    : t('Save Changes', 'সেভ করুন')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sticky Mobile Bottom Nav */}
      <nav
        aria-label="Bottom navigation"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-20 bg-light-surface-container-lowest border-t border-light-outline-variant/60 grid grid-cols-4"
      >
        <button
          type="button"
          onClick={() => setActiveSection('dashboard')}
          className={`py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            activeSection === 'dashboard'
              ? 'text-light-primary'
              : 'text-light-on-surface-variant'
          }`}
        >
          <span
            className={`material-symbols-outlined text-[22px] ${
              activeSection === 'dashboard' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            dashboard
          </span>
          <span className="text-[11px] font-medium">{t('Dashboard', 'ড্যাশবোর্ড')}</span>
        </button>

        <button
          type="button"
          onClick={() => openEntry('expense')}
          className={`py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            activeSection === 'entry'
              ? 'text-light-primary'
              : 'text-light-on-surface-variant'
          }`}
        >
          <span
            className={`material-symbols-outlined text-[22px] ${
              activeSection === 'entry' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            add_circle
          </span>
          <span className="text-[11px] font-medium">{t('Add Entry', 'খরচ এন্ট্রি')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('settlement')}
          className={`py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            activeSection === 'settlement'
              ? 'text-light-primary'
              : 'text-light-on-surface-variant'
          }`}
        >
          <span
            className={`material-symbols-outlined text-[22px] ${
              activeSection === 'settlement' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            account_balance_wallet
          </span>
          <span className="text-[11px] font-medium">{t('Settle', 'সেটেলমেন্ট')}</span>
        </button>

        <Link
          href="/"
          className="py-2 flex flex-col items-center justify-center gap-0.5 text-light-on-surface-variant"
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            explore
          </span>
          <span className="text-[11px] font-medium">{t('Tours', 'সব ট্যুর')}</span>
        </Link>
      </nav>
    </div>
  )
}

'use client'

import { useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  EXPENSE_CATEGORIES,
  formatNumber,
  formatTaka,
  toLocalDateTimeInputValue,
} from '@/lib/format'
import { useLanguage } from '@/lib/i18n'
import { buildWeightedSplits, getMemberPartySize } from '@/lib/settlement'
import type {
  ExpenseCategory,
  SplitType,
  TourMember,
  TourSummary,
} from '@/types/tour'

interface TourEntryViewProps {
  tourId: string
  currentUserId: string
  members: TourMember[]
  summary: TourSummary
  defaultMode?: 'expense' | 'deposit'
  onSaved: () => void
  onCancel: () => void
}

const CATEGORY_KEYS: ExpenseCategory[] = [
  'food',
  'transport',
  'hotel',
  'activity',
  'shopping',
  'other',
]

export function TourEntryView({
  tourId,
  currentUserId,
  members,
  summary,
  defaultMode = 'expense',
  onSaved,
  onCancel,
}: TourEntryViewProps) {
  const { lang, t } = useLanguage()
  const [entryType, setEntryType] = useState<'expense' | 'deposit'>(defaultMode)
  const [amount, setAmount] = useState('')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [payerSelect, setPayerSelect] = useState<string>(currentUserId)
  const [depositMemberId, setDepositMemberId] = useState<string>(currentUserId)
  const [dateTime, setDateTime] = useState(() => toLocalDateTimeInputValue())
  const [category, setCategory] = useState<ExpenseCategory>('food')
  const [splitType, setSplitType] = useState<SplitType>('equal_all')
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    members.map((m) => m.user_id)
  )
  const [customShares, setCustomShares] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {}
    for (const m of members) initial[m.user_id] = ''
    return initial
  })

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const numericAmount = Number(amount) || 0
  const isFundExpense = entryType === 'expense' && payerSelect === '__FUND__'

  const totalHeadcount = useMemo(
    () => members.reduce((sum, m) => sum + getMemberPartySize(m), 0),
    [members]
  )

  const selectedHeadcount = useMemo(
    () =>
      members
        .filter((m) => selectedMemberIds.includes(m.user_id))
        .reduce((sum, m) => sum + getMemberPartySize(m), 0),
    [members, selectedMemberIds]
  )

  const customTotal = useMemo(() => {
    return members.reduce((sum, m) => sum + (Number(customShares[m.user_id]) || 0), 0)
  }, [customShares, members])

  const customDiff = Math.round((numericAmount - customTotal) * 100) / 100

  const preview = useMemo(() => {
    const targetMemberId =
      entryType === 'deposit'
        ? depositMemberId
        : isFundExpense
          ? currentUserId
          : payerSelect

    const existingMember = summary.memberBalances.find(
      (b) => b.userId === targetMemberId
    )
    const targetName = existingMember?.profile.full_name ?? t('Member', 'সদস্য')
    const targetPartySize = existingMember?.partySize ?? 1
    const currentBal = existingMember?.currentBalance ?? 0

    if (entryType === 'deposit') {
      return {
        targetName,
        targetPartySize,
        newMemberBalance: Math.round((currentBal + numericAmount) * 100) / 100,
        perPersonDelta: 0,
        newTotalExpense: summary.totalExpense,
        newFundTotal: Math.round((summary.totalFundDeposited + numericAmount) * 100) / 100,
        newFundCash: Math.round((summary.remainingFundCash + numericAmount) * 100) / 100,
        activeHeadcount: totalHeadcount,
      }
    }

    const activeHeadcount =
      splitType === 'equal_all'
        ? Math.max(totalHeadcount, 1)
        : splitType === 'selected'
          ? Math.max(selectedHeadcount, 1)
          : Math.max(totalHeadcount, 1)

    let targetShareDelta = 0
    if (splitType === 'equal_all' && totalHeadcount > 0) {
      targetShareDelta = (numericAmount * targetPartySize) / totalHeadcount
    } else if (splitType === 'selected') {
      targetShareDelta =
        selectedMemberIds.includes(targetMemberId) && selectedHeadcount > 0
          ? (numericAmount * targetPartySize) / selectedHeadcount
          : 0
    } else {
      targetShareDelta = Number(customShares[targetMemberId]) || 0
    }

    const contributionDelta = isFundExpense ? 0 : numericAmount
    const newMemberBalance = currentBal + contributionDelta - targetShareDelta

    return {
      targetName,
      targetPartySize,
      newMemberBalance: Math.round(newMemberBalance * 100) / 100,
      perPersonDelta:
        activeHeadcount > 0
          ? Math.round((numericAmount / activeHeadcount) * 100) / 100
          : 0,
      newTotalExpense: Math.round((summary.totalExpense + numericAmount) * 100) / 100,
      newFundTotal: summary.totalFundDeposited,
      newFundCash: isFundExpense
        ? Math.round((summary.remainingFundCash - numericAmount) * 100) / 100
        : summary.remainingFundCash,
      activeHeadcount,
    }
  }, [
    entryType,
    depositMemberId,
    isFundExpense,
    currentUserId,
    payerSelect,
    summary,
    numericAmount,
    splitType,
    totalHeadcount,
    selectedHeadcount,
    selectedMemberIds,
    customShares,
    t,
  ])

  function toggleMember(userId: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    )
  }

  function fillCustomProportionally() {
    if (numericAmount <= 0 || members.length === 0) return
    const splits = buildWeightedSplits(
      numericAmount,
      members.map((m) => ({
        member_id: m.user_id,
        weight: getMemberPartySize(m),
      }))
    )
    const next: Record<string, string> = {}
    for (const s of splits) next[s.member_id] = String(s.share_amount)
    setCustomShares(next)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (numericAmount <= 0) {
      setError(t('Please enter a valid amount.', 'সঠিক টাকার পরিমাণ লিখুন।'))
      return
    }

    const isoDate = dateTime
      ? new Date(dateTime).toISOString()
      : new Date().toISOString()

    if (entryType === 'deposit') {
      setSaving(true)
      try {
        const supabase = createClient()
        const { error: depError } = await supabase.from('deposits').insert({
          tour_id: tourId,
          member_id: depositMemberId,
          amount: Math.round(numericAmount * 100) / 100,
          note: note.trim() || title.trim() || null,
          deposited_at: isoDate,
          recorded_by: currentUserId,
        })

        if (depError) {
          setError(
            depError.message ||
              t('Failed to save deposit.', 'জমা সেভ করতে সমস্যা হয়েছে।')
          )
          return
        }

        setAmount('')
        setTitle('')
        setNote('')
        onSaved()
      } catch {
        setError(t('Failed to save deposit.', 'জমা এন্ট্রি সেভ করতে সমস্যা হয়েছে।'))
      } finally {
        setSaving(false)
      }
      return
    }

    if (!title.trim()) {
      setError(t('Please enter an expense description.', 'খরচের বিবরণ লিখুন।'))
      return
    }

    let splitsToInsert: Array<{ member_id: string; share_amount: number }> = []
    if (splitType === 'equal_all') {
      splitsToInsert = buildWeightedSplits(
        numericAmount,
        members.map((m) => ({
          member_id: m.user_id,
          weight: getMemberPartySize(m),
        }))
      )
    } else if (splitType === 'selected') {
      if (selectedMemberIds.length === 0) {
        setError(t('Select at least 1 member.', 'কমপক্ষে ১ জন সদস্য নির্বাচন করুন।'))
        return
      }
      splitsToInsert = buildWeightedSplits(
        numericAmount,
        members
          .filter((m) => selectedMemberIds.includes(m.user_id))
          .map((m) => ({
            member_id: m.user_id,
            weight: getMemberPartySize(m),
          }))
      )
    } else {
      if (Math.abs(customDiff) > 0.5) {
        setError(
          t(
            `Custom split total (${formatTaka(customTotal, false, lang)}) must equal the total amount (${formatTaka(numericAmount, false, lang)}).`,
            `সদস্যদের ভাগের যোগফল (${formatTaka(customTotal, false, lang)}) মোট খরচের (${formatTaka(numericAmount, false, lang)}) সমান হতে হবে।`
          )
        )
        return
      }
      splitsToInsert = members
        .map((m) => ({
          member_id: m.user_id,
          share_amount:
            Math.round((Number(customShares[m.user_id]) || 0) * 100) / 100,
        }))
        .filter((s) => s.share_amount > 0)

      if (splitsToInsert.length === 0) {
        setError(
          t(
            'At least one member share must be greater than 0.',
            'কমপক্ষে ১ জন সদস্যের ভাগ ০-এর বেশি হতে হবে।'
          )
        )
        return
      }
    }

    setSaving(true)
    try {
      const supabase = createClient()
      const { data: createdExpense, error: expError } = await supabase
        .from('expenses')
        .insert({
          tour_id: tourId,
          title: title.trim(),
          category,
          amount: Math.round(numericAmount * 100) / 100,
          payment_source: isFundExpense ? 'fund' : 'personal',
          paid_by: isFundExpense ? currentUserId : payerSelect,
          split_type: splitType,
          expense_at: isoDate,
          note: note.trim() || null,
          created_by: currentUserId,
        })
        .select('id')
        .single()

      if (expError || !createdExpense) {
        setError(
          expError?.message ||
            t('Failed to save expense.', 'খরচ সেভ করতে সমস্যা হয়েছে।')
        )
        return
      }

      const { error: splitError } = await supabase.from('expense_splits').insert(
        splitsToInsert.map((s) => ({
          expense_id: createdExpense.id,
          tour_id: tourId,
          member_id: s.member_id,
          share_amount: s.share_amount,
        }))
      )

      if (splitError) {
        await supabase.from('expenses').delete().eq('id', createdExpense.id)
        setError(
          splitError.message ||
            t('Failed to save expense splits.', 'ভাগ সেভ করতে সমস্যা হয়েছে।')
        )
        return
      }

      setAmount('')
      setTitle('')
      setNote('')
      onSaved()
    } catch {
      setError(t('Failed to save expense.', 'খরচ সেভ করতে সমস্যা হয়েছে।'))
    } finally {
      setSaving(false)
    }
  }

  const formatMemberOption = (m: TourMember) => {
    const size = getMemberPartySize(m)
    const selfTag = m.user_id === currentUserId ? t(' (You)', ' (আপনি)') : ''
    const sizeTag =
      size > 1
        ? ` • ${formatNumber(size, lang)} ${t('people', 'জন')}`
        : ''
    return `${m.profile.full_name}${selfTag}${sizeTag}`
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
      {/* Left Form Card (7 cols) */}
      <section className="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 sm:p-6 lg:p-8 flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-light-surface-container-low">
          <button
            type="button"
            onClick={() => {
              setEntryType('expense')
              setError(null)
            }}
            className={`py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 text-[14px] font-semibold transition-colors cursor-pointer ${
              entryType === 'expense'
                ? 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant/50'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              shopping_bag
            </span>
            <span>{t('Add Expense', 'খরচ এন্ট্রি')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEntryType('deposit')
              setError(null)
            }}
            className={`py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 text-[14px] font-semibold transition-colors cursor-pointer ${
              entryType === 'deposit'
                ? 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant/50'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              savings
            </span>
            <span>{t('Add Deposit', 'জমা এন্ট্রি')}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-3 text-[13px] font-medium flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Amount */}
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              {t('Amount (BDT) *', 'টাকার পরিমাণ (BDT) *')}
            </span>
            <div className="relative flex items-center">
              <span
                aria-hidden="true"
                className="text-[20px] font-semibold text-light-primary absolute left-4 pointer-events-none"
              >
                ৳
              </span>
              <input
                type="number"
                required
                min="1"
                step="any"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full min-h-[54px] pl-10 pr-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-[24px] font-semibold tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none"
              />
            </div>
          </label>

          {/* Description / Note */}
          {entryType === 'expense' ? (
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                {t('Expense Description *', 'খরচের বিবরণ *')}
              </span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t(
                  'e.g. Breakfast & coffee, Bus tickets',
                  'যেমন: সকালের নাস্তা ও কফি, চান্দের গাড়ি ভাড়া'
                )}
                className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
              />
            </label>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                {t('Deposit Note / Method (Optional)', 'জমার মাধ্যম বা নোট (ঐচ্ছিক)')}
              </span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t(
                  'e.g. Group deposit for family via bKash',
                  'যেমন: পরিবারের সবার প্রথম কিস্তি বিকাশে জমা'
                )}
                className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
              />
            </label>
          )}

          {/* Member + Date/Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {entryType === 'expense' ? (
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Paid By / Source', 'কে খরচ করেছে / উৎস')}
                </span>
                <select
                  value={payerSelect}
                  onChange={(e) => setPayerSelect(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                >
                  <option value="__FUND__">
                    {t('Tour Fund', 'ট্যুর ফান্ড')} ({t('Cash', 'অবশিষ্ট')}:{' '}
                    {formatTaka(summary.remainingFundCash, false, lang)})
                  </option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {formatMemberOption(m)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Deposited By (Account / Group)', 'কে টাকা জমা দিয়েছে (মেম্বার ও সাথী)')}
                </span>
                <select
                  value={depositMemberId}
                  onChange={(e) => setDepositMemberId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                >
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {formatMemberOption(m)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                {t('Date & Time', 'তারিখ ও সময়')}
              </span>
              <input
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
              />
            </label>
          </div>

          {entryType === 'expense' && (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Category', 'ক্যাটাগরি')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_KEYS.map((key) => {
                    const cat = EXPENSE_CATEGORIES[key]
                    const active = category === key
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCategory(key)}
                        className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant/60 hover:bg-light-surface-container'
                        }`}
                      >
                        {lang === 'bn' ? cat.bn : cat.en}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Split Configuration */}
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-light-on-surface">
                    {t('Split Per Person', 'খরচ ভাগের ধরন')}
                  </span>
                  <div className="inline-flex gap-1 bg-light-surface-container-lowest p-0.5 rounded-lg border border-light-outline-variant/50">
                    {(
                      [
                        { id: 'equal_all', en: 'All (By Headcount)', bn: 'সবার (জনপ্রতি)' },
                        { id: 'selected', en: 'Selected', bn: 'নির্বাচিত' },
                        { id: 'custom', en: 'Custom', bn: 'কাস্টম' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSplitType(opt.id)}
                        className={`px-2.5 py-1 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
                          splitType === opt.id
                            ? 'bg-light-primary text-light-on-primary'
                            : 'text-light-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {lang === 'bn' ? opt.bn : opt.en}
                      </button>
                    ))}
                  </div>
                </div>

                {splitType === 'equal_all' && (
                  <p className="text-[12px] text-light-on-surface-variant">
                    {t(
                      `Divided across ${formatNumber(totalHeadcount, lang)} total people (including each member's companions).`,
                      `মোট ${formatNumber(totalHeadcount, lang)} জন সদস্যের (সাথীসহ) মাঝে জনপ্রতি সমানভাবে ভাগ হবে।`
                    )}
                  </p>
                )}

                {splitType === 'selected' && (
                  <div className="flex flex-wrap gap-1.5">
                    {members.map((m) => {
                      const active = selectedMemberIds.includes(m.user_id)
                      const size = getMemberPartySize(m)
                      return (
                        <button
                          key={m.user_id}
                          type="button"
                          onClick={() => toggleMember(m.user_id)}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-light-secondary-container text-light-on-secondary-container border-light-primary/40'
                              : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant/60'
                          }`}
                        >
                          {active && (
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              check
                            </span>
                          )}
                          <span>{m.profile.full_name}</span>
                          {size > 1 && (
                            <span className="opacity-80">
                              ({formatNumber(size, lang)})
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}

                {splitType === 'custom' && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-light-on-surface-variant">
                        {t('Remaining:', 'অবশিষ্ট:')}{' '}
                        <strong
                          className={
                            Math.abs(customDiff) < 0.5
                              ? 'text-success'
                              : 'text-light-error'
                          }
                        >
                          {formatTaka(customDiff, false, lang)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={fillCustomProportionally}
                        className="font-semibold text-light-primary hover:underline cursor-pointer"
                      >
                        {t('Fill by headcount', 'জনসংখ্যা অনুযায়ী বসিয়ে দিন')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {members.map((m) => {
                        const size = getMemberPartySize(m)
                        return (
                          <div
                            key={m.user_id}
                            className="flex items-center justify-between gap-2 bg-light-surface-container-lowest rounded-lg px-3 py-1.5 border border-light-outline-variant/60"
                          >
                            <span className="text-[12px] text-light-on-surface truncate">
                              {m.profile.full_name}
                              {size > 1 ? ` (${formatNumber(size, lang)})` : ''}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0"
                              value={customShares[m.user_id] ?? ''}
                              onChange={(e) =>
                                setCustomShares((prev) => ({
                                  ...prev,
                                  [m.user_id]: e.target.value,
                                }))
                              }
                              className="w-24 px-2 py-1 rounded border border-light-outline-variant text-right text-[13px] font-semibold tabular-nums outline-none focus:border-light-primary"
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Note (Optional)', 'অতিরিক্ত নোট (ঐচ্ছিক)')}
                </span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t(
                    'e.g. Receipt #42 or extra details',
                    'যেমন: হোটেল রিসিপ্ট নং বা বিস্তারিত'
                  )}
                  className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                />
              </label>
            </>
          )}

          {/* Submit Row */}
          <div className="pt-4 border-t border-light-outline-variant/40 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center justify-center px-4 py-2 min-h-[44px] rounded-lg bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low text-[14px] font-semibold transition-colors cursor-pointer"
            >
              {t('Cancel', 'বাতিল')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-2 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                check
              </span>
              <span>
                {saving
                  ? t('Saving...', 'সেভ হচ্ছে...')
                  : entryType === 'deposit'
                    ? t('Save Deposit', 'জমা সেভ করুন')
                    : t('Save Expense', 'খরচ সেভ করুন')}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Right Impact Preview Card (5 cols) */}
      <aside className="lg:col-span-5 flex flex-col gap-5">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-light-on-surface">
              {t('Live Impact Preview', 'হিসাবের পূর্বরূপ (Preview)')}
            </h2>
            <span className="text-[12px] font-semibold text-light-primary">
              {entryType === 'deposit'
                ? t('Tour Fund Deposit', 'ট্যুর ফান্ড জমা')
                : splitType === 'equal_all'
                  ? `${formatNumber(totalHeadcount, lang)} ${t('people', 'জন')}`
                  : splitType === 'selected'
                    ? `${formatNumber(selectedHeadcount, lang)} ${t('people', 'জন')}`
                    : t('Custom split', 'কাস্টম ভাগ')}
            </span>
          </header>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between py-2 border-b border-light-outline-variant/40">
              <span className="text-[14px] text-light-on-surface-variant">
                {t('Entry Amount', 'এন্ট্রি পরিমাণ')}
              </span>
              <span className="text-[16px] font-semibold text-light-on-surface tabular-nums">
                {formatTaka(numericAmount, false, lang)}
              </span>
            </div>

            {entryType === 'expense' ? (
              <>
                <div className="flex items-center justify-between py-2 border-b border-light-outline-variant/40">
                  <span className="text-[14px] text-light-on-surface-variant">
                    {t('Per-person share added', 'জনপ্রতি ভাগ বাড়বে')}
                  </span>
                  <span className="text-[14px] font-medium text-light-on-surface tabular-nums">
                    +{formatTaka(preview.perPersonDelta, false, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-[14px] text-light-on-surface-variant">
                    {t('New Total Tour Spend', 'নতুন মোট ট্যুর খরচ')}
                  </span>
                  <span className="text-[16px] font-semibold text-light-primary tabular-nums">
                    {formatTaka(preview.newTotalExpense, false, lang)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between py-2 border-b border-light-outline-variant/40">
                  <span className="text-[14px] text-light-on-surface-variant">
                    {t('New Total Fund Deposits', 'নতুন মোট ফান্ড জমা')}
                  </span>
                  <span className="text-[14px] font-medium text-light-on-surface tabular-nums">
                    {formatTaka(preview.newFundTotal, false, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-[14px] text-light-on-surface-variant">
                    {t('Remaining Fund Cash', 'ফান্ডে অবশিষ্ট ক্যাশ হবে')}
                  </span>
                  <span className="text-[16px] font-semibold text-light-primary tabular-nums">
                    {formatTaka(preview.newFundCash, false, lang)}
                  </span>
                </div>
              </>
            )}
          </div>

          {isFundExpense ? (
            <footer className="p-4 rounded-lg bg-light-secondary-container/70 flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-light-on-secondary-container">
                {t('Remaining in Tour Fund', 'ফান্ডে অবশিষ্ট থাকবে')}
              </span>
              <span className="text-[16px] font-semibold text-light-on-secondary-container tabular-nums">
                {formatTaka(preview.newFundCash, false, lang)}
              </span>
            </footer>
          ) : (
            <footer
              className={`p-4 rounded-lg flex items-center justify-between gap-2 ${
                preview.newMemberBalance >= 0.5
                  ? 'bg-success-container/70 text-on-success-container'
                  : preview.newMemberBalance <= -0.5
                    ? 'bg-light-error-container/80 text-light-on-error-container'
                    : 'bg-light-surface-container text-light-on-surface'
              }`}
            >
              <span className="text-[12px] font-semibold truncate">
                {lang === 'bn'
                  ? `${preview.targetName}${preview.targetPartySize > 1 ? ` (${formatNumber(preview.targetPartySize, lang)} জন)` : ''}-এর নতুন ${
                      preview.newMemberBalance >= 0.5
                        ? 'পাওনা'
                        : preview.newMemberBalance <= -0.5
                          ? 'বাকি'
                          : 'অবস্থা'
                    }`
                  : `${preview.targetName}${preview.targetPartySize > 1 ? ` (${preview.targetPartySize})` : ''}'s new ${
                      preview.newMemberBalance >= 0.5
                        ? 'receivable'
                        : preview.newMemberBalance <= -0.5
                          ? 'due'
                          : 'balance'
                    }`}
              </span>
              <span className="text-[16px] font-semibold tabular-nums shrink-0">
                {formatTaka(preview.newMemberBalance, true, lang)}
              </span>
            </footer>
          )}
        </article>
      </aside>
    </div>
  )
}

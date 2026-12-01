'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  formatDate,
  formatNumber,
  formatTaka,
  generateInviteCode,
  getInitials,
} from '@/lib/format'
import { LanguageToggle, useLanguage } from '@/lib/i18n'
import type { Profile, Tour } from '@/types/tour'

export interface TourCardItem extends Tour {
  memberCount: number
  totalExpense: number
  totalDeposited: number
  myRole: 'admin' | 'member'
}

interface ToursHomeClientProps {
  profile: Profile
  initialTours: TourCardItem[]
}

export function ToursHomeClient({
  profile,
  initialTours,
}: ToursHomeClientProps) {
  const router = useRouter()
  const { lang, t } = useLanguage()
  const [tours, setTours] = useState<TourCardItem[]>(initialTours)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showJoinModal, setShowJoinModal] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [destination, setDestination] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [description, setDescription] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)

  const activeTours = tours.filter((tour) => tour.status === 'active')
  const completedTours = tours.filter((tour) => tour.status === 'completed')

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  async function handleCopyCode(tour: TourCardItem, e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(tour.invite_code)
      setCopiedId(tour.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // ignore
    }
  }

  async function handleCreateTour(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setCreating(true)
    setCreateError(null)

    try {
      const supabase = createClient()
      const inviteCode = generateInviteCode()

      const { data, error } = await supabase
        .from('tours')
        .insert({
          title: title.trim(),
          destination: destination.trim() || null,
          description: description.trim() || null,
          start_date: startDate || null,
          end_date: endDate || null,
          invite_code: inviteCode,
          created_by: profile.id,
        })
        .select('*')
        .single()

      if (error || !data) {
        setCreateError(
          error?.message ||
            t('Failed to create tour.', 'ট্যুর তৈরি করতে সমস্যা হয়েছে।')
        )
        return
      }

      const newItem: TourCardItem = {
        ...(data as Tour),
        memberCount: 1,
        totalExpense: 0,
        totalDeposited: 0,
        myRole: 'admin',
      }

      setTours((prev) => [newItem, ...prev])
      setShowCreateModal(false)
      setTitle('')
      setDestination('')
      setStartDate('')
      setEndDate('')
      setDescription('')
      router.push(`/tours/${data.id}`)
    } catch {
      setCreateError(
        t('Could not create tour. Please try again.', 'ট্যুর তৈরি করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।')
      )
    } finally {
      setCreating(false)
    }
  }

  async function handleJoinTour(e: React.FormEvent) {
    e.preventDefault()
    if (!inviteCodeInput.trim()) return
    setJoining(true)
    setJoinError(null)

    try {
      const supabase = createClient()
      const { data: tourId, error } = await supabase.rpc('join_tour_by_code', {
        p_invite_code: inviteCodeInput.trim(),
      })

      if (error || !tourId) {
        setJoinError(
          t(
            'Invalid invite code. Please check the code and try again.',
            'ইনভাইট কোডটি সঠিক নয়। কোডটি আবার যাচাই করুন।'
          )
        )
        return
      }

      setShowJoinModal(false)
      setInviteCodeInput('')
      router.push(`/tours/${tourId}`)
      router.refresh()
    } catch {
      setJoinError(
        t('Could not join tour.', 'ট্যুরে যোগ দিতে সমস্যা হয়েছে।')
      )
    } finally {
      setJoining(false)
    }
  }

  return (
    <div className="min-h-screen flex bg-light-surface pb-20 lg:pb-0">
      {/* Persistent Left Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 min-h-screen sticky top-0 h-screen bg-light-surface-container-lowest border-r border-light-outline-variant/60 flex-col justify-between p-6">
        <div className="flex flex-col gap-8">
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

          <div className="p-4 rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-light-on-surface-variant">
                {t('My Tours', 'মোট যুক্ত ট্যুর')}
              </span>
              <span
                role="status"
                aria-label="Active"
                className="inline-block w-2.5 h-2.5 rounded-full bg-success"
              />
            </div>
            <p className="text-[16px] font-semibold text-light-on-surface tabular-nums">
              {formatNumber(tours.length, lang)} {t('Tours', 'টি ট্যুর')}
            </p>
            <span className="font-mono text-[12px] text-light-primary">
              {t('Active', 'চলমান')} {formatNumber(activeTours.length, lang)} •{' '}
              {t('Done', 'সম্পন্ন')} {formatNumber(completedTours.length, lang)}
            </span>
          </div>

          <nav aria-label="Primary" className="flex flex-col gap-1">
            <Link
              href="/"
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-light-secondary-container text-light-on-secondary-container"
            >
              <span className="material-symbols-outlined material-symbols-filled text-[20px]" aria-hidden="true">
                explore
              </span>
              <span className="text-[14px] font-semibold">
                {t('All Tours', 'আমার ট্যুরসমূহ')}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors cursor-pointer text-left"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                add_circle
              </span>
              <span className="text-[14px] font-semibold">
                {t('Create New Tour', 'নতুন ট্যুর তৈরি')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowJoinModal(true)}
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors cursor-pointer text-left"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                key
              </span>
              <span className="text-[14px] font-semibold">
                {t('Join with Code', 'কোড দিয়ে যোগ দিন')}
              </span>
            </button>
          </nav>
        </div>

        {/* Logged-in Member Block */}
        <div className="pt-4 border-t border-light-outline-variant/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
              <span className="text-[12px] font-semibold">
                {getInitials(profile.full_name)}
              </span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[14px] font-semibold text-light-on-surface truncate">
                {profile.full_name}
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
        <header className="lg:hidden sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                luggage
              </span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[16px] font-semibold text-light-on-surface leading-tight truncate">
                {t('TourHishab', 'ভ্রমণহিসাব')}
              </span>
              <span className="text-[11px] text-light-on-surface-variant truncate">
                {profile.full_name} • {formatNumber(tours.length, lang)}{' '}
                {t('tours', 'টি ট্যুর')}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <LanguageToggle compact />
            <button
              onClick={handleLogout}
              aria-label={t('Sign out', 'লগআউট')}
              className="w-9 h-9 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0 cursor-pointer"
            >
              <span className="text-[12px] font-semibold">
                {getInitials(profile.full_name)}
              </span>
            </button>
          </div>
        </header>

        {/* Desktop Header */}
        <header className="hidden lg:flex bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-8 py-4 items-center justify-between gap-4">
          <div className="flex flex-col">
            <h1 className="text-[24px] leading-[32px] font-semibold text-light-on-surface">
              {t('My Tours & Travel Ledgers', 'আমার ট্যুর ও ভ্রমণের হিসাব')}
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              {t(
                'Create a new tour or join an existing group using an invite code',
                'নতুন ট্যুর তৈরি করুন অথবা ইনভাইট কোড দিয়ে বন্ধুদের ট্যুরে যোগ দিন'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageToggle />
            <button
              type="button"
              onClick={() => setShowJoinModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-lg bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                key
              </span>
              <span className="text-[14px] font-semibold">
                {t('Join with Code', 'কোড দিয়ে যোগ দিন')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                add
              </span>
              <span className="text-[14px] font-semibold">
                {t('Create Tour', 'নতুন ট্যুর তৈরি')}
              </span>
            </button>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto flex flex-col gap-6 lg:gap-8">
          <div className="lg:hidden grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary text-[13px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              {t('Create Tour', 'নতুন ট্যুর তৈরি')}
            </button>
            <button
              type="button"
              onClick={() => setShowJoinModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-[13px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                key
              </span>
              {t('Join with Code', 'কোড দিয়ে যোগ দিন')}
            </button>
          </div>

          {tours.length === 0 ? (
            <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-8 sm:p-12 text-center flex flex-col items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-light-secondary-container text-light-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[30px]" aria-hidden="true">
                  luggage
                </span>
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-[20px] font-semibold text-light-on-surface">
                  {t('No tours yet', 'এখনো কোনো ট্যুরে যুক্ত হননি')}
                </h2>
                <p className="text-[14px] text-light-on-surface-variant">
                  {t(
                    'Create your first tour and share the invite code with friends, or join an existing tour right away.',
                    'নতুন ট্যুর তৈরি করে বন্ধুদের সাথে ইনভাইট কোড শেয়ার করুন, অথবা বন্ধুর কোড দিয়ে এখনই ট্যুরে যোগ দিন।'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container text-[14px] font-semibold transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    add
                  </span>
                  {t('Create First Tour', 'প্রথম ট্যুর তৈরি করুন')}
                </button>
                <button
                  onClick={() => setShowJoinModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low text-[14px] font-semibold transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    key
                  </span>
                  {t('Enter Invite Code', 'ইনভাইট কোড দিন')}
                </button>
              </div>
            </section>
          ) : (
            <div className="flex flex-col gap-8">
              {activeTours.length > 0 && (
                <section className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[18px] lg:text-[20px] font-semibold text-light-on-surface flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-success" />
                      {t('Active Tours', 'চলমান ট্যুর')}
                    </h2>
                    <span className="px-3 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[12px] font-semibold tabular-nums">
                      {formatNumber(activeTours.length, lang)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {activeTours.map((tour) => (
                      <TourCard
                        key={tour.id}
                        tour={tour}
                        copiedId={copiedId}
                        onCopyCode={handleCopyCode}
                      />
                    ))}
                  </div>
                </section>
              )}

              {completedTours.length > 0 && (
                <section className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[18px] font-semibold text-light-on-surface-variant flex items-center gap-2">
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        check_circle
                      </span>
                      {t('Completed Tours', 'সম্পন্ন ট্যুর')}
                    </h2>
                    <span className="px-3 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant text-[12px] font-semibold tabular-nums">
                      {formatNumber(completedTours.length, lang)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {completedTours.map((tour) => (
                      <TourCard
                        key={tour.id}
                        tour={tour}
                        copiedId={copiedId}
                        onCopyCode={handleCopyCode}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-light-surface-container-lowest border-t border-light-outline-variant/60 grid grid-cols-3"
      >
        <Link
          href="/"
          className="py-2 flex flex-col items-center justify-center gap-0.5 text-light-primary"
        >
          <span className="material-symbols-outlined material-symbols-filled text-[22px]" aria-hidden="true">
            explore
          </span>
          <span className="text-[11px] font-medium">{t('Tours', 'ট্যুরসমূহ')}</span>
        </Link>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="py-2 flex flex-col items-center justify-center gap-0.5 text-light-on-surface-variant cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            add_circle
          </span>
          <span className="text-[11px] font-medium">{t('New Tour', 'নতুন ট্যুর')}</span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="py-2 flex flex-col items-center justify-center gap-0.5 text-light-on-surface-variant cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            logout
          </span>
          <span className="text-[11px] font-medium">{t('Sign Out', 'লগআউট')}</span>
        </button>
      </nav>

      {/* Create Tour Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-light-on-surface/40 flex items-center justify-center p-4">
          <div className="bg-light-surface-container-lowest rounded-2xl w-full max-w-lg border border-light-outline-variant/70 overflow-hidden">
            <div className="px-6 py-4 border-b border-light-outline-variant/50 flex items-center justify-between">
              <h3 className="text-[18px] font-semibold text-light-on-surface">
                {t('Create New Tour', 'নতুন ট্যুর তৈরি করুন')}
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-light-outline hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleCreateTour} className="p-6 flex flex-col gap-4">
              {createError && (
                <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2.5 text-[13px]">
                  {createError}
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Tour Name *', 'ট্যুরের নাম *')}
                </span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('e.g. Sajek Valley Tour 2026', 'যেমন: সাজেক ভ্যালি ট্যুর')}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Destination (Optional)', 'গন্তব্য (ঐচ্ছিক)')}
                </span>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={t('e.g. Sajek, Rangamati', 'যেমন: সাজেক, রাঙ্গামাটি')}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-light-on-surface">
                    {t('Start Date', 'শুরুর তারিখ')}
                  </span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-light-on-surface">
                    {t('End Date', 'শেষের তারিখ')}
                  </span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Description (Optional)', 'বিবরণ (ঐচ্ছিক)')}
                </span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('e.g. 3 days 2 nights group trip', 'যেমন: সবার জন্য উন্মুক্ত হিসাব')}
                  className="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px] resize-none"
                />
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 min-h-[44px] rounded-lg border border-light-outline-variant text-[14px] font-semibold text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 px-5 py-2 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  {creating
                    ? t('Creating...', 'তৈরি হচ্ছে...')
                    : t('Create Tour', 'ট্যুর তৈরি করুন')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Join Tour Modal */}
      {showJoinModal && (
        <div className="fixed inset-0 z-50 bg-light-on-surface/40 flex items-center justify-center p-4">
          <div className="bg-light-surface-container-lowest rounded-2xl w-full max-w-md border border-light-outline-variant/70 overflow-hidden">
            <div className="px-6 py-4 border-b border-light-outline-variant/50 flex items-center justify-between">
              <h3 className="text-[18px] font-semibold text-light-on-surface">
                {t('Join Tour with Code', 'ইনভাইট কোড দিয়ে যোগ দিন')}
              </h3>
              <button
                onClick={() => setShowJoinModal(false)}
                className="p-1.5 rounded-lg text-light-outline hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleJoinTour} className="p-6 flex flex-col gap-4">
              {joinError && (
                <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2.5 text-[13px]">
                  {joinError}
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  {t('Tour Invite Code *', 'ট্যুরের ইনভাইট কোড লিখুন *')}
                </span>
                <input
                  type="text"
                  required
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="TR8K2P9Q"
                  className="w-full min-h-[48px] px-4 py-2 rounded-lg border border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-center font-mono text-[18px] font-semibold tracking-widest uppercase"
                />
                <span className="text-[12px] text-light-on-surface-variant">
                  {t(
                    'Enter the invite code shared by your tour member to join the shared dashboard.',
                    'বন্ধুর কাছ থেকে পাওয়া কোড বসিয়ে সরাসরি শেয়ার্ড ড্যাশবোর্ডে যুক্ত হন।'
                  )}
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="px-4 py-2 min-h-[44px] rounded-lg border border-light-outline-variant text-[14px] font-semibold text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="inline-flex items-center gap-2 px-5 py-2 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold cursor-pointer"
                >
                  {joining
                    ? t('Joining...', 'যুক্ত হচ্ছে...')
                    : t('Join Tour', 'ট্যুরে যোগ দিন')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function TourCard({
  tour,
  copiedId,
  onCopyCode,
}: {
  tour: TourCardItem
  copiedId: string | null
  onCopyCode: (tour: TourCardItem, e: React.MouseEvent) => void
}) {
  const { lang, t } = useLanguage()
  const isCompleted = tour.status === 'completed'

  return (
    <Link
      href={`/tours/${tour.id}`}
      className="group bg-light-surface-container-lowest border border-light-outline-variant/60 hover:border-light-primary rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors duration-150"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[12px] font-semibold px-2.5 py-0.5 rounded-full ${
              isCompleted
                ? 'bg-light-surface-container text-light-on-surface-variant'
                : 'bg-success-container text-on-success-container'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isCompleted ? 'bg-light-outline' : 'bg-success'
              }`}
            />
            {isCompleted ? t('Completed', 'সম্পন্ন') : t('Active', 'চলমান')}
          </span>

          <button
            onClick={(e) => onCopyCode(tour, e)}
            className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-light-primary bg-light-surface-container-low hover:bg-light-secondary-container px-2.5 py-1 rounded-full transition-colors cursor-pointer"
            title={t('Copy invite code', 'কোড কপি করুন')}
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              {copiedId === tour.id ? 'check' : 'content_copy'}
            </span>
            {copiedId === tour.id ? t('Copied', 'কপি হয়েছে') : tour.invite_code}
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <h3 className="text-[18px] font-semibold text-light-on-surface group-hover:text-light-primary transition-colors line-clamp-1">
            {tour.title}
          </h3>
          {tour.destination && (
            <p className="text-[13px] text-light-on-surface-variant flex items-center gap-1">
              <span className="material-symbols-outlined text-[15px] text-light-primary" aria-hidden="true">
                location_on
              </span>
              <span className="truncate">{tour.destination}</span>
            </p>
          )}
          {(tour.start_date || tour.end_date) && (
            <p className="text-[12px] text-light-on-surface-variant">
              {tour.start_date ? formatDate(tour.start_date, lang) : ''}
              {tour.end_date ? ` – ${formatDate(tour.end_date, lang)}` : ''}
            </p>
          )}
        </div>
      </div>

      <div className="pt-4 border-t border-light-outline-variant/40 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-light-surface-container-low rounded-lg p-3">
            <span className="text-[11px] font-medium text-light-on-surface-variant block">
              {t('Total Spent', 'মোট খরচ')}
            </span>
            <span className="text-[16px] font-semibold text-light-on-surface tabular-nums">
              {formatTaka(tour.totalExpense, false, lang)}
            </span>
          </div>
          <div className="bg-light-surface-container-low rounded-lg p-3">
            <span className="text-[11px] font-medium text-light-on-surface-variant block">
              {t('Total Deposited', 'মোট জমা')}
            </span>
            <span className="text-[16px] font-semibold text-light-tertiary tabular-nums">
              {formatTaka(tour.totalDeposited, false, lang)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-[13px]">
          <span className="text-light-on-surface-variant flex items-center gap-1">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              group
            </span>
            {formatNumber(tour.memberCount, lang)} {t('members', 'জন সদস্য')}
          </span>
          <span className="font-semibold text-light-primary inline-flex items-center gap-1">
            {t('Dashboard', 'ড্যাশবোর্ড')}
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              arrow_forward
            </span>
          </span>
        </div>
      </div>
    </Link>
  )
}

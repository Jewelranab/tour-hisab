'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { LanguageToggle, useLanguage } from '@/lib/i18n'

export default function LoginPage() {
  const router = useRouter()
  const { t } = useLanguage()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const supabase = createClient()
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (signInError) {
        if (signInError.message.toLowerCase().includes('invalid login')) {
          setError(
            t(
              'Invalid email or password. Please try again.',
              'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।'
            )
          )
        } else {
          setError(signInError.message)
        }
        return
      }

      router.push('/')
      router.refresh()
    } catch {
      setError(
        t(
          'Unable to sign in. Please check your internet connection.',
          'লগইন করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করুন।'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex flex-col justify-between sm:justify-center items-center p-6 sm:p-8 bg-light-surface sm:bg-light-surface-container-low">
      <div className="w-full max-w-md flex justify-end mb-3 sm:mb-4">
        <LanguageToggle compact />
      </div>

      <div className="flex-1 sm:flex-none flex flex-col justify-center w-full max-w-md">
        <div className="w-full sm:bg-light-surface-container-lowest sm:border sm:border-light-outline-variant/60 sm:rounded-2xl sm:p-8 flex flex-col gap-7">
          {/* Brand Header */}
          <header className="flex flex-col items-center text-center gap-2">
            <div className="w-14 h-14 sm:w-12 sm:h-12 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[28px] sm:text-[26px]" aria-hidden="true">
                luggage
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <h1 className="text-[24px] leading-[32px] font-semibold text-light-on-surface">
                {t('TourHishab', 'ভ্রমণহিসাব (TourHishab)')}
              </h1>
              <p className="text-[14px] leading-[20px] text-light-on-surface-variant text-balance">
                {t(
                  'Sign in to your account to log tour expenses & deposits',
                  'নিজের একাউন্টে লগইন করে ট্যুরের খরচ এন্ট্রি দিন'
                )}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container mt-1">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                explore
              </span>
              <span className="text-[12px] font-semibold tracking-wide">
                {t('Group Tour Expense & Settlement', 'গ্রুপ ট্যুর খরচ ও চূড়ান্ত হিসাব')}
              </span>
            </span>
          </header>

          {error && (
            <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-3 text-[13px] font-medium flex items-start gap-2">
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          {/* Login Form */}
          <form
            onSubmit={handleSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant/60 sm:border-0 rounded-2xl p-6 sm:p-0 flex flex-col gap-4"
          >
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                {t('Email Address', 'ইমেইল অ্যাড্রেস')}
              </span>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none"
                >
                  mail
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  inputMode="email"
                  autoComplete="email"
                  className="w-full min-h-[44px] pl-11 pr-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px] transition-colors"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                {t('Password', 'পাসওয়ার্ড')}
              </span>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none"
                >
                  lock
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('Enter your password', 'আপনার পাসওয়ার্ড লিখুন')}
                  autoComplete="current-password"
                  className="w-full min-h-[44px] pl-11 pr-11 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={t('Toggle password visibility', 'পাসওয়ার্ড দেখুন')}
                  className="absolute right-2 p-1.5 text-light-outline hover:text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-1 inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[48px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-150 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {loading ? 'progress_activity' : 'login'}
              </span>
              <span className="text-[14px] font-semibold">
                {loading
                  ? t('Signing in...', 'লগইন হচ্ছে...')
                  : t('Sign In', 'লগইন করুন')}
              </span>
            </button>
          </form>

          {/* Footer Link to Signup */}
          <footer className="pt-4 sm:border-t sm:border-light-outline-variant/50 flex flex-col items-center gap-1.5 text-center">
            <p className="text-[14px] text-light-on-surface-variant">
              {t('New member? Create your own account', 'নতুন সদস্য? নিজের নামে একাউন্ট খুলতে চান?')}
            </p>
            <Link
              href="/signup"
              className="text-[14px] font-semibold text-light-primary hover:underline inline-flex items-center gap-1"
            >
              <span>{t('Create Account', 'নতুন একাউন্ট তৈরি করুন')}</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                arrow_forward
              </span>
            </Link>
          </footer>
        </div>
      </div>
    </main>
  )
}

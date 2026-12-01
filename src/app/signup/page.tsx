'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { LanguageToggle, useLanguage } from '@/lib/i18n'

export default function SignupPage() {
  const router = useRouter()
  const { t } = useLanguage()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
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
      const cleanEmail = email.trim()

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim() || null,
          },
        },
      })

      if (signUpError) {
        if (signUpError.message.toLowerCase().includes('already registered')) {
          setError(
            t(
              'An account with this email already exists. Please sign in instead.',
              'এই ইমেইল দিয়ে আগেই একাউন্ট খোলা আছে। লগইন পেজ থেকে প্রবেশ করুন।'
            )
          )
        } else {
          setError(signUpError.message)
        }
        return
      }

      // Auto-confirm trigger confirms the user immediately on insert.
      // If signUp did not return a session directly, sign in right away with zero confirmation step.
      if (!data.session) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })
        if (signInError) {
          setError(signInError.message)
          return
        }
      }

      router.push('/')
      router.refresh()
    } catch {
      setError(
        t(
          'Could not create account. Please try again.',
          'একাউন্ট তৈরি করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
        )
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex flex-col justify-center items-center p-6 sm:p-8 bg-light-surface sm:bg-light-surface-container-low">
      <div className="w-full max-w-md flex justify-end mb-3 sm:mb-4">
        <LanguageToggle compact />
      </div>

      <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 sm:p-8 flex flex-col gap-6">
        {/* Brand Header */}
        <header className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
              luggage
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-[22px] leading-[30px] font-semibold text-light-on-surface">
              {t('Create Member Account', 'ভ্রমণহিসাব — নতুন সদস্য')}
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              {t(
                'Instant signup — no email confirmation required',
                'ইমেইল ভেরিফিকেশন ছাড়াই সাথে সাথে একাউন্ট খুলে লগইন করুন'
              )}
            </p>
          </div>
        </header>

        {error && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-3 text-[13px] font-medium flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              {t('Full Name *', 'আপনার পূর্ণ নাম *')}
            </span>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none" aria-hidden="true">
                person
              </span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t('e.g. Juel Rana', 'যেমন: জয়েল রানা')}
                className="w-full min-h-[44px] pl-11 pr-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              {t('Phone Number (Optional)', 'ফোন নম্বর (ঐচ্ছিক)')}
            </span>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none" aria-hidden="true">
                call
              </span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full min-h-[44px] pl-11 pr-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              {t('Email Address *', 'ইমেইল অ্যাড্রেস *')}
            </span>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none" aria-hidden="true">
                mail
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                inputMode="email"
                className="w-full min-h-[44px] pl-11 pr-4 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              {t('Password (min 6 characters) *', 'পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *')}
            </span>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none" aria-hidden="true">
                lock
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('Create a password', 'পাসওয়ার্ড দিন')}
                className="w-full min-h-[44px] pl-11 pr-11 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none text-[14px]"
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
            className="w-full mt-1 inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[48px] rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {loading ? 'progress_activity' : 'person_add'}
            </span>
            <span className="text-[14px] font-semibold">
              {loading
                ? t('Creating account...', 'তৈরি হচ্ছে...')
                : t('Create Account & Sign In', 'একাউন্ট তৈরি করুন')}
            </span>
          </button>
        </form>

        <footer className="pt-4 border-t border-light-outline-variant/50 flex flex-col items-center gap-1 text-center">
          <p className="text-[14px] text-light-on-surface-variant">
            {t('Already have an account?', 'আগে থেকেই একাউন্ট আছে?')}
          </p>
          <Link
            href="/login"
            className="text-[14px] font-semibold text-light-primary hover:underline inline-flex items-center gap-1"
          >
            <span>{t('Sign In', 'লগইন করুন')}</span>
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_forward
            </span>
          </Link>
        </footer>
      </div>
    </main>
  )
}

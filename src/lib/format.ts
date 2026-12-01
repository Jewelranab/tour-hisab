import type { ExpenseCategory } from '@/types/tour'
import type { Lang } from '@/lib/i18n'

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d)
}

export function formatNumber(input: string | number, lang: Lang = 'en'): string {
  return lang === 'bn' ? toBanglaDigits(input) : String(input)
}

export function formatTaka(
  amount: number,
  showSign = false,
  lang: Lang = 'en'
): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const abs = Math.abs(safe)
  const hasFraction = Math.abs(abs - Math.round(abs)) >= 0.01
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs)

  const numText = lang === 'bn' ? toBanglaDigits(formatted) : formatted
  if (showSign && Math.abs(safe) >= 0.01) {
    return safe > 0 ? `+৳ ${numText}` : `-৳ ${numText}`
  }
  return safe < -0.009 ? `-৳ ${numText}` : `৳ ${numText}`
}

export function formatDateTime(isoString: string, lang: Lang = 'en'): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

export function formatDate(dateString: string | null, lang: Lang = 'en'): string {
  if (!dateString) return lang === 'bn' ? 'নির্ধারিত নয়' : 'Not set'
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return dateString
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date)
  } catch {
    return dateString
  }
}

export function toLocalDateTimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = 'TR'
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}

export const EXPENSE_CATEGORIES: Record<
  ExpenseCategory,
  {
    en: string
    bn: string
    shortEn: string
    shortBn: string
    color: string
    bg: string
  }
> = {
  food: {
    en: 'Food & Dining',
    bn: 'খাওয়া-দাওয়া',
    shortEn: 'Food',
    shortBn: 'খাওয়া',
    color: '#7F4025',
    bg: '#FFE5DB',
  },
  transport: {
    en: 'Transport',
    bn: 'যাতায়াত',
    shortEn: 'Transport',
    shortBn: 'যাতায়াত',
    color: '#005C55',
    bg: '#C5E6E1',
  },
  hotel: {
    en: 'Hotel & Resort',
    bn: 'থাকা ও রিসোর্ট',
    shortEn: 'Hotel',
    shortBn: 'থাকা',
    color: '#466460',
    bg: '#D9E5E2',
  },
  activity: {
    en: 'Tickets & Entry',
    bn: 'টিকিট ও এন্ট্রি',
    shortEn: 'Tickets',
    shortBn: 'টিকিট',
    color: '#0F766E',
    bg: '#DCFCE7',
  },
  shopping: {
    en: 'Shopping',
    bn: 'কেনাকাটা',
    shortEn: 'Shopping',
    shortBn: 'কেনাকাটা',
    color: '#B45309',
    bg: '#FEF3C7',
  },
  other: {
    en: 'Other',
    bn: 'অন্যান্য',
    shortEn: 'Other',
    shortBn: 'অন্যান্য',
    color: '#3E4947',
    bg: '#EBEFED',
  },
}

export function getInitials(name: string): string {
  const cleaned = name.trim()
  if (!cleaned) return '?'
  if (/[\u0980-\u09FF]/.test(cleaned)) {
    const firstWord = cleaned.split(/\s+/)[0]
    const chars = Array.from(firstWord)
    if (chars.length >= 2 && /[\u09BE-\u09CC\u09CD]/.test(chars[1])) {
      return chars.slice(0, 2).join('')
    }
    return chars[0] ?? '?'
  }
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

export type Lang = 'en' | 'bn'

const STORAGE_KEY = 'tourhishab_lang'

interface LanguageContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  toggleLang: () => void
  t: (en: string, bn: string) => string
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: (en) => en,
})

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en')

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'bn' || saved === 'en') {
        setLangState(saved)
        document.documentElement.lang = saved
      } else {
        document.documentElement.lang = 'en'
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
      document.documentElement.lang = next
    } catch {
      // ignore
    }
  }, [])

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'bn' : 'en')
  }, [lang, setLang])

  const t = useCallback(
    (en: string, bn: string) => (lang === 'bn' ? bn : en),
    [lang]
  )

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  return useContext(LanguageContext)
}

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { lang, toggleLang } = useLanguage()

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={lang === 'en' ? 'Switch to Bangla' : 'Switch to English'}
      title={lang === 'en' ? 'বাংলায় দেখুন' : 'View in English'}
      className={`no-print inline-flex items-center justify-center gap-1.5 rounded-lg bg-light-surface-container-low hover:bg-light-secondary-container text-light-on-surface border border-light-outline-variant/80 transition-colors cursor-pointer shrink-0 ${
        compact ? 'px-2.5 py-1.5 text-[12px] min-h-[36px]' : 'px-3 py-2 text-[13px] min-h-[40px]'
      }`}
    >
      <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">
        translate
      </span>
      <span className="font-semibold leading-none">
        {lang === 'en' ? 'বাংলা' : 'EN'}
      </span>
    </button>
  )
}

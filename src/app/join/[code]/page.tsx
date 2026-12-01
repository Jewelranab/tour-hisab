import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireUserProfile } from '@/lib/supabase/profile'

export const dynamic = 'force-dynamic'

export default async function JoinByCodePage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  await requireUserProfile()
  const { code } = await params
  const supabase = await createClient()

  const { data: tourId, error } = await supabase.rpc('join_tour_by_code', {
    p_invite_code: decodeURIComponent(code),
  })

  if (!error && tourId) {
    redirect(`/tours/${tourId}`)
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-light-surface">
      <div className="max-w-md w-full bg-light-surface-container-lowest rounded-2xl border border-light-outline-variant/60 p-8 text-center flex flex-col items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center">
          <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
            error
          </span>
        </div>
        <h1 className="text-[20px] font-semibold text-light-on-surface">
          Invite Code Not Found
        </h1>
        <p className="text-[14px] text-light-on-surface-variant">
          No tour was found with code{' '}
          <span className="font-mono font-semibold text-light-on-surface">{code}</span>.
          Please double-check the code with your group.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-primary-container text-[14px] font-semibold transition-colors"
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

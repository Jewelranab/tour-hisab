import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/types/tour'

export async function requireUserProfile(): Promise<{
  userId: string
  profile: Profile
}> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    redirect('/login')
  }

  const { data: existing } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle()

  if (existing) {
    return { userId: user.id, profile: existing as Profile }
  }

  const fallbackName =
    (user.user_metadata?.full_name as string | undefined)?.trim() ||
    user.email?.split('@')[0] ||
    'সদস্য'

  const { data: created } = await supabase
    .from('profiles')
    .upsert({
      id: user.id,
      full_name: fallbackName,
      email: user.email ?? '',
      phone: (user.user_metadata?.phone as string | undefined) ?? null,
    })
    .select('*')
    .single()

  return {
    userId: user.id,
    profile: (created as Profile) ?? {
      id: user.id,
      full_name: fallbackName,
      email: user.email ?? '',
      phone: null,
      avatar_color: '#0f766e',
      created_at: new Date().toISOString(),
    },
  }
}

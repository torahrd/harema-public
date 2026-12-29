'use server'

import { revalidatePath } from 'next/cache'
import { pinSettingsInputSchema } from '@harema/shared/validations'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'

/**
 * 表示の設定(ピンの色・リストの分け方)の書込の Server Action。
 * 順序: shared の Zod(`pinSettingsInputSchema`・3 つ全部) → `getVerifiedUser()`(署名・iss・aud・期限を検証した ID トークンの `sub`)→
 * 要求ごとに作った client(本人のトークン・RLS の下)で `pin_settings` に upsert。利用者の ID は検証済みの `sub` だけを使う(client から受けない)。
 * 同意していない人(門 `private.pin_color_ok` が偽)の書込は DB の restrictive policy が止める(失敗として返す)。
 * 成功の枝でだけ、設定を読む 5 つの page(`/memo`・`/map`・`/saved`・`/lists`・`/places/[id]`)を取り直す。admin client は使わない。
 */
export type SavePinSettingsResult = { ok: true } | { ok: false; reason: 'invalid_input' | 'unauthenticated' | 'failed' }

export async function savePinSettings(input: unknown): Promise<SavePinSettingsResult> {
  const parsed = pinSettingsInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await getVerifiedUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  const supabase = await createUserSupabase()
  const { error } = await supabase.from('pin_settings').upsert(
    {
      user_id: user.id,
      want_to_go_color: parsed.data.wantToGoColor,
      visit_again_color: parsed.data.visitAgainColor,
      list_mode: parsed.data.listMode,
    },
    { onConflict: 'user_id' },
  )
  if (error) return { ok: false, reason: 'failed' }
  revalidatePath('/memo')
  revalidatePath('/map')
  revalidatePath('/saved')
  revalidatePath('/lists')
  revalidatePath('/places/[id]', 'page')
  return { ok: true }
}

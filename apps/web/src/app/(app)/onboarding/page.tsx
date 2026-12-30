import type { Metadata, Viewport } from 'next'
import { redirect } from 'next/navigation'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { HOME_PATH } from '@/lib/home-path'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { OnboardingForm } from '@/app/onboarding/onboarding-form'

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない(単位 web-session-notice)。
export const metadata: Metadata = { robots: { index: false } }

/** ブラウザのバーの色を、この画面の地にそろえる(トップページと同じ値。仕様 §7)。 */
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
}

/**
 * Onboarding 画面のガード(Server Component)。ログイン直後の新規ユーザー(同意前)は
 * 最初の画面(`HOME_PATH`)がここへ送る。getVerifiedUser()(spec §11.1-4・署名と期限を検証した ID トークンの sub と DB の判定)で認証を確認し、未認証は /login、
 * profiles 済みは最初の画面、認証済・未登録のみ暫定フォームを描画する。
 *
 * M1(背景ぼかしモーダル)/ M2(規約フルモーダル)の視覚仕上げは design 出力待ちで未実装。
 * 現状は username 入力 + 完了 + 中止だけの暫定フォームを置く(登録・中止・二重登録ガードの検証用)。
 */
export default async function OnboardingPage() {
  const user = await getVerifiedUser()
  if (!user) return <SessionEndedRedirect />
  const supabase = await createUserSupabase()

  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()
  if (profile) {
    redirect(HOME_PATH)
  }

  return <OnboardingForm />
}

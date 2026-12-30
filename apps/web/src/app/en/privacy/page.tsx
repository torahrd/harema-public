import type { Metadata } from 'next'
import { publicAlternates } from '@/lib/site'
import { publicCopy } from '@/app/_public/copy'
import { requestTime } from '@/app/_public/request-time'
import { PrivacyView } from '@/app/_public/document-view'
import { LP_VIEWPORT } from '@/app/theme-color'

export const metadata: Metadata = { title: publicCopy('en').privacy.title, alternates: publicAlternates('/en/privacy') }

export const viewport = LP_VIEWPORT

export default async function PrivacyViewPage() {
  // 本文・文は、この要求のサーバの時刻で選ぶ(適用の日時の 0 時ちょうどに、デプロイなしで切り替わる。requestTime は await connection() の後の時刻)。
  const now = await requestTime()
  return <PrivacyView locale="en" now={now} />
}

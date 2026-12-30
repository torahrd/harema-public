import type { Metadata } from 'next'
import { publicAlternates } from '@/lib/site'
import { publicCopy } from '@/app/_public/copy'
import { requestTime } from '@/app/_public/request-time'
import { TermsView } from '@/app/_public/document-view'
import { LP_VIEWPORT } from '@/app/theme-color'

export const metadata: Metadata = { title: publicCopy('en').terms.title, alternates: publicAlternates('/en/terms') }

export const viewport = LP_VIEWPORT

export default async function TermsViewPage() {
  // 本文は、この要求のサーバの時刻で選ぶ(適用の日時の 0 時ちょうどに、デプロイなしで切り替わる。requestTime は await connection() の後の時刻)。
  const now = await requestTime()
  return <TermsView locale="en" now={now} />
}

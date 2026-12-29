import type { Metadata } from 'next'
import { publicAlternates } from '@/lib/site'
import { publicCopy } from '@/app/_public/copy'
import { LicensesView } from '@/app/_public/document-view'

export const metadata: Metadata = { title: publicCopy('ja').licenses.title, alternates: publicAlternates('/licenses') }

export default function LicensesPage() {
  return <LicensesView locale="ja" />
}

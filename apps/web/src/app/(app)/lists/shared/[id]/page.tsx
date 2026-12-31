import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { sharedListIdSchema } from '@harema/shared/validations'
import { detailHref } from '@/lib/shared-lists/draft-flow'

type SharedDetailPageProps = {
  params: Promise<{ id: string }>
}

// 一時リストの id を含む頁なので載せない。
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } }

/**
 * 作った人の一時リストの、前の道(`/lists/shared/[id]`)。中身はメモのアプリへ移したので、開いた所(`/memo?temp=<id>`)へ送る。
 * ログイン・本人の行か・期限は、移った先が見る。
 */
export default async function SharedDetailPage({ params }: SharedDetailPageProps) {
  const parsed = sharedListIdSchema.safeParse((await params).id)
  if (!parsed.success) notFound()
  redirect(detailHref(parsed.data))
}

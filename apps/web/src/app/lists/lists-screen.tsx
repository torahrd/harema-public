'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { FullViewportShell } from '@/app/full-viewport-shell'
import { HOME_PATH } from '@/lib/home-path'
import { pathWithList } from '@/lib/lists/list-filter-url'
import { resolveSelectedList, type ListWithCount } from '@/lib/lists/list-selection'
import { discardCreateDraft, putCreateDraft } from '@/lib/shared-lists/create-draft'
import { newCreateDraft, startCreateOutcome } from '@/lib/shared-lists/draft-flow'
import { formatSharedDate } from '@/lib/shared-lists/expiry-format'
import type { SharedListsState } from '@/lib/shared-lists/summary'
import { useIsClient } from '@/lib/shared-lists/use-create-draft'
import { SharedToastSlot, useSharedToast } from '../shared-list/shared-toast'
import { useMemoBack } from '../memo/memo-keep'
import { LABEL_JA, META, NUM, heading } from '../text-styles'
import type { ConsentNoticeContent } from '../map/consent-notice-dialog'
import { ListEditorSheet } from './list-editor-sheet'
import { IconSlot, ROW_STYLE } from './list-sheet'
import { CreateSheetHost } from './shared/create-sheet-host'
import type { ListItem } from './types'

/**
 * 「リスト」の画面(web だけ・`/lists`)。リストを作る・名前とアイコンを変える・消す所。地図のメニューの「リスト」から開く。
 * 頭は一覧(`saved/saved-list-screen.tsx`)の頭と同じ値(高さ 52・間 12・余白 0 16px・戻る 36×36・題 heading(18))、
 * 行は名前とアイコンのシートの行(`ROW_STYLE`・`IconSlot`)、店の数の札は一覧のタブの件数の札と同じ値(配線のテストが両方を照らす)。
 * 一番上が「+ 新しいリスト」の行、その下に自分のリストの行(作った順・最後の行だけ下に罫)。
 * 行を押すと名前とアイコンのシート(作る・更新する・削除する)。閉じるとこの画面に戻り、行の値はサーバの描き直し(Server Action の
 * `revalidatePath('/lists')`)で新しくなる(`router.refresh()` は呼ばない)。地図・Places は使わない。
 * 一時リストの段は、入口の門(`searchOpen`)が真の時だけ、一時リストが 0 個でも出し、見出しの直下に「+ 一時リストを作成する」の行(値は「+ 新しいリスト」の行と同じ)を置く
 * (単位 temp-list-unsaved・A1)。押すと 2 個ある時は知らせを出して止まり、そうでなければこの画面の上に作成するシート(`create-sheet-host.tsx`)を開く。
 * シートは Places を使うので、地図の SDK を読む包み(APIProvider)はそちらにあり、この画面は開くだけでは読まない。
 * 偽の時は今のまま(段は一時リストが 1 個以上の時だけ・作る行は無い)。
 * 本体は、行が画面に入りきらない時だけ縦に動く(頭は動かない)。
 * 単位 lists-screen(所有者の決定 2026-11-25 20:21 JST・harema#152 のコメント 7160942619)。
 */

type ListsScreenProps = {
  lists: readonly ListWithCount[]
  /** 地図で絞っていたリストの id(uuid の形の時だけ。自分のリストに無ければ戻りでは引き継がない)。 */
  carriedListId: string | null
  /** 一時リストの段(門が開いていて、今ある一時リストが 1 個以上の時だけ出す。期限が過ぎた物は読みの段階で外れている)。 */
  sharedLists: SharedListsState
  /** 検証済みの本人(`getVerifiedUser()` の `sub`)。作る途中の下書きが本人の物かを照らすためだけに使う。 */
  userId: string
  /** 改定のお知らせの中身(お知らせが要る人だけ。保存していない店を含めて作る時に先に出す)。 */
  consentNotice: ConsentNoticeContent | null
  /** 作成するシートを開く印(`?sheet=create`)。保存した店の一覧の選ぶ形の帯が付ける。無い時は下書きが在ってもシートを開かない。 */
  openCreateSheet: boolean
}

const ARROW = '→'

export function ListsScreen({ lists, carriedListId, sharedLists, userId, consentNotice, openCreateSheet }: ListsScreenProps) {
  const t = useTranslations('web.lists')
  const shared = useTranslations('web.sharedList')
  const detail = useTranslations('web.placeDetail')
  const memoBack = useMemoBack(useRouter())
  // 名前とアイコンのシート。list が無い = 作る。null = 閉じている。
  const [editor, setEditor] = useState<{ list?: ListItem } | null>(null)
  // 作成するシート。null = 閉じている。`key` を替えて、押すたびに新しい下書きで開き直す。
  const [createSheet, setCreateSheet] = useState<{ key: number } | null>(openCreateSheet ? { key: 0 } : null)
  const toast = useSharedToast()
  // 下書き(sessionStorage)を読むので、シートは最初の描画の後に描く(サーバの描画と食い違わせない)。
  const isClient = useIsClient()
  const searchOpen = sharedLists.open && sharedLists.searchOpen

  // 「+ 一時リストを作成する」。2 個ある時はシートを開かず知らせを出す。そうでなければ前の下書きを捨てて新しく作り、シートを開く。
  const startCreate = () => {
    if (!sharedLists.open) return
    if (startCreateOutcome(sharedLists.lists.length) === 'limit') {
      toast.show('shared-count-limit')
      return
    }
    discardCreateDraft()
    putCreateDraft(userId, newCreateDraft())
    setCreateSheet((current) => ({ key: (current?.key ?? 0) + 1 }))
  }

  return (
    <FullViewportShell>
      <header
        style={{
          flex: 'none',
          height: 52,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
        }}
      >
        <Link
          href={pathWithList(HOME_PATH, resolveSelectedList(carriedListId, lists))}
          aria-label={memoBack.label ?? detail('backLabel')}
          onClick={memoBack.onClick}
          style={{
            flex: 'none',
            width: 36,
            height: 36,
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--surface)',
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--fg-1)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </Link>
        <h1 style={{ ...heading(18), color: 'var(--fg-1)', margin: 0 }}>{t('label')}</h1>
      </header>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 20px' }}>
        <button
          type="button"
          onClick={() => setEditor({})}
          style={{ ...ROW_STYLE, justifyContent: 'space-between' }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span aria-hidden style={{ flex: 'none', width: 28, textAlign: 'center' }}>
              +
            </span>
            <span>{t('newList')}</span>
          </span>
          <span aria-hidden>{ARROW}</span>
        </button>
        {lists.map((list, index) => (
          <button
            key={list.id}
            type="button"
            data-testid="list-row"
            onClick={() =>
              setEditor({
                list: { id: list.id, name: list.name, icon: list.icon, color: list.color, created_at: list.created_at },
              })
            }
            style={{
              ...ROW_STYLE,
              justifyContent: 'space-between',
              borderBottom: index === lists.length - 1 ? '1px solid var(--border-subtle)' : undefined,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <IconSlot icon={list.icon} color={list.color} />
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{list.name}</span>
            </span>
            <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span
                style={{
                  ...NUM,
                  fontSize: 11,
                  lineHeight: '16px',
                  color: 'var(--fg-2)',
                  background: 'var(--bg-sunken)',
                  borderRadius: 'var(--radius-chip)',
                  padding: '1px 6px',
                }}
              >
                {list.placeCount}
              </span>
              <span aria-hidden>{ARROW}</span>
            </span>
          </button>
        ))}

        {/* 一時リストの段(承認済みの画像 G-3)。見出し(11px の太字)は今のリストの行の下に間 24 で置く。行は 2 段(名前・{n} 件・{日時} まで)。
            押すと詳細(`/lists/shared/[id]`)。入口の門が偽の時は、0 個なら段ごと出さない(今の画面)。門が真の時は 0 個でも見出しと作る行を出す(A1)。 */}
        {sharedLists.open && (searchOpen || sharedLists.lists.length > 0) && (
          <div data-testid="shared-lists-section" style={{ marginTop: 24 }}>
            <div style={{ ...LABEL_JA, padding: '0 0 6px' }}>{shared('title')}</div>
            {searchOpen && (
              <button
                type="button"
                data-testid="shared-create-row"
                onClick={startCreate}
                style={{
                  ...ROW_STYLE,
                  justifyContent: 'space-between',
                  borderBottom: sharedLists.lists.length === 0 ? '1px solid var(--border-subtle)' : undefined,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span aria-hidden style={{ flex: 'none', width: 28, textAlign: 'center' }}>
                    +
                  </span>
                  <span>{shared('create.button')}</span>
                </span>
                <span aria-hidden>{ARROW}</span>
              </button>
            )}
            {sharedLists.lists.map((list, index) => (
              <Link
                key={list.id}
                href={`/lists/shared/${list.id}`}
                prefetch={false}
                data-testid="shared-list-row"
                style={{
                  ...ROW_STYLE,
                  justifyContent: 'space-between',
                  textDecoration: 'none',
                  padding: '10px 0',
                  borderBottom: index === sharedLists.lists.length - 1 ? '1px solid var(--border-subtle)' : undefined,
                }}
              >
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    <bdi>{list.name}</bdi>
                  </span>
                  <span style={{ ...META, ...NUM, color: 'var(--fg-2)' }}>
                    {shared('meta', { n: list.placeCount, date: formatSharedDate(list.expiresAt) })}
                  </span>
                </span>
                <span aria-hidden>{ARROW}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {editor !== null && (
        <ListEditorSheet zBase={20} list={editor.list} onClosed={() => setEditor(null)} />
      )}

      {isClient && searchOpen && createSheet !== null && (
        <CreateSheetHost
          key={createSheet.key}
          userId={userId}
          consentNotice={consentNotice}
          onToast={toast.show}
          onClosed={(outcome) => {
            setCreateSheet(null)
            if (outcome.toast !== undefined) toast.show(outcome.toast)
          }}
        />
      )}
      <SharedToastSlot toast={toast.toast} visible={toast.visible} onDismiss={toast.dismiss} />
    </FullViewportShell>
  )
}

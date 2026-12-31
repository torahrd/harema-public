'use client'

import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { LOCALES, LOCALE_NAMES, legalPath, matchLocale } from '@harema/shared/i18n'
import { settingsGroups, sortMemoLists, type MemoList, type SettingsGate, type SettingsItem } from '@harema/shared/memo'
import { asLines } from '@/i18n/lines'
import { setLook, type MemoLook } from '@/lib/look'
import { usePinSettings } from '@/lib/pin-settings/context'
import { ActionError } from '../../_auth-ui/action-error'
import { useSetLocale } from '../../_ui/use-set-locale'
import { useLogout } from '../../account/use-logout'
import { useLook } from '../../map/use-color-scheme'
import { useReducedMotion } from '../../map/use-reduced-motion'
import { useMemoApp } from '../memo-context'
import { isPlainClick } from '../memo-keep'
import { MemoLine } from '../ui/memo-line'
import { MemoStroke } from '../ui/memo-stroke'

const LOOKS = [
  { look: 'system', label: 'lookSystem' },
  { look: 'light', label: 'lookLight' },
  { look: 'dark', label: 'lookDark' },
] as const satisfies readonly { look: MemoLook; label: string }[]

const TOUCHES = ['pointerdown', 'wheel', 'keydown'] as const

/** 「設定」から開く窓(外枠が描く)。 */
export type SettingsDialog = 'username' | 'display' | 'withdraw'

export type MemoSettingsProps = {
  lists: readonly MemoList[]
  /** 「一時リスト」を開く。入口が閉じている人には渡さない。 */
  onTemps: (() => void) | undefined
  gate: Pick<SettingsGate, 'language' | 'addHome' | 'import'>
  onBack: () => void
  onAddHome: () => void
  onDialog: (dialog: SettingsDialog) => void
  /** ログアウトか言語の往復の間は真。 */
  onBusyChange: (busy: boolean) => void
  /** ほかの画面へ進む直前。`top` は、この画面の送った所。 */
  onLeave: (top: number) => void
  /** 始めに送っておく所。1 度読むと 0 になる。 */
  takeTop: () => number
}

/** 「設定」。リストを作る・直す・外観・言語・ほかの画面への入口・アカウント・規約・退会。 */
export function MemoSettings({
  lists,
  onTemps,
  gate,
  onBack,
  onAddHome,
  onDialog,
  onBusyChange,
  onLeave,
  takeTop,
}: MemoSettingsProps) {
  const t = useTranslations('memo.common')
  const common = useTranslations('web.common')
  const drawer = useTranslations('web.drawer')
  const shared = useTranslations('web.sharedList')
  const placeImport = useTranslations('web.placeImport')
  const locale = matchLocale([useLocale()])
  const { listsOpen, editList } = useMemoApp()
  const { pinOpen } = usePinSettings()
  const look = useLook()
  const { pending: loggingOut, failed: logoutFailed, logout } = useLogout()
  const { pending: changingLocale, change: changeLocale } = useSetLocale({ reload: true })
  const ref = useRef<HTMLDivElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const withdrawNoteId = useId()
  const reducedMotion = useReducedMotion()

  /** 始めに送った所。「ホーム画面に追加」の行が後から入った時に、1 回だけ当て直す。先に触ったら捨てる。 */
  const startTopRef = useRef(0)
  useLayoutEffect(() => {
    const top = takeTop()
    if (top === 0) return
    startTopRef.current = top
    ref.current?.scrollTo({ top, behavior: 'instant' })
  }, [takeTop])
  useLayoutEffect(() => {
    if (!gate.addHome) return
    const top = startTopRef.current
    startTopRef.current = 0
    if (top > 0) ref.current?.scrollTo({ top, behavior: 'instant' })
  }, [gate.addHome])
  // 焦点はこの箱の外の包みに在ることがあるので、窓で受ける。
  useLayoutEffect(() => {
    const forget = () => {
      startTopRef.current = 0
    }
    const options = { capture: true, passive: true }
    for (const type of TOUCHES) window.addEventListener(type, forget, options)
    return () => {
      for (const type of TOUCHES) window.removeEventListener(type, forget, options)
    }
  }, [])

  // 描く前に知らせる(失敗の文が出る時には、もう押せて読める)。
  const busy = loggingOut || changingLocale
  useLayoutEffect(() => {
    onBusyChange(busy)
  }, [busy, onBusyChange])

  // 失敗の文は画面の下の外に出ることがある。全部見える所まで送る(見えていれば動かない)。
  useLayoutEffect(() => {
    if (!logoutFailed) return
    errorRef.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth' })
  }, [logoutFailed, reducedMotion])

  // 選ぶとすぐ色が替わり、画面が現れ直す。部品は作り直さず(焦点が外れる)、動きだけを初めから流す。
  const choose = (next: MemoLook) => {
    setLook(next)
    const box = ref.current
    if (box === null) return
    box.style.animation = 'none'
    void box.offsetWidth
    box.style.animation = ''
  }

  const link = 'memo-settings-link memo-press'
  /** ほかの画面へ進む行。 */
  const page = (href: string, text: string) => (
    <Link
      href={href}
      prefetch={false}
      className={link}
      onClick={(event) => {
        if (isPlainClick(event)) onLeave(ref.current?.scrollTop ?? 0)
      }}
    >
      {text}
    </Link>
  )
  /** 新しいタブで開く行。 */
  const legal = (name: 'terms' | 'privacy', text: string) => (
    <a href={legalPath(locale, name)} target="_blank" rel="noopener" className={link}>
      {text}
    </a>
  )
  /** この画面に戻ってくる行。Safari は押したボタンに焦点を移さないので、返す先になるよう自分で移す。 */
  const act = (run: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.focus({ preventScroll: true })
    run()
  }
  const button = (text: string, run: () => void) => (
    <button type="button" className={link} onClick={act(run)}>
      {text}
    </button>
  )

  const rows: Readonly<Record<SettingsItem, () => ReactNode>> = {
    language: () => (
      <div className="memo-settings-looks">
        {LOCALES.map((value) => (
          <button
            key={value}
            type="button"
            lang={value}
            className="memo-settings-look memo-press"
            aria-pressed={value === locale}
            onClick={act(() => {
              if (value !== locale) void changeLocale(value)
            })}
          >
            {LOCALE_NAMES[value]}
          </button>
        ))}
      </div>
    ),
    display: () => button(drawer('itemDisplay'), () => onDialog('display')),
    addHome: () => button(drawer('itemAddHome'), onAddHome),
    lists: () => (
      <button type="button" data-temps="" className={link} onClick={act(() => onTemps?.())}>
        {shared('title')}
      </button>
    ),
    import: () => page('/import', placeImport('title')),
    username: () => button(drawer('itemUsername'), () => onDialog('username')),
    logout: () => (
      <div>
        <div className="memo-settings-busy">
          <button
            type="button"
            className={link}
            aria-busy={loggingOut}
            onClick={act(() => void logout())}
          >
            {drawer('itemLogout')}
          </button>
          {loggingOut && (
            <span className="qs" aria-hidden="true">
              <span className="spinner" />
            </span>
          )}
        </div>
        {logoutFailed && (
          <div ref={errorRef} className="qs memo-settings-error">
            <ActionError lines={asLines(drawer.raw('logoutError'))} />
          </div>
        )}
      </div>
    ),
    terms: () => legal('terms', drawer('linkTerms')),
    privacy: () => legal('privacy', drawer('linkPrivacy')),
  }
  const names = { language: common('language'), shops: t('shops'), account: t('account'), legal: t('legal') }

  return (
    <div ref={ref} className="memo-over memo-settings">
      <div className="memo-head">
        <button type="button" className="memo-head-back memo-press" onClick={onBack}>
          <MemoStroke name="back" />
          {t('back')}
        </button>
        <h1 className="memo-settings-title">{t('barSettings')}</h1>
      </div>
      {listsOpen && (
        <div className="memo-settings-section" role="group" aria-label={t('tabs')}>
          {sortMemoLists(lists).map((list, index) => (
            <div key={list.id} className="memo-settings-row">
              <span className="memo-settings-side" aria-hidden="true">
                {index === 0 && t('tabs')}
              </span>
              <button type="button" data-list={list.id} className="memo-settings-list memo-press" onClick={() => editList(list)}>
                <span className="memo-name">{list.name}</span>
                <MemoLine colors={[list.color]} />
              </button>
            </div>
          ))}
          <div className="memo-settings-row">
            <span className="memo-settings-side" aria-hidden="true">
              {lists.length === 0 && t('tabs')}
            </span>
            <button
              type="button"
              data-list=""
              className="memo-settings-list memo-settings-add memo-press"
              onClick={() => editList(null)}
            >
              {t('addList')}
            </button>
          </div>
        </div>
      )}
      <div className="memo-settings-section" role="group" aria-label={t('look')}>
        <div className="memo-settings-row">
          <span className="memo-settings-side" aria-hidden="true">
            {t('look')}
          </span>
          <div className="memo-settings-looks">
            {LOOKS.map((item) => (
              <button
                key={item.look}
                type="button"
                className="memo-settings-look memo-press"
                aria-pressed={look === item.look}
                onClick={() => choose(item.look)}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {settingsGroups({ ...gate, display: pinOpen, lists: onTemps !== undefined }).map((group) => (
        <div
          key={group.name}
          className={group.name === 'language' ? undefined : 'memo-settings-section'}
          role="group"
          aria-label={names[group.name]}
        >
          {group.items.map((item, index) => (
            <div key={item} className="memo-settings-row">
              <span className="memo-settings-side" aria-hidden="true">
                {index === 0 && names[group.name]}
              </span>
              {rows[item]()}
            </div>
          ))}
        </div>
      ))}
      <div className="memo-settings-withdraw">
        <button
          type="button"
          className="memo-press"
          aria-describedby={withdrawNoteId}
          onClick={act(() => onDialog('withdraw'))}
        >
          {drawer('itemWithdraw')}
        </button>
        <span id={withdrawNoteId} aria-hidden="true">
          {drawer('irreversibleNotice')}
        </span>
      </div>
    </div>
  )
}

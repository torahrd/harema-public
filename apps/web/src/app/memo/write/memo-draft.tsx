'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MemoDraft, MemoList } from '@harema/shared/memo'
import { memoMapsHref } from '@harema/shared/memo-shop'
import type { ResolveMemoGooglePlaceIdInput, ResolveMemoGooglePlaceIdResult } from '@harema/shared/validations'
import { runAction } from '@/lib/action-hold'
import { useMemoApp } from '../memo-context'
import { resolveMemoGooglePlaceId, saveMemoShop } from '../memo-shop-actions'
import { shareShop } from '../shop/share-shop'
import { ShopFields, type ShopFieldsValue } from '../shop/shop-fields'
import { ShopHours } from '../shop/shop-hours'
import { useShopName } from '../ui/shop-names'
import { useHoursHistory } from './use-hours-history'
import { useMemoSave, useToLogin, type SaveMemoShop } from './use-memo-save'
import { createDraftEditor, draftEdits } from './write-core'
import { sessionOf } from './write-session'
import './memo-write.css'

export type MemoDraftViewProps = {
  draft: MemoDraft
  lists: readonly MemoList[]
  onBack: () => void
  onSaved: (id: string) => void
  /** 今、一番前に出ているか(上にリストを作る・直す画面が在る間は偽)。偽の間は、遅れて届いた答えで営業時間を開かず、履歴を積まない。 */
  active: boolean
}

type ResolveGooglePlaceId = (input: ResolveMemoGooglePlaceIdInput) => Promise<ResolveMemoGooglePlaceIdResult>

/** 保存の前の詳細。中身は店の画面と同じ部品で、下の段だけが「保存する」。 */
export function MemoDraftView(props: MemoDraftViewProps) {
  return <MemoDraftScreen {...props} saveMemoShop={saveMemoShop} resolveGooglePlaceId={resolveMemoGooglePlaceId} />
}

export function MemoDraftScreen({
  draft,
  lists,
  active,
  onBack,
  onSaved,
  saveMemoShop: save,
  resolveGooglePlaceId,
}: MemoDraftViewProps & { saveMemoShop: SaveMemoShop; resolveGooglePlaceId: ResolveGooglePlaceId }) {
  const t = useTranslations('memo.write')
  const detail = useTranslations('web.placeDetail')
  const link = useTranslations('web.sharedList.link')
  const tLists = useTranslations('web.lists')
  const { listsOpen, note, editList, shopKeep } = useMemoApp()
  const { resolved } = sessionOf(shopKeep)
  const toLogin = useToLogin()
  const { held, isHeld, hold, isGone, writable, askConsent, store } = useMemoSave({ save, onSaved })
  const activeRef = useRef(active)
  useLayoutEffect(() => {
    activeRef.current = active
  }, [active])
  const [editor] = useState(() => createDraftEditor(draft))
  const { text, status: picked } = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot)
  const status = picked ?? draft.status
  const [listIds, setListIds] = useState<readonly string[]>(draft.listIds)
  // 作ったばかりのリストは、読み直しに出るまで足して見せる。
  const [created, setCreated] = useState<readonly MemoList[]>([])
  const unlisted = created.filter((list) => !lists.some((known) => known.id === list.id))
  if (unlisted.length < created.length) setCreated(unlisted)

  // 地図の店の字から開いた時の、Google の店名。見本の字とシェアの字にだけ使い、保存する値に入れない。
  const google = useShopName({ shopName: draft.shopName || null, googlePlaceId: draft.googlePlaceId }, true)
  const googleName = google.fromGoogle && google.state !== 'failed' ? (google.name ?? '') : undefined
  const name = text.shopName.trim() || googleName || draft.shopName

  // ── 営業時間 ──
  /** 店データの店を Google の店と結んだ答え(undefined = まだ・null = 結べない店)。下書きには入れない。 */
  const [bound, setBound] = useState(() => (draft.shopDataId === null ? undefined : resolved.get(draft.shopDataId)))
  const [binding, setBinding] = useState(false)
  const placeId = draft.googlePlaceId ?? bound ?? null
  const { hoursOpen, hoursSeen, openHours, closeHours } = useHoursHistory(placeId !== null)
  // 営業時間へ移ったら焦点も移し、戻ったら押した所へ返す。
  const hoursLayerRef = useRef<HTMLDivElement>(null)
  const hoursOpenerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!hoursOpen) return
    const opener = hoursOpenerRef.current
    hoursLayerRef.current?.focus({ preventScroll: true })
    return () => opener?.focus({ preventScroll: true })
  }, [hoursOpen])
  // 営業時間の上の Esc は「戻る」と同じ。詳細の上では何も閉じない。
  useEffect(() => {
    if (!hoursOpen || !active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      // 改定のお知らせが上に出ている間は、その下の営業時間を閉じない。
      if (document.querySelector('[aria-modal="true"]') !== null) return
      closeHours()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hoursOpen, active, closeHours])
  const failHours = () => note({ tone: 'error', body: detail('enterpriseFetchFail') })
  /** 待つ間に、外れたか、「保存する」か「＋」を押した。営業時間へ移らず、お知らせも知らせも出さない。 */
  const movedOn = () => isGone() || isHeld() || !activeRef.current
  const bindAndOpen = async (shopDataId: string) => {
    const bind = () =>
      runAction(() => resolveGooglePlaceId({ shopDataId })).catch((): ResolveMemoGooglePlaceIdResult => ({ ok: false, reason: 'failed' }))
    let result = await bind()
    if (!result.ok && result.reason === 'consent_required') {
      if (movedOn() || !(await askConsent()) || movedOn()) return
      result = await bind()
    }
    if (result.ok) {
      resolved.set(shopDataId, result.googlePlaceId)
      setBound(result.googlePlaceId)
    } else if (result.reason === 'unauthenticated') {
      if (!isGone()) toLogin()
      return
    }
    if (movedOn()) return
    if (result.ok && result.googlePlaceId !== null) openHours()
    else failHours()
  }
  const pressHours = async () => {
    if (isHeld()) return
    hoursOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (placeId !== null) {
      openHours()
      return
    }
    if (draft.shopDataId === null || bound === null) {
      failHours()
      return
    }
    setBinding(true)
    await bindAndOpen(draft.shopDataId)
    setBinding(false)
  }

  // ── ほかの操作 ──
  const change = ({ status: nextStatus, listIds: nextListIds, ...texts }: Partial<ShopFieldsValue>) => {
    if (isHeld()) return
    if (texts.shopName !== undefined) editor.setText('shopName', texts.shopName)
    if (texts.genre !== undefined) editor.setText('genre', texts.genre)
    if (texts.area !== undefined) editor.setText('area', texts.area)
    if (texts.memo !== undefined) editor.setText('memo', texts.memo)
    if (texts.sourceText !== undefined) editor.setText('sourceText', texts.sourceText)
    if (nextStatus !== undefined) editor.pickStatus(nextStatus)
    if (nextListIds !== undefined) setListIds(nextListIds)
  }
  const mapsHref = memoMapsHref({ name, area: text.area, googlePlaceId: placeId })
  const share = async (url: string) => {
    const result = await shareShop({ name, url })
    if (result === 'copied') note({ tone: 'done', body: link('copied') })
    if (result === 'failed') note({ tone: 'error', body: link('copyFailed'), tail: tLists('toastErrorTail') })
  }
  const press = () => {
    if (isHeld()) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    void hold('save', async () => {
      // 欄を離れて直った字は、描き直しを待たずに editor から読む。
      const edits = draftEdits(editor.changes())
      return (await store({ ...draft, status, listIds: [...listIds] }, edits)) === 'saved'
    })
  }

  return (
    <div className="memo-over memo-shop memo-w-draft">
      <div
        className="memo-shop-layer"
        inert={hoursOpen}
        data-off={hoursOpen ? '' : undefined}
        data-enter={hoursSeen && !hoursOpen ? '' : undefined}
      >
        <ShopFields
          value={{ ...text, status, listIds: [...listIds] }}
          onChange={change}
          onCommit={(field) => editor.commit({ [field]: editor.snapshot().text[field] })}
          namePlaceholder={googleName}
          lists={listsOpen ? [...lists, ...unlisted] : null}
          onNewList={() => {
            if (isHeld()) return
            editList(null, (list) => {
              setCreated((now) => [...now, list])
              setListIds((now) => (now.includes(list.id) ? now : [...now, list.id]))
            })
          }}
          onBack={() => {
            if (!isHeld()) onBack()
          }}
          onHours={() => void pressHours()}
          hoursBusy={binding}
          mapsHref={mapsHref}
          onShare={mapsHref === null ? undefined : () => void share(mapsHref)}
          google={draft.googlePlaceId !== null}
          locked={!writable}
          onLockedPress={() =>
            void hold('consent', async () => {
              await askConsent()
              return false
            })
          }
          footer={
            <div className="memo-shop-foot memo-w-foot">
              <button
                type="button"
                className="memo-w-save memo-press"
                data-held={held === 'save' ? '' : undefined}
                onClick={press}
              >
                {t('save')}
              </button>
            </div>
          }
        />
      </div>
      {hoursSeen && placeId !== null && (
        // 閉じても外さない(開き直しで Google から取り直さない)。
        <div ref={hoursLayerRef} tabIndex={-1} className="memo-shop-layer" data-enter="" hidden={!hoursOpen}>
          <ShopHours shopName={name} googlePlaceId={placeId} onBack={closeHours} />
        </div>
      )}
    </div>
  )
}

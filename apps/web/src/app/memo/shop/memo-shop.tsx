'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { MEMO_SHOP, type MemoList, type MemoRow } from '@harema/shared/memo'
import {
  createMemoShopEditor,
  memoMapsHref,
  memoSourceLink,
  type MemoShopKeep,
  type MemoShopPatch,
  type MemoShopSaveResult,
} from '@harema/shared/memo-shop'
import type { UpdateMemoShopInput } from '@harema/shared/validations'
import { asLines } from '@/i18n/lines'
import { runAction } from '@/lib/action-hold'
import { leaveToLogin } from '@/lib/session-ended'
import { useMemoApp } from '../memo-context'
import {
  HOURS_PARAM,
  SHOP_PARAM,
  hasHoursMark,
  isHoursKept,
  keepHoursEntry,
  leaveHours,
  outerState,
  pushHours,
  subscribePop,
  writeHistory,
} from '../memo-history'
import { changeMemoListPlaces } from '../memo-list-actions'
import { deleteMemoShop, readMemoShop, resolveMemoGooglePlaceId, updateMemoShop } from '../memo-shop-actions'
import { MemoIcon } from '../ui/memo-icon'
import { useShopName } from '../ui/shop-names'
import { createPlaceLists, type PlaceLists } from './place-lists'
import { shareShop } from './share-shop'
import { ShopDelete } from './shop-delete'
import { ShopFields, type ShopFieldsValue } from './shop-fields'
import { ShopHours } from './shop-hours'
import './memo-shop.css'

export type MemoShopViewProps = {
  row: MemoRow
  lists: readonly MemoList[]
  onBack: () => void
  /** 保存が通った後に呼ぶ(読み直しは外枠)。 */
  onChanged: () => void
  onDeleted: () => void
  /** 今、一番前に出ているか(上にリストを作る・直す画面が在る間は偽)。偽の間は、遅れて届いた答えで営業時間を開かず、履歴を積まない。 */
  active: boolean
}

/**
 * 店ごとの、画面より長く生きる物(書き直しの列・リストの列)と、今の画面のつなぎ。閉じて開き直しても同じ物を使う。
 * `screen` は出ている間だけ在り、`front` は、上に別の画面や削除の窓が無いか。
 * `closed` は、削除が通ったかログインが切れた後(遅れて届いた答えの知らせを出さない)。
 * `placeId` は、受け口が結んだ Google の店の ID。行に書けない店では 1 回しか返らないので、画面を閉じた後に届いた分も持つ。
 */
type ShopLink = {
  screen: { ensureConsent: () => Promise<boolean>; front: boolean } | null
  closed: boolean
  placeId: string | null
  lists: PlaceLists
}
const shopLinks = new WeakMap<MemoShopKeep, Map<string, ShopLink>>()

function takeLink(keep: MemoShopKeep, id: string, createLists: (self: () => ShopLink) => PlaceLists): ShopLink {
  const links = shopLinks.get(keep) ?? new Map<string, ShopLink>()
  shopLinks.set(keep, links)
  const found = links.get(id)
  if (found !== undefined) return found
  const link: ShopLink = { screen: null, closed: false, placeId: null, lists: createLists(() => link) }
  links.set(id, link)
  return link
}

/** 閉じた印を付ける。初めての時だけ真。 */
function closeLink(link: ShopLink): boolean {
  if (link.closed) return false
  link.closed = true
  return true
}

/** 受け口の答え(null = 結べない)を入れ、判っている店の ID を返す。 */
function keepPlaceId(link: ShopLink, answer: string | null): string | null {
  link.placeId = answer ?? link.placeId
  return link.placeId
}

/** 出ている画面を入れる。返す関数で外す。 */
function attachScreen(link: ShopLink, screen: NonNullable<ShopLink['screen']>): () => void {
  link.screen = screen
  return () => {
    if (link.screen === screen) link.screen = null
  }
}

/** 受け口を呼ぶ。通信が切れて投げた時も、結果の形で返す。 */
async function settled<T>(call: () => Promise<T>): Promise<T | { ok: false; reason: 'failed' }> {
  try {
    return await runAction(call)
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

/** 同意していない人でも書き直せる項目と、同意が要る項目に分ける。 */
function splitByConsent({ shopName, genre, area, ...free }: MemoShopPatch): {
  free: MemoShopPatch
  gated: MemoShopPatch
} {
  const gated: MemoShopPatch = {}
  if (shopName !== undefined) gated.shopName = shopName
  if (genre !== undefined) gated.genre = genre
  if (area !== undefined) gated.area = area
  return { free, gated }
}

/**
 * 書き直しを送る。同意が要ると返ったら、画面が出ている間だけ、お知らせの答えを 1 回待って送り直す。
 * 待つ前に、同意の要らない項目を送っておく(お知らせからログアウトすると、書いた字が消えるため)。
 */
async function saveShop(
  savedPlaceId: string,
  patch: MemoShopPatch,
  split: boolean,
  link: ShopLink,
): Promise<MemoShopSaveResult> {
  const send = (fields: UpdateMemoShopInput['fields']) =>
    runAction(() => updateMemoShop({ savedPlaceId, fields }))
  const first = await send(patch)
  if (first.ok || first.reason !== 'consent_required' || split || link.screen === null) return first
  const { free, gated } = splitByConsent(patch)
  if (Object.keys(free).length > 0) {
    const sent = await send(free)
    if (!sent.ok) return sent
  }
  const agreed = (await link.screen?.ensureConsent()) ?? false
  return agreed && Object.keys(gated).length > 0 ? send(gated) : first
}

/** 店の画面。字を押すとその場で直せて、欄を離れた時と画面を閉じた時に保存する。 */
export function MemoShopView({ row, lists, onBack, onChanged, onDeleted, active }: MemoShopViewProps) {
  const common = useTranslations('web.common')
  const tShop = useTranslations('memo.shop')
  const tSheet = useTranslations('web.saveSheet')
  const tDetail = useTranslations('web.placeDetail')
  const tLink = useTranslations('web.sharedList.link')
  const tLists = useTranslations('web.lists')
  const { open, listsOpen, note, ensureConsent, shopKeep, editList } = useMemoApp()
  const id = row.id

  const [failedBody = '', failedTail = ''] = asLines(common.raw('errorTryLater'))
  const noteFailed = useCallback(
    () => note({ tone: 'error', body: failedBody, tail: failedTail }),
    [note, failedBody, failedTail],
  )

  /** ログインが切れた。溜めた分を送らずに捨て、ログインの画面へ 1 回だけ移る。 */
  const expire = useCallback(
    (target: ShopLink) => {
      if (!closeLink(target)) return
      shopKeep.drop(id)
      leaveToLogin()
    },
    [shopKeep, id],
  )

  // ── 書き直しの列とリストの列 ──
  // ここで渡す関数は、画面を閉じた後も呼ばれる。画面の state は掴まず、`ShopLink` から引く。
  const [link] = useState(() =>
    takeLink(shopKeep, id, (self) =>
      createPlaceLists({
        row,
        // 受け口は読み直さない。通ったら、外枠の読み直しを頼む(続けて押した分は、外枠が 1 本にまとめる)。
        send: async (listId, add) => {
          const result = await settled(() =>
            changeMemoListPlaces({ listId, savedPlaceIds: [id], op: add ? 'add' : 'remove' }),
          )
          if (result.ok) onChanged()
          return result
        },
        isClosed: () => self().closed,
        onFailed: (reason) => {
          if (reason === 'unauthenticated') expire(self())
          else note({ tone: 'error', body: tLists('toastErrorBody'), tail: tLists('toastErrorTail') })
        },
      }),
    ),
  )
  const [editor] = useState(() =>
    shopKeep.take(id, () =>
      createMemoShopEditor({
        row,
        save: (patch, { split }) => saveShop(id, patch, split, link),
        onSaved: onChanged,
        onFailed: noteFailed,
        onUnauthenticated: () => expire(link),
      }),
    ),
  )
  const { text, status, loaded } = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot)
  const placeLists = useSyncExternalStore(link.lists.subscribe, link.lists.snapshot, link.lists.snapshot)

  useEffect(() => {
    // StrictMode の cleanup で外れた分を戻す。
    shopKeep.take(id, () => editor)
    return () => shopKeep.leave(id)
  }, [shopKeep, id, editor])
  const [confirming, setConfirming] = useState(false)
  // 同意した直後は、外枠の `open` が真に替わる前でも、この画面では同意した人として扱う。
  const [agreed, setAgreed] = useState(false)
  const askConsent = useCallback(async () => {
    const ok = await ensureConsent()
    if (ok) setAgreed(true)
    return ok
  }, [ensureConsent])
  const front = active && !confirming
  useEffect(() => attachScreen(link, { ensureConsent: askConsent, front }), [link, askConsent, front])
  // 控えに在った物は、閉じている間に変わった項目が古い。描く前に合わせる。
  useLayoutEffect(() => editor.sync(row), [editor, row])
  useLayoutEffect(() => link.lists.sync(row, lists), [link, row, lists])
  useEffect(() => {
    const flush = () => void editor.flush()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
    }
  }, [editor])

  // 出典を「… で見る」にするか欄にするかを決める字。画面を開いた時・欄を離れた時・営業時間から戻った時に取り直す(書いている間に欄を消さない)。
  const [sourceAt, setSourceAt] = useState(text.sourceText)
  const refreshSource = useCallback(() => setSourceAt(editor.snapshot().text.sourceText), [editor])
  /** 直す間は、URL でも欄を出す。 */
  const editSource = () => setSourceAt('')

  // 一覧の行に無い項目を読む。送っている途中の物や、落ちた字が在る時は、もう読めているので読まない。
  useEffect(() => {
    if (editor.snapshot().loaded) return
    let shown = true
    void settled(() => readMemoShop(id)).then((result) => {
      if (result.ok) {
        editor.load({ memo: result.memo, sourceText: result.sourceText, status: result.status })
        if (shown) refreshSource()
      } else if (result.reason === 'unauthenticated') expire(link)
      else if (shown && !link.closed) noteFailed()
    })
    return () => {
      shown = false
    }
  }, [editor, link, id, refreshSource, expire, noteFailed])

  // ── 同意 ──
  const askingRef = useRef(false)
  async function unlock() {
    if (askingRef.current) return
    askingRef.current = true
    await askConsent()
    askingRef.current = false
  }

  // 作ったばかりのリストは、読み直しに出るまで足して見せる。
  const shownLists = [...lists, ...placeLists.created.filter((list) => !lists.some((known) => known.id === list.id))]

  // ── 名前とリンク ──
  const googleName = useShopName(row, true)
  // Google の店名は出すだけ。保存する値にも、地図の URL にも入れない。
  const shownName = text.shopName.trim() || (row.shopName === null ? (googleName.name ?? '') : row.shopName)
  const [resolvedId, setResolvedId] = useState(link.placeId)
  const googlePlaceId = row.googlePlaceId ?? resolvedId
  // 書き直すために空にしている間も、行を消さず、前の名前で開く。
  const mapsName = text.shopName.trim() === '' ? row.shopName : text.shopName
  const mapsHref = memoMapsHref({ name: mapsName, area: text.area, googlePlaceId })

  async function share(url: string) {
    const result = await shareShop({ name: shownName, url })
    if (result === 'copied') note({ tone: 'done', body: tLink('copied') })
    if (result === 'failed') note({ tone: 'error', body: tLink('copyFailed'), tail: tLists('toastErrorTail') })
  }

  // ── 営業時間 ──
  const hours = useHoursHistory({ shopId: id, googlePlaceId, onClosed: refreshSource })
  const [hoursBusy, setHoursBusy] = useState(false)
  const hoursBusyRef = useRef(false)
  const unresolvableRef = useRef(false)
  const noteHoursFailed = () => note({ tone: 'error', body: tDetail('enterpriseFetchFail') })
  // 閉じてすぐ開き直すと、`link.screen` には次の画面が入る。この画面が在るかは、別に見る。
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  /** 結ぶ返事を待つ間に、画面を閉じたか、上に別の画面か窓を開いた。営業時間へ移らず、お知らせも知らせも出さない。 */
  const movedOn = () => !mountedRef.current || link.closed || link.screen?.front !== true

  async function resolveAndOpen() {
    const resolve = () => settled(() => resolveMemoGooglePlaceId({ savedPlaceId: id }))
    let result = await resolve()
    if (!result.ok && result.reason === 'consent_required') {
      if (movedOn()) return
      if (!(await link.screen?.ensureConsent())) return
      if (movedOn()) return
      result = await resolve()
    }
    if (!result.ok) {
      if (result.reason === 'unauthenticated') expire(link)
      else if (!movedOn()) noteHoursFailed()
      return
    }
    const found = keepPlaceId(link, result.googlePlaceId)
    if (found === null) {
      unresolvableRef.current = true
      if (!movedOn()) noteHoursFailed()
      return
    }
    setResolvedId(found)
    if (!movedOn()) hours.open(found)
    onChanged()
  }

  // 営業時間へ移ったら焦点も移し、戻ったら押した所へ返す。
  const hoursLayerRef = useRef<HTMLDivElement>(null)
  const hoursOpenerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!hours.shown) return
    const opener = hoursOpenerRef.current
    hoursLayerRef.current?.focus({ preventScroll: true })
    return () => opener?.focus({ preventScroll: true })
  }, [hours.shown])

  async function pressHours() {
    if (hoursBusyRef.current) return
    hoursOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // 開き直した後に、前の画面の返事で結べていることが在る。
    const known = googlePlaceId ?? link.placeId
    if (known !== null) {
      setResolvedId(known)
      hours.open(known)
      return
    }
    // 書いた文字のままの店と、結べないと分かった店は、受け口を呼ばない(候補の 1 日の上限を使う)。
    if (row.shopDataId === null || unresolvableRef.current) {
      noteHoursFailed()
      return
    }
    hoursBusyRef.current = true
    setHoursBusy(true)
    await resolveAndOpen()
    hoursBusyRef.current = false
    setHoursBusy(false)
  }

  // ── 削除 ──
  const [deleting, setDeleting] = useState(false)
  const deleteRef = useRef<HTMLButtonElement>(null)
  // 通った時は、読み直しで先にこの画面が外れることが在る。結果の後の処理は、画面が在るかで止めない。
  async function remove() {
    setDeleting(true)
    editor.pause()
    link.lists.pause()
    const result = await settled(() => deleteMemoShop(id))
    if (result.ok) {
      closeLink(link)
      shopKeep.drop(id)
      link.lists.resume()
      onDeleted()
      note({ tone: 'done', body: tShop('deleted') })
      return
    }
    if (result.reason === 'unauthenticated') {
      expire(link)
      return
    }
    setDeleting(false)
    setConfirming(false)
    editor.resume()
    link.lists.resume()
    noteFailed()
  }

  // ── Esc ──
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      if (!active) return
      if (confirming) {
        if (!deleting) setConfirming(false)
        return
      }
      // 改定のお知らせが上に出ている間は、その下のこの画面を閉じない。
      if (document.querySelector('[aria-modal="true"]') !== null) return
      if (hours.shown) hours.close()
      else onBack()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, confirming, deleting, hours, onBack])

  function change({ listIds, status: nextStatus, ...texts }: Partial<ShopFieldsValue>) {
    if (texts.shopName !== undefined) editor.setText('shopName', texts.shopName)
    if (texts.genre !== undefined) editor.setText('genre', texts.genre)
    if (texts.area !== undefined) editor.setText('area', texts.area)
    if (texts.memo !== undefined) editor.setText('memo', texts.memo)
    if (texts.sourceText !== undefined) editor.setText('sourceText', texts.sourceText)
    if (nextStatus !== undefined) editor.pickStatus(nextStatus)
    if (listIds !== undefined) link.lists.change(listIds)
  }

  return (
    <div className="memo-over memo-shop">
      <div
        className="memo-shop-layer"
        inert={hours.shown || confirming}
        data-off={hours.shown ? '' : undefined}
        data-enter={!hours.shown && hours.placeId !== null ? '' : undefined}
      >
        <ShopFields
          value={{ ...text, status: status ?? row.status, listIds: [...placeLists.listIds] }}
          onChange={change}
          onCommit={(field) => {
            editor.commit({ [field]: editor.snapshot().text[field] })
            if (field === 'sourceText') refreshSource()
          }}
          namePlaceholder={
            row.shopName !== null || googleName.state === 'failed' ? undefined : (googleName.name ?? '')
          }
          lists={listsOpen ? shownLists : null}
          onNewList={() => editList(null, link.lists.addCreated)}
          onBack={onBack}
          onHours={() => void pressHours()}
          mapsHref={mapsHref}
          onShare={mapsHref === null ? undefined : () => void share(mapsHref)}
          locked={!open && !agreed}
          onLockedPress={() => void unlock()}
          sourceLink={memoSourceLink(sourceAt)}
          onSourceEdit={editSource}
          textReady={loaded}
          hoursBusy={hoursBusy}
          google={googleName.fromGoogle}
          footer={
            <div className="memo-shop-foot">
              <button
                ref={deleteRef}
                type="button"
                className="memo-shop-delete memo-press"
                onClick={() => setConfirming(true)}
              >
                <MemoIcon name="trash" size={MEMO_SHOP.trashIcon} />
                {tSheet('deleteLabel')}
              </button>
            </div>
          }
        />
      </div>
      {hours.placeId !== null && (
        <div
          ref={hoursLayerRef}
          tabIndex={-1}
          className="memo-shop-layer"
          data-enter=""
          hidden={!hours.shown}
          inert={confirming}
        >
          <ShopHours key={hours.placeId} shopName={shownName} googlePlaceId={hours.placeId} onBack={hours.close} />
        </div>
      )}
      {confirming && (
        <ShopDelete
          shopName={shownName}
          pending={deleting}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void remove()}
          returnFocus={deleteRef}
        />
      )}
    </div>
  )
}

/** 今の URL の `hours` を付け外しした物。 */
function urlWithHours(on: boolean): string {
  const params = new URLSearchParams(window.location.search)
  if (on) params.set(HOURS_PARAM, '1')
  else params.delete(HOURS_PARAM)
  const query = params.toString()
  return window.location.pathname + (query === '' ? '' : `?${query}`)
}

/** 開けない営業時間の項目から、店の画面へ戻る。自分が積んだ項目なら 1 つ戻り(同じ画面の項目を 2 つ並べない)、直に開いた物なら `hours` を消す。 */
function leaveHoursEntry(): void {
  if (hasHoursMark()) leaveHours()
  else writeHistory('replace', outerState(), urlWithHours(false))
}

/**
 * 営業時間を、履歴の項目 1 つとして開け閉めする(ブラウザの「戻る」と「進む」が、画面の「戻る」と同じになる)。
 * `placeId` は一度開いた店の ID で、閉じても消えない(部品を外さず、取り直さないため)。
 */
function useHoursHistory({
  shopId,
  googlePlaceId,
  onClosed,
}: {
  shopId: string
  googlePlaceId: string | null
  onClosed: () => void
}) {
  const [shown, setShown] = useState(false)
  const [placeId, setPlaceId] = useState<string | null>(null)

  const show = useCallback((id: string) => {
    setPlaceId((now) => now ?? id)
    setShown(true)
  }, [])

  // 頁を開いた時に `hours` が付いていたら、店の画面に戻す(押していないのに Google から取らない)。
  // 0ms 遅らせる理由は memo-app.tsx と同じ(Next.js が replaceState を包むのを待つ)。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isHoursKept() || !new URLSearchParams(window.location.search).has(HOURS_PARAM)) return
      leaveHoursEntry()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const onPop = () => {
      window.clearTimeout(timer)
      const params = new URLSearchParams(window.location.search)
      const here = params.get(HOURS_PARAM) === '1' && params.get(SHOP_PARAM) === shopId
      if (here && googlePlaceId !== null) {
        keepHoursEntry(true)
        show(googlePlaceId)
        return
      }
      if (here) timer = window.setTimeout(leaveHoursEntry, 0)
      keepHoursEntry(false)
      setShown(false)
      if (shown) onClosed()
    }
    const off = subscribePop(onPop)
    return () => {
      off()
      window.clearTimeout(timer)
    }
  }, [shopId, googlePlaceId, shown, show, onClosed])

  // 開いたまま外れた時に、外枠が無い画面の項目を書き直さないようにする(読み直しの後の書き直しは外枠の effect)。
  useEffect(() => () => keepHoursEntry(false), [])

  const open = useCallback(
    (id: string) => {
      if (isHoursKept()) return
      pushHours(urlWithHours(true))
      show(id)
    },
    [show],
  )
  const close = useCallback(() => {
    // 続けて押しても、戻るのは 1 つだけ。
    if (!isHoursKept()) return
    keepHoursEntry(false)
    leaveHours()
  }, [])
  return { shown, placeId, open, close }
}

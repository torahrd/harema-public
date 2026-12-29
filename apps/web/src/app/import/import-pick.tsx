'use client'

import { useTranslations } from 'next-intl'
import { useLayoutEffect, useRef, useState } from 'react'
import type { PlaceImportList } from '@harema/shared/place-import'
import { pickTexts } from '@/lib/place-import/messages'
import { canToggleList, canTogglePlace, listMark, toggleList, togglePlace, type PickContext, type Picked } from '@/lib/place-import/pick'
import type { PlaceImportState } from '@/lib/place-import/read-state'
import { pickBlocks } from '@/lib/place-import/view'
import { BODY, LABEL_JA, META } from '../text-styles'
import { FootNotes, ImportFoot, ImportFrame, Note, useImportTexts, type ImportBack } from './import-parts'

const DIM = 0.5
const CHECKBOX = { flex: 'none', width: 20, height: 20, margin: 0, accentColor: 'var(--fg-1)' } as const

/** 02 の帯: 選んだ数 / 選べる数。選べる数が 0 の時は出さない(止める理由だけを出す)。 */
function Tally({ count, max }: { count: number; max: number }) {
  const t = useTranslations('web.placeImport.pick')
  if (max === 0) return null
  return (
    <div
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, margin: '0 0 8px' }}
    >
      <span
        data-testid="import-tally"
        style={{ fontFamily: 'var(--ff-sans)', fontWeight: 700, letterSpacing: 0, fontVariantNumeric: 'tabular-nums', color: 'var(--fg-1)' }}
      >
        <span style={{ fontSize: 32, lineHeight: 1.2 }}>{count}</span>
        <span style={{ fontSize: 18, fontWeight: 400, marginLeft: 6 }}>{t('max', { n: max })}</span>
      </span>
      <span role="status" style={{ ...BODY, fontWeight: 700, color: 'var(--fg-1)' }}>
        {count < max ? t('room', { n: max - count }) : count > max ? t('over', { n: count - max }) : t('full')}
      </span>
    </div>
  )
}

/** 02 店を選ぶ。選びの決まりは `lib/place-import/pick.ts`。 */
export function ImportPick({
  hasTarget,
  back,
  lists,
  picked,
  context,
  state,
  opened,
  onPicked,
  onOpened,
  mainLabel,
  overlaps,
  startError,
  onNext,
}: {
  hasTarget: boolean
  back: ImportBack
  lists: readonly PlaceImportList[]
  picked: Picked
  context: PickContext
  state: PlaceImportState
  /** 開いているリストの番号。 */
  opened: ReadonlySet<number>
  onPicked: (picked: Picked) => void
  onOpened: (opened: ReadonlySet<number>) => void
  mainLabel: string
  /** 選んだ店に、2 つ以上のリストに在る物が在るか。 */
  overlaps: boolean
  /** 追加先を選ばない人が始めて、始められなかった時の文(無ければ空)。 */
  startError: readonly string[]
  onNext: () => void
}) {
  const t = useTranslations('web.placeImport.pick')
  const targetT = useTranslations('web.placeImport.target')
  const listsT = useTranslations('web.lists')
  const texts = useImportTexts()
  const bodyRef = useRef<HTMLDivElement>(null)
  // 「すべて」で店を足したリスト。開いていて、選んだ一番上の店が見えなければ、そこまで流す(押すたびに新しい値にして、毎回見る)。
  const [filled, setFilled] = useState<{ index: number } | null>(null)

  useLayoutEffect(() => {
    const body = bodyRef.current
    if (filled === null || body === null) return
    const section = body.querySelector(`[data-list="${filled.index}"]`)
    const first = section?.querySelector('[data-picked="true"]')
    const head = section?.firstElementChild
    if (!first || !head) return
    const box = body.getBoundingClientRect()
    const row = first.getBoundingClientRect()
    // 見出しは上に残る(sticky)ので、その高さの分は隠れている
    const top = box.top + head.getBoundingClientRect().height
    if (row.top < top || row.bottom > box.bottom) body.scrollTo({ top: body.scrollTop + row.top - top, behavior: 'instant' })
  }, [filled])

  return (
    <ImportFrame
      now={2}
      hasTarget={hasTarget}
      back={back}
      title={t('heading')}
      titleMargin="8px 0 8px"
      bodyRef={bodyRef}
      foot={
        <ImportFoot label={mainLabel} disabled={pickBlocks(picked.size, state).length > 0} onPress={onNext}>
          <Tally count={picked.size} max={context.max} />
          <FootNotes notes={texts(pickTexts(picked.size, state))} error={startError} />
        </ImportFoot>
      }
    >
      {overlaps && <Note text={t('overlap')} style={{ margin: '-4px 0 8px' }} />}
      <div style={{ ...LABEL_JA, margin: '0 0 6px' }}>{t('lists')}</div>
      {lists.map((list, index) => {
        const open = opened.has(index)
        const mark = listMark(list, picked, context.saved)
        const count = list.places.filter((place) => picked.has(place.placeId)).length
        const savedCount = list.places.filter((place) => context.saved.has(place.placeId)).length
        const canToggle = canToggleList(list, picked, context)
        return (
          <section key={index} data-list={index} style={{ borderTop: '1px solid var(--border)' }}>
            <div
              style={{
                position: 'sticky',
                top: 0,
                zIndex: 1,
                background: 'var(--bg)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minHeight: 56,
              }}
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => {
                  const next = new Set(opened)
                  if (!next.delete(index)) next.add(index)
                  onOpened(next)
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 56,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: 0,
                  border: 0,
                  background: 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="var(--fg-2)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ flex: 'none' }}
                >
                  <path d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
                </svg>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ ...BODY, color: 'var(--fg-1)', display: 'block', fontWeight: 700, lineHeight: '24px', overflowWrap: 'anywhere' }}>
                    {list.name}
                  </span>
                  <span style={{ ...META, color: 'var(--fg-2)', display: 'block', fontVariantNumeric: 'tabular-nums' }}>
                    {count > 0 ? t('countPicked', { n: list.places.length, k: count }) : t('count', { n: list.places.length })}
                    {savedCount > 0 && t('countSaved', { n: savedCount })}
                  </span>
                </span>
              </button>
              <label
                style={{
                  ...META,
                  color: 'var(--fg-2)',
                  flex: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 44,
                  cursor: canToggle ? 'pointer' : 'default',
                  opacity: canToggle ? 1 : DIM,
                }}
              >
                {listsT('filterAll')}
                <input
                  type="checkbox"
                  aria-label={`${list.name} ${listsT('filterAll')}`}
                  checked={mark === 'all'}
                  ref={(node) => {
                    if (node !== null) node.indeterminate = mark === 'some'
                  }}
                  disabled={!canToggle}
                  onChange={() => {
                    const next = toggleList(list, picked, context)
                    onPicked(next)
                    if (open && next.size > picked.size) setFilled({ index })
                  }}
                  style={CHECKBOX}
                />
              </label>
            </div>
            {open &&
              list.places.map(({ placeId, name }) => {
                const isSaved = context.saved.has(placeId)
                const isPicked = picked.has(placeId)
                const canToggleThis = canTogglePlace(placeId, picked, context)
                const row = {
                  ...BODY,
                  color: 'var(--fg-1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  minHeight: 44,
                  marginLeft: 28,
                  borderTop: '1px solid var(--border-subtle)',
                } as const
                if (isSaved) {
                  return (
                    <div key={placeId} style={{ ...row, color: 'var(--fg-2)' }}>
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{name}</span>
                      <span style={{ ...META, flex: 'none' }}>{t('saved')}</span>
                    </div>
                  )
                }
                return (
                  <label key={placeId} data-picked={isPicked} style={{ ...row, cursor: canToggleThis ? 'pointer' : 'default' }}>
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere', opacity: canToggleThis ? 1 : DIM }}>{name}</span>
                    <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10, opacity: canToggleThis ? 1 : DIM }}>
                      {context.shared.has(placeId) && <span style={{ ...META, color: 'var(--fg-2)' }}>{targetT('shared')}</span>}
                      <input
                        type="checkbox"
                        checked={isPicked}
                        disabled={!canToggleThis}
                        onChange={() => onPicked(togglePlace(placeId, picked, context))}
                        // キーボードで上へ戻った時に、上に残る見出しの下に隠れないように
                        style={{ ...CHECKBOX, scrollMarginTop: 80 }}
                      />
                    </span>
                  </label>
                )
              })}
            {open && list.unresolved.length > 0 && (
              <Note
                text={t('cannot', { n: list.unresolved.length })}
                style={{ marginLeft: 28, padding: '12px 0', borderTop: '1px solid var(--border-subtle)' }}
              />
            )}
          </section>
        )
      })}
    </ImportFrame>
  )
}

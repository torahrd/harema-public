'use client'

import { useTranslations } from 'next-intl'
import { useId, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { LIST_ICON_MAX_LENGTH, LIST_MAX_PER_USER, LIST_NAME_MAX_LENGTH, SHARED_LIST_MAX_PER_USER } from '@harema/shared/constants'
import { isListIcon } from '@harema/shared/validations'
import type { ListChoice } from '@/lib/lists/list-selection'
import type { TargetChoice, TargetFace, TargetForm } from '@/lib/place-import/target'
import { sharedListIsFull } from '@/lib/place-import/view'
import { expiryMs, formatSharedDate, parseExpiryDays } from '@/lib/shared-lists/expiry-format'
import type { SharedListSummary } from '@/lib/shared-lists/summary'
import { JpText } from '../_ui/jp-text'
import { SwatchPicker } from '../_ui/swatch-picker'
import { ListLabel } from '../lists/list-mark'
import { fieldStyle } from '../lists/shared/field-style'
import { BODY, LABEL_JA, META, NUM } from '../text-styles'
import { FootNotes, ImportFoot, ImportFrame, Note, SavesGlyph, TargetPicture, type ImportBack } from './import-parts'

type FormProps = { form: TargetForm; onForm: (form: TargetForm) => void }

const LABEL: CSSProperties = { ...LABEL_JA, display: 'block', margin: '14px 0 8px' }
const ERROR: CSSProperties = { ...META, color: 'var(--akane-text)', margin: '7px 0 0' }

/** 1 行の欄。枠と、押した時の輪は、今の作る画面と同じ(`fieldStyle`)。 */
function Field({ style, onFocus, onBlur, ...props }: ComponentProps<'input'>) {
  const [focused, setFocused] = useState(false)
  return (
    <input
      type="text"
      className="sheet-field"
      autoComplete="off"
      {...props}
      onFocus={(event) => {
        setFocused(true)
        onFocus?.(event)
      }}
      onBlur={(event) => {
        setFocused(false)
        onBlur?.(event)
      }}
      style={{ ...fieldStyle(focused), ...style }}
    />
  )
}

/** 札(リストの絞りの札 `lists/list-chips.tsx` と同じ値)。 */
function Chip({ selected, disabled = false, onPress, children }: { selected: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onPress}
      style={{
        ...META,
        flex: 'none',
        // 長い名前は、枠の中で折る
        maxWidth: '100%',
        overflowWrap: 'anywhere',
        cursor: disabled ? 'default' : 'pointer',
        border: `1px solid ${selected ? 'var(--fg-1)' : 'var(--border)'}`,
        borderRadius: 'var(--radius-chip)',
        padding: '5px 12px',
        background: selected ? 'var(--fg-1)' : 'var(--surface)',
        color: selected ? 'var(--bg)' : 'var(--fg-1)',
        fontWeight: selected ? 700 : undefined,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  )
}

const CHIPS: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }

function NameField({ form, onForm, firstName, placeholder }: FormProps & { firstName: string; placeholder: string }) {
  const lists = useTranslations('web.lists')
  const id = useId()
  return (
    <>
      <label htmlFor={id} style={LABEL}>
        {lists('nameLabel')}
      </label>
      <Field
        id={id}
        data-testid="import-name"
        value={form.name ?? firstName}
        placeholder={placeholder}
        onChange={(event) => onForm({ ...form, name: [...event.target.value].slice(0, LIST_NAME_MAX_LENGTH).join('') })}
      />
    </>
  )
}

/** 新しいリストの欄: 名前とアイコン(色で分けている人は、名前の下に色の見本)。 */
function NewListFields({ form, onForm, firstName, colorMode }: FormProps & { firstName: string; colorMode: boolean }) {
  const lists = useTranslations('web.lists')
  const display = useTranslations('web.displaySettings')
  const iconId = useId()
  // 変換中は判定せず、確定の後に判定する(今の作る画面と同じ)
  const [composing, setComposing] = useState(false)
  const name = <NameField form={form} onForm={onForm} firstName={firstName} placeholder={lists('namePlaceholder')} />
  if (colorMode) {
    return (
      <>
        {name}
        <div style={LABEL}>{display('listColor')}</div>
        <SwatchPicker value={form.color} label={display('listColor')} onChange={(color) => onForm({ ...form, color })} />
      </>
    )
  }
  return (
    <>
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>{name}</div>
        <div style={{ flex: 'none', width: 72 }}>
          <label htmlFor={iconId} style={LABEL}>
            {lists('iconLabel')}
          </label>
          <Field
            id={iconId}
            data-testid="import-icon"
            value={form.icon}
            style={{ textAlign: 'center' }}
            onBlur={() => setComposing(false)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            onChange={(event) => onForm({ ...form, icon: [...event.target.value].slice(0, LIST_ICON_MAX_LENGTH).join('').trim() })}
          />
        </div>
      </div>
      {form.icon !== '' && !composing && !isListIcon(form.icon) && (
        <p role="alert" style={ERROR}>
          {lists('iconError')}
        </p>
      )}
    </>
  )
}

/** 新しい一時リストの欄: 名前と期限。 */
function NewSharedFields({ form, onForm, firstName }: FormProps & { firstName: string }) {
  const t = useTranslations('web.sharedList')
  const daysId = useId()
  const [touched, setTouched] = useState(false)
  // 期限の見込みに使う「今」。欄を開いた時刻(DB は作った時刻から数えるので、数秒の違いは出る)
  const [openedAt] = useState(() => Date.now())
  const days = parseExpiryDays(form.daysText)
  return (
    <>
      <NameField form={form} onForm={onForm} firstName={firstName} placeholder={t('create.namePlaceholder')} />
      <label htmlFor={daysId} style={LABEL}>
        {t('create.expiryLabel')}
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <Field
          id={daysId}
          data-testid="import-days"
          inputMode="numeric"
          value={form.daysText}
          aria-invalid={touched && days === null}
          onBlur={() => setTouched(true)}
          onChange={(event) => onForm({ ...form, daysText: event.target.value.replace(/[^0-9]/g, '').slice(0, 3) })}
          style={{ ...NUM, width: 64, textAlign: 'right' }}
        />
        <span style={{ ...META, color: 'var(--fg-1)' }}>{t('create.expiryUnit')}</span>
        {days !== null && (
          <span style={{ ...META, ...NUM, color: 'var(--fg-2)' }}>
            {t('create.expiryUntil', { date: formatSharedDate(expiryMs(openedAt, days)) })}
          </span>
        )}
      </div>
      {touched && days === null && (
        <p role="alert" style={ERROR}>
          {t('notice.expiryRange', { min: 1 })}
        </p>
      )}
    </>
  )
}

/** 選べる面。選んだ面の中だけに、欄(`children`)が開く。 */
function Face({
  face,
  selected,
  unavailable = false,
  onSelect,
  children,
}: {
  face: TargetFace
  selected: boolean
  /** 一時リストが上限まで在り、どれにも入りきらない。 */
  unavailable?: boolean
  onSelect: () => void
  children?: ReactNode
}) {
  const t = useTranslations('web.placeImport.target')
  const saves = face !== 'shared'
  // 和文の初めの「 は左に空きを持つので、ピンとの間を詰める
  const line = saves ? t('saves') : t('savesNot')
  const note = face === 'list' ? t('listNote') : face === 'shared' ? t('sharedNote') : null
  return (
    <div
      data-testid={`import-face-${face}`}
      style={{
        border: selected ? '2px solid var(--fg-1)' : '1px solid var(--border)',
        borderRadius: 'var(--radius-control)',
        padding: selected ? 11 : 12,
        marginTop: 10,
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: unavailable ? 'default' : 'pointer' }}>
        <span style={{ flex: 'none', opacity: unavailable ? 0.4 : 1 }}>
          <TargetPicture face={face} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...BODY, color: 'var(--fg-1)', display: 'block', fontWeight: 700, lineHeight: '24px', opacity: unavailable ? 0.5 : 1 }}>
            {t(face)}
          </span>
          {unavailable ? (
            <span style={{ ...META, color: 'var(--fg-1)', display: 'block' }}>
              <JpText text={t('sharedAllOver')} />
            </span>
          ) : (
            <>
              <span style={{ ...META, color: 'var(--fg-1)', display: 'flex', alignItems: 'center', gap: line.startsWith('「') ? 1 : 5, marginLeft: -1 }}>
                <SavesGlyph saves={saves} />
                <span>{line}</span>
              </span>
              {note !== null && (
                <span style={{ ...META, color: 'var(--fg-2)', display: 'block' }}>
                  <JpText text={note} />
                </span>
              )}
            </>
          )}
        </span>
        <input
          type="radio"
          name="import-target"
          checked={selected}
          disabled={unavailable}
          onChange={onSelect}
          style={{ flex: 'none', width: 20, height: 20, margin: 0, accentColor: 'var(--fg-1)' }}
        />
      </label>
      {selected && !unavailable && children}
    </div>
  )
}

/** 03 追加先を選ぶ。シートは開かず、選んだ面の中に欄を置く。送る追加先は `lib/place-import/target.ts` が決める。 */
export function ImportTarget({
  back,
  form,
  onForm,
  choice,
  lists,
  sharedLists,
  count,
  firstName,
  colorMode,
  blocked,
  hasMemo,
  startError,
  onBegin,
  overlay,
}: FormProps & {
  back: ImportBack
  choice: TargetChoice
  /** null = 門が閉じている(その面を出さない)。 */
  lists: readonly ListChoice[] | null
  sharedLists: readonly SharedListSummary[] | null
  count: number
  firstName: string
  colorMode: boolean
  blocked: boolean
  /** 選んだ店のどれかに、Google マップのメモが在るか。 */
  hasMemo: boolean
  /** 始められなかった時の文(無ければ空)。 */
  startError: readonly string[]
  onBegin: () => void
  overlay: ReactNode
}) {
  const t = useTranslations('web.placeImport.target')
  const listsT = useTranslations('web.lists')
  const sharedT = useTranslations('web.sharedList')
  /** 選んだ店を足すと、店の数の上限を超える一時リスト。 */
  const overLists = (sharedLists ?? []).filter((list) => sharedListIsFull(list.placeCount, count))
  /** 店を入れる、今ある一時リスト。 */
  const into = sharedLists?.find((list) => list.id === choice.sharedId)
  const select = (face: TargetFace) => () => onForm({ ...form, face })
  return (
    <ImportFrame
      now={3}
      back={back}
      title={t('heading')}
      titleMargin="8px 0 4px"
      overlay={overlay}
      covered={overlay !== null}
      foot={
        <ImportFoot label={t('begin')} disabled={blocked || choice.target === undefined} onPress={onBegin}>
          <FootNotes error={startError} />
        </ImportFoot>
      }
    >
      <div role="radiogroup" aria-label={t('heading')}>
        <Face face="none" selected={form.face === 'none'} onSelect={select('none')} />
        {lists !== null && (
          <Face face="list" selected={form.face === 'list'} onSelect={select('list')}>
            {lists.length > 0 && (
              <div style={CHIPS}>
                {lists.length < LIST_MAX_PER_USER && (
                  <Chip selected={choice.listId === null} onPress={() => onForm({ ...form, listId: null })}>
                    {`+ ${listsT('newList')}`}
                  </Chip>
                )}
                {lists.map((list) => (
                  <Chip key={list.id} selected={choice.listId === list.id} onPress={() => onForm({ ...form, listId: list.id })}>
                    <ListLabel list={list} />
                  </Chip>
                ))}
              </div>
            )}
            {lists.length >= LIST_MAX_PER_USER && <Note text={listsT('limit')} style={{ margin: '10px 0 0' }} />}
            {choice.listId === null && <NewListFields form={form} onForm={onForm} firstName={firstName} colorMode={colorMode} />}
          </Face>
        )}
        {sharedLists !== null && (
          <Face
            face="shared"
            selected={form.face === 'shared'}
            unavailable={choice.sharedId === undefined}
            onSelect={select('shared')}
          >
            {sharedLists.length > 0 && (
              <div style={CHIPS}>
                {sharedLists.length < SHARED_LIST_MAX_PER_USER && (
                  <Chip selected={choice.sharedId === null} onPress={() => onForm({ ...form, sharedId: null })}>
                    {`+ ${t('newShared')}`}
                  </Chip>
                )}
                {sharedLists.map((list) => (
                  <Chip
                    key={list.id}
                    selected={choice.sharedId === list.id}
                    disabled={overLists.includes(list)}
                    onPress={() => onForm({ ...form, sharedId: list.id })}
                  >
                    {list.name}
                  </Chip>
                ))}
              </div>
            )}
            {overLists.map((list) => (
              <Note key={list.id} text={t('sharedOver', { name: list.name, n: list.placeCount })} style={{ margin: '8px 0 0' }} />
            ))}
            {choice.sharedId === null && <NewSharedFields form={form} onForm={onForm} firstName={firstName} />}
            <div style={{ marginTop: into === undefined ? 12 : 10 }}>
              {into !== undefined && <Note text={sharedT('meta', { n: into.placeCount, date: formatSharedDate(into.expiresAt) })} />}
              <Note text={t('expire')} style={{ color: 'var(--fg-1)' }} />
              {hasMemo && <Note text={t('noMemo')} style={{ color: 'var(--fg-1)' }} />}
            </div>
          </Face>
        )}
      </div>
    </ImportFrame>
  )
}

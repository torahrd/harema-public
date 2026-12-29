import { LIST_MAX_PER_USER, SHARED_LIST_DAYS_DEFAULT, SHARED_LIST_MAX_PER_USER } from '@harema/shared/constants'
import { isListIcon, listNameSchema, type ImportPlacesInput } from '@harema/shared/validations'
import { parseExpiryDays } from '../shared-lists/expiry-format'
import { sharedListIsFull } from './view'

/** 追加先を選ぶ所の入力から、送る追加先を決める(純粋。harema#119)。 */

export type TargetFace = 'none' | 'list' | 'shared'

export type TargetForm = {
  face: TargetFace
  /** 選んだ、今あるリスト・今ある一時リスト。null = 新しい物(作れなければ、使える先頭の物。`chosenTargetId`)。 */
  listId: string | null
  sharedId: string | null
  /** null = まだ触っていない(初めの値 `initialTargetName` を使う)。 */
  name: string | null
  icon: string
  color: string | null
  daysText: string
}

export const INITIAL_TARGET_FORM: TargetForm = {
  face: 'none',
  listId: null,
  sharedId: null,
  name: null,
  icon: '',
  color: null,
  daysText: String(SHARED_LIST_DAYS_DEFAULT),
}

export type TargetOption = { id: string; full: boolean }

/**
 * 使う追加先。選んだ物が使えればそれ。使えなければ、新しく作れる時は null(新しい物)、作れない時は使える先頭の物。
 * undefined = 作れず、使える物も無い(その面は選べない)。
 */
export function chosenTargetId(options: readonly TargetOption[], chosen: string | null, max: number): string | null | undefined {
  if (chosen !== null && options.some(({ id, full }) => id === chosen && !full)) return chosen
  if (options.length < max) return null
  return options.find(({ full }) => !full)?.id
}

export type TargetChoice = {
  /** 使うリスト・一時リスト(`chosenTargetId`)。 */
  listId: string | null | undefined
  sharedId: string | null | undefined
  /** 送る追加先。null = 追加しない・undefined = 入力が足りず、まだ始められない。 */
  target: ImportPlacesInput['target'] | undefined
}

/** 入力から、送る追加先を決める。`lists`・`sharedLists` は、門が閉じている時に null。 */
export function resolveTarget(
  form: TargetForm,
  {
    lists,
    sharedLists,
    count,
    firstName,
    colorMode,
  }: {
    lists: readonly { id: string }[] | null
    sharedLists: readonly { id: string; placeCount: number }[] | null
    /** 選んだ店の数。 */
    count: number
    firstName: string
    /** リストを色で分けている人か(アイコンの代わりに色が要る)。 */
    colorMode: boolean
  },
): TargetChoice {
  const listOptions = (lists ?? []).map(({ id }) => ({ id, full: false }))
  const sharedOptions = (sharedLists ?? []).map(({ id, placeCount }) => ({ id, full: sharedListIsFull(placeCount, count) }))
  const listId = lists === null ? undefined : chosenTargetId(listOptions, form.listId, LIST_MAX_PER_USER)
  const sharedId = sharedLists === null ? undefined : chosenTargetId(sharedOptions, form.sharedId, SHARED_LIST_MAX_PER_USER)

  const toTarget = (): TargetChoice['target'] => {
    if (form.face === 'none') return null
    const id = form.face === 'list' ? listId : sharedId
    if (id === undefined) return undefined
    if (id !== null) return { kind: form.face, id }
    const name = listNameSchema.safeParse(form.name ?? firstName)
    if (!name.success) return undefined
    if (form.face === 'shared') {
      const days = parseExpiryDays(form.daysText)
      if (days === null) return undefined
      return { kind: 'new_shared', name: name.data, days, knownIds: sharedOptions.map((option) => option.id) }
    }
    if (colorMode ? form.color === null : form.icon !== '' && !isListIcon(form.icon)) return undefined
    return {
      kind: 'new_list',
      name: name.data,
      icon: colorMode || form.icon === '' ? null : form.icon,
      color: colorMode ? form.color : null,
      knownIds: listOptions.map((option) => option.id),
    }
  }
  return { listId, sharedId, target: toTarget() }
}

/** 「設定」の、外観より下の行の並び(web と iPhone で同じ)。退会はいつも最後なので、ここに入れない。 */
export type SettingsItem =
  | 'language'
  | 'display'
  | 'addHome'
  | 'lists'
  | 'import'
  | 'username'
  | 'logout'
  | 'terms'
  | 'privacy'

/** 出す人が限られる行。 */
export type SettingsGate = Readonly<Record<'language' | 'display' | 'addHome' | 'lists' | 'import', boolean>>

/** 左の字(`name`)は、塊の 1 行目に付ける。`language` は外観のすぐ下に続け、ほかの塊は上を空ける。 */
export type SettingsGroup = {
  readonly name: 'language' | 'shops' | 'account' | 'legal'
  readonly items: readonly SettingsItem[]
}

const GROUPS: readonly SettingsGroup[] = [
  { name: 'language', items: ['language', 'display', 'addHome'] },
  { name: 'shops', items: ['lists', 'import'] },
  { name: 'account', items: ['username', 'logout'] },
  { name: 'legal', items: ['terms', 'privacy'] },
]

export function settingsGroups(gate: SettingsGate): readonly SettingsGroup[] {
  const allowed: Readonly<Partial<Record<SettingsItem, boolean>>> = gate
  const shows = (item: SettingsItem) => allowed[item] ?? true
  return GROUPS.map((group) => ({ ...group, items: group.items.filter(shows) })).filter(
    (group) => group.items.length > 0,
  )
}

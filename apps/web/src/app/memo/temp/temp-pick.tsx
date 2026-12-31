'use client'

import { useTranslations } from 'next-intl'
import type { MemoRow } from '@harema/shared/memo'
import { TempHead } from './temp-parts'

/** 「店を選択」の間、一覧と地図の行に渡す物。 */
export type TempPick = {
  /** 印。`null` は、入れられない店(丸を出さない)。 */
  readonly stateOf: (row: MemoRow) => boolean | null
  readonly onToggle: (row: MemoRow) => void
}

/** 「店を選択」の頭。一覧と地図の上に 1 つだけ重ねる(替わっても動かない)。 */
export function TempPickHead({ onBack, held }: { onBack: () => void; held: boolean }) {
  const t = useTranslations('web.sharedList.temp')
  return (
    <div className="mt-pick-head">
      <TempHead title={t('pickTitle')} onBack={onBack} held={held} />
    </div>
  )
}

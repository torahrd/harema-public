'use client'

import { useTranslations } from 'next-intl'

/** 句と名前を、ほかの所で折れない塊にする(行より長い名前だけは中で折れる)。 */
const UNIT = { display: 'inline-block', maxWidth: '100%', overflowWrap: 'anywhere' } as const

/**
 * 店ごとの投票者の行「投票者: 〈ニックネーム〉、〈ニックネーム〉…」(見る画面の店の段と、作った人の詳細の店の行の 3 行目。同じ文・同じ鍵 `web.sharedList.view.voters`)。
 * 名前は 1 つずつ `<bdi>` で包む(右から左へ書く字のニックネームが、前後の句読点の並びを入れ替えない)。
 * 折れ目は名前の間(区切りの `、` の後)だけ。… で切らない。呼ぶ側が 0 人の時は出さない。
 */
export function VotersLine({ names }: { names: readonly string[] }) {
  const t = useTranslations('web.sharedList')
  const lists = useTranslations('web.lists')
  const template = t.raw('view.voters')
  if (typeof template !== 'string') throw new Error('i18n: web.sharedList.view.voters は文字列')
  const [head = '', tail = ''] = template.split('{names}')
  const separator = lists('nameSeparator')
  return (
    <>
      {head.trimEnd() !== '' && <span style={UNIT}>{head.trimEnd()}</span>}
      {head !== head.trimEnd() ? ' ' : null}
      {names.map((name, index) => (
        <span key={`${index}-${name}`} style={UNIT}>
          <bdi>{name}</bdi>
          {index < names.length - 1 ? separator : tail}
        </span>
      ))}
    </>
  )
}

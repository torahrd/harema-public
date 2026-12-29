'use client'

import { useDarkMedia } from '../../map/use-color-scheme'

/**
 * 「Google Maps」の印(spec §4.4)。Google が配る 2 枚をそのまま使い、色・濃さ・比を変えない。右の列の左端に置く(寸法は memo.css)。
 * 上下の空きは、置く側が `className` で付ける。
 */
export function MemoGoogleMark({ className }: { className: string }) {
  const darkMedia = useDarkMedia()
  return (
    <picture className={`memo-google ${className}`}>
      <source media={darkMedia} srcSet="/google-maps-white.svg" />
      <img src="/google-maps-gray.svg" alt="Google Maps" width={98} height={18} />
    </picture>
  )
}

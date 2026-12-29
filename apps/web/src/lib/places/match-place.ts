import 'server-only'

import { serverEnv } from '@/env/server'
import { runMatchGooglePlace, type MatchGooglePlaceResult, type ShopToMatch } from './match-core'

export type { MatchGooglePlaceResult, ShopToMatch }

/**
 * 公開の店データの店と同じ店を、Google の候補(Autocomplete・半径 200 m の中だけ)から 1 回で探す(harema#454)。
 * 照らし方と結果の意味は `match-core.ts`。候補の 1 日の上限は、店を探す全員と共用。
 * 呼ぶ前に、利用者の確かめと同意の門が済んでいること。渡すのは店データの名前と座標だけ(本人の書いた字を渡さない)。
 */
export async function matchGooglePlace(shop: ShopToMatch): Promise<MatchGooglePlaceResult> {
  return await runMatchGooglePlace(shop, {
    fetch: (url, init) => fetch(url, init),
    apiKey: () => serverEnv.googlePlacesApiKey,
    onCall: () => {
      // 外へ出る呼び出しの数え方。固定の 1 行だけ(識別子・店名・座標を含めない)
      console.log('places.autocomplete.match_call')
    },
  })
}

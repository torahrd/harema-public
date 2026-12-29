import 'server-only'

import type { Database } from '@harema/supabase/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { runFetchSourceTitle } from '@/lib/places/save-core'
import { createFetchSourceTitleDeps } from '@/lib/places/save-deps'
import type { FillSourceTitleDeps } from './title-core'

/**
 * `title-core.ts` の実体の依存。client は要求ごとに作った物・`userId` は検証済みの利用者の物だけ。
 * 外へ出る道は今の `runFetchSourceTitle` だけ(ここで足さない)。
 */
export function createFillSourceTitleDeps(supabase: SupabaseClient<Database>, userId: string): FillSourceTitleDeps {
  return {
    fetchTitle: (url) => runFetchSourceTitle(url, createFetchSourceTitleDeps(supabase, userId)),
    writeTitle: async ({ savedPlaceId, sourceText, title }) => {
      // 取っている間に、本人が出典を変えた・題を書いた行には書かない
      await supabase
        .from('saved_places')
        .update({ source_title: title })
        .eq('user_id', userId)
        .eq('id', savedPlaceId)
        .eq('source_text', sourceText)
        .is('source_title', null)
    },
  }
}

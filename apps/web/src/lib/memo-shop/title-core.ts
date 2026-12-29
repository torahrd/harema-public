/**
 * 保存・書き直しの応答の後に、出典の URL のタイトルを 1 回だけ取って行に書く核(harema#454)。
 * 純粋(値の import は shared の Zod だけ)。題を取る口と DB は依存として受ける。iPhone の書き直しの核もこの file を読む。
 */
import { sourceTitleSchema, sourceUrlSchema, type FetchSourceTitleResult } from '@harema/shared/validations'

export type SourceTitleJob = { savedPlaceId: string; sourceText: string }

/** 出典が URL で、題が無い時だけ、題を取る仕事を返す。 */
export function sourceTitleJobOf(saved: {
  savedPlaceId: string
  sourceText: string | null | undefined
  sourceTitle: string | null | undefined
}): SourceTitleJob | null {
  const { savedPlaceId, sourceText, sourceTitle } = saved
  if (typeof sourceText !== 'string' || typeof sourceTitle === 'string') return null
  return sourceUrlSchema.safeParse(sourceText).success ? { savedPlaceId, sourceText } : null
}

export type FillSourceTitleDeps = {
  /** 題を取る(実物は `runFetchSourceTitle`。DB の抑制と SSRF の守りはその中)。 */
  fetchTitle: (url: string) => Promise<FetchSourceTitleResult>
  /** 本人の行で、出典が `sourceText` のままで題が無い時だけ書く。 */
  writeTitle: (args: SourceTitleJob & { title: string }) => Promise<void>
}

/** 失敗は何もしない。投げない。 */
export async function runFillSourceTitle(job: SourceTitleJob, deps: FillSourceTitleDeps): Promise<void> {
  const url = sourceUrlSchema.safeParse(job.sourceText)
  if (!url.success) return
  try {
    const fetched = await deps.fetchTitle(url.data)
    if (!fetched.ok) return
    const title = sourceTitleSchema.safeParse(fetched.title.trim())
    if (!title.success || title.data.length === 0) return
    await deps.writeTitle({ ...job, title: title.data })
  } catch {
    // 題が無いまま残る(出典の URL はそのまま出る)
  }
}

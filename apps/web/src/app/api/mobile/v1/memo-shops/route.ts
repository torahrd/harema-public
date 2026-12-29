import { saveMemoShopInputSchema } from '@harema/shared/validations'
import { runSaveMemoShop } from '@/lib/memo-shop/save-core'
import { createSaveMemoShopDeps, scheduleMemoShopJobs } from '@/lib/memo-shop/save-deps'
import { handleMobileApi } from '@/lib/mobile-api/handle'

/**
 * mobile のメモ型の画面の、店の保存(harema#454)。Server Action `saveMemoShop` と同じ核・同じ入力の検証・同じ応答の後の仕事を通る。
 * 利用者は `handleMobileApi` が確かめた ID トークンの sub だけ。戻り: 形の違い 400・ほかは 200 で `SaveMemoShopResult`。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  return await handleMobileApi(request, async ({ user, supabase, body }) => {
    const parsed = saveMemoShopInputSchema.safeParse(body)
    if (!parsed.success) return { status: 400, body: { ok: false, reason: 'invalid_input' } }
    const { result, linkId, titleJob } = await runSaveMemoShop(parsed.data, createSaveMemoShopDeps(supabase))
    scheduleMemoShopJobs(supabase, user.id, { linkId, titleJob })
    return { status: 200, body: result }
  })
}

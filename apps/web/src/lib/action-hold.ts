/**
 * Server Action の往復の間を数える。import は持たない(node のテストが直接読む)。
 * 往復の途中に履歴の動き(URL を付けた書き込み・「戻る」)が Next.js に届くと、Next.js はその往復を捨てた事にして、終わった後に自分で読み直しを始める。
 * それが画面の側の読み直しと重なると、頁ごと読み込み直される。`/memo` は、数えている間は履歴の動きを Next.js に渡さない(`app/memo/memo-history.ts`)。
 * `/memo` から呼ぶ Server Action は、どれもここを通す(漏れは `app/memo/test/memo-actions.test.mjs` が見る)。
 */
let held = 0
const listeners = new Set<() => void>()

export function isActionHeld(): boolean {
  return held > 0
}

/** 数えている物が無くなるたびに呼ぶ。返す物を呼ぶと外れる。 */
export function subscribeActionsDone(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/**
 * 1 つ数え始める。返す物を呼ぶと終わる(2 回呼んでも 1 回)。
 * 0ms 遅らせるのは、Next.js が答えを呼び元へ返した後に、自分の側の後片付けをするため。
 */
export function holdActions(): () => void {
  let open = true
  held += 1
  return () => {
    if (!open) return
    open = false
    setTimeout(() => {
      held -= 1
      if (held === 0) for (const listener of [...listeners]) listener()
    }, 0)
  }
}

/** Server Action を呼ぶ。通っても、投げても、数え終える。 */
export async function runAction<T>(call: () => Promise<T>): Promise<T> {
  const release = holdActions()
  try {
    return await call()
  } finally {
    release()
  }
}

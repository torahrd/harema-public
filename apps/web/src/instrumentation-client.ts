import { z } from 'zod'

// ブラウザ側の最初に走る(Next.js の instrumentation-client。frontend のコードより前)。
// zod 4 は schema を作る時に `new Function("")` が使えるかを試す(`allowsEval`)。CSP が `'unsafe-eval'` を許さないので、
// 例外は握られて動きは壊れないが、ブラウザは `securitypolicyviolation` を 1 件出す(受入条件 3 の「違反 0 件」を崩す)。
// `jitless` なら試しを飛ばす(zod 4.6.7 の文書「Content Security Policy」)。どの schema の作成よりも前に呼ぶ。
z.config({ jitless: true })

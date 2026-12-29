'use client'

import { useEffect, useRef, useState } from 'react'
import { MEMO_NOTE, memoNoteText } from '@harema/shared/memo'
import { JpText } from '@/app/_ui/jp-text'
import type { MemoNoteInput } from '../memo-context'

/**
 * 知らせ(下の帯の上に字だけを出す)。2.6 秒で消え、押せない(裏の物が押せる)。`note` が新しい物に替わったら字を替えて数え直す。
 * 消え終わったら `onEnd` を呼ぶ。キーボードが出ている間は、その上へ逃がす(位置の計算は memo.css。`memoNoteBottom` と同じ式)。
 */
export function MemoNote({ note, onEnd }: { note: MemoNoteInput; onEnd: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  /** 消し始めた知らせ。替わりが来たら、また出る。 */
  const [leaving, setLeaving] = useState<MemoNoteInput | null>(null)

  useEffect(() => {
    const leave = window.setTimeout(() => setLeaving(note), MEMO_NOTE.visibleMs)
    const end = window.setTimeout(onEnd, MEMO_NOTE.visibleMs + MEMO_NOTE.fadeMs)
    return () => {
      window.clearTimeout(leave)
      window.clearTimeout(end)
    }
  }, [note, onEnd])

  useEffect(() => {
    const viewport = window.visualViewport
    if (viewport === null) return
    const place = () => {
      const keyboard = window.innerHeight - viewport.height - viewport.offsetTop
      ref.current?.style.setProperty('--memo-keyboard', `${Math.max(0, Math.round(keyboard))}px`)
    }
    place()
    viewport.addEventListener('resize', place)
    viewport.addEventListener('scroll', place)
    return () => {
      viewport.removeEventListener('resize', place)
      viewport.removeEventListener('scroll', place)
    }
  }, [])

  return (
    <div
      ref={ref}
      className="memo-note"
      // 成功は割り込みではないので status。失敗は直前の操作の結果なので alert(今の知らせと同じ)。
      role={note.tone === 'error' ? 'alert' : 'status'}
      data-off={leaving === note ? '' : undefined}
    >
      <JpText text={memoNoteText(note)} />
    </div>
  )
}

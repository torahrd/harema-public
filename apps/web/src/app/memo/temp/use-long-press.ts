/**
 * 一覧と地図の下の一覧の、店の長押し。主ボタンの 1 本指だけを数え、動いた・送った・2 本目が触れた時はやめる(払ってタブを替える・縦に送る動きは今のまま)。
 * 触れを取り上げない(`preventDefault` と pointer capture をしない)ので、短く押した時の click も今のまま届く。
 */
export const LONG_PRESS = { ms: 500, move: 10 } as const

/** 押した時の、読む値だけ。 */
export type PressStart = {
  readonly button: number
  readonly isPrimary: boolean
  readonly ctrlKey: boolean
  readonly clientX: number
  readonly clientY: number
}

type PressWindow = Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>

/** 長押しで画面が替わった後に届く click を 1 回だけ捨てる(押した所に出た新しい行の印が、すぐ外れる)。次に触れたら、もう捨てない。 */
function dropNextClick(target: PressWindow): void {
  const off = () => {
    target.removeEventListener('click', onClick, { capture: true })
    target.removeEventListener('pointerdown', off, { capture: true })
  }
  const onClick = (event: MouseEvent) => {
    off()
    // キーボードの Enter・Space の click は、長押しの続きでない。
    if (event.detail === 0) return
    event.stopPropagation()
    event.preventDefault()
  }
  target.addEventListener('click', onClick, { capture: true })
  target.addEventListener('pointerdown', off, { capture: true })
}

/** 店の字の `pointerdown` から呼ぶ。500ms 押し続けたら `onLongPress` を 1 回呼ぶ。 */
export function startLongPress(start: PressStart, onLongPress: () => void, target: PressWindow = window): void {
  // macOS の Control + クリックは右クリック。
  if (start.button !== 0 || !start.isPrimary || start.ctrlKey) return
  let timer: number | undefined
  const cancel = () => {
    target.clearTimeout(timer)
    timer = undefined
  }
  const end = () => {
    cancel()
    target.removeEventListener('pointermove', onMove, { capture: true })
    target.removeEventListener('pointerdown', cancel, { capture: true })
    target.removeEventListener('scroll', cancel, { capture: true })
    target.removeEventListener('pointerup', end, { capture: true })
    target.removeEventListener('pointercancel', end, { capture: true })
    target.removeEventListener('contextmenu', onMenu, { capture: true })
  }
  const onMove = (event: PointerEvent) => {
    if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > LONG_PRESS.move) cancel()
  }
  // 押している間に端末が出すメニュー。右クリックは、押している間でないので止まらない。
  const onMenu = (event: MouseEvent) => event.preventDefault()
  target.addEventListener('pointermove', onMove, { capture: true })
  target.addEventListener('pointerdown', cancel, { capture: true })
  target.addEventListener('scroll', cancel, { capture: true })
  target.addEventListener('pointerup', end, { capture: true })
  target.addEventListener('pointercancel', end, { capture: true })
  target.addEventListener('contextmenu', onMenu, { capture: true })
  timer = target.setTimeout(() => {
    timer = undefined
    dropNextClick(target)
    onLongPress()
  }, LONG_PRESS.ms)
}

'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { PIN_SETTINGS_CLOSED, type PinSettings } from '@harema/shared/validations'

const PinSettingsContext = createContext<PinSettings>(PIN_SETTINGS_CLOSED)

/**
 * ピンの色とリストの分け方の設定を、画面の下の部品(ピン・リストの印・メニューの行)へ渡す。
 * 値は page(Server Component)が `readPinSettings` で読む。閉じている間(`pinOpen` 偽・読みの失敗)は既定のまま。
 */
export function PinSettingsProvider({ value, children }: { value: PinSettings; children: ReactNode }) {
  return <PinSettingsContext.Provider value={value}>{children}</PinSettingsContext.Provider>
}

export function usePinSettings(): PinSettings {
  return useContext(PinSettingsContext)
}

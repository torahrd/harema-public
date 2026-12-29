'use client'

import { APILoadingStatus, useApiLoadingStatus, useMapsLibrary } from '@vis.gl/react-google-maps'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { memoHoursRows, memoTelHref } from '@harema/shared/memo-shop'
import { DETAIL_PANEL_MISSING } from '@/app/places/[id]/place-detail-copy'
import { isHttpUrl, sourceLinkLabel } from '@/lib/external-link'
import { getPlaceDetails } from '@/lib/places/details-cache'
import { createEnterpriseOnce, type EnterpriseOnceResult } from '../../map/place-details-once'
import { useMapsAuthFailure } from '../../map/use-maps-auth-failure'
import { MemoGoogleMark } from '../ui/memo-google'
import { ShopBack, ShopRow } from './shop-fields'
import './memo-shop.css'

type ShopDetails = { hours: string[] | null; phone: string | null; website: string | null }

/**
 * 営業時間・電話・website の画面。出した時に 1 回だけ Google から取り、出している間は取り直さない(1 回ごとに料金がかかる)。
 * 閉じる時は外さずに隠す(外すと、開き直した時にまた取る)。`APIProvider` の内側に置く。
 */
export function ShopHours({
  shopName,
  googlePlaceId,
  onBack,
}: {
  shopName: string
  googlePlaceId: string
  onBack: () => void
}) {
  const t = useTranslations('web.placeDetail')
  const library = useMapsLibrary('places')
  const loadingStatus = useApiLoadingStatus()
  // 鍵の拒否は `useApiLoadingStatus` に出ない(maps-auth-failure.ts)。
  const refused = useMapsAuthFailure()
  const [once] = useState(createEnterpriseOnce)
  const [today] = useState(() => new Date().getDay())
  const [result, setResult] = useState<EnterpriseOnceResult<ShopDetails> | null>(null)

  useEffect(() => {
    once.mount()
    return () => once.unmount()
  }, [once])
  useEffect(() => {
    if (library === null) return
    once.start(async (): Promise<ShopDetails> => {
      const place = await getPlaceDetails(library, googlePlaceId, [
        'regularOpeningHours',
        'nationalPhoneNumber',
        'websiteURI',
      ])
      return {
        hours: place.regularOpeningHours?.weekdayDescriptions ?? null,
        phone: place.nationalPhoneNumber ?? null,
        website: place.websiteURI ?? null,
      }
    }, setResult)
  }, [once, library, googlePlaceId])

  const details = result?.kind === 'ok' ? result.value : null
  const failed = result?.kind === 'failed' || (result === null && (refused || loadingStatus === APILoadingStatus.FAILED))
  const rows = memoHoursRows(details?.hours ?? null, today)

  return (
    <div className="memo-shop-page" aria-busy={result === null && !failed}>
      <div className="memo-shop-top">
        <ShopBack onBack={onBack} />
        <div className="memo-shop-name">{shopName}</div>
      </div>
      <div className="memo-shop-hours">
        {failed && <HoursRow times={[t('enterpriseFetchFail')]} />}
        {details !== null &&
          (rows.length === 0 ? (
            <HoursRow times={[DETAIL_PANEL_MISSING]} />
          ) : (
            rows.map((row, index) => <HoursRow key={index} label={row.label} times={row.times} today={row.today} />)
          ))}
      </div>
      {details !== null && (
        <>
          <ShopRow icon="phone">
            <PhoneValue phone={details.phone} />
          </ShopRow>
          <ShopRow icon="globe">
            <WebsiteValue url={details.website} />
          </ShopRow>
          <MemoGoogleMark className="memo-shop-google" />
        </>
      )}
    </div>
  )
}

function HoursRow({ label = '', times, today = false }: { label?: string; times: readonly string[]; today?: boolean }) {
  return (
    <div className="memo-shop-day" data-today={today ? '' : undefined}>
      <span className="memo-shop-day-label">{label}</span>
      <span>
        {times.map((time, index) => (
          <span key={index} className="memo-shop-day-time">
            {time}
          </span>
        ))}
      </span>
    </div>
  )
}

function PhoneValue({ phone }: { phone: string | null }) {
  if (phone === null) return DETAIL_PANEL_MISSING
  const href = memoTelHref(phone)
  if (href === null) return phone
  return (
    <a className="memo-shop-link memo-press" href={href}>
      {phone}
    </a>
  )
}

function WebsiteValue({ url }: { url: string | null }) {
  if (url === null) return DETAIL_PANEL_MISSING
  if (!isHttpUrl(url)) return url
  return (
    <a className="memo-shop-link memo-press" href={url} target="_blank" rel="noopener noreferrer">
      {/* 頁の無い URL は、Google が末尾に「/」を付けて返す */}
      {sourceLinkLabel(url).replace(/^([^/?#]+)\/$/, '$1')}
    </a>
  )
}

// W-4: 店の枠(Maps Embed)と「Google マップで開く」(Maps URLs)の URL。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { googleMapsPlaceHref } from '../../../../../../packages/shared/constants/google-maps-link.ts'
import {
  SHARED_LIST_PATH_PATTERN,
  sharedListHref,
  sharedListPath,
} from '../../../../../../packages/shared/constants/shared-list-link.ts'
import { plusCode } from '../../../../../../packages/shared/maps/plus-code.ts'
import { buildEmbedSrc, EMBED_REFERRER_POLICY } from '../embed-url.ts'

describe('W-4 URL', () => {
  it('Embed は /maps/embed/v1/place?key=…&q=place_id:<id>&language=…', () => {
    const url = new URL(buildEmbedSrc({ apiKey: 'K', place: { googlePlaceId: 'ChIJabc_-', position: { lat: 35.1, lng: 139.1 } }, language: 'ja' }))
    assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/embed/v1/place')
    assert.equal(url.searchParams.get('key'), 'K')
    assert.equal(url.searchParams.get('q'), 'place_id:ChIJabc_-')
    assert.equal(url.searchParams.get('language'), 'ja')
  })

  it('Embed の値は URL の符号化(& や # で別の引数に化けない)', () => {
    const url = new URL(buildEmbedSrc({ apiKey: 'k&x=1', place: { googlePlaceId: 'a&b#c d', position: null }, language: 'en' }))
    assert.equal(url.searchParams.get('key'), 'k&x=1')
    assert.equal(url.searchParams.get('q'), 'place_id:a&b#c d')
    assert.equal([...url.searchParams.keys()].join(','), 'key,q,language')
  })

  it('番号の無い店は plus code。書いた字だけの店は枠が無い(名前では引かない)', () => {
    const position = { lat: 35.1, lng: 139.1 }
    const url = new URL(buildEmbedSrc({ apiKey: 'K', place: { googlePlaceId: null, position, shopName: 'ためしの店' }, language: 'ja' }))
    assert.equal(url.searchParams.get('q'), plusCode(position.lat, position.lng))
    assert.equal(buildEmbedSrc({ apiKey: 'K', place: { googlePlaceId: null, position: null, shopName: 'ためしの店' }, language: 'ja' }), null)
  })

  it('iframe の referrerpolicy はドメインだけ送る値', () => {
    assert.equal(EMBED_REFERRER_POLICY, 'strict-origin-when-cross-origin')
  })

  it('Maps URLs は api=1・query と query_place_id に同じ ID(符号化)', () => {
    const url = new URL(googleMapsPlaceHref('ChIJabc'))
    assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/search/')
    assert.equal(url.searchParams.get('api'), '1')
    assert.equal(url.searchParams.get('query'), 'ChIJabc')
    assert.equal(url.searchParams.get('query_place_id'), 'ChIJabc')
    const odd = new URL(googleMapsPlaceHref('a&b=c'))
    assert.equal(odd.searchParams.get('query_place_id'), 'a&b=c')
    assert.equal([...odd.searchParams.keys()].join(','), 'api,query,query_place_id')
  })

  it('リンクは /s/<token>', () => {
    const t = 'f'.repeat(64)
    assert.equal(sharedListPath(t), `/s/${t}`)
    assert.equal(sharedListHref('https://harema.app', t), `https://harema.app/s/${t}`)
    assert.ok(SHARED_LIST_PATH_PATTERN.test(sharedListPath(t)))
  })
})

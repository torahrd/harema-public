// 公開ページの英語の文。形は ja.ts と同じ(型で縛る)。日本語にない約束を足さない・他サービスの名前を足さない
// (今ある Apple・Google・App Store・iPhone・Android・Chrome・X は、日本語の本文にある物と同じ所にだけ置く)。
// 英語は語の間で折れるので、折れの印(index.ts の RICH_MARKS)を使わない。3 つの状態の語は packages/shared/i18n/en.ts と同じ。
import type { PublicCopy } from './index'

export const en = {
  lang: 'en',
  nav: {
    pageLabel: 'Page',
    about: 'About',
    login: 'Log in',
    footerLabel: 'Footer',
    contactMail: 'Contact us',
    terms: 'Terms of Use',
    privacy: 'Privacy Policy',
    backToTop: 'Back to home',
    language: 'Language',
  },
  home: {
    title: 'hareMa',
    description: 'hareMa is an app for saving, on a map, the restaurants you want to go to and would go back to. Search for a place and save it, sort it into “Want to go”, “Would go back”, or “Not for me”, and look back at it on the map or in a list. It is for people who want to build their own restaurant list.',
    h1: 'All your scattered places, on one map.',
    lead: ['An app for making your own map that shows only the places you should visit: your “Want to go” and “Would go back” places.'],
    cta: 'Get started',
    actNote: 'Start right in your browser with an Apple or Google account.',
    actFree: 'Free to use.',
    appStoreAlt: 'Download on the App Store',
    shotMapAlt: 'The hareMa map screen. A search bar and pins for saved places (16 “Want to go” and 8 “Would go back”) on the map.',
    shotNearbyAlt: 'The hareMa map screen. A dot for your current location and pins for nearby saved places (16 “Want to go” and 8 “Would go back”).',
    useHeading: 'How it works, in three steps.',
    steps: [
      { no: '01', name: 'Save', text: 'Save a place that catches your eye, on the spot.' },
      { no: '02', name: 'See it on the map', text: 'Places you want to go near where you are show up as pins.' },
      { no: '03', name: 'Rate it', text: 'After you visit, mark it “Would go back” or “Not for me”. “Not for me” places disappear from the map.' },
    ],
    diffHeading: 'No more digging through screenshots and notes.',
    diffBody: [
      'Places you saved on social media do not show up on your map. Even if you save them again in a map app, the link you found and your reasons are not kept.',
      'When you are out, or looking for a second place, you switch between two apps and search all over again.',
      'After you go, the place stays on your list. To take a place you will not visit again off your list, you have to delete it from both apps.',
      'With hareMa, when you save a place you can also keep the link you found and a note on why. Places marked “Want to go” and “Would go back” appear on the map, so you can see what is nearby.',
      'After you go, just move the place to “Not for me”, and it disappears from the map right away. hareMa does not show other people’s ratings or recommendations. Only the places you should visit stay on your map.',
    ],
    beforeHeading: 'Before you start',
    facts: {
      login: { name: 'Log in', text: 'You log in with an Apple or Google account. hareMa does not keep passwords, and apart from your username, does not store your email address or name in its database.' },
      data: { name: 'Data', text: 'Places you save are not shown to other users. However, when you create a temporary list, the places you chose, their sources, the list’s notes, and votes can be seen by anyone who opens the link (statuses and the notes on your saved places are not shown). When you delete your account, your account and saved places are deleted.' },
      operator: { name: 'Operator', text: 'The hareMa operator. Inquiries are accepted by email at {mail}. News is posted on the operator’s {x}.', mailLabel: 'harema.app.support@gmail.com', xLabel: 'X (@htoranosuke) ↗' },
      app: {
        name: 'App',
        text: 'With the iPhone app, you can save from the share menu of other apps without switching apps.',
        storeLink: 'View on the App Store ↗',
        qrNote: 'Scan with your iPhone camera to open the App Store.',
        android: 'On Android, add hareMa to your home screen in Chrome, and you can save from the share menu of other apps.',
      },
    },
    newsHeading: 'Updates',
    newsAll: 'See all updates',
    credit: 'Apple, the Apple logo, App Store, and iPhone are trademarks of Apple Inc.',
  },
  news: {
    title: 'Updates | hareMa',
    caption: 'UPDATES',
    heading: 'Updates',
  },
  terms: {
    title: 'Terms of Use | hareMa',
    caption: 'TERMS',
    revised: 'Last revised',
  },
  privacy: {
    title: 'Privacy Policy | hareMa',
    caption: 'PRIVACY',
    revised: 'Last revised',
  },
  // release と年度は tools/shop-data/data の manifest.json と同じ(tools/shop-data/load.test.mjs が照らす)。
  licenses: {
    title: 'Data Sources and Licenses | hareMa',
    caption: 'LICENSES',
    heading: 'Data Sources and Licenses',
    lead: 'hareMa uses the following open data for place suggestions and for the names, genres, and areas of places.',
    places: {
      heading: 'Place data',
      source: 'Place names, genres, and locations are based on the Places data (2026-12-16.0) published by the Overture Maps Foundation (https://overturemaps.org/).',
      providersLead: 'The original data providers and licenses are as follows.',
      providers: [
        'Overture Maps Foundation, Meta, Microsoft, Uberall, PinMeTo: CDLA-Permissive-2.0 (https://cdla.dev/permissive-2-0/)',
        'Foursquare: Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0)',
        'AllThePlaces: CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/legalcode)',
      ],
      changes: 'hareMa has modified the data: we extract food and drink places in Japan, remove duplicates and places known to be closed, clean up place names, and reassign genres and area names.',
    },
    notice: {
      heading: 'Foursquare notice',
      lead: 'This is the full text of the notice (NOTICE.txt) that accompanies the Foursquare data.',
    },
    stations: {
      heading: 'Station names',
      source: 'Source: National Land Numerical Information download site, Ministry of Land, Infrastructure, Transport and Tourism of Japan (https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html)',
      note: 'Area names are created by the operator of hareMa by processing the National Land Numerical Information (Railway Data, fiscal year 2025) of the Ministry. The original data is licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/legalcode).',
    },
    towns: {
      heading: 'City and town names',
      source: 'Source: Location Reference Information (town level), Ministry of Land, Infrastructure, Transport and Tourism of Japan (https://nlftp.mlit.go.jp/isj/)',
      note: 'City and town names are created by the operator of hareMa by processing this data (2025, 19.0b).',
    },
  },
} satisfies PublicCopy

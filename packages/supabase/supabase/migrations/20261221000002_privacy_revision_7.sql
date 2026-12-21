-- privacy-revision-7: プライバシーポリシーの 7 回目の改定(地図のピンの色と、リストの色分け)の行を足す。
--
-- 何を: private.legal_revisions に ('privacy', 7) の 1 行を足す。それだけ(表・関数・policy・grant は変えない)。規約は改定しない。
--   - 最終改定日 2026.12.22・適用 2026-12-22 00:00(日本標準時 = 2026-12-21T15:00:00Z)・notice 真・builtin_text 偽。
--     所有者の依頼(harema#438)のとおり、事前の掲示をせず、公開と同時に、同意した利用者に同意の時から適用する(規約第 14 条 2 項・ポリシー第 12 条 2 項)。
--     公開の日が 2026-12-22 に入るので、適用の日時は 2026-12-22 午前 0 時にし(2026-12-18 の改定〔20261216000002〕と同じ形)、この migration を当てる時には既に過ぎている。門は、この migration を当てた瞬間に開く
--     (前回 33 本目と同じく、web の公開の前に開かないことは、公開の 1 通の順(34 本目 → web の公開 → この migration)で守る。docs/specification.md)。
--   - 効くもの:
--       agreement_state() が、ポリシーの番号が 7 に満たない人に、適用の日時の後、お知らせの文を出す(お知らせ → 「続ける」→ agree_current)。
--       働きの migration(20261221000001_pin_colors.sql)の private.pin_color_ok()・public.pin_settings_state() がこの行を見る。
--         pin_color_ok()(書く門)は、本人の同意がポリシー 7 以上で、行が在り、effective_at <= now() の時だけ真(型は private.lists_ok())。
--         pin_settings_state() の pin_open も同じ条件。改定に同意していない人には、ピンの色とリストの分け方の設定を出さない。
--       current_agreement()(iOS 2.0.0)は builtin_text 偽のこの行を数えない。
--       record_agreement()(旧いクライアント用)は、ポリシーの番号が 3 に満たない人だけ 3 で止まる(30 本目と同じ)。
--     掲示の間の本文(docs/legal/posting)は改定後と同じ文にする(適用の日時の前に同意が記録されても、見せていない文への同意にならない)。
-- 写し(同じ値を書く所。照合は apps/mobile/src/auth/test/legal-versions.test.mjs の T-9 が見る):
--   packages/shared/constants/legal-versions.ts の LEGAL_REVISIONS.privacy の 7 行目・
--   docs/legal/privacy.md と docs/legal/en/privacy.md の最終改定日・apps/web/src/app/_public/news.ts の from と notice。
-- お知らせの文(notice_ja・notice_en)は、20261126000001_privacy_revision_4.sql(ポリシー 4)と同じ、日付の文の 1 段落だけ。日付は {date} と書き、
--   クライアントが agreement_state() の notice_effective_on(effective_at の日本標準時の暦日)で埋める。
--   改定の中身は、web の apps/web/src/app/_public/news.ts の notice を持つ件(LP の更新情報の 1 件)の文を、地図の改定のお知らせの枠に出す
--   (決定 2026-11-25 22:56 JST・harema#152 コメント 7164529219)。
-- 当てた後に適用の日を動かすときは、行の effective_at・revised_on を update する新しい migration 1 本と、写しの所の直し(docs/release-runbook.md)。
-- 公開済みの migration は書き換えない(新規 1 本)。

insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('privacy', 7, date '2026-12-22', timestamptz '2026-12-22 00:00:00+09', true, false,
   array['プライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Privacy Policy on {date}.']);

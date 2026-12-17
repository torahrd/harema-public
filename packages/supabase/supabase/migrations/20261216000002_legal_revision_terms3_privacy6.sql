-- legal-revision-terms3-privacy6: 利用規約の 3 回目・プライバシーポリシーの 6 回目の改定(保存していない店も、検索や地図で選んで一時リストに入れられるようにする)の行を足す。
--
-- 何を: private.legal_revisions に ('terms', 3)・('privacy', 6) の 2 行を足す。それだけ(表・関数・policy・grant は変えない)。
--   - 最終改定日 2026.12.18・適用 2026-12-18 午前 0 時(日本標準時 = 2026-12-17T15:00:00Z)・2 行とも同じ日時・notice 真・builtin_text 偽。
--     所有者 2026-12-17 23:59 JST(「審査を出した時点でデプロイしているのだからwebとAndroidは先に触れるはず。」・harema#418 コメント 7810097289)のとおり、
--     iOS 2.3.0 を審査に出す回に、この migration と web の公開を一緒に出す。所有者 2026-12-18 00:38 JST(「今すぐデプロイしてios審査もやるんじゃないの？」・harema#418)により、
--     適用の日時は 20:00 から 00:00 に前倒しし、この migration を当てる時には既に過ぎている。門と入口は、この migration を当てた瞬間に開き、
--     web と Android はその時から使える。web の公開の前に開かないことは、適用の日時でなく、公開の 1 通の順(web の公開の後にこの migration を当てる)で守る。
--   - 効くもの:
--       agreement_state() が、番号が規約 3・ポリシー 6 に満たない人に、適用の日時の後、お知らせの文を出す(お知らせ → 「続ける」→ agree_current)。
--         文は notice の行のうち、適用の日時が新しい順・同じなら番号が大きい順の 1 行から選ぶので、同じ日時の 2 行では ('privacy', 6) の文が出る。
--         ('terms', 3) の行にも同じ文を置くのは、どちらの行が選ばれても同じ文が出て、notice 真・builtin_text 偽の行は文が無いと拒まれる(25 本目の CHECK)ため。
--       働きの migration(20261216000001_shared_list_unsaved_places.sql)の private.share_search_ok()・public.shared_lists_search_open() が、この 2 行を見る。
--         share_search_ok()(書く門)は、本人の同意が規約 3 以上かつポリシー 6 以上で、2 行が在り、両方の effective_at <= now() の時だけ真(型は private.lists_ok())。
--         shared_lists_search_open()(入口を出すか)は、本人の同意は見ず、2 行が在り両方の effective_at <= now() の時に真(前例 shared_lists_open() と同じ形。
--         同意していない人にも入口を出し、押した時に今の改定のお知らせを出す)。門と入口は、適用の日時と、この migration を当てた時の遅い方で開く(この改定では当てた時。docs/specification.md A10)。
--       一時リストの門 private.share_ok()(29 本目)は、規約 2 以上・ポリシー 5 以上のままで、この 2 行で変わらない(保存した店から作る一時リストは、今の同意で使える)。
--       current_agreement()(iOS 2.0.0)は builtin_text 偽のこの 2 行を数えない。
--       record_agreement()(旧いクライアント用)は、規約には上限が掛からず今の番号を書く。ポリシーは、本人の番号が 3 に満たない人だけ 3 で止まる(30 本目と同じ)。
--   - 事前の掲示はしない(所有者の決定 2026-12-15 10:26 JST)。機能の公開と同時に、同意した利用者に同意の時から適用する(規約第 14 条 2 項・ポリシー第 12 条 2 項)。
--     掲示の間の本文(docs/legal/posting)は改定後と同じ文にする(適用の日時の前に同意が記録されても、見せていない文への同意にならない)。
--     適用の日時になると、デプロイも再起動もなしで効く(DB の now() の比べ)。
-- 写し(同じ値を書く所。照合は apps/mobile/src/auth/test/legal-versions.test.mjs の T-9 が見る):
--   packages/shared/constants/legal-versions.ts の LEGAL_REVISIONS.terms の 3 行目・LEGAL_REVISIONS.privacy の 6 行目・
--   docs/legal/terms.md と docs/legal/privacy.md の最終改定日・apps/web/src/app/_public/news.ts の from と notice。
-- お知らせの文(notice_ja・notice_en)は、30 本目と同じ日付の文の 1 段落だけ。日付は {date} と書き、
--   クライアントが agreement_state() の notice_effective_on(effective_at の日本標準時の暦日)で埋める。
--   2 行の配列は一字も違えない(照合は T-9 と pgTAP 24)。改定の中身は、web の apps/web/src/app/_public/news.ts の
--   notice を持つ件(LP の更新情報の 1 件)の文を、地図の改定のお知らせの枠に出す(決定 2026-11-25 22:56 JST・harema#152 コメント 7164529219)。
-- 当てた後に適用の日を動かすときは、2 行の effective_at・revised_on を update する新しい migration 1 本と、写しの所の直し(docs/release-runbook.md)。
-- 公開済みの migration は書き換えない(新規 1 本)。

insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 3, date '2026-12-18', timestamptz '2026-12-18 00:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']),
  ('privacy', 6, date '2026-12-18', timestamptz '2026-12-18 00:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']);

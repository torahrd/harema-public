-- legal-revision-terms2-privacy5: 利用規約の 2 回目・プライバシーポリシーの 5 回目の改定(一時リストを加える)の行を足す(30 本目)。
--
-- 何を: private.legal_revisions に ('terms', 2)・('privacy', 5) の 2 行を足す。それだけ(表・関数・policy・grant は変えない)。
--   - 最終改定日 2026.12.15・適用 2026-12-15 午後 1 時(日本標準時 = 2026-12-15T04:00:00Z)・2 行とも同じ日時・notice 真・builtin_text 偽。
--   - 効くもの(25 本目・29 本目が持つ仕組みが、この 2 行で動き出す):
--       private.share_ok()(29 本目)が、規約 2 以上・ポリシー 5 以上の両方に同意した人にだけ真になる(一時リストの門が開く)。
--         適用の日時の前でも、両方に同意した人には真(同意の記録は、適用の日時を見ずに、db push の直後から付く)。片方だけなら偽。行が無い間は、全員に偽(閉じた側)。
--       agreement_state() が、番号が規約 2・ポリシー 5 に満たない人に、お知らせの文を出す(お知らせ → 「続ける」→ agree_current)。
--         文は notice の行のうち、適用の日時が新しい順・同じなら番号が大きい順の 1 行から選ぶので、同じ日時の 2 行では ('privacy', 5) の文が出る。
--         ('terms', 2) の行にも同じ文を置くのは、どちらの行が選ばれても同じ文が出て、notice 真・builtin_text 偽の行は文が無いと拒まれる(25 本目の CHECK)ため。
--       current_agreement()(iOS 2.0.0・今の本番の web)は builtin_text 偽のこの 2 行を数えない。
--       record_agreement()(旧いクライアント用)は、規約には上限が掛からず今の番号 2 を書く。ポリシーは、本人の番号が 3(適用済み・notice・builtin_text 真の行の最大)に満たない人だけ
--         3 で止まり、3 以上の人には今の番号 5 を書く(番号 (1,4) の人は (2,5) になる)。
--   - 事前の掲示はしない(所有者の決定 2026-12-15 10:26 JST。3 日以上前に掲示する定めは外した)。一時リストの公開と同時に、同意した利用者に同意の時から適用する。
--     適用の日時は、web の公開を終える時刻以後の値にする(2026-12-15 午後 1 時は案)。公開の窓がずれたら、その窓の時刻に直す(値を直す時は新しい commit にし、CI・差分レビューを通す)。
--     適用の日時になると、デプロイも再起動もなしで効く(DB の now() の比べ)。
-- 写し(同じ値を書く所。照合は apps/mobile/src/auth/test/legal-versions.test.mjs の T-9 が見る):
--   packages/shared/constants/legal-versions.ts の LEGAL_REVISIONS.terms の 2 行目・LEGAL_REVISIONS.privacy の 5 行目・
--   docs/legal/terms.md と docs/legal/privacy.md の最終改定日・apps/web/src/app/_public/news.ts の from と notice。
-- お知らせの文(notice_ja・notice_en)は、日付の文の 1 段落だけ(この 4 つの配列が正本。クライアントは写さない)。日付は {date} と書き、
--   クライアントが agreement_state() の notice_effective_on(effective_at の日本標準時の暦日 = 2026.12.15)で埋める。
--   2 行の配列は一字も違えない(照合は T-9 と pgTAP 21)。改定の中身は、DB でなく web の apps/web/src/app/_public/news.ts の
--   notice を持つ件(LP の更新情報の 1 件)の文を、地図の改定のお知らせの枠に出す(決定 2026-11-25 22:56 JST・harema#152 コメント 7164529219)。
--   iOS 2.1.x のお知らせは、ビルドに持つ news.ts にこの件が無いので日付の文だけになる(面の仕組み。docs/specification.md)。
--   差し替えるときは、この 4 つの配列の文だけを直す(適用の日時の前なら新しい migration で update)。
-- 当てた後に適用の日を動かすときは、2 行の effective_at・revised_on を update する新しい migration 1 本と、写しの所の直し(docs/release-runbook.md)。
-- 公開済みの migration は書き換えない(新規 1 本)。

insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 2, date '2026-12-15', timestamptz '2026-12-15 13:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']),
  ('privacy', 5, date '2026-12-15', timestamptz '2026-12-15 13:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']);

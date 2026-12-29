-- legal-revision-terms4-privacy8: 利用規約の 4 回目・プライバシーポリシーの 8 回目の改定の行を足し、店の名前などの保存の門を、この改定の番号に置き直す(41 本目。harema#451・#452・#454)。
--   改定の中身: 法令が求める場合に、iOS アプリで年齢の区分を確認し、13 歳未満の方の利用を止める(harema#451)・公開ページでボタンやリンクを押した回数を数える(harema#452。DB の働きには関わらない)・
--   店の名前・ジャンル・場所を利用者ごとに保存し、公開されている店と駅のデータを使う(harema#454)。
--   番号: 前は 37 本目(20261230000001)だった。店の名前などの保存を開く改定になったので、門を作る 38〜40 本目の後に並ぶ名前へ移した。37 は欠番(ファイルの数は 40)。
--
-- 何を(1 本の中で行うので、改定の行と門の番号が別々に効く時間は無い):
--   1. private.shop_fields_agreed(text) を置き直す。38 本目の定義から、番号だけを規約 4・ポリシー 8 に替える(SECURITY DEFINER・search_path 空・EXECUTE は誰にも無しは同じ)。
--   2. 登録の途中で同意の番号が空の人(private.pending_registrations。削除中の行を除く)に、この改定の前の番号(規約 3・ポリシー 7)を入れる。3 の行を足す前に行う。
--   3. private.legal_revisions に ('terms', 4)・('privacy', 8) の 2 行を足す。表・policy・ほかの関数は変えない。
--   - 最終改定日 2026.12.29・適用 2026-12-29 午前 0 時(日本標準時 = 2026-12-28T15:00:00Z)・2 行とも同じ日時・notice 真・builtin_text 偽。
--     公開の予定の日。公開が日をまたぐ時は、当てる前に、この日付と写しの所を実際の日へ一緒に直す(ファイルの名前は順を決めるだけなので変えない)。
--     この migration を当てる時には適用の日時は既に過ぎている(33・35 本目と同じ形)。お知らせは、この migration を当てた瞬間に出る。
--   - 公開の順は、DB の 1 段目(36・38〜40 本目)→ 店のデータ(tools/shop-data の load.mjs)→ web の公開 → DB の 2 段目(この migration だけ)→ 年齢の区分を尋ねる iPhone の最初のバージョンの審査の提出。
--     1 段目は、この migration だけを除いた木から当てる(38 本目の定義のまま・行も無いので、門は全員に閉じている)。
--     web の公開より先に当てない(見せていない文への同意になる)。
--     この migration を当てる前に、そのアプリを審査に出さない(先に出すと、番号 7 までの同意で agreed が真になり、改定への同意の前に尋ねる)。
--   - 効くもの:
--       agreement_state() が、番号が規約 4・ポリシー 8 に満たない人に、適用の日時の後、お知らせの文を出す(お知らせ → 「続ける」→ agree_current())。
--         文は notice の行のうち、適用の日時が新しい順・同じなら番号が大きい順の 1 行から選ぶので、同じ日時の 2 行では ('privacy', 8) の文が出る。
--         ('terms', 4) の行にも同じ文を置く(notice 真・builtin_text 偽の行は、文が無いと 25 本目の CHECK で拒まれる)。
--       店の名前・ジャンル・場所の保存と、店のデータの検索と、自動の名前付け(38〜40 本目)が、適用の日時の後に、この改定に同意した人にだけ開く
--         (private.shop_fields_ok()・public.shop_fields_open()。どちらも上の関数を見る)。
--       年齢の区分を尋ねる iPhone のアプリは、ログイン中の人には agreement_state() の agreed が真の後にだけ尋ねる。DB は区分を受け取らず、保存もしない。
--       リストの門(ポリシー 4 以上)・一時リストの門(規約 2・ポリシー 5 以上)・保存していない店の門(規約 3・ポリシー 6 以上)・ピンの色の門(ポリシー 7 以上)は、
--         どれも「番号が N 以上」で見るので、この 2 行で変わらない(同意の前も、今までの同意で使える)。
--       取り込みの門(private.place_import_ok()。36 本目)はポリシー 9 を見るので、閉じたまま。この改定に取り込みの説明が無いので、番号を変えない。
--       current_agreement()(iOS 2.0.0)は builtin_text 偽のこの 2 行を数えない。
--       record_agreement()(旧いクライアント用)は、規約には上限が掛からず今の番号を書く。ポリシーは、本人の番号が 3 に満たない人だけ 3 で止まる(30 本目と同じ)。
--   - 事前の掲示はしない(所有者の決定 2026-12-15 10:26 JST)。同意した利用者に同意の時から適用する(規約第 14 条 2 項・ポリシー第 12 条 2 項)。
--     掲示の間の本文(docs/legal/posting)は改定後と同じ文にする(適用の日時の前に同意が記録されても、見せていない文への同意にならない)。
-- 写し(同じ値を書く所。照合は apps/mobile/src/auth/test/legal-versions.test.mjs の T-9 が見る):
--   packages/shared/constants/legal-versions.ts の LEGAL_REVISIONS.terms の 4 行目・LEGAL_REVISIONS.privacy の 8 行目・
--   docs/legal/terms.md と docs/legal/privacy.md(英語・posting も)の最終改定日・apps/web/src/app/_public/news.ts の from と notice。
-- お知らせの文(notice_ja・notice_en)は、30・33 本目と同じ日付の文の 1 段落だけ。日付は {date} と書き、
--   クライアントが agreement_state() の notice_effective_on(effective_at の日本標準時の暦日)で埋める。
--   2 行の配列は一字も違えない(照合は T-9 と pgTAP 28)。改定の中身は、news.ts の notice を持つ件の文を、改定のお知らせの枠に出す
--   (決定 2026-11-25 22:56 JST・harema#152 コメント 7164529219)。
-- 当てた後に適用の日を動かすときは、2 行の effective_at・revised_on を update する新しい migration 1 本と、写しの所の直し(docs/release-runbook.md)。
-- 公開済みの migration は書き換えない(新規 1 本。private.shop_fields_agreed は create or replace で置き直す)。

-- 改定の番号を書く所は、この関数の本体だけ(38 本目)。次の改定の行を足しても閉じないよう、本人の番号は「以上」で見る。
create or replace function private.shop_fields_agreed(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_agreements a
     where a.user_id = p_user_id
       and coalesce(a.agreed_terms_version, 0) >= 4
       and coalesce(a.agreed_privacy_version, 0) >= 8
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'terms' and r.version = 4 and r.effective_at <= now()
       )
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'privacy' and r.version = 8 and r.effective_at <= now()
       )
  )
$$;
revoke all on function private.shop_fields_agreed(text) from public, anon, authenticated, service_role;

-- 登録の途中で、同意の番号が空の人(iOS 1.0.1・記録の失敗)に、この改定の前の番号を入れる。
-- 適用の日時は当てる時刻より前なので、空のままだと complete_onboarding が、前の文を見てログインした人に規約 4・ポリシー 8 を書く。
-- 入れる番号は、この行を足す前に complete_onboarding が書いていた番号と同じ。この後にログインし直した人は agree_current() が今の番号に上げる。
update private.pending_registrations p
   set agreed_terms_version = 3, agreed_privacy_version = 7, version_agreed_at = p.created_at
 where p.agreed_terms_version is null and p.claimed_at is null;

insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 4, date '2026-12-29', timestamptz '2026-12-29 00:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']),
  ('privacy', 8, date '2026-12-29', timestamptz '2026-12-29 00:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']);

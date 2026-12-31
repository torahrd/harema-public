-- legal-revision-terms5-privacy9: 利用規約の 5 回目・プライバシーポリシーの 9 回目の改定の行を足し、取り込みの門をこの改定の番号と分ける(43 本目。harema#509)。
--   改定の中身: 一時リストのリンクを開いた人に、店の名前・ジャンル・場所を表示する。Google の番号の無い店も一時リストに入れられる。
--
-- 何を(1 本の中で行うので、改定の行だけが先に効く時間は無い):
--   1. private.place_import_ok() を置き直す。36 本目の定義から、番号だけをポリシー 10 に替える。
--      取り込みの門はポリシー 9 を見ていたので、替えないと、取り込みの説明の無いこの改定への同意で取り込みが開く。改定の行を足す文より前に置く。
--      取り込みの公開より先に、ほかの改定で番号 10 を使う時は、また上げる。
--   2. 登録の途中で同意の番号が空の人(private.pending_registrations。削除中の行を除く)に、この改定の前の番号(規約 4・ポリシー 8)を入れる(41 本目と同じ文)。
--   3. private.legal_revisions に ('terms', 5)・('privacy', 9) の 2 行を足す(同じ日時・notice 真・builtin_text 偽・同じお知らせの配列)。
-- 公開の順: 42 本目(列・関数・門)→ web の公開 → この migration。web の公開より先に当てない(見せていない文への同意になる)。
--   当てる時には適用の日時は過ぎているので、当てた瞬間に、一時リストの門(private.share_shops_agreed)・入口(shared_lists_shops_open())・改定のお知らせが一緒に開く。
--   前からの改定の門は「番号が N 以上」で見るので、この 2 行で変わらない。
-- 日付は、公開の日の直前の PR で、当てる日へ一緒に直す。所(照合は apps/mobile/src/auth/test/legal-versions.test.mjs と pgTAP 34):
--   下の 2 行・tests/34 の頭の \set・packages/shared/constants/legal-versions.ts・docs/legal の最終改定日・apps/web/src/app/_public/news.ts。
-- お知らせの文は、前の改定と同じく日付の文の 1 段落だけ(改定の中身は news.ts の件が、改定のお知らせの枠に出す)。2 行の配列は一字も違えない。
-- 公開済みの migration は書き換えない(新規 1 本。private.place_import_ok は create or replace で置き直す)。

create or replace function private.place_import_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_agreements a
     where a.user_id = (select auth.jwt() ->> 'sub')
       and coalesce(a.agreed_privacy_version, 0) >= 10
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'privacy' and r.version = 10 and r.effective_at <= now()
       )
  )
$$;
revoke all on function private.place_import_ok() from public, anon, authenticated, service_role;
comment on function private.place_import_ok() is
  '取り込みを使ってよい本人か。本人(JWT の sub)の user_agreements の agreed_privacy_version が 10 以上で、legal_revisions に (privacy, 10) の行が在り effective_at <= now() のときだけ真(ポリシー 9 は一時リストの改定で、取り込みの説明が無い)。EXECUTE は誰にも付けない(place_import_state と claim_place_import だけが呼ぶ)';

update private.pending_registrations p
   set agreed_terms_version = 4, agreed_privacy_version = 8, version_agreed_at = p.created_at
 where p.agreed_terms_version is null and p.claimed_at is null;

-- 日付は web の公開の日。当てる日が変われば直す。
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 5, date '2026-12-31', timestamptz '2026-12-31 00:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']),
  ('privacy', 9, date '2026-12-31', timestamptz '2026-12-31 00:00:00+09', true, false,
   array['利用規約とプライバシーポリシーを、{date} に改定しました。'],
   array['We updated the Terms of Use and the Privacy Policy on {date}.']);

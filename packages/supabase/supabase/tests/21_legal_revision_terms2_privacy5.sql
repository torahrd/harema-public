-- legal-revision-terms2-privacy5: 30 本目の migration が足す 2 行(規約 2・ポリシー 5)の本物の行と、その行で 25 本目の仕組みが動くこと。
-- 14・15・17・18 は 規約 2 以上・ポリシー 4 以上の行を消して自分の行を入れて検査する。19 は本物の 4 回目の行だけを見る(30 本目の行は消す)。
-- ここは消さず、30 本目の本物の 2 行を見る。本物の適用の日時(2026-12-15 13:00 JST)の前後どちらで走らせても同じになるよう、
-- 動作の検査は 2 行の適用の日時だけを now() からの相対に動かしてから見る(行の doc・version・文は本物のまま)。
-- R1 の「適用の日時」の 2 件(件名に 2026-12-15・2026-12-15T04:00:00Z を持つ物)だけは、適用の日時を動かす前の本物の値を見る
-- (適用の日時を変える時は、この 2 件の件名と値を、docs の日付を書く所(share-policy PLAN §8)と一緒に直す)。
-- 一時リストの門 private.share_ok()(29 本目)との照らし(G)は末尾に足した: 適用の日時の前(2 行を now() + 1 時間に動かした状態)でも、規約 2 とポリシー 5 の両方に同意した人は真・片方だけ(2,4)(1,5)・(1,4)は偽。
begin;
select plan(26);

-- 33 本目(規約 3・ポリシー 6)の本物の行は消して、30 本目の 2 行だけで見る(19 が 30 本目の行を消すのと同じ。33 本目は 24 が見る)。
delete from private.legal_revisions where (doc = 'terms' and version >= 3) or (doc = 'privacy' and version >= 6);

create function public.zz_claims(p_sub text, p_age interval default interval '1 minute')
returns text
language sql
as $f$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_sub,
    'role', 'authenticated',
    'iss', 'https://securetoken.google.com/demo-login-replace',
    'aud', 'demo-login-replace',
    'auth_time', extract(epoch from now() - p_age)::bigint
  )::text, true)
$f$;
grant execute on function public.zz_claims(text, interval) to public;

-- ===== R1: 本物の行 =====
select is((select count(*)::int from private.legal_revisions where doc = 'terms' and version = 2), 1, 'R1: (terms, 2) の行が 1 行');
select is((select count(*)::int from private.legal_revisions where doc = 'privacy' and version = 5), 1, 'R1: (privacy, 5) の行が 1 行');
select is(
  (select array_agg(doc || '|' || revised_on::text || '|' || (effective_at at time zone 'Asia/Tokyo')::text order by doc)
     from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  array['privacy|2026-12-15|2026-12-15 13:00:00', 'terms|2026-12-15|2026-12-15 13:00:00'],
  'R1: 最終改定日が 2026-12-15・適用の日時(日本標準時)が 2026-12-15 の 13 時');
select is(
  (select array_agg(effective_at order by doc)
     from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  array[timestamptz '2026-12-15 04:00:00+00', timestamptz '2026-12-15 04:00:00+00'],
  'R1: 適用は 2026-12-15T04:00:00Z(shared の LEGAL_REVISIONS と同じ瞬間)');
select is(
  (select count(distinct effective_at)::int
     from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  1, 'R1: 2 行の effective_at が等しい');
select is(
  (select array_agg(notice::text || '|' || builtin_text::text order by doc)
     from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  array['true|false', 'true|false'],
  'R1: 2 行とも notice 真・builtin_text 偽(旧いクライアントに文を出させない)');
select is(
  (select count(distinct (notice_ja, notice_en)::text)::int
     from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  1, 'R1: 2 行の文(notice_ja・notice_en)が等しい');
select is(
  (select array_agg(array_length(notice_ja, 1)::text || ':' || array_length(notice_en, 1)::text || ':' || (notice_ja[1] like '%{date}%' and notice_en[1] like '%{date}%')::text order by doc)
     from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  array['1:1:true', '1:1:true'],
  'R1: お知らせの文は日本語・英語とも 1 段落(日付の文だけ)で {date} を持つ(改定の中身は web の news.ts の枠)');
select is(
  (select count(*)::int from private.legal_revisions where builtin_text and ((doc = 'privacy' and version <= 3) or (doc = 'terms' and version = 1))),
  4, 'R1: 規約 1・ポリシー 1〜3 の行は builtin_text 真のまま(旧いクライアントが出す文は変わらない)');
select is(
  (select count(*)::int from private.legal_revisions),
  7, 'R1: 一覧は 7 行(規約 1・2・ポリシー 1〜5)');

-- ===== R2: 本物の 2 行で、25 本目の仕組みが動く(適用の日時を now() からの相対に動かす)=====
insert into public.profiles (id, username) values ('tp-a', 'tpa'), ('tp-b', 'tpb'), ('tp-c', 'tpc');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('tp-a', 1, 4, now()), ('tp-b', 1, 4, now()), ('tp-c', 1, 4, now());

-- (B') 適用の前(now() + 1 時間): 番号 (1,4) の人は agreed 真・notice_due 偽・lists_open 真(今の番号は規約 1・ポリシー 4 のまま)
update private.legal_revisions set effective_at = now() + interval '1 hour' where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5);
set local role authenticated;
select public.zz_claims('tp-a');
select is(
  (select agreed::text || notice_due::text || lists_open::text from public.agreement_state()),
  'truefalsetrue', 'R2(B''): 適用の前は、番号 (1,4) の人は agreed 真・notice_due 偽・lists_open 真');
set local role postgres;

-- (B) 適用の後(now() - 1 時間): 2 行の effective_at だけを動かす
update private.legal_revisions set effective_at = now() - interval '1 hour' where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5);
create temp table zz_row on commit drop as
  select notice_ja, notice_en, to_char(effective_at at time zone 'Asia/Tokyo', 'YYYY.MM.DD') as on_day
    from private.legal_revisions where doc = 'privacy' and version = 5;
grant select on zz_row to public;
set local role authenticated;
select public.zz_claims('tp-a');
select is(
  (select count(*)::int from public.agreement_state()), 1, 'R2(B): agreement_state は 1 行');
select is(
  (select agreed::text || notice_due::text || lists_open::text from public.agreement_state()),
  'falsetruetrue', 'R2(B): 適用の後は、番号 (1,4) の人は agreed 偽・notice_due 真・lists_open 真のまま');
select is(
  (select s.notice_effective_on = z.on_day from public.agreement_state() s, zz_row z),
  true, 'R2(B): notice_effective_on は動かした後の行の日本標準時の暦日');
select is(
  (select (s.notice_ja = z.notice_ja and s.notice_en = z.notice_en) from public.agreement_state() s, zz_row z),
  true, 'R2(B): 出る文(notice_ja・notice_en)は 2 行に共通の配列');
select is(
  (select (a.agreed, a.notice_due)::text from public.current_agreement() a),
  '(f,f)', 'R2(B): 旧い current_agreement は、番号 (1,4) の人に agreed 偽(今の番号は規約 2・ポリシー 5)・notice_due 偽(builtin_text 偽の 2 行は数えない)');
select public.zz_claims('tp-b');
select is(public.record_agreement(), 'recorded', 'R2(B): 旧い record_agreement は番号 (1,4) の人に recorded');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tp-b'),
  '(2,5)', 'R2(B): 旧い record_agreement は番号 (1,4) の人に (2,5) を書く');
set local role authenticated;
select public.zz_claims('tp-c');
select is(public.agree_current(), 'recorded', 'R2(B): agree_current は recorded');
select is(
  (select agreed::text || notice_due::text || lists_open::text from public.agreement_state()),
  'truefalsetrue', 'R2(B): 記録の後は agreed 真・notice_due 偽(お知らせは 2 回出ない)・lists_open 真');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tp-c'),
  '(2,5)', 'R2(B): agree_current は番号を (2,5) にする');

-- ===== G: 一時リストの門 private.share_ok() は適用の日時を見ない(適用の前でも、両方に同意した人は真)=====
-- 同意の記録は db push の直後から付くので、適用の日時の前に同意した人が門を通れる(web の公開の時から新しい文を出す理由)。
update private.legal_revisions set effective_at = now() + interval '1 hour' where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5);
select is(
  (select bool_and(effective_at > now()) from private.legal_revisions where (doc = 'terms' and version = 2) or (doc = 'privacy' and version = 5)),
  true, 'G: 2 行の適用の日時は未来(適用の前)');
insert into public.profiles (id, username) values ('tg-25', 'tg25'), ('tg-24', 'tg24'), ('tg-15', 'tg15'), ('tg-14', 'tg14');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('tg-25', 2, 5, now()), ('tg-24', 2, 4, now()), ('tg-15', 1, 5, now()), ('tg-14', 1, 4, now());
set local role authenticated;
select public.zz_claims('tg-25');
select is(private.share_ok(), true, 'G: 適用の前でも、規約 2・ポリシー 5 の両方に同意した人(2,5)は share_ok が真');
select public.zz_claims('tg-24');
select is(private.share_ok(), false, 'G: 規約だけ同意した人(2,4)は share_ok が偽');
select public.zz_claims('tg-15');
select is(private.share_ok(), false, 'G: ポリシーだけ同意した人(1,5)は share_ok が偽');
select public.zz_claims('tg-14');
select is(private.share_ok(), false, 'G: どちらも新しい番号でない人(1,4)は share_ok が偽');
set local role postgres;

select * from finish();
rollback;

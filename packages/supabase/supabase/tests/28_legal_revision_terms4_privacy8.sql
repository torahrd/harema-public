-- legal-revision-terms4-privacy8: 41 本目の migration(20261231000004)が足す 2 行(規約 4・ポリシー 8)の本物の行と、その行で 25 本目の仕組みが動き、今までの機能の門が閉じないこと。
-- 同じ migration が置き直す店の名前などの保存の門(private.shop_fields_agreed)は 32 が見る。
-- 24・26 は 41 本目の行を消して前の改定だけを見る。ここは消さず、41 本目の本物の 2 行を見る。本物の適用の日時(2026-12-29 00:00 JST)の前後どちらで
-- 走らせても同じになるよう、動作の検査は行の適用の日時だけを now() からの相対に動かしてから見る(行の doc・version・文は本物のまま)。
-- V-1 の「適用の日時」の 2 件(件名に 2026-12-29・2026-12-28T15:00:00Z を持つ物)だけは、適用の日時を動かす前の本物の値を見る
-- (適用の日時を変える時は、この 2 件の件名と値を、migration・legal-versions.ts・docs の最終改定日・news.ts と一緒に直す)。
begin;
select plan(32);

-- 後の改定(規約 5 以上・ポリシー 9 以上)の行は消して、41 本目までの行で見る(24・26 の形)。
delete from private.legal_revisions where (doc = 'terms' and version >= 5) or (doc = 'privacy' and version >= 9);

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

-- ===== V-1: 本物の行 =====
select is((select count(*)::int from private.legal_revisions where doc = 'terms' and version = 4), 1, 'V-1: (terms, 4) の行が 1 行');
select is((select count(*)::int from private.legal_revisions where doc = 'privacy' and version = 8), 1, 'V-1: (privacy, 8) の行が 1 行');
select is(
  (select array_agg(doc || '|' || revised_on::text || '|' || (effective_at at time zone 'Asia/Tokyo')::text order by doc)
     from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  array['privacy|2026-12-29|2026-12-29 00:00:00', 'terms|2026-12-29|2026-12-29 00:00:00'],
  'V-1: 最終改定日が 2026-12-29・適用の日時(日本標準時)が 2026-12-29 の 0 時');
select is(
  (select array_agg(effective_at order by doc) from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  array[timestamptz '2026-12-28 15:00:00+00', timestamptz '2026-12-28 15:00:00+00'],
  'V-1: 適用は 2026-12-28T15:00:00Z(shared の LEGAL_REVISIONS と同じ瞬間)');
select is(
  (select array_agg(notice::text || '|' || builtin_text::text order by doc) from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  array['true|false', 'true|false'],
  'V-1: 2 行とも notice 真・builtin_text 偽(旧いクライアントに文を出させない)');
select is(
  (select count(distinct (notice_ja, notice_en)::text)::int from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  1, 'V-1: 2 行の文(notice_ja・notice_en)が等しい');
select is(
  (select array_agg(array_length(notice_ja, 1)::text || ':' || array_length(notice_en, 1)::text || ':' || (notice_ja[1] like '%{date}%' and notice_en[1] like '%{date}%')::text order by doc)
     from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  array['1:1:true', '1:1:true'],
  'V-1: お知らせの文は日本語・英語とも 1 段落(日付の文だけ)で {date} を持つ');
select is((select count(*)::int from private.legal_revisions), 12, 'V-1: 一覧は 12 行(規約 1〜4・ポリシー 1〜8)');

-- ===== V-2: 本物の 2 行で、25 本目の仕組みが動く(適用の日時を now() からの相対に動かす)=====
-- 前の改定の行は適用済みにしておく(本物の適用の日時は過ぎているが、走らせる日に依らないようにする)。
update private.legal_revisions set effective_at = now() - interval '2 hours'
 where (doc = 'terms' and version in (2, 3)) or (doc = 'privacy' and version in (4, 5, 6, 7));
insert into public.profiles (id, username) values ('tv-a', 'tva'), ('tv-b', 'tvb'), ('tv-c', 'tvc');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('tv-a', 3, 7, now()), ('tv-b', 3, 7, now()), ('tv-c', 3, 7, now());

-- 適用の前(now() + 1 時間): 番号 (3,7) の人は agreed 真・notice_due 偽
update private.legal_revisions set effective_at = now() + interval '1 hour' where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8);
set local role authenticated;
select public.zz_claims('tv-a');
select is(
  (select agreed::text || notice_due::text from public.agreement_state()),
  'truefalse', 'V-2: 適用の前は、番号 (3,7) の人は agreed 真・notice_due 偽');
set local role postgres;

-- 適用の後(now() - 1 時間)
update private.legal_revisions set effective_at = now() - interval '1 hour' where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8);
create temp table zz_row on commit drop as
  select notice_ja, notice_en, to_char(effective_at at time zone 'Asia/Tokyo', 'YYYY.MM.DD') as on_day
    from private.legal_revisions where doc = 'privacy' and version = 8;
grant select on zz_row to public;
set local role authenticated;
select public.zz_claims('tv-a');
select is(
  (select agreed::text || notice_due::text || notice_doc || notice_version::text from public.agreement_state()),
  'falsetrueprivacy8', 'V-2: 適用の後は、番号 (3,7) の人は agreed 偽・notice_due 真・お知らせは (privacy, 8)');
select is(
  (select s.notice_effective_on = z.on_day and s.notice_ja = z.notice_ja and s.notice_en = z.notice_en from public.agreement_state() s, zz_row z),
  true, 'V-2: 出る文は 2 行に共通の配列・日付は行の日本標準時の暦日');

-- ===== V-3: 機能の門は、41 本目の行で閉じない(同意の前も、規約 3・ポリシー 7 の同意で使える)=====
select is((select lists_open from public.agreement_state()), true, 'V-3: 同意の前も lists_open 真(リストの画面の部品が出る)');
select is(private.lists_ok(), true, 'V-3: 同意の前もリストの門(lists_ok)が真');
select is(private.share_ok(), true, 'V-3: 同意の前も一時リストの門(share_ok)が真');
select is(private.share_search_ok(), true, 'V-3: 同意の前も保存していない店の門(share_search_ok)が真');
select is(private.pin_color_ok(), true, 'V-3: 同意の前もピンの色の門(pin_color_ok)が真');
select is((select pin_open from public.pin_settings_state()), true, 'V-3: 同意の前も pin_open 真');

-- ===== V-4: 同意の後 =====
select is(public.agree_current(), 'recorded', 'V-4: agree_current は recorded');
select is(
  (select agreed::text || notice_due::text || lists_open::text from public.agreement_state()),
  'truefalsetrue', 'V-4: 記録の後は agreed 真・notice_due 偽(お知らせは 2 回出ない)・lists_open 真');
select is(private.lists_ok(), true, 'V-4: 同意の後もリストの門が真');
select is((select pin_open from public.pin_settings_state()), true, 'V-4: 同意の後も pin_open 真');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tv-a'),
  '(4,8)', 'V-4: agree_current は番号を (4,8) にする');

-- ===== V-5: 旧いクライアントの口 =====
set local role authenticated;
select public.zz_claims('tv-b');
select is(
  (select (a.agreed, a.notice_due)::text from public.current_agreement() a),
  '(f,f)', 'V-5: 旧い current_agreement は、番号 (3,7) の人に agreed 偽・notice_due 偽(builtin_text 偽の行は数えない)');
select public.zz_claims('tv-c');
select is(public.record_agreement(), 'recorded', 'V-5: 旧い record_agreement は recorded');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tv-c'),
  '(4,8)', 'V-5: 旧い record_agreement は番号 (3,7) の人に (4,8) を書く');
select is(
  (select bool_and(effective_at < now()) from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  true, 'V-5: 前提: 41 本目の 2 行は適用の後に動かしてある');

-- ===== V-6: 登録の途中で番号が空の人は、改定の前の番号で登録される(見せていない改定に同意した人にならない)=====
-- 41 本目の行は適用の後(1 時間前)、ログインは 1 分前。
insert into private.pending_registrations (sub, claimed_at) values ('tv-ref', null), ('tv-pend', null), ('tv-claimed', now());
insert into private.pending_registrations (sub, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('tv-num', 2, 5, now() - interval '3 hours');

-- 比べ: 番号を入れない同じ形の人は、改定後の番号で登録される
set local role authenticated;
select public.zz_claims('tv-ref');
select public.complete_onboarding('tvref');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tv-ref'),
  '(4,8)', 'V-6: 比べ: update を流さないと、番号の空の人は (4,8) で登録される');

-- 41 本目の migration が 2 行を足す直前に流す文と同じ物(migration を直す時は、ここも一緒に直す)
update private.pending_registrations p
   set agreed_terms_version = 3, agreed_privacy_version = 7, version_agreed_at = p.created_at
 where p.agreed_terms_version is null and p.claimed_at is null;

select is(
  (select num_nulls(agreed_terms_version, agreed_privacy_version, version_agreed_at) from private.pending_registrations where sub = 'tv-claimed'),
  3, 'V-6: 削除中の印(claimed_at)の在る行には番号が入らない');
select is(
  (select (agreed_terms_version, agreed_privacy_version, version_agreed_at = now() - interval '3 hours')::text from private.pending_registrations where sub = 'tv-num'),
  '(2,5,t)', 'V-6: 既に番号の在る行は変わらない');
set local role authenticated;
select public.zz_claims('tv-pend');
select public.complete_onboarding('tvpend');
select is(
  (select agreed::text || notice_due::text from public.agreement_state()),
  'falsetrue', 'V-6: 登録の後は agreed 偽・notice_due 真(お知らせが出る)');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tv-pend'),
  '(3,7)', 'V-6: 番号の空だった人は (3,7) で登録される');
select is(private.shop_fields_agreed('tv-pend'), false, 'V-6: 店の名前などの保存の門は閉じている');

select * from finish();
rollback;

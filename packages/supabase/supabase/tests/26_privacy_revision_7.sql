-- privacy-revision-7: 35 本目の migration が足す行(ポリシー 7)の本物の行と、その行で 25 本目の仕組みとピンの色の門が動くこと。
-- 25 は 35 本目の行を消して自分で行を足して見る。ここは消さず、35 本目の本物の行を見る。本物の適用の日時(2026-12-22 00:00 JST)の前後どちらで
-- 走らせても同じになるよう、動作の検査は行の適用の日時だけを now() からの相対に動かしてから見る(行の doc・version・文は本物のまま)。
-- U-11 の「適用の日時」の 2 件(件名に 2026-12-22・2026-12-21T15:00:00Z を持つ物)だけは、適用の日時を動かす前の本物の値を見る
-- (適用の日時を変える時は、この 2 件の件名と値を、migration・legal-versions.ts・docs の最終改定日・news.ts と一緒に直す)。
begin;
select plan(16);

-- 後の改定(ポリシー 8 以上・規約 4 以上)の行は消して、35 本目までの行で見る(24 の形)。
delete from private.legal_revisions where (doc = 'terms' and version >= 4) or (doc = 'privacy' and version >= 8);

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

-- ===== U-11: 本物の行 =====
select is((select count(*)::int from private.legal_revisions where doc = 'privacy' and version = 7), 1, 'U-11: (privacy, 7) の行が 1 行');
select is(
  (select revised_on::text || '|' || (effective_at at time zone 'Asia/Tokyo')::text
     from private.legal_revisions where doc = 'privacy' and version = 7),
  '2026-12-22|2026-12-22 00:00:00',
  'U-11: 最終改定日が 2026-12-22・適用の日時(日本標準時)が 2026-12-22 の 0 時');
select is(
  (select effective_at from private.legal_revisions where doc = 'privacy' and version = 7),
  timestamptz '2026-12-21 15:00:00+00',
  'U-11: 適用は 2026-12-21T15:00:00Z(shared の LEGAL_REVISIONS と同じ瞬間)');
select is(
  (select notice::text || '|' || builtin_text::text from private.legal_revisions where doc = 'privacy' and version = 7),
  'true|false', 'U-11: notice 真・builtin_text 偽(旧いクライアントに文を出させない)');
select is(
  (select notice_ja from private.legal_revisions where doc = 'privacy' and version = 7),
  array['プライバシーポリシーを、{date} に改定しました。'], 'U-11: 日本語のお知らせの文は日付の文の 1 段落');
select is(
  (select notice_en from private.legal_revisions where doc = 'privacy' and version = 7),
  array['We updated the Privacy Policy on {date}.'], 'U-11: 英語のお知らせの文は日付の文の 1 段落');
select is(
  (select count(*)::int from private.legal_revisions),
  10, 'U-11: 一覧は 10 行(規約 1〜3・ポリシー 1〜7)。規約は改定しない');

-- ===== U-12: 本物の行で、25 本目の仕組みとピンの色の門が動く(適用の日時を now() からの相対に動かす)=====
-- 前の改定の行(規約 3・ポリシー 6 まで)は適用済みにしておく(走らせる日に依らないようにする)。
update private.legal_revisions set effective_at = now() - interval '2 hours' where (doc = 'terms' and version <= 3) or (doc = 'privacy' and version <= 6);
insert into public.profiles (id, username) values ('tp-a', 'tpa'), ('tp-b', 'tpb');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('tp-a', 3, 6, now()), ('tp-b', 3, 6, now());

-- 適用の前(now() + 1 時間): 番号 (3,6) の人は notice_due 偽・pin_open 偽
update private.legal_revisions set effective_at = now() + interval '1 hour' where doc = 'privacy' and version = 7;
set local role authenticated;
select public.zz_claims('tp-a');
select is(
  (select agreed::text || notice_due::text from public.agreement_state()),
  'truefalse', 'U-12: 適用の前は、番号 (3,6) の人は agreed 真・notice_due 偽');
select is(
  (select pin_open from public.pin_settings_state()),
  false, 'U-12: 適用の前は pin_open 偽');
set local role postgres;

-- 適用の後(now() - 1 時間): 行の effective_at だけを動かす(24 の形。CI は 0 時の前にも走るので本物の日時のままでは落ちる)
update private.legal_revisions set effective_at = now() - interval '1 hour' where doc = 'privacy' and version = 7;
set local role authenticated;
select public.zz_claims('tp-a');
select is(
  (select agreed::text || notice_due::text || notice_doc || notice_version::text from public.agreement_state()),
  'falsetrueprivacy7', 'U-12: 適用の後は、番号 (3,6) の人は agreed 偽・notice_due 真・お知らせは (privacy, 7)');
select is(
  (select (pin_open, want_to_go_color, visit_again_color, list_mode)::text from public.pin_settings_state()),
  '(f,,,icon)', 'U-12: 同意の前は pin_open 偽・色 2 つ null・icon(既定だけを返す)');
select is(public.agree_current(), 'recorded', 'U-12: agree_current は recorded');
select is(
  (select agreed::text || notice_due::text from public.agreement_state()),
  'truefalse', 'U-12: 記録の後は agreed 真・notice_due 偽(お知らせは 2 回出ない)');
select is(
  (select (pin_open, want_to_go_color, visit_again_color, list_mode)::text from public.pin_settings_state()),
  '(t,,,icon)', 'U-12: 同意の後は pin_open 真(行が無いので色は null・icon)');
set local role postgres;
select is(
  (select (agreed_terms_version, agreed_privacy_version)::text from public.user_agreements where user_id = 'tp-a'),
  '(3,7)', 'U-12: agree_current は番号を (3,7) にする(規約は 3 のまま)');

-- ===== U-13: current_agreement()(iOS 2.0.0)は builtin_text 偽の 7 を数えない =====
set local role authenticated;
select public.zz_claims('tp-b');
select is(
  (select (a.agreed, a.notice_due)::text from public.current_agreement() a),
  '(f,f)', 'U-13: 旧い current_agreement は、番号 (3,6) の人に agreed 偽(今の番号はポリシー 7)・notice_due 偽(builtin_text 偽の行は数えない)');
set local role postgres;

select * from finish();
rollback;

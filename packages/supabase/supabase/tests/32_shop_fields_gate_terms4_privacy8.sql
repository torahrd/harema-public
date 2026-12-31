-- shop-fields-gate-terms4-privacy8(41 本目。harema#454): 店の名前などの保存の門が、本物の改定の行(規約 4・ポリシー 8)より先に開かないこと。
-- 門の仕組みの全部(人ごとの真偽・列ごとの書き込み)は 29 が仮の行で見る。ここは 41 本目の本物の 2 行と、41 本目が置き直した番号で見る。
-- 本物の適用の日時の前後どちらで走らせても同じになるよう、行の適用の日時だけを now() からの相対に動かしてから見る(28 の形)。
begin;
select plan(32);

-- 後の改定(規約 5 以上・ポリシー 9 以上)の行は消して、41 本目までの行で見る(28 の形)。前の改定の行は適用済みにする。
delete from private.legal_revisions where (doc = 'terms' and version >= 5) or (doc = 'privacy' and version >= 9);
update private.legal_revisions set effective_at = now() - interval '2 hours' where (doc = 'terms' and version < 4) or (doc = 'privacy' and version < 8);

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
-- その人のログインで見た 2 つの門(shop_fields_ok/shop_fields_open)
create function public.zz_gates(p_sub text)
returns text
language plpgsql
as $f$
begin
  perform public.zz_claims(p_sub);
  return private.shop_fields_ok()::text || '/' || public.shop_fields_open()::text;
end;
$f$;
-- その人のログインで文を 1 つ流して結果を文字で返し、必ず元に戻す。通れば「ok <行の数>」、誤りなら SQLSTATE(29 の zz_try の形)。
create function public.zz_try(p_sub text, p_sql text)
returns text
language plpgsql
as $f$
declare
  v_n integer;
begin
  perform public.zz_claims(p_sub);
  execute p_sql;
  get diagnostics v_n = row_count;
  raise exception using errcode = 'ZZ000', message = 'ok ' || v_n;
exception when others then
  return case when sqlstate = 'ZZ000' then sqlerrm else sqlstate end;
end;
$f$;
grant execute on function public.zz_claims(text, interval), public.zz_gates(text), public.zz_try(text, text) to authenticated;
-- 41 本目の 2 行の適用の日時を動かす(postgres で呼ぶ)
create function public.zz_effective(p_terms timestamptz, p_privacy timestamptz) returns void language sql
as $f$
  update private.legal_revisions set effective_at = case doc when 'terms' then p_terms else p_privacy end
   where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)
$f$;

-- 利用者: sg-<同意した規約><同意したポリシー>
insert into public.profiles (id, username) select 'sg-' || c, 'sg' || c from unnest(array['37', '47', '38', '48', '59', 'agree']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('sg-37', 3, 7, now()), ('sg-47', 4, 7, now()), ('sg-38', 3, 8, now()), ('sg-48', 4, 8, now()), ('sg-59', 5, 9, now()), ('sg-agree', 3, 7, now());
insert into public.places (id, google_place_id)
values ('b8000000-0000-0000-0000-000000000001', 'zz-gate-1'), ('b8000000-0000-0000-0000-000000000002', 'zz-gate-2');
insert into public.saved_places (user_id, place_id, status)
select u, 'b8000000-0000-0000-0000-000000000001', 'want_to_go' from unnest(array['sg-37', 'sg-48']) u;

-- ===== G-1: 同意した番号ごとの真偽(2 行とも適用済み)=====
select is(
  (select count(*)::int from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8)),
  2, 'G-1: 前提: 41 本目の本物の 2 行が在る');
select public.zz_effective(now() - interval '1 hour', now() - interval '1 hour');
set local role authenticated;
select is(public.zz_gates(v.u), v.expected, 'G-1: ' || v.name)
from (values
  ('sg-37', 'false/false', '番号 (3,7) の人は偽'),
  ('sg-47', 'false/false', '番号 (4,7) の人は偽(ポリシーが足りない)'),
  ('sg-38', 'false/false', '番号 (3,8) の人は偽(規約が足りない)'),
  ('sg-48', 'true/true', '番号 (4,8) の人は真'),
  ('sg-59', 'true/true', '番号 (5,9) の人は真(次の改定に同意した人にも閉じない)')
) v(u, expected, name);

-- ===== G-2: 適用の日時の前(番号 (4,8) の人)=====
set local role postgres;
select public.zz_effective(now() + interval '1 hour', now() + interval '1 hour');
set local role authenticated;
select is(public.zz_gates('sg-48'), 'false/false', 'G-2: 2 行とも 1 時間先なら偽');
set local role postgres;
select public.zz_effective(now() + interval '1 hour', now() - interval '1 hour');
set local role authenticated;
select is(public.zz_gates('sg-48'), 'false/false', 'G-2: 規約だけ 1 時間先なら偽');
set local role postgres;
select public.zz_effective(now() - interval '1 hour', now() + interval '1 hour');
set local role authenticated;
select is(public.zz_gates('sg-48'), 'false/false', 'G-2: ポリシーだけ 1 時間先なら偽');
set local role postgres;
select public.zz_effective(now() - interval '1 hour', now() - interval '1 hour');
set local role authenticated;
select is(public.zz_gates('sg-48'), 'true/true', 'G-2: 2 行とも過去なら真');

-- ===== G-4: 門が偽の人は、店の名前の在る行と place_id の無い行を書けない。今までの形(place_id だけ)は通る =====
select is(public.zz_try(v.u, w.q), case when v.open or w.old_shape then 'ok 1' else '42501' end, 'G-4: 番号 ' || v.name || ' の人: ' || w.name || case when v.open or w.old_shape then 'は通る' else 'は 42501' end)
from (values ('sg-37', '(3,7)', false), ('sg-48', '(4,8)', true)) v(u, name, open)
cross join (values
  (1, $$insert into public.saved_places (user_id, place_id, status, shop_name) values ((select auth.jwt() ->> 'sub'), 'b8000000-0000-0000-0000-000000000002', 'want_to_go', '店')$$, '店の名前の在る行の insert', false),
  (2, $$insert into public.saved_places (user_id, status, shop_name) values ((select auth.jwt() ->> 'sub'), 'want_to_go', '店')$$, 'place_id の無い行の insert', false),
  (3, $$update public.saved_places set shop_name = '店' where user_id = (select auth.jwt() ->> 'sub')$$, '店の名前を足す update', false),
  (4, $$update public.saved_places set shop_name = '店', place_id = null where user_id = (select auth.jwt() ->> 'sub')$$, 'place_id を無くす update', false),
  (5, $$insert into public.saved_places (user_id, place_id, status, memo) values ((select auth.jwt() ->> 'sub'), 'b8000000-0000-0000-0000-000000000002', 'want_to_go', 'メモ')$$, '今までの形の insert', true),
  (6, $$update public.saved_places set status = 'visit_again', memo = 'メモ' where user_id = (select auth.jwt() ->> 'sub')$$, '今までの形の update', true)
) w(n, q, name, old_shape)
order by v.u, w.n;

-- ===== G-5: 同意した直後に開く =====
select is(public.zz_gates('sg-agree'), 'false/false', 'G-5: 番号 (3,7) の人は、同意の前は偽');
select is(public.agree_current(), 'recorded', 'G-5: agree_current は recorded');
select is(public.zz_gates('sg-agree'), 'true/true', 'G-5: 同意の直後に真');

-- ===== G-6: 取り込みの門は、この改定への同意では開かない =====
set local role postgres;
select public.zz_claims('sg-48');
select is(private.place_import_ok(), false, 'G-6: 番号 (4,8) の人の取り込みの門は偽');
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
values ('privacy', 10, current_date, now() - interval '1 minute', true, false, array['仮'], array['tmp']);
select is(private.place_import_ok(), false, 'G-6: 取り込みの改定の行(ポリシー 10)が適用済みでも、番号 (4,8) の人の取り込みの門は偽');
delete from private.legal_revisions where doc = 'privacy' and version = 10;

-- ===== G-7: 置き直した関数の権限と設定 =====
select is(
  (select p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'private.shop_fields_agreed(text)'::regprocedure),
  'true|search_path=""', 'G-7: shop_fields_agreed は SECURITY DEFINER で search_path が空');
select is(
  (select coalesce(string_agg(case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end, ','), '-')
     from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
    where p.oid = 'private.shop_fields_agreed(text)'::regprocedure and a.grantee <> p.proowner),
  '-', 'G-7: shop_fields_agreed の EXECUTE は、持ち主のほかに誰にも無い(PUBLIC・anon・authenticated・service_role)');

-- ===== G-3: 改定の行が無い(DB の 1 段目だけを当てた状態)。番号 (4,8) を直に入れた人 =====
delete from private.legal_revisions where (doc = 'terms' and version = 4) or (doc = 'privacy' and version = 8);
set local role authenticated;
select is(public.zz_gates('sg-48'), 'false/false', 'G-3: 2 行が無い間は、番号 (4,8) の人も偽');
select is(public.zz_try('sg-48', $$insert into public.saved_places (user_id, status, shop_name) values ('sg-48', 'want_to_go', '店')$$),
  '42501', 'G-3: 2 行が無い間は、番号 (4,8) の人も place_id の無い行を書けない');
select is(public.zz_try('sg-48', $$insert into public.saved_places (user_id, place_id, status) values ('sg-48', 'b8000000-0000-0000-0000-000000000002', 'want_to_go')$$),
  'ok 1', 'G-3: 2 行が無い間も、今までの形の保存は通る');

select * from finish();
rollback;

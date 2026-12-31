-- place-import(36 本目): 取り込みの件数の上限(P-1)・日の区切り(P-2)・門(P-3)・権限と退会と掃除(P-4)・保存済みの行を変えない(P-6)・
-- 同意の直後に、取り込みが使う道でリスト・一時リストにも書ける(P-7)・確かめた店の保存と追加(D-1〜D-5・D-7・D-8)。
-- 同時の要求(P-5・D-6)は 1 つの接続では見られないので、ここには無い(tools/db-local の上で、P-5 は 24 本・D-6 は 3 本を 20 回流して確かめる)。
-- 上限の数は下の 4 つの \set だけに書く。migration の定数を替えたら、ここも同じ値にする。
\set user_day 15
\set all_day 30
\set user_total 100
\set all_total 600
begin;
select plan(177);

-- 取り込みの門の番号は、43 本目(harema#509)でポリシー 9 から 10 に置き直した。
-- 本物の改定の行(ポリシー 10 以上)が後で足されても、同じ行で見る。
delete from private.legal_revisions where doc = 'privacy' and version >= 10;
-- ポリシー 8(harema#451)と 9(harema#509)は取り込みの改定ではない。適用済みで在っても、取り込みの門は開かない。本物の行が在れば、適用の日時だけを替える。
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
select 'privacy', v, current_date, now() - interval '1 day', true, false, array['仮'], array['tmp'] from unnest(array[8, 9]) v
on conflict (doc, version) do update set effective_at = excluded.effective_at;
-- 合計は saved_places の全行を数えるので、seed の行を外して数を決める。
delete from public.saved_places;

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
-- 件数を取った結果を 1 つの文にする(granted|reason)。
create function public.zz_claim(p_count integer)
returns text
language sql
as $f$ select c.granted::text || '|' || coalesce(c.reason, 'null') from public.claim_place_import(p_count) c $f$;
grant execute on function public.zz_claim(integer) to public;
-- 残りの 4 つを 1 つの文にする(本人の 1 日,全員の 1 日,本人の合計,全員の合計)。
create function public.zz_left()
returns text
language sql
as $f$ select concat_ws(',', s.user_day_left, s.all_day_left, s.user_total_left, s.all_total_left) from public.place_import_state() s $f$;
grant execute on function public.zz_left() to public;
-- p_sub に、架空の店 p_from〜p_to を保存させる。
create function public.zz_save(p_sub text, p_from integer, p_to integer)
returns void
language sql
as $f$
  insert into public.saved_places (user_id, place_id, status)
  select p_sub, p.id, 'want_to_go' from public.places p
   where p.google_place_id in (select 'zz-import-' || n from generate_series(p_from, p_to) n)
$f$;
insert into public.places (google_place_id) select 'zz-import-' || n from generate_series(1, 700) n;

insert into public.profiles (id, username)
select 'pi-' || c, 'pi' || c from unnest(array['a', 'b', 'c', 'd', 'e', 'f', 'old', 'eight', 'nine', 'none']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
select 'pi-' || c, 3, 10, now() from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('pi-old', 3, 7, now()), ('pi-eight', 3, 8, now()), ('pi-nine', 5, 9, now());

-- ===== P-3: 門 =====
-- 行が無い
set local role authenticated;
select public.zz_claims('pi-a');
select is(
  (select import_open::text || '|' || public.zz_left() from public.place_import_state()),
  'false|0,0,0,0', 'P-3: (privacy, 10) の行が無い間は、番号 10 の人にも閉じる(偽・4 つとも 0)');
select is((select count(*)::int from public.place_import_state()), 1, 'P-3: 閉じていても必ず 1 行');
select throws_ok($$select * from public.claim_place_import(1)$$, '42501', 'place_import_closed', 'P-3: 行が無い間は claim が 42501');
set local role postgres;

insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
values ('privacy', 10, current_date, now() + interval '1 microsecond', true, false, array['仮'], array['tmp']);
-- 適用の直前(1 マイクロ秒前)
set local role authenticated;
select is((select import_open from public.place_import_state()), false, 'P-3: 適用の 1 マイクロ秒前は閉じる');
select throws_ok($$select * from public.claim_place_import(1)$$, '42501', 'place_import_closed', 'P-3: 適用の前は claim が 42501');
set local role postgres;
-- 適用の瞬間
update private.legal_revisions set effective_at = now() where doc = 'privacy' and version = 10;
set local role authenticated;
select is(
  (select import_open::text || '|' || public.zz_left() from public.place_import_state()),
  format('true|%s,%s,%s,%s', :user_day, :user_day, :user_total, :user_total),
  'P-3: 適用の瞬間に開き、残りは 1 人の上限(全員の 2 つも、1 人の上限で頭を切って返す)');
-- 番号 7・番号 8・同意の行が無い人
select public.zz_claims('pi-old');
select is((select import_open from public.place_import_state()), false, 'P-3: 番号 7 の人には閉じる');
select throws_ok($$select * from public.claim_place_import(1)$$, '42501', 'place_import_closed', 'P-3: 番号 7 の人の claim は 42501');
select public.zz_claims('pi-eight');
select is((select import_open from public.place_import_state()), false, 'P-3: (privacy, 8) が適用済みで、番号 8 に同意した人にも閉じる');
select public.zz_claims('pi-nine');
select is((select import_open from public.place_import_state()), false, 'P-3: ポリシー 9 では取り込みは閉じたまま((privacy, 9) が適用済みで、番号 9 に同意した人)');
select throws_ok($$select * from public.claim_place_import(1)$$, '42501', 'place_import_closed', 'P-3: 番号 9 の人の claim は 42501');
select public.zz_claims('pi-none');
select is((select import_open from public.place_import_state()), false, 'P-3: 同意の行が無い人には閉じる');
select throws_ok($$select * from public.claim_place_import(1)$$, '42501', 'place_import_closed', 'P-3: 同意の行が無い人の claim は 42501');
-- 失効・期限切れのログイン
select public.zz_claims('pi-a', interval '31 days');
select throws_ok($$select * from public.place_import_state()$$, 'P0001', 'not authenticated', 'P-3: 30 日を過ぎたログインは state を断る');
select throws_ok($$select * from public.claim_place_import(1)$$, 'P0001', 'not authenticated', 'P-3: 30 日を過ぎたログインは claim を断る');
set local role postgres;
insert into private.user_revocations (sub, not_before) values ('pi-a', now());
set local role authenticated;
select public.zz_claims('pi-a');
select throws_ok($$select * from public.place_import_state()$$, 'P0001', 'not authenticated', 'P-3: 失効したログインは state を断る');
select throws_ok($$select * from public.claim_place_import(1)$$, 'P0001', 'not authenticated', 'P-3: 失効したログインは claim を断る');
set local role postgres;
delete from private.user_revocations where sub = 'pi-a';
select is((select count(*)::int from private.place_import_usage), 0, 'P-3: 断った claim は件数を足さない(利用者ごと)');
select is((select count(*)::int from private.place_import_totals), 0, 'P-3: 断った claim は件数を足さない(全員)');

-- ===== P-1: 上限 =====
set local role authenticated;
select public.zz_claims('pi-a');
select throws_ok($$select * from public.claim_place_import(0)$$, '22023', null, 'P-1: 0 は断る');
select throws_ok($$select * from public.claim_place_import(16)$$, '22023', null, 'P-1: 16 は断る');
select throws_ok($$select * from public.claim_place_import(null)$$, '22023', null, 'P-1: null は断る');
-- 1 人 1 日(15)
select is(public.zz_claim(10), '10|null', 'P-1: 全部取れた時の reason は null');
select is(public.zz_claim(4), '4|null', 'P-1: 2 回目も全部取れる(計 14)');
select is(public.zz_claim(5), '1|user_day', 'P-1: 1 人 1 日の残り 1 に 5 を求めて granted 1・reason は user_day');
select is(public.zz_claim(1), '0|user_day', 'P-1: 1 人 1 日の残り 0 は granted 0・user_day');
select is(
  public.zz_left(),
  format('0,%s,%s,%s', :user_day, :user_total, :user_total), 'P-1: state の本人の 1 日の残りだけが 0(全員の残り 15 と合計の残りは変わらない)');
-- 全員 1 日(30)
select public.zz_claims('pi-b');
select is(public.zz_claim(10), '10|null', 'P-1: 別の人はまだ取れる(全員 25)');
select public.zz_claims('pi-c');
select is(public.zz_left(), format('%s,5,%s,%s', :user_day, :user_total, :user_total),
  'P-1: 全員が 25 件使った日の、1 件も使っていない人の残りは、本人 15・全員 5(別々に返す)');
select is(public.zz_claim(4), '4|null', 'P-1: 全員 29');
select is(public.zz_claim(5), '1|all_day', 'P-1: 全員 1 日の残り 1 に 5 を求めて granted 1・all_day');
select is(public.zz_claim(1), '0|all_day', 'P-1: 全員 1 日の残り 0 は granted 0・all_day');
select public.zz_claims('pi-a');
select is(public.zz_claim(1), '0|user_day', 'P-1: 1 人 1 日と全員 1 日が両方 0 なら user_day');
set local role postgres;
select is(
  (select array_agg(user_id || ':' || saves order by user_id) from private.place_import_usage),
  array['pi-a:15', 'pi-b:10', 'pi-c:5'], 'P-1: 利用者ごとの台帳は取れた数だけ');
select is((select sum(saves)::int from private.place_import_totals), :all_day, 'P-1: 全員の台帳の合計は 30');

-- 1 回に 15 まで
delete from private.place_import_usage;
delete from private.place_import_totals;
set local role authenticated;
select public.zz_claims('pi-a');
select is(public.zz_claim(:user_day), :user_day || '|null', 'P-1: 1 回に 15 件まで取れる(1 人 1 日の上限と同じ)');
set local role postgres;

-- 1 人の合計(100。手で保存した店も数える)
delete from private.place_import_usage;
delete from private.place_import_totals;
select public.zz_save('pi-d', 1, :user_total - 1);
set local role authenticated;
select public.zz_claims('pi-d');
select is((select user_total_left from public.place_import_state()), 1, 'P-1: 99 店を保存した人の合計の残りは 1');
select is(public.zz_claim(5), '1|user_total', 'P-1: 1 人の合計の残り 1 に 5 を求めて granted 1・user_total');
set local role postgres;
select public.zz_save('pi-d', :user_total, :user_total);
set local role authenticated;
select is(public.zz_claim(5), '0|user_total', 'P-1: 100 店を保存した人は granted 0・user_total');
select is((select user_total_left from public.place_import_state()), 0, 'P-1: 100 店を保存した人の合計の残りは 0');
set local role postgres;
update private.place_import_usage set saves = :user_day where user_id = 'pi-d';
update private.place_import_totals set saves = :all_day;
set local role authenticated;
select is(public.zz_claim(5), '0|user_total', 'P-1: 今日の残りと合計の残りが両方 0 なら user_total');
set local role postgres;
select public.zz_save('pi-d', 101, 105);
set local role authenticated;
select is(public.zz_claim(5), '0|user_total', 'P-1: 上限を越えて保存していても granted は負にならない');
select is((select user_total_left from public.place_import_state()), 0, 'P-1: 上限を越えて保存していても、合計の残りは 0(負にならない)');
set local role postgres;
delete from public.saved_places where user_id = 'pi-d' and place_id in (select id from public.places where google_place_id in (select 'zz-import-' || n from generate_series(101, 105) n));

-- 全員の合計(600。重なりを除いた店の数)
delete from private.place_import_usage;
delete from private.place_import_totals;
select public.zz_save('pi-e', 101, :all_total - 1);
select public.zz_save('pi-f', 1, 50);
set local role authenticated;
select public.zz_claims('pi-c');
select is((select concat_ws(',', user_total_left, all_total_left) from public.place_import_state()), '100,1',
  'P-1: 全員で 599 店(2 人が保存した同じ店は 1 つと数える)なら、全員の合計の残りは 1・本人の合計の残りは 100');
select is(public.zz_claim(5), '1|capacity', 'P-1: 全員の合計の残り 1 に 5 を求めて granted 1・capacity');
set local role postgres;
select public.zz_save('pi-e', :all_total, :all_total);
set local role authenticated;
select is(public.zz_claim(5), '0|capacity', 'P-1: 全員で 600 店なら granted 0・capacity');
select public.zz_claims('pi-d');
select is(public.zz_claim(5), '0|user_total', 'P-1: 1 人の合計と全員の合計が両方 0 なら user_total');
set local role postgres;
insert into private.place_import_usage (user_id, day, saves) select 'pi-b', d.day, :user_day from private.place_import_day(now()) d;
set local role authenticated;
select public.zz_claims('pi-b');
select is(public.zz_claim(5), '0|capacity', 'P-1: 全員の合計と 1 人 1 日が両方 0 なら capacity');
set local role postgres;

-- 上限の 4 つの数が、2 つの関数で同じ
select is(
  (select array_agg(m[1] || '=' || m[2]) from regexp_matches((select prosrc from pg_proc where oid = 'public.place_import_state()'::regprocedure), '(c_\w+) constant integer := (\d+)', 'g') m),
  array['c_user_day=' || :user_day, 'c_all_day=' || :all_day, 'c_user_total=' || :user_total, 'c_all_total=' || :all_total],
  'P-1: place_import_state の上限の 4 つの数');
select is(
  (select array_agg(m[1] || '=' || m[2]) from regexp_matches((select prosrc from pg_proc where oid = 'public.claim_place_import(integer)'::regprocedure), '(c_\w+) constant integer := (\d+)', 'g') m),
  array['c_user_day=' || :user_day, 'c_all_day=' || :all_day, 'c_user_total=' || :user_total, 'c_all_total=' || :all_total],
  'P-1: claim_place_import の上限の 4 つの数(state と同じ)');

-- ===== P-2: 日の区切り(太平洋時間の 0 時)=====
select is(
  (select day::text || '|' || (resets_at at time zone 'Asia/Tokyo')::text from private.place_import_day(timestamptz '2027-01-15 16:59:59+09')),
  '2027-01-14|2027-01-15 17:00:00', 'P-2: 冬は 16:59:59 JST まで前の日・次は 17:00 JST');
select is(
  (select day::text || '|' || (resets_at at time zone 'Asia/Tokyo')::text from private.place_import_day(timestamptz '2027-01-15 17:00:00+09')),
  '2027-01-15|2027-01-16 17:00:00', 'P-2: 冬は 17:00 JST に次の日になる');
select is(
  (select day::text || '|' || (resets_at at time zone 'Asia/Tokyo')::text from private.place_import_day(timestamptz '2027-07-15 15:59:59+09')),
  '2027-07-14|2027-07-15 16:00:00', 'P-2: 夏は 15:59:59 JST まで前の日・次は 16:00 JST');
select is(
  (select day::text || '|' || (resets_at at time zone 'Asia/Tokyo')::text from private.place_import_day(timestamptz '2027-07-15 16:00:00+09')),
  '2027-07-15|2027-07-16 16:00:00', 'P-2: 夏は 16:00 JST に次の日になる');
set local role authenticated;
select public.zz_claims('pi-a');
create temporary table zz_resets as
  select (select resets_at from public.place_import_state()) as state_at, (select resets_at from public.claim_place_import(1)) as claim_at;
set local role postgres;
select is((select state_at from zz_resets), (select resets_at from private.place_import_day(now())), 'P-2: state の resets_at は place_import_day(now()) と同じ');
select is((select claim_at from zz_resets), (select resets_at from private.place_import_day(now())), 'P-2: claim の resets_at は place_import_day(now()) と同じ');
select is((select day from private.place_import_totals), (select day from private.place_import_day(now())), 'P-2: 台帳の日は place_import_day(now()) の日');

-- ===== P-4: 権限 =====
select is(
  (select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['private.place_import_usage', 'private.place_import_totals']) t,
     unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    where has_table_privilege(r, t, p)),
  0, 'P-4: 2 つの表に、anon・authenticated・service_role の権限が 1 つも無い');
select is(
  (select count(*)::int from pg_class c, aclexplode(c.relacl) a
    where c.oid in ('private.place_import_usage'::regclass, 'private.place_import_totals'::regclass) and a.grantee = 0),
  0, 'P-4: 2 つの表に PUBLIC の権限が無い');
select is(
  (select count(*)::int from pg_class where oid in ('private.place_import_usage'::regclass, 'private.place_import_totals'::regclass) and relrowsecurity),
  2, 'P-4: 2 つの表で RLS が有効');
select is(
  (select count(*)::int from pg_policies where schemaname = 'private' and tablename like 'place\_import\_%'),
  0, 'P-4: 2 つの表に policy が無い');
set local role authenticated;
select throws_ok($$select * from private.place_import_usage$$, '42501', null, 'P-4: authenticated は利用者ごとの台帳を読めない');
select throws_ok($$update private.place_import_totals set saves = 0$$, '42501', null, 'P-4: authenticated は全員の台帳を書けない');
select throws_ok($$select private.place_import_ok()$$, '42501', null, 'P-4: authenticated は place_import_ok を実行できない');
set local role postgres;
create temporary view zz_fn as
  select f, f::regprocedure::oid as oid from unnest(array['private.place_import_ok()', 'private.place_import_day(timestamptz)',
    'private.cleanup_place_import_usage()', 'public.place_import_state()', 'public.claim_place_import(integer)']) f;
select is(
  (select count(*)::int from zz_fn, unnest(array['anon', 'authenticated', 'service_role']) r where f like 'private.%' and has_function_privilege(r, oid, 'EXECUTE')),
  0, 'P-4: private の 3 つの関数は、どの役割も実行できない');
select is(
  (select array_agg(f || ':' || r order by f, r) from zz_fn, unnest(array['anon', 'authenticated', 'service_role']) r where f like 'public.%' and has_function_privilege(r, oid, 'EXECUTE')),
  array['public.claim_place_import(integer):authenticated', 'public.place_import_state():authenticated'],
  'P-4: public の 2 つの EXECUTE は authenticated だけ');
select is(
  (select count(*)::int from zz_fn z join pg_proc p on p.oid = z.oid, aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where a.grantee = 0),
  0, 'P-4: 5 つの関数に PUBLIC の EXECUTE が無い');
select is(
  (select count(*)::int from zz_fn z join pg_proc p on p.oid = z.oid where p.proconfig::text = '{"search_path=\"\""}'),
  5, 'P-4: 5 つの関数の search_path は空');
select is(
  (select count(*)::int from zz_fn z join pg_proc p on p.oid = z.oid where z.f like 'public.%' and p.prosecdef),
  2, 'P-4: public の 2 つは security definer');
select is(
  (select count(*)::int from information_schema.columns where table_schema = 'private' and table_name = 'place_import_totals'),
  2, 'P-4: 全員の台帳の列は day と saves の 2 つだけ(利用者の識別子を持たない)');

-- 退会: 本人の行は消え、全員の数は減らない
delete from private.place_import_usage;
delete from private.place_import_totals;
delete from public.saved_places;
set local role authenticated;
select public.zz_claims('pi-b');
select is(public.zz_claim(7), '7|null', 'P-4: (退会の下ごしらえ)b が 7 件取る');
select public.zz_claims('pi-c');
select is(public.zz_claim(10), '10|null', 'P-4: (退会の下ごしらえ)c が 10 件取る');
select public.zz_claims('pi-b');
select lives_ok($$select public.begin_withdrawal()$$, 'P-4: begin_withdrawal が通る');
select lives_ok($$select public.finish_withdrawal()$$, 'P-4: finish_withdrawal が通る');
set local role postgres;
select is((select array_agg(user_id) from private.place_import_usage), array['pi-c'], 'P-4: 退会で本人の台帳の行だけが消える');
select is((select saves from private.place_import_totals), 17, 'P-4: 退会しても全員の数は減らない');
set local role authenticated;
select public.zz_claims('pi-a');
select is((select all_day_left from public.place_import_state()), 13, 'P-4: 退会の後も、state の全員の残りは、全員の数(17)から引いた 13');
select is(public.zz_claim(10), '10|null', 'P-4: 退会の後に別の人が 10 件取る(全員 27)');
select is(public.zz_claim(5), '3|all_day', 'P-4: 退会の後も、claim は全員の数で止まる(残り 3)');
set local role postgres;

-- 掃除: 前の日の行だけを消す
insert into private.place_import_usage (user_id, day, saves) select 'pi-c', d.day - 1, 5 from private.place_import_day(now()) d;
insert into private.place_import_totals (day, saves) select d.day - 1, 5 from private.place_import_day(now()) d;
select lives_ok($$select private.cleanup_place_import_usage()$$, 'P-4: 掃除が通る');
select is(
  (select array_agg(user_id || ':' || saves order by user_id) from private.place_import_usage), array['pi-a:13', 'pi-c:10'], 'P-4: 掃除は前の日の行を消し、今日の行を残す(利用者ごと)');
select is((select array_agg(saves) from private.place_import_totals), array[30], 'P-4: 掃除は前の日の行を消し、今日の行を残す(全員)');

-- ===== P-6: 保存済みの行を変えない =====
insert into public.saved_places (user_id, place_id, status, memo, source_text, source_title, created_at, updated_at)
select 'pi-c', p.id, 'visit_again', '前のメモ', 'https://example.com/a', '前の題', now() - interval '3 days', now() - interval '2 days'
  from public.places p where p.google_place_id = 'zz-import-1';
create temporary table zz_before as select * from public.saved_places where user_id = 'pi-c';
grant select on zz_before to authenticated;
set local role authenticated;
select public.zz_claims('pi-c');
-- web が送る形(on conflict do nothing・返った行 = 新しく保存した行)
create temporary table zz_inserted (place_id uuid);
with ins as (
  insert into public.saved_places (user_id, place_id, status, memo)
  select 'pi-c', p.id, 'want_to_go', 'ファイルのメモ' from public.places p where p.google_place_id in ('zz-import-1', 'zz-import-2')
  on conflict (user_id, place_id) do nothing
  returning place_id
) insert into zz_inserted select place_id from ins;
select is(
  (select array_agg(p.google_place_id) from zz_inserted i join public.places p on p.id = i.place_id),
  array['zz-import-2'], 'P-6: 返るのは新しく保存した行だけ(保存済みの店は返らない)');
select is(
  (select s::text from public.saved_places s where s.id = (select id from zz_before)),
  (select b::text from zz_before b), 'P-6: 保存済みの店の行は、状態・メモ・出典・作った日時・更新日時のどれも変わらない');
select is(
  (select status::text || '|' || memo || '|' || source_text || '|' || source_title from public.saved_places where id = (select id from zz_before)),
  'visit_again|前のメモ|https://example.com/a|前の題', 'P-6: 値は前のまま');
select is(
  (select status::text || '|' || memo from public.saved_places s join public.places p on p.id = s.place_id where s.user_id = 'pi-c' and p.google_place_id = 'zz-import-2'),
  'want_to_go|ファイルのメモ', 'P-6: 新しい店は、ファイルのメモと選んだ状態で入る');
set local role postgres;

-- ===== P-7: 取り込みの門が開いた人は、リストと一時リストにも書ける =====
-- 規約 3・ポリシー 6 の行(33 本目)の適用の日時に依らないようにする。
update private.legal_revisions set effective_at = now() - interval '1 day' where (doc, version) in (('terms', 3), ('privacy', 6));
select public.zz_save('pi-old', 1, 2);
set local role authenticated;
select public.zz_claims('pi-old');
select is((select import_open from public.place_import_state()), false, 'P-7: 番号 7 の人は、同意の前は閉じている');
select is(public.agree_current(), 'recorded', 'P-7: 今の番号に同意する');
select is((select import_open from public.place_import_state()), true, 'P-7: 同意した直後に、取り込みの門が開く');
select lives_ok($$insert into public.lists (user_id, name) values ('pi-old', '旅')$$, 'P-7: 同じ人がリストを作れる');
select lives_ok(
  $$insert into public.list_places (list_id, saved_place_id) select l.id, s.id from public.lists l, public.saved_places s$$,
  'P-7: 保存した店をリストに足せる');
select is((select count(*)::int from public.list_places), 2, 'P-7: リストの店は 2 件');
select lives_ok(
  $$select * from public.create_shared_list('旅', 7,
      (select jsonb_agg(jsonb_build_object('place_id', s.place_id, 'memo', null)) from public.saved_places s))$$,
  'P-7: 取り込みが使う形(place_id だけ・メモなし)で一時リストを作れる');
select is((select count(*)::int from public.shared_list_places), 2, 'P-7: 一時リストの店は 2 件');
set local role postgres;

-- ===== D: 確かめた店の保存と、リスト・一時リストへの追加(save_imported_places)=====
delete from public.saved_places;
delete from public.lists;
delete from public.shared_lists;
insert into public.profiles (id, username) select 'im-' || c, 'im' || c from unnest(array['a', 'b', 'c', 'd', 'e', 'low', 'x']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
select 'im-' || c, case c when 'low' then 2 when 'x' then 1 else 3 end, case c when 'x' then 4 else 10 end, now()
  from unnest(array['a', 'b', 'c', 'd', 'e', 'low', 'x']) c;
-- 架空の店 p_from〜p_to の入力(メモは「メモ<番号>」)。
create function public.zz_in(p_from integer, p_to integer, p_saved boolean default false)
returns jsonb
language sql
as $f$
  select jsonb_agg(jsonb_build_object('place_id', p.id, 'memo', 'メモ' || n, 'saved', p_saved) order by n)
    from generate_series(p_from, p_to) n join public.places p on p.google_place_id = 'zz-import-' || n
$f$;
grant execute on function public.zz_in(integer, integer, boolean) to public;
create function public.zz_new_list(p_name text, p_known uuid[] default '{}')
returns jsonb
language sql
as $f$ select jsonb_build_object('kind', 'new_list', 'name', p_name, 'icon', null, 'color', null, 'knownIds', to_jsonb(p_known)) $f$;
grant execute on function public.zz_new_list(text, uuid[]) to public;
create function public.zz_new_shared(p_name text, p_known uuid[] default '{}')
returns jsonb
language sql
as $f$ select jsonb_build_object('kind', 'new_shared', 'name', p_name, 'days', 7, 'knownIds', to_jsonb(p_known)) $f$;
grant execute on function public.zz_new_shared(text, uuid[]) to public;
-- 結果を 1 つの文にする: 新しく保存した数|一時リストに在る数|state|kind|added|full
create function public.zz_run(p_places jsonb, p_target jsonb)
returns text
language sql
as $f$
  select concat_ws('|', cardinality(r.new_place_ids), cardinality(r.shared_place_ids), coalesce(r.target ->> 'state', 'null'),
                   r.target ->> 'kind', r.target ->> 'added', r.target ->> 'full')
    from public.save_imported_places(p_places, p_target) r
$f$;
grant execute on function public.zz_run(jsonb, jsonb) to public;
-- 行の数: 保存した店|リスト|リストの店|一時リスト|一時リストの店(RLS を通さずに数える)
create function public.zz_n(p_sub text)
returns text
language sql
security definer
as $f$
  select concat_ws('|',
    (select count(*) from public.saved_places where user_id = p_sub),
    (select count(*) from public.lists where user_id = p_sub),
    (select count(*) from public.list_places lp join public.lists l on l.id = lp.list_id where l.user_id = p_sub),
    (select count(*) from public.shared_lists where user_id = p_sub),
    (select count(*) from public.shared_list_places sp join public.shared_lists l on l.id = sp.shared_list_id where l.user_id = p_sub))
$f$;
grant execute on function public.zz_n(text) to public;

-- D-1: 保存と追加が一度に入る・追加先の誤りは全部戻る
set local role authenticated;
select public.zz_claims('im-a');
select is(public.zz_run(public.zz_in(1, 3), null), '3|0|null', 'D-1: 追加しない(SQL の null)なら保存だけ');
select is(public.zz_run(public.zz_in(4, 5), 'null'::jsonb), '2|0|null', 'D-1: 追加しない(JSON の null)なら保存だけ');
select is(public.zz_run(public.zz_in(4, 8), public.zz_new_list('旅')), '3|0|ok|list|5|0', 'D-1: 保存とリストの作成と追加が一度に入る(既に在る 2 店も追加に数える)');
select is(public.zz_n('im-a'), '8|1|5|0|0', 'D-1: 保存 8・リスト 1・リストの店 5');
select is((select array_agg(distinct status::text || ':' || (memo is not null)) from public.saved_places), array['want_to_go:true'], 'D-1: 状態は「行きたい」・メモが入る');
select throws_ok($$select public.zz_run(public.zz_in(9, 12), public.zz_new_list(repeat('あ', 16)))$$, '23514', null, 'D-1: 16 字の名前のリストは断る');
select throws_ok($$select public.zz_run(public.zz_in(9, 12), public.zz_new_shared(repeat('あ', 16)))$$, '23514', null, 'D-1: 16 字の名前の一時リストは断る');
select is(public.zz_n('im-a'), '8|1|5|0|0', 'D-1: 断った時は、保存も一時リストも店の行も 1 行も残らない');

-- D-2: 同じ入力を 2 回・同じ名前と knownIds
select is(public.zz_run(public.zz_in(4, 8), public.zz_new_list('旅')), '0|0|ok|list|5|0', 'D-2: 同じ入力の 2 回目は、同じリストを使い、added も同じ');
select is(public.zz_n('im-a'), '8|1|5|0|0', 'D-2: リストは 1 個のまま・店の行も増えない');
select is(
  public.zz_run(public.zz_in(4, 5, true), public.zz_new_list('旅', (select array_agg(id) from public.lists))),
  '0|0|ok|list|2|0', 'D-2: 始めた時から在った(knownIds に在る)同じ名前なら、新しく作る');
select is(public.zz_n('im-a'), '8|2|7|0|0', 'D-2: 同じ名前のリストが 2 個');
select public.zz_claims('im-b');
create temporary table zz_first as
  select target ->> 'id' as id, target ->> 'token' as token, target ->> 'expiresAt' as expires_at, shared_place_ids
    from public.save_imported_places(public.zz_in(1, 15), public.zz_new_shared('旅'));
select is(
  (select concat_ws('|', id, token, expires_at::timestamptz) from zz_first),
  (select concat_ws('|', id, token, expires_at) from public.shared_lists), 'D-2: 一時リストは、id・リンクの値・期限を返す');
select is(
  (select array(select unnest(shared_place_ids) order by 1) from zz_first),
  (select array_agg(place_id order by place_id) from public.shared_list_places), 'D-2: 一時リストに在る店の places.id を返す');
select is(public.zz_run(public.zz_in(1, 15), public.zz_new_shared('旅')), '0|15|ok|shared|15|0', 'D-2: 一時リストも、同じ入力の 2 回目は同じ物を使い、added も同じ');
select is(public.zz_n('im-b'), '0|0|0|1|15', 'D-2: 一時リストは 1 個・店は 15 のまま');
select is(
  public.zz_run(public.zz_in(1, 2), public.zz_new_shared('旅', (select array_agg(id) from public.shared_lists))),
  '0|2|ok|shared|2|0', 'D-2: 一時リストも、knownIds に在る同じ名前なら、新しく作る');
select is(public.zz_n('im-b'), '0|0|0|2|17', 'D-2: 同じ名前の一時リストが 2 個');

-- D-3: 数の上限・無い物・他人の物・期限切れ
select is(public.zz_run(public.zz_in(20, 24), public.zz_new_shared('三つ目')), '0|0|limit', 'D-3: 一時リストの 3 個目は limit');
select is(public.zz_n('im-b'), '0|0|0|2|17', 'D-3: 一時リストの limit は、保存にも一時リストにも 1 行も残さない');
set local role postgres;
insert into public.shared_lists (user_id, name) values ('im-c', '切れた');
update public.shared_lists set created_at = now() - interval '3 days', expires_at = now() - interval '1 hour' where user_id = 'im-c';
create temporary table zz_ids as
  select (select id from public.shared_lists where user_id = 'im-b' order by id limit 1) as other_shared,
         (select id from public.lists where user_id = 'im-a' order by id limit 1) as other_list,
         (select id from public.shared_lists where user_id = 'im-c') as expired;
grant select on zz_ids to authenticated;
set local role authenticated;
select public.zz_claims('im-c');
select is(public.zz_run(public.zz_in(20, 24), jsonb_build_object('kind', 'shared', 'id', gen_random_uuid())), '0|0|gone', 'D-3: 無い一時リストは gone');
select is(public.zz_run(public.zz_in(20, 24), (select jsonb_build_object('kind', 'shared', 'id', other_shared) from zz_ids)), '0|0|gone', 'D-3: 他人の一時リストは gone(無い物と同じ返り)');
select is(public.zz_run(public.zz_in(20, 24), (select jsonb_build_object('kind', 'shared', 'id', expired) from zz_ids)), '0|0|gone', 'D-3: 期限切れの一時リストは gone');
select is(public.zz_n('im-c'), '0|0|0|1|0', 'D-3: 一時リストの gone は、保存にも一時リストにも 1 行も残さない');
select is(public.zz_run(public.zz_in(20, 21), jsonb_build_object('kind', 'list', 'id', gen_random_uuid())), '2|0|gone', 'D-3: 無いリストは gone。店は保存される');
select is(public.zz_run(public.zz_in(22, 23), (select jsonb_build_object('kind', 'list', 'id', other_list) from zz_ids)), '2|0|gone', 'D-3: 他人のリストは gone。店は保存される');
insert into public.lists (user_id, name) select 'im-c', '枠' || n from generate_series(1, 3) n;
select is(public.zz_run(public.zz_in(24, 25), public.zz_new_list('四つ目')), '2|0|limit', 'D-3: リストの 4 個目は limit。店は保存される');
select is(public.zz_n('im-c'), '6|3|0|1|0', 'D-3: 保存は 6・リストは 3 個のまま');
select is(public.zz_n('im-a') || ' ' || public.zz_n('im-b'), '8|2|7|0|0 0|0|0|2|17', 'D-3: 他人のリスト・一時リストに 1 行も入らない');

-- D-4: 一時リストは saved_places に触らず、place_id だけで入れる
set local role postgres;
select public.zz_save('im-d', 1, 2);
update public.saved_places set memo = '前のメモ' where user_id = 'im-d';
create temporary table zz_d_saved as select s.id, s::text as r from public.saved_places s where user_id = 'im-d';
grant select on zz_d_saved to authenticated;
set local role authenticated;
select public.zz_claims('im-d');
select is(
  public.zz_run(public.zz_in(1, 1, true) || public.zz_in(2, 4) || public.zz_in(5, 5, true) || public.zz_in(3, 3), public.zz_new_shared('会')),
  '0|5|ok|shared|5|0', 'D-4: 新しい一時リスト: 保存済みの店・メモつきの店・もう保存していない店(saved が真)も入る。同じ店は 1 つ');
select is(
  (select array_agg(p.google_place_id order by sp.position) from public.shared_list_places sp join public.places p on p.id = sp.place_id),
  array['zz-import-1', 'zz-import-2', 'zz-import-3', 'zz-import-4', 'zz-import-5'], 'D-4: 入力の順に並ぶ');
select is((select count(*)::int from public.shared_list_places where saved_place_id is not null or memo is not null), 0, 'D-4: 新しい一時リストの行の saved_place_id とメモは全部 null');
-- 18 店にし、位置 3 と 9 を空ける。位置 0 は「保存した店」の行にする
set local role postgres;
delete from public.shared_list_places sp using public.shared_lists l where l.id = sp.shared_list_id and l.user_id = 'im-d';
insert into public.shared_list_places (shared_list_id, position, place_id, saved_place_id)
select l.id, n - 1, p.id, (select s.id from public.saved_places s where s.user_id = 'im-d' and s.place_id = p.id and n = 1)
  from public.shared_lists l, generate_series(1, 20) n join public.places p on p.google_place_id = 'zz-import-' || n
 where l.user_id = 'im-d' and n not in (4, 10);
set local role authenticated;
select is(
  public.zz_run(public.zz_in(31, 32) || public.zz_in(31, 31) || public.zz_in(33, 34) || public.zz_in(35, 35, true), (select jsonb_build_object('kind', 'shared', 'id', id) from public.shared_lists)),
  '0|2|ok|shared|2|3', 'D-4: 18 店の一時リストに 5 店 → 2 店が入り、full は 3');
select is(
  (select array_agg(sp.position || ':' || p.google_place_id order by sp.position) from public.shared_list_places sp join public.places p on p.id = sp.place_id
    where p.google_place_id in (select 'zz-import-' || n from generate_series(31, 35) n)),
  array['3:zz-import-31', '9:zz-import-32'], 'D-4: 空いた一番小さい位置から、入力の順に入る');
delete from public.shared_list_places where position = 9;
select is(
  public.zz_run(public.zz_in(1, 3) || public.zz_in(35, 35, true) || public.zz_in(33, 33), (select jsonb_build_object('kind', 'shared', 'id', id) from public.shared_lists)),
  '0|4|ok|shared|4|1', 'D-4: 既に在る店(保存した店の行も)は誤りにならず、空きも使わない(3 店は在る・空き 1 に 1 店・full 1)');
select is(
  (select p.google_place_id from public.shared_list_places sp join public.places p on p.id = sp.place_id where sp.position = 9),
  'zz-import-35', 'D-4: 空き 1 つに、先の店(saved が真で、もう保存していない店)が入る');
select is(
  (select array_agg(position::int order by position) from public.shared_list_places where saved_place_id is not null or memo is not null),
  array[0], 'D-4: 今ある一時リストに入れた行の saved_place_id とメモは全部 null(初めから在った位置 0 だけが保存した店の行)');
select is(
  (select array_agg(s::text order by s.id) from public.saved_places s),
  (select array_agg(r order by id) from zz_d_saved), 'D-4: saved_places の行の数と中身は変わらない');

-- D-5: 前からの行を変えない・始めた後に消された店
set local role postgres;
insert into public.saved_places (user_id, place_id, status, memo, source_text, source_title, created_at, updated_at)
select 'im-e', p.id, 'visit_again', '前のメモ', 'https://example.com/a', '前の題', now() - interval '3 days', now() - interval '2 days'
  from public.places p where p.google_place_id in ('zz-import-1', 'zz-import-2');
create temporary table zz_e_before as select s.id, s::text as r from public.saved_places s where user_id = 'im-e';
grant select on zz_e_before to authenticated;
set local role authenticated;
select public.zz_claims('im-e');
-- 1 = 初めから保存済み・2 = 確かめの後に保存済みと分かった・3 = 新しい・4 = 保存済みだったが、消された
select is(
  public.zz_run(public.zz_in(1, 1, true) || public.zz_in(2, 3) || public.zz_in(4, 4, true), public.zz_new_list('旅')),
  '1|0|ok|list|3|0', 'D-5: 消された店(saved が真)は入らず、ほかの店は保存されてリストに入る');
select is(
  (select array_agg(p.google_place_id order by p.google_place_id) from public.list_places lp join public.saved_places s on s.id = lp.saved_place_id join public.places p on p.id = s.place_id),
  array['zz-import-1', 'zz-import-2', 'zz-import-3'], 'D-5: リストの店');
select is(public.zz_run(public.zz_in(4, 5, true), public.zz_new_list('空')), '0|0|null', 'D-5: 全部が消されていれば target は null');
select is(public.zz_n('im-e'), '3|1|3|0|0', 'D-5: 空のリストを作らない・消された店を戻さない');
select is(
  (select array_agg(s::text order by s.id) from public.saved_places s join zz_e_before b on b.id = s.id),
  (select array_agg(r order by id) from zz_e_before), 'D-5: 前からの行は、状態・メモ・出典・日時のどれも変わらない');
select is(
  (select r.new_place_ids from public.save_imported_places(public.zz_in(1, 1) || public.zz_in(6, 6), null) r),
  (select array[id] from public.places where google_place_id = 'zz-import-6'), 'D-5: new_place_ids は、新しく入った店の places.id だけ');

-- D-7: 権限・形
set local role postgres;
select is(
  (select array_agg(r order by r) from unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, 'public.save_imported_places(jsonb, jsonb)', 'EXECUTE')),
  array['authenticated'], 'D-7: EXECUTE は authenticated だけ');
select is(
  (select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where p.oid = 'public.save_imported_places(jsonb, jsonb)'::regprocedure and a.grantee = 0),
  0, 'D-7: PUBLIC の EXECUTE が無い');
select is(
  (select p.prosecdef::text || '|' || p.proconfig::text from pg_proc p where p.oid = 'public.save_imported_places(jsonb, jsonb)'::regprocedure),
  'false|{"search_path=\"\""}', 'D-7: SECURITY INVOKER・search_path は空');
set local role authenticated;
create temporary table zz_one as select public.zz_in(30, 30) as places;
select public.zz_claims('im-e', interval '31 days');
select throws_ok($$select public.zz_run(places, null) from zz_one$$, 'P0001', 'not authenticated', 'D-7: 30 日を過ぎたログインは断る');
set local role postgres;
insert into private.user_revocations (sub, not_before) values ('im-e', now());
set local role authenticated;
select public.zz_claims('im-e');
select throws_ok($$select public.zz_run(places, null) from zz_one$$, 'P0001', 'not authenticated', 'D-7: 失効したログインは断る');
set local role postgres;
delete from private.user_revocations where sub = 'im-e';
insert into private.withdrawal_marks (sub) values ('im-e');
set local role authenticated;
select throws_ok($$select public.zz_run(places, null) from zz_one$$, 'P0001', 'not authenticated', 'D-7: 退会の印の後は断る');
set local role postgres;
delete from private.withdrawal_marks where sub = 'im-e';
set local role authenticated;
select is(public.zz_run(public.zz_in(1, 15), null), '11|0|null', 'D-7: 15 店は通る(4 店は保存済み)');
select throws_ok($$select public.zz_run(public.zz_in(1, 16), null)$$, '22023', null, 'D-7: 16 店は断る');
create temporary table zz_bad as
select v.name, coalesce(v.places, public.zz_in(1, 1)) as places, v.target from (values
  ('0 店', '[]'::jsonb, null::jsonb),
  ('配列でない', '{}', null),
  ('JSON の null', 'null', null),
  ('要素が object でない', '[1]', null),
  ('place_id が uuid でない', '[{"place_id": "x", "memo": null, "saved": false}]', null),
  ('memo が無い', public.zz_in(1, 1) #- '{0,memo}', null),
  ('memo が数', jsonb_set(public.zz_in(1, 1), '{0,memo}', '1'), null),
  ('saved が無い', public.zz_in(1, 1) #- '{0,saved}', null),
  ('saved が文字', jsonb_set(public.zz_in(1, 1), '{0,saved}', '"true"'), null),
  ('target が文字', null, '"list"'),
  ('target が配列', null, '[]'),
  ('知らない kind', null, '{"kind": "other"}'),
  ('id が uuid でない', null, '{"kind": "list", "id": "x"}'),
  ('id が無い', null, '{"kind": "shared"}'),
  ('名前が無い', null, public.zz_new_list('旅') - 'name'),
  ('knownIds が無い', null, public.zz_new_list('旅') - 'knownIds'),
  ('knownIds が uuid でない', null, public.zz_new_list('旅') || '{"knownIds": ["x"]}'),
  ('日数が無い', null, public.zz_new_shared('旅') - 'days'),
  ('日数が小数', null, public.zz_new_shared('旅') || '{"days": 1.5}'),
  ('91 日', null, public.zz_new_shared('旅') || '{"days": 91}')
) v(name, places, target);
select throws_ok(format('select public.zz_run(%L, %L)', places, target), '22023', null, 'D-7: 形の誤り: ' || name) from zz_bad;
select throws_ok($$select public.zz_run(null, null)$$, '22023', null, 'D-7: 形の誤り: SQL の null');
select throws_ok(
  $$select public.zz_run(jsonb_build_array(jsonb_build_object('place_id', gen_random_uuid(), 'memo', null, 'saved', false)), null)$$,
  '23503', null, 'D-7: places に無い店は断る');

-- D-8: 規約 2・ポリシー 10 の人
set local role postgres;
insert into public.shared_lists (user_id, name) values ('im-low', '今ある物');
set local role authenticated;
select public.zz_claims('im-low');
select throws_ok($$select public.zz_run(public.zz_in(1, 2), public.zz_new_shared('会'))$$, '42501', null, 'D-8: 規約 2 の人の新しい一時リストは 42501');
select throws_ok($$select public.zz_run(public.zz_in(1, 2), (select jsonb_build_object('kind', 'shared', 'id', id) from public.shared_lists))$$, '42501', null, 'D-8: 規約 2 の人の今ある一時リストも 42501');
select is(public.zz_n('im-low'), '0|0|0|1|0', 'D-8: 一時リストも店の行も残らない');
select is(public.zz_run(public.zz_in(1, 2), null), '2|0|null', 'D-8: 同じ人の、追加しないは通る');
select is(public.zz_run(public.zz_in(1, 3), public.zz_new_list('旅')), '1|0|ok|list|3|0', 'D-8: 同じ人の、リストは通る');

-- D-4(同意の記録): 新しい一時リストは agree_share_terms を通る。本物の門では、入れられる人(規約 3・ポリシー 6 以上)は記録がもう 2・5 以上なので、
-- 記録が付くのを見られない。この検査の中でだけ「保存していない店」の門を開けて見る(最後の rollback で戻る)。ほかの検査の後に置く。
select public.zz_claims('im-x');
select throws_ok($$select public.zz_run(public.zz_in(1, 1), public.zz_new_shared('会'))$$, '42501', null, 'D-4: 番号が足りない人は断る');
set local role postgres;
select is((select agreed_terms_version || '/' || agreed_privacy_version from public.user_agreements where user_id = 'im-x'), '1/4', 'D-4: 断った時は、同意の記録も戻る');
create or replace function private.share_search_ok() returns boolean language sql stable security definer set search_path = '' as 'select true';
set local role authenticated;
select is(public.zz_run(public.zz_in(1, 1), public.zz_new_shared('会')), '0|1|ok|shared|1|0', 'D-4: (門を開けて)新しい一時リストを作る');
set local role postgres;
select is((select agreed_terms_version || '/' || agreed_privacy_version from public.user_agreements where user_id = 'im-x'), '2/5', 'D-4: 新しい一時リストを作ると、同意の記録が付く');

select * from finish();
rollback;

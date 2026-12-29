-- shop-name-checks(40 本目): 保存した店に店データの名前を付ける時の、店の返し方(claim)と結果の書き方(finish)。
-- 同時の要求(P1)と、削除との lock の順(P2)は 1 つの接続では見られないので、ここには無い(tools/db-local の上で、接続を並べて確かめる)。
--   claim が全員の lock を取る事だけは、取った後の pg_locks で見る(D15)。
-- 作り: 契約を本物の関数で見た後に、近くの店・店の値・門の 3 つの関数を、架空の表を読む物に替える(rollback で戻る)。
--   店データの中身にも、改定の番号と適用の日時にも依らないようにするため。同意の無い人だけは、替える前の本物の門で見る。
-- 数は下の \set だけに書く。migration の定数を替えたら、ここも同じ値にする。
\set day_calls 160
\set user_day_calls 80
\set call_shops 40
begin;
select plan(120);

-- ===== D1: 契約と権限(本物の関数)=====
select is(
  (select pg_get_function_identity_arguments(p.oid) || ' -> ' || pg_get_function_result(p.oid) from pg_proc p
    where p.oid = to_regprocedure('private.find_shops_near(double precision, double precision, integer, integer)')),
  'p_lat double precision, p_lng double precision, p_radius_m integer, p_limit integer -> '
    || 'TABLE(shop_id bigint, name text, genre text, area text, lat double precision, lng double precision, distance_m integer)',
  'D1: find_shops_near の引数と戻りの 7 列');
select is(
  (select pg_get_function_identity_arguments(p.oid) || ' -> ' || pg_get_function_result(p.oid) from pg_proc p
    where p.oid = to_regprocedure('public.get_shop(bigint)')),
  'p_shop_id bigint -> TABLE(shop_name text, genre text, area text, latitude double precision, longitude double precision)',
  'D1: get_shop の引数と戻りの 5 列');
select is(
  (select pg_get_function_result(p.oid) from pg_proc p where p.oid = to_regprocedure('private.shop_fields_ok()')),
  'boolean', 'D1: 門 shop_fields_ok は引数なしで boolean を返す');
select is(
  (select pg_get_function_result('public.claim_shop_name_checks()'::regprocedure)),
  'TABLE(saved_place_id uuid, google_place_id text, shop_id bigint, shop_name text, latitude double precision, longitude double precision)',
  'D1: claim の戻りの 6 列');
select is(
  (select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['private.shop_name_checks', 'private.shop_name_check_days']) t,
     unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    where has_table_privilege(r, t, p)),
  0, 'D1: 2 つの表に、anon・authenticated・service_role の権限が 1 つも無い');
select is(
  (select count(*)::int from pg_class c, aclexplode(c.relacl) a
    where c.oid in ('private.shop_name_checks'::regclass, 'private.shop_name_check_days'::regclass) and a.grantee = 0),
  0, 'D1: 2 つの表に PUBLIC の権限が無い');
select is(
  (select count(*)::int from pg_class where oid in ('private.shop_name_checks'::regclass, 'private.shop_name_check_days'::regclass) and relrowsecurity),
  2, 'D1: 2 つの表で RLS が有効');
select is(
  (select count(*)::int from pg_policies where schemaname = 'private' and tablename in ('shop_name_checks', 'shop_name_check_days')),
  0, 'D1: 2 つの表に policy が無い');
select is(
  (select array_agg(column_name::text order by table_name, ordinal_position) from information_schema.columns
    where table_schema = 'private' and table_name in ('shop_name_checks', 'shop_name_check_days')),
  array['day', 'calls', 'saved_place_id', 'tried', 'claimed_at', 'done', 'day', 'day_calls'],
  'D1: 2 つの表の列(店の名前も、店データの番号も、利用者の識別子も持たない)');
create temporary view zz_fn as
  select f, f::regprocedure::oid as oid
    from unnest(array['public.claim_shop_name_checks()', 'public.finish_shop_name_check(uuid,bigint)']) f;
select is(
  (select array_agg(f || ':' || r order by f, r) from zz_fn, unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, oid, 'EXECUTE')),
  array['public.claim_shop_name_checks():authenticated', 'public.finish_shop_name_check(uuid,bigint):authenticated'],
  'D1: 2 つの関数の EXECUTE は authenticated だけ');
select is(
  (select count(*)::int from zz_fn z join pg_proc p on p.oid = z.oid, aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where a.grantee = 0),
  0, 'D1: 2 つの関数に PUBLIC の EXECUTE が無い');
select is(
  (select count(*)::int from zz_fn z join pg_proc p on p.oid = z.oid
    where p.proconfig::text = '{"search_path=\"\""}' and p.prosecdef and p.provolatile = 'v'),
  2, 'D1: 2 つの関数は security definer・search_path は空・volatile');

-- ===== 架空の店データに替える =====
create table private.zz_nc_shops (id bigint primary key, name text, genre text, area text, lat double precision, lng double precision);
create table private.zz_nc_gate (open boolean not null);
insert into private.zz_nc_gate values (false);
create or replace function private.find_shops_near(p_lat double precision, p_lng double precision, p_radius_m integer, p_limit integer)
returns table (shop_id bigint, name text, genre text, area text, lat double precision, lng double precision, distance_m integer)
language sql stable security definer set search_path = ''
as $f$
  select x.id, x.name, x.genre, x.area, x.lat, x.lng, round(x.d)::integer
    from (select s.*, 111320 * sqrt(power(s.lat - p_lat, 2) + power((s.lng - p_lng) * cos(radians(p_lat)), 2)) as d from private.zz_nc_shops s) x
   where x.d <= p_radius_m order by x.d, x.id limit p_limit
$f$;
create or replace function public.get_shop(p_shop_id bigint)
returns table (shop_name text, genre text, area text, latitude double precision, longitude double precision)
language sql stable security definer set search_path = ''
as $f$ select s.name, s.genre, s.area, s.lat, s.lng from private.zz_nc_shops s where s.id = p_shop_id $f$;
-- 東京駅の近くの 1 軒(店データが入っている印)。
insert into private.zz_nc_shops values (9007199254740991, '東京の店', '和食', '丸の内', 35.6812, 139.7671);

-- ----- 下ごしらえの道具 -----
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
-- 架空の Google の店 zz-nc-1〜zz-nc-60。n 番の位置は北緯 35 + n/100・東経 139(どうしは 1 km より離れる)。
insert into public.places (google_place_id, latitude, longitude) select 'zz-nc-' || n, 35 + n * 0.01, 139 from generate_series(1, 60) n;
-- n 番の店の近くに、店データを p_count 軒置く。番号は n * 1000 + k で、k が 1 増えるごとに約 2.2 m ずつ離れる。
create function public.zz_shops(p_n integer, p_count integer)
returns void
language sql
as $f$
  insert into private.zz_nc_shops
  select p_n * 1000 + k, '店' || p_n || '-' || k, 'ジャンル' || k, '場所' || k, 35 + p_n * 0.01 + k * 0.00002, 139 from generate_series(1, p_count) k
$f$;
-- p_sub に n 番の店を保存させる。番号の小さい店ほど新しい。
create function public.zz_save(p_sub text, p_n integer)
returns void
language sql
as $f$
  insert into public.saved_places (user_id, place_id, status, created_at)
  select p_sub, p.id, 'want_to_go', now() - make_interval(mins => p_n) from public.places p where p.google_place_id = 'zz-nc-' || p_n
$f$;
create function public.zz_id(p_sub text, p_n integer)
returns uuid
language sql security definer
as $f$ select s.id from public.saved_places s join public.places p on p.id = s.place_id where s.user_id = p_sub and p.google_place_id = 'zz-nc-' || p_n $f$;
-- 本人として claim を呼び、「店の番号=返った軒の k,…」を返った順に並べる(0 行は空の字)。
create function public.zz_claim(p_sub text, p_age interval default interval '1 minute')
returns text
language plpgsql
as $f$
declare v text;
begin
  perform public.zz_claims(p_sub, p_age);
  select coalesce(string_agg(g.t, ' ' order by g.o), '') into v from (
    select replace(c.google_place_id, 'zz-nc-', '') || '=' || string_agg((c.shop_id % 1000)::text, ',' order by c.o) as t, min(c.o) as o
      from public.claim_shop_name_checks() with ordinality as c(saved_place_id, google_place_id, shop_id, shop_name, latitude, longitude, o)
     group by c.saved_place_id, c.google_place_id
  ) g;
  return v;
end
$f$;
-- 本人(p_sub)として、p_owner の n 番の行に finish を呼ぶ。
create function public.zz_finish(p_sub text, p_owner text, p_n integer, p_shop_id bigint, p_age interval default interval '1 minute')
returns boolean
language plpgsql
as $f$
begin
  perform public.zz_claims(p_sub, p_age);
  return public.finish_shop_name_check(public.zz_id(p_owner, p_n), p_shop_id);
end
$f$;
grant execute on function public.zz_claims(text, interval), public.zz_id(text, integer), public.zz_claim(text, interval),
  public.zz_finish(text, text, integer, bigint, interval) to authenticated;
-- この 2 つは authenticated の役で動く(作る時に付けると、grant の前の検査で断られるので、後から付ける)。
alter function public.zz_claim(text, interval) set role = authenticated;
alter function public.zz_finish(text, text, integer, bigint, interval) set role = authenticated;
-- 保存した店の 6 列(番号|名前|ジャンル|場所|緯度|経度)。
create function public.zz_row(p_sub text, p_n integer)
returns text
language sql
as $f$
  select concat_ws('|', coalesce(s.shop_id::text, '-'), coalesce(s.shop_name, '-'), coalesce(s.genre, '-'), coalesce(s.area, '-'),
                   coalesce(s.shop_latitude::text, '-'), coalesce(s.shop_longitude::text, '-'))
    from public.saved_places s where s.id = public.zz_id(p_sub, p_n)
$f$;
-- 確かめの行(確かめた軒数|取った時刻が在るか|終わりか)。行が無ければ none。
create function public.zz_check(p_sub text, p_n integer)
returns text
language sql
as $f$
  select coalesce((select c.tried || '|' || case when c.claimed_at is null then 'free' else 'claimed' end || '|' || case when c.done then 'done' else 'open' end
    from private.shop_name_checks c where c.saved_place_id = public.zz_id(p_sub, p_n)), 'none')
$f$;
create function public.zz_calls()
returns integer
language sql
as $f$ select coalesce((select t.calls from private.shop_name_check_days t where t.day = (select d.day from private.place_import_day(now()) d)), 0) $f$;
-- 保存した店・確かめの行・1 日の数・架空の店データ(東京の 1 軒のほか)を空にする。
create function public.zz_clear()
returns void
language sql
as $f$
  delete from public.saved_places;
  delete from private.shop_name_check_days;
  delete from private.zz_nc_shops where id < 9007199254740991;
$f$;

-- 自分の接続が持っている、claim の全員の lock の数。
create function public.zz_locks()
returns integer
language sql
as $f$
  select count(*)::integer from pg_locks l
   where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.mode = 'ExclusiveLock'
     and (l.classid::bigint << 32 | l.objid::bigint) = hashtextextended('private.shop_name_checks', 0) and l.objsubid = 1
$f$;

insert into public.profiles (id, username) values ('nc-a', 'nca'), ('nc-b', 'ncb'), ('nc-none', 'ncnone');
select public.zz_clear();

-- ===== D7(a): 同意の無い人・門が偽 =====
select public.zz_shops(1, 5);
select public.zz_save('nc-none', 1);
select public.zz_save('nc-a', 1);
select is(public.zz_claim('nc-none'), '', 'D7(a): 本物の門で、同意の行が無い人の claim は 0 行(店データは在る)');
select is(public.zz_finish('nc-none', 'nc-none', 1, 1001), false, 'D7(a): 同意の行が無い人の finish は偽');
create or replace function private.shop_fields_ok()
returns boolean
language sql stable security definer set search_path = ''
as $f$ select g.open from private.zz_nc_gate g $f$;
select is(public.zz_claim('nc-a'), '', 'D7(a): 門が偽の時の claim は 0 行(店データは在る)');
select is((select count(*)::int from private.shop_name_checks), 0, 'D7(a): 門が偽の間は、確かめの行を書かない');
select is((select count(*)::int from private.shop_name_check_days), 0, 'D7(a): 門が偽の間は、1 日の数を取らない');
update private.zz_nc_gate set open = true;

-- ===== D2: 埋める =====
select is(public.zz_locks(), 0, 'D15: 門が偽の claim は、全員の lock を取らない');
select is(public.zz_claim('nc-a'), '1=1,2,3,4', 'D2: 門が真なら、近い順の 4 軒が返る');
select is(public.zz_check('nc-a', 1), '0|claimed|open', 'D2: 取った行に印が付く');
select is(public.zz_locks(), 1, 'D15: claim は全員の lock を、要求の終わりまで持つ(同時の要求が上限を越えないため)');
select is(public.zz_calls(), 4, 'D2: 返した 4 軒だけ 1 日の数が増える');
select is(public.zz_claim('nc-a'), '', 'D2: 取ったばかりの行は、もう一度は返らない');
select is(public.zz_finish('nc-a', 'nc-a', 1, 1002), true, 'D2: 同じ店だと分かった finish は真');
select is(public.zz_row('nc-a', 1), '1002|店1-2|ジャンル2|場所2|35.0100400|139.0000000', 'D2: 6 列が get_shop の値になる');
select is(public.zz_check('nc-a', 1), '0|free|done', 'D2: 埋めた行は終わり');
select is(public.zz_row('nc-none', 1), '-|-|-|-|-|-', 'D2: 同じ店を保存した別の人の行は変わらない');
-- 返る値(1 行 = 1 軒)
select public.zz_clear();
select public.zz_shops(2, 1);
select public.zz_save('nc-a', 2);
create function public.zz_raw()
returns text
language plpgsql
as $f$
begin
  perform public.zz_claims('nc-a');
  return (select concat_ws('|', c.saved_place_id, c.google_place_id, c.shop_id, c.shop_name, c.latitude, c.longitude) from public.claim_shop_name_checks() c);
end
$f$;
grant execute on function public.zz_raw() to authenticated;
alter function public.zz_raw() set role = authenticated;
select is(public.zz_raw(), concat_ws('|', public.zz_id('nc-a', 2), 'zz-nc-2', '2001', '店2-1', '35.02002', '139'),
  'D2: 返る行は、保存した店の id・Google の id・店データの番号・名前・座標');

-- ===== D3: 取らない行 =====
select public.zz_clear();
select public.zz_shops(n, 1) from generate_series(1, 5) n;
select public.zz_save('nc-a', n) from generate_series(1, 4) n;
insert into public.places (google_place_id) values ('zz-nc-900');
insert into public.saved_places (user_id, place_id, status) select 'nc-a', p.id, 'want_to_go' from public.places p where p.google_place_id = 'zz-nc-900';
insert into public.saved_places (user_id, place_id, status, shop_name) values ('nc-a', null, 'want_to_go', '書いた店');
update public.saved_places set shop_name = '本人の名前' where id = public.zz_id('nc-a', 1);
update public.saved_places set shop_id = 77 where id = public.zz_id('nc-a', 2);
select public.zz_save('nc-b', 5);
select is(public.zz_claim('nc-a'), '3=1 4=1',
  'D3: 名前の在る行・番号の在る行・Google の店の無い行・座標の無い行・他人の行は返らない');

-- ===== D4・D5・D6: 上書きしない =====
select public.zz_clear();
select public.zz_shops(n, 2) from generate_series(1, 6) n;
select public.zz_save('nc-a', n) from generate_series(1, 6) n;
select public.zz_save('nc-b', 1);
select is(public.zz_claim('nc-a'), '1=1,2 2=1,2 3=1,2 4=1,2 5=1,2 6=1,2', 'D4: (下ごしらえ)6 店を取る');
update public.saved_places set shop_name = '後から書いた名前' where id = public.zz_id('nc-a', 1);
select is(public.zz_finish('nc-a', 'nc-a', 1, 1001), false, 'D4: 取った後に本人が名前を書いた行は埋めず、偽');
select is(public.zz_row('nc-a', 1), '-|後から書いた名前|-|-|-|-', 'D4: 本人の名前が残り、ほかの列も空のまま');
select is(public.zz_check('nc-a', 1), '0|free|done', 'D4: その行は終わり');
update public.saved_places set genre = '本人のジャンル' where id = public.zz_id('nc-a', 2);
update public.saved_places set area = '本人の場所' where id = public.zz_id('nc-a', 3);
select is(public.zz_finish('nc-a', 'nc-a', 2, 2001), true, 'D5: 本人のジャンルだけが在る行は埋まる');
select is(public.zz_row('nc-a', 2), '2001|店2-1|本人のジャンル|場所1|35.0200200|139.0000000', 'D5: 本人のジャンルが残り、空の場所が埋まる');
select is(public.zz_finish('nc-a', 'nc-a', 3, 3001), true, 'D5: 本人の場所だけが在る行は埋まる');
select is(public.zz_row('nc-a', 3), '3001|店3-1|ジャンル1|本人の場所|35.0300200|139.0000000', 'D5: 本人の場所が残り、空のジャンルが埋まる');
select is(public.zz_finish('nc-a', 'nc-a', 4, 2001), false, 'D6: 番号が同じ人の別の行に在れば埋めず、偽');
select is(public.zz_row('nc-a', 4) || ' ' || public.zz_check('nc-a', 4), '-|-|-|-|-|- 0|free|done', 'D6: 行は空のまま終わりになる');
select is(public.zz_finish('nc-a', 'nc-a', 5, 999), false, 'D6: 店データに無い番号は埋めず、偽');
select is(public.zz_row('nc-a', 5) || ' ' || public.zz_check('nc-a', 5), '-|-|-|-|-|- 0|free|done', 'D6: 店データに無い番号の行も、空のまま終わりになる');
select is(public.zz_claim('nc-b'), '1=1,2', 'D6: (下ごしらえ)別の人が取る');
select is(public.zz_finish('nc-b', 'nc-b', 1, 2001), true, 'D6: 番号が他人の行に在る時は埋まる');

-- ===== D7(b): 取った後に門が閉じる =====
update private.zz_nc_gate set open = false;
select is(public.zz_finish('nc-a', 'nc-a', 6, 6001), false, 'D7(b): 取った後に門が閉じたら、正しい番号の finish も偽');
select is(public.zz_finish('nc-a', 'nc-a', 6, null), false, 'D7(b): 番号なしの finish も偽');
select is(public.zz_row('nc-a', 6) || ' ' || public.zz_check('nc-a', 6), '-|-|-|-|-|- 0|claimed|open', 'D7(b): 保存した店の 6 列も、確かめの行も変わらない');
update private.zz_nc_gate set open = true;

-- ===== D8: 失効・期限切れのログイン =====
select throws_ok($$select public.zz_claim('nc-a', interval '31 days')$$, 'P0001', 'not authenticated', 'D8: 30 日を過ぎたログインは claim を断る');
select throws_ok($$select public.zz_finish('nc-a', 'nc-a', 6, 6001, interval '31 days')$$, 'P0001', 'not authenticated', 'D8: 30 日を過ぎたログインは finish を断る');
insert into private.user_revocations (sub, not_before) values ('nc-a', now());
select throws_ok($$select public.zz_claim('nc-a')$$, 'P0001', 'not authenticated', 'D8: 失効したログインは claim を断る');
select throws_ok($$select public.zz_finish('nc-a', 'nc-a', 6, 6001)$$, 'P0001', 'not authenticated', 'D8: 失効したログインは finish を断る');
delete from private.user_revocations where sub = 'nc-a';

-- ===== D9・D9b: 他人の行・取っていない自分の行・終わった行 =====
select is(public.zz_finish('nc-b', 'nc-a', 6, 6001), false, 'D9: 相手が取った行への、番号ありの finish は偽');
select is(public.zz_finish('nc-b', 'nc-a', 6, null), false, 'D9: 相手が取った行への、番号なしの finish は偽');
select is(public.zz_row('nc-a', 6) || ' ' || public.zz_check('nc-a', 6), '-|-|-|-|-|- 0|claimed|open', 'D9: 相手の 6 列も、確かめの行も変わらない');
select is(public.zz_finish('nc-a', 'nc-a', 6, null), false, 'D9b: (下ごしらえ)どれでもなかった finish は偽');
select is(public.zz_check('nc-a', 6), '4|free|open', 'D9b: 確かめた軒数が 4 進み、印が外れる');
select is(public.zz_finish('nc-a', 'nc-a', 6, 6001), false, 'D9b: 印の無い自分の行への、正しい番号の finish は偽');
select is(public.zz_finish('nc-a', 'nc-a', 6, null), false, 'D9b: 印の無い自分の行への、番号なしの finish は偽');
select is(public.zz_row('nc-a', 6) || ' ' || public.zz_check('nc-a', 6), '-|-|-|-|-|- 4|free|open', 'D9b: 6 列も確かめの行も変わらない');
select is(public.zz_finish('nc-a', 'nc-a', 4, 4001), false, 'D9b: 終わった行への、正しい番号の finish は偽');
select is(public.zz_row('nc-a', 4) || ' ' || public.zz_check('nc-a', 4), '-|-|-|-|-|- 0|free|done', 'D9b: 終わった行の 6 列も確かめの行も変わらない');

-- ===== D10: 4 軒ずつ、近い順に進む =====
select public.zz_clear();
-- 3・4・5 番目は同じ距離(番号の大きい物から入れる)。7 番目からは番号の逆の順に近い。
insert into private.zz_nc_shops
select 1000 + k, '店' || k, null, null, 35.01 + m * 0.00002, 139
  from (values (5, 3), (4, 3), (3, 3), (1, 1), (2, 2), (6, 6), (10, 7), (9, 8), (8, 9), (7, 10)) v(k, m);
select public.zz_save('nc-a', 1);
select is(public.zz_claim('nc-a'), '1=1,2,3,4', 'D10: 1 組目(同じ距離の店は番号の順)');
select is(public.zz_finish('nc-a', 'nc-a', 1, null), false, 'D10: どれでもなかった');
select is(public.zz_claim('nc-a'), '1=5,6,10,9', 'D10: 2 組目は、重ならず近い順の続き');
select is(public.zz_finish('nc-a', 'nc-a', 1, null), false, 'D10: どれでもなかった(2 組目)');
select is(public.zz_claim('nc-a'), '1=8,7', 'D10: 3 組目は残りの 2 軒');

-- ===== D11: 終わり =====
select public.zz_clear();
select public.zz_shops(1, 26);
select public.zz_save('nc-a', 1);
create function public.zz_rounds(p_count integer)
returns text
language plpgsql
as $f$
declare v text := '';
begin
  for i in 1..p_count loop
    v := v || ' ' || public.zz_claim('nc-a');
    perform public.zz_finish('nc-a', 'nc-a', 1, null);
  end loop;
  return v;
end
$f$;
select is(public.zz_rounds(5), ' 1=1,2,3,4 1=5,6,7,8 1=9,10,11,12 1=13,14,15,16 1=17,18,19,20', 'D11: 5 組で 20 軒');
select is(public.zz_check('nc-a', 1), '20|free|open', 'D11: 20 軒ではまだ終わらない');
select is(public.zz_rounds(1), ' 1=21,22,23,24', 'D11: 6 組目で 24 軒');
select is(public.zz_check('nc-a', 1), '24|free|done', 'D11: 24 軒で終わり(finish で付く)');
select is(public.zz_claim('nc-a'), '', 'D11: 25 軒目は返らない');
select is(public.zz_calls(), 24, 'D11: 1 日の数は 24');
select public.zz_clear();
select public.zz_shops(1, 5);
select public.zz_save('nc-a', 1);
select is(public.zz_rounds(2), ' 1=1,2,3,4 1=5', 'D11: 5 軒の所は、2 組目が 1 軒');
select is(public.zz_check('nc-a', 1), '8|free|open', 'D11: 2 組目の finish ではまだ終わらない');
select is(public.zz_claim('nc-a'), '', 'D11: 後ろが無い時の claim は 0 行');
select is(public.zz_check('nc-a', 1), '8|free|done', 'D11: その claim で終わり');
select is(public.zz_calls(), 5, 'D11: 後ろが無い claim は数を使わない');
select public.zz_clear();
insert into private.zz_nc_shops values (1001, '151 m 先の店', null, null, 35.01 + 151 / 111320.0, 139), (2001, '149 m 先の店', null, null, 35.02 + 149 / 111320.0, 139);
select public.zz_save('nc-a', n) from generate_series(1, 2) n;
select is(public.zz_claim('nc-a'), '2=1', 'D11: 149 m 先の店は返り、151 m 先の店は返らない');
select is(public.zz_check('nc-a', 1), '0|free|done', 'D11: 近くに 1 軒も無い行は終わり');
select is(public.zz_calls(), 1, 'D11: 近くに 1 軒も無い行は数を使わない');

-- ===== D12: 1 時間 =====
select public.zz_clear();
select public.zz_shops(1, 8);
select public.zz_save('nc-a', 1);
select is(public.zz_claim('nc-a'), '1=1,2,3,4', 'D12: (下ごしらえ)取る');
update private.shop_name_checks set claimed_at = now() - interval '59 minutes 59 seconds';
select is(public.zz_claim('nc-a'), '', 'D12: 59 分 59 秒前に取った行は返らない');
update private.shop_name_checks set claimed_at = now() - interval '1 hour';
select is(public.zz_claim('nc-a'), '1=1,2,3,4', 'D12: 1 時間前に取った行は、同じ 4 軒で返る');

-- ===== D13: 終わった行は返らない =====
select is(public.zz_finish('nc-a', 'nc-a', 1, 1001), true, 'D13: (下ごしらえ)埋める');
update public.saved_places set shop_id = null, shop_name = null, genre = null, area = null, shop_latitude = null, shop_longitude = null;
select is(public.zz_claim('nc-a'), '', 'D13: 本人が名前を空にしても、終わった行は返らない');

-- ===== D14: 1 回に 40 軒まで =====
select public.zz_clear();
select public.zz_shops(n, 5) from generate_series(1, 12) n;
select public.zz_save('nc-a', n) from generate_series(1, 12) n;
select is(public.zz_claim('nc-a'), (select string_agg(n || '=1,2,3,4', ' ' order by n) from generate_series(1, 10) n), 'D14: 1 回に 10 店・40 軒まで(新しい順)');
select is(public.zz_calls(), :call_shops, 'D14: 1 日の数は 40');
select is(public.zz_claim('nc-a'), '11=1,2,3,4 12=1,2,3,4', 'D14: 次の 1 回で残りの 2 店');
-- 1 回に見る行は 50 まで
select public.zz_clear();
select public.zz_shops(51, 1);
select public.zz_save('nc-a', n) from generate_series(1, 51) n;
select is(public.zz_claim('nc-a'), '', 'D14: 近くに店の無い 50 行の後ろの行は、1 回目には見ない');
select is(public.zz_claim('nc-a'), '51=1', 'D14: 2 回目に進む');

-- ===== D15: 1 日の上限 =====
select public.zz_clear();
select public.zz_shops(n, 5) from generate_series(1, 12) n;
select public.zz_save('nc-a', n) from generate_series(1, 12) n;
create function public.zz_used(p_calls integer)
returns text
language plpgsql
as $f$
declare v text;
begin
  delete from private.shop_name_checks;
  delete from private.shop_name_check_days;
  insert into private.shop_name_check_days select d.day, p_calls from private.place_import_day(now()) d;
  v := public.zz_claim('nc-a');
  return (case when v = '' then 0 else cardinality(regexp_split_to_array(v, '[ ,]')) end) || '軒|' || public.zz_calls()
    || '|' || (select count(*) from private.shop_name_checks);
end
$f$;
select is(public.zz_used(0), '40軒|40|10', 'D15: 残り 160 なら 40 軒');
select is(public.zz_used(:day_calls - 40), '40軒|160|10', 'D15: 残り 40 なら 40 軒で、ちょうど 160');
select is(public.zz_used(:day_calls - 6), '4軒|158|1', 'D15: 残り 6 なら 1 組だけ(2 組目を割らない)');
select is(public.zz_used(:day_calls - 4), '4軒|160|1', 'D15: 残り 4 なら 1 組');
select is(public.zz_used(:day_calls - 3), '0軒|157|0', 'D15: 残り 3 なら 0 軒(組を割らず、印も付けない)');
select is(public.zz_used(:day_calls), '0軒|160|0', 'D15: 残り 0 なら 0 軒');
-- 別の人とも合わせて数える
select public.zz_save('nc-b', 1);
select is(public.zz_used(:day_calls - 4), '4軒|160|1', 'D15: (下ごしらえ)a が残りを使い切る');
select is(public.zz_claim('nc-b'), '', 'D15: 上限は全員で 1 つ');

-- ===== D15b: 1 人の 1 日の上限 =====
select public.zz_clear();
select public.zz_shops(n, 12) from generate_series(1, 21) n;
select public.zz_save('nc-a', n) from generate_series(1, 21) n;
select public.zz_save('nc-b', 1);
-- 本人の、今日取った軒数。
create function public.zz_user_calls(p_sub text)
returns integer
language sql
as $f$
  select coalesce(sum(c.day_calls), 0)::integer from private.shop_name_checks c join public.saved_places s on s.id = c.saved_place_id
   where s.user_id = p_sub and c.day = (select d.day from private.place_import_day(now()) d)
$f$;
select is(public.zz_claim('nc-a'), (select string_agg(n || '=1,2,3,4', ' ' order by n) from generate_series(1, 10) n), 'D15b: 1 回目は 40 軒');
select is(public.zz_finish('nc-a', 'nc-a', 1, null), false, 'D15b: (下ごしらえ)1 店だけ結果が来る');
select is(public.zz_claim('nc-a'), (select string_agg(n || '=1,2,3,4', ' ' order by n) from generate_series(11, 20) n), 'D15b: 2 回目も 40 軒');
select is(public.zz_user_calls('nc-a') || '|' || public.zz_calls(), :user_day_calls || '|' || :user_day_calls, 'D15b: 結果が来た行の分も残り、本人の数は 80');
select is(public.zz_claim('nc-a'), '', 'D15b: 3 回目は、全員の残りが在っても 0 行');
select is(public.zz_check('nc-a', 21), 'none', 'D15b: 上限の後の claim は、確かめの行を書かない');
select is(public.zz_claim('nc-b'), '1=1,2,3,4', 'D15b: 別の人は取れる');
update private.shop_name_checks set day_calls = 1 where saved_place_id = public.zz_id('nc-a', 1);
select is(public.zz_claim('nc-a'), '', 'D15b: 本人の残り 3 なら 0 軒(組を割らない)');
update private.shop_name_checks set day = day - 1;
select is(public.zz_claim('nc-a'), '21=1,2,3,4 1=5,6,7,8', 'D15b: 前の日の数は、本人の今日の残りに入らない');
select is(public.zz_finish('nc-a', 'nc-a', 1, null), false, 'D15b: (下ごしらえ)結果が来る');
select is(public.zz_claim('nc-a') || '|' || public.zz_user_calls('nc-a'), '1=9,10,11,12|12', 'D15b: 同じ行は、前の日の数を捨て、同じ日の数を足す');

-- ===== D16: 日の区切り =====
delete from private.shop_name_checks;
delete from private.shop_name_check_days;
insert into private.shop_name_check_days select d.day - 1, :day_calls from private.place_import_day(now()) d;
select is(public.zz_claim('nc-b'), '1=1,2,3,4', 'D16: 前の日の数は、今日の残りに入らない');
select is((select array_agg(t.day || ':' || t.calls) from private.shop_name_check_days t), (select array[d.day || ':4'] from private.place_import_day(now()) d),
  'D16: 数を足す時に、前の日の行が消える');

-- ===== D17: 店データが空 =====
select public.zz_clear();
select public.zz_save('nc-a', 1);
delete from private.zz_nc_shops;
select is(public.zz_claim('nc-a'), '', 'D17: 店データが空なら 0 行');
select is(public.zz_check('nc-a', 1), 'none', 'D17: 店データが空の間は、終わりにしない');
insert into private.zz_nc_shops values (9007199254740991, '東京の店', '和食', '丸の内', 35.6812, 139.7671);
select public.zz_shops(1, 1);
select is(public.zz_claim('nc-a'), '1=1', 'D17: 店データが入った後に返る');

-- ===== D18: 並び =====
select public.zz_clear();
select public.zz_shops(n, 5) from generate_series(1, 5) n;
select public.zz_save('nc-a', n) from generate_series(1, 5) n;
insert into private.shop_name_checks (saved_place_id, tried, claimed_at) values
  (public.zz_id('nc-a', 1), 0, now() - interval '2 hours'),
  (public.zz_id('nc-a', 2), 4, null),
  (public.zz_id('nc-a', 4), 0, null);
select is(public.zz_claim('nc-a'), '3=1,2,3,4 4=1,2,3,4 5=1,2,3,4 2=5 1=1,2,3,4',
  'D18: 確かめた軒数の少ない順 → 新しい順で、終わらなかった行は軒数に関わらず最後');

-- ===== D19: 消える =====
select is((select count(*)::int from private.shop_name_checks), 5, 'D19: (下ごしらえ)確かめの行は 5 つ');
delete from public.saved_places where id = public.zz_id('nc-a', 1);
select is((select count(*)::int from private.shop_name_checks), 4, 'D19: 保存した店を消すと、確かめの行も消える');
select public.zz_save('nc-b', 1);
select is(public.zz_claim('nc-b'), '1=1,2,3,4', 'D19: (下ごしらえ)別の人の確かめの行');
set local role authenticated;
select public.zz_claims('nc-a');
select lives_ok($$select public.begin_withdrawal()$$, 'D19: begin_withdrawal が通る');
select lives_ok($$select public.finish_withdrawal()$$, 'D19: finish_withdrawal が通る');
set local role postgres;
select is((select array_agg(c.saved_place_id) from private.shop_name_checks c), array[public.zz_id('nc-b', 1)], 'D19: 退会で本人の確かめの行だけが消える');

select * from finish();
rollback;

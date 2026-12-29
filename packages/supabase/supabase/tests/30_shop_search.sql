-- shop-search(39 本目。harema#454): 店のデータの表と関数の権限(Q-1)・ログインと同意の門(Q-2)・候補の検索(Q-3)・
-- 書いた字のままの店名と場所(Q-4)・番号の店(Q-5)・近くの店(Q-6)・データの入れ替え(Q-7)。
-- 入れ替えと検索の同時の動きは 1 つの接続では見られないので、ここでは「volatile で、鍵の文が在る」だけを見る(Q-1)。
-- 104 万件での速さと実在の店は tools/shop-data/check.sql。ここの店は全部架空。
--
-- 同意の門は、初めの権限と「同意の行の無い人」だけを本物の関数で見て、その後 private.shop_fields_ok() を設定値 zz.agreed に置き換える
-- (改定の番号と適用の日時が変わっても、ここは変わらない。本物の門の真偽は 29 が見る)。
begin;
-- 裏の表が無い時の drop の知らせを出さない
set local client_min_messages = warning;
select plan(105);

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
-- 候補の番号を順に「,」でつないだ字。
create function public.zz_ids(p_query text)
returns text
language sql
as $f$
  select coalesce(string_agg(c.value ->> 'shopDataId', ',' order by c.ordinality), '')
    from jsonb_array_elements(public.search_shops(p_query) -> 'shops') with ordinality c
$f$;
-- 書いた字のままの店名と場所(店名|場所)。
create function public.zz_typed(p_query text)
returns text
language sql
as $f$
  select (r.t ->> 'shopName') || '|' || coalesce(r.t ->> 'area', 'null')
    from (select public.search_shops(p_query) -> 'typed' as t) r
$f$;
grant execute on function public.zz_claims(text, interval), public.zz_ids(text), public.zz_typed(text) to public;

-- 表 2 つの守り(RLS の有無・policy の数・4 役の権限の数)。入れ替えの前後で同じ物を見る。
create function public.zz_guard()
returns text
language sql
as $f$
  select string_agg(concat_ws(' ', c.relname, c.relrowsecurity,
           (select count(*) from pg_policy p where p.polrelid = c.oid),
           (select count(*) from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
             where a.grantee = 0 or pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role'))), ',' order by c.relname)
    from pg_class c
   where c.oid in ('private.shops'::regclass, 'private.shop_spots'::regclass)
$f$;
-- 中身の印。入れ替えが途中で止まった時に、前のデータが残っているかを見る。
create function public.zz_data()
returns text
language sql
as $f$
  select md5((select coalesce(string_agg(s::text, ';' order by s.id), '') from private.shops s)
          || (select coalesce(string_agg(p::text, ';' order by p.id), '') from private.shop_spots p))
$f$;
-- 入れ替えを 1 回。p_spots・p_shops は values の中身、件数は照らす値。
create function public.zz_swap(p_spots text, p_shops text, p_spot_count integer, p_shop_count integer)
returns void
language plpgsql
as $f$
begin
  perform private.shop_data_begin();
  execute 'insert into private.shop_spots_next (id, label, words) values ' || p_spots;
  execute 'insert into private.shops_next (id, lat, lng, spot, score, name, genre) values ' || p_shops;
  perform private.shop_data_commit(p_spot_count, p_shop_count);
end
$f$;

-- ===== Q-1: 権限と形 =====
select is(public.zz_guard(), 'shop_spots t 0 0,shops t 0 0', 'Q-1: 表 2 つは RLS 有効・policy 0・PUBLIC と 3 役の権限 0');
select is(
  (select count(*)::int from private.shops) + (select count(*)::int from private.shop_spots), 0,
  'Q-1: migration を当てただけの間は空');
select is(
  (select count(*)::int
     from unnest(array['anon', 'authenticated', 'service_role']) r(role), unnest(array['private.shops', 'private.shop_spots']) t(name),
          unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p(priv)
    where has_table_privilege(r.role, t.name, p.priv)), 0,
  'Q-1: anon・authenticated・service_role は、表に何もできない');
select is(
  (select array_agg(p.proname::text order by p.proname)
     from pg_proc p
    where p.pronamespace = 'private'::regnamespace
      and p.proname in ('shop_key', 'shop_grams', 'shop_tokens', 'is_shop_area', 'find_shop_ids', 'find_shops_near', 'shop_data_begin', 'shop_data_commit')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not has_function_privilege('service_role', p.oid, 'EXECUTE')
      and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)
      and p.proconfig @> array['search_path=""']),
  array['find_shop_ids', 'find_shops_near', 'is_shop_area', 'shop_data_begin', 'shop_data_commit', 'shop_grams', 'shop_key', 'shop_tokens'],
  'Q-1: private の 8 つの関数は、PUBLIC と 3 役の EXECUTE なし・search_path 空');
select is(
  (select string_agg(concat_ws(' ', p.proname, p.prosecdef, p.proconfig @> array['search_path=""'],
            has_function_privilege('authenticated', p.oid, 'EXECUTE'),
            has_function_privilege('anon', p.oid, 'EXECUTE'),
            has_function_privilege('service_role', p.oid, 'EXECUTE'),
            exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)), ',' order by p.proname)
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('search_shops', 'get_shop')),
  'get_shop t t t f f f,search_shops t t t f f f',
  'Q-1: search_shops・get_shop は SECURITY DEFINER・search_path 空・EXECUTE は authenticated だけ');
select is(
  (select string_agg(concat_ws(' ', p.proname, p.provolatile,
            strpos(p.prosrc, 'private.session_ok()') between 1
              and strpos(p.prosrc, 'perform 1 from private.shops, private.shop_spots limit 0;')), ',' order by p.proname)
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('search_shops', 'get_shop')),
  'get_shop v t,search_shops v t',
  'Q-1: 2 つの関数が volatile で、鍵の文が在る(門の後)');
select ok(
  (select strpos(p.prosrc, 'private.shop_fields_ok()') < strpos(p.prosrc, 'limit 0;')
          and strpos(p.prosrc, 'invalid query') < strpos(p.prosrc, 'limit 0;')
          and strpos(p.prosrc, 'limit 0;') < strpos(p.prosrc, 'private.is_shop_area(')
     from pg_proc p where p.oid = 'public.search_shops(text)'::regprocedure),
  'Q-1: search_shops の鍵の文は、同意と字の検証の後・表を読む前');
-- 同じ接続は同じ鍵を何度でも取れるので、4 つ目を断る動き(54000)は 1 つの接続では試せない。在る事と順だけを見る。
select ok(
  (select strpos(p.prosrc, 'pg_try_advisory_xact_lock') between 1 and strpos(p.prosrc, 'limit 0;')
     from pg_proc p where p.oid = 'public.search_shops(text)'::regprocedure),
  'Q-1: search_shops は、1 人 3 つまでの枠を、鍵の文より前に取る');
select is(
  (select count(*)::int
     from unnest(array['public.search_shops(text)', 'public.get_shop(bigint)', 'private.shop_data_begin()', 'private.shop_data_commit(integer, integer)',
                       'private.find_shops_near(double precision, double precision, integer, integer)']) f(name)
    where obj_description(f.name::regprocedure, 'pg_proc') is not null), 5, 'Q-1: 呼ぶ所の在る 5 つの関数に説明が在る');
select ok(obj_description('private.shops'::regclass) is not null and obj_description('private.shop_spots'::regclass) is not null, 'Q-1: 表 2 つに説明が在る');

set local role anon;
select throws_ok($$select public.search_shops('架空')$$, '42501', null, 'Q-1: anon は search_shops を呼べない');
select throws_ok($$select * from public.get_shop(1)$$, '42501', null, 'Q-1: anon は get_shop を呼べない');
set local role authenticated;
select throws_ok($$select * from private.shops$$, '42501', null, 'Q-1: authenticated の直の select(店)は 42501');
select throws_ok($$select * from private.shop_spots$$, '42501', null, 'Q-1: authenticated の直の select(場所)は 42501');
select throws_ok($$select * from private.find_shops_near(35, 139, 300, 1)$$, '42501', null, 'Q-1: authenticated は find_shops_near を呼べない');
select throws_ok($$select private.shop_data_begin()$$, '42501', null, 'Q-1: authenticated は shop_data_begin を呼べない');
select throws_ok($$select private.shop_data_commit(0, 0)$$, '42501', null, 'Q-1: authenticated は shop_data_commit を呼べない');

-- ===== Q-2: 門(本物の shop_fields_ok。同意の行の無い人) =====
select public.zz_claims('ss-none');
select throws_ok($$select public.search_shops('架空')$$, '42501', 'consent_required', 'Q-2: 同意の行の無い人の search_shops は 42501(本物の門)');
select throws_ok($$select public.search_shops('')$$, '42501', 'consent_required', 'Q-2: 門は字の検証より先');
select lives_ok($$select * from public.get_shop(1)$$, 'Q-2: get_shop は同意を見ない');
set local role postgres;

create or replace function private.shop_fields_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $f$ select coalesce(current_setting('zz.agreed', true), '') = 'on' $f$;

set local role authenticated;
select throws_ok($$select public.search_shops('架空')$$, '42501', 'consent_required', 'Q-2: 未同意は 42501');
select set_config('zz.agreed', 'on', true);
select is(public.search_shops('架空') -> 'shops', '[]'::jsonb, 'Q-2: 同意した人には通る。データを入れる前は 0 件');
select public.zz_claims('ss-a', interval '31 days');
select throws_ok($$select public.search_shops('架空')$$, 'P0001', 'not authenticated', 'Q-2: 31 日前のログインは search_shops を断る');
select throws_ok($$select * from public.get_shop(1)$$, 'P0001', 'not authenticated', 'Q-2: 31 日前のログインは get_shop を断る');
set local role postgres;
insert into private.user_revocations (sub, not_before) values ('ss-a', now());
set local role authenticated;
select public.zz_claims('ss-a');
select throws_ok($$select public.search_shops('架空')$$, 'P0001', 'not authenticated', 'Q-2: 失効したログインは search_shops を断る');
select throws_ok($$select * from public.get_shop(1)$$, 'P0001', 'not authenticated', 'Q-2: 失効したログインは get_shop を断る');
set local role postgres;
delete from private.user_revocations where sub = 'ss-a';

-- ===== 架空のデータ =====
-- 場所の語は、画面に出す名(駅か「県 + 郡市」)・都道府県・市区町村・町名(武蔵)。
select lives_ok($t$select public.zz_swap(
  $$ (1, '恵比寿', '{恵比寿,東京都,東京,渋谷区,渋谷}'),
     (2, '代官山', '{代官山,恵比寿,東京都,東京,渋谷区,渋谷}'),
     (3, '中目黒', '{中目黒,東京都,東京,目黒区,目黒}'),
     (4, '新宿', '{新宿,東京都,東京,新宿区}'),
     (5, '銀座', '{銀座,東京都,東京,中央区}'),
     (6, '武蔵小山', '{武蔵小山,武蔵,東京都,東京,品川区}'),
     (7, '長野県北佐久郡', '{長野県,長野,北佐久郡}'),
     (8, '霞ヶ関', '{霞ケ関,東京都,東京,千代田区}') $$,
  $$ (9007199254740991, 36350000, 138600000, 7, 99, '山の店', 'カフェ'),
     (11, 35690000, 139700000, 4, 90, 'ためし', null),
     (15, 35690000, 139700000, 4, 80, 'ためし処', null),
     (1, 35651234, 139701234, 2, 70, '架空', 'イタリアン'),
     (2, 35646000, 139710000, 1, 70, 'AFURI', 'ラーメン'),
     (3, 35644000, 139698000, 3, 60, 'ＡＦＵＲＩ', 'ラーメン'),
     (20, 35690000, 139700000, 4, 60, '麺屋武蔵', 'ラーメン'),
     (21, 35690000, 139700000, 4, 60, '鮨 銀座 本店', '鮨'),
     (22, 35671000, 139765000, 5, 55, '鮨 青', '鮨'),
     (23, 35671000, 139765000, 8, 55, '霞ヶ関食堂', null),
     (24, 35671000, 139765000, 5, 55, '銀座 架', null),
     (10, 35690000, 139700000, 4, 50, 'ためし', null),
     (14, 35690000, 139700000, 4, 45, 'おためし処', null),
     (16, 35690000, 139700000, 4, 40, '新ためし大食堂', null),
     (12, 35690000, 139700000, 4, 10, 'ためし食堂', null),
     (13, 35690000, 139700000, 4, 5, 'ためし亭', null),
     (30, 40680100, 140500000, 7, 9, '近い店', null),
     (32, 40679000, 140500000, 7, 9, '同じ所 2', null),
     (31, 40679000, 140500000, 7, 1, '同じ所 1', 'バー'),
     (33, 40677300, 140500000, 7, 9, '290 m の店', null),
     (34, 40677000, 140500000, 7, 9, '322 m の店', null) $$
  || (select string_agg(format(', (%s, 43000000, 141000000, 7, 1, ''並び%s'', null)', n, n), '') from generate_series(100, 159) n),
  8, 81)$t$, 'Q-3: 架空の 81 件を入れる');

set local role authenticated;
select public.zz_claims('ss-a');

-- ===== Q-3: 候補の検索 =====
select is(public.zz_ids('ためし'), '11,10,15,13,12,14',
  'Q-3: 完全一致(score の順)→ 頭から(短い順・score の順)→ 途中。6 件まで(7 件目の途中一致は出ない)');
select is(
  public.search_shops('架空') -> 'shops',
  '[{"shopDataId": "1", "shopName": "架空", "genre": "イタリアン", "area": "代官山", "position": {"lat": 35.651234, "lng": 139.701234}}]'::jsonb,
  'Q-3: 1 件の形(番号は文字・緯度経度は度・2 字の店名を引ける)');
select is(public.search_shops('山の店') -> 'shops' -> 0 ->> 'shopDataId', '9007199254740991', 'Q-3: 一番大きい番号も、誤差なく文字で返る');
select is(public.search_shops('ためし処') -> 'shops' -> 0 -> 'genre', 'null'::jsonb, 'Q-3: ジャンルの無い店は null');
select is(public.zz_ids(v.q), v.ids, 'Q-3: ' || v.name)
from (values
  ('タメシ', '11,10,15,13,12,14', 'カタカナで打っても同じ'),
  ('ﾀﾒｼ', '11,10,15,13,12,14', '半角のカタカナで打っても同じ'),
  ('た・め・し', '11,10,15,13,12,14', '記号を挟んでも同じ'),
  ('  ためし　 ', '11,10,15,13,12,14', '前後の空白は見ない'),
  ('afuri', '2,3', '英字の大小と全角半角を揃える(店の名の側も)'),
  ('霞ケ関食堂', '23', 'ヶとケを揃える'),
  ('架空 恵比寿', '1', '店名 地名(近くの駅の名でも当たる)'),
  ('架空　渋谷区', '1', '店名 地名(全角の空白・市区町村)'),
  ('架空 新宿', '', '違う地名の店は出ない'),
  ('渋谷 架空', '1', '地名 店名'),
  ('架空 東京都 渋谷区', '1', '店名 県 市'),
  ('架空 長野県 渋谷区', '', '県と市の両方に当たる店だけ'),
  ('架空 代官山駅', '1', '○○駅'),
  ('AFURI 中目黒', '3', '店名 地名は、その場所の店だけ'),
  ('AFURI中目黒', '3', '続けて書いた地名'),
  ('麺屋 武蔵', '20', '空白で分けて書いた店名'),
  ('鮨 銀座', '22,21', '駅の名が付く時は、その近くの店を、つないだ名の店より先に出す'),
  ('食堂 ためし', '12,16', '語の順が違っても、全部を含む店は出る(短い名が先)'),
  ('無い店の名', '', '無い店は 0 件'),
  ('・・・', '', '記号だけの字は 0 件'),
  ('架', '1', '1 字は、頭の字だけで引ける(途中に在る店は出ない)')
) v(q, ids, name);
select is(
  (select count(*)::int from jsonb_array_elements(public.search_shops('並び') -> 'shops')), 6, 'Q-3: 60 件が当たっても 6 件まで');
select throws_ok(format('select public.search_shops(%L)', v.q), '22023', 'invalid query', 'Q-3: ' || v.name)
from (values
  (repeat('あ', 101), '101 字は 22023'),
  ('', '空は 22023'),
  (' 　 ', '空白だけは 22023'),
  (null, 'null は 22023'),
  (repeat(' ', 1000) || 'あ', '整える前に 1,000 字を超える物は 22023')
) v(q, name);
select lives_ok(format('select public.search_shops(%L)', repeat('あ', 100)), 'Q-3: 100 字は通る');
select lives_ok($$select public.search_shops('a b c d e f g h 恵比寿')$$, 'Q-3: 語が 6 つ以上でも通る');

-- ===== Q-4: 書いた字のままの店名と場所 =====
select is(public.zz_typed(v.q), v.typed, 'Q-4: ' || v.name)
from (values
  ('架空 恵比寿', '架空|恵比寿', '末尾の地名を場所に分ける'),
  ('架空 本店', '架空 本店|null', '地名でない語は店名に残す'),
  ('架空 代官山駅', '架空|代官山', '「駅」を除いて場所にする'),
  ('麺屋 武蔵', '麺屋 武蔵|null', 'つないだ名の店が在り、駅の名でなければ全部が店名'),
  ('架空 恵' || repeat('・', 38) || '比寿', '架空 恵' || repeat('・', 38) || '比寿|null', '場所が 41 字なら分けない'),
  ('架空 恵' || repeat('・', 37) || '比寿', '架空|恵' || repeat('・', 37) || '比寿', '場所が 40 字なら分ける'),
  ('架空 東京都 恵' || repeat('・', 38) || '比寿', '架空 東京都 恵' || repeat('・', 38) || '比寿|null', '県が前に在っても、場所が 41 字なら全部を店名に残す'),
  ('架空 東京都 渋谷区', '架空|渋谷区', '県の語は店名から除く'),
  ('架空 & 恵 恵比寿', '架空 & 恵|恵比寿', '記号だけの語も店名に残す'),
  ('架空 - 恵比寿', '架空|恵比寿', '店名と地名の間の記号は残さない'),
  ('恵比寿', '恵比寿|null', '地名だけなら店名のまま'),
  ('  架空 　 恵比寿 ', '架空|恵比寿', '続いた空白は 1 つに見る')
) v(q, typed, name);
select is(public.zz_ids('架空 恵' || repeat('・', 38) || '比寿'), '1', 'Q-4: 場所を分けない時も、探す方は地名として探す');

-- ===== Q-5: 番号の店 =====
select is(
  (select pg_get_function_result('public.get_shop(bigint)'::regprocedure)),
  'TABLE(shop_name text, genre text, area text, latitude double precision, longitude double precision)', 'Q-5: 列の名前と型');
select results_eq(
  $$select * from public.get_shop(1)$$,
  $$values ('架空'::text, 'イタリアン'::text, '代官山'::text, 35.651234::double precision, 139.701234::double precision)$$, 'Q-5: 1 件を返す');
select is((select count(*)::int from public.get_shop(999)), 0, 'Q-5: 無い番号は 0 行');
select is((select count(*)::int from public.get_shop(null)), 0, 'Q-5: null は 0 行');
set local role postgres;

-- ===== Q-6: 近くの店 =====
create function public.zz_near(p_lat double precision, p_lng double precision, p_radius integer, p_limit integer)
returns text
language sql
as $f$
  select coalesce(string_agg(n.shop_id::text, ',' order by n.ordinality), '')
    from private.find_shops_near(p_lat, p_lng, p_radius, p_limit) with ordinality
      n(shop_id, name, genre, area, lat, lng, distance_m, ordinality)
$f$;
select is(public.zz_near(40.6799, 140.5, 300, 50), '30,31,32,33', 'Q-6: 近い順、同じ距離は番号の順。0.01 度の枠の境をまたぐ店(30)も入る');
select is(public.zz_near(40.6799, 140.5, 10000, 50), '30,31,32,33', 'Q-6: 半径は 300 m までに丸める');
select is(public.zz_near(40.6799, 140.5, 150, 50), '30,31,32', 'Q-6: 半径の外は入らない');
select is(public.zz_near(40.6799, 140.5, 300, 2), '30,31', 'Q-6: 件数の上限');
select is((select count(*)::int from private.find_shops_near(43, 141, 300, 1000)), 50, 'Q-6: 件数は 50 件までに丸める');
select is(public.zz_near(43, 141, 300, -1), '', 'Q-6: 負の件数は 0 行');
select results_eq(
  $$select * from private.find_shops_near(40.679, 140.5, 10, 1)$$,
  $$values (31::bigint, '同じ所 1'::text, 'バー'::text, '長野県北佐久郡'::text, 40.679::double precision, 140.5::double precision, 0)$$, 'Q-6: 返す列');
select is(public.zz_near(v.lat, v.lng, 300, 50), '', 'Q-6: ' || v.name || 'は 0 行')
from (values
  (10.0, 140.5, '範囲の外の緯度'), (40.68, 100.0, '範囲の外の経度'), (null, 140.5, 'null の緯度'), (40.68, null, 'null の経度')
) v(lat, lng, name);

-- ===== Q-7: 入れ替え =====
create temporary table zz_before as select public.zz_data() as data;
\set spot '(1, ''恵比寿'', ''{恵比寿}'')'
\set shop '(5, 35646000, 139710000, 1, 9, ''新しい店'', null)'
select throws_ok(
  format('select public.zz_swap(%L, %L, %s, %s)', v.spots, v.shops, v.n_spots, v.n_shops), v.code, v.message, 'Q-7: ' || v.name)
from (values
  (:'spot', :'shop', 2, 1, 'P0001', 'shop data: count mismatch', '場所の件数違いで例外'),
  (:'spot', :'shop', 1, 2, 'P0001', 'shop data: count mismatch', '店の件数違いで例外'),
  (:'spot', '(5, 35646000, 139710000, 2, 9, ''新しい店'', null)', 1, 1, 'P0001', 'shop data: unknown spot', '知らない場所を指す店で例外'),
  ('(1, ''恵比寿'', ''{えびす}'')', :'shop', 1, 1, 'P0001', 'shop data: words are not normalized', '揃っていない語で例外'),
  ('(1, ''恵比寿'', ''{""}'')', :'shop', 1, 1, 'P0001', 'shop data: words are not normalized', '空の語で例外'),
  (:'spot', '(0, 35646000, 139710000, 1, 9, ''新しい店'', null)', 1, 1, '23514', null, '番号 0 で例外'),
  (:'spot', '(9007199254740992, 35646000, 139710000, 1, 9, ''新しい店'', null)', 1, 1, '23514', null, 'JS の数で誤差の出る番号で例外'),
  (:'spot', :'shop' || ',' || :'shop', 1, 2, '23505', null, '同じ番号の 2 行で例外')
) v(spots, shops, n_spots, n_shops, code, message, name);
select is(public.zz_data(), (select data from zz_before), 'Q-7: 例外の後も、前のデータの中身が残る');
select ok(to_regclass('private.shops_next') is null and to_regclass('private.shop_spots_next') is null, 'Q-7: 例外の後に、裏の表が残らない');

select public.zz_swap(:'spot', :'shop', 1, 1);
select results_eq($$select id, name from private.shops$$, $$values (5::bigint, '新しい店'::text)$$, 'Q-7: 入れ替わり、前の店は残らない');
select public.zz_swap(:'spot', '(6, 35646000, 139710000, 1, 9, ''次の店'', null)', 1, 1);
select results_eq($$select id, name from private.shops$$, $$values (6::bigint, '次の店'::text)$$, 'Q-7: 続けてもう一度入れ替わる');
select ok(to_regclass('private.shops_next') is null and to_regclass('private.shop_spots_next') is null, 'Q-7: 入れ替えの後に、裏の表が残らない');
select is(public.zz_guard(), 'shop_spots t 0 0,shops t 0 0', 'Q-7: 入れ替えの後の表でも RLS 有効・policy 0・権限 0');
select ok(obj_description('private.shops'::regclass) is not null and obj_description('private.shop_spots'::regclass) is not null, 'Q-7: 入れ替えの後の表にも説明が在る');
set local role authenticated;
select throws_ok($$select * from private.shops$$, '42501', null, 'Q-7: 入れ替えの後も authenticated の直の select は 42501');
select is(public.zz_ids('次の店'), '6', 'Q-7: 入れ替えの後の検索は、新しい店を返す');
set local role postgres;

select * from finish();
rollback;

-- shared-list-shops(42 本目 20270101000001。harema#509): 一時リストの店の名前・ジャンル・場所と、Google の番号の無い店。
-- 改定の行(規約 5・ポリシー 9)は 43 本目が足す。この検査は、その行を消してから、仮の行を now() からの相対で自分で入れる
-- (43 本目の在る木と無い木・本物の適用の日時の前後のどれでも同じ結果になる。27・32 の形)。
-- 利用者: sl-<同意した規約><同意したポリシー>。sl-59 = 持ち主・sl-r59 = 同意した受け手・sl-48 = 未同意の人(持ち主としても受け手としても使う)。
-- 店の名前・場所・座標は、どれも作り物。
begin;
select plan(137);

delete from private.legal_revisions where (doc = 'terms' and version >= 5) or (doc = 'privacy' and version >= 9);
update private.legal_revisions set effective_at = now() - interval '2 hours' where effective_at > now() - interval '2 hours';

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
-- その人のログインで文を 1 つ流して結果を文字で返し、必ず元に戻す。通れば「ok <行の数>」、誤りなら SQLSTATE(29・32 の形)。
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
  return case when sqlstate = 'ZZ000' then sqlerrm else sqlstate || case when sqlstate in ('22023', 'P0001') then ' ' || sqlerrm else '' end end;
end;
$f$;
-- その人のログインで一時リストを作り、入った行を 1 つの文にして返す。誤りなら SQLSTATE。上限 2 個に当たらないよう先に自分の物を消し、最後に全部を元に戻す。
create function public.zz_made(p_sub text, p_items jsonb)
returns text
language plpgsql
as $f$
declare
  v_list uuid;
  v_out text;
begin
  perform public.zz_claims(p_sub);
  delete from public.shared_lists where user_id = p_sub;
  select c.id into v_list from public.create_shared_list('作る', 30, p_items) c;
  select string_agg(concat_ws(':', slp.position,
           case when slp.saved_place_id is not null then 'saved' end, case when slp.place_id is not null then 'place' end, slp.shop_id,
           slp.shop_name, slp.genre, slp.area, slp.shop_latitude::real, slp.shop_longitude::real, slp.memo), ' / ' order by slp.position)
    into v_out
    from public.shared_list_places slp where slp.shared_list_id = v_list;
  raise exception using errcode = 'ZZ000', message = coalesce(v_out, '-');
exception when others then
  return case when sqlstate = 'ZZ000' then sqlerrm else sqlstate || case when sqlstate in ('22023', 'P0001') then ' ' || sqlerrm else '' end end;
end;
$f$;
grant execute on function public.zz_claims(text, interval), public.zz_try(text, text), public.zz_made(text, jsonb) to public;
-- 仮の 2 行の適用の日時を置き直す(postgres で呼ぶ。null なら行を消す)
create function public.zz_effective(p_terms timestamptz, p_privacy timestamptz) returns void language sql
as $f$
  delete from private.legal_revisions where (doc = 'terms' and version = 5) or (doc = 'privacy' and version = 9);
  insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
  select v.doc, v.version, current_date, v.at, true, false, array['仮'], array['tmp']
    from (values ('terms', 5, p_terms), ('privacy', 9, p_privacy)) v(doc, version, at) where v.at is not null
$f$;
-- 見る画面の行を 1 つの文にする(位置:番号:名前:ジャンル:場所:緯度:経度。null は -)
create function public.zz_view(p_list text) returns text language sql
as $f$
  select string_agg(concat_ws(':', v.position, coalesce(v.google_place_id, '-'), coalesce(v.shop_name, '-'), coalesce(v.genre, '-'), coalesce(v.area, '-'),
                              coalesce(v.shop_latitude::text, '-'), coalesce(v.shop_longitude::text, '-')), ' / ' order by v.position)
    from public.shared_lists l, public.shared_list_view(l.token) v where l.name = p_list
$f$;

insert into public.profiles (id, username)
select 'sl-' || c, 'sl' || c from unnest(array['36', '48', '58', '49', '59', 'r59', 'x59', 'none']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('sl-36', 3, 6, now()), ('sl-48', 4, 8, now()), ('sl-58', 5, 8, now()), ('sl-49', 4, 9, now()),
       ('sl-59', 5, 9, now()), ('sl-r59', 5, 9, now()), ('sl-x59', 5, 9, now());
insert into public.places (id, google_place_id, latitude, longitude)
select ('b9000000-0000-0000-0000-00000000000' || n)::uuid, 'zz-sl-' || n, 35, 139 from generate_series(1, 6) n;

-- 店データ(作り物。表の持ち主の postgres が直に入れる)
insert into private.shop_spots (id, label, words) values (1, '見本町', array[private.shop_key('見本町')]);
insert into private.shops (id, lat, lng, spot, score, name, genre) values
  (987654501, 35100000, 139100000, 1, 1, '見本の酒場', '居酒屋'), (987654502, 35200000, 139200000, 1, 1, '見本の食堂', null);

-- 保存した店(どの人にも同じ 3 つ): 1 = 番号と名前・2 = 番号なし(書いた字)・3 = 番号なし(店データ)
create function public.zz_saved(p_user text, p_n integer) returns uuid language sql immutable
as $f$ select md5('zz-sl-saved:' || p_user || ':' || p_n)::uuid $f$;
grant execute on function public.zz_saved(text, integer) to public;
insert into public.saved_places (id, user_id, place_id, shop_id, shop_name, genre, area, shop_latitude, shop_longitude, status, memo, source_text, source_title)
select public.zz_saved(u, v.n), u, v.place_id::uuid, v.shop_id, v.shop_name, v.genre, v.area, v.lat, v.lng, 'no_thanks', '印memo' || u, v.src, v.title
  from unnest(array['sl-36', 'sl-48', 'sl-58', 'sl-49', 'sl-59']) u
  cross join (values
    (1, 'b9000000-0000-0000-0000-000000000001', null::bigint, 'ためし一号', '和食', '架空町', null::numeric, null::numeric, 'https://example.com/a', '題A'),
    (2, null, null, 'ためし二号', null, null, null, null, '印source', null),
    (3, null, 987654502, '見本の食堂', null, '見本町', 35.2, 139.2, null, null)
  ) v(n, place_id, shop_id, shop_name, genre, area, lat, lng, src, title);

-- ===== 構造 =====
select is(
  (select array_agg(a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text order by a.attnum)
     from pg_attribute a where a.attrelid = 'public.shared_list_places'::regclass and a.attnum > 0 and not a.attisdropped),
  array['shared_list_id:uuid:true', 'position:smallint:true', 'saved_place_id:uuid:false', 'memo:text:false', 'place_id:uuid:false', 'id:uuid:true',
        'shop_id:bigint:false', 'shop_name:text:false', 'genre:text:false', 'area:text:false', 'shop_latitude:numeric(10,7):false', 'shop_longitude:numeric(10,7):false'],
  'S-1: shared_list_places の列と型・place_id は null 可・id は not null');
select is(
  (select array_agg(indexname::text order by indexname) from pg_indexes where schemaname = 'public' and tablename = 'shared_list_places' and indexdef like '% WHERE %'),
  array['shared_list_places_saved_key', 'shared_list_places_shop_key'], 'S-1: 部分一意は saved_place_id と shop_id の 2 つ');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
    where a.attrelid = 'public.shared_list_places'::regclass and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')),
  array['memo'], 'S-1: UPDATE できるのは memo だけ(足した列と id は書き換えられない)');
select is(
  (select count(*)::int from pg_attribute a cross join unnest(array['anon', 'service_role']) r
    where a.attrelid = 'public.shared_list_places'::regclass and a.attnum > 0 and not a.attisdropped
      and has_column_privilege(r, a.attrelid, a.attnum, 'SELECT, INSERT, UPDATE, REFERENCES')),
  0, 'S-1: anon と service_role は、どの列の権限も無い');

-- ===== T-9: 新しい関数の権限と設定 =====
create temp table zz_fn on commit drop as
select oid, oid::regprocedure::text as sig, prosecdef, proconfig, proacl, proowner from pg_proc
 where oid in ('private.share_shops_agreed(text)'::regprocedure, 'private.share_shops_ok()'::regprocedure, 'public.shared_lists_shops_open()'::regprocedure,
               'private.shared_list_places_before_insert()'::regprocedure, 'private.visible_shop_text(text)'::regprocedure, 'public.shared_list_view(text)'::regprocedure,
               'public.shared_list_vote_row(text,text,text,uuid)'::regprocedure, 'public.import_shared_list(text)'::regprocedure,
               'public.create_shared_list(text,integer,jsonb)'::regprocedure, 'public.places(public.shared_list_places)'::regprocedure);
select is(
  (select array_agg(sig || '=' || coalesce((select string_agg(case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end, ',' order by a.grantee)
                                              from aclexplode(coalesce(proacl, acldefault('f'::"char", proowner))) a where a.grantee <> proowner), '-') order by sig collate "C") from zz_fn),
  array['create_shared_list(text,integer,jsonb)=authenticated', 'import_shared_list(text)=authenticated', 'places(shared_list_places)=authenticated',
        'private.share_shops_agreed(text)=-', 'private.share_shops_ok()=authenticated', 'private.shared_list_places_before_insert()=-', 'private.visible_shop_text(text)=-',
        'shared_list_view(text)=anon', 'shared_list_vote_row(text,text,text,uuid)=anon', 'shared_lists_shops_open()=authenticated'],
  'T-9: EXECUTE は表のとおり(PUBLIC と service_role は 0・share_shops_agreed は誰にも無い)');
select is((select count(*)::int from zz_fn where proconfig is distinct from array['search_path=""']), 0, 'T-9: 10 関数とも search_path は空に固定');
select is(
  (select array_agg(sig order by sig collate "C") from zz_fn where prosecdef),
  array['import_shared_list(text)', 'private.share_shops_agreed(text)', 'private.share_shops_ok()', 'shared_list_view(text)', 'shared_list_vote_row(text,text,text,uuid)', 'shared_lists_shops_open()'],
  'T-9: SECURITY DEFINER は 6 つだけ(作る道・trigger・computed relationship は INVOKER)');

-- ===== T-2・T-9: 門(改定の行と適用の日時 × 同意した番号)=====
create function public.zz_gates(p_sub text) returns text language plpgsql
as $f$ begin perform public.zz_claims(p_sub); return private.share_shops_ok()::text || '/' || public.shared_lists_shops_open()::text; end $f$;
grant execute on function public.zz_gates(text) to public;
set local role authenticated;
select is(public.zz_gates('sl-59'), 'false/false', 'T-2: 改定の行が無い間は、番号 (5,9) の人にも門と入口が閉じる');
set local role postgres;
select public.zz_effective(now(), null);
set local role authenticated;
select is(public.zz_gates('sl-59'), 'false/false', 'T-2: (terms, 5) の行だけでは閉じている');
set local role postgres;
select public.zz_effective(null, now());
set local role authenticated;
select is(public.zz_gates('sl-59'), 'false/false', 'T-2: (privacy, 9) の行だけでは閉じている');
set local role postgres;
select public.zz_effective(now() + interval '1 second', now());
set local role authenticated;
select is(public.zz_gates('sl-59'), 'false/false', 'T-2: 規約だけ 1 秒先なら閉じている');
set local role postgres;
select public.zz_effective(now(), now() + interval '1 second');
set local role authenticated;
select is(public.zz_gates('sl-59'), 'false/false', 'T-2: ポリシーだけ 1 秒先なら閉じている');
set local role postgres;
select public.zz_effective(now(), now());
set local role authenticated;
select is(public.zz_gates(v.u), v.want, 'T-2: 適用の時刻ちょうど: ' || v.u)
from (values ('sl-36', 'false/true'), ('sl-48', 'false/true'), ('sl-58', 'false/true'), ('sl-49', 'false/true'), ('sl-59', 'true/true'), ('sl-none', 'false/true')) v(u, want);
select public.zz_claims('sl-59', interval '31 days');
select is(public.shared_lists_shops_open(), false, 'T-9: 30 日を過ぎたログインは、入口が偽(例外にならない)');

-- ===== T-2・T-5: 人ごとに同じ 4 店のリスト(postgres が直に入れる)を、受け取った人の側から読む =====
-- 位置 0 = 保存した店(番号あり)・1 = 保存した店(書いた字)・2 = 店データ(保存していない)・3 = Google の候補 + 本人が書いた字
set local role postgres;
insert into public.shared_lists (user_id, name) select 'sl-' || c, 'L' || c from unnest(array['36', '48', '58', '49', '59']) c;
select public.zz_claims('sl-59');
insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id, shop_id, shop_name, area, memo)
select l.id, v.n, case when v.saved is not null then public.zz_saved(l.user_id, v.saved) end, v.place_id::uuid, v.shop_id, v.shop_name, v.area, v.memo
  from public.shared_lists l
  cross join (values
    (0, 1, null, null::bigint, null, null, '専用メモ'),
    (1, 2, null, null, null, null, null),
    (2, null, null, 987654501, null, null, null),
    (3, null, 'b9000000-0000-0000-0000-000000000003', null, 'ためし三号', '架空台', null)
  ) v(n, saved, place_id, shop_id, shop_name, area, memo)
 where l.name in ('L36', 'L48', 'L58', 'L49', 'L59')
 order by l.name, v.n;
\set shut '0:zz-sl-1:-:-:-:-:- / 1:-:-:-:-:-:- / 2:-:-:-:-:-:- / 3:zz-sl-3:-:-:-:-:-'
\set open '0:zz-sl-1:ためし一号:和食:架空町:-:- / 1:-:ためし二号:-:-:-:- / 2:-:見本の酒場:居酒屋:見本町:35.1:139.1 / 3:zz-sl-3:ためし三号:-:架空台:-:-'
select public.zz_effective(now() + interval '1 second', now() + interval '1 second');
select is(public.zz_view('L' || c), :'shut', '適用の前は名前を返さない: 持ち主 (' || left(c, 1) || ',' || right(c, 1) || ')') from unnest(array['36', '48', '58', '49', '59']) c;
select public.zz_effective(now(), now());
select is(public.zz_view('L' || c), :'shut', '持ち主が (' || left(c, 1) || ',' || right(c, 1) || ') の時は名前が null') from unnest(array['36', '48', '58', '49']) c;
select is(public.zz_view('L59'), :'open', 'T-2: 持ち主が (5,9) で適用の後だけ、名前・ジャンル・場所が返る。座標は番号の無い店データの店だけ');

-- ===== T-8: 返す列と、返してはいけない字 =====
select is(
  (select array_agg(k order by k collate "C") from jsonb_object_keys((select to_jsonb(v) from public.shared_lists l, public.shared_list_view(l.token) v where l.name = 'L59' limit 1)) k),
  array['area', 'expires_at', 'genre', 'google_place_id', 'list_name', 'memo', 'position', 'row_id', 'shop_latitude', 'shop_longitude', 'shop_name', 'source_title', 'source_url', 'voters', 'votes'],
  'T-8: 返す列は 15 だけ');
select is(
  (select array_agg(w) from unnest(array['印memo', '印source', 'no_thanks', 'sl-59', 'sl59', public.zz_saved('sl-59', 1)::text, public.zz_saved('sl-59', 2)::text, '987654501', '987654502', 'b9000000']) w
    where strpos((select string_agg(to_jsonb(v)::text, ' ') from public.shared_lists l, public.shared_list_view(l.token) v where l.name = 'L59'), w) > 0),
  null, 'T-8: 状態・保存した店のメモ・URL でない出典・持ち主・各番号は、答えのどこにも無い');
select is(
  (select v.source_url || '|' || v.source_title || '|' || v.memo from public.shared_lists l, public.shared_list_view(l.token) v where l.name = 'L59' and v.position = 0),
  'https://example.com/a|題A|専用メモ', 'T-8: 出典の URL とその題・専用のメモは今までどおり');
select is(
  (select count(*)::int from public.shared_lists l, public.shared_list_view(l.token) v join public.shared_list_places slp on slp.id = v.row_id
    where l.name = 'L59' and slp.shared_list_id = l.id and slp.position = v.position),
  4, 'T-8: row_id は、その位置の行の id');

-- ===== 3.2: 保存した店を直す・消す =====
update public.saved_places set shop_name = 'ためし二号改', area = '架空坂' where id = public.zz_saved('sl-59', 2);
select is(split_part(public.zz_view('L59'), ' / ', 2), '1:-:ためし二号改:-:架空坂:-:-', '3.2: 保存した店の名前と場所を直すと、次に開いた時に直した物が出る');
update public.saved_places set shop_name = 'ためし二号', area = null where id = public.zz_saved('sl-59', 2);
delete from public.saved_places where id = public.zz_saved('sl-36', 2);
select is((select array_agg(slp.position::int order by slp.position) from public.shared_list_places slp join public.shared_lists l on l.id = slp.shared_list_id where l.name = 'L36'),
  array[0, 2, 3], '3.2: 保存した店を消すと、その店だけが一時リストからも外れる');

-- ===== T-9: insert の policy(門 × 形 × 人)=====
-- 空の一時リスト E59・E48 に、その人のログインで 1 行ずつ入れてみる(zz_try は必ず元に戻す)
insert into public.shared_lists (user_id, name) values ('sl-59', 'E59'), ('sl-48', 'E48');
create temp table zz_id on commit drop as select name, id, token from public.shared_lists;
grant select on zz_id to public;
create temp table zz_shape (n integer, name text, cols text, vals text, needs_new boolean) on commit drop;
insert into zz_shape values
  (1, '保存した店(番号あり)', 'saved_place_id', 'public.zz_saved(%L, 1)', false),
  (2, '番号の無い保存した店', 'saved_place_id', 'public.zz_saved(%L, 2)', true),
  (3, '保存していない店(番号だけ)', 'place_id', '''b9000000-0000-0000-0000-000000000004''', false),
  (4, '保存していない店(番号 + 書いた名前)', 'place_id, shop_name', '''b9000000-0000-0000-0000-000000000004'', ''書いた店''', true),
  (5, '保存していない店(番号 + 書いた場所)', 'place_id, area', '''b9000000-0000-0000-0000-000000000004'', ''書いた町''', true),
  (6, '店データの店', 'shop_id', '987654501', true),
  (7, '書いた字だけの店', 'shop_name', '''書いた店''', true);
grant select on zz_shape to public;
create function public.zz_put(p_sub text, p_list text, p_n integer) returns text language sql
as $f$
  select public.zz_try(p_sub, format('insert into public.shared_list_places (shared_list_id, position, %s) values (%L, 0, %s)',
           s.cols, (select id from zz_id where name = p_list), format(s.vals, p_sub)))
    from zz_shape s where s.n = p_n
$f$;
grant execute on function public.zz_put(text, text, integer) to public;
set local role authenticated;
select is(public.zz_put('sl-48', 'E48', s.n), case when s.needs_new then '42501' else 'ok 1' end,
  case when s.n = 7 then '未同意は番号の無い店を入れられない: ' else 'T-9: 未同意の人: ' end || s.name || case when s.needs_new then ' は 42501' else ' は今までどおり通る' end) from zz_shape s order by s.n;
select is(public.zz_put('sl-59', 'E59', s.n), 'ok 1', 'T-9: 同意した人: ' || s.name || ' は通る') from zz_shape s order by s.n;
select is(public.zz_put('sl-x59', 'E59', s.n), '42501', 'T-9: 他人の一時リストへの insert は 42501: ' || s.name) from zz_shape s where s.n in (3, 6, 7) order by s.n;
select is(public.zz_try('sl-59', format('insert into public.shared_list_places (shared_list_id, position, saved_place_id) values (%L, 0, %L)', (select id from zz_id where name = 'E59'), public.zz_saved('sl-48', 2))),
  '42501', 'T-9: 他人の保存した店(番号なし)は、同意した人も自分のリストに入れられない');
select is(public.zz_try('sl-59', format('insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id) values (%L, 0, %L, %L)', (select id from zz_id where name = 'E59'), public.zz_saved('sl-48', 1), 'b9000000-0000-0000-0000-000000000001')),
  '42501', 'T-9: 他人の保存した店は、番号を付けて送っても入れられない');
set local role postgres;
select public.zz_effective(now() + interval '1 second', now() + interval '1 second');
set local role authenticated;
select is(public.zz_put('sl-59', 'E59', s.n), case when s.needs_new then '42501' else 'ok 1' end, 'T-9: 適用の前は、番号 (5,9) の人も未同意と同じ: ' || s.name) from zz_shape s order by s.n;
set local role postgres;
select public.zz_effective(now(), now());

-- ===== T-3b・T-3c・CHECK: 行の値 =====
create function public.zz_row(p_cols text, p_vals text) returns text language sql
as $f$ select public.zz_try('sl-59', format('insert into public.shared_list_places (shared_list_id, position, %s) values (%L, 0, %s)', p_cols, (select id from zz_id where name = 'E59'), p_vals)) $f$;
grant execute on function public.zz_row(text, text) to public;
set local role authenticated;
select is(public.zz_row(v.cols, v.vals), v.want, 'CHECK: ' || v.name)
from (values
  ('saved_place_id, shop_name', 'public.zz_saved(''sl-59'', 2), ''写し''', '23514', '保存した店の行は、名前の写しを持てない'),
  ('place_id, shop_id', '''b9000000-0000-0000-0000-000000000004'', 987654501', '23514', 'place_id と shop_id を両方は持てない'),
  ('shop_name, shop_latitude, shop_longitude', '''店'', 35, 139', '23514', 'shop_id の無い行は座標を持てない'),
  ('genre', '''和食''', '23514', '名前も番号も無い行は入らない'),
  ('shop_name', 'repeat(''あ'', 101)', '23514', '名前は 100 字まで'),
  ('shop_name, area', '''店'', repeat(''あ'', 41)', '23514', '場所は 40 字まで'),
  ('shop_name, genre', '''店'', repeat(''あ'', 21)', '23514', 'ジャンルは 20 字まで'),
  ('shop_name', '''''', '23514', '空の名前は入らない'),
  ('shop_name', 'U&''\+01F468\200D\+01F469''', 'ok 1', '絵文字のつなぎ(ZWJ)は許す')
) v(cols, vals, want, name);
select is(public.zz_row('shop_name', format('%L', '店' || c.ch)), '23514', '書いた名前に ' || c.name || ' は入らない')
from (values (U&'\202E', 'U+202E'), (U&'\200B', 'U+200B'), (E'\n', '改行')) c(ch, name);
select is(public.zz_row('shop_name, ' || k, format('%L, %L', '店', '町' || U&'\202E')), '23514', '書いた ' || k || ' に U+202E は入らない') from unnest(array['genre', 'area']) k;
select is(public.zz_row('shop_id', '999'), '22023 shop_not_found', 'T-3b: 店データに無い番号は 22023');

-- ===== 作る(create_shared_list)=====
select is(
  public.zz_made('sl-59', jsonb_build_array(
    jsonb_build_object('saved_place_id', public.zz_saved('sl-59', 1), 'memo', 'm0'), jsonb_build_object('saved_place_id', public.zz_saved('sl-59', 2), 'memo', null),
    jsonb_build_object('place_id', 'b9000000-0000-0000-0000-000000000004', 'memo', 'm2'),
    jsonb_build_object('place_id', 'b9000000-0000-0000-0000-000000000005', 'shop_name', '書いた店', 'area', '書いた町'),
    jsonb_build_object('shop_id', 987654501, 'memo', 'm4'), jsonb_build_object('shop_name', '書いただけの店', 'area', null, 'place_id', null))),
  '0:saved:place:m0 / 1:saved / 2:place:m2 / 3:place:書いた店:書いた町 / 4:987654501:見本の酒場:居酒屋:見本町:35.1:139.1:m4 / 5:書いただけの店',
  'T-5: 6 つの形を混ぜて作れる。保存した店の名前は写さず、店データの店は get_shop の値が入る');
select is(public.zz_made('sl-59', '[{"shop_id": "987654502"}]'), '0:987654502:見本の食堂:見本町:35.2:139.2', 'T-3b: 店データの番号は数字の文字列でもよい(ジャンルの無い店は null)');
select is(public.zz_try('sl-59', format($$insert into public.shared_list_places (shared_list_id, position, shop_id, shop_name, genre, area, shop_latitude, shop_longitude)
  values (%L, 0, 987654501, '偽の名前', '偽', '偽の町', 1, 2)$$, (select id from zz_id where name = 'E59'))), 'ok 1', 'T-3b: 偽の名前を付けて送っても、文は通る');
set local role postgres;
select public.zz_claims('sl-59');
insert into public.shared_list_places (shared_list_id, position, shop_id, shop_name, genre, area, shop_latitude, shop_longitude)
select id, 0, 987654501, '偽の名前', '偽', '偽の町', 1, 2 from zz_id where name = 'E59';
select is(public.zz_view('E59'), '0:-:見本の酒場:居酒屋:見本町:35.1:139.1', '送った名前でなく店データの名前(ジャンル・場所・座標も)が入る');
delete from public.shared_list_places where shared_list_id = (select id from zz_id where name = 'E59');
set local role authenticated;
select is(public.zz_made('sl-59', v.items::jsonb), '22023 invalid items', '作る: 形の誤り: ' || v.name)
from (values
  ('[{"shop_id": 987654501, "shop_name": "偽"}]', '店データの番号と名前'),
  ('[{"saved_place_id": "b9000000-0000-0000-0000-000000000001", "area": "町"}]', '保存した店と場所'),
  ('[{"place_id": "b9000000-0000-0000-0000-000000000001", "shop_id": 987654501}]', '番号が 2 つ'),
  ('[{"area": "町"}]', '場所だけ'),
  ('[{"shop_name": 1}]', '名前が文字でない'),
  ('[{"shop_name": "店", "genre": "和食"}]', '知らない鍵(genre)'),
  ('[{"shop_name": "店", "address": "x"}]', '知らない鍵(address)'),
  ('[{"shop_id": "x"}]', '番号が数字でない')
) v(items, name);
select is(public.zz_made('sl-59', '[{"shop_id": 999}]'), '22023 shop_not_found', '作る: 無い店データの番号は 22023');
select is(public.zz_made('sl-59', jsonb_build_array(jsonb_build_object('shop_name', '店' || U&'\202E'))), '23514', '作る: 拒む字を含む名前は 23514');
select is(public.zz_made('sl-48', '[{"shop_name": "店"}]'), '42501', '作る: 未同意の人の番号の無い店は 42501');
select is(public.zz_made('sl-48', jsonb_build_array(jsonb_build_object('saved_place_id', public.zz_saved('sl-48', 1), 'memo', 'm'), jsonb_build_object('place_id', 'b9000000-0000-0000-0000-000000000004', 'memo', null))),
  '0:saved:place:m / 1:place', 'T-6: 前のアプリの 2 つの形(memo だけ)は、未同意の人も今までどおり作れる');

-- ===== T-5: 重なりは両方向で 1 行 =====
set local role postgres;
create function public.zz_add(p_cols text, p_vals text) returns text language plpgsql
as $f$
declare n integer; v_list uuid := (select id from zz_id where name = 'E59');
begin
  perform public.zz_claims('sl-59');
  execute format('insert into public.shared_list_places (shared_list_id, position, %s) select %L, (select count(*) from public.shared_list_places where shared_list_id = %L), %s', p_cols, v_list, v_list, p_vals);
  get diagnostics n = row_count;
  return n || '/' || (select count(*) from public.shared_list_places where shared_list_id = v_list);
end $f$;
grant execute on function public.zz_add(text, text) to public;
set local role authenticated;
select is(public.zz_add('place_id', '''b9000000-0000-0000-0000-000000000001'''), '1/1', 'T-5: (準備)保存していない店として入れる');
select is(public.zz_add('saved_place_id', 'public.zz_saved(''sl-59'', 1)'), '0/1', 'T-5: 同じ番号の保存した店は飛ばす');
select is(public.zz_add('saved_place_id', 'public.zz_saved(''sl-59'', 3)'), '1/2', 'T-5: (準備)店データの番号を持つ保存した店を入れる');
select is(public.zz_add('shop_id', '987654502'), '0/2', 'T-5: 保存した店と同じ店データの番号の店は飛ばす');
select is(public.zz_add('saved_place_id', 'public.zz_saved(''sl-59'', 3)'), '0/2', 'T-5: 番号の無い同じ保存した店をもう一度入れても飛ばす');
select is(public.zz_add('shop_id', '987654501'), '1/3', 'T-5: 別の店データの店は入る');
select is(public.zz_add('shop_id', '987654501'), '0/3', 'T-5: 同じ店データの店をもう一度入れても飛ばす');
select is(public.zz_add('saved_place_id', 'public.zz_saved(''sl-59'', 2)'), '1/4', 'T-5: (準備)番号の無い保存した店を入れる');
set local role postgres;
update public.saved_places set place_id = 'b9000000-0000-0000-0000-000000000006', shop_id = 987654501 where id = public.zz_saved('sl-59', 2);
select is(split_part(public.zz_view('E59'), ' / ', 4), '3:zz-sl-6:ためし二号:-:-:-:-', '3.2: 後から番号の付いた保存した店は、番号も返る');
set local role authenticated;
select is(public.zz_add('place_id', '''b9000000-0000-0000-0000-000000000006'''), '0/4', '後から番号の付いた店も 1 行: 同じ店を Google の候補で足しても飛ばす');
set local role postgres;
delete from public.shared_list_places where shared_list_id = (select id from zz_id where name = 'E59') and shop_id = 987654501;
set local role authenticated;
select is(public.zz_try('sl-59', format('insert into public.shared_list_places (shared_list_id, position, shop_id) values (%L, 9, 987654501)', (select id from zz_id where name = 'E59'))),
  'ok 0', 'T-5: 後から店データの番号の付いた保存した店と同じ店も飛ばす');
select is(public.zz_try('sl-59', format($$insert into public.shared_list_places (shared_list_id, position, place_id, shop_name) values
    (%1$L, 10, 'b9000000-0000-0000-0000-000000000005', null), (%1$L, 11, 'b9000000-0000-0000-0000-000000000005', '同じ番号'), (%1$L, 12, null, 'ほかの店')$$, (select id from zz_id where name = 'E59'))),
  'ok 2', 'T-5: 1 つの文の中の重なりも飛ばし、ほかの店は入る');

-- ===== T-6: computed relationship places(shared_list_places)=====
select public.zz_claims('sl-59');
select is(
  (select string_agg(slp.position || ':' || p.google_place_id || ':' || (p.id is null)::text || ':' || coalesce(sp.memo, '-'), ' / ' order by slp.position)
     from public.shared_list_places slp cross join lateral public.places(slp) p cross join lateral public.saved_places(slp) sp
    where slp.shared_list_id = (select id from zz_id where name = 'L59')),
  '0:zz-sl-1:false:印memosl-59 / 1:zz-sl-6:false:印memosl-59 / 2: :true:- / 3:zz-sl-3:false:-',
  '番号の無い行も 1 行返る(google_place_id は半角の空白 1 字)。後から番号の付いた行は本物の行');
select public.zz_claims('sl-59', interval '31 days');
select is((select count(*)::int from public.places(row(gen_random_uuid(), 0::smallint, null::uuid, null::text, null::uuid, gen_random_uuid(), null::bigint, '店', null::text, null::text, null::numeric, null::numeric)::public.shared_list_places)),
  0, 'T-6: 30 日を過ぎたログインは 0 行');

-- ===== 投票(shared_list_vote_row)=====
set local role postgres;
create temp table zz_row_id on commit drop as
  select l.name, slp.position, slp.id from public.shared_list_places slp join public.shared_lists l on l.id = slp.shared_list_id;
grant select on zz_row_id to public;
create function public.zz_vote(p_nick text, p_action text, p_n integer, p_list text default 'L59') returns text language plpgsql
as $f$
begin
  return public.shared_list_vote_row((select token from zz_id where name = 'L59'), p_nick, p_action, (select id from zz_row_id where name = p_list and position = p_n));
exception when others then return sqlstate || ' ' || sqlerrm;
end $f$;
grant execute on function public.zz_vote(text, text, integer, text) to public;
set local role anon;
select is(public.zz_vote('あき', 'cast', 2), 'cast', '投票: 番号の無い店(店データ)に投票できる');
select is(public.zz_vote('まみ', 'cast', 1), 'cast', '投票: 番号の無い保存した店に投票できる');
select is(public.zz_vote('あき', 'cast', 1), 'taken', '投票: 同じニックネームは taken');
select is(public.zz_vote('あき', 'change', 2), 'unchanged', '投票: 同じ店への変更は unchanged');
select is(public.zz_vote('あき', 'change', 0), 'changed', '投票: 番号の在る店への変更');
select is(public.zz_vote('しょう', 'change', 0), 'missing', '投票: 票の無い人の変更は missing');
select is(public.zz_vote('しょう', 'cast', 0, 'L48'), 'place_changed', '投票: 別の一時リストの行の id は place_changed');
select is(public.zz_vote('しょう', 'cast', 19), 'place_changed', '投票: 行の id が null なら place_changed');
select is(public.zz_vote('あき', 'cancel', 0), '22023 invalid_action', '投票: 取り消しは 4 引数の形で行う(22023)');
select is(public.zz_vote('しょう', null, 0), '22023 invalid_action', '投票: action が null は 22023');
select is(public.zz_vote('', 'cast', 0), '22023 invalid_nickname', '投票: 空のニックネームは 22023');
select throws_ok($$select public.shared_list_vote_row(repeat('0', 64), 'x', 'cast', gen_random_uuid())$$, 'P0002', 'shared_list_unavailable', '投票: 無いリンクは P0002');
select throws_ok($$select public.shared_list_vote_row('x', 'x', 'cast', gen_random_uuid())$$, 'P0002', 'shared_list_unavailable', '投票: 形の違う token は P0002');
-- 開いたままの画面の行(位置 3)を、作成者が外して別の店を同じ位置に足す
set local role postgres;
select public.zz_claims('sl-59');
delete from public.shared_list_places where id = (select id from zz_row_id where name = 'L59' and position = 3);
insert into public.shared_list_places (shared_list_id, position, shop_name) select id, 3, '入れ替えた店' from zz_id where name = 'L59';
set local role anon;
select is(public.zz_vote('しょう', 'cast', 3), 'place_changed', '店を入れ替えた後の古い画面の票は place_changed');
select is(public.zz_vote('あき', 'change', 3), 'place_changed', '店を入れ替えた後の古い画面の変更も place_changed');
set local role authenticated;
select public.zz_claims('sl-59');
select is(
  (select string_agg(c.position || ':' || array_to_string(c.voters, ','), ' / ' order by c.position) from public.shared_list_vote_counts((select id from zz_id where name = 'L59')) c),
  '0:あき / 1:まみ / 2: / 3:', '投票: 持ち主の票の読みは、番号の無い店も位置で返る。入れ替えた店に票は入っていない');
set local role postgres;
insert into private.withdrawal_marks (sub) values ('sl-59');
set local role anon;
select is(public.zz_vote('しょう', 'cast', 0), 'P0002 shared_list_unavailable', '投票: 持ち主に退会の印が在れば P0002');
set local role postgres;
delete from private.withdrawal_marks where sub = 'sl-59';

-- ===== まとめて保存(import_shared_list)=====
-- I59: 番号の在る保存した店(名前あり)・番号の無い保存した店・店データ・番号 + 書いた字・拒む字の名前の保存した店(番号なし / 番号あり)
delete from public.shared_lists where user_id = 'sl-59';
update public.saved_places set place_id = null, shop_id = null where id = public.zz_saved('sl-59', 2);
insert into public.saved_places (id, user_id, place_id, shop_name, area, status) values
  (public.zz_saved('sl-59', 8), 'sl-59', null, '見せない' || U&'\202E', '架空町', 'want_to_go'),
  (public.zz_saved('sl-59', 9), 'sl-59', 'b9000000-0000-0000-0000-000000000005', '見せない' || U&'\200B', E'架空\n町', 'want_to_go');
insert into public.shared_lists (user_id, name) values ('sl-59', 'I59');
select public.zz_claims('sl-59');
insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id, shop_id, shop_name, area, memo)
select l.id, v.* from public.shared_lists l cross join (values
  (0, public.zz_saved('sl-59', 1), null::uuid, null::bigint, null, null, '専用メモ'),
  (1, public.zz_saved('sl-59', 2), null, null, null, null, null),
  (2, null, null, 987654501, null, null, null),
  (3, null, 'b9000000-0000-0000-0000-000000000003', null, 'ためし三号', '架空台', null),
  (4, public.zz_saved('sl-59', 8), null, null, null, null, null),
  (5, public.zz_saved('sl-59', 9), null, null, null, null, null)
) v(n, saved, place, shop, name, area, memo) where l.name = 'I59' order by v.n;
select is(split_part(public.zz_view('I59'), ' / ', 5) || ' / ' || split_part(public.zz_view('I59'), ' / ', 6), '4:-:-:-:架空町:-:- / 5:zz-sl-5:-:-:-:-:-',
  'T-3c: 保存した店の名前と場所に拒む字が在れば、その値だけ null で返る');
create function public.zz_import(p_sub text, p_list text) returns text language plpgsql
as $f$
declare v_out text;
begin
  perform public.zz_claims(p_sub);
  select r.added || ':' || r.already into v_out from public.import_shared_list((select token from public.shared_lists where name = p_list)) r;
  return v_out;
exception when others then return sqlstate || ' ' || sqlerrm;
end $f$;
create function public.zz_mine(p_sub text) returns text language sql
as $f$
  select string_agg(concat_ws(':', coalesce(p.google_place_id, '-'), coalesce(s.shop_id::text, '-'), coalesce(s.shop_name, '-'), coalesce(s.genre, '-'), coalesce(s.area, '-'),
                              coalesce(s.shop_latitude::real::text, '-'), s.status, coalesce(s.memo, '-'), coalesce(s.source_text, '-')), ' / ' order by p.google_place_id nulls last, s.shop_name collate "C")
    from public.saved_places s left join public.places p on p.id = s.place_id where s.user_id = p_sub
$f$;
delete from public.saved_places where user_id = 'sl-48';
select is(public.zz_import('sl-48', 'I59'), '42501 consent_required', 'T-1e: 未同意の受け手が番号の無い店を含む一時リストをまとめて保存すると consent_required');
select is(public.zz_mine('sl-48'), null, '未同意の受け手は何も増えない');
select is(public.zz_import('sl-r59', 'I59'), '5:0', 'T-5: 同意した受け手: 拒む字の名前で番号も無い店は、added にも already にも数えない');
select is(public.zz_mine('sl-r59'),
  'zz-sl-1:-:ためし一号:和食:架空町:-:want_to_go:-:https://example.com/a / zz-sl-3:-:ためし三号:-:架空台:-:want_to_go:-:- / zz-sl-5:-:-:-:-:-:want_to_go:-:- / '
  || '-:-:ためし二号:-:-:-:want_to_go:-:- / -:987654501:見本の酒場:居酒屋:見本町:35.1:want_to_go:-:-',
  '拒む字の名前は写さない。名前・ジャンル・場所・店データの番号と座標・出典の URL が入り、メモと状態は写らない');
update public.saved_places set status = 'visit_again', genre = '本人の字' where user_id = 'sl-r59' and shop_name in ('ためし二号', '見本の酒場', 'ためし一号');
select is(public.zz_import('sl-r59', 'I59'), '0:5', 'T-5: もう一度は全部 already(番号・店データの番号・名前と場所の一致)');
select is((select count(*)::int from public.saved_places where user_id = 'sl-r59' and status = 'visit_again' and genre = '本人の字'), 3, 'T-5: もう持つ店の行は書き換えない');
update public.saved_places set area = '別の町' where user_id = 'sl-r59' and shop_name = 'ためし二号';
select is(public.zz_import('sl-r59', 'I59'), '1:4', 'T-5: 名前が同じでも場所が違えば、別の店として入る');
-- 番号の在る店だけの一時リスト
delete from public.shared_list_places slp using public.shared_lists l where l.id = slp.shared_list_id and l.name = 'I59' and slp.position in (1, 2, 4);
select is(public.zz_import('sl-48', 'I59'), '3:0', 'T-6: 未同意の受け手も、番号の在る店だけなら今までどおり通る');
select is(public.zz_mine('sl-48'), 'zz-sl-1:-:-:-:-:-:want_to_go:-:https://example.com/a / zz-sl-3:-:-:-:-:-:want_to_go:-:- / zz-sl-5:-:-:-:-:-:want_to_go:-:-',
  'T-6: その時は名前・ジャンル・場所を写さない');
delete from public.saved_places where user_id = 'sl-r59';
update public.user_agreements set agreed_terms_version = 4, agreed_privacy_version = 8 where user_id = 'sl-59';
select is(public.zz_import('sl-r59', 'I59') || ' ' || public.zz_mine('sl-r59'),
  '3:0 zz-sl-1:-:-:-:-:-:want_to_go:-:https://example.com/a / zz-sl-3:-:-:-:-:-:want_to_go:-:- / zz-sl-5:-:-:-:-:-:want_to_go:-:-',
  '3.5: 持ち主が未同意なら、受け手が同意していても名前などを写さない');
update public.user_agreements set agreed_terms_version = 5, agreed_privacy_version = 9 where user_id = 'sl-59';
-- 作った人が書き換えた座標は、受け手に渡らない(店データの番号の在る保存した店)
update public.saved_places set shop_latitude = 1.5, shop_longitude = 2.5 where id = public.zz_saved('sl-59', 3);
insert into public.shared_lists (user_id, name) values ('sl-59', 'J59');
insert into public.shared_list_places (shared_list_id, position, saved_place_id) select id, 0, public.zz_saved('sl-59', 3) from public.shared_lists where name = 'J59';
delete from public.saved_places where user_id = 'sl-r59';
select public.zz_import('sl-r59', 'J59');
select is((select string_agg(concat_ws(':', s.shop_id, s.shop_latitude::real, s.shop_longitude::real), ' / ') from public.saved_places s where s.user_id = 'sl-r59'),
  '987654502:35.2:139.2', 'S-1: 保存した店の座標が店データと違う時、受け手には店データの座標が入る');
delete from public.shared_lists where name = 'J59';
-- 番号の無い店の上限(38 本目の trigger)
delete from public.saved_places where user_id = 'sl-r59';
insert into public.saved_places (user_id, shop_name, status) select 'sl-r59', '上限' || n, 'want_to_go' from generate_series(1, 2000) n;
insert into public.shared_list_places (shared_list_id, position, shop_name) select id, 7, '上限の次' from public.shared_lists where name = 'I59';
select is(public.zz_import('sl-r59', 'I59'), '54000 saved_shop_limit_exceeded', '3.5: 番号の無い店が 2,000 を超える時は 54000');
select is((select count(*)::int from public.saved_places where user_id = 'sl-r59'), 2000, '3.5: その時は、番号の在る店も含めて何も入らない');

select * from finish();
rollback;

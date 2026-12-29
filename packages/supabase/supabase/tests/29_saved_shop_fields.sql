-- saved-shop-fields(38 本目。harema#454): 店の名前・ジャンル・場所の列と CHECK(S-1)・同意の門の真偽と権限(S-2)・
-- 門が閉じた人の、今までの形の操作(S-3)と足した列(S-4)・同意の番号が古くなった後(S-5)・他人の行(S-6)・
-- save_memo_shop(S-7〜S-11)・computed relationship(S-12)・place_id の無い行の数の上限(S-13)。取り直しの対象は 12 の D4d。
-- 同時の 2 回は 1 つの接続では見られないので、ここには無い(tools/db-local の上で 2 つの接続を重ねて確かめる)。
--
-- 改定の番号と適用の日時は、次の 1 文だけに書く(private.shop_fields_agreed の番号と同じ値)。番号を置き直す時は、ここだけを直す。
begin;
create temporary table zz_gate as select 4 as terms, 8 as privacy, now() - interval '1 day' as effective_at;
select plan(145);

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
-- 文を 1 つ流して結果を文字で返し、必ず元に戻す。通れば「ok <行の数>」、誤りなら「<SQLSTATE> <文>」。
create function public.zz_try(p_sql text)
returns text
language plpgsql
as $f$
declare
  v_n integer;
begin
  execute p_sql;
  get diagnostics v_n = row_count;
  raise exception using errcode = 'ZZ000', message = 'ok ' || v_n;
exception when others then
  return case when sqlstate = 'ZZ000' then sqlerrm else sqlstate || ' ' || sqlerrm end;
end;
$f$;
-- 決まった uuid(店・保存・リスト)
create function public.zz_place(n integer) returns uuid language sql immutable
as $f$ select ('b9000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
create function public.zz_saved(n integer) returns uuid language sql immutable
as $f$ select ('c9000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
create function public.zz_list(n integer) returns uuid language sql immutable
as $f$ select ('d9000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
-- 行の全部の列(updated_at も)と、その行が入っているリスト。前後の比べに使う(postgres で呼ぶ)
create function public.zz_row(p_id uuid) returns text language sql stable
as $f$
  select to_jsonb(s)::text || coalesce((select string_agg(l.list_id::text, ',' order by l.list_id) from public.list_places l where l.saved_place_id = s.id), '')
    from public.saved_places s where s.id = p_id
$f$;
-- save_memo_shop を、要る引数だけで呼ぶ(戻りは outcome)
create function public.zz_save(
  p_id uuid default null, p_place_id uuid default null, p_shop_id bigint default null, p_shop_name text default null,
  p_genre text default null, p_area text default null, p_lat numeric default null, p_lng numeric default null,
  p_status public.saved_place_status default 'want_to_go', p_memo text default null, p_source_text text default null,
  p_source_title text default null, p_list_ids uuid[] default '{}'
) returns text language sql
as $f$
  select r.outcome from public.save_memo_shop(
    p_id => p_id, p_place_id => p_place_id, p_shop_id => p_shop_id, p_shop_name => p_shop_name, p_genre => p_genre, p_area => p_area,
    p_shop_latitude => p_lat, p_shop_longitude => p_lng, p_status => p_status, p_memo => p_memo,
    p_source_text => p_source_text, p_source_title => p_source_title, p_list_ids => p_list_ids) r
$f$;
grant execute on function public.zz_claims(text, interval), public.zz_try(text), public.zz_place(integer), public.zz_saved(integer),
  public.zz_list(integer), public.zz_save(uuid, uuid, bigint, text, text, text, numeric, numeric, public.saved_place_status, text, text, text, uuid[])
  to authenticated;

-- 改定の行を、zz_gate の番号と日時で入れ直す(本物の行が後の migration に在っても、同じ状態から始める)
create function public.zz_revisions(p_effective timestamptz) returns void language sql
as $f$
  delete from private.legal_revisions r using zz_gate g
   where (r.doc = 'terms' and r.version >= g.terms) or (r.doc = 'privacy' and r.version >= g.privacy);
  insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
  select d.doc, d.version, current_date, p_effective, true, false, array['仮'], array['tmp']
    from zz_gate g cross join lateral (values ('terms', g.terms), ('privacy', g.privacy)) d(doc, version);
$f$;
select public.zz_revisions(effective_at) from zz_gate;

-- 利用者: sf-ok = 両方足りる・sf-closed = 両方 1 つ足りない・sf-terms = 規約だけ 1 つ足りない・sf-privacy = ポリシーだけ 1 つ足りない・
--   sf-null = 番号なし・sf-none = 同意の行なし・sf-stale = 名前を入れた後に番号が古くなる人・sf-other = 他人(両方足りる)
insert into public.profiles (id, username)
select 'sf-' || c, 'sf' || c from unnest(array['ok', 'closed', 'terms', 'privacy', 'null', 'none', 'stale', 'other']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
select 'sf-' || v.c, g.terms - v.t, g.privacy - v.p, now()
  from zz_gate g cross join (values ('ok', 0, 0), ('closed', 1, 1), ('terms', 1, 0), ('privacy', 0, 1), ('stale', 0, 0), ('other', 0, 0)) v(c, t, p);
insert into public.user_agreements (user_id) values ('sf-null');

insert into public.places (id, google_place_id) select public.zz_place(n), 'zz-shop-' || n from generate_series(1, 30) n;
insert into public.lists (id, user_id, name)
select public.zz_list(v.n), v.u, 'l' || v.n
  from (values (1, 'sf-ok'), (2, 'sf-ok'), (3, 'sf-ok'), (4, 'sf-closed'), (5, 'sf-other')) v(n, u);

-- ===== S-1: 列の型・null 可・CHECK =====
select is(
  public.zz_try(format('insert into public.saved_places (user_id, status, %s) values (''sf-ok'', ''want_to_go'', %s)', v.cols, v.vals)),
  v.expected, 'S-1: ' || v.name)
from (values
  ('shop_name', '''''', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_name_check"', '名前 0 字は入らない'),
  ('shop_name', '''あ''', 'ok 1', '名前 1 字は入る(place_id なし)'),
  ('shop_name', 'repeat(''あ'', 100)', 'ok 1', '名前 100 字は入る'),
  ('shop_name', 'repeat(''あ'', 101)', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_name_check"', '名前 101 字は入らない'),
  ('shop_name, genre', '''店'', ''''', '23514 new row for relation "saved_places" violates check constraint "saved_places_genre_check"', 'ジャンル 0 字は入らない'),
  ('shop_name, genre', '''店'', ''鮨''', 'ok 1', 'ジャンル 1 字は入る'),
  ('shop_name, genre', '''店'', repeat(''あ'', 20)', 'ok 1', 'ジャンル 20 字は入る'),
  ('shop_name, genre', '''店'', repeat(''あ'', 21)', '23514 new row for relation "saved_places" violates check constraint "saved_places_genre_check"', 'ジャンル 21 字は入らない'),
  ('shop_name, area', '''店'', ''''', '23514 new row for relation "saved_places" violates check constraint "saved_places_area_check"', '場所 0 字は入らない'),
  ('shop_name, area', '''店'', ''津''', 'ok 1', '場所 1 字は入る'),
  ('shop_name, area', '''店'', repeat(''あ'', 40)', 'ok 1', '場所 40 字は入る'),
  ('shop_name, area', '''店'', repeat(''あ'', 41)', '23514 new row for relation "saved_places" violates check constraint "saved_places_area_check"', '場所 41 字は入らない'),
  ('shop_name, shop_id', '''店'', 0', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_id_check"', '番号 0 は入らない'),
  ('shop_name, shop_id', '''店'', 1', 'ok 1', '番号 1 は入る'),
  ('shop_name, shop_id', '''店'', 9007199254740991', 'ok 1', '番号の上限は入る'),
  ('shop_name, shop_id', '''店'', 9007199254740992', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_id_check"', '番号の上限 + 1 は入らない'),
  ('shop_name, shop_id, shop_latitude, shop_longitude', '''店'', 1, 90, -180', 'ok 1', '座標の境の内は入る'),
  ('shop_name, shop_id, shop_latitude, shop_longitude', '''店'', 1, 90.0000001, 0', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_latitude_check"', '緯度の範囲の外は入らない'),
  ('shop_name, shop_id, shop_latitude, shop_longitude', '''店'', 1, 0, 180.0000001', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_longitude_check"', '経度の範囲の外は入らない'),
  ('shop_name, shop_id, shop_latitude', '''店'', 1, 35', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_coords_check"', '緯度だけは入らない'),
  ('shop_name, shop_id, shop_longitude', '''店'', 1, 139', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_coords_check"', '経度だけは入らない'),
  ('shop_name, shop_latitude, shop_longitude', '''店'', 35, 139', '23514 new row for relation "saved_places" violates check constraint "saved_places_shop_coords_check"', '番号の無い座標は入らない'),
  ('shop_id', '1', '23514 new row for relation "saved_places" violates check constraint "saved_places_place_or_name_check"', 'place_id も名前も無い行は入らない')
) v(cols, vals, expected, name);
insert into public.saved_places (id, user_id, status, shop_id, shop_name) values (public.zz_saved(90), 'sf-other', 'want_to_go', 900, '他人の店');
select is(public.zz_try($$insert into public.saved_places (user_id, status, shop_id, shop_name) values ('sf-other', 'want_to_go', 900, '同じ番号')$$),
  '23505 duplicate key value violates unique constraint "saved_places_user_shop_key"', 'S-1: 同じ人の同じ番号は 2 行にならない');
select is(public.zz_try($$insert into public.saved_places (user_id, status, shop_id, shop_name) values ('sf-ok', 'want_to_go', 900, '同じ番号')$$),
  'ok 1', 'S-1: 別の人の同じ番号は入る');

-- ===== S-2: 門の真偽と権限 =====
select is(
  (select array_agg(c order by c) from unnest(array['ok', 'closed', 'terms', 'privacy', 'null', 'none', 'stale', 'other', 'nobody']) c where private.shop_fields_agreed('sf-' || c)),
  array['ok', 'other', 'stale'], 'S-2: 真になるのは両方の番号が足りる人だけ(規約だけ・ポリシーだけ足りない・番号なし・同意の行なし・知らない人は偽)');
select is(private.shop_fields_agreed(null), false, 'S-2: null の利用者は偽');
-- 改定の行が片方・両方無い
delete from private.legal_revisions r using zz_gate g where r.doc = 'terms' and r.version = g.terms;
select is(private.shop_fields_agreed('sf-ok'), false, 'S-2: 規約の改定の行が無い間は偽');
select public.zz_revisions(effective_at) from zz_gate;
delete from private.legal_revisions r using zz_gate g where r.doc = 'privacy' and r.version = g.privacy;
select is(private.shop_fields_agreed('sf-ok'), false, 'S-2: ポリシーの改定の行が無い間は偽');
-- 適用の前と、適用の瞬間
select public.zz_revisions(effective_at) from zz_gate;
update private.legal_revisions r set effective_at = now() + interval '1 microsecond' from zz_gate g where r.doc = 'terms' and r.version = g.terms;
select is(private.shop_fields_agreed('sf-ok'), false, 'S-2: 規約の適用の前は偽');
select public.zz_revisions(effective_at) from zz_gate;
update private.legal_revisions r set effective_at = now() + interval '1 microsecond' from zz_gate g where r.doc = 'privacy' and r.version = g.privacy;
select is(private.shop_fields_agreed('sf-ok'), false, 'S-2: ポリシーの適用の前は偽');
select public.zz_revisions(now());
select is(private.shop_fields_agreed('sf-ok'), true, 'S-2: 適用の瞬間に真');
select public.zz_revisions(effective_at) from zz_gate;

select is(
  (select array_agg(n.nspname || '.' || p.proname || ' => ' || coalesce((
            select string_agg(case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end, ',')
              from aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where a.grantee <> p.proowner), '-')
          order by p.proname::text collate "C")
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname in ('shop_fields_agreed', 'shop_fields_ok', 'shop_fields_open', 'saved_places_shop_gate', 'save_memo_shop')),
  array[
    'public.save_memo_shop => authenticated',
    'private.saved_places_shop_gate => -',
    'private.shop_fields_agreed => -',
    'private.shop_fields_ok => authenticated',
    'public.shop_fields_open => authenticated'],
  'S-2: 実行できる役(PUBLIC・anon・service_role は無し。shop_fields_agreed と trigger の関数は誰も実行できない)');
select is(
  (select array_agg(p.proname || ':' || p.prosecdef || ':' || array_to_string(p.proconfig, ',') order by p.proname::text collate "C")
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname in ('shop_fields_agreed', 'shop_fields_ok', 'shop_fields_open', 'saved_places_shop_gate', 'save_memo_shop')),
  array['save_memo_shop:false:search_path=""', 'saved_places_shop_gate:false:search_path=""', 'shop_fields_agreed:true:search_path=""',
        'shop_fields_ok:true:search_path=""', 'shop_fields_open:false:search_path=""'],
  'S-2: SECURITY DEFINER は門の 2 つだけ・search_path は 5 つとも空に固定');
set local role authenticated;
select public.zz_claims('sf-ok');
select is(public.shop_fields_open(), true, 'S-2: shop_fields_open は同意した人に真');
select throws_ok($$select private.shop_fields_agreed('sf-ok')$$, '42501', 'permission denied for function shop_fields_agreed', 'S-2: 利用者は shop_fields_agreed を呼べない');
select public.zz_claims('sf-closed');
select is(public.shop_fields_open(), false, 'S-2: shop_fields_open は同意していない人に偽');
select public.zz_claims('sf-ok', interval '31 days');
select is(public.shop_fields_open(), false, 'S-2: shop_fields_open は無効なログインに偽(例外なし)');
set local role postgres;

-- ===== S-3: 門が閉じた人の、今までの形の操作は全部通る =====
-- 他人の一時リスト(取り込みの元)
insert into public.saved_places (id, user_id, place_id, status) values (public.zz_saved(91), 'sf-other', public.zz_place(20), 'want_to_go');
set local role authenticated;
select public.zz_claims('sf-other');
select lives_ok($$select set_config('zz.token', (select token from public.create_shared_list('元', 7, jsonb_build_array(jsonb_build_object('saved_place_id', public.zz_saved(91), 'memo', null)))), true)$$,
  'S-3: 前提: 他人が一時リストを作る');
select public.zz_claims('sf-closed');
select lives_ok($$insert into public.saved_places (id, user_id, place_id, status, memo, source_text, source_title) values (public.zz_saved(1), 'sf-closed', public.zz_place(1), 'want_to_go', 'メモ', 'https://example.com/a', '題')$$,
  'S-3: 門が閉じた人: 今の形の insert は通る');
select is(public.zz_try($$update public.saved_places set status = 'visit_again', memo = '直し', source_text = null, source_title = null where id = public.zz_saved(1)$$), 'ok 1',
  'S-3: 門が閉じた人: 今の形の update は通る');
select is(public.zz_try($$delete from public.saved_places where id = public.zz_saved(1)$$), 'ok 1', 'S-3: 門が閉じた人: delete は通る');
select is((select added || '|' || already from public.import_shared_list(current_setting('zz.token'))), '1|0', 'S-3: 門が閉じた人: import_shared_list は通る');
select is(
  (select cardinality(new_place_ids) || '|' || (target ->> 'state') from public.save_imported_places(
    jsonb_build_array(jsonb_build_object('place_id', public.zz_place(2), 'memo', 'メモ', 'saved', false)),
    jsonb_build_object('kind', 'list', 'id', public.zz_list(4)))),
  '1|ok', 'S-3: 門が閉じた人: save_imported_places は通る');
select lives_ok($$select * from public.create_shared_list('一時', 7, jsonb_build_array(jsonb_build_object('saved_place_id', public.zz_saved(1), 'memo', null), jsonb_build_object('place_id', public.zz_place(3), 'memo', null)))$$,
  'S-3: 門が閉じた人: 一時リストの作成は通る(保存した店と、保存していない店)');

-- ===== S-4: 門が閉じた人は、足した列に書けない =====
select is(
  public.zz_try(format('insert into public.saved_places (user_id, status, %s) values (''sf-closed'', ''want_to_go'', %s)', v.cols, v.vals)),
  '42501 new row violates row-level security policy "saved_places_shop_insert_gate" for table "saved_places"',
  'S-4: 門が閉じた人: 足した列の insert は 42501(' || v.name || ')')
from (values
  ('place_id, shop_id', 'public.zz_place(4), 1', 'shop_id'),
  ('place_id, shop_name', 'public.zz_place(4), ''店''', 'shop_name'),
  ('place_id, genre', 'public.zz_place(4), ''鮨''', 'genre'),
  ('place_id, area', 'public.zz_place(4), ''津''', 'area'),
  ('place_id, shop_id, shop_latitude, shop_longitude', 'public.zz_place(4), 1, 35, 139', '座標'),
  ('place_id, google_checked_at', 'public.zz_place(4), now()', 'google_checked_at'),
  ('shop_name', '''店''', 'place_id なし')
) v(cols, vals, name);
select is(
  public.zz_try(format('update public.saved_places set %s where id = public.zz_saved(1)', v.sets)),
  '42501 consent_required', 'S-4: 門が閉じた人: 足した列の update は 42501(' || v.name || ')')
from (values
  ('shop_id = 1', 'shop_id'), ('shop_name = ''店''', 'shop_name'), ('genre = ''鮨''', 'genre'), ('area = ''津''', 'area'),
  ('shop_id = 1, shop_latitude = 35, shop_longitude = 139', '座標'), ('google_checked_at = now()', 'google_checked_at'),
  ('place_id = null', 'place_id を null にする')
) v(sets, name);
select is(
  public.zz_try($$insert into public.saved_places (user_id, place_id, status) values ('sf-closed', public.zz_place(1), 'want_to_go')
                  on conflict (user_id, place_id) do update set shop_name = '店'$$),
  '42501 consent_required', 'S-4: 門が閉じた人の upsert(on conflict do update で名前を書く)は 42501');
set local role postgres;
select is(
  (select count(*)::int from public.saved_places where user_id = 'sf-closed'
     and num_nonnulls(shop_id, shop_name, genre, area, shop_latitude, shop_longitude, google_checked_at) > 0),
  0, 'S-4: 門が閉じた人の行には、足した列の値が 1 つも入っていない');

-- ===== S-5: 名前の入った行を持つ人の、同意の番号が古くなった後 =====
set local role authenticated;
select public.zz_claims('sf-stale');
select lives_ok($$insert into public.saved_places (id, user_id, place_id, status, shop_id, shop_name, genre, area, shop_latitude, shop_longitude, google_checked_at, memo)
  values (public.zz_saved(10), 'sf-stale', public.zz_place(10), 'want_to_go', 10, '前の名前', '鮨', '津', 35, 139, now() - interval '1 day', '前のメモ')$$,
  'S-5: 前提: 同意した人は、足した列の全部に書ける');
select is(public.zz_try($$update public.saved_places set shop_name = '新', genre = '麺', area = '港', shop_latitude = 36, shop_longitude = 140, google_checked_at = now(), shop_id = 11 where id = public.zz_saved(10)$$),
  'ok 1', 'S-5: 前提: 同意した人は、足した列の全部を書き直せる');
set local role postgres;
update public.user_agreements a set agreed_terms_version = g.terms - 1, agreed_privacy_version = g.privacy - 1 from zz_gate g where a.user_id = 'sf-stale';
create temporary table zz_before as select public.zz_row(public.zz_saved(10)) as r;
set local role authenticated;
select is(public.zz_try(format('update public.saved_places set %s where id = public.zz_saved(10)', v.sets)), 'ok 1',
  'S-5: 同意が古くなった後も、名前の入った行の' || v.name || 'は通る')
from (values
  ('status = ''visit_again''', '状態だけの update'), ('memo = ''新しいメモ''', 'メモだけの update'), ('source_text = ''本''', '出典だけの update'),
  ('shop_name = null', '名前を null にする update'), ('genre = null', 'ジャンルを null にする update'), ('area = null', '場所を null にする update'),
  ('shop_latitude = null, shop_longitude = null', '座標を null にする update'),
  ('shop_id = null, shop_latitude = null, shop_longitude = null', '番号を null にする update'),
  ('google_checked_at = null', 'google_checked_at を null にする update'),
  ('shop_name = shop_name, genre = genre, memo = ''新''', '同じ名前のままの update')
) v(sets, name);
select is(public.zz_try(format('update public.saved_places set %s where id = public.zz_saved(10)', v.sets)), '42501 consent_required',
  'S-5: 同意が古くなった後は、同じ行の' || v.name || 'を別の値で書けない')
from (values
  ('shop_id = 11', '番号'), ('shop_name = ''新''', '名前'), ('genre = ''麺''', 'ジャンル'), ('area = ''港''', '場所'),
  ('shop_latitude = 36', '緯度'), ('shop_longitude = 140', '経度'), ('google_checked_at = now()', 'google_checked_at'), ('place_id = null', 'place_id(null)')
) v(sets, name);
set local role postgres;
select is(public.zz_row(public.zz_saved(10)), (select r from zz_before), 'S-5: 止まった後の行は変わらない');

-- ===== S-6: 他人の行 =====
set local role authenticated;
select public.zz_claims('sf-ok');
select is((select count(*)::int from public.saved_places where user_id <> 'sf-ok'), 0, 'S-6: 他人の行は 1 行も見えない');
select is(public.zz_try($$update public.saved_places set shop_name = '乗っ取り' where id = public.zz_saved(90)$$), 'ok 0', 'S-6: 他人の行の update は 0 行');
select matches(public.zz_try($$insert into public.saved_places (user_id, status, shop_name) values ('sf-other', 'want_to_go', '店')$$),
  '^42501 new row violates row-level security policy', 'S-6: 他人の user_id での insert は 42501');

-- ===== S-7: 保存の 3 通り =====
select is(public.zz_save(p_place_id => public.zz_place(11), p_shop_name => '書いた名前', p_genre => '鮨', p_area => '恵比寿', p_status => 'visit_again',
    p_memo => 'メモ', p_source_text => 'https://example.com/b', p_source_title => '題', p_list_ids => array[public.zz_list(1)]),
  'created', 'S-7: Google の候補(名前つき)は created');
select is(public.zz_save(p_id => public.zz_saved(12), p_shop_id => 12, p_shop_name => '店データの店', p_genre => '麺', p_area => '津', p_lat => 35.1234567, p_lng => 139.7654321,
    p_list_ids => array[public.zz_list(1), public.zz_list(2), public.zz_list(3)]),
  'created', 'S-7: 店データの候補は created');
select is(public.zz_save(p_shop_name => '文字のままの店'), 'created', 'S-7: 書いた文字のままは created');
set local role postgres;
select is(
  (select array_agg(concat_ws('|', coalesce(s.place_id::text, '-'), coalesce(s.shop_id::text, '-'), s.shop_name, coalesce(s.genre, '-'), coalesce(s.area, '-'),
                      coalesce(s.shop_latitude::text, '-'), coalesce(s.shop_longitude::text, '-'), s.status, coalesce(s.memo, '-'), coalesce(s.source_text, '-'), coalesce(s.source_title, '-'),
                      (select count(*) from public.list_places l where l.saved_place_id = s.id)) order by s.shop_name collate "C")
     from public.saved_places s where s.user_id = 'sf-ok'),
  array[
    '-|12|店データの店|麺|津|35.1234567|139.7654321|want_to_go|-|-|-|3',
    '-|-|文字のままの店|-|-|-|-|want_to_go|-|-|-|0',
    public.zz_place(11)::text || '|-|書いた名前|鮨|恵比寿|-|-|visit_again|メモ|https://example.com/b|題|1']
  , 'S-7: 3 通りの行の値と、入ったリストの数(1・3・0)');
select is((select count(*)::int from public.saved_places where id = public.zz_saved(12)), 1, 'S-7: 渡した p_id が行の id になる');

-- ===== S-8: 前から在る店 =====
-- 13 = 空きの在る行(place_id)・14 = 空きの在る行(shop_id)・15 = 全部埋まった行。updated_at を昨日にして、触ったかを見分ける
insert into public.saved_places (id, user_id, place_id, status, shop_id, shop_name, genre, area, shop_latitude, shop_longitude, memo, updated_at) values
  (public.zz_saved(13), 'sf-ok', public.zz_place(13), 'visit_again', null, '前の名前', null, null, null, null, '前のメモ', now() - interval '1 day'),
  (public.zz_saved(14), 'sf-ok', null, 'want_to_go', 14, '前の名前', null, '津', null, null, null, now() - interval '1 day'),
  (public.zz_saved(15), 'sf-ok', null, 'want_to_go', 15, '前の名前', '鮨', '津', 35, 139, null, now() - interval '1 day');
set local role authenticated;
select is(public.zz_save(p_place_id => public.zz_place(13), p_shop_name => '別の名前', p_genre => '鮨', p_area => '港', p_list_ids => array[public.zz_list(1)]),
  'exists', 'S-8: 同じ place_id の 2 回目は exists');
select is(public.zz_save(p_place_id => public.zz_place(13), p_list_ids => array[public.zz_list(1), public.zz_list(1), public.zz_list(2)]),
  'exists', 'S-8: リストの重なりを渡しても exists');
select is(public.zz_save(p_shop_id => 14, p_shop_name => '別の名前', p_genre => '麺', p_area => '港', p_lat => 35, p_lng => 139, p_status => 'visit_again', p_list_ids => array[public.zz_list(3)]),
  'exists', 'S-8: 同じ番号の 2 回目が visit_again とリストだけなら exists');
set local role postgres;
select is(
  (select array_agg(concat_ws('|', s.shop_name, s.genre, s.area, coalesce(s.shop_latitude::text, '-'), s.status, coalesce(s.memo, '-'),
                      (select string_agg(right(l.list_id::text, 1), ',' order by l.list_id) from public.list_places l where l.saved_place_id = s.id)) order by s.id)
     from public.saved_places s where s.id in (public.zz_saved(13), public.zz_saved(14))),
  array['前の名前|鮨|港|-|visit_again|前のメモ|1,2', '前の名前|麺|津|35.0000000|want_to_go|-|3'],
  'S-8: 空の項目だけ埋まり、在る名前・場所・状態・メモは変わらない。リストは増えるだけで重ならない');
truncate zz_before;
insert into zz_before select public.zz_row(public.zz_saved(15));
set local role authenticated;
select is(public.zz_save(p_shop_id => 15, p_shop_name => '別', p_genre => '麺', p_area => '港', p_lat => 36, p_lng => 140, p_status => 'no_thanks'), 'exists', 'S-8: 全部埋まった行の 2 回目は exists');
set local role postgres;
select is(public.zz_row(public.zz_saved(15)), (select r from zz_before), 'S-8: 埋める物が無ければ updated_at も変わらない');
truncate zz_before;
insert into zz_before select public.zz_row(public.zz_saved(14));
set local role authenticated;
select is(public.zz_save(p_shop_id => 14, p_memo => '新しいメモ', p_list_ids => array[public.zz_list(1)]), 'already_saved', 'S-8: メモの付いた 2 回目は already_saved');
select is(public.zz_save(p_shop_id => 14, p_source_text => '本', p_list_ids => array[public.zz_list(1)]), 'already_saved', 'S-8: 出典の付いた 2 回目は already_saved');
select is(public.zz_save(p_shop_id => 14, p_source_title => '題', p_list_ids => array[public.zz_list(1)]), 'already_saved', 'S-8: 題の付いた 2 回目は already_saved');
select is((select saved_place_id from public.save_memo_shop(null, null, 14, null, null, null, null, null, 'want_to_go', '新しいメモ', null, null, null)), public.zz_saved(14),
  'S-8: already_saved も在る行の id を返す(リストが null でも通る)');
set local role postgres;
select is(public.zz_row(public.zz_saved(14)), (select r from zz_before), 'S-8: メモの付いた 2 回目は already_saved で何も変わらない(行もリストも)');

-- ===== S-9: 送り直し(p_id) =====
set local role authenticated;
select is(public.zz_save(p_id => public.zz_saved(21), p_shop_name => '送り直し', p_memo => 'メモ', p_list_ids => array[public.zz_list(1)]), 'created', 'S-9: 1 回目は created');
select is(public.zz_save(p_id => public.zz_saved(21), p_shop_name => '送り直し', p_memo => 'メモ', p_list_ids => array[public.zz_list(1), public.zz_list(2)]), 'exists',
  'S-9: 同じ p_id の 2 回目は exists(メモが付いていても)');
select is(public.zz_save(p_id => public.zz_saved(22), p_shop_id => 22, p_shop_name => '番号の店', p_memo => 'メモ'), 'created', 'S-9: 番号の店の 1 回目は created');
select is(public.zz_save(p_id => public.zz_saved(22), p_shop_id => 22, p_shop_name => '番号の店', p_memo => 'メモ'), 'exists', 'S-9: 番号の店も、同じ p_id なら exists');
select is(public.zz_save(p_id => public.zz_saved(23), p_shop_id => 22, p_shop_name => '番号の店', p_memo => 'メモ'), 'already_saved', 'S-9: 番号の店で p_id が違い、メモが在れば already_saved');
select is(public.zz_save(p_shop_name => '二つの店') || public.zz_save(p_shop_name => '二つの店'), 'createdcreated', 'S-9: p_id なしの書いた文字のままの店は、2 回とも created');
select throws_ok($$select public.zz_save(p_id => public.zz_saved(90), p_shop_name => '乗っ取り')$$, 'P0001', 'save_memo_shop conflict', 'S-9: 他人の行の id を渡すと例外');
set local role postgres;
select is(
  (select array_agg(s.shop_name || '|' || coalesce(s.memo, '-') || '|' || (select count(*) from public.list_places l where l.saved_place_id = s.id) order by s.shop_name collate "C")
     from public.saved_places s where s.user_id = 'sf-ok' and s.shop_name in ('送り直し', '番号の店', '二つの店')),
  array['二つの店|-|0', '二つの店|-|0', '番号の店|メモ|0', '送り直し|メモ|2'], 'S-9: 送り直しは 1 行のまま・メモはそのまま・リストの重なりなし');
select is((select user_id || '|' || shop_name from public.saved_places where id = public.zz_saved(90)), 'sf-other|他人の店', 'S-9: 他人の行は変わらない');

-- ===== S-10: 断る形(何も残らない) =====
create temporary table zz_count as select count(*)::int as n from public.saved_places;
set local role authenticated;
select throws_ok($$select public.zz_save(p_shop_name => '残らない', p_list_ids => array[public.zz_list(1), public.zz_list(5)])$$, '42501', null, 'S-10: 他人のリストは 42501');
select throws_ok($$select public.zz_save(p_shop_name => '残らない', p_list_ids => array[public.zz_list(99)])$$, '42501', null, 'S-10: 無いリストは 42501');
select throws_ok($$select public.zz_save(p_place_id => public.zz_place(14), p_shop_id => 99, p_shop_name => '残らない')$$, '22023', 'invalid shop', 'S-10: 番号と place_id の両方は 22023');
select throws_ok($$select public.zz_save(p_shop_name => '残らない', p_list_ids => array[public.zz_list(1), public.zz_list(2), public.zz_list(3), public.zz_list(4)])$$, '22023', 'invalid lists', 'S-10: リスト 4 個は 22023');
select throws_ok($$select public.zz_save(p_genre => '鮨')$$, '23514', null, 'S-10: place_id も名前も無い保存は 23514');
select is(public.zz_try($$update public.saved_places set shop_name = null where id = public.zz_saved(12)$$),
  '23514 new row for relation "saved_places" violates check constraint "saved_places_place_or_name_check"', 'S-10: place_id の無い行の名前は空にできない');
select public.zz_claims('sf-ok', interval '31 days');
select throws_ok($$select public.zz_save(p_place_id => public.zz_place(14))$$, 'P0001', 'not authenticated', 'S-10: 無効なログインは not authenticated');
set local role postgres;
select is((select count(*)::int from public.saved_places), (select n from zz_count), 'S-10: 断った後、saved_places は 1 行も増えない');

-- ===== S-11: 門が閉じた人の save_memo_shop =====
set local role authenticated;
select public.zz_claims('sf-closed');
select is(public.zz_save(p_id => public.zz_saved(31), p_place_id => public.zz_place(5), p_status => 'visit_again', p_memo => 'メモ', p_source_text => 'https://example.com/c', p_source_title => '題', p_list_ids => array[public.zz_list(4)]),
  'created', 'S-11: 門が閉じた人の place_id だけの保存は created(状態・メモ・出典・リストつき)');
set local role postgres;
select is(
  (select concat_ws('|', s.status, s.memo, s.source_text, s.source_title,
            num_nonnulls(s.shop_id, s.shop_name, s.genre, s.area, s.shop_latitude, s.shop_longitude, s.google_checked_at),
            (select count(*) from public.list_places l where l.saved_place_id = s.id and l.list_id = public.zz_list(4)))
     from public.saved_places s where s.id = public.zz_saved(31)),
  'visit_again|メモ|https://example.com/c|題|0|1', 'S-11: 足した列は全部 null・リストに入る');
-- 名前の無い行(1)と、名前の入った行(32。同意が在った時に書いた形)
insert into public.saved_places (id, user_id, place_id, status, shop_name, genre, memo, updated_at)
values (public.zz_saved(32), 'sf-closed', public.zz_place(6), 'visit_again', '前の名前', '鮨', '前のメモ', now() - interval '1 day');
delete from public.list_places where saved_place_id = public.zz_saved(1);
truncate zz_before;
insert into zz_before select public.zz_row(public.zz_saved(1)) || public.zz_list(4)::text union all select public.zz_row(public.zz_saved(32)) || public.zz_list(4)::text;
set local role authenticated;
select is(public.zz_save(p_place_id => public.zz_place(1), p_list_ids => array[public.zz_list(4)]), 'exists', 'S-11: 門が閉じた人が、名前の無い在る店にリストだけを足すと exists');
select is(public.zz_save(p_place_id => public.zz_place(6), p_list_ids => array[public.zz_list(4)]), 'exists', 'S-11: 門が閉じた人が、名前の入った在る店にリストだけを足すと exists');
set local role postgres;
select set_eq($$select public.zz_row(public.zz_saved(1)) union all select public.zz_row(public.zz_saved(32))$$, $$select r from zz_before$$,
  'S-11: リストに 1 行増えただけで、ほかの列は変わらない');
truncate zz_count;
insert into zz_count select count(*)::int from public.saved_places;
set local role authenticated;
select throws_ok($$select public.zz_save(p_place_id => public.zz_place(7), p_shop_name => '店')$$, '42501', 'consent_required', 'S-11: 門が閉じた人: 名前を付けた保存は consent_required');
select throws_ok($$select public.zz_save(p_place_id => public.zz_place(1), p_genre => '鮨')$$, '42501', 'consent_required', 'S-11: 門が閉じた人: 在る店のジャンルを埋める保存は consent_required');
select throws_ok($$select public.zz_save(p_shop_id => 1, p_shop_name => '店')$$, '42501', 'consent_required', 'S-11: 門が閉じた人: 番号を付けた保存は consent_required');
select throws_ok($$select public.zz_save(p_place_id => public.zz_place(7), p_shop_id => 1)$$, '42501', 'consent_required', 'S-11: 門が閉じた人: 番号と place_id の両方も、先に consent_required');
select throws_ok($$select public.zz_save()$$, '42501', 'consent_required', 'S-11: 門が閉じた人: place_id なしの保存は consent_required');
set local role postgres;
select is((select count(*)::int from public.saved_places), (select n from zz_count), 'S-11: 止まった保存は行を増やさない');

-- ===== S-12: computed relationship saved_places(shared_list_places) =====
set local role authenticated;
select public.zz_claims('sf-closed');
select is(
  (select array_agg(concat_ws('|', slp.position, coalesce(s.id::text, '-'), s.user_id, s.place_id,
            num_nonnulls(s.status, s.memo, s.created_at, s.updated_at, s.shop_id, s.shop_name, s.genre, s.area, s.shop_latitude, s.shop_longitude, s.google_checked_at)) order by slp.position)
     from public.shared_list_places slp cross join lateral public.saved_places(slp) s),
  array['0|' || public.zz_saved(1) || '|sf-closed|' || public.zz_place(1) || '|4', '1|-|sf-closed|' || public.zz_place(3) || '|0'],
  'S-12: 保存していない店の行で 1 行返る(足した列は null)。保存した店の行は本物の行');
set local role postgres;

-- ===== S-13: place_id の無い行は、1 人の数に上限が在る =====
-- 上限の数は次の 1 文だけに書く(private.enforce_saved_shop_limit の数と同じ値)。ほかの検査に混ざらないよう、専用の利用者で見る。
create temporary table zz_limit as select 2000 as n;
grant select on zz_limit to authenticated;
insert into public.profiles (id, username) values ('sf-limit', 'sflimit');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
select 'sf-limit', g.terms, g.privacy, now() from zz_gate g;
select is(
  (select concat_ws('|', p.prosecdef, array_to_string(p.proconfig, ','),
            (select count(*) from aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where a.grantee <> p.proowner))
     from pg_proc p where p.oid = 'private.enforce_saved_shop_limit()'::regprocedure),
  'f|search_path=""|0', 'S-13: 上限の関数は SECURITY INVOKER・search_path は空・誰も実行できない');
set local role authenticated;
select public.zz_claims('sf-limit');
insert into public.saved_places (id, user_id, place_id, status) values (public.zz_saved(41), 'sf-limit', public.zz_place(21), 'want_to_go');
select is(public.zz_try($$insert into public.saved_places (user_id, status, shop_name) select 'sf-limit', 'want_to_go', '店' || i from zz_limit, generate_series(1, n + 1) i$$),
  '54000 saved_shop_limit_exceeded', 'S-13: 1 文で上限 + 1 件を入れると 54000');
select lives_ok($$insert into public.saved_places (id, user_id, status, shop_name)
  select case when i = 1 then public.zz_saved(42) else gen_random_uuid() end, 'sf-limit', 'want_to_go', '店' || i from zz_limit, generate_series(1, n) i$$,
  'S-13: 上限の数までは入る(place_id の在る行は数えない)');
select is((select count(*)::int from public.saved_places where place_id is null), (select n from zz_limit), 'S-13: 前提: place_id の無い行が上限の数だけ在る');
select is(public.zz_try(v.sql), '54000 saved_shop_limit_exceeded', 'S-13: 上限の人の次の 1 件は 54000(' || v.name || ')')
from (values
  ($$insert into public.saved_places (user_id, status, shop_name) values ('sf-limit', 'want_to_go', '次の店')$$, '直接の insert'),
  ($$select public.zz_save(p_shop_name => '次の店')$$, 'save_memo_shop'),
  ($$update public.saved_places set place_id = null, shop_name = '次の店' where id = public.zz_saved(41)$$, 'place_id を null にする update')
) v(sql, name);
select is(public.zz_try(v.sql), 'ok 1', 'S-13: 上限の人も、' || v.name || 'は通る')
from (values
  ($$insert into public.saved_places (user_id, place_id, status) values ('sf-limit', public.zz_place(22), 'want_to_go')$$, 'place_id の在る insert'),
  ($$select public.zz_save(p_place_id => public.zz_place(22), p_shop_name => '店')$$, 'place_id の在る save_memo_shop'),
  ($$update public.saved_places set shop_name = '直した名前', memo = 'メモ', status = 'visit_again' where id = public.zz_saved(42)$$, '在る行の書き直し'),
  ($$update public.saved_places set place_id = public.zz_place(22) where id = public.zz_saved(42) and place_id is null$$, '結ぶ update(null → 値)')
) v(sql, name);
select public.zz_claims('sf-ok');
select is(public.zz_try($$insert into public.saved_places (user_id, status, shop_name) values ('sf-ok', 'want_to_go', 'ほかの人の店')$$), 'ok 1', 'S-13: ほかの人は影響を受けない');
select public.zz_claims('sf-limit');
delete from public.saved_places where id = public.zz_saved(42);
select is((select count(*)::int from public.saved_places where place_id is null), (select n - 1 from zz_limit), 'S-13: 前提: 1 件消えた');
select lives_ok($$insert into public.saved_places (user_id, status, shop_name) values ('sf-limit', 'want_to_go', '次の店')$$, 'S-13: 1 件消すと、また 1 件足せる');
select is(public.zz_try($$insert into public.saved_places (user_id, status, shop_name) values ('sf-limit', 'want_to_go', 'その次の店')$$),
  '54000 saved_shop_limit_exceeded', 'S-13: 足した後の次の 1 件は、また 54000');
set local role postgres;

select * from finish();
rollback;

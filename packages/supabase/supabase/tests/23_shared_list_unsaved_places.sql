-- shared-list-unsaved-places: 一時リストに保存していない店を入れる(32 本目 20261216000001_shared_list_unsaved_places.sql)の検査。
-- 計画 /mnt/project-files/harema/temp-list-unsaved/PLAN.md(改訂 3)の 9.1 の U-1・U-3〜U-15(U-2 の埋め戻しは pgTAP でなく supabase CLI の db reset --version で見る。
-- U-16 の agreement_state の列は 18)。
-- 2 つの門(private.share_search_ok・public.shared_lists_search_open)の確かめは、この検査が持つ(U-13)。改定の行(規約 3・ポリシー 6)は別の単位の 33 本目で、
-- この検査は 3・6 の行を消してから、自分で足す(33 本目の有無に依らない)。規約 2・ポリシー 5 の行(30 本目)は在るまま(share_ok の門を通すため)。
-- 利用者: un-a(番号 3/6・持ち主)・un-b(2/5)・un-c(3/6・他人・受け手)・un-t3p5(3/5)・un-t2p6(2/6)。
-- 書き換えと削除の検査は、行数を返す補助 zz_rows(動的な文を呼んだ人の権限で流し、影響した行数を返す)で行う。
begin;
select plan(111);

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
create function public.zz_rows(p_sql text)
returns integer
language plpgsql
as $f$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end
$f$;
grant execute on function public.zz_rows(text) to public;

-- 3・6 の行は消して始める(門の検査は自分で行を入れる)。2・5 の行(share_ok の門)は在る。
delete from private.legal_revisions where (doc = 'terms' and version >= 3) or (doc = 'privacy' and version >= 6);
select is(
  (select count(*)::int from private.legal_revisions r where (r.doc, r.version) in (('terms', 2), ('privacy', 5))),
  2, 'U-0: 規約 2・ポリシー 5 の行は在る(share_ok の門が通る前提)');

insert into public.profiles (id, username) values
  ('un-a', 'una'), ('un-b', 'unb'), ('un-c', 'unc'), ('un-t3p5', 'unt3p5'), ('un-t2p6', 'unt2p6');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at) values
  ('un-a', 3, 6, now()), ('un-b', 2, 5, now()), ('un-c', 3, 6, now()), ('un-t3p5', 3, 5, now()), ('un-t2p6', 2, 6, now());

-- 店: un_p_a・un_p_b・un_p_s は保存していない店・保存した店の検査用。un_p_old は一時リストだけが指す古い店・un_p_old2 は誰も指さない古い店(U-11)。
insert into public.places (google_place_id, latitude, longitude, cached_at) values
  ('un_p_a', 35.0, 139.0, now()), ('un_p_b', 35.0, 139.0, now()), ('un_p_s', 35.0, 139.0, now()),
  ('un_p_old', 35.0, 139.0, now() - interval '40 days'), ('un_p_old2', 35.0, 139.0, now() - interval '40 days');
create temp table zz_pl on commit drop as select google_place_id as g, id from public.places;
grant select on zz_pl to public;

-- 保存した店: un-a は seed_place_001(出典 URL・メモ 'mem-a')・seed_place_002・un_p_s・un_p_b。un-b は seed_place_001。un-c は seed_place_003。
insert into public.saved_places (user_id, place_id, status, memo, source_text, source_title) values
  ('un-a', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', 'mem-a', 'https://example.com/a', 'T-A'),
  ('un-a', 'a0000000-0000-0000-0000-000000000002', 'visit_again', null, null, null),
  ('un-a', (select id from zz_pl where g = 'un_p_s'), 'want_to_go', null, null, null),
  ('un-a', (select id from zz_pl where g = 'un_p_b'), 'want_to_go', null, null, null),
  ('un-b', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', null, null, null),
  ('un-c', 'a0000000-0000-0000-0000-000000000003', 'no_thanks', null, null, null);
create temp table zz_sp on commit drop as
  select sp.user_id as u, p.google_place_id as g, sp.id from public.saved_places sp join public.places p on p.id = sp.place_id;
grant select on zz_sp to public;
create temp table zz_cnt on commit drop as select count(*)::int as n from public.saved_places;
grant select on zz_cnt to public;

-- 共有のリスト(postgres が作る): ua1 = un-a(位置 0 に保存した店 seed_place_001・専用メモ 'lm-a')・ub1 = un-b・uc1 = un-c・ut1 = un-t3p5・ut2 = un-t2p6
insert into public.shared_lists (user_id, name) values
  ('un-a', 'ua1'), ('un-b', 'ub1'), ('un-c', 'uc1'), ('un-t3p5', 'ut1'), ('un-t2p6', 'ut2');
-- 準備の行は place_id を自分で付ける(保存した店の place_id と同じ値)。トリガーの上書きに頼らない: トリガーの上書きを外して壊した時(B4)に、
-- 先頭のこの準備で落ちて U-3 まで届かない形にしない(U-3 の検査そのものが落ちるようにする)。上書きは U-3 が見る。
insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id, memo)
select (select id from public.shared_lists where name = 'ua1'), 0, z.id, sp.place_id, 'lm-a'
  from zz_sp z join public.saved_places sp on sp.id = z.id
 where z.u = 'un-a' and z.g = 'seed_place_001';
create temp table zz_tok on commit drop as select name, token, id from public.shared_lists;
grant select on zz_tok to public;

-- ===== U-1 列と制約 =====
select is(
  (select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text
     from pg_attribute a where a.attrelid = 'public.shared_list_places'::regclass and a.attname = 'place_id'),
  'place_id:uuid:false', 'U-1: place_id は uuid(42 本目から null を許す = Google の番号の無い店)');
select is(
  (select a.attnotnull from pg_attribute a where a.attrelid = 'public.shared_list_places'::regclass and a.attname = 'saved_place_id'),
  false, 'U-1: saved_place_id は null を許す');
select is(
  (select array_agg(conname::text || ':' || (select r.relname from pg_class r where r.oid = confrelid)::text || ':' || confdeltype::text order by conname) from pg_constraint
    where conrelid = 'public.shared_list_places'::regclass and contype = 'f'),
  array['shared_list_places_place_id_fkey:places:c', 'shared_list_places_saved_place_id_fkey:saved_places:c', 'shared_list_places_shared_list_id_fkey:shared_lists:c'],
  'U-1: 外部キー 3 本(places・saved_places・shared_lists)は全て on delete cascade');
select is(
  (select array_agg(conname::text || ':' || pg_get_constraintdef(oid) order by conname) from pg_constraint
    where conrelid = 'public.shared_list_places'::regclass and contype in ('p', 'u')),
  array['shared_list_places_id_key:UNIQUE (id)', 'shared_list_places_pkey:PRIMARY KEY (shared_list_id, "position")', 'shared_list_places_shared_list_id_place_id_key:UNIQUE (shared_list_id, place_id)'],
  'U-1: 一意の制約は (shared_list_id, place_id) と、42 本目で足した行の識別子 id(42 本目の部分一意の索引は 33 が見る)');
select is(
  (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'idx_shared_list_places_place'),
  'CREATE INDEX idx_shared_list_places_place ON public.shared_list_places USING btree (place_id)', 'U-1: place_id の索引');
select is(
  (select array_agg(c.relname || '.' || a.attname order by c.relname, a.attname) from pg_attribute a join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('shared_lists', 'shared_list_places', 'shared_list_votes') and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE')),
  array['shared_list_places.memo', 'shared_lists.expires_at'], 'U-1: 列の UPDATE 権限は今のまま(place_id は変えられない)');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'shared_list_places' and policyname = 'shared_list_places_insert_own'
      and position('share_search_ok' in with_check) > 0 and position('saved_place_id IS NULL' in with_check) > 0),
  1, 'U-1: insert の policy の保存していない店の枝(saved_place_id が null)が share_search_ok を見る');

-- ===== U-13 2 つの門の真偽(行の有無・適用の前後・同意の有無) =====
set local role authenticated;
select public.zz_claims('un-a');
select is(public.shared_lists_search_open(), false, 'U-13: (3, 6) の行が無ければ shared_lists_search_open は偽');
select is(private.share_search_ok(), false, 'U-13: (3, 6) の行が無ければ share_search_ok は偽(番号 3/6 の un-a でも)');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 1, (select id from zz_pl where g = 'un_p_a'))$$,
  '42501', null, 'U-4: 改定の行が無い間は、番号 3/6 の人も保存していない店の行を入れられない(42501)');
set local role postgres;
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 3, date '2026-12-20', now() - interval '1 hour', true, false, array['n'], array['n']);
set local role authenticated;
select public.zz_claims('un-a');
select is(public.shared_lists_search_open(), false, 'U-13: (terms, 3) の行だけでは shared_lists_search_open は偽');
select is(private.share_search_ok(), false, 'U-13: (terms, 3) の行だけでは share_search_ok は偽');
set local role postgres;
delete from private.legal_revisions where doc = 'terms' and version = 3;
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('privacy', 6, date '2026-12-20', now() - interval '1 hour', true, false, array['n'], array['n']);
set local role authenticated;
select public.zz_claims('un-a');
select is(public.shared_lists_search_open(), false, 'U-13: (privacy, 6) の行だけでは shared_lists_search_open は偽');
select is(private.share_search_ok(), false, 'U-13: (privacy, 6) の行だけでは share_search_ok は偽');
-- 両方の行が在り、適用は未来(1 時間後)
set local role postgres;
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 3, date '2026-12-20', now() + interval '1 hour', true, false, array['n'], array['n']);
update private.legal_revisions set effective_at = now() + interval '1 hour' where doc = 'privacy' and version = 6;
set local role authenticated;
select public.zz_claims('un-a');
select is(public.shared_lists_search_open(), false, 'U-13: 両方の行が在っても、適用の前は shared_lists_search_open は偽');
select is(private.share_search_ok(), false, 'U-13: 適用の前は share_search_ok は偽(番号 3/6 の un-a でも)');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 1, (select id from zz_pl where g = 'un_p_a'))$$,
  '42501', null, 'U-4: 適用の前は、番号 3/6 の人も保存していない店の行を入れられない(42501)');
-- 片方だけ適用の前(terms は過去・privacy は未来)
set local role postgres;
update private.legal_revisions set effective_at = now() - interval '1 hour' where doc = 'terms' and version = 3;
set local role authenticated;
select public.zz_claims('un-a');
select is(private.share_search_ok(), false, 'U-13: 片方(privacy)だけ適用の前なら share_search_ok は偽');
select is(public.shared_lists_search_open(), false, 'U-13: 片方(privacy)だけ適用の前なら shared_lists_search_open は偽');
-- 両方が適用の後
set local role postgres;
update private.legal_revisions set effective_at = now() - interval '1 hour' where doc = 'privacy' and version = 6;
set local role authenticated;
select public.zz_claims('un-a');
select is(public.shared_lists_search_open(), true, 'U-13: 両方の行が適用の後なら shared_lists_search_open は真');
select is(private.share_search_ok(), true, 'U-13: 番号 3/6 の人は share_search_ok が真');
select public.zz_claims('un-b');
select is(public.shared_lists_search_open(), true, 'U-13: 入口は本人の同意を見ない(番号 2/5 の un-b でも真)');
select is(private.share_search_ok(), false, 'U-13: 番号 2/5 の人は share_search_ok が偽');
select public.zz_claims('un-t3p5');
select is(private.share_search_ok(), false, 'U-13: 規約 3・ポリシー 5 の人は share_search_ok が偽(片方だけ)');
select public.zz_claims('un-t2p6');
select is(private.share_search_ok(), false, 'U-13: 規約 2・ポリシー 6 の人は share_search_ok が偽(片方だけ)');
select public.zz_claims('un-a', interval '31 days');
select is(public.shared_lists_search_open(), false, 'U-13: 失効したログインは shared_lists_search_open が偽(例外にならない)');
select public.zz_claims('un-nobody');
select is(private.share_search_ok(), false, 'U-13: user_agreements の行が無い人は share_search_ok が偽');

-- ===== U-4 同意の無い人は保存していない店の行を入れられない・U-5 saved_places は増えない =====
select public.zz_claims('un-b');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ub1'), 0, (select id from zz_pl where g = 'un_p_a'))$$,
  '42501', null, 'U-4: 同意が規約 3・ポリシー 6 に満たない人(2/5)は保存していない店の行を入れられない(42501)');
select public.zz_claims('un-t3p5');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ut1'), 0, (select id from zz_pl where g = 'un_p_a'))$$,
  '42501', null, 'U-4: 規約 3・ポリシー 5 の人は 42501');
select public.zz_claims('un-t2p6');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ut2'), 0, (select id from zz_pl where g = 'un_p_a'))$$,
  '42501', null, 'U-4: 規約 2・ポリシー 6 の人は 42501');
-- 同意の足りない人でも、保存した店の行は今までどおり入れられる(2 つの門の差)
select public.zz_claims('un-b');
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id) values ((select id from zz_tok where name = 'ub1'), 0, (select id from zz_sp where u = 'un-b' and g = 'seed_place_001'))$$,
  'U-4: 番号 2/5 の人も、保存した店の行は入れられる(share_ok の門だけ)');
select is((select count(*)::int from public.shared_list_places where shared_list_id = (select id from zz_tok where name = 'ub1')), 1, 'U-4: (確認)un-b のリストには保存した店の 1 行だけ');
-- 番号 3/6 の人は入れられる
select public.zz_claims('un-a');
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 1, (select id from zz_pl where g = 'un_p_a'))$$,
  'U-4: 番号 3/6・適用の後なら、保存していない店の行(saved_place_id なし)を入れられる');
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id, memo) values ((select id from zz_tok where name = 'ua1'), 2, (select id from zz_pl where g = 'un_p_s'), 'lm-s')$$,
  'U-4: もう 1 店(un_p_s)。専用のメモも付けられる');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 9, gen_random_uuid())$$,
  '23503', null, 'U-4: places に無い place_id は外部キーで拒否(23503)');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position) values ((select id from zz_tok where name = 'ua1'), 9)$$,
  '42501', null, 'U-4: saved_place_id も place_id も無い行は、番号 3/6 の人には policy で拒否(42501。42 本目から、番号の無い店の門 share_shops_ok が見る)');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id) values ((select id from zz_tok where name = 'ua1'), 9, (select id from zz_sp where u = 'un-b' and g = 'seed_place_001'))$$,
  '42501', null, 'U-4: 他人の保存した店(un-b)は、自分のリストにも入れられない(42501)');

-- ===== U-4b 他人のリストには入れられない(持ち主の条件は枝の外) =====
select public.zz_claims('un-c');
select is(public.shared_lists_search_open(), true, 'U-4b: (準備)un-c は番号 3/6');
select is(private.share_search_ok(), true, 'U-4b: (準備)un-c は share_search_ok が真');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 8, (select id from zz_pl where g = 'un_p_b'))$$,
  '42501', null, 'U-4b: 本人の同意が規約 3・ポリシー 6 以上でも、他人のリスト(un-a の ua1)には保存していない店の行を入れられない(42501)');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id) values ((select id from zz_tok where name = 'ua1'), 8, (select id from zz_sp where u = 'un-c' and g = 'seed_place_003'))$$,
  '42501', null, 'U-4b: 他人のリストには、自分の保存した店の行も入れられない(42501)');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, place_id) values (gen_random_uuid(), 0, (select id from zz_pl where g = 'un_p_b'))$$,
  '42501', null, 'U-4b: 存在しないリストの id へも入らない(42501)');
set local role postgres;
select is((select count(*)::int from public.shared_list_places where shared_list_id = (select id from zz_tok where name = 'ua1')), 3, 'U-4b: (確認)ua1 は保存した店 1・保存していない店 2 の 3 行のまま');

-- ===== U-3 トリガーの上書き・U-6 重なりの扱い =====
-- un-a が呼ぶ側の place_id を間違えて送っても、保存した店の place_id に上書きされる(un_p_b の保存した店に un_p_a の place_id を付けて送る)
set local role authenticated;
select public.zz_claims('un-a');
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id)
    values ((select id from zz_tok where name = 'ua1'), 3, (select id from zz_sp where u = 'un-a' and g = 'un_p_b'), (select id from zz_pl where g = 'un_p_a'))$$,
  'U-3: 保存した店の行に、違う店の place_id を付けて送っても通る(上書きされる)');
select is(
  (select slp.place_id from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.position = 3),
  (select id from zz_pl where g = 'un_p_b'), 'U-3: place_id は保存した店の place_id(un_p_b)に上書きされた');
set local role postgres;
insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id)
values ((select id from zz_tok where name = 'ua1'), 10, (select id from zz_sp where u = 'un-a' and g = 'seed_place_002'), (select id from zz_pl where g = 'un_p_a'));
select is(
  (select slp.place_id from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.position = 10),
  'a0000000-0000-0000-0000-000000000002'::uuid, 'U-3: postgres の直の insert でも place_id は保存した店の place_id に上書きされる');
delete from public.shared_list_places where shared_list_id = (select id from zz_tok where name = 'ua1') and position = 10;
-- U-6: 保存していない店として入っている店を、保存した店として入れ直す(iOS 2.2.0 の「リストに入れる」)→ 文は通り、その行だけ飛ぶ。他の店は入る。
set local role authenticated;
select public.zz_claims('un-a');
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from zz_tok where name = 'ua1'), 4, (select id from zz_sp where u = 'un-a' and g = 'seed_place_002')
    union all
    select (select id from zz_tok where name = 'ua1'), 5, (select id from zz_sp where u = 'un-a' and g = 'un_p_s')$$,
  'U-6: 保存していない店として入っている店(un_p_s)を保存した店として入れ直しても、文全体は落ちない(23505 にならない)');
select is(
  (select array_agg(slp.position::text order by slp.position) from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1')),
  array['0', '1', '2', '3', '4'], 'U-6: 重なる位置 5 の行は飛ぶ・重ならない位置 4(seed_place_002)の行は入る');
select is(
  (select slp.saved_place_id from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.position = 2),
  null::uuid, 'U-6: 保存していない店として入っていた店は、保存していない店のまま(saved_place_id は null)');
-- 42 本目から、保存していない店を入れる向きの重なりも飛ばす(前は 23505 で文全体が落ちた)
select is(
  public.zz_rows($$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 6, (select id from zz_pl where g = 'un_p_s'))$$),
  0, 'U-6: 保存していない店の重なり(同じ店を保存していない店として 2 回)は、行を飛ばす(0 行)');
select is(
  public.zz_rows($$insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'ua1'), 6, 'a0000000-0000-0000-0000-000000000002')$$),
  0, 'U-6: 保存した店として入っている店を保存していない店として入れ直すのも、行を飛ばす(0 行)');
select is(
  (select array_agg(slp.position::text order by slp.position) from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1')),
  array['0', '1', '2', '3', '4'], 'U-6: 飛ばした後も、店は 5 行のまま');

-- ===== U-5 保存していない店を入れても saved_places の行数は変わらない =====
set local role postgres;
select is((select count(*)::int from public.saved_places), (select n from zz_cnt), 'U-5: 保存していない店を入れても saved_places の行数は変わらない(全体)');
select is((select count(*)::int from public.saved_places where user_id = 'un-a'), 4, 'U-5: un-a の保存した店は 4 のまま');
select is(
  (select count(*)::int from public.saved_places sp where sp.user_id = 'un-a' and sp.place_id = (select id from zz_pl where g = 'un_p_a')),
  0, 'U-5: 保存していない店として入れた店(un_p_a)は保存した店に無い');

-- ===== U-7 create_shared_list は保存した店と保存していない店を混ぜて作れる =====
set local role authenticated;
select public.zz_claims('un-c');
-- 失敗する呼び出しは、上限 2 個の数え(54000)に先に当たらないよう、成功する呼び出しの前に行う
select throws_ok(
  $$select * from public.create_shared_list('mix2', 30, jsonb_build_array(jsonb_build_object('place_id', (select id from zz_pl where g = 'un_p_a'), 'saved_place_id', (select id from zz_sp where u = 'un-c' and g = 'seed_place_003'), 'memo', null)))$$,
  '22023', 'invalid items', 'U-7: saved_place_id と place_id の両方を持つ要素は 22023');
select throws_ok(
  $$select * from public.create_shared_list('mix2', 30, jsonb_build_array(jsonb_build_object('memo', 'x')))$$,
  '22023', 'invalid items', 'U-7: どちらも無い要素は 22023');
select throws_ok(
  $$select * from public.create_shared_list('mix2', 30, jsonb_build_array('x'::text))$$,
  '22023', 'invalid items', 'U-7: object でない要素は 22023');
select throws_ok(
  $$select * from public.create_shared_list('mix2', 30, jsonb_build_array(jsonb_build_object('place_id', 'not-a-uuid', 'memo', null)))$$,
  '22P02', null, 'U-7: uuid でない place_id は 22P02');
select throws_ok(
  $$select * from public.create_shared_list('mix2', 30, jsonb_build_array(jsonb_build_object('place_id', gen_random_uuid(), 'memo', null)))$$,
  '23503', null, 'U-7: places に無い place_id は 23503');
select is(
  (select count(*)::int from public.create_shared_list('mix2', 30, jsonb_build_array(jsonb_build_object('place_id', (select id from zz_pl where g = 'un_p_a'), 'memo', null), jsonb_build_object('place_id', (select id from zz_pl where g = 'un_p_a'), 'memo', null)))),
  1, 'U-7: 同じ保存していない店を 2 回渡しても作れる(42 本目から、重なる行は飛ばす。保存した店と同じ)');
select is(
  (select array_agg(slp.position::text) from public.shared_list_places slp where slp.shared_list_id = (select id from public.shared_lists where name = 'mix2')),
  array['0'], 'U-7: 入るのは 1 行だけ');
select is(public.zz_rows($$delete from public.shared_lists where name = 'mix2'$$), 1, 'U-7: (片付け)上限 2 個の数えに残さない');
select is(
  (select count(*)::int from public.create_shared_list('mix', 30, jsonb_build_array(
     jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'un-c' and g = 'seed_place_003'), 'memo', 'mix-m'),
     jsonb_build_object('place_id', (select id from zz_pl where g = 'un_p_a'), 'memo', null),
     jsonb_build_object('place_id', (select id from zz_pl where g = 'un_p_b'), 'memo', E'a\nb')))),
  1, 'U-7: 保存した店 1・保存していない店 2 を混ぜて作れる(戻りは 1 行)');
select is(
  (select array_agg(slp.position::text || ':' || pl.google_place_id || ':' || (slp.saved_place_id is not null)::text || ':' || coalesce(slp.memo, '-') order by slp.position)
     from public.shared_list_places slp join public.places pl on pl.id = slp.place_id
    where slp.shared_list_id = (select id from public.shared_lists where name = 'mix')),
  array['0:seed_place_003:true:mix-m', '1:un_p_a:false:-', E'2:un_p_b:false:a\nb'],
  'U-7: 位置は配列の順・保存した店の行は saved_place_id が非 null・保存していない店の行は null・place_id から店が引ける');
select public.zz_claims('un-b');
select throws_ok(
  $$select * from public.create_shared_list('mix-b', 30, jsonb_build_array(jsonb_build_object('place_id', (select id from zz_pl where g = 'un_p_a'), 'memo', null)))$$,
  '42501', null, 'U-7: 同意が規約 3・ポリシー 6 に満たない人(2/5)が保存していない店を含めて作ると 42501');
select is((select count(*)::int from public.shared_lists where name = 'mix-b'), 0, 'U-7: 失敗した呼び出しはリストを残さない');
select lives_ok(
  $$select * from public.create_shared_list('mix-b2', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'un-b' and g = 'seed_place_001'), 'memo', null)))$$,
  'U-7: 同じ人(2/5)が保存した店だけで作るのは今までどおり通る');

-- ===== U-8 shared_list_view は保存していない店も返す =====
set local role anon;
select is(
  (select array_agg(g order by pos) from (select v.google_place_id as g, v."position" as pos from public.shared_list_view((select token from zz_tok where name = 'ua1')) v) q),
  array['seed_place_001', 'un_p_a', 'un_p_s', 'un_p_b', 'seed_place_002'],
  'U-8: 保存した店・保存していない店を位置の順に返す(google_place_id は place_id から)');
select is(
  (select array_agg(coalesce(v.source_url, '-') || '/' || coalesce(v.source_title, '-') || '/' || coalesce(v.memo, '-') order by v."position")
     from public.shared_list_view((select token from zz_tok where name = 'ua1')) v),
  array['https://example.com/a/T-A/lm-a', '-/-/-', '-/-/lm-s', '-/-/-', '-/-/-'],
  'U-8: 出典は保存した店の行だけ(保存していない店は出典なし)・専用のメモは両方に付く');
select is(
  (select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'ub1')) v where v."position" is not null),
  1, 'U-8: 別のリストは別の店だけ');
select is(
  (select pg_get_function_result(oid) from pg_proc where oid = 'public.shared_list_view(text)'::regprocedure),
  'TABLE(list_name text, expires_at timestamp with time zone, "position" smallint, google_place_id text, source_url text, source_title text, memo text, votes integer, voters text[], row_id uuid, shop_name text, genre text, area text, shop_latitude double precision, shop_longitude double precision)',
  'U-8: 前からの 9 列の名前と型は変わらない(42 本目で末尾に 6 列)');

-- ===== U-9 投票(5 引数)は保存していない店の google_place_id も照らす =====
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick1', 'cast', 1::smallint, 'un_p_a'), 'cast', 'U-9: 保存していない店(位置 1)に、店の印が合えば cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick2', 'cast', 1::smallint, 'un_p_zzz'), 'place_changed', 'U-9: 保存していない店の印が合わなければ place_changed');
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick1', 'change', 2::smallint, 'un_p_s'), 'changed', 'U-9: 保存していない店から別の保存していない店へ change');
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick1', 'change', 0::smallint, 'seed_place_001'), 'changed', 'U-9: 保存した店(位置 0)へ change(印は place_id から引く)');
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick1', 'cancel', null, null), 'cancelled', 'U-9: cancel');
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick3', 'cast', 7::smallint, 'x'), 'no_place', 'U-9: 店の無い位置は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'ua1'), 'nick3', 'cast', 2::smallint, 'un_p_s'), 'cast', 'U-9: (準備)un_p_s に nick3 が cast');
select is(
  (select v.votes::text || ':' || array_to_string(v.voters, ',') from public.shared_list_view((select token from zz_tok where name = 'ua1')) v where v."position" = 2),
  '1:nick3', 'U-9: 保存していない店の票の数と投票者が view に出る');
set local role authenticated;
select public.zz_claims('un-a');
select is(
  (select array_agg(c.position::text || ':' || c.votes::text order by c.position) from public.shared_list_vote_counts((select id from zz_tok where name = 'ua1')) c),
  array['0:0', '1:0', '2:1', '3:0', '4:0'], 'U-9: 持ち主は保存した店・保存していない店とも店ごとの票の数を読める');

-- ===== U-14 computed relationship saved_places(shared_list_places) =====
select is(
  (select sp.id from public.shared_list_places slp cross join lateral public.saved_places(slp) sp
    where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.position = 0),
  (select id from zz_sp where u = 'un-a' and g = 'seed_place_001'), 'U-14: 保存した店の行は本物の保存した店の行(id が同じ)');
select is(
  (select sp.memo from public.shared_list_places slp cross join lateral public.saved_places(slp) sp
    where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.position = 0),
  'mem-a', 'U-14: 保存した店の行は普段のメモも本物のまま');
select is(
  (select count(*)::int from public.shared_list_places slp cross join lateral public.saved_places(slp) sp
    where slp.shared_list_id = (select id from zz_tok where name = 'ua1')),
  5, 'U-14: 全ての行(保存した 3・保存していない 2)で 1 行ずつ返る');
select is(
  (select (sp.id is null)::text || ':' || (sp.place_id = slp.place_id)::text || ':' || sp.user_id || ':' || (sp.memo is null)::text
     from public.shared_list_places slp cross join lateral public.saved_places(slp) sp
    where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.position = 1),
  'true:true:un-a:true', 'U-14: 保存していない店の行は、id・memo が null・place_id は行の place_id・user_id は本人の sub の作った 1 行');
select is(
  (select count(*)::int from public.saved_places(row((select id from zz_tok where name = 'ua1'), 0::smallint, (select id from zz_sp where u = 'un-a' and g = 'seed_place_001'), null::text, (select id from zz_pl where g = 'seed_place_001'), gen_random_uuid(), null::bigint, null::text, null::text, null::text, null::numeric, null::numeric)::public.shared_list_places)),
  1, 'U-14: 持ち主の保存した店の行は、持ち主が呼べば返る');
select public.zz_claims('un-c');
select is(
  (select count(*)::int from public.saved_places(row((select id from zz_tok where name = 'ua1'), 0::smallint, (select id from zz_sp where u = 'un-a' and g = 'seed_place_001'), null::text, (select id from zz_pl where g = 'seed_place_001'), gen_random_uuid(), null::bigint, null::text, null::text, null::text, null::numeric, null::numeric)::public.shared_list_places)),
  0, 'U-14: 他人が呼んでも、保存した店の行は RLS で 0 行(他人の保存した店は見えない)');
select public.zz_claims('un-a', interval '31 days');
select is(
  (select count(*)::int from public.saved_places(row((select id from zz_tok where name = 'ua1'), 1::smallint, null::uuid, null::text, (select id from zz_pl where g = 'un_p_a'), gen_random_uuid(), null::bigint, null::text, null::text, null::text, null::numeric, null::numeric)::public.shared_list_places)),
  0, 'U-14: 失効したログインは、保存していない店の行の作った 1 行も返さない(0 行)');
select is(
  (select p.provolatile::text || ':' || p.proretset::text || ':' || p.prorows::text || ':' || p.prosecdef::text || ':' || (p.proconfig = array['search_path=""'])::text
     from pg_proc p where p.oid = 'public.saved_places(public.shared_list_places)'::regprocedure),
  's:true:1:false:true', 'U-14: stable・setof・rows 1・SECURITY INVOKER・search_path 固定');
select is(
  (select prorettype::regtype::text from pg_proc where oid = 'public.saved_places(public.shared_list_places)'::regprocedure) in ('saved_places', 'public.saved_places'),
  true, 'U-14: 戻りは saved_places の行');

-- ===== U-10 まとめて保存(import_shared_list)は保存していない店も入れる =====
select public.zz_claims('un-c');
select is(
  (select r.added::text || ':' || r.already::text from public.import_shared_list((select token from zz_tok where name = 'ua1')) r),
  '5:0', 'U-10: 5 店(保存した 3・保存していない 2)が全て新しく入る');
set local role postgres;
select is(
  (select array_agg(p.google_place_id || '/' || sp.status::text || '/' || coalesce(sp.source_text, '-') || '/' || coalesce(sp.source_title, '-') order by p.google_place_id)
     from public.saved_places sp join public.places p on p.id = sp.place_id where sp.user_id = 'un-c'),
  array['seed_place_001/want_to_go/https://example.com/a/T-A', 'seed_place_002/want_to_go/-/-', 'seed_place_003/no_thanks/-/-',
        'un_p_a/want_to_go/-/-', 'un_p_b/want_to_go/-/-', 'un_p_s/want_to_go/-/-'],
  'U-10: 保存していない店は want_to_go で入り(出典なし)、保存した店の出典(URL とその題)だけ写る。元から在る行は変わらない');
set local role authenticated;
select public.zz_claims('un-c');
select is(
  (select r.added::text || ':' || r.already::text from public.import_shared_list((select token from zz_tok where name = 'ua1')) r),
  '0:5', 'U-10: もう一度はどれも既に在る(0:5)');

-- ===== U-11 purge は一時リストの店を消さず座標だけ null にする =====
set local role postgres;
insert into public.shared_list_places (shared_list_id, position, place_id) values ((select id from zz_tok where name = 'uc1'), 0, (select id from zz_pl where g = 'un_p_old'));
select private.purge_stale_place_coordinates();
select is(
  (select count(*)::int from public.places where google_place_id = 'un_p_old'), 1,
  'U-11: 一時リストだけが指す古い店は、purge でも行ごと消えない');
select is(
  (select (latitude is null and longitude is null)::text from public.places where google_place_id = 'un_p_old'), 'true',
  'U-11: 一時リストが指す古い店は座標だけ null になる');
select is(
  (select count(*)::int from public.shared_list_places where shared_list_id = (select id from zz_tok where name = 'uc1') and place_id = (select id from zz_pl where g = 'un_p_old')),
  1, 'U-11: purge の後も一時リストの行は残る(店が黙って外れない)');
select is(
  (select count(*)::int from public.places where google_place_id = 'un_p_old2'), 0,
  'U-11: 誰も指さない古い店は行ごと消える(今までどおり)');
select is(
  (select (length(p.prosrc) - length(replace(p.prosrc, 'public.shared_list_places slp', ''))) / length('public.shared_list_places slp')
     from pg_proc p where p.oid = 'private.purge_stale_place_coordinates()'::regprocedure),
  2, 'U-11: 候補を取る文と、取った後の確かめ直しの削除の文の両方に一時リストの条件がある(prosrc の照合)');
select is(
  (select (length(p.prosrc) - length(replace(p.prosrc, 'public.saved_places s', ''))) / length('public.saved_places s')
     from pg_proc p where p.oid = 'private.purge_stale_place_coordinates()'::regprocedure),
  2, 'U-11: 保存の条件も両方の文に残っている(prosrc の照合)');

-- ===== U-12 保存した店の削除で、保存した店から入れた行だけが外れる =====
delete from public.saved_places where user_id = 'un-a' and place_id = 'a0000000-0000-0000-0000-000000000002';
select is(
  (select array_agg(slp.position::text order by slp.position) from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1')),
  array['0', '1', '2', '3'], 'U-12: 保存した店(seed_place_002)を消すと、その店から入れた行(位置 4)だけが外れる');
select is(
  (select count(*)::int from public.shared_list_places slp where slp.shared_list_id = (select id from zz_tok where name = 'ua1') and slp.saved_place_id is null),
  2, 'U-12: 保存していない店の行(位置 1・2)は残る');
select is(
  (select count(*)::int from public.places where google_place_id = 'seed_place_002'), 1, 'U-12: 店(places)の行は消えない');

-- ===== U-15 権限 =====
select is(
  (select array_agg(f || ':' || a::text || ':' || u::text || ':' || s::text order by k) from (
     select n.nspname || '.' || p.proname as f, p.proname collate "C" as k,
            has_function_privilege('authenticated', p.oid, 'EXECUTE') as a,
            has_function_privilege('anon', p.oid, 'EXECUTE') as u,
            has_function_privilege('service_role', p.oid, 'EXECUTE') as s
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.oid in ('private.share_search_ok()'::regprocedure, 'public.shared_lists_search_open()'::regprocedure,
                      'public.saved_places(public.shared_list_places)'::regprocedure, 'private.shared_list_places_before_insert()'::regprocedure)) q),
  array['public.saved_places:true:false:false', 'private.share_search_ok:true:false:false',
        'private.shared_list_places_before_insert:false:false:false', 'public.shared_lists_search_open:true:false:false'],
  'U-15: 新しい関数の execute は authenticated だけ(トリガーの関数は誰にも無い・anon と service_role は無い)');
select is(
  (select count(*)::int from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
    where p.oid in ('private.share_search_ok()'::regprocedure, 'public.shared_lists_search_open()'::regprocedure,
                    'public.saved_places(public.shared_list_places)'::regprocedure, 'private.shared_list_places_before_insert()'::regprocedure)
      and a.grantee = 0),
  0, 'U-15: PUBLIC の execute は 4 関数とも無い');
select is(
  (select array_agg(p.proname::text || ':' || p.prosecdef::text || ':' || (p.proconfig = array['search_path=""'])::text order by p.proname collate "C") from pg_proc p
    where p.oid in ('private.share_search_ok()'::regprocedure, 'public.shared_lists_search_open()'::regprocedure,
                    'public.saved_places(public.shared_list_places)'::regprocedure, 'private.shared_list_places_before_insert()'::regprocedure)),
  array['saved_places:false:true', 'share_search_ok:true:true', 'shared_list_places_before_insert:false:true', 'shared_lists_search_open:true:true'],
  'U-15: search_path は 4 関数とも空に固定・SECURITY DEFINER は門の 2 関数だけ(トリガーと computed relationship は INVOKER)');
select ok(
  position('session_ok' in (select prosrc from pg_proc where oid = 'public.shared_lists_search_open()'::regprocedure)) > 0
  and position('session_ok' in (select prosrc from pg_proc where oid = 'public.saved_places(public.shared_list_places)'::regprocedure)) > 0,
  'U-15: authenticated が実行できる public の 2 関数の本体に session_ok の呼び出しがある');
select is(
  (select p.prosecdef::text || ':' || (p.proconfig = array['search_path=""'])::text from pg_proc p where p.oid in (
     select p2.oid from pg_proc p2 join pg_namespace n on n.oid = p2.pronamespace where n.nspname = 'public' and p2.proname = 'create_shared_list')),
  'false:true', 'U-15: create_shared_list は SECURITY INVOKER のまま・search_path 固定');
select is(
  (select array_agg(p.proname::text || ':' || p.pronargs::text order by p.proname collate "C", p.pronargs) from pg_proc p
    where p.oid in (select p2.oid from pg_proc p2 join pg_namespace n on n.oid = p2.pronamespace where n.nspname = 'public' and p2.proname in ('shared_list_view', 'shared_list_vote', 'import_shared_list')
                      and has_function_privilege('anon', p2.oid, 'EXECUTE'))),
  array['shared_list_view:1', 'shared_list_vote:4', 'shared_list_vote:5'],
  'U-15: anon が実行できる関数は置き換えの前と同じ(view と vote の 2 つの形。import_shared_list は anon に無い)');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('shared_list_view', 'shared_list_vote', 'import_shared_list', 'create_shared_list', 'agreement_state')
      and has_function_privilege('service_role', p.oid, 'EXECUTE')),
  0, 'U-15: 置き換えた関数は service_role が実行できない');
select is(
  (select array_agg(p.proname::text || ':' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text order by p.proname, p.pronargs)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('import_shared_list', 'create_shared_list', 'agreement_state')),
  array['agreement_state:true', 'create_shared_list:true', 'import_shared_list:true'], 'U-15: 置き換えた関数の authenticated の execute は今のまま');

select * from finish();
rollback;

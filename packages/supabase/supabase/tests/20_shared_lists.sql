-- shared-lists: 一時リスト(29 本目 20261215000001_shared_lists.sql)の検査。計画 PLAN(改訂 3)§13.1 の D-1〜D-14。
-- seed の u1(11111111...)は place_001(出典 URL あり)・place_002 を保存済み。u2(22222222...)は place_003。
-- 書き換えと削除の検査は、行数を返す補助 zz_rows(動的な文を呼んだ人の権限で流し、更新・削除した行数を返す)で行う
-- (select の policy が行を隠して 0 行になるのと、門や持ち主の policy が止めて 0 行になるのを区別するため、結果は postgres に戻って数える)。
-- shared_list_view・shared_list_vote_status・shared_list_vote は anon だけが実行できる(web の見る画面と投票は cookie を付けない anon の client で呼ぶ。
-- authenticated に付けると 10_session_ok の「authenticated が実行できる関数に session_ok」の契約に当たる)。
begin;
select plan(411);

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
-- 動的な文を呼んだ人の権限(invoker)で流し、影響した行数を返す。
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

-- 4 回目以降の改定は消して始める(門の検査は自分で行を入れる)。2・5 回目の行は無い状態から始める。
delete from private.legal_revisions where (doc = 'privacy' and version >= 4) or (doc = 'terms' and version >= 2);

-- 利用者: u1(seed・番号 2/5)・u2(seed・番号 1/4)・sh-b(受け手・番号 2/5・保存あり)・sh-c(受け手・番号 1/4)・sh-lim(上限の検査・2/5)・
--         sh-t2(2/4)・sh-p5(1/5)・sh-old(1/4・record_agreement の検査)・sh-del(退会の検査・2/5)・
--         sh-cr(create_shared_list の検査・2/5)・sh-big(21 店・2/5)・sh-vl(投票の上限の検査・2/5)・
--         sh-hi(3/6・同意の記録が下げない検査)・sh-34(3/4・同意の記録が文書ごとに上げる検査)
insert into public.profiles (id, username) values
  ('sh-b', 'shb'), ('sh-c', 'shc'), ('sh-lim', 'shlim'), ('sh-t2', 'sht2'), ('sh-p5', 'shp5'), ('sh-old', 'shold'), ('sh-del', 'shdel'),
  ('sh-cr', 'shcr'), ('sh-big', 'shbig'), ('sh-vl', 'shvl'), ('sh-hi', 'shhi'), ('sh-34', 'sh34');
update public.user_agreements set agreed_terms_version = 2, agreed_privacy_version = 5, version_agreed_at = now()
 where user_id = '11111111-1111-1111-1111-111111111111';
update public.user_agreements set agreed_terms_version = 1, agreed_privacy_version = 4, version_agreed_at = now()
 where user_id = '22222222-2222-2222-2222-222222222222';
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at) values
  ('sh-b', 2, 5, now()), ('sh-c', 1, 4, now()), ('sh-lim', 2, 5, now()), ('sh-t2', 2, 4, now()),
  ('sh-p5', 1, 5, now()), ('sh-old', 1, 4, now()), ('sh-del', 2, 5, now()),
  ('sh-cr', 2, 5, now()), ('sh-big', 2, 5, now()), ('sh-vl', 2, 5, now()),
  ('sh-hi', 3, 6, now()), ('sh-34', 3, 4, now());

-- 保存した店: u1 に place_003 を足す(メモと自由記述の出典つき)。sh-b は place_001 を visit_again・メモ付きで持つ。
-- sh-lim・sh-del は place_001。sh-cr は place_001〜003。sh-vl は place_001・002。sh-big は 21 店(zz_big_01〜21)。
-- sh-hi・sh-34 は place_001(同意の記録の検査で create_shared_list を呼ぶ)。u2(22222222...)は seed の place_003。
insert into public.places (google_place_id, latitude, longitude)
select 'zz_big_' || lpad(i::text, 2, '0'), 35.0, 139.0 from generate_series(1, 21) i;
insert into public.saved_places (user_id, place_id, status, memo, source_text, source_title) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000003', 'no_thanks', 'ひみつのメモ', '友達に聞いた', '自由記述の題'),
  ('sh-b', 'a0000000-0000-0000-0000-000000000001', 'visit_again', 'mine', null, null),
  ('sh-lim', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', null, null, null),
  ('sh-del', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', null, null, null),
  ('sh-cr', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', '普段のメモ', null, null),
  ('sh-cr', 'a0000000-0000-0000-0000-000000000002', 'want_to_go', null, null, null),
  ('sh-cr', 'a0000000-0000-0000-0000-000000000003', 'want_to_go', null, null, null),
  ('sh-vl', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', null, null, null),
  ('sh-vl', 'a0000000-0000-0000-0000-000000000002', 'want_to_go', null, null, null),
  ('sh-hi', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', null, null, null),
  ('sh-34', 'a0000000-0000-0000-0000-000000000001', 'want_to_go', null, null, null);
insert into public.saved_places (user_id, place_id, status)
select 'sh-big', p.id, 'want_to_go' from public.places p where p.google_place_id like 'zz_big_%';

-- 共有のリスト(postgres が作る。トリガーが token を決める): L1 = u1 の 2 店(place_001・place_002。位置 0 のメモは 2 行)・L0 = u1 の店 0 の 1 個・
-- vlim = sh-vl の 2 店(投票の上限の検査用)
insert into public.shared_lists (user_id, name) values ('11111111-1111-1111-1111-111111111111', 'L1');
insert into public.shared_lists (user_id, name) values ('11111111-1111-1111-1111-111111111111', 'L0');
insert into public.shared_lists (user_id, name) values ('sh-vl', 'vlim');
insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo)
select (select id from public.shared_lists where name = 'L1'), p.pos, s.id, p.memo
  from (values (0, 'a0000000-0000-0000-0000-000000000001'::uuid, E'専用メモ1\n2行目'), (1, 'a0000000-0000-0000-0000-000000000002'::uuid, null)) p(pos, place, memo)
  join public.saved_places s on s.user_id = '11111111-1111-1111-1111-111111111111' and s.place_id = p.place;
insert into public.shared_list_places (shared_list_id, position, saved_place_id)
select (select id from public.shared_lists where name = 'vlim'), p.pos, s.id
  from (values (0, 'a0000000-0000-0000-0000-000000000001'::uuid), (1, 'a0000000-0000-0000-0000-000000000002'::uuid)) p(pos, place)
  join public.saved_places s on s.user_id = 'sh-vl' and s.place_id = p.place;
create temp table zz_tok on commit drop as select name, token, id from public.shared_lists;
grant select on zz_tok to public;
create temp table zz_sp on commit drop as
  select sp.user_id as u, p.google_place_id as g, sp.id from public.saved_places sp join public.places p on p.id = sp.place_id;
grant select on zz_sp to public;
create temp table zz_u1_saved on commit drop as select id from public.saved_places where user_id = '11111111-1111-1111-1111-111111111111' limit 1;
grant select on zz_u1_saved to public;

-- ===== D-1 構造 =====
select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('shared_lists', 'shared_list_places', 'shared_list_votes') and c.relrowsecurity),
  array['shared_list_places', 'shared_list_votes', 'shared_lists'], 'D1: 3 表とも RLS が有効');
select is(
  (select count(*)::int from information_schema.table_privileges
    where table_schema = 'public' and table_name in ('shared_lists', 'shared_list_places', 'shared_list_votes')
      and grantee in ('anon', 'service_role', 'PUBLIC')),
  0, 'D1: anon・service_role・PUBLIC の表の権限は 0(3 表)');
select is(
  (select count(*)::int from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('shared_lists', 'shared_list_places', 'shared_list_votes') and a.attnum > 0 and not a.attisdropped
      and (has_column_privilege('anon', c.oid, a.attnum, 'SELECT, INSERT, UPDATE, REFERENCES')
           or has_column_privilege('service_role', c.oid, a.attnum, 'SELECT, INSERT, UPDATE, REFERENCES'))),
  0, 'D1: anon・service_role は 3 表のどの列の権限も無い');
select is(
  (select array_agg(table_name || ':' || privilege_type order by table_name, privilege_type) from information_schema.table_privileges
    where table_schema = 'public' and table_name in ('shared_lists', 'shared_list_places', 'shared_list_votes') and grantee = 'authenticated'),
  array['shared_list_places:DELETE', 'shared_list_places:INSERT', 'shared_list_places:SELECT',
        'shared_lists:DELETE', 'shared_lists:INSERT', 'shared_lists:SELECT'],
  'D1: authenticated の表の権限は shared_lists と shared_list_places の select・insert・delete だけ(shared_list_votes は 0・表全体の update なし)');
select ok(
  not has_table_privilege('authenticated', 'public.shared_list_votes', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'D1: authenticated は shared_list_votes の表の権限を 1 つも持たない');
select is(
  (select array_agg(c.relname || '.' || a.attname order by c.relname, a.attname) from pg_attribute a join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('shared_lists', 'shared_list_places', 'shared_list_votes') and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE')),
  array['shared_list_places.memo', 'shared_lists.expires_at'],
  'D1: 列の UPDATE 権限は shared_lists.expires_at と shared_list_places.memo だけ');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('shared_lists', 'shared_list_places') and permissive = 'PERMISSIVE'),
  8, 'D1: permissive の policy は 8 本(2 表 × select・insert・delete・update)');
select is(
  (select array_agg(tablename || ':' || policyname || ':' || cmd order by tablename, policyname) from pg_policies
    where schemaname = 'public' and tablename in ('shared_lists', 'shared_list_places') and permissive = 'PERMISSIVE' and cmd = 'UPDATE'),
  array['shared_list_places:shared_list_places_update_own:UPDATE', 'shared_lists:shared_lists_update_own:UPDATE'],
  'D1: update の policy は 2 本(shared_lists_update_own・shared_list_places_update_own)');
select is(
  (select array_agg(tablename || ':' || policyname || ':' || cmd || ':' || roles::text order by tablename)
     from pg_policies where schemaname = 'public' and tablename in ('shared_lists', 'shared_list_places') and permissive = 'RESTRICTIVE'),
  array['shared_list_places:shared_list_places_gate:ALL:{authenticated}', 'shared_lists:shared_lists_gate:ALL:{authenticated}'],
  'D1: restrictive(門)は 2 表に 1 本ずつ');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('shared_lists', 'shared_list_places')
      and position('session_ok' in coalesce(qual, '') || coalesce(with_check, '')) = 0),
  0, 'D1: 2 表の全ての policy の条件に session_ok がある');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'shared_list_votes'), 0, 'D1: shared_list_votes に policy は 1 本も無い');
select ok(
  (select position('expires_at > now()' in qual) > 0 from pg_policies where schemaname = 'public' and tablename = 'shared_lists' and policyname = 'shared_lists_update_own'),
  'D1: shared_lists_update_own の using に expires_at > now() がある');
select is(
  (select array_agg(sig || ' => ' || coalesce(grantees, '') order by sig collate "C") from (
     select (select n.nspname from pg_namespace n where n.oid = p.pronamespace) || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig,
            (select string_agg(g, ',' order by g) from (select distinct case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end as g
               from aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where a.grantee <> p.proowner) y) as grantees
       from pg_proc p
      where p.oid in ('private.share_ok()'::regprocedure, 'public.shared_lists_open()'::regprocedure, 'private.agree_share_terms()'::regprocedure,
                      'public.create_shared_list(text,integer,jsonb)'::regprocedure, 'public.set_shared_list_expiry(uuid,integer)'::regprocedure,
                      'public.shared_list_view(text)'::regprocedure, 'public.shared_list_vote_status(text,text)'::regprocedure,
                      'public.shared_list_vote(text,text,text,smallint)'::regprocedure,
                      'public.shared_list_vote_counts(uuid)'::regprocedure, 'public.import_shared_list(text)'::regprocedure,
                      'private.purge_expired_shared_lists()'::regprocedure, 'private.shared_lists_before_insert()'::regprocedure)) x),
  array[
    'private.agree_share_terms() => authenticated',
    'private.purge_expired_shared_lists() => ',
    'private.share_ok() => authenticated',
    'private.shared_lists_before_insert() => ',
    'public.create_shared_list(p_name text, p_days integer, p_items jsonb) => authenticated',
    'public.import_shared_list(p_token text) => authenticated',
    'public.set_shared_list_expiry(p_shared_list_id uuid, p_days integer) => authenticated',
    'public.shared_list_view(p_token text) => anon',
    'public.shared_list_vote(p_token text, p_nickname text, p_action text, p_position smallint) => anon',
    'public.shared_list_vote_counts(p_shared_list_id uuid) => authenticated',
    'public.shared_list_vote_status(p_token text, p_nickname text) => anon',
    'public.shared_lists_open() => authenticated'],
  'D1: 12 関数の execute(PUBLIC なし。shared_list_view・shared_list_vote_status・shared_list_vote = anon だけ・share_ok・agree_share_terms・shared_lists_open・create_shared_list・set_shared_list_expiry・shared_list_vote_counts・import_shared_list = authenticated だけ・消去とトリガー関数 = 無し)');
select is(
  (select count(*)::int from pg_proc
    where oid in ('private.share_ok()'::regprocedure, 'public.shared_lists_open()'::regprocedure, 'private.agree_share_terms()'::regprocedure,
                  'public.create_shared_list(text,integer,jsonb)'::regprocedure, 'public.set_shared_list_expiry(uuid,integer)'::regprocedure,
                  'public.shared_list_view(text)'::regprocedure, 'public.shared_list_vote_status(text,text)'::regprocedure,
                  'public.shared_list_vote(text,text,text,smallint)'::regprocedure,
                  'public.shared_list_vote_counts(uuid)'::regprocedure, 'public.import_shared_list(text)'::regprocedure,
                  'private.purge_expired_shared_lists()'::regprocedure, 'private.shared_lists_before_insert()'::regprocedure)
      and proconfig = array['search_path=""']),
  12, 'D1: 12 関数すべて search_path が空に固定');
select is(
  (select array_agg(proname::text order by proname) from pg_proc
    where oid in ('private.share_ok()'::regprocedure, 'public.shared_lists_open()'::regprocedure, 'private.agree_share_terms()'::regprocedure,
                  'public.create_shared_list(text,integer,jsonb)'::regprocedure, 'public.set_shared_list_expiry(uuid,integer)'::regprocedure,
                  'public.shared_list_view(text)'::regprocedure, 'public.shared_list_vote_status(text,text)'::regprocedure,
                  'public.shared_list_vote(text,text,text,smallint)'::regprocedure,
                  'public.shared_list_vote_counts(uuid)'::regprocedure, 'public.import_shared_list(text)'::regprocedure,
                  'private.purge_expired_shared_lists()'::regprocedure, 'private.shared_lists_before_insert()'::regprocedure)
      and prosecdef),
  array['agree_share_terms', 'import_shared_list', 'purge_expired_shared_lists', 'share_ok', 'shared_list_view', 'shared_list_vote',
        'shared_list_vote_counts', 'shared_list_vote_status', 'shared_lists_open'],
  'D1: security definer は 9 関数(view・vote_status・vote・vote_counts・share_ok・agree_share_terms・shared_lists_open・import・消去)');
select is(
  (select array_agg(proname::text order by proname) from pg_proc
    where oid in ('public.create_shared_list(text,integer,jsonb)'::regprocedure, 'public.set_shared_list_expiry(uuid,integer)'::regprocedure,
                  'private.shared_lists_before_insert()'::regprocedure)
      and not prosecdef),
  array['create_shared_list', 'set_shared_list_expiry', 'shared_lists_before_insert'],
  'D1: create_shared_list・set_shared_list_expiry・トリガー関数は security invoker');
select ok(has_function_privilege('anon', 'public.check_request()', 'EXECUTE'), 'D1: anon は check_request を実行できる(PostgREST の pre-request)');
select ok(
  not has_function_privilege('authenticated', 'public.shared_list_view(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.shared_list_vote_status(text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.shared_list_vote(text,text,text,smallint)', 'EXECUTE'),
  'D1: authenticated は anon の 3 関数を実行できない(10_session_ok の契約)');
select ok(
  not has_function_privilege('anon', 'private.agree_share_terms()', 'EXECUTE') and not has_schema_privilege('anon', 'private', 'USAGE'),
  'D1: anon は private.agree_share_terms を実行できない(private の schema も使えない)');
select is(
  (select proargnames::text from pg_proc where oid = 'public.shared_list_view(text)'::regprocedure),
  '{p_token,list_name,expires_at,position,google_place_id,source_url,source_title,memo,votes,voters,row_id,shop_name,genre,area,shop_latitude,shop_longitude}',
  'D1: shared_list_view の返す列は 15 だけ(42 本目で末尾に 6 列。照合の値・時刻・状態・利用者・店データの番号・保存した店の番号は無い)');
select is(
  (select proargnames::text from pg_proc where oid = 'public.shared_list_vote_counts(uuid)'::regprocedure),
  '{p_shared_list_id,position,votes,voters}', 'D1: shared_list_vote_counts の返す列は position・votes・voters だけ');
select is(
  (select proargnames::text from pg_proc where oid = 'public.shared_list_vote_status(text,text)'::regprocedure),
  '{p_token,p_nickname,state,position}', 'D1: shared_list_vote_status の返す列は state と position だけ');
select is(
  (select pg_get_function_arguments(oid) from pg_proc where oid = 'public.shared_list_vote(text,text,text,smallint)'::regprocedure),
  'p_token text, p_nickname text, p_action text, p_position smallint DEFAULT NULL::smallint', 'D1: shared_list_vote の p_position の既定は null');
select is(
  (select pg_get_function_result(oid) from pg_proc where oid = 'public.shared_list_view(text)'::regprocedure),
  'TABLE(list_name text, expires_at timestamp with time zone, "position" smallint, google_place_id text, source_url text, source_title text, memo text, votes integer, voters text[], row_id uuid, shop_name text, genre text, area text, shop_latitude double precision, shop_longitude double precision)',
  'D1: shared_list_view の戻りの 15 列の名前と型(前からの 9 列は変わらない)');
select is(
  (select pg_get_function_result(oid) from pg_proc where oid = 'public.shared_list_vote_status(text,text)'::regprocedure),
  'TABLE(state text, "position" smallint)', 'D1: shared_list_vote_status の戻りの 2 列の名前と型');
select is(
  (select array_agg(conname::text order by conname) from pg_constraint
    where conrelid = 'public.shared_list_places'::regclass and contype in ('p', 'u')),
  array['shared_list_places_id_key', 'shared_list_places_pkey', 'shared_list_places_shared_list_id_place_id_key'], 'D1: 子の表の主キーと一意(32 本目で一意を (shared_list_id, place_id) に替え、42 本目で行の識別子 id の一意を足した)');
select is(
  (select array_agg(a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text order by a.attnum)
     from pg_attribute a where a.attrelid = 'public.shared_list_votes'::regclass and a.attnum > 0 and not a.attisdropped),
  array['shared_list_id:uuid:true', 'nickname:text:true', 'nickname_key:text:true', 'position:smallint:true', 'voted_at:timestamp with time zone:true'],
  'D1: 票の表の列は 5 つだけ(IP・アカウント・ブラウザの値は置かない)');
select is(
  (select a.attgenerated::text || ':' || pg_get_expr(d.adbin, d.adrelid)
     from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.shared_list_votes'::regclass and a.attname = 'nickname_key'),
  's:lower((nickname COLLATE "C"))', 'D1: nickname_key は lower(nickname collate "C") の生成列(stored)');
select is(
  (select array_agg(conname::text order by conname) from pg_constraint
    where conrelid = 'public.shared_list_votes'::regclass and contype in ('p', 'f', 'c')),
  array['shared_list_votes_nickname_check', 'shared_list_votes_pkey', 'shared_list_votes_shared_list_id_fkey', 'shared_list_votes_shared_list_id_position_fkey'],
  'D1: 票の表の主キー・外部キー 2 本(リストと店)・nickname の CHECK');
select is(
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'shared_list_votes_pkey'),
  'PRIMARY KEY (shared_list_id, nickname_key)', 'D1: 主キーは (shared_list_id, nickname_key)(1 人 1 票)');
select is(
  (select array_agg(conname::text || ':' || confdeltype::text order by conname) from pg_constraint
    where conrelid = 'public.shared_list_votes'::regclass and contype = 'f'),
  array['shared_list_votes_shared_list_id_fkey:c', 'shared_list_votes_shared_list_id_position_fkey:c'],
  'D1: 票の外部キーは両方 on delete cascade(店を外す・リストが消える)');
select is(
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'shared_list_votes_shared_list_id_position_fkey'),
  'FOREIGN KEY (shared_list_id, "position") REFERENCES shared_list_places(shared_list_id, "position") ON DELETE CASCADE',
  'D1: 票の外部キーは店(shared_list_places の同じ位置)を指す');
select is(
  (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'idx_shared_list_votes_place'),
  'CREATE INDEX idx_shared_list_votes_place ON public.shared_list_votes USING btree (shared_list_id, "position", voted_at)',
  'D1: 索引は (shared_list_id, position, voted_at)');
select is(
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'shared_lists_expires_range'),
  'CHECK (((expires_at >= (created_at + ''1 day''::interval)) AND (expires_at <= (created_at + ''90 days''::interval))))',
  'D1: 期限の CHECK は作った時刻から 1〜90 日');
select is(
  (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'shared_list_places' and column_name = 'memo'),
  'YES', 'D1: shared_list_places.memo は null を許す');

-- ===== D-2 門と同意の記録 =====
-- 門 private.share_ok() は効力の日時を見ない(決定 20: 窓で同意した人は同意した時から使える)。真になるのは、本人が規約 2 以上・ポリシー 5 以上で、
-- legal_revisions に (terms, 2)・(privacy, 5) の行が在るときだけ。入口 shared_lists_open() は行の在否だけを見る。
-- 作成(create_shared_list)は最初に同意を記録する(private.agree_share_terms)。
-- (1) 改定の行が無い: u1(番号 2/5)でも閉じる。書き(作る・期限・メモ)・票の数・読みの全部が閉じ、同意も記録されない
set local role authenticated;
select public.zz_claims('11111111-1111-1111-1111-111111111111');
select is(public.shared_lists_open(), false, 'D2: 改定の行が無ければ shared_lists_open は偽(番号 2/5 の u1 でも)');
select is((select count(*)::int from public.shared_lists), 0, 'D2: 改定の行が無ければ select は 0 行');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('11111111-1111-1111-1111-111111111111', 'x')$$, '42501', null, 'D2: 改定の行が無ければ insert は拒否');
select is((select count(*)::int from public.shared_list_places), 0, 'D2: 改定の行が無ければ子の select も 0 行');
select throws_ok(
  $$select * from public.create_shared_list('gate-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_u1_saved), 'memo', null)))$$,
  'P0002', 'share_terms_not_posted', 'D2: 改定の行が無ければ create_shared_list は P0002 share_terms_not_posted(リストは作られない)');
select throws_ok($$select public.set_shared_list_expiry((select id from zz_tok where name = 'L1'), 10)$$, 'P0002', 'shared_list_unavailable', 'D2: 改定の行が無ければ期限は変えられない(P0002)');
select is(public.zz_rows($$update public.shared_list_places set memo = 'gate'$$), 0, 'D2: 改定の行が無ければメモは変えられない(0 行)');
select is((select count(*)::int from public.shared_list_vote_counts((select id from zz_tok where name = 'L1'))), 0, 'D2: 改定の行が無ければ票の数は読めない(0 行)');
select public.zz_claims('22222222-2222-2222-2222-222222222222');
select is(public.shared_lists_open(), false, 'D2: 改定の行が無ければ番号 1/4 の u2 でも shared_lists_open は偽');
select throws_ok(
  $$select * from public.create_shared_list('gate-u2', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = '22222222-2222-2222-2222-222222222222' and g = 'seed_place_003'), 'memo', null)))$$,
  'P0002', 'share_terms_not_posted', 'D2: 改定の行が無ければ u2 の create_shared_list も P0002');
set local role postgres;
select is((select count(*)::int from public.shared_lists where name in ('gate-x', 'gate-u2')), 0, 'D2: 改定の行が無い間は共有のリストが作れず、投票できるリストが新しく生まれない');
select is((select count(*)::int from public.shared_list_places where memo = 'gate'), 0, 'D2: (確認)メモは書き換わっていない');
select is(
  (select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = '22222222-2222-2222-2222-222222222222'),
  '1,4', 'D2: 改定の行が無い間は、作ろうとしても本人の番号が変わらない(u2 は 1,4 のまま)');

-- (2) 片方の行だけ((terms, 2) だけ): 閉じたまま
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 2, date '2026-12-15', now() + interval '1 hour', true, false, array['n'], array['n']);
set local role authenticated;
select public.zz_claims('11111111-1111-1111-1111-111111111111');
select is(public.shared_lists_open(), false, 'D2: (terms, 2) の行だけでは shared_lists_open は偽');
select is((select count(*)::int from public.shared_lists), 0, 'D2: (terms, 2) の行だけでは u1 の select は 0 行');
select throws_ok(
  $$select * from public.create_shared_list('gate-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_u1_saved), 'memo', null)))$$,
  'P0002', 'share_terms_not_posted', 'D2: 片方の行だけでは create_shared_list は P0002');

-- (3) 両方の行が在り、効力は未来(1 時間後)
set local role postgres;
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('privacy', 5, date '2026-12-15', now() + interval '1 hour', true, false, array['n'], array['n']);
set local role authenticated;
select public.zz_claims('11111111-1111-1111-1111-111111111111');
select is(public.shared_lists_open(), true, 'D2: 両方の行が在れば、効力の前でも shared_lists_open は真');
select is((select count(*)::int from public.shared_lists), 2, 'D2: 効力の前でも、番号 2/5 の u1 は自分の 2 個が見える(share_ok は効力を見ない)');
select is((select count(*)::int from public.shared_list_places), 2, 'D2: 効力の前でも、u1 は子の 2 行が見える');
select public.zz_claims('sh-c');
select is(public.shared_lists_open(), true, 'D2: 入口は本人の同意を見ない(番号 1/4 の sh-c でも真)');
select is((select count(*)::int from public.shared_lists), 0, 'D2: 番号 1/4 の人は select 0 行');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-c', 'x')$$, '42501', null, 'D2: 番号 1/4 の人の Data API の直の insert は門で拒否');
select public.zz_claims('sh-t2');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-t2', 'x')$$, '42501', null, 'D2: 規約 2・ポリシー 4 の人の直の insert は門で拒否');
select public.zz_claims('sh-p5');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-p5', 'x')$$, '42501', null, 'D2: 規約 1・ポリシー 5 の人の直の insert は門で拒否');
-- 窓の同意: 番号 1/4 の人(u2)が create_shared_list を呼ぶと、同意が記録されて作れる
select public.zz_claims('22222222-2222-2222-2222-222222222222');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('22222222-2222-2222-2222-222222222222', 'x')$$, '42501', null, 'D2: u2(番号 1/4)の直の insert は、同意の前は門で拒否');
select is(
  (select x.token ~ '^[0-9a-f]{64}$'
     from public.create_shared_list('gate-u2', 30, jsonb_build_array(jsonb_build_object('saved_place_id',
       (select id from zz_sp where u = '22222222-2222-2222-2222-222222222222' and g = 'seed_place_003'), 'memo', null))) x),
  true, 'D2: 番号 1/4 の人の create_shared_list が通る(同意が同じトランザクションで記録され、門が開く)');
select is((select count(*)::int from public.shared_lists), 1, 'D2: 同意の後は u2 が自分のリストを読める(門が開いた)');
set local role postgres;
select is(
  (select agreed_terms_version || ',' || agreed_privacy_version || ',' || (version_agreed_at = now())::text from public.user_agreements where user_id = '22222222-2222-2222-2222-222222222222'),
  '2,5,true', 'D2: 作成で番号が 2/5 に上がり、同意の日時が記録される');
delete from public.shared_lists where name = 'gate-u2';
update public.user_agreements set agreed_terms_version = 1, agreed_privacy_version = 4 where user_id = '22222222-2222-2222-2222-222222222222';
-- 番号が上の人(3/6)は、作成の後も 3/6(下げない)
set local role authenticated;
select public.zz_claims('sh-hi');
select is(
  (select x.token ~ '^[0-9a-f]{64}$'
     from public.create_shared_list('gate-hi', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-hi' and g = 'seed_place_001'), 'memo', null))) x),
  true, 'D2: 規約 3・ポリシー 6 の人も作れる');
set local role postgres;
select is(
  (select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'sh-hi'),
  '3,6', 'D2: 番号 3/6 の人は作成の後も 3/6(同意の記録は番号を下げない)');
delete from public.shared_lists where name = 'gate-hi';
-- 失効したログイン
set local role authenticated;
select public.zz_claims('11111111-1111-1111-1111-111111111111', interval '31 days');
select is(public.shared_lists_open(), false, 'D2: 失効したログイン(31 日前)は shared_lists_open が偽');
select is((select count(*)::int from public.shared_lists), 0, 'D2: 失効したログインは select 0 行');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('11111111-1111-1111-1111-111111111111', 'x')$$, '42501', null, 'D2: 失効したログインは insert 拒否');
select throws_ok($$select public.create_shared_list('x', 30, '[]'::jsonb)$$, 'P0001', 'not authenticated', 'D2: 失効したログインは create_shared_list が not authenticated');
select throws_ok($$select public.set_shared_list_expiry((select id from zz_tok where name = 'L1'), 10)$$, 'P0001', 'not authenticated', 'D2: 失効したログインは set_shared_list_expiry が not authenticated');
select is((select count(*)::int from public.shared_list_vote_counts((select id from zz_tok where name = 'L1'))), 0, 'D2: 失効したログインは票の数が 0 行');
-- 番号 (1, 4) の人が record_agreement() を呼んでも、番号は上がらず、門は開かない(iOS 2.0.0 の record_agreement の穴は、窓の同意でも広がらない)
select public.zz_claims('sh-old');
select is(public.record_agreement(), 'already', 'D2: 番号 1/4 の人の record_agreement() は already(今の効力の番号に既に同意している)');
set local role postgres;
select is(
  (select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'sh-old'),
  '1,4', 'D2: record_agreement() の後も番号は 1/4(効力の前の改定には上がらない)');
set local role authenticated;
select public.zz_claims('sh-old');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-old', 'x')$$, '42501', null, 'D2: record_agreement() の後も、直の insert は門で拒否');

-- ===== D-3 持ち主 =====
set local role authenticated;
select public.zz_claims('sh-b');
select is((select count(*)::int from public.shared_lists), 0, 'D3: 他人(sh-b)は u1 の共有のリストを読めない');
select is((select count(*)::int from public.shared_list_places), 0, 'D3: 他人は u1 の子の行を読めない');
select is((select count(*)::int from public.shared_list_vote_counts((select id from zz_tok where name = 'L1'))), 0, 'D3: 他人は u1 のリストの票の数を読めない');
select throws_ok($$select public.set_shared_list_expiry((select id from zz_tok where name = 'L1'), 10)$$, 'P0002', 'shared_list_unavailable', 'D3: 他人は u1 のリストの期限を変えられない(P0002)');
select is(public.zz_rows($$update public.shared_list_places set memo = 'other'$$), 0, 'D3: 他人は u1 のリストのメモを変えられない(0 行)');
select is(public.zz_rows($$update public.shared_lists set expires_at = expires_at + interval '1 hour'$$), 0, 'D3: 他人は u1 のリストの期限を直に変えられない(0 行)');
select is(public.zz_rows($$delete from public.shared_lists$$), 0, 'D3: 他人の delete(WHERE なし)は 0 行');
select is(public.zz_rows($$delete from public.shared_list_places$$), 0, 'D3: 他人の delete で子の行も 0 行');
set local role postgres;
select is((select count(*)::int from public.shared_lists where user_id = '11111111-1111-1111-1111-111111111111'), 2, 'D3: 他人の delete で u1 の行は消えていない');
select is((select count(*)::int from public.shared_list_places), 4, 'D3: 他人の delete で子の行も消えていない(L1 と vlim の 4 行)');
select is((select count(*)::int from public.shared_list_places where memo = 'other'), 0, 'D3: 他人の update でメモは書き換わっていない');
set local role authenticated;
select public.zz_claims('sh-b');
insert into public.shared_lists (user_id, name) values ('sh-b', 'bmine');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('11111111-1111-1111-1111-111111111111', 'x')$$, '42501', null, 'D3: 他人の user_id では insert できない');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from public.shared_lists where name = 'bmine'), 0, id from zz_u1_saved$$,
  '42501', null, 'D3: 他人の保存した店を自分の共有に入れられない');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from zz_tok where name = 'L1'), 5, s.id from public.saved_places s where s.user_id = 'sh-b'$$,
  '42501', null, 'D3: 他人の共有のリストに自分の店を入れられない');
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from public.shared_lists where name = 'bmine'), 0, s.id from public.saved_places s where s.user_id = 'sh-b'$$,
  'D3: 自分の共有に自分の店は入れられる(陽性対照)');
select throws_ok($$update public.shared_lists set name = 'z'$$, '42501', null, 'D3: name の update は列の権限で拒否');
select throws_ok(
  $$select * from public.create_shared_list('hijack', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_u1_saved), 'memo', null)))$$,
  '42501', null, 'D3: 他人の保存した店を create_shared_list で自分の共有に入れられない');

-- ===== D-4 上限と上書き・作る道・メモの CHECK =====
select public.zz_claims('sh-lim');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', null)$$, '23502', null, 'D4: 名前が null の insert は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', '')$$, '23514', null, 'D4: 空の名前は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', repeat('あ', 16))$$, '23514', null, 'D4: 16 字の名前は拒否');
select lives_ok($$insert into public.shared_lists (user_id, name, token, created_at) values ('sh-lim', repeat('あ', 15), 'chosen', timestamptz '2000-01-01')$$, 'D4: 15 字の名前は通る(呼ぶ側が token・作成日時を送っても)');
select matches((select token from public.shared_lists where user_id = 'sh-lim'), '^[0-9a-f]{64}$', 'D4: 呼ぶ側の token は捨てられ、64 字の 16 進になる');
select ok(
  (select expires_at between now() + interval '30 days' - interval '1 minute' and now() + interval '30 days' + interval '1 minute'
      and created_at > now() - interval '1 minute' from public.shared_lists where user_id = 'sh-lim'),
  'D4: 呼ぶ側の作成日時は捨てられ、期限を送らなければ既定の 30 日');
insert into public.shared_lists (user_id, name) values ('sh-lim', 'second');
select is((select count(distinct token)::int from public.shared_lists where user_id = 'sh-lim'), 2, 'D4: 2 個の token は全部違う');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', 'third')$$, '54000', 'shared_list_limit_exceeded', 'D4: 3 個目は 54000 shared_list_limit_exceeded');
select throws_ok(
  $$select * from public.create_shared_list('third', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-lim'), 'memo', null)))$$,
  '54000', 'shared_list_limit_exceeded', 'D4: create_shared_list でも 3 個目は 54000');
set local role postgres;
update public.shared_lists set expires_at = now() - interval '1 second', created_at = now() - interval '2 days' where user_id = 'sh-lim' and name = 'second';
select is((select count(*)::int from public.shared_lists where user_id = 'sh-lim'), 2, 'D4: (準備)期限切れの行は消えずに残っている');
set local role authenticated;
select public.zz_claims('sh-lim');
select lives_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', 'third')$$, 'D4: 期限切れの行は上限に数えない(3 個目が通る)');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', 'fourth')$$, '54000', null, 'D4: 数え直すと 3 個目はまた 54000');
select is(public.zz_rows($$delete from public.shared_lists where name = 'third'$$), 1, 'D4: 止める(行の削除)と');
select lives_ok($$insert into public.shared_lists (user_id, name) values ('sh-lim', 'third')$$, 'D4: 枠が空いて作れる');
select throws_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from public.shared_lists where name = 'third'), 20, s.id from public.saved_places s where s.user_id = 'sh-lim'$$,
  '23514', null, 'D4: 21 店目(position 20)は CHECK で拒否');
-- 32 本目から、同じ保存した店を 2 回入れても 23505 にならない(BEFORE INSERT のトリガーが重なる行を飛ばし、1 行だけ入る)
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from public.shared_lists where name = 'third'), 0, s.id from public.saved_places s where s.user_id = 'sh-lim'
    union all
    select (select id from public.shared_lists where name = 'third'), 1, s.id from public.saved_places s where s.user_id = 'sh-lim'$$,
  'D4: 同じ店を 2 回入れても文は通る(重なる行はトリガーが飛ばす)');
select is(
  (select count(*)::int from public.shared_list_places where shared_list_id = (select id from public.shared_lists where name = 'third')),
  1, 'D4: 同じ店を 2 回入れても 1 行だけ入る');
select is(public.zz_rows($$delete from public.shared_list_places where shared_list_id = (select id from public.shared_lists where name = 'third')$$), 1, 'D4: (後始末)入った 1 行を外す');
set local role postgres;
select lives_ok(
  $$insert into public.shared_list_places (shared_list_id, position, saved_place_id)
    select (select id from public.shared_lists where name = 'third'), 19, s.id from public.saved_places s where s.user_id = 'sh-lim'$$,
  'D4: position 19(20 店目)は通る');

-- 期限の幅(表の CHECK)。呼ぶ側の期限は上書きされず、作った時刻から 1〜90 日だけ通る
set local role authenticated;
select public.zz_claims('sh-del');
select lives_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-del', 'e90', now() + interval '90 days')$$, 'D4: 直の insert の 90 日は通る');
select throws_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-del', 'e91', now() + interval '91 days')$$, '23514', null, 'D4: 直の insert の 91 日は拒否');
select is(public.zz_rows($$delete from public.shared_lists where name = 'e90'$$), 1, 'D4: (後始末)e90 を止める');
set local role postgres;
-- 門の外(postgres)で CHECK だけを見る
select throws_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-t2', 'e0', now())$$, '23514', null, 'D4: 期限が作った時刻と同じ(0 日)は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-t2', 'e1h', now() + interval '23 hours')$$, '23514', null, 'D4: 24 時間より短い期限は拒否');
select lives_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-t2', 'e1d', now() + interval '1 day')$$, 'D4: ちょうど 1 日は通る');
select throws_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-t2', 'e91', now() + interval '91 days')$$, '23514', null, 'D4: 91 日は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name, expires_at) values ('sh-t2', 'e91b', timestamptz '2099-01-01')$$, '23514', null, 'D4: 呼ぶ側の遠い期限(2099 年)は拒否(上書きされず CHECK が止める)');
delete from public.shared_lists where user_id = 'sh-t2';

-- L3: 名前に制御・ゼロ幅・方向制御の文字を含められない(Data API から直に入れても)。絵文字の ZWJ・異体字セレクタは通る。
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-t2', 'ab' || chr(8238) || 'cd')$$, '23514', null, 'D4/L3: 方向制御(U+202E)を含む名前は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-t2', 'ab' || chr(8203))$$, '23514', null, 'D4/L3: ゼロ幅(U+200B)を含む名前は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-t2', 'ab' || chr(9))$$, '23514', null, 'D4/L3: 制御文字(タブ)を含む名前は拒否');
select throws_ok($$insert into public.shared_lists (user_id, name) values ('sh-t2', 'ab' || chr(65279))$$, '23514', null, 'D4/L3: BOM(U+FEFF)を含む名前は拒否');
select lives_ok($$insert into public.shared_lists (user_id, name) values ('sh-t2', '忘年会' || chr(128104) || chr(8205) || chr(128105) || chr(65039))$$, 'D4/L3: 絵文字の ZWJ(U+200D)と異体字セレクタ(U+FE0F)は通る');
delete from public.shared_lists where user_id = 'sh-t2';

-- メモの CHECK(shared_list_places.memo。名前と同じ集合から、改行 U+000A だけを許す)。postgres で表に直に入れる。
insert into public.shared_lists (user_id, name) values ('sh-t2', 'memo-t');
create temp table zz_memo_list on commit drop as select id from public.shared_lists where name = 'memo-t';
grant select on zz_memo_list to public;
insert into public.saved_places (user_id, place_id, status) values
  ('sh-t2', 'a0000000-0000-0000-0000-000000000001', 'want_to_go');
create temp table zz_memo_sp on commit drop as select id from public.saved_places where user_id = 'sh-t2';
grant select on zz_memo_sp to public;
select lives_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, E'1 行目\n2 行目' from zz_memo_sp$$, 'D4: 改行(U+000A)を含むメモは通る');
delete from public.shared_list_places where shared_list_id = (select id from zz_memo_list);
select lives_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, repeat('あ', 500) from zz_memo_sp$$, 'D4: 500 字のメモは通る');
delete from public.shared_list_places where shared_list_id = (select id from zz_memo_list);
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, repeat('あ', 501) from zz_memo_sp$$, '23514', null, 'D4: 501 字のメモは拒否');
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, '' from zz_memo_sp$$, '23514', null, 'D4: 空のメモ(空文字)は拒否(無しは null)');
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, 'a' || chr(8238) || 'b' from zz_memo_sp$$, '23514', null, 'D4: 方向制御(U+202E)を含むメモは拒否');
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, 'a' || chr(8203) from zz_memo_sp$$, '23514', null, 'D4: ゼロ幅(U+200B)を含むメモは拒否');
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, 'a' || chr(9) || 'b' from zz_memo_sp$$, '23514', null, 'D4: タブを含むメモは拒否');
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, 'a' || chr(13) || 'b' from zz_memo_sp$$, '23514', null, 'D4: CR(U+000D)を含むメモは拒否(shared の関数が LF に直してから送る)');
select throws_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, 'a' || chr(65279) from zz_memo_sp$$, '23514', null, 'D4: BOM(U+FEFF)を含むメモは拒否');
select lives_ok($$insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo) select (select id from zz_memo_list), 0, id, '絵文字' || chr(128104) || chr(8205) || chr(128105) || chr(65039) from zz_memo_sp$$, 'D4: 絵文字の ZWJ と異体字セレクタを含むメモは通る');
delete from public.shared_lists where name = 'memo-t';
delete from public.saved_places where user_id = 'sh-t2';

-- 作る道 create_shared_list(sh-cr: 保存は place_001〜003)
set local role authenticated;
select public.zz_claims('sh-cr');
select throws_ok($$select * from public.create_shared_list('cr-x', 0, '[]'::jsonb)$$, '22023', null, 'D4: 日数 0 は 22023');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 91, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null)))$$,
  '22023', null, 'D4: 日数 91 は 22023');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', null, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null)))$$,
  '22023', null, 'D4: 日数 null は 22023');
select throws_ok($$select * from public.create_shared_list('cr-x', 30, '[]'::jsonb)$$, '22023', null, 'D4: 店が 0 個は 22023');
select throws_ok($$select * from public.create_shared_list('cr-x', 30, null)$$, '22023', null, 'D4: 店の配列が null は 22023');
select throws_ok($$select * from public.create_shared_list('cr-x', 30, '{"saved_place_id": "x"}'::jsonb)$$, '22023', null, 'D4: 配列でない値は 22023');
select throws_ok($$select * from public.create_shared_list('cr-x', 30, '["x"]'::jsonb)$$, '22023', null, 'D4: 要素がオブジェクトでなければ 22023');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, (select jsonb_agg(jsonb_build_object('saved_place_id', id, 'memo', null)) from zz_sp where u = 'sh-big'))$$,
  '22023', null, 'D4: 21 店は 22023');
select throws_ok(
  $$select * from public.create_shared_list(null, 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null)))$$,
  '23502', null, 'D4: 名前が null は 23502');
select throws_ok(
  $$select * from public.create_shared_list(repeat('あ', 16), 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null)))$$,
  '23514', null, 'D4: 16 字の名前は 23514');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', repeat('あ', 501))))$$,
  '23514', null, 'D4: 501 字のメモは 23514');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', 'a' || chr(8238))))$$,
  '23514', null, 'D4: 方向制御の文字のメモは 23514');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', 'a' || chr(13))))$$,
  '23514', null, 'D4: CR のメモは 23514');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', '')))$$,
  '23514', null, 'D4: 空文字のメモは 23514');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', 'not-a-uuid', 'memo', null)))$$,
  '22P02', null, 'D4: uuid でない店は 22P02');
-- 32 本目から、同じ保存した店を 2 回渡しても 23505 にならず、1 行だけ入る(トリガーが重なる行を飛ばす)
select is(
  (select count(*)::int from public.create_shared_list('cr-dup', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null), jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null)))),
  1, 'D4: 同じ店を 2 回渡しても create_shared_list は 1 行を返す(23505 にならない)');
select is(
  (select count(*)::int from public.shared_list_places where shared_list_id = (select id from public.shared_lists where name = 'cr-dup')),
  1, 'D4: 同じ店を 2 回渡しても 1 行だけ入る');
select is(public.zz_rows($$delete from public.shared_lists where name = 'cr-dup'$$), 1, 'D4: (後始末)cr-dup を止める');
select throws_ok(
  $$select * from public.create_shared_list('cr-x', 30, jsonb_build_array(jsonb_build_object('saved_place_id', gen_random_uuid(), 'memo', null)))$$,
  '42501', null, 'D4: 自分の保存に無い店は 42501(RLS)');
select is((select count(*)::int from public.shared_lists where user_id = 'sh-cr'), 0, 'D4: 失敗した呼び出しは何も残さない(sh-cr のリストは 0)');
select is(
  (select array[(x.token ~ '^[0-9a-f]{64}$')::text, (x.expires_at = now() + interval '30 days')::text, (x.id is not null)::text]
     from public.create_shared_list('cr-main', 30, jsonb_build_array(
       jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_002'), 'memo', E'a\nb'),
       jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null))) x),
  array['true', 'true', 'true'], 'D4: 作れる。戻りは id・token(64 字の 16 進)・期限(作った時刻 + 30 日)');
select is(
  (select array[(x.expires_at = now() + interval '7 days')::text]
     from public.create_shared_list('cr-b', 7, jsonb_build_array(
       jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_003'), 'memo', null))) x),
  array['true'], 'D4: 日数 7 なら期限は作った時刻 + 7 日');
select throws_ok(
  $$select * from public.create_shared_list('cr-c', 30, jsonb_build_array(jsonb_build_object('saved_place_id', (select id from zz_sp where u = 'sh-cr' and g = 'seed_place_001'), 'memo', null)))$$,
  '54000', 'shared_list_limit_exceeded', 'D4: 3 個目の create_shared_list は 54000');
set local role postgres;
select is(
  (select array_agg(l.name || ':' || slp.position || ':' || coalesce(slp.memo, '-') order by l.name, slp.position)
     from public.shared_list_places slp join public.shared_lists l on l.id = slp.shared_list_id where l.user_id = 'sh-cr'),
  array['cr-b:0:-', E'cr-main:0:a\nb', 'cr-main:1:-'],
  'D4: 店の位置は配列の順(0 から)・メモは入れた文(改行を含む)・無ければ null');
select is(
  (select array_agg(g order by pos) from (select zs.g, slp.position as pos from public.shared_list_places slp
     join public.shared_lists l on l.id = slp.shared_list_id join zz_sp zs on zs.id = slp.saved_place_id
    where l.name = 'cr-main') q),
  array['seed_place_002', 'seed_place_001'], 'D4: 位置 0 は配列の 1 つ目の店(place_002)・位置 1 は place_001');
select is(
  (select memo from public.saved_places where user_id = 'sh-cr' and place_id = 'a0000000-0000-0000-0000-000000000001'), '普段のメモ',
  'D4: 普段のメモ(saved_places.memo)は作っても変わらない');
-- 20 店(上限ちょうど)は通る
set local role authenticated;
select public.zz_claims('sh-big');
select lives_ok(
  $$select * from public.create_shared_list('big20', 90, (select jsonb_agg(jsonb_build_object('saved_place_id', id, 'memo', null)) from (select id from zz_sp where u = 'sh-big' order by g limit 20) q))$$,
  'D4: 20 店(上限)・90 日は通る');
set local role postgres;
select is((select count(*)::int from public.shared_list_places where shared_list_id = (select id from public.shared_lists where name = 'big20')), 20, 'D4: 20 店とも入っている');
select is((select (expires_at = created_at + interval '90 days')::text from public.shared_lists where name = 'big20'), 'true', 'D4: 90 日は作った時刻から 90 日');
insert into zz_tok select name, token, id from public.shared_lists where name in ('cr-main', 'cr-b', 'bmine', 'big20');

-- ===== D-5 読み(anon) =====
set local role anon;
reset request.jwt.claims;
select is((select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L1'))), 2, 'D5: 正しい token で 2 店の行');
select is(
  (select array_agg(list_name || ':' || "position" || ':' || google_place_id order by "position") from public.shared_list_view((select token from zz_tok where name = 'L1'))),
  array['L1:0:seed_place_001', 'L1:1:seed_place_002'], 'D5: 名前・位置・店の識別子(位置の順)');
select is(
  (select source_url || '|' || source_title from public.shared_list_view((select token from zz_tok where name = 'L1')) where "position" = 0),
  'https://example.com/article-1|おすすめグルメ特集', 'D5: URL の形の出典は URL と題が出る');
select is(
  (select source_url is null and source_title is null from public.shared_list_view((select token from zz_tok where name = 'L1')) where "position" = 1),
  true, 'D5: 出典が無い店は出典の列が null');
select is(
  (select array_agg(coalesce(memo, '-') order by "position") from public.shared_list_view((select token from zz_tok where name = 'L1'))),
  array[E'専用メモ1\n2行目', '-'], 'D5: 専用のメモが出る(改行を保つ。無ければ null)');
select is(
  (select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L1')) v where to_jsonb(v)::text like '%テレビで見た店%'),
  0, 'D5: 普段のメモ(saved_places.memo)は返らない');
select is(
  (select array_agg(votes || ':' || cardinality(voters) order by "position") from public.shared_list_view((select token from zz_tok where name = 'L1'))),
  array['0:0', '0:0'], 'D5: 票が無ければ数は 0・投票者は空の配列');
select is(
  (select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L0'))
    where "position" is null and google_place_id is null and source_url is null and source_title is null and memo is null
      and votes is null and voters is null and list_name = 'L0'),
  1, 'D5: 店が 0 のリストは店の列が null の 1 行');
select is(
  (select count(*)::int from public.shared_list_view(upper((select token from zz_tok where name = 'L1')))), 0, 'D5: 形の違う値(大文字)は 0 行');
select is((select count(*)::int from public.shared_list_view(substr((select token from zz_tok where name = 'L1'), 1, 63))), 0, 'D5: 63 字は 0 行');
select is((select count(*)::int from public.shared_list_view(null)), 0, 'D5: null は 0 行');
select is((select count(*)::int from public.shared_list_view('')), 0, 'D5: 空は 0 行');
select is((select count(*)::int from public.shared_list_view(repeat('0', 64))), 0, 'D5: 在り得る形でも無い値は 0 行');
select throws_ok($$select count(*) from public.shared_lists$$, '42501', null, 'D5: anon は shared_lists を直に読めない');
select throws_ok($$select count(*) from public.shared_list_places$$, '42501', null, 'D5: anon は shared_list_places を直に読めない');
select throws_ok($$select count(*) from public.shared_list_votes$$, '42501', null, 'D5: anon は shared_list_votes を直に読めない');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values (gen_random_uuid(), 'x', 0)$$, '42501', null, 'D5: anon は shared_list_votes に直に書けない');
select throws_ok($$select private.agree_share_terms()$$, '42501', null, 'D5: anon は agree_share_terms を実行できない');
select throws_ok($$select public.import_shared_list('x')$$, '42501', null, 'D5: anon は import_shared_list を実行できない');
select throws_ok($$select public.shared_lists_open()$$, '42501', null, 'D5: anon は shared_lists_open を実行できない');
select throws_ok($$select public.create_shared_list('x', 30, '[]'::jsonb)$$, '42501', null, 'D5: anon は create_shared_list を実行できない');
select throws_ok($$select public.set_shared_list_expiry(gen_random_uuid(), 10)$$, '42501', null, 'D5: anon は set_shared_list_expiry を実行できない');
select throws_ok($$select * from public.shared_list_vote_counts(gen_random_uuid())$$, '42501', null, 'D5: anon は shared_list_vote_counts を実行できない');
set local role postgres;
-- 自由記述の出典: 店 1 の出典を「文」に変えると出ない
update public.saved_places set source_text = '友達に聞いた' where user_id = '11111111-1111-1111-1111-111111111111' and place_id = 'a0000000-0000-0000-0000-000000000001';
set local role anon;
select is(
  (select source_url is null and source_title is null from public.shared_list_view((select token from zz_tok where name = 'L1')) where "position" = 0),
  true, 'D5: 自由記述の出典は出ない(url も題も null)');
set local role postgres;
update public.saved_places set source_text = 'https://example.com/article-1' where user_id = '11111111-1111-1111-1111-111111111111' and place_id = 'a0000000-0000-0000-0000-000000000001';
-- L1: 持ち主が退会の途中(退会の印が在る)なら、行が消えるまでの間も 0 行
insert into private.withdrawal_marks (sub) values ('11111111-1111-1111-1111-111111111111');
set local role anon;
select is((select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L1'))), 0, 'D5/L1: 持ち主に退会の印が在れば 0 行');
set local role postgres;
delete from private.withdrawal_marks where sub = '11111111-1111-1111-1111-111111111111';
set local role anon;
select is((select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L1'))), 2, 'D5/L1: 印が無ければ読める(陽性対照)');
set local role postgres;
-- 期限(V3)
update public.shared_lists set expires_at = now() - interval '1 second', created_at = now() - interval '2 days' where name = 'L1';
set local role anon;
select is((select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L1'))), 0, 'V3: 期限の過ぎたリンクは 0 行');
set local role postgres;
update public.shared_lists set expires_at = now() + interval '1 day', created_at = now() where name = 'L1';
set local role anon;
select is((select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L1'))), 2, 'D5: 期限が残っていれば読める(陽性対照)');
set local role postgres;
-- 停止 = 行の削除(作った人が消す)
set local role authenticated;
select public.zz_claims('11111111-1111-1111-1111-111111111111');
delete from public.shared_lists where name = 'L0';
set local role anon;
select is((select count(*)::int from public.shared_list_view((select token from zz_tok where name = 'L0'))), 0, 'D5: 消した(止めた)リンクは 0 行');
set local role postgres;

-- ===== D-8 投票(anon) =====
-- 1 人 1 票(1 店)。人の照合は NFKC → 前後の空白を除く → ASCII の英字だけ小文字(C の照合)。L1 の位置 0・1 に投票する。
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'cast', 0::smallint), 'cast', 'D8: 新しい名前の cast');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'Yuki')), 'voted:0',
  'D8: 状態は voted(位置つき)');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'yuki')), 'voted:0',
  'D8: 小文字の yuki は同じ人(voted)');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'ＹＵＫＩ')), 'voted:0',
  'D8: 全角の ＹＵＫＩ は同じ人(voted)');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'Yuki' || chr(12288))), 'voted:0',
  'D8: 後ろに全角の空白(U+3000)があっても同じ人(NFKC で空白になり前後の空白を除く)');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), chr(160) || 'YUKI' || chr(8194))), 'voted:0',
  'D8: 前の NBSP(U+00A0)と後ろの EN SPACE(U+2002)があっても同じ人');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'yuki', 'cast', 1::smallint), 'taken', 'D8: yuki の cast は taken(Yuki と同じ人)');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ＹＵＫＩ', 'cast', 1::smallint), 'taken', 'D8: ＹＵＫＩ の cast は taken');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki' || chr(12288), 'cast', 1::smallint), 'taken', 'D8: 前後に全角の空白の Yuki の cast は taken');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ゆき', 'cast', 0::smallint), 'cast', 'D8: ひらがなの ゆき は別の人(cast)');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ユキ', 'cast', 1::smallint), 'cast', 'D8: カタカナの ユキ はまた別の人(cast)');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'ﾕｷ')), 'voted:1',
  'D8: 半角カナの ﾕｷ は NFKC で ユキ になり、同じ人(voted・位置 1)');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ﾕｷ', 'cast', 0::smallint), 'taken', 'D8: ﾕｷ の cast は taken');
select is(
  (select state || ':' || coalesce("position"::text, '-') from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'たなか')), 'new:-',
  'D8: 票の無い名前は new(位置なし)');
-- 並び: 投票した順(voted_at)。同じトランザクションでは now() が同じなので、時刻を postgres で並べる
set local role postgres;
update public.shared_list_votes set voted_at = now() - interval '3 hours' where nickname = 'Yuki';
update public.shared_list_votes set voted_at = now() - interval '2 hours' where nickname = 'ゆき';
update public.shared_list_votes set voted_at = now() - interval '1 hour' where nickname = 'ユキ';
set local role anon;
select is(
  (select array_agg("position" || ':' || votes || ':' || array_to_string(voters, ',') order by "position")
     from public.shared_list_view((select token from zz_tok where name = 'L1'))),
  array['0:2:Yuki,ゆき', '1:1:ユキ'], 'D8: 読みの votes は店ごとの数・voters は投票した順(保存した形)');
-- 変更: 店を移し voted_at が新しくなる(移った先の最後に出る)
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'yuki', 'change', 1::smallint), 'changed', 'D8: change(別の綴りでも同じ人)は changed');
select is(
  (select array_agg("position" || ':' || votes || ':' || array_to_string(voters, ',') order by "position")
     from public.shared_list_view((select token from zz_tok where name = 'L1'))),
  array['0:1:ゆき', '1:2:ユキ,Yuki'], 'D8: 変更した人は移った先の最後(表示は保存した形のまま)');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'YUKI', 'change', 1::smallint), 'unchanged', 'D8: 同じ店への change は unchanged');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'nobody', 'change', 0::smallint), 'missing', 'D8: 票の無い名前の change は missing');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'change', 9::smallint), 'no_place', 'D8: 無い店への change は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'change', null), 'no_place', 'D8: 店を渡さない change は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'z', 'cast', 9::smallint), 'no_place', 'D8: 無い店への cast は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'z', 'cast', null), 'no_place', 'D8: 店を渡さない cast は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'z', 'cast', (-1)::smallint), 'no_place', 'D8: 負の位置の cast は no_place');
-- 取り消し
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ＹＵＫＩ', 'cancel'), 'cancelled', 'D8: cancel(別の綴りでも同じ人)は cancelled(店を渡さなくてよい)');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'cancel'), 'missing', 'D8: もう一度 cancel は missing');
select is(
  (select state from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'Yuki')), 'new', 'D8: 取り消した後は new');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'cast', 0::smallint), 'cast', 'D8: 取り消した後は入れ直せる(cast)');
select is(
  (select array_agg("position" || ':' || votes || ':' || array_to_string(voters, ',') order by "position")
     from public.shared_list_view((select token from zz_tok where name = 'L1'))),
  array['0:2:ゆき,Yuki', '1:1:ユキ'], 'D8: 取り消して入れ直すと、その店の最後に出る');
-- 入力の誤り: ニックネーム(22023)・action(22023)
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), repeat('あ', 16), 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: 16 字は 22023');
select is(
  (select state from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), repeat('あ', 15))), 'new', 'D8: 15 字は通る(状態は new)');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), '   ', 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: 空白だけは 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), chr(12288) || chr(12288), 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: 全角の空白だけは 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), '', 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: 空は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), null, 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: null の名前は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ab' || chr(8238) || 'cd', 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: 方向制御(U+202E)は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ab' || chr(8203), 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: ゼロ幅(U+200B)は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ab' || chr(9), 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: 制御文字(タブ)は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ab' || chr(65279), 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D8: BOM は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'vote', 0::smallint)$$, '22023', 'invalid_action', 'D8: 知らない action は 22023');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', null, 0::smallint)$$, '22023', 'invalid_action', 'D8: null の action は 22023');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), repeat('あ', 16))$$, '22023', 'invalid_nickname', 'D8: 状態の関数も 16 字は 22023');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), '  ')$$, '22023', 'invalid_nickname', 'D8: 状態の関数も空白だけは 22023');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), null)$$, '22023', 'invalid_nickname', 'D8: 状態の関数も null は 22023');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'ab' || chr(8238))$$, '22023', 'invalid_nickname', 'D8: 状態の関数も方向制御は 22023');
-- 無効なリンクは全部 P0002(理由を区別しない)
select throws_ok($$select public.shared_list_vote(repeat('a', 64), 'Yuki', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 無いリンクは P0002');
select throws_ok($$select public.shared_list_vote('short', 'Yuki', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 形の違う token は P0002');
select throws_ok($$select public.shared_list_vote(null, 'Yuki', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: null の token は P0002');
select throws_ok($$select public.shared_list_vote(upper((select token from zz_tok where name = 'L1')), 'Yuki', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 大文字の token は P0002');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L0'), 'Yuki', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 止めた(消した)リンクは P0002');
select throws_ok($$select * from public.shared_list_vote_status(repeat('a', 64), 'Yuki')$$, 'P0002', 'shared_list_unavailable', 'D8: 状態の関数も無いリンクは P0002');
select throws_ok($$select * from public.shared_list_vote_status('short', 'Yuki')$$, 'P0002', 'shared_list_unavailable', 'D8: 状態の関数も形の違う token は P0002');
select throws_ok($$select * from public.shared_list_vote_status(null, 'Yuki')$$, 'P0002', 'shared_list_unavailable', 'D8: 状態の関数も null の token は P0002');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L0'), 'Yuki')$$, 'P0002', 'shared_list_unavailable', 'D8: 状態の関数も止めたリンクは P0002');
-- 無効なリンクのとき、名前の誤りより先に P0002(リンクの値が在るかを、名前の誤りの有無で探れない)
select throws_ok($$select public.shared_list_vote(repeat('a', 64), repeat('あ', 16), 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 無いリンクは名前が誤りでも P0002');
-- DB の値(postgres で見る)
set local role postgres;
select is(
  (select array_agg(nickname || '=' || nickname_key order by nickname_key collate "C") from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'L1')),
  array['Yuki=yuki', 'ゆき=ゆき', 'ユキ=ユキ'], 'D8: DB は保存した形と照合の値だけを置く(照合の値は ASCII の英字だけ小文字)');
select is(
  (select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'L1')), 3, 'D8: L1 の票は 3 人(Yuki・ゆき・ユキ)');
-- 本体に advisory lock がある(上限と同じ名前の同時の要求を、リストごとに並べる)
select ok(
  (select prosrc ~ 'pg_advisory_xact_lock\(pg_catalog\.hashtextextended\(''shared_list_votes:'' \|\| v_list::text, 0\)\)' from pg_proc where oid = 'public.shared_list_vote(text,text,text,smallint)'::regprocedure),
  'D8: shared_list_vote の本体にリストごとの pg_advisory_xact_lock がある');
-- authenticated は 3 つとも実行できない・表も読めない
set local role authenticated;
select public.zz_claims('11111111-1111-1111-1111-111111111111');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'Yuki', 'cast', 0::smallint)$$, '42501', null, 'D8: authenticated は shared_list_vote を実行できない');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'Yuki')$$, '42501', null, 'D8: authenticated は shared_list_vote_status を実行できない');
select throws_ok($$select * from public.shared_list_view((select token from zz_tok where name = 'L1'))$$, '42501', null, 'D8: authenticated は shared_list_view を実行できない(anon の役で呼ぶ)');
select throws_ok($$select count(*) from public.shared_list_votes$$, '42501', null, 'D8: authenticated は shared_list_votes を直に読めない');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'L1'), 'direct', 0)$$, '42501', null, 'D8: authenticated は shared_list_votes に直に書けない');
select throws_ok($$delete from public.shared_list_votes$$, '42501', null, 'D8: authenticated は shared_list_votes を直に消せない');
set local role postgres;
-- 期限切れ・退会の印の後
update public.shared_lists set expires_at = now() - interval '1 second', created_at = now() - interval '2 days' where name = 'L1';
set local role anon;
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'たなか', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 期限の過ぎたリンクには投票できない(P0002)');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ゆき', 'cancel')$$, 'P0002', 'shared_list_unavailable', 'D8: 期限の過ぎたリンクでは取り消すこともできない(P0002)');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'ゆき', 'change', 1::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 期限の過ぎたリンクでは変更もできない(P0002)');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'ゆき')$$, 'P0002', 'shared_list_unavailable', 'D8: 期限の過ぎたリンクは状態の関数も P0002');
set local role postgres;
update public.shared_lists set expires_at = now() + interval '1 day', created_at = now() where name = 'L1';
insert into private.withdrawal_marks (sub) values ('11111111-1111-1111-1111-111111111111');
set local role anon;
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'L1'), 'たなか', 'cast', 0::smallint)$$, 'P0002', 'shared_list_unavailable', 'D8: 持ち主に退会の印が在れば投票できない(P0002)');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'L1'), 'ゆき')$$, 'P0002', 'shared_list_unavailable', 'D8: 持ち主に退会の印が在れば状態の関数も P0002');
set local role postgres;
delete from private.withdrawal_marks where sub = '11111111-1111-1111-1111-111111111111';
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'たなか', 'cast', 0::smallint), 'cast', 'D8: 印が無ければ投票できる(陽性対照)');
select is(public.shared_list_vote((select token from zz_tok where name = 'L1'), 'たなか', 'cancel'), 'cancelled', 'D8: (後始末)たなか を取り消す');

-- 上限 100 人(vlim の位置 0 に n1〜n99・位置 1 に n100)。新しい名前の cast だけが止まり、変更と取り消しは通る
select is(
  (select count(*)::int from (select public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'n' || i, 'cast', 0::smallint) as r from generate_series(1, 99) i) q where r = 'cast'),
  99, 'D8: 99 人目までは cast が通る');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'n100', 'cast', 1::smallint), 'cast', 'D8: 100 人目も通る(位置 1)');
select is(
  (select state from public.shared_list_vote_status((select token from zz_tok where name = 'vlim'), 'extra')), 'full', 'D8: 100 人に達すると、新しい名前の状態は full');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'extra', 'cast', 0::smallint)$$,
  '54000', 'shared_list_vote_limit', 'D8: 101 人目の cast は 54000 shared_list_vote_limit');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'extra', 'cast', 1::smallint)$$,
  '54000', null, 'D8: 101 人目は別の店でも 54000');
select is(
  (select state || ':' || "position" from public.shared_list_vote_status((select token from zz_tok where name = 'vlim'), 'N5')), 'voted:0',
  'D8: 100 人でも、投票済みの名前の状態は voted(full にならない)');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'N5', 'change', 1::smallint), 'changed', 'D8: 100 人でも change は通る');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'n5', 'change', 0::smallint), 'changed', 'D8: 100 人でも change は通る(戻す)');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'n5', 'cast', 0::smallint), 'taken', 'D8: 100 人でも、投票済みの名前の cast は taken(54000 ではない)');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'n6', 'cancel'), 'cancelled', 'D8: 100 人でも cancel は通る');
select is(
  (select state from public.shared_list_vote_status((select token from zz_tok where name = 'vlim'), 'extra')), 'new', 'D8: 取り消して 99 人になると、新しい名前の状態は new');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'extra', 'cast', 1::smallint), 'cast', 'D8: 枠が空くと新しい名前が 1 人入れる');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'extra2', 'cast', 0::smallint)$$,
  '54000', 'shared_list_vote_limit', 'D8: その次の新しい名前はまた 54000');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'extra', 'cancel'), 'cancelled', 'D8: (後始末)extra を取り消す');
select is(public.shared_list_vote((select token from zz_tok where name = 'vlim'), 'n6', 'cast', 0::smallint), 'cast', 'D8: (後始末)n6 を入れ直す');
select is(
  (select array_agg("position" || ':' || votes order by "position") from public.shared_list_view((select token from zz_tok where name = 'vlim'))),
  array['0:99', '1:1'], 'D8: 読みの votes は位置 0 が 99・位置 1 が 1');
set local role postgres;
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'vlim')), 100, 'D8: (確認)vlim の票の行は 100(位置 0 に 99・位置 1 に 1)');

-- ===== D-9 期限 =====
-- sh-cr の cr-main(30 日)・cr-b(7 日)を使う。
set local role authenticated;
select public.zz_claims('sh-cr');
select is(
  (select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 10)
     = (select created_at + interval '10 days' from public.shared_lists where name = 'cr-main')),
  true, 'D9: 日数を渡すと、作った時刻から数えた期限になる(戻りと表が同じ)');
select is((select (expires_at = created_at + interval '10 days') from public.shared_lists where name = 'cr-main'), true, 'D9: 10 日(縮める)');
select is((select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 90) = (select created_at + interval '90 days' from public.shared_lists where name = 'cr-main')), true, 'D9: 90 日(最長)');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 91)$$, '22023', null, 'D9: 91 日は 22023');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 0)$$, '22023', null, 'D9: 0 日は 22023');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), -1)$$, '22023', null, 'D9: 負の日数は 22023');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), null)$$, '22023', null, 'D9: null の日数は 22023');
select throws_ok($$select public.set_shared_list_expiry(gen_random_uuid(), 10)$$, 'P0002', 'shared_list_unavailable', 'D9: 無いリストは P0002');
select throws_ok($$select public.set_shared_list_expiry(null, 10)$$, 'P0002', 'shared_list_unavailable', 'D9: null のリストは P0002');
-- 直の UPDATE でも CHECK が 1〜90 日に限る
select throws_ok($$update public.shared_lists set expires_at = created_at + interval '91 days' where name = 'cr-main'$$, '23514', null, 'D9: 直の UPDATE の 91 日は CHECK で拒否');
select throws_ok($$update public.shared_lists set expires_at = created_at + interval '23 hours' where name = 'cr-main'$$, '23514', null, 'D9: 直の UPDATE の 23 時間(1 日未満)は CHECK で拒否');
select is(public.zz_rows($$update public.shared_lists set expires_at = created_at + interval '40 days' where name = 'cr-main'$$), 1, 'D9: 直の UPDATE の 40 日は通る(1 行)');
-- 作った時刻から数える: created_at を 80 日前にして、期限をその 10 日後(= 今から 10 日後)にする
set local role postgres;
update public.shared_lists set created_at = now() - interval '80 days', expires_at = now() + interval '10 days' where name = 'cr-main';
set local role authenticated;
select public.zz_claims('sh-cr');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 5)$$, 'P0002', 'shared_list_unavailable', 'D9: 80 日経った行を 5 日にする(= 75 日前)は今より前なので P0002');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 80)$$, 'P0002', 'shared_list_unavailable', 'D9: 80 日にする(= ちょうど今)も今より後でないので P0002');
select is(
  (select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 81) = (select now() + interval '1 day')),
  true, 'D9: 80 日経った行は 81 日(今から 1 日後)から選べる');
select is(
  (select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 90) = (select now() + interval '10 days')),
  true, 'D9: 80 日経った行を 90 日にすると、今から 10 日後(今から 90 日にはならない)');
select throws_ok($$update public.shared_lists set expires_at = created_at + interval '5 days' where name = 'cr-main'$$, '42501', null, 'D9: 直の UPDATE で今より前の期限にはできない(policy が拒否)');
-- 期限の過ぎた行は延ばせない
set local role postgres;
update public.shared_lists set expires_at = now() - interval '1 second' where name = 'cr-main';
set local role authenticated;
select public.zz_claims('sh-cr');
select throws_ok($$select public.set_shared_list_expiry((select id from public.shared_lists where name = 'cr-main'), 90)$$, 'P0002', 'shared_list_unavailable', 'D9: 期限の過ぎた行は延ばせない(P0002)');
select is(public.zz_rows($$update public.shared_lists set expires_at = created_at + interval '90 days' where name = 'cr-main'$$), 0, 'D9: 期限の過ぎた行への直の UPDATE は 0 行');
select is((select count(*)::int from public.shared_lists where name = 'cr-main'), 0, 'D9: 期限の過ぎた自分の行は持ち主にも見えない(SELECT の policy が DB の時刻で隠す)');
set local role postgres;
select is((select expires_at < now() from public.shared_lists where name = 'cr-main'), true, 'D9: (確認)期限の過ぎた行は延びていない');
update public.shared_lists set created_at = now(), expires_at = now() + interval '30 days' where name = 'cr-main';

-- ===== D-10 メモと列の権限 =====
set local role authenticated;
select public.zz_claims('sh-cr');
select is(public.zz_rows($$update public.shared_list_places set memo = '新しいメモ' where shared_list_id = (select id from public.shared_lists where name = 'cr-main') and position = 1$$), 1, 'D10: 持ち主は memo を変えられる(1 行)');
select is((select memo from public.shared_list_places where shared_list_id = (select id from public.shared_lists where name = 'cr-main') and position = 1), '新しいメモ', 'D10: 変わった');
select is(public.zz_rows($$update public.shared_list_places set memo = null where shared_list_id = (select id from public.shared_lists where name = 'cr-main') and position = 1$$), 1, 'D10: null に戻せる(メモを消す)');
select is(public.zz_rows($$update public.shared_list_places set memo = E'1\n2' where shared_list_id = (select id from public.shared_lists where name = 'cr-main') and position = 1$$), 1, 'D10: 改行を含むメモに変えられる');
select throws_ok($$update public.shared_list_places set memo = repeat('あ', 501) where position = 1$$, '23514', null, 'D10: 501 字のメモは拒否');
select throws_ok($$update public.shared_list_places set memo = '' where position = 1$$, '23514', null, 'D10: 空文字のメモは拒否');
select throws_ok($$update public.shared_list_places set memo = 'a' || chr(8238) where position = 1$$, '23514', null, 'D10: 方向制御のメモは拒否');
select throws_ok($$update public.shared_list_places set memo = 'a' || chr(13) where position = 1$$, '23514', null, 'D10: CR のメモは拒否');
select throws_ok($$update public.shared_list_places set position = 5$$, '42501', null, 'D10: position の UPDATE は権限で拒否');
select throws_ok($$update public.shared_list_places set saved_place_id = saved_place_id$$, '42501', null, 'D10: saved_place_id の UPDATE は権限で拒否');
select throws_ok($$update public.shared_list_places set shared_list_id = shared_list_id$$, '42501', null, 'D10: shared_list_id の UPDATE は権限で拒否');
select throws_ok($$update public.shared_lists set name = 'z'$$, '42501', null, 'D10: name の UPDATE は権限で拒否');
select throws_ok($$update public.shared_lists set token = repeat('0', 64)$$, '42501', null, 'D10: token の UPDATE は権限で拒否');
select throws_ok($$update public.shared_lists set created_at = now()$$, '42501', null, 'D10: created_at の UPDATE は権限で拒否');
select throws_ok($$update public.shared_lists set user_id = 'sh-b'$$, '42501', null, 'D10: user_id の UPDATE は権限で拒否');
select throws_ok($$update public.shared_lists set id = gen_random_uuid()$$, '42501', null, 'D10: id の UPDATE は権限で拒否');
select is(public.zz_rows($$update public.shared_list_places set memo = '更新後' where shared_list_id = (select id from public.shared_lists where name = 'cr-main') and position = 0$$), 1, 'D10: 持ち主が memo を更新する');
set local role anon;
select is(
  (select memo from public.shared_list_view((select token from zz_tok where name = 'cr-main')) where "position" = 0), '更新後', 'D10: 更新した専用のメモがログインなしの読みに出る');
set local role authenticated;
select public.zz_claims('sh-b');
select is(public.zz_rows($$update public.shared_list_places set memo = 'other' where shared_list_id = (select id from zz_tok where name = 'cr-main')$$), 0, 'D10: 他人はメモを変えられない(0 行)');

-- ===== D-11 票の数 =====
select public.zz_claims('11111111-1111-1111-1111-111111111111');
select is(
  (select array_agg("position" || ':' || votes || ':' || array_to_string(voters, ',') order by "position") from public.shared_list_vote_counts((select id from zz_tok where name = 'L1'))),
  array['0:2:ゆき,Yuki', '1:1:ユキ'], 'D11: 持ち主は店ごとの数と投票者(投票した順・保存した形)を読める(位置 0 は ゆき・Yuki の 2、位置 1 は ユキ の 1)');
select public.zz_claims('sh-cr');
select is(
  (select array_agg("position" || ':' || votes || ':' || cardinality(voters) order by "position") from public.shared_list_vote_counts((select id from zz_tok where name = 'cr-main'))),
  array['0:0:0', '1:0:0'], 'D11: 票の無い店も 0 と空の投票者で返る');
select public.zz_claims('sh-b');
select is((select count(*)::int from public.shared_list_vote_counts((select id from zz_tok where name = 'L1'))), 0, 'D11: 持ち主でない人は 0 行');
select is((select count(*)::int from public.shared_list_vote_counts(gen_random_uuid())), 0, 'D11: 無いリストは 0 行');
select public.zz_claims('11111111-1111-1111-1111-111111111111', interval '31 days');
select is((select count(*)::int from public.shared_list_vote_counts((select id from zz_tok where name = 'L1'))), 0, 'D11: 失効したログインは 0 行');
select public.zz_claims('11111111-1111-1111-1111-111111111111');
set local role postgres;

-- ===== D-6 一括保存 =====
-- u1 の L1 に place_003 を足し(位置 2)、受け手 sh-c(番号 1/4・門は閉じている)が取り込む
insert into public.shared_list_places (shared_list_id, position, saved_place_id)
select (select id from zz_tok where name = 'L1'), 2, s.id from public.saved_places s
 where s.user_id = '11111111-1111-1111-1111-111111111111' and s.place_id = 'a0000000-0000-0000-0000-000000000003';
create temp table zz_places_before on commit drop as select * from public.places;
set local role authenticated;
select public.zz_claims('sh-c');
select is((select added || ',' || already from public.import_shared_list((select token from zz_tok where name = 'L1'))), '3,0', 'D6: 門の閉じた人(sh-c)でも取り込める。3 件が新しく入る');
set local role postgres;
select is(
  (select array_agg(p.google_place_id || ':' || s.status || ':' || coalesce(s.memo, '-') || ':' || coalesce(s.source_text, '-') || ':' || coalesce(s.source_title, '-') order by p.google_place_id)
     from public.saved_places s join public.places p on p.id = s.place_id where s.user_id = 'sh-c'),
  array['seed_place_001:want_to_go:-:https://example.com/article-1:おすすめグルメ特集',
        'seed_place_002:want_to_go:-:-:-',
        'seed_place_003:want_to_go:-:-:-'],
  'D6: 新しい店は want_to_go・メモは写らない(専用のメモも普段のメモも)・URL の出典と題だけ写り・自由記述は写らない');
select is((select count(*)::int from public.places), (select count(*)::int from zz_places_before), 'D6: places の行の数は前後で同じ');
select is((select count(*)::int from (select * from public.places except select * from zz_places_before) x), 0, 'D6: places の中身(cached_at を含む)は前後で同じ');
select is((select count(*)::int from public.saved_places where user_id = 'sh-c' and memo is not null), 0, 'D6: 受け手の保存に専用のメモが写っていない');
set local role authenticated;
select public.zz_claims('sh-b');
select is((select added || ',' || already from public.import_shared_list((select token from zz_tok where name = 'L1'))), '2,1', 'D6: 既にある店(place_001)は already に数える');
set local role postgres;
select is(
  (select status::text || ':' || coalesce(memo, '-') || ':' || coalesce(source_text, '-') from public.saved_places
    where user_id = 'sh-b' and place_id = 'a0000000-0000-0000-0000-000000000001'),
  'visit_again:mine:-', 'D6: 既にある行は状態・メモ・出典とも変わらない(行きたいへ戻さない)');
set local role authenticated;
select public.zz_claims('sh-b');
select is((select added || ',' || already from public.import_shared_list((select token from zz_tok where name = 'L1'))), '0,3', 'D6: 2 回目は全部 already');
select throws_ok($$select * from public.import_shared_list(repeat('a', 64))$$, 'P0002', 'shared_list_unavailable', 'D6: 無効の token は P0002');
select throws_ok($$select * from public.import_shared_list('short')$$, 'P0002', 'shared_list_unavailable', 'D6: 形の違う token は P0002');
select throws_ok($$select * from public.import_shared_list(null)$$, 'P0002', 'shared_list_unavailable', 'D6: null の token は P0002');
set local role postgres;
update public.shared_lists set expires_at = now() - interval '1 second', created_at = now() - interval '2 days' where name = 'L1';
set local role authenticated;
select public.zz_claims('sh-b');
select throws_ok($$select * from public.import_shared_list((select token from zz_tok where name = 'L1'))$$, 'P0002', 'shared_list_unavailable', 'D6: 期限切れの token は P0002');
set local role postgres;
insert into private.withdrawal_marks (sub) values ('11111111-1111-1111-1111-111111111111');
set local role authenticated;
select public.zz_claims('sh-b');
select throws_ok($$select * from public.import_shared_list((select token from zz_tok where name = 'L1'))$$, 'P0002', 'shared_list_unavailable', 'D6/L1: 持ち主に退会の印が在れば P0002');
set local role postgres;
delete from private.withdrawal_marks where sub = '11111111-1111-1111-1111-111111111111';
set local role authenticated;
select public.zz_claims('sh-noprof');
select throws_ok($$select * from public.import_shared_list((select token from zz_tok where name = 'L1'))$$, 'P0001', 'profile not found', 'D6: profiles に行が無い人は拒否');
select public.zz_claims('sh-b', interval '31 days');
select throws_ok($$select * from public.import_shared_list((select token from zz_tok where name = 'L1'))$$, 'P0001', 'not authenticated', 'D6: 失効したログインは not authenticated');
set local role postgres;
update public.shared_lists set expires_at = now() + interval '1 day', created_at = now() where name = 'L1';

-- ===== D-7 消去と退会 =====
insert into public.shared_lists (user_id, name) values ('sh-del', 'del-exp'), ('sh-del', 'del-live');
insert into public.shared_list_places (shared_list_id, position, saved_place_id)
select (select id from public.shared_lists where name = 'del-exp'), 0, s.id from public.saved_places s where s.user_id = 'sh-del';
insert into public.shared_list_places (shared_list_id, position, saved_place_id)
select (select id from public.shared_lists where name = 'del-live'), 0, s.id from public.saved_places s where s.user_id = 'sh-del';
insert into zz_tok select name, token, id from public.shared_lists where name in ('del-exp', 'del-live');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'del-exp'), 'ペン', 'cast', 0::smallint), 'cast', 'D7: (準備)期限の行に 1 票');
select is(public.shared_list_vote((select token from zz_tok where name = 'del-live'), 'ペン', 'cast', 0::smallint), 'cast', 'D7: (準備)有効な行に 1 票');
set local role postgres;
update public.shared_lists set expires_at = now() - interval '1 minute', created_at = now() - interval '2 days' where name = 'del-exp';
select is((select count(*)::int from public.shared_lists where user_id = 'sh-del'), 2, 'D7: (準備)期限切れ 1・有効 1');
select lives_ok($$select private.purge_expired_shared_lists()$$, 'D7: 消去の関数は postgres から呼べる');
select is((select array_agg(name order by name) from public.shared_lists where user_id = 'sh-del'), array['del-live'], 'D7: 期限の行だけ消える');
select is((select count(*)::int from public.shared_list_places sp where not exists (select 1 from public.shared_lists l where l.id = sp.shared_list_id)), 0, 'D7: 子の行も連なって消える');
select is((select count(*)::int from public.shared_list_votes v where not exists (select 1 from public.shared_lists l where l.id = v.shared_list_id)), 0, 'D7: 票の行も連なって消える');
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'del-live')), 1, 'D7: 有効なリストの票は残る');
select is(
  (select schedule from cron.job where jobname = 'purge_expired_shared_lists'), '43 * * * *', 'D7: job purge_expired_shared_lists が毎時 43 分に登録');
select is((select count(*)::int from cron.job where jobname = 'purge_expired_shared_lists'), 1, 'D7: job は 1 本');
select is((select command from cron.job where jobname = 'purge_expired_shared_lists'), 'select private.purge_expired_shared_lists();', 'D7: job の命令');
-- 持ち主が店を外すと、その店の票も消える(vlim: 位置 1 に票が 1 つ)
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'vlim') and position = 1), 1, 'D7: (準備)vlim の位置 1 に票が 1');
set local role authenticated;
select public.zz_claims('sh-vl');
select is(public.zz_rows($$delete from public.shared_list_places where position = 1$$), 1, 'D7: 持ち主が店(位置 1)を外す');
set local role postgres;
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'vlim') and position = 1), 0, 'D7: その店の票も連なって消える');
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'vlim') and position = 0), 99, 'D7: 残った店の票(位置 0 の 99)は残る');
-- 保存した店の削除・退会
delete from public.saved_places where user_id = 'sh-del';
select is((select count(*)::int from public.shared_list_places where shared_list_id = (select id from public.shared_lists where name = 'del-live')), 0, 'D7: 保存した店の削除で、共有の子の行が消える');
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'del-live')), 0, 'D7: 保存した店の削除で、票も消える');
delete from public.profiles where id = 'sh-del';
select is((select count(*)::int from public.shared_lists where user_id = 'sh-del'), 0, 'D7: profiles の削除(退会)で共有のリストが消える');
-- 退会でリストごと消えると、票も全部消える(sh-vl)
delete from public.profiles where id = 'sh-vl';
select is((select count(*)::int from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'vlim')), 0, 'D7: 退会でリストが消えると、そのリストの票も全部消える');

-- ===== D-13 正規化(計画 §5.2)=====
-- 保存する形 = btrim(normalize(入力, NFKC))・照合の値 = その形の lower(… collate "C")(ASCII の英字だけ)。bmine(sh-b のリスト・店は位置 0 の 1 つ)に投票する。
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), 'ＹＵＫＩ', 'cast', 0::smallint), 'cast', 'D13: 全角の ＹＵＫＩ は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), 'ﾕｷ', 'cast', 0::smallint), 'cast', 'D13: 半角カナの ﾕｷ は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), chr(12288) || 'さくら' || chr(12288), 'cast', 0::smallint), 'cast', 'D13: 前後に全角の空白の さくら は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), chr(160) || 'Mei' || chr(8194), 'cast', 0::smallint), 'cast', 'D13: 前に NBSP・後ろに EN SPACE の Mei は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), '１２３', 'cast', 0::smallint), 'cast', 'D13: 全角の数字 １２３ は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), 'ÉLAN', 'cast', 0::smallint), 'cast', 'D13: ÉLAN は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), 'Élan', 'cast', 0::smallint), 'taken', 'D13: Élan は ÉLAN と同じ人(ASCII の英字だけ畳む。É は変わらない)');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), 'élan', 'cast', 0::smallint), 'cast', 'D13: é(小文字)の élan は別の人(非 ASCII の大文字小文字は畳まない)');
select is(public.shared_list_vote((select token from zz_tok where name = 'bmine'), '㍻' || repeat('a', 13), 'cast', 0::smallint), 'cast', 'D13: ㍻ と 13 字(入力 14 字・NFKC の後 15 字)は cast');
select throws_ok($$select public.shared_list_vote((select token from zz_tok where name = 'bmine'), '㍻' || repeat('b', 14), 'cast', 0::smallint)$$, '22023', 'invalid_nickname', 'D13: ㍻ と 14 字(入力 15 字・NFKC の後 16 字)は 22023');
select throws_ok($$select * from public.shared_list_vote_status((select token from zz_tok where name = 'bmine'), '㍻' || repeat('b', 14))$$, '22023', 'invalid_nickname', 'D13: 状態の関数も ㍻ と 14 字は 22023');
select is(
  (select state from public.shared_list_vote_status((select token from zz_tok where name = 'bmine'), '㍻' || repeat('A', 13))), 'voted',
  'D13: ㍻ と 13 字の照合は、ASCII の英字だけ小文字にしても同じ人(voted)');
set local role postgres;
select is(
  (select array_agg(nickname || '=' || nickname_key order by nickname_key collate "C") from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'bmine')),
  array['123=123', 'Mei=mei', 'YUKI=yuki', 'ÉLAN=Élan', 'élan=élan', 'さくら=さくら', 'ユキ=ユキ', '平成aaaaaaaaaaaaa=平成aaaaaaaaaaaaa'],
  'D13: 全角・半角・NBSP・EN SPACE・㍻ が §0.2 の結果のとおり保存・照合される');
select is(
  (select char_length(nickname) from public.shared_list_votes where nickname like '平成%' and shared_list_id = (select id from zz_tok where name = 'bmine')),
  15, 'D13: ㍻ と 13 字は NFKC の後 15 字で保存される(平成で始まる)');
select is(
  (select count(*)::int from public.shared_list_votes where nickname <> btrim(normalize(nickname, NFKC))), 0, 'D13: 保存した形は全部 NFKC・前後の空白なし');
-- DB の CHECK・主キー・生成列・外部キー(関数の取りこぼしを止める二重の守り。postgres で表に直に入れる)
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'ＹＵＫＩ２', 0)$$, '23514', null, 'D13: NFKC でない形(全角)の直の insert は CHECK で拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'abc ', 0)$$, '23514', null, 'D13: 後ろに空白の直の insert は CHECK で拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), '', 0)$$, '23514', null, 'D13: 空の直の insert は CHECK で拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), repeat('c', 16), 0)$$, '23514', null, 'D13: 16 字の直の insert は CHECK で拒否');
select lives_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), repeat('c', 15), 0)$$, 'D13: 15 字の直の insert は通る');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'ab' || chr(8238), 0)$$, '23514', null, 'D13: 方向制御の直の insert は CHECK で拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'ab' || chr(8203), 0)$$, '23514', null, 'D13: ゼロ幅の直の insert は CHECK で拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'ab' || chr(9), 0)$$, '23514', null, 'D13: タブの直の insert は CHECK で拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'CCCCCCCCCCCCCCC', 0)$$, '23505', null, 'D13: 照合の値が同じ名前の直の insert は主キーで拒否(1 人 1 票)');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, nickname_key, position) values ((select id from zz_tok where name = 'bmine'), 'dd', 'zz', 0)$$, '428C9', null, 'D13: 照合の値(生成列)は直に書けない');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values ((select id from zz_tok where name = 'bmine'), 'ee', 5)$$, '23503', null, 'D13: 無い店への直の insert は外部キーで拒否');
select throws_ok($$insert into public.shared_list_votes (shared_list_id, nickname, position) values (gen_random_uuid(), 'ee', 0)$$, '23503', null, 'D13: 無いリストへの直の insert は外部キーで拒否');
select throws_ok($$update public.shared_list_votes set nickname = 'ＹＵＫＩ' where nickname = 'ccccccccccccccc'$$, '23514', null, 'D13: NFKC でない形への update も CHECK で拒否');
select is(
  (select array_agg(position::text order by nickname_key collate "C") from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'bmine') and nickname = repeat('c', 15)),
  array['0'], 'D13: (確認)15 字の行は入っている');
delete from public.shared_list_votes where shared_list_id = (select id from zz_tok where name = 'bmine');

-- ===== D-14 同意の記録(private.agree_share_terms)=====
-- 番号は上げるだけ(下げない)。user_agreements の行が無い人は unregistered(何も書かない)。改定の行が片方でも無ければ P0002。anon は実行できない(D-5)。
update public.user_agreements set version_agreed_at = now() - interval '10 days' where user_id in ('sh-old', 'sh-34', 'sh-t2', 'sh-p5', 'sh-hi');
set local role authenticated;
select public.zz_claims('sh-old');
select is(private.agree_share_terms(), 'recorded', 'D14: 番号 1/4 の人は recorded');
select is(private.agree_share_terms(), 'already', 'D14: もう一度は already');
set local role postgres;
select is(
  (select agreed_terms_version || ',' || agreed_privacy_version || ',' || (version_agreed_at = now())::text from public.user_agreements where user_id = 'sh-old'),
  '2,5,true', 'D14: 番号は 2/5 に上がり、同意の日時は DB の now()');
set local role authenticated;
select public.zz_claims('sh-hi');
select is(private.agree_share_terms(), 'already', 'D14: 番号 3/6 の人は already');
select public.zz_claims('sh-34');
select is(private.agree_share_terms(), 'recorded', 'D14: 規約 3・ポリシー 4 の人は recorded');
select public.zz_claims('sh-t2');
select is(private.agree_share_terms(), 'recorded', 'D14: 規約 2・ポリシー 4 の人は recorded');
select public.zz_claims('sh-p5');
select is(private.agree_share_terms(), 'recorded', 'D14: 規約 1・ポリシー 5 の人は recorded');
set local role postgres;
select is(
  (select array_agg(user_id || '=' || agreed_terms_version || ',' || agreed_privacy_version order by user_id) from public.user_agreements where user_id in ('sh-hi', 'sh-34', 'sh-t2', 'sh-p5')),
  array['sh-34=3,5', 'sh-hi=3,6', 'sh-p5=2,5', 'sh-t2=2,5'], 'D14: 文書ごとに上げるだけで下げない(3/4 は 3/5・3/6 は 3/6・2/4 と 1/5 は 2/5)');
select is(
  (select version_agreed_at = now() - interval '10 days' from public.user_agreements where user_id = 'sh-hi'),
  true, 'D14: 何も変えなかった人(3/6)の同意の日時は変わらない');
set local role authenticated;
select public.zz_claims('sh-noprof');
select is(private.agree_share_terms(), 'unregistered', 'D14: user_agreements の行が無い人は unregistered');
set local role postgres;
select is((select count(*)::int from public.user_agreements where user_id = 'sh-noprof'), 0, 'D14: unregistered の人の行は作られない');
set local role authenticated;
select public.zz_claims('sh-c', interval '31 days');
select throws_ok($$select private.agree_share_terms()$$, 'P0001', 'not authenticated', 'D14: 失効したログインは not authenticated');
select public.zz_claims('sh-c');
set local role postgres;
delete from private.legal_revisions where doc = 'privacy' and version = 5;
set local role authenticated;
select public.zz_claims('sh-c');
select throws_ok($$select private.agree_share_terms()$$, 'P0002', 'share_terms_not_posted', 'D14: (privacy, 5) の行が無ければ P0002');
set local role postgres;
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('privacy', 5, date '2026-12-15', now() + interval '1 hour', true, false, array['n'], array['n']);
delete from private.legal_revisions where doc = 'terms' and version = 2;
set local role authenticated;
select public.zz_claims('sh-c');
select throws_ok($$select private.agree_share_terms()$$, 'P0002', 'share_terms_not_posted', 'D14: (terms, 2) の行が無ければ P0002');
set local role postgres;
select is(
  (select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'sh-c'),
  '1,4', 'D14: 行が無い時は同意も記録されない(番号は 1/4 のまま)');
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en) values
  ('terms', 2, date '2026-12-15', now() + interval '1 hour', true, false, array['n'], array['n']);

-- ===== D-12 anon が届く物を確かめる DO の塊(29 本目の check_request の grant の前の塊の写し。check_request の grant の後なので、期待の一覧に check_request を足してある。並びは C の照合。31 本目(harema#388)で shared_list_vote の 5 引数の形を、42 本目(harema#509)で shared_list_vote_row を足した) =====
-- この検査の補助 zz_claims・zz_rows は PUBLIC に実行を付けているので、塊の前に外す(以降この検査の中で claims は使わない)。
revoke execute on function public.zz_claims(text, interval) from public;
revoke execute on function public.zz_rows(text) from public;
create function public.zz_anon_reach_check() returns void
language plpgsql
as $f$
declare
  v_fns text[];
  v_rels text[];
begin
  select coalesce(pg_catalog.array_agg(p.oid::pg_catalog.regprocedure::text order by p.oid::pg_catalog.regprocedure::text collate "C"), '{}')
    into v_fns
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_fns is distinct from array['check_request()', 'shared_list_view(text)', 'shared_list_vote(text,text,text,smallint)', 'shared_list_vote(text,text,text,smallint,text)', 'shared_list_vote_row(text,text,text,uuid)', 'shared_list_vote_status(text,text)'] then
    raise exception 'anon reachable functions in public differ from expected: %', v_fns;
  end if;
  select coalesce(pg_catalog.array_agg(c.relname::text order by c.relname), '{}')
    into v_rels
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'f', 'p', 'S')
     and (pg_catalog.has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          or (c.relkind = 'S' and pg_catalog.has_sequence_privilege('anon', c.oid, 'USAGE, SELECT, UPDATE')));
  if v_rels <> '{}' then
    raise exception 'anon reachable relations in public: %', v_rels;
  end if;
end
$f$;
select lives_ok($$select public.zz_anon_reach_check()$$, 'D12: 想定どおりなら塊は通る');
grant execute on function public.session_is_valid() to public;
select throws_ok($$select public.zz_anon_reach_check()$$, 'P0001', null, 'D12: PUBLIC の EXECUTE が付いた関数が在れば塊は止まる');
revoke execute on function public.session_is_valid() from public;
grant execute on function public.shared_list_vote_counts(uuid) to anon;
select throws_ok($$select public.zz_anon_reach_check()$$, 'P0001', null, 'D12: anon が余分な関数(shared_list_vote_counts)を実行できれば塊は止まる');
revoke execute on function public.shared_list_vote_counts(uuid) from anon;
revoke execute on function public.shared_list_vote(text, text, text, smallint) from anon;
select throws_ok($$select public.zz_anon_reach_check()$$, 'P0001', null, 'D12: 想定の関数(shared_list_vote)が欠けていても塊は止まる(期待の一覧と一致を見る)');
grant execute on function public.shared_list_vote(text, text, text, smallint) to anon;
revoke execute on function public.shared_list_vote_status(text, text) from anon;
select throws_ok($$select public.zz_anon_reach_check()$$, 'P0001', null, 'D12: 想定の関数(shared_list_vote_status)が欠けていても塊は止まる');
grant execute on function public.shared_list_vote_status(text, text) to anon;
grant select on public.profiles to anon;
select throws_ok($$select public.zz_anon_reach_check()$$, 'P0001', null, 'D12: anon に表の権限が付いていれば塊は止まる');
revoke select on public.profiles from anon;
grant select on public.shared_list_votes to anon;
select throws_ok($$select public.zz_anon_reach_check()$$, 'P0001', null, 'D12: anon に shared_list_votes の権限が付いていれば塊は止まる');
revoke select on public.shared_list_votes from anon;
select lives_ok($$select public.zz_anon_reach_check()$$, 'D12: 元に戻せば塊はまた通る');

select * from finish();
rollback;


-- shared-list-vote-place: 一時リストの投票に店の印を照らす 5 引数の関数(31 本目 20261215000003_shared_list_vote_place.sql・harema#388)の検査。
-- 計画 PLAN(vote-position・改訂 1)§4.2 の T-D1〜T-D7。リストと店は postgres で作り、投票は set local role anon で呼ぶ(web の見る画面と同じ)。
-- 店の入れ替え(作成者が店を外して別の店を足す)は postgres で、shared_list_places の行を消して同じ位置に別の店を入れて再現する
-- (owner-core.ts の「一番小さい空きの位置」の割り当てと同じ結果。repro-388.sql の手順 2 と同じ)。
begin;
select plan(65);

-- 5 つの店(places)。印は google_place_id。
insert into public.places (google_place_id, latitude, longitude) values
  ('zz_vp_a', 35.0, 139.0), ('zz_vp_b', 35.0, 139.0), ('zz_vp_c', 35.0, 139.0), ('zz_vp_d', 35.0, 139.0), ('zz_vp_e', 35.0, 139.0);
-- 作成者 3 人(profiles には username が要る)。それぞれ 5 つの店を保存済みにする。
insert into public.profiles (id, username) values ('vp-1', 'vp1'), ('vp-2', 'vp2'), ('vp-3', 'vp3');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at) values
  ('vp-1', 2, 5, now()), ('vp-2', 2, 5, now()), ('vp-3', 2, 5, now());
insert into public.saved_places (user_id, place_id, status)
select u.id, p.id, 'want_to_go'
  from (values ('vp-1'), ('vp-2'), ('vp-3')) u(id)
  cross join public.places p where p.google_place_id like 'zz_vp_%';

-- リスト: VP1 = vp-1(位置 0・1・2 = a・b・c)・VP2 = vp-2(同じ)・VPL = vp-3(位置 0・1 = a・b。上限と形の検査)
insert into public.shared_lists (user_id, name) values ('vp-1', 'VP1'), ('vp-2', 'VP2'), ('vp-3', 'VPL');
create function public.zz_put(p_list text, p_pos smallint, p_gp text) returns void
language sql
as $f$
  insert into public.shared_list_places (shared_list_id, position, saved_place_id)
  select s.id, p_pos, sp.id
    from public.shared_lists s
    join public.saved_places sp on sp.user_id = s.user_id
    join public.places pl on pl.id = sp.place_id and pl.google_place_id = p_gp
   where s.name = p_list
$f$;
-- 作成者が店を外す(票は cascade で消える)
create function public.zz_drop(p_list text, p_pos smallint) returns void
language sql
as $f$
  delete from public.shared_list_places where position = p_pos and shared_list_id = (select id from public.shared_lists where name = p_list)
$f$;
-- 名前の票の位置(無ければ '-')・リスト全体の票の数
create function public.zz_vote_pos(p_list text, p_nick text) returns text
language sql
security definer
set search_path = ''
as $f$
  select coalesce((select v.position::text from public.shared_list_votes v
                    where v.shared_list_id = (select id from public.shared_lists where name = p_list) and v.nickname = p_nick), '-')
$f$;
create function public.zz_vote_total(p_list text) returns integer
language sql
security definer
set search_path = ''
as $f$
  select count(*)::integer from public.shared_list_votes v where v.shared_list_id = (select id from public.shared_lists where name = p_list)
$f$;
grant execute on function public.zz_vote_pos(text, text), public.zz_vote_total(text) to public;
select public.zz_put('VP1', 0::smallint, 'zz_vp_a');
select public.zz_put('VP1', 1::smallint, 'zz_vp_b');
select public.zz_put('VP1', 2::smallint, 'zz_vp_c');
select public.zz_put('VP2', 0::smallint, 'zz_vp_a');
select public.zz_put('VP2', 1::smallint, 'zz_vp_b');
select public.zz_put('VP2', 2::smallint, 'zz_vp_c');
select public.zz_put('VPL', 0::smallint, 'zz_vp_a');
select public.zz_put('VPL', 1::smallint, 'zz_vp_b');
create temp table zz_tok on commit drop as select name, token, id from public.shared_lists;
grant select on zz_tok to public;

-- ===== T-D1 構造 =====
select has_function('public', 'shared_list_vote', array['text', 'text', 'text', 'smallint', 'text'], 'T-D1: 5 引数の shared_list_vote が在る');
select is(
  (select prosecdef from pg_proc where oid = 'public.shared_list_vote(text,text,text,smallint,text)'::regprocedure),
  true, 'T-D1: SECURITY DEFINER');
select is(
  (select proconfig from pg_proc where oid = 'public.shared_list_vote(text,text,text,smallint,text)'::regprocedure),
  array['search_path=""'], 'T-D1: search_path は空');
select is(
  (select pg_get_function_arguments('public.shared_list_vote(text,text,text,smallint,text)'::regprocedure)),
  'p_token text, p_nickname text, p_action text, p_position smallint, p_google_place_id text', 'T-D1: 引数に既定値が無い');
select is(
  (select array_agg(coalesce(r.rolname::text, 'PUBLIC') order by coalesce(r.rolname::text, 'PUBLIC')) from pg_proc p
     cross join lateral aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
    where p.oid = 'public.shared_list_vote(text,text,text,smallint,text)'::regprocedure),
  array['anon', 'postgres'], 'T-D1: EXECUTE は anon(と持ち主の postgres)だけ(PUBLIC・authenticated・service_role は無い)');
select is(
  (select position('pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''shared_list_votes:'' || v_list::text, 0))' in prosrc) > 0
     from pg_proc where oid = 'public.shared_list_vote(text,text,text,smallint,text)'::regprocedure),
  true, 'T-D1: 本体に 4 引数と同じ advisory lock の式が在る');
select is(
  (select (length(prosrc) - length(replace(prosrc, 'for key share of slp', ''))) / length('for key share of slp')
     from pg_proc where oid = 'public.shared_list_vote(text,text,text,smallint,text)'::regprocedure),
  2, 'T-D1: 本体の照らしの 2 か所(cast と change)に for key share of slp が在る');
select isnt(
  obj_description('public.shared_list_vote(text,text,text,smallint,text)'::regprocedure, 'pg_proc'), null, 'T-D1: comment が在る');
select is(
  (select pg_get_function_arguments('public.shared_list_vote(text,text,text,smallint)'::regprocedure)),
  'p_token text, p_nickname text, p_action text, p_position smallint DEFAULT NULL::smallint', 'T-D1: 4 引数の関数の引数は 29 本目のまま');
select is(
  (select array_agg(coalesce(r.rolname::text, 'PUBLIC') order by coalesce(r.rolname::text, 'PUBLIC')) from pg_proc p
     cross join lateral aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
    where p.oid = 'public.shared_list_vote(text,text,text,smallint)'::regprocedure),
  array['anon', 'postgres'], 'T-D1: 4 引数の関数の EXECUTE も anon だけのまま');
set local role authenticated;
select throws_ok(
  $$select public.shared_list_vote('x', 'y', 'cast', 0::smallint, 'z')$$,
  '42501', null, 'T-D1: authenticated が 5 引数を呼ぶと 42501');
set local role postgres;

-- ===== T-D2 同じ店なら通る =====
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'ann', 'cast', 1::smallint, 'zz_vp_b'), 'cast', 'T-D2: 位置 1 と その店の印で cast');
set local role postgres;
select is(public.zz_vote_pos('VP1', 'ann'), '1', 'T-D2: 票は位置 1 に入った');
select is(public.zz_vote_total('VP1'), 1, 'T-D2: 票の数は 1');

-- ===== T-D3 入れ替えの後の cast =====
-- 作成者が位置 2(c)を外し、別の店 d を位置 2 に足す(repro-388 と同じ)。古い画面は c の印を持っている。
select public.zz_drop('VP1', 2::smallint);
select public.zz_put('VP1', 2::smallint, 'zz_vp_d');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'late', 'cast', 2::smallint, 'zz_vp_c'), 'place_changed', 'T-D3: 古い印(c)の cast は place_changed');
set local role postgres;
select is(public.zz_vote_pos('VP1', 'late'), '-', 'T-D3: その名前の票は入っていない');
select is(public.zz_vote_total('VP1'), 1, 'T-D3: リスト全体の票の数は変わらない(1)');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'late2', 'cast', 2::smallint, 'zz_vp_d'), 'cast', 'T-D3: 新しい印(d)なら cast');
set local role postgres;
select is(public.zz_vote_pos('VP1', 'late2'), '2', 'T-D3: 票は位置 2 に入った');

-- ===== T-D4 入れ替えの後の change =====
-- VP2: bob が位置 0(a)に投票済み → 位置 1(b)を外して e を足す。古い画面の印(b)で change。
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'cast', 0::smallint, 'zz_vp_a'), 'cast', 'T-D4: (準備)bob は位置 0 に cast');
set local role postgres;
update public.shared_list_votes set voted_at = now() - interval '1 hour' where nickname = 'bob';
select public.zz_drop('VP2', 1::smallint);
select public.zz_put('VP2', 1::smallint, 'zz_vp_e');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'change', 1::smallint, 'zz_vp_b'), 'place_changed', 'T-D4: 古い印(b)の change は place_changed');
set local role postgres;
select is(public.zz_vote_pos('VP2', 'bob'), '0', 'T-D4: 票は位置 0 のまま');
select is(
  (select voted_at < now() - interval '30 minutes' from public.shared_list_votes where nickname = 'bob'),
  true, 'T-D4: voted_at は変わらない');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'change', 1::smallint, 'zz_vp_e'), 'changed', 'T-D4: 新しい印(e)なら changed');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'change', 1::smallint, 'zz_vp_e'), 'unchanged', 'T-D4: 同じ位置と正しい印は unchanged');
set local role postgres;
select is(public.zz_vote_pos('VP2', 'bob'), '1', 'T-D4: 票は位置 1(新しい店)に移った');
-- 票の無い名前の change は、印の照らしの前に missing(4 引数と同じ順)
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'nobody', 'change', 1::smallint, 'zz_vp_b'), 'missing', 'T-D4: 票の無い名前の change は missing');
set local role postgres;

-- ===== T-D5 同じ店を外して足し直す・位置と印の欠け =====
-- VP2 の位置 2(c)を外して、同じ位置に c を足し直す → 印は同じなので、その印で cast が通る
select public.zz_drop('VP2', 2::smallint);
select public.zz_put('VP2', 2::smallint, 'zz_vp_c');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'cy', 'cast', 2::smallint, 'zz_vp_c'), 'cast', 'T-D5: 同じ位置に同じ店を足し直せば、その印で cast');
set local role postgres;
-- 別の位置に足し直す: 位置 2(c)を外し、位置 3 に c を足す(owner-core は一番小さい空きだが、ここは位置の違いだけを見る)
select public.zz_drop('VP2', 2::smallint);
select public.zz_put('VP2', 3::smallint, 'zz_vp_c');
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'di', 'cast', 2::smallint, 'zz_vp_c'), 'no_place', 'T-D5: 古い位置(2)は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'di', 'cast', 3::smallint, 'zz_vp_c'), 'cast', 'T-D5: 新しい位置(3)と印は cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'ed', 'cast', 0::smallint, null), 'place_changed', 'T-D5: 印が null の cast は place_changed');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'ed', 'cast', null, 'zz_vp_a'), 'no_place', 'T-D5: 位置が null の cast は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'ed', 'cast', 9::smallint, 'zz_vp_a'), 'no_place', 'T-D5: 無い位置の cast は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'change', 0::smallint, null), 'place_changed', 'T-D5: 印が null の change は place_changed');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'change', null, 'zz_vp_a'), 'no_place', 'T-D5: 位置が null の change は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'bob', 'change', 9::smallint, 'zz_vp_a'), 'no_place', 'T-D5: 無い位置の change は no_place');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'ed', 'cast', 0::smallint, 'zz_vp_b'), 'place_changed', 'T-D5: 別の店の印の cast は place_changed');
set local role postgres;
select is(public.zz_vote_pos('VP2', 'ed'), '-', 'T-D5: 通らなかった名前の票は無い');
select is(public.zz_vote_pos('VP2', 'bob'), '1', 'T-D5: bob の票は位置 1 のまま');

-- ===== T-D6 4 引数と同じ決まり =====
-- 上限 100 人(VPL の位置 0 に n1〜n99・位置 1 に n100)。新しい名前の cast だけが止まり、change と cancel は通る
set local role anon;
select is(
  (select count(*)::int from (select public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'n' || i, 'cast', 0::smallint, 'zz_vp_a') as r
                               from generate_series(1, 99) i) q where r = 'cast'),
  99, 'T-D6: n1〜n99 が位置 0 に cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'n100', 'cast', 1::smallint, 'zz_vp_b'), 'cast', 'T-D6: 100 人目も通る');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'extra', 'cast', 0::smallint, 'zz_vp_a')$$,
  '54000', 'shared_list_vote_limit', 'T-D6: 101 人目の cast は 54000 shared_list_vote_limit');
select is(public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'n5', 'change', 1::smallint, 'zz_vp_b'), 'changed', 'T-D6: 100 人でも change は通る');
select is(public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'n5', 'cast', 0::smallint, 'zz_vp_a'), 'taken', 'T-D6: 投票済みの名前の cast は taken(54000 ではない)');
select is(public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'n6', 'cancel', null, null), 'cancelled', 'T-D6: cancel(位置と印は null)は cancelled');
select is(public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'n6', 'cancel', null, null), 'missing', 'T-D6: もう一度の cancel は missing');
select is(public.shared_list_vote((select token from zz_tok where name = 'VPL'), 'extra', 'cast', 0::smallint, 'zz_vp_a'), 'cast', 'T-D6: 枠が空けば新しい名前が入れる');
-- ニックネームの照合(NFKC・前後の空白・ASCII の英字だけ小文字)は 4 引数と同じ
select is(public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'Yuki', 'cast', 0::smallint, 'zz_vp_a'), 'cast', 'T-D6: Yuki の cast');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'ＹＵＫＩ', 'cast', 0::smallint, 'zz_vp_a'), 'taken', 'T-D6: ＹＵＫＩ の cast は taken(同じ人)');
select is(public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'yuki', 'cast', 0::smallint, 'zz_vp_a'), 'taken', 'T-D6: yuki の cast は taken(同じ人)');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'あいうえおかきくけこさしすせそた', 'cast', 0::smallint, 'zz_vp_a')$$,
  '22023', 'invalid_nickname', 'T-D6: 16 字は 22023');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP1'), '   ', 'cast', 0::smallint, 'zz_vp_a')$$,
  '22023', 'invalid_nickname', 'T-D6: 空白だけは 22023');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'zed', 'bogus', 0::smallint, 'zz_vp_a')$$,
  '22023', 'invalid_action', 'T-D6: 知らない action は 22023');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'zed', null, 0::smallint, 'zz_vp_a')$$,
  '22023', 'invalid_action', 'T-D6: action が null は 22023');
select throws_ok(
  $$select public.shared_list_vote('not-a-token', 'zed', 'cast', 0::smallint, 'zz_vp_a')$$,
  'P0002', 'shared_list_unavailable', 'T-D6: 形の違う token は P0002');
select throws_ok(
  $$select public.shared_list_vote(null, 'zed', 'cast', 0::smallint, 'zz_vp_a')$$,
  'P0002', 'shared_list_unavailable', 'T-D6: token が null は P0002');
select throws_ok(
  $$select public.shared_list_vote(repeat('0', 64), 'zed', 'cast', 0::smallint, 'zz_vp_a')$$,
  'P0002', 'shared_list_unavailable', 'T-D6: 知らない token は P0002');
-- 期限切れ
set local role postgres;
update public.shared_lists set expires_at = now() - interval '1 second', created_at = now() - interval '2 days' where name = 'VP1';
set local role anon;
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'zed', 'cast', 0::smallint, 'zz_vp_a')$$,
  'P0002', 'shared_list_unavailable', 'T-D6: 期限切れは P0002(cast)');
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'Yuki', 'cancel', null, null)$$,
  'P0002', 'shared_list_unavailable', 'T-D6: 期限切れは P0002(cancel)');
set local role postgres;
update public.shared_lists set expires_at = now() + interval '1 day', created_at = now() where name = 'VP1';
-- 退会の印
insert into private.withdrawal_marks (sub) values ('vp-2');
set local role anon;
select throws_ok(
  $$select public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'zed', 'cast', 0::smallint, 'zz_vp_a')$$,
  'P0002', 'shared_list_unavailable', 'T-D6: 持ち主に退会の印が在れば P0002');
set local role postgres;
delete from private.withdrawal_marks where sub = 'vp-2';
set local role anon;
select is(public.shared_list_vote((select token from zz_tok where name = 'VP2'), 'zed', 'cast', 0::smallint, 'zz_vp_a'), 'cast', 'T-D6: 印を消せば通る(陽性対照)');

-- ===== T-D7 今の web の形(4 引数・名前付き)が 31 本目の後も動く =====
select is(
  public.shared_list_vote(p_token => (select token from zz_tok where name = 'VP1'), p_nickname => 'cur1', p_action => 'cast', p_position => 0::smallint),
  'cast', 'T-D7: 名前付きの 4 引数は 4 引数の関数で cast(曖昧の誤りにならない)');
select is(
  public.shared_list_vote(p_token => (select token from zz_tok where name = 'VP1'), p_nickname => 'cur1', p_action => 'cancel'),
  'cancelled', 'T-D7: 名前付きの 3 引数の cancel は cancelled');
select is(
  public.shared_list_vote(p_token => (select token from zz_tok where name = 'VP1'), p_nickname => 'cur2', p_action => 'cast', p_position => 0::smallint, p_google_place_id => 'zz_vp_a'),
  'cast', 'T-D7: 名前付きの 5 引数は 5 引数の関数');
-- 4 引数の関数は照らさない(今の web の間の動き): 入れ替わった位置にも入る。旧い形のままであることの確認で、新しい web が使う形ではない
select is(
  public.shared_list_vote((select token from zz_tok where name = 'VP1'), 'cur3', 'cast', 2::smallint), 'cast',
  'T-D7: 4 引数の関数は位置だけで cast する(29 本目のまま・照らしは 5 引数にだけ在る)');

set local role postgres;
select * from finish();
rollback;

-- pin-colors: ピンの色とリストの色分け(34 本目 20261221000001_pin_colors.sql)
-- U-1 構造 / U-2 関数の権限 / U-3 CHECK / U-4 門が閉じている人 / U-5 門が開いている人 / U-6 他人 / U-7 2.3.0 の形 / U-8 退会 / U-9 失効 / U-10 適用の境目
-- 門 private.pin_color_ok() が真になるのは、本人の agreed_privacy_version が 7 以上 かつ legal_revisions に (privacy, 7) が在り effective_at <= now() の時だけ。
-- 35 本目(ポリシー 7 の本物の行)はこの検査の外: 冒頭で (privacy, 7) 以上の行を消し、各節が自分で行を入れる(34 本目だけを当てた状態・35 本目の後の状態のどちらでも同じ結果にするため)。
-- 書き換えの検査は、select の policy が行を隠して 0 行になるのと、門が止めるのを区別するため、結果を postgres に戻って数える。
begin;
select plan(98);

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

delete from private.legal_revisions where doc = 'privacy' and version >= 7;

-- 利用者: p-v7(番号 7)・p-v7n(番号 7・pin_settings の行なし)・p-v6(番号 6)・p-null(番号なし)・p-none(登録の前)・p-b(番号 7・他人)
insert into public.profiles (id, username) values ('p-v7', 'pv7'), ('p-v7n', 'pv7n'), ('p-v6', 'pv6'), ('p-null', 'pnull'), ('p-b', 'pb');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('p-v7', 3, 7, now()), ('p-v7n', 3, 7, now()), ('p-v6', 3, 6, now()), ('p-b', 3, 7, now());
insert into public.user_agreements (user_id) values ('p-null');
-- 門が閉じていても行は在る(値が見えない・触れないことを見る)。postgres が直に作る(postgres の書込は門を通らない)
insert into public.pin_settings (user_id, want_to_go_color, visit_again_color, list_mode)
values ('p-v7', '#3F8F5F', '#C9463D', 'color'), ('p-v6', '#3F8F5F', '#C9463D', 'color'), ('p-b', '#112233', '#445566', 'color');
insert into public.lists (id, user_id, name) values
  ('f1000000-0000-0000-0000-000000000001', 'p-v7', 'l-v7'),
  ('f1000000-0000-0000-0000-000000000002', 'p-v6', 'l-v6'),
  ('f1000000-0000-0000-0000-000000000003', 'p-b', 'l-b');

-- ===== U-1: 構造 =====
select is(
  (select array_agg(column_name::text || ':' || data_type::text || ':' || is_nullable::text || ':' || coalesce(column_default::text, '-') order by column_name::text)
     from information_schema.columns where table_schema = 'public' and table_name = 'pin_settings'),
  array[
    'created_at:timestamp with time zone:NO:now()',
    'list_mode:text:NO:''icon''::text',
    'updated_at:timestamp with time zone:NO:now()',
    'user_id:text:NO:-',
    'visit_again_color:text:YES:-',
    'want_to_go_color:text:YES:-'
  ],
  'U-1: pin_settings の列・型・NULL・既定が契約どおり'
);
select is(
  (select array_agg(c.contype::text || ':' || coalesce(c.confrelid::regclass::text, '-') || ':' || (case when c.contype = 'f' then c.confdeltype::text else '-' end) order by c.contype::text) from pg_constraint c
    where c.conrelid = 'public.pin_settings'::regclass and c.contype in ('p', 'f')),
  array['f:profiles:c', 'p:-:-'],
  'U-1: pin_settings は user_id が主キー・profiles への外部キー(cascade)'
);
select is(
  (select count(*)::int from pg_constraint c where c.conrelid = 'public.pin_settings'::regclass and c.contype = 'c'),
  3, 'U-1: pin_settings の CHECK は 3 つ(2 つの色と list_mode)'
);
select is(
  (select count(*)::int from pg_constraint c where c.conrelid = 'public.lists'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%color%'),
  1, 'U-1: lists.color の CHECK は 1 つ'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.pin_settings'::regclass),
  true, 'U-1: pin_settings は RLS が有効'
);
select is(
  (select array_agg(policyname || ':' || cmd || ':' || permissive || ':' || roles::text order by policyname) from pg_policies where schemaname = 'public' and tablename = 'pin_settings'),
  array['pin_settings_gate:ALL:RESTRICTIVE:{authenticated}', 'pin_settings_insert_own:INSERT:PERMISSIVE:{authenticated}',
        'pin_settings_select_own:SELECT:PERMISSIVE:{authenticated}', 'pin_settings_update_own:UPDATE:PERMISSIVE:{authenticated}'],
  'U-1: pin_settings の policy は 4 本(持ち主の select・insert・update と restrictive の門 1 本。delete の policy は無い)'
);
select is(
  (select array_agg(privilege_type::text order by privilege_type::text) from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'pin_settings' and grantee = 'authenticated'),
  array['INSERT', 'SELECT', 'UPDATE'], 'U-1: authenticated の grant は select・insert・update だけ'
);
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'pin_settings' and grantee in ('anon', 'service_role', 'PUBLIC')),
  0, 'U-1: anon・service_role・PUBLIC に pin_settings の grant は無い'
);
select is(
  (select count(*)::int from pg_trigger where tgrelid = 'public.lists'::regclass and tgname = 'trg_lists_color_guard' and not tgisinternal),
  1, 'U-1: lists に trg_lists_color_guard がある'
);

-- ===== U-2: 関数の権限 =====
select ok(
  (select bool_and(prosecdef and proconfig = array['search_path=""']) from pg_proc
    where oid in ('private.pin_color_ok()'::regprocedure, 'public.pin_settings_state()'::regprocedure)),
  'U-2: pin_color_ok と pin_settings_state は security definer・search_path 固定'
);
select ok(
  (select provolatile = 's' from pg_proc where oid = 'private.pin_color_ok()'::regprocedure),
  'U-2: pin_color_ok は stable'
);
select ok(
  has_function_privilege('authenticated', 'private.pin_color_ok()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.pin_color_ok()', 'EXECUTE')
  and not has_function_privilege('service_role', 'private.pin_color_ok()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.pin_settings_state()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.pin_settings_state()', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.pin_settings_state()', 'EXECUTE'),
  'U-2: pin_color_ok と pin_settings_state の EXECUTE は authenticated だけ'
);
select is(
  (select array_agg(g order by g)
     from (select distinct case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end as g
             from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
            where p.oid in ('private.pin_color_ok()'::regprocedure, 'public.pin_settings_state()'::regprocedure) and a.grantee <> p.proowner) x),
  array['authenticated'], 'U-2: 2 つの関数の EXECUTE の行は所有者のほかに authenticated だけ(PUBLIC なし)'
);
select ok(
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'private.guard_list_color()'::regprocedure),
  'U-2: guard_list_color は security invoker・search_path 固定'
);
select ok(
  not has_function_privilege('authenticated', 'private.guard_list_color()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.guard_list_color()', 'EXECUTE')
  and not has_function_privilege('service_role', 'private.guard_list_color()', 'EXECUTE')
  and (select count(*) = 0 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
        where p.oid = 'private.guard_list_color()'::regprocedure and a.grantee = 0),
  'U-2: guard_list_color の EXECUTE は誰にも無い(PUBLIC も無い)'
);
select is(
  (select proargnames from pg_proc where oid = 'public.pin_settings_state()'::regprocedure),
  array['pin_open', 'want_to_go_color', 'visit_again_color', 'list_mode'],
  'U-2: pin_settings_state の戻りの列名は pin_open・want_to_go_color・visit_again_color・list_mode'
);

-- ===== U-4(前半): 門が閉じている: 行が無い(34 本目だけを当てた状態) =====
select is((select count(*)::int from private.legal_revisions where doc = 'privacy' and version = 7), 0, 'U-4a: 前提: (privacy, 7) の行は無い');
set local role authenticated;
select public.zz_claims('p-v7');
select is(private.pin_color_ok(), false, 'U-4a: 行が無ければ、番号 7 の人でも pin_color_ok は偽');
select is(
  (select pin_open::text || ':' || coalesce(want_to_go_color, '-') || ':' || coalesce(visit_again_color, '-') || ':' || list_mode from public.pin_settings_state()),
  'false:-:-:icon', 'U-4a: 行が無い間、pin_settings_state は pin_open 偽・色 2 つ null・icon(本人の行の値は返さない)');
select is((select count(*)::int from public.pin_settings), 0, 'U-4a: 行が無い間、pin_settings の select は 0 行');
select throws_ok(
  $$insert into public.pin_settings (user_id, list_mode) values ('p-v7n', 'color')$$,
  '42501', null, 'U-4a: 行が無い間、pin_settings に書けない');
select lives_ok($$update public.pin_settings set list_mode = 'icon'$$, 'U-4a: 行が無い間の WHERE なしの pin_settings の update は 0 行で通る');
select throws_ok(
  $$insert into public.lists (user_id, name, color) values ('p-v7', 'c1', '#1D4063')$$,
  '42501', 'pin_color_closed', 'U-4a: 行が無い間、lists の insert で color 付きは止まる');
select throws_ok(
  $$update public.lists set color = '#1D4063' where id = 'f1000000-0000-0000-0000-000000000001'$$,
  '42501', 'pin_color_closed', 'U-4a: 行が無い間、lists の update で color の変更は止まる');
set local role postgres;
select is(
  (select list_mode from public.pin_settings where user_id = 'p-v7') || ':' || (select count(*)::int from public.pin_settings)
  || ':' || (select count(*)::int from public.lists where color is not null),
  'color:3:0', 'U-4a: 止まった書込の後、pin_settings も lists.color も変わらない(postgres で数える)');

-- ===== U-4(後半): 適用が先の行・番号 6・番号なし・登録の前 =====
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
values ('privacy', 7, date '2026-12-22', now() + interval '1 day', true, false, array['7回目'], array['seventh']);
set local role authenticated;
select public.zz_claims('p-v7');
select is(private.pin_color_ok(), false, 'U-4b: 適用が先なら、番号 7 の人でも pin_color_ok は偽');
select is((select pin_open from public.pin_settings_state()), false, 'U-4b: 適用の前は pin_open 偽');
select is((select count(*)::int from public.pin_settings), 0, 'U-4b: 適用の前は pin_settings が 0 行');
select throws_ok(
  $$insert into public.lists (user_id, name, color) values ('p-v7', 'c1', '#1D4063')$$,
  '42501', 'pin_color_closed', 'U-4b: 適用の前は lists の color 付きの insert が止まる');
set local role postgres;
update private.legal_revisions set effective_at = now() - interval '1 hour' where doc = 'privacy' and version = 7;
set local role authenticated;
select public.zz_claims('p-v6');
select is(private.pin_color_ok(), false, 'U-4c: 番号 6 の人は偽');
select is(
  (select pin_open::text || ':' || coalesce(want_to_go_color, '-') || ':' || coalesce(visit_again_color, '-') || ':' || list_mode from public.pin_settings_state()),
  'false:-:-:icon', 'U-4c: 番号 6 の人の pin_settings_state は pin_open 偽・色 2 つ null・icon(行の値を返さない)');
select is((select count(*)::int from public.pin_settings), 0, 'U-4c: 番号 6 の人は pin_settings が 0 行');
select throws_ok($$insert into public.pin_settings (user_id) values ('p-v6')$$, '42501', null, 'U-4c: 番号 6 の人は pin_settings に書けない(行が在っても insert は偽の門で止まる)');
select throws_ok(
  $$insert into public.pin_settings (user_id, want_to_go_color, visit_again_color, list_mode) values ('p-v6', '#112233', null, 'icon')
    on conflict (user_id) do update set want_to_go_color = excluded.want_to_go_color, visit_again_color = excluded.visit_again_color, list_mode = excluded.list_mode$$,
  '42501', null, 'U-4c: 番号 6 の人の upsert(on conflict do update)は、行が在っても止まる');
select lives_ok($$update public.pin_settings set list_mode = 'icon'$$, 'U-4c: 番号 6 の人の WHERE なしの pin_settings の update は 0 行で通る');
select throws_ok(
  $$insert into public.lists (user_id, name, color) values ('p-v6', 'c1', '#1D4063')$$,
  '42501', 'pin_color_closed', 'U-4c: 番号 6 の人は lists の color 付きの insert が止まる');
select throws_ok(
  $$update public.lists set color = '#1D4063' where id = 'f1000000-0000-0000-0000-000000000002'$$,
  '42501', 'pin_color_closed', 'U-4c: 番号 6 の人は lists の color の変更が止まる');
select public.zz_claims('p-null');
select is(private.pin_color_ok(), false, 'U-4d: 番号なしの人は偽');
select is((select pin_open from public.pin_settings_state()), false, 'U-4d: 番号なしの人は pin_open 偽');
select public.zz_claims('p-none');
select is(private.pin_color_ok(), false, 'U-4d: 登録の前(user_agreements の行が無い)の人は偽');
select is((select pin_open from public.pin_settings_state()), false, 'U-4d: 登録の前の人は pin_open 偽(行が無くても必ず 1 行)');
select throws_ok($$insert into public.pin_settings (user_id) values ('p-none')$$, '42501', null, 'U-4d: 登録の前の人は pin_settings に書けない');
set local role postgres;
select is(
  (select count(*)::int from public.pin_settings) || ':' || (select count(*)::int from public.pin_settings where list_mode = 'color')
  || ':' || (select count(*)::int from public.lists where color is not null),
  '3:3:0', 'U-4: 同意していない人の WHERE なしの update・止まった書込の後も、誰の行も変わらない');

-- ===== U-5: 門が開いている(番号 7・行が在り適用済み) =====
set local role authenticated;
select public.zz_claims('p-v7');
select is(private.pin_color_ok(), true, 'U-5: 番号 7 の人は真');
select is(
  (select pin_open::text || ':' || want_to_go_color || ':' || visit_again_color || ':' || list_mode from public.pin_settings_state()),
  'true:#3F8F5F:#C9463D:color', 'U-5: pin_settings_state が本人の値を返す');
select is((select array_agg(user_id) from public.pin_settings), array['p-v7'], 'U-5: 自分の pin_settings だけが読める');
select lives_ok(
  $$update public.pin_settings set want_to_go_color = '#1D4063', list_mode = 'icon' where user_id = 'p-v7'$$,
  'U-5: 自分の pin_settings を update できる');
select is(
  (select want_to_go_color || ':' || list_mode from public.pin_settings_state()),
  '#1D4063:icon', 'U-5: update の後の pin_settings_state が新しい値を返す');
select lives_ok(
  $$update public.pin_settings set want_to_go_color = null, visit_again_color = null where user_id = 'p-v7'$$,
  'U-5: 色を null(既定)に戻せる');
select is(
  (select coalesce(want_to_go_color, '-') || ':' || coalesce(visit_again_color, '-') from public.pin_settings_state()),
  '-:-', 'U-5: null に戻した後の pin_settings_state の色は 2 つとも null');
select lives_ok(
  $$insert into public.lists (id, user_id, name, color) values ('f1000000-0000-0000-0000-000000000010', 'p-v7', 'c-new', '#1D4063')$$,
  'U-5: lists の color 付きの insert が通る');
select lives_ok(
  $$update public.lists set color = '#C9463D' where id = 'f1000000-0000-0000-0000-000000000001'$$,
  'U-5: lists の color の update が通る');
select lives_ok(
  $$update public.lists set color = null where id = 'f1000000-0000-0000-0000-000000000010'$$,
  'U-5: lists の color を null に戻せる(null への変更も、変わるので門を通って開いている)');
select public.zz_claims('p-v7n');
select is(
  (select pin_open::text || ':' || coalesce(want_to_go_color, '-') || ':' || coalesce(visit_again_color, '-') || ':' || list_mode from public.pin_settings_state()),
  'true:-:-:icon', 'U-5: 行が無い人は pin_open 真・色 2 つ null・icon(必ず 1 行)');
select is((select count(*)::int from public.pin_settings_state()), 1, 'U-5: pin_settings_state は必ず 1 行');
select lives_ok(
  $$insert into public.pin_settings (user_id, want_to_go_color, visit_again_color, list_mode) values ('p-v7n', '#3F8F5F', '#C9463D', 'color')$$,
  'U-5: 行が無い人が自分の pin_settings を insert できる');
set local role postgres;
select is(
  (select want_to_go_color || ':' || visit_again_color || ':' || list_mode from public.pin_settings where user_id = 'p-v7n'),
  '#3F8F5F:#C9463D:color', 'U-5: insert の値が入った');
select is(
  (select updated_at >= created_at from public.pin_settings where user_id = 'p-v7'),
  true, 'U-5: update で updated_at が進む(trg_pin_settings_updated_at)');
set local role authenticated;
select public.zz_claims('p-v7n');
select lives_ok(
  $$insert into public.pin_settings (user_id, want_to_go_color, visit_again_color, list_mode) values ('p-v7n', '#224466', null, 'icon')
    on conflict (user_id) do update set want_to_go_color = excluded.want_to_go_color, visit_again_color = excluded.visit_again_color, list_mode = excluded.list_mode$$,
  'U-5: 行が在る人の upsert(on conflict do update)が通る(web・iPhone の書き方)');
set local role postgres;
select is(
  (select want_to_go_color || ':' || coalesce(visit_again_color, '-') || ':' || list_mode from public.pin_settings where user_id = 'p-v7n'),
  '#224466:-:icon', 'U-5: upsert で行の値が書き換わった(U-6 の他人の値 #112233 と重ならない値)');

-- ===== U-3: CHECK(門が開いている本人で流す) =====
set local role authenticated;
select public.zz_claims('p-v7');
select lives_ok($$update public.pin_settings set want_to_go_color = '#1D4063' where user_id = 'p-v7'$$, 'U-3: #1D4063 は通る');
select throws_ok($$update public.pin_settings set want_to_go_color = '#1d4063' where user_id = 'p-v7'$$, '23514', null, 'U-3: 小文字の #1d4063 は 23514');
select throws_ok($$update public.pin_settings set want_to_go_color = '#1D406' where user_id = 'p-v7'$$, '23514', null, 'U-3: #1D406(5 桁)は 23514');
select throws_ok($$update public.pin_settings set visit_again_color = 'red' where user_id = 'p-v7'$$, '23514', null, 'U-3: red は 23514');
select throws_ok($$update public.pin_settings set visit_again_color = '#1D4063FF' where user_id = 'p-v7'$$, '23514', null, 'U-3: #1D4063FF(8 桁)は 23514');
select throws_ok($$update public.pin_settings set list_mode = 'both' where user_id = 'p-v7'$$, '23514', null, 'U-3: list_mode が icon・color 以外は 23514');
select throws_ok($$update public.pin_settings set list_mode = null where user_id = 'p-v7'$$, '23502', null, 'U-3: list_mode は null にできない(23502)');
select lives_ok($$update public.lists set color = '#1D4063' where id = 'f1000000-0000-0000-0000-000000000001'$$, 'U-3: lists.color の #1D4063 は通る');
select throws_ok($$update public.lists set color = '#1d4063' where id = 'f1000000-0000-0000-0000-000000000001'$$, '23514', null, 'U-3: lists.color の小文字は 23514');
select throws_ok($$update public.lists set color = '#1D406' where id = 'f1000000-0000-0000-0000-000000000001'$$, '23514', null, 'U-3: lists.color の 5 桁は 23514');
select throws_ok($$update public.lists set color = 'red' where id = 'f1000000-0000-0000-0000-000000000001'$$, '23514', null, 'U-3: lists.color の red は 23514');

-- ===== U-6: 他人 =====
select public.zz_claims('p-b');
select is((select array_agg(user_id) from public.pin_settings), array['p-b'], 'U-6: p-b が読める pin_settings は自分の行だけ(p-v7 の行は見えない)');
select throws_ok(
  $$insert into public.pin_settings (user_id) values ('p-v7')$$,
  '42501', null, 'U-6: p-b は他人の名で pin_settings を作れない');
select lives_ok(
  $$update public.pin_settings set want_to_go_color = '#000000' where user_id = 'p-v7'$$,
  'U-6: p-b が他人の pin_settings を update しても 0 行で通る');
select throws_ok(
  $$update public.pin_settings set user_id = 'p-v7' where user_id = 'p-b'$$,
  '42501', null, 'U-6: p-b は自分の行を他人の名へ付け替えられない');
set local role postgres;
select is(
  (select want_to_go_color from public.pin_settings where user_id = 'p-v7'),
  '#1D4063', 'U-6: p-v7 の行は p-b の操作で変わらない(postgres で見る)');
set local role authenticated;
select public.zz_claims('p-b');
select is(
  (select pin_open::text || ':' || want_to_go_color from public.pin_settings_state()),
  'true:#112233', 'U-6: pin_settings_state は呼んだ本人の行だけを返す');

-- ===== U-7: 2.3.0 の形(color を名指さない問い合わせ)。門が閉じた人でも通り、color は読まず・消えない =====
-- 準備: 色付きの行は postgres で直に入れない(トリガーの中の pin_color_ok() が JWT の無い postgres では偽で 42501 になる)。
-- p-v6 を番号 7 にし、その役(authenticated・JWT の sub = p-v6)で color 付きの行を入れ、その後 postgres で番号 6 に戻す。
set local role postgres;
update public.user_agreements set agreed_privacy_version = 7 where user_id = 'p-v6';
set local role authenticated;
select public.zz_claims('p-v6');
select lives_ok(
  $$insert into public.lists (id, user_id, name, icon, color) values ('f1000000-0000-0000-0000-000000000020', 'p-v6', 'c-old', '🍜', '#3F8F5F')$$,
  'U-7: 準備: 番号 7 の p-v6 が color 付きのリストを入れた');
set local role postgres;
update public.user_agreements set agreed_privacy_version = 6 where user_id = 'p-v6';
set local role authenticated;
select public.zz_claims('p-v6');
select is((select pin_open from public.pin_settings_state()), false, 'U-7: 前提: 番号 6 に戻した p-v6 は門が閉じている');
-- 2.3.0 の list-deps.ts(commit 548fb3e)の読み: select id, name, icon, created_at
select is(
  (select array_agg(name || ':' || coalesce(icon, '-') order by name) from (select id, name, icon, created_at from public.lists) t),
  array['c-old:🍜', 'l-v6:-'], 'U-7: 2.3.0 の読み(id, name, icon, created_at)が、color の付いた行でも通る');
select lives_ok(
  $$insert into public.lists (user_id, name, icon) values ('p-v6', 'c-2', '🍣')$$,
  'U-7: 2.3.0 の書き(insert (user_id, name, icon))が、color を名指さなければ通る');
select lives_ok(
  $$update public.lists set name = 'c-old2' where id = 'f1000000-0000-0000-0000-000000000020'$$,
  'U-7: 2.3.0 の update(name だけ)が、color の付いた行でも通る');
select lives_ok(
  $$update public.lists set icon = '🍙' where id = 'f1000000-0000-0000-0000-000000000020'$$,
  'U-7: 2.3.0 の update(icon だけ)が、color の付いた行でも通る');
set local role postgres;
select is(
  (select name || ':' || icon || ':' || color from public.lists where id = 'f1000000-0000-0000-0000-000000000020'),
  'c-old2:🍙:#3F8F5F', 'U-7: 名前・アイコンの更新の後も color はそのまま残る');

-- ===== U-8: 退会 =====
insert into public.profiles (id, username) values ('p-wd1', 'wd1'), ('p-wd2', 'wd2');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at) values ('p-wd1', 3, 6, now()), ('p-wd2', 3, 7, now());
insert into public.pin_settings (user_id, list_mode) values ('p-wd1', 'color'), ('p-wd2', 'color');
set local role authenticated;
select public.zz_claims('p-wd1');
select is(public.begin_withdrawal(), 'marked', 'U-8: 門が閉じている番号 6 の人が退会の印を打てる');
select lives_ok($$select public.finish_withdrawal()$$, 'U-8: finish_withdrawal が通る');
set local role postgres;
select is((select count(*)::int from public.pin_settings where user_id = 'p-wd1'), 0, 'U-8: finish_withdrawal で pin_settings の行が消える(cascade は policy を通らない)');
delete from public.profiles where id = 'p-wd2';
select is((select count(*)::int from public.pin_settings where user_id = 'p-wd2'), 0, 'U-8: profiles の行を消すと pin_settings の行が消える');

-- ===== U-9: 失効したログイン(session_ok が偽) =====
set local role authenticated;
select public.zz_claims('p-v7', interval '30 days 1 hour');
select throws_ok($$select * from public.pin_settings_state()$$, 'P0001', 'not authenticated', 'U-9: 失効したログインの pin_settings_state は not authenticated');
select is((select count(*)::int from public.pin_settings), 0, 'U-9: 失効したログインは番号 7 でも pin_settings が 0 行');
select throws_ok($$insert into public.pin_settings (user_id) values ('p-v7')$$, '42501', null, 'U-9: 失効したログインは書けない');
set local role anon;
select throws_ok($$select 1 from public.pin_settings$$, '42501', null, 'U-9: anon は pin_settings を読めない');
select throws_ok($$select private.pin_color_ok()$$, '42501', null, 'U-9: anon は pin_color_ok を呼べない');
select throws_ok($$select * from public.pin_settings_state()$$, '42501', null, 'U-9: anon は pin_settings_state を呼べない');
set local role postgres;

-- ===== U-10: 適用の境目 =====
update private.legal_revisions set effective_at = now() + interval '1 second' where doc = 'privacy' and version = 7;
set local role authenticated;
select public.zz_claims('p-v7');
select is(private.pin_color_ok(), false, 'U-10: effective_at が now() の 1 秒後なら偽');
set local role postgres;
update private.legal_revisions set effective_at = now() where doc = 'privacy' and version = 7;
set local role authenticated;
select is(private.pin_color_ok(), true, 'U-10: effective_at が now() ちょうどなら真(effective_at <= now())');
set local role postgres;
update private.legal_revisions set effective_at = now() - interval '1 hour' where doc = 'privacy' and version = 7;
-- 番号 7 を後から付けた人は、その時から開く
update public.user_agreements set agreed_privacy_version = 7 where user_id = 'p-v6';
set local role authenticated;
select public.zz_claims('p-v6');
select is(private.pin_color_ok(), true, 'U-10: 6 の人が 7 に同意すると、その時から真');
select is(
  (select pin_open::text || ':' || want_to_go_color || ':' || list_mode from public.pin_settings_state()),
  'true:#3F8F5F:color', 'U-10: 同意した人は、持っていた設定が見える(消えていない)');
set local role postgres;

select * from finish();
rollback;

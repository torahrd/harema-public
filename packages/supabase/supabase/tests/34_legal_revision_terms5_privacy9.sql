-- legal-revision-terms5-privacy9: 43 本目の migration(20270101000002)が足す 2 行(規約 5・ポリシー 9)の本物の行と、その行で門・入口・お知らせが一緒に開くこと・
-- 取り込みの門が開かないこと・今までの機能の門が閉じないこと。門の中身(人ごとの真偽・書き込み)は 33 が仮の行で見る。
-- 本物の適用の日時の前後どちらで走らせても同じになるよう、V-1 の日時の件のほかは、行の適用の日時だけを now() からの相対に動かしてから見る(28 の形)。
-- 日付を直す時は、下の \set の 2 つだけを直す(migration・legal-versions.ts・docs の最終改定日・news.ts と一緒に)。
\set revised_on '2026-12-31'
\set effective_at '2026-12-30 15:00:00+00'
begin;
select plan(34);

-- 後の改定(規約 6 以上・ポリシー 10 以上)の行は消して、43 本目までの行で見る。
delete from private.legal_revisions where (doc = 'terms' and version >= 6) or (doc = 'privacy' and version >= 10);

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

-- ===== V-1: 本物の行 =====
create temp view zz_new as select * from private.legal_revisions where (doc = 'terms' and version = 5) or (doc = 'privacy' and version = 9);
select is((select array_agg(doc || version order by doc) from zz_new), array['privacy9', 'terms5'], 'V-1: (terms, 5)・(privacy, 9) の行が 1 行ずつ');
select is((select array_agg(distinct revised_on) from zz_new), array[date :'revised_on'], 'V-1: 最終改定日は 2 行とも同じ');
select is((select array_agg(distinct effective_at) from zz_new), array[timestamptz :'effective_at'], 'V-1: 適用の日時は 2 行とも同じ(shared の LEGAL_REVISIONS と同じ瞬間)');
select is((select bool_and((effective_at at time zone 'Asia/Tokyo') = revised_on::timestamp) from zz_new), true, 'V-1: 適用は、最終改定日の日本標準時の午前 0 時');
select is((select bool_and(notice and not builtin_text) from zz_new), true, 'V-1: 2 行とも notice 真・builtin_text 偽(旧いクライアントに文を出させない)');
select is((select count(distinct (notice_ja, notice_en)::text)::int from zz_new), 1, 'V-1: 2 行の文(notice_ja・notice_en)が等しい');
select is(
  (select bool_and(array_length(notice_ja, 1) = 1 and array_length(notice_en, 1) = 1 and notice_ja[1] like '%{date}%' and notice_en[1] like '%{date}%') from zz_new),
  true, 'V-1: お知らせの文は日本語・英語とも 1 段落(日付の文だけ)で {date} を持つ');
select is((select count(*)::int from private.legal_revisions), 14, 'V-1: 一覧は 14 行(規約 1〜5・ポリシー 1〜9)');

-- ===== V-2: 適用の日時の前後(番号 (4,8) の人)=====
create function public.zz_effective(p_at timestamptz) returns void language sql
as $f$ update private.legal_revisions set effective_at = p_at where (doc = 'terms' and version = 5) or (doc = 'privacy' and version = 9) $f$;
update private.legal_revisions set effective_at = now() - interval '2 hours' where not ((doc = 'terms' and version = 5) or (doc = 'privacy' and version = 9)) and effective_at > now() - interval '2 hours';
insert into public.profiles (id, username) select 'tw-' || c, 'tw' || c from unnest(array['a', 'b', 'nine', 'ten']) c;
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at)
values ('tw-a', 4, 8, now()), ('tw-b', 4, 8, now()), ('tw-nine', 5, 9, now()), ('tw-ten', 5, 10, now());
-- その人のログインで見た: 同意が今か / お知らせが出るか / 番号の無い店の門 / 入口 / 取り込みの門(t か f)
create function public.zz_state(p_sub text) returns text language plpgsql
as $f$
begin
  perform public.zz_claims(p_sub);
  return (select concat_ws('/', s.agreed, s.notice_due, private.share_shops_ok(), public.shared_lists_shops_open(), i.import_open)
            from public.agreement_state() s, public.place_import_state() i);
end $f$;
grant execute on function public.zz_state(text) to public;

select public.zz_effective(now() + interval '1 second');
set local role authenticated;
select is(public.zz_state('tw-a'), 't/f/f/f/f', 'V-2: 適用の 1 秒前: お知らせは出ず、門も入口も閉じている');
select is(public.zz_state('tw-nine'), 't/f/f/f/f', 'V-2: 適用の 1 秒前: 番号 (5,9) の人にも門は閉じている');
set local role postgres;
select public.zz_effective(now());
set local role authenticated;
select is(public.zz_state('tw-a'), 'f/t/f/t/f', 'V-2: 適用の時刻ちょうど: お知らせが出て、入口が開く。門は同意するまで閉じている');
select is(public.zz_state('tw-nine'), 't/f/t/t/f', 'V-2: 適用の時刻ちょうど: 同意した人の門が開く。取り込みの門はポリシー 9 では開かない');

-- ===== V-3: 今までの機能の門は、この 2 行で閉じない(同意の前も、規約 4・ポリシー 8 の同意で使える)=====
select public.zz_claims('tw-a');
select is(
  concat_ws('/', private.lists_ok(), private.share_ok(), private.share_search_ok(), private.pin_color_ok(), private.shop_fields_ok(), public.shared_lists_open(), public.shared_lists_search_open()),
  't/t/t/t/t/t/t', 'V-3: 同意の前も、リスト・一時リスト・保存していない店・ピンの色・店の名前などの門と入口が真');
select is(
  (select s.notice_doc || s.notice_version || '|' || s.notice_effective_on || '|' || s.notice_ja[1] from public.agreement_state() s),
  'privacy9|' || to_char(now() at time zone 'Asia/Tokyo', 'YYYY.MM.DD') || '|利用規約とプライバシーポリシーを、{date} に改定しました。',
  'V-3: お知らせは (privacy, 9) の行の文と、適用の日(日本標準時)');

-- ===== V-4: 同意の後 =====
select is(public.agree_current(), 'recorded', 'V-4: agree_current は recorded');
select is(public.zz_state('tw-a'), 't/f/t/t/f', 'V-4: 同意の直後に門が開き、お知らせは 2 回出ない。取り込みの門は閉じたまま');
select is((select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'tw-a'), '5,9', 'V-4: 記録される番号は (5,9)');
select public.zz_claims('tw-b');
select is(public.record_agreement(), 'recorded', 'V-4: 旧い record_agreement は recorded');
select is((select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'tw-b'), '5,9', 'V-4: 旧い record_agreement も (5,9) を書く');

-- ===== V-5: 取り込みの門(43 本目が番号 10 に置き直した)=====
set local role postgres;
select is(
  (select p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') || '|' || (select count(*) from aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a where a.grantee <> p.proowner)
     from pg_proc p where p.oid = 'private.place_import_ok()'::regprocedure),
  'true|search_path=""|0', 'V-5: place_import_ok は SECURITY DEFINER・search_path が空・EXECUTE は誰にも無い');
set local role authenticated;
select is(split_part(public.zz_state('tw-ten'), '/', 5), 'f', 'V-5: (privacy, 10) の行が無い間は、番号 10 の人にも取り込みは閉じている');
set local role postgres;
insert into private.legal_revisions (doc, version, revised_on, effective_at, notice, builtin_text, notice_ja, notice_en)
values ('privacy', 10, current_date, now(), true, false, array['仮'], array['tmp']);
set local role authenticated;
select is(split_part(public.zz_state('tw-nine'), '/', 5), 'f', 'V-5: (privacy, 10) が適用済みでも、番号 9 の人の取り込みは閉じている');
select is(split_part(public.zz_state('tw-ten'), '/', 5), 't', 'V-5: (privacy, 10) が適用済みで、番号 10 の人には開く');
select is(split_part(public.zz_state('tw-nine'), '/', 3), 't', 'V-5: 次の改定の行が入っても、番号 (5,9) の人の一時リストの門は閉じない');
set local role postgres;
delete from private.legal_revisions where doc = 'privacy' and version = 10;

-- ===== V-6: 登録の途中で番号が空の人は、改定の前の番号で登録される(見せていない改定に同意した人にならない)=====
insert into private.pending_registrations (sub, claimed_at) values ('tw-ref', null), ('tw-pend', null), ('tw-claimed', now());
insert into private.pending_registrations (sub, agreed_terms_version, agreed_privacy_version, version_agreed_at) values ('tw-num', 3, 7, now() - interval '3 hours');
select public.zz_effective(now() - interval '1 hour');
set local role authenticated;
select public.zz_claims('tw-ref');
select public.complete_onboarding('twref');
set local role postgres;
select is((select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'tw-ref'), '5,9', 'V-6: 比べ: update を流さないと、番号の空の人は (5,9) で登録される');
-- 43 本目の migration が 2 行を足す直前に流す文と同じ物(migration を直す時は、ここも一緒に直す)
update private.pending_registrations p
   set agreed_terms_version = 4, agreed_privacy_version = 8, version_agreed_at = p.created_at
 where p.agreed_terms_version is null and p.claimed_at is null;
select is((select num_nulls(agreed_terms_version, agreed_privacy_version, version_agreed_at) from private.pending_registrations where sub = 'tw-claimed'), 3, 'V-6: 削除中の印の在る行には番号が入らない');
select is((select agreed_terms_version || ',' || agreed_privacy_version from private.pending_registrations where sub = 'tw-num'), '3,7', 'V-6: 既に番号の在る行は変わらない');
set local role authenticated;
select public.zz_claims('tw-pend');
select public.complete_onboarding('twpend');
select is(public.zz_state('tw-pend'), 'f/t/f/t/f', 'V-6: 番号の空だった人は、登録の後にお知らせが出て、門は閉じている');
set local role postgres;
select is((select agreed_terms_version || ',' || agreed_privacy_version from public.user_agreements where user_id = 'tw-pend'), '4,8', 'V-6: 番号の空だった人は (4,8) で登録される');

-- ===== V-7: 当てた瞬間(適用の日時は過ぎている)に、門・入口・お知らせが一緒に開く =====
create temp table zz_keep on commit drop as select * from zz_new;
insert into public.profiles (id, username) values ('tw-c', 'twc');
insert into public.user_agreements (user_id, agreed_terms_version, agreed_privacy_version, version_agreed_at) values ('tw-c', 4, 8, now());
delete from private.legal_revisions where (doc = 'terms' and version = 5) or (doc = 'privacy' and version = 9);
set local role authenticated;
select is(public.zz_state('tw-c'), 't/f/f/f/f', 'V-7: 2 行が無い間(42 本目だけの DB)は、お知らせも入口も出ない');
select is(public.zz_state('tw-nine'), 't/f/f/f/f', 'V-7: 2 行が無い間は、番号 (5,9) の人にも門が閉じている');
select is(public.agree_current(), 'already', 'V-7: 2 行が無い間の同意は、改定の番号を書かない');
set local role postgres;
insert into private.legal_revisions select * from zz_keep;
set local role authenticated;
select is(public.zz_state('tw-c'), 'f/t/f/t/f', 'V-7: 2 行を足した瞬間に、お知らせと入口が出る');
select is(public.zz_state('tw-nine'), 't/f/t/t/f', 'V-7: 2 行を足した瞬間に、同意した人の門が開く');

select * from finish();
rollback;

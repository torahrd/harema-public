-- shared-list-unsaved-places: 一時リストに「保存していない店」(saved_places に入れない店)を入れられるようにする(32 本目)。
--
-- 何を(harema#418・計画 /mnt/project-files/harema/temp-list-unsaved/PLAN.md の改訂 3 の §2):
--   1. public.shared_list_places に place_id(places を指す)を足し、既存の行を saved_places.place_id で埋めて not null にする。
--      saved_place_id は null を許す(参照と on delete cascade は残す = 保存した店を消すと、保存した店から入れた行だけがリストから外れる)。
--      一意は (shared_list_id, place_id) に替える(今の (shared_list_id, saved_place_id) の一意は、saved_places の (user_id, place_id) の一意と
--      持ち主の一致から、新しい一意に含まれて重なるので同じ migration で外す)。
--   2. BEFORE INSERT のトリガー private.shared_list_places_before_insert():
--      保存した店から入れる行は place_id を保存した店の place_id で上書きし(違う店を指す行を作れない)、同じリストに同じ place_id の行が
--      既にあれば行を飛ばす(iOS 2.2.0 が、保存していない店として入っている店を「リストに入れる」で入れた時、文全体が 23505 で落ちて
--      一緒に選んだ他の店も入らなくなるのを防ぐ)。保存していない店の行の重なりは飛ばさず 23505。
--   3. 保存していない店の行の insert は、policy(shared_list_places_insert_own)の枝で private.share_search_ok()(本人の同意が規約 3 以上・
--      ポリシー 6 以上で、その 2 行が適用済み)が真の時だけ通す。持ち主の条件は枝の外に置く(他人のリストには書けない)。
--   4. 門 2 つ: private.share_search_ok()(本人の同意を見る・適用の日時を見る)・public.shared_lists_search_open()(入口。本人の同意は見ない・
--      session_ok と 2 行の在否と適用の日時だけ)。改定の行(規約 3・ポリシー 6)はこの migration に入れない(別の単位の 33 本目)。
--      行が無い間は 2 つとも偽(fail-closed)で、この単位で足す入口は出ない。
--   5. public.agreement_state() を作り直し、戻りの末尾に notice_doc・notice_version(お知らせに選んだ改定の行の doc・version)を足す。
--   6. create_shared_list・shared_list_view・5 引数の shared_list_vote・import_shared_list を置き換える(同じ引数・同じ戻り)。
--      店のつなぎは shared_list_places.place_id → places(保存していない店の行は saved_places を通らない)。
--   7. private.purge_stale_place_coordinates() の、行ごと消す 2 つの文に「一時リストが指す店は消さない」条件を足す。
--   8. computed relationship public.saved_places(public.shared_list_places): iOS 2.2.0 の詳細の読み(saved_places(memo, places(google_place_id)))が、
--      保存していない店の行(saved_place_id が null)で失敗してリストが開けなくなるのを防ぐ。保存していない店の行には、place_id 入りの作った 1 行を返す。
--
-- 29 本目の注(20261215000001_shared_lists.sql の「agreement_state() は置き換えない(iOS 2.1.x の戻りの形を変えない)」)との関係:
--   変えるのは戻りの末尾に列を足すことだけで、今の列の名・型・意味は変えない。PostgREST は足した列を鍵として返すだけで、
--   読む側の parseAgreementState は z.object で知らない鍵を捨てる(2.1.1 の組んだ commit で確かめた。2.1.0 の commit は未確認)。
--
-- SECURITY DEFINER は search_path を空に固定し、public・anon・authenticated・service_role の execute を revoke してから必要な役にだけ grant する。
-- 公開済みの migration は書き換えない(新規 1 本)。

-- =============================
-- 1. 表(shared_list_places)
-- =============================
alter table public.shared_list_places
  add column place_id uuid references public.places(id) on delete cascade;

-- 既存の行(全て保存した店から入れた行)を、保存した店の place_id で埋める。
update public.shared_list_places slp
   set place_id = sp.place_id
  from public.saved_places sp
 where sp.id = slp.saved_place_id;

alter table public.shared_list_places alter column place_id set not null;
alter table public.shared_list_places alter column saved_place_id drop not null;

create index idx_shared_list_places_place on public.shared_list_places (place_id);

alter table public.shared_list_places
  add constraint shared_list_places_shared_list_id_place_id_key unique (shared_list_id, place_id);
alter table public.shared_list_places
  drop constraint shared_list_places_shared_list_id_saved_place_id_key;

-- =============================
-- 2. BEFORE INSERT のトリガー
-- =============================
-- SECURITY INVOKER(既定)・search_path は空・execute は誰にも付けない(トリガーの発火時に EXECUTE は再検査されない)。
-- 保存した店(saved_place_id が非 null)の行: place_id を保存した店の place_id で上書きする(呼ぶ側の値は捨てる)。
--   呼んだ人の RLS で保存した店が見えない(他人の店・無い店)時は上書きせず、policy(保存した店の持ち主の確かめ)か外部キーが止める。
--   同じリストに同じ place_id の行が既に在れば NULL を返して行を飛ばす(保存していない店として入っている店を、保存した店として入れ直す時)。
-- 保存していない店(saved_place_id が null)の行: 何もしない(place_id は呼ぶ側の値。重なりは一意で 23505)。
create function private.shared_list_places_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $f$
declare
  v_place uuid;
begin
  if new.saved_place_id is not null then
    select sp.place_id into v_place from public.saved_places sp where sp.id = new.saved_place_id;
    if v_place is not null then
      new.place_id := v_place;
    end if;
    if new.place_id is not null
       and exists (
         select 1 from public.shared_list_places x
          where x.shared_list_id = new.shared_list_id and x.place_id = new.place_id
       ) then
      return null;
    end if;
  end if;
  return new;
end
$f$;
revoke all on function private.shared_list_places_before_insert() from public, anon, authenticated, service_role;
create trigger trg_shared_list_places_before_insert before insert on public.shared_list_places
  for each row execute function private.shared_list_places_before_insert();

-- =============================
-- 3. 門 2 つ(share_search_ok・shared_lists_search_open)と insert の policy
-- =============================
-- 引数なし・本人は JWT の sub から決める。真になるのは、本人の user_agreements が規約 3 以上かつポリシー 6 以上で、
-- legal_revisions に (terms, 3)・(privacy, 6) の行が在り、両方の effective_at <= now() のときだけ(lists_ok() の型)。
-- 行が無い・適用の前・user_agreements の行が無いは偽(fail-closed)。
create function private.share_search_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_agreements a
     where a.user_id = (select auth.jwt() ->> 'sub')
       and coalesce(a.agreed_terms_version, 0) >= 3
       and coalesce(a.agreed_privacy_version, 0) >= 6
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'terms' and r.version = 3 and r.effective_at <= now()
       )
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'privacy' and r.version = 6 and r.effective_at <= now()
       )
  )
$$;
revoke all on function private.share_search_ok() from public, anon, authenticated, service_role;
grant execute on function private.share_search_ok() to authenticated;

-- 保存していない店の入口(web と iPhone が、この単位で足す入口を出すかを決める)。session_ok かつ、(terms, 3)・(privacy, 6) の行が在り、
-- 両方の effective_at <= now() のときだけ真。本人の同意は見ない(shared_lists_open と同じ前例。同意は入れる時・作る時にお知らせで取る)。
-- 適用の日時ちょうどに開く(デプロイも再起動も要らない)。
create function public.shared_lists_search_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.session_ok()
     and exists (select 1 from private.legal_revisions r where r.doc = 'terms' and r.version = 3 and r.effective_at <= now())
     and exists (select 1 from private.legal_revisions r where r.doc = 'privacy' and r.version = 6 and r.effective_at <= now())
$$;
revoke all on function public.shared_lists_search_open() from public, anon, authenticated, service_role;
grant execute on function public.shared_lists_search_open() to authenticated;

-- insert の policy の置き換え。持ち主の条件は or の外に置く(他人のリストには、どちらの枝でも書けない)。
--   保存した店の枝: 本人の保存した店(今のまま)。
--   保存していない店の枝(saved_place_id が null): private.share_search_ok() が真の時だけ。
-- 門(shared_list_places_gate・share_ok)は変えず、AND で合わさる。
alter policy "shared_list_places_insert_own" on public.shared_list_places
  with check (
    (select private.session_ok())
    and exists (
      select 1 from public.shared_lists l
      where l.id = shared_list_places.shared_list_id and l.user_id = (select auth.jwt() ->> 'sub')
    )
    and (
      (
        shared_list_places.saved_place_id is not null
        and exists (
          select 1 from public.saved_places s
          where s.id = shared_list_places.saved_place_id and s.user_id = (select auth.jwt() ->> 'sub')
        )
      )
      or (
        shared_list_places.saved_place_id is null
        and (select private.share_search_ok())
      )
    )
  );

-- =============================
-- 4. agreement_state()(戻りの末尾に notice_doc・notice_version を足す)
-- =============================
-- drop して作り直す(戻りの列を足すため)。今の列(agreed・notice_due・notice_effective_on・notice_ja・notice_en・lists_open)の名・型・意味・順は
-- そのまま。notice_doc・notice_version は notice_due が真の時に選んだ改定の行(v_latest)の doc・version(偽なら null)。
-- 本体・権限(authenticated だけ)は 20261125000001 のまま。
drop function public.agreement_state();
create function public.agreement_state()
returns table (
  agreed boolean,
  notice_due boolean,
  notice_effective_on text,
  notice_ja text[],
  notice_en text[],
  lists_open boolean,
  notice_doc text,
  notice_version integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub text;
  v_terms integer;
  v_privacy integer;
  v_row public.user_agreements;
  v_pending private.pending_registrations;
  v_latest private.legal_revisions;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';

  select pg_catalog.max(r.version) into v_terms
    from private.legal_revisions r where r.doc = 'terms' and r.effective_at <= now();
  select pg_catalog.max(r.version) into v_privacy
    from private.legal_revisions r where r.doc = 'privacy' and r.effective_at <= now();

  notice_effective_on := null;
  notice_ja := null;
  notice_en := null;
  notice_doc := null;
  notice_version := null;

  select * into v_row from public.user_agreements a where a.user_id = v_sub;
  if found then
    agreed := v_terms is not null and v_privacy is not null
      and coalesce(v_row.agreed_terms_version, 0) >= v_terms
      and coalesce(v_row.agreed_privacy_version, 0) >= v_privacy;
    select * into v_latest
      from private.legal_revisions r
     where r.effective_at <= now()
       and r.notice
       and r.version > coalesce(
             case r.doc when 'terms' then v_row.agreed_terms_version else v_row.agreed_privacy_version end, 0)
     order by r.effective_at desc, r.version desc
     limit 1;
    notice_due := found;
    if notice_due then
      notice_effective_on := pg_catalog.to_char(v_latest.effective_at at time zone 'Asia/Tokyo', 'YYYY.MM.DD');
      notice_ja := v_latest.notice_ja;
      notice_en := v_latest.notice_en;
      notice_doc := v_latest.doc;
      notice_version := v_latest.version;
    end if;
    lists_open := private.lists_ok();
    return next;
    return;
  end if;

  -- 登録の前: 同意前の行の番号で agreed を決める。お知らせも、リストも開かない。
  select * into v_pending from private.pending_registrations p where p.sub = v_sub;
  agreed := found
    and v_terms is not null and v_privacy is not null
    and coalesce(v_pending.agreed_terms_version, 0) >= v_terms
    and coalesce(v_pending.agreed_privacy_version, 0) >= v_privacy;
  notice_due := false;
  lists_open := false;
  return next;
end;
$$;
revoke all on function public.agreement_state() from public, anon, authenticated, service_role;
grant execute on function public.agreement_state() to authenticated;

-- =============================
-- 5. 置き換える関数(同じ引数・同じ戻り)
-- =============================
-- create_shared_list: p_items の要素は {saved_place_id, memo}(保存した店)か {place_id, memo}(保存していない店)のどちらか 1 つ
-- (両方・どちらも無い・object でない要素は 22023 invalid items)。位置は配列の順(0 から)。保存していない店の行の insert は、
-- policy の枝で private.share_search_ok() が偽なら 42501。最初に private.agree_share_terms() を呼ぶのは今のまま。
create or replace function public.create_shared_list(p_name text, p_days integer, p_items jsonb)
returns table (id uuid, token text, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_sub text;
  v_id uuid;
  v_token text;
  v_expires timestamptz;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'invalid days' using errcode = '22023';
  end if;
  if p_items is null
     or pg_catalog.jsonb_typeof(p_items) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_items) not between 1 and 20
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_items) e where pg_catalog.jsonb_typeof(e) is distinct from 'object')
     or exists (
       select 1 from pg_catalog.jsonb_array_elements(p_items) e
        where ((e ->> 'saved_place_id') is not null) = ((e ->> 'place_id') is not null)
     ) then
    raise exception 'invalid items' using errcode = '22023';
  end if;

  perform private.agree_share_terms();

  insert into public.shared_lists (user_id, name, expires_at)
  values (v_sub, p_name, pg_catalog.now() + pg_catalog.make_interval(days => p_days))
  returning shared_lists.id, shared_lists.token, shared_lists.expires_at into v_id, v_token, v_expires;

  insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id, memo)
  select v_id, (e.ord - 1)::smallint, (e.item ->> 'saved_place_id')::uuid, (e.item ->> 'place_id')::uuid, e.item ->> 'memo'
    from pg_catalog.jsonb_array_elements(p_items) with ordinality as e(item, ord);

  return query select v_id, v_token, v_expires;
end;
$$;

-- shared_list_view: 店のつなぎを slp.place_id → places にする。出典(source_url・source_title)は保存した店の行だけ(saved_places を left join。
-- 保存していない店は出典なし)。返す列・並び・条件は 29 本目のまま。
create or replace function public.shared_list_view(p_token text)
returns table (
  list_name text,
  expires_at timestamptz,
  "position" smallint,
  google_place_id text,
  source_url text,
  source_title text,
  memo text,
  votes integer,
  voters text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.name, s.expires_at, slp.position, pl.google_place_id, u.url,
         case when u.url is not null then sp.source_title end,
         slp.memo,
         case when slp.position is not null then vt.n end,
         case when slp.position is not null then vt.names end
    from public.shared_lists s
    left join public.shared_list_places slp on slp.shared_list_id = s.id
    left join public.saved_places sp on sp.id = slp.saved_place_id
    left join public.places pl on pl.id = slp.place_id
    cross join lateral (
      select case when sp.source_text ~ '^https?://\S+$' then sp.source_text end as url
    ) u
    left join lateral (
      select pg_catalog.count(*)::integer as n,
             coalesce(pg_catalog.array_agg(v.nickname order by v.voted_at, v.nickname_key), '{}'::text[]) as names
        from public.shared_list_votes v
       where v.shared_list_id = slp.shared_list_id and v.position = slp.position
    ) vt on true
   where p_token ~ '^[0-9a-f]{64}$'
     and s.token = p_token
     and s.expires_at > now()
     and not exists (select 1 from private.withdrawal_marks w where w.sub = s.user_id)
   order by slp.position
$$;

-- 5 引数の shared_list_vote: 位置の店の google_place_id を slp.place_id → places で引く(保存していない店も照らせる)。
-- それ以外は 31 本目のまま(照らしの for key share・token の確かめ・退会の印・ニックネームの正規化・advisory lock・100 人の上限)。
create or replace function public.shared_list_vote(
  p_token text,
  p_nickname text,
  p_action text,
  p_position smallint,
  p_google_place_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_list uuid;
  v_nick text;
  v_key text;
  v_cur smallint;
  v_has boolean;
  v_gpid text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'shared_list_unavailable' using errcode = 'P0002';
  end if;
  select s.id into v_list
    from public.shared_lists s
   where s.token = p_token and s.expires_at > pg_catalog.now()
     and not exists (select 1 from private.withdrawal_marks w where w.sub = s.user_id);
  if v_list is null then
    raise exception 'shared_list_unavailable' using errcode = 'P0002';
  end if;

  v_nick := pg_catalog.btrim(normalize(coalesce(p_nickname, ''), NFKC));
  if pg_catalog.char_length(v_nick) not between 1 and 15
     or v_nick ~ '[\u0001-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]' then
    raise exception 'invalid_nickname' using errcode = '22023';
  end if;
  if p_action is null or p_action not in ('cast', 'change', 'cancel') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  v_key := lower(v_nick collate "C");

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('shared_list_votes:' || v_list::text, 0));

  select v.position into v_cur
    from public.shared_list_votes v
   where v.shared_list_id = v_list and v.nickname_key = v_key;
  v_has := found;

  if p_action = 'cancel' then
    if not v_has then
      return 'missing';
    end if;
    delete from public.shared_list_votes v where v.shared_list_id = v_list and v.nickname_key = v_key;
    return 'cancelled';
  end if;

  if p_action = 'cast' then
    select pl.google_place_id into v_gpid
      from public.shared_list_places slp
      join public.places pl on pl.id = slp.place_id
     where slp.shared_list_id = v_list and slp.position = p_position
       for key share of slp;
    if not found then
      return 'no_place';
    end if;
    if v_gpid is distinct from p_google_place_id then
      return 'place_changed';
    end if;
    if v_has then
      return 'taken';
    end if;
    if (select pg_catalog.count(*) from public.shared_list_votes v where v.shared_list_id = v_list) >= 100 then
      raise exception 'shared_list_vote_limit' using errcode = '54000', detail = 'max=100';
    end if;
    insert into public.shared_list_votes (shared_list_id, nickname, position)
    values (v_list, v_nick, p_position);
    return 'cast';
  end if;

  -- change
  if not v_has then
    return 'missing';
  end if;
  select pl.google_place_id into v_gpid
    from public.shared_list_places slp
    join public.places pl on pl.id = slp.place_id
   where slp.shared_list_id = v_list and slp.position = p_position
     for key share of slp;
  if not found then
    return 'no_place';
  end if;
  if v_gpid is distinct from p_google_place_id then
    return 'place_changed';
  end if;
  if v_cur = p_position then
    return 'unchanged';
  end if;
  update public.shared_list_votes v
     set position = p_position, voted_at = pg_catalog.now()
   where v.shared_list_id = v_list and v.nickname_key = v_key;
  return 'changed';
end;
$$;

-- import_shared_list: 店は slp.place_id から。出典は保存した店の行だけ(saved_places を left join。保存していない店は出典なし)。
-- 既にある行は変えない(on conflict do nothing)・メモは写さない・Google を呼ばない・places に触れないのは 29 本目のまま。
create or replace function public.import_shared_list(p_token text)
returns table (added integer, already integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub text;
  v_list uuid;
  v_total integer;
  v_added integer;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';
  if not exists (select 1 from public.profiles p where p.id = v_sub) then
    raise exception 'profile not found';
  end if;

  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'shared_list_unavailable' using errcode = 'P0002';
  end if;
  select s.id into v_list
    from public.shared_lists s
   where s.token = p_token and s.expires_at > now()
     and not exists (select 1 from private.withdrawal_marks w where w.sub = s.user_id);
  if v_list is null then
    raise exception 'shared_list_unavailable' using errcode = 'P0002';
  end if;

  select pg_catalog.count(*) into v_total
    from public.shared_list_places slp where slp.shared_list_id = v_list;

  with ins as (
    insert into public.saved_places (user_id, place_id, status, source_text, source_title)
    select v_sub, slp.place_id, 'want_to_go'::public.saved_place_status,
           u.url,
           case when u.url is not null then sp.source_title end
      from public.shared_list_places slp
      left join public.saved_places sp on sp.id = slp.saved_place_id
      cross join lateral (
        select case when sp.source_text ~ '^https?://\S+$' then sp.source_text end as url
      ) u
     where slp.shared_list_id = v_list
    on conflict (user_id, place_id) do nothing
    returning 1
  )
  select pg_catalog.count(*) into v_added from ins;

  added := v_added;
  already := v_total - v_added;
  return next;
end;
$$;

-- purge_stale_place_coordinates: 行ごと消す 2 つの文(候補を取る文と、取った後の確かめ直しの削除の文)の両方に、
-- 一時リストが指す店(shared_list_places.place_id)は消さない条件を足す(今の saved_places の条件と同じ形)。
-- 29 日で行が消えると、cascade で一時リストから店が黙って外れる。確かめ直しの文にも入れないと、候補を取った後に入った行が消える。
-- 座標を null にする文は今のまま。
create or replace function private.purge_stale_place_coordinates()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- 誰も保存しておらず、一時リストにも入っていない古い行は行ごと消す。保存・一時リストへの追加と競合しない形(20261103000001 の冒頭の説明)。
  loop
    select p.id into v_id
      from public.places p
     where p.cached_at < now() - interval '29 days'
       and not exists (select 1 from public.saved_places s where s.place_id = p.id)
       and not exists (select 1 from public.shared_list_places slp where slp.place_id = p.id)
     limit 1
       for update of p skip locked;
    exit when not found;

    delete from public.places p
     where p.id = v_id
       and not exists (select 1 from public.saved_places s where s.place_id = p.id)
       and not exists (select 1 from public.shared_list_places slp where slp.place_id = p.id);
  end loop;

  -- 保存または一時リストで使われている行は行を残し、座標だけ null にする(cached_at はそのまま)。
  update public.places
     set latitude = null, longitude = null
   where cached_at < now() - interval '29 days'
     and latitude is not null;
end;
$$;

-- =============================
-- 6. computed relationship(保存した店の読み)
-- =============================
-- PostgREST は、表の行を引数に取り、行の型を返す関数を、その表からの関係(computed relationship)として使う(v10 以上)。
-- 名前 saved_places の関係は、shared_list_places.saved_place_id の外部キーが作る関係と同じ名前で、自動で見つけた関係を上書きする。
-- 保存した店の行(saved_place_id が非 null)は本物の行(呼んだ人の RLS が効く)。保存していない店の行は、作った 1 行(id・status・memo・出典・時刻は null・
-- place_id は行の place_id・user_id は本人の sub)。保存した店の行の中身は変えない。
-- SECURITY INVOKER・本体に session_ok・authenticated だけが execute。saved_places に列が足されたら、この関数も置き換える(戻りの型が表の型のため)。
create function public.saved_places(public.shared_list_places)
returns setof public.saved_places
language sql
stable
rows 1
set search_path = ''
as $$
  select s.*
    from public.saved_places s
   where private.session_ok()
     and $1.saved_place_id is not null
     and s.id = $1.saved_place_id
  union all
  select null::uuid, (select auth.jwt() ->> 'sub'), $1.place_id, null::public.saved_place_status,
         null::text, null::text, null::text, null::timestamptz, null::timestamptz
   where private.session_ok()
     and $1.saved_place_id is null
$$;
revoke all on function public.saved_places(public.shared_list_places) from public, anon, authenticated, service_role;
grant execute on function public.saved_places(public.shared_list_places) to authenticated;

-- =============================
-- 7. コメント
-- =============================
comment on column public.shared_list_places.place_id is '店(places)。保存した店から入れた行はトリガーが保存した店の place_id で上書きする。保存していない店の行は呼ぶ側の値。on delete cascade(places の行が消えると一時リストから外れる。purge は一時リストが指す店を消さない)';
comment on column public.shared_list_places.saved_place_id is '保存した店(saved_places)から入れた行だけ非 null。保存していない店は null。on delete cascade(保存した店を消すと、保存した店から入れた行だけがリストから外れる)';
comment on table public.shared_list_places is '共有のリストに入れた店。保存した店(saved_place_id が非 null)と保存していない店(null)があり、どちらも place_id で places を指す。position 0〜19 が順と 20 店の上限。持ち主は shared_lists から決まる。UPDATE できるのは列 memo だけ(位置と店は変えられない)';
comment on function private.shared_list_places_before_insert() is
  '保存した店から入れる行の place_id を保存した店の place_id で上書きし、同じリストに同じ place_id の行が既に在れば行を飛ばす(NULL を返す)。保存していない店の行は何もしない(重なりは一意で 23505)。SECURITY INVOKER・誰にも execute を付けない';
comment on policy "shared_list_places_insert_own" on public.shared_list_places is '一時リストの店の insert。持ち主のリストにだけ。保存した店は本人の保存した店だけ。保存していない店(saved_place_id が null)は private.share_search_ok() が真の時だけ';
comment on function private.share_search_ok() is
  '保存していない店を一時リストに入れてよい本人か。本人(JWT の sub)の user_agreements が規約 3 以上・ポリシー 6 以上で、legal_revisions に (terms, 3)・(privacy, 6) の行が在り両方の effective_at <= now() のときだけ真。行が無い・適用の前・user_agreements の行が無いは偽。shared_list_places の insert の policy(保存していない店の枝)が使う。EXECUTE は authenticated のみ';
comment on function public.shared_lists_search_open() is
  '保存していない店を一時リストに入れる入口を出してよいか(session_ok かつ legal_revisions に (terms, 3)・(privacy, 6) の行が在り両方の effective_at <= now())。本人の同意は見ない。有効なログインでなければ false(拒否の例外にしない)。EXECUTE は authenticated のみ';
comment on function public.agreement_state() is
  '同意の状態を必ず 1 行で返す。agreed と notice_due は current_agreement と同じ決め方(builtin_text を問わず全ての notice の改定を数える)。notice_due が真のとき、notice_effective_on(適用の日の日本標準時の暦日 YYYY.MM.DD)・notice_ja・notice_en・notice_doc・notice_version は、本人の番号より大きい適用済みの notice の改定のうち effective_at が最も後の行(同じなら番号の大きい行)の物(偽なら null)。notice_doc・notice_version は 32 本目で末尾に足した列(今の列の名・型・意味・順は変えていない。29 本目の注「置き換えない」の守る物は同じ)。lists_open は private.lists_ok()。登録の前の人・どちらの行も無い人は notice_due・lists_open とも偽。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';
comment on function public.create_shared_list(text, integer, jsonb) is
  '一時リストを 1 回の呼び出し(1 つのトランザクション)で作る(SECURITY INVOKER。最初に private.agree_share_terms() で規約 2・ポリシー 5 への同意を記録する。RLS・門・CHECK・上限 2 個がそのまま効く)。p_items は {saved_place_id, memo}(保存した店)か {place_id, memo}(保存していない店。規約 3・ポリシー 6 の同意が要り、無ければ 42501)の配列(1〜20 個。両方・どちらも無い・形の違いは 22023)・p_days は 1〜90。戻り id・token・expires_at。EXECUTE は authenticated のみ';
comment on function public.shared_list_view(text) is
  'ログインなしで一時リストを読む(anon だけが実行できる)。形が違う・行が無い・期限が過ぎた・退会の印がある値は 0 行(理由を区別しない)。返す列は list_name・expires_at・position・google_place_id・source_url・source_title・memo(このリスト専用のメモ)・votes(店ごとの票の数)・voters(その店の投票者のニックネームを投票した順に並べた配列)の 9 つだけ。照合の値と時刻は返さない。店が 0 の時は店の列が null の 1 行。店は place_id から引き、保存していない店の行は出典なし';
comment on function public.shared_list_vote(text, text, text, smallint, text) is
  '一時リストの投票・変更・取り消し(ログインなし・anon だけ)。cast と change は、位置の店(place_id → places)の google_place_id と p_google_place_id を照らし、違えば書かず place_changed(位置の店が無ければ no_place)。cancel は位置と店の印を見ない。戻り: cast・changed・unchanged・cancelled・taken・missing・no_place・place_changed。上限は 54000 shared_list_vote_limit。4 引数の shared_list_vote は照らしをしない(今の web 用)';
comment on function public.import_shared_list(text) is
  'ログインした人が共有のリストの店を自分の保存(want_to_go)にまとめて入れる(保存した店・保存していない店とも place_id から)。Google を呼ばず places に触れない。既にある行は変えない。出典は保存した店の行の URL の形の物とその題だけ写す。戻り added・already。無効なリンクは P0002 shared_list_unavailable。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';
comment on function private.purge_stale_place_coordinates is
  'places の 29 日の消去。誰も保存しておらず一時リストにも入っていない cached_at 29 日超の行を行ごと削除し(候補の文と確かめ直しの文の両方に条件)、保存または一時リストで使われている行は座標を null にする。pg_cron が毎時実行する';
comment on function public.saved_places(public.shared_list_places) is
  'PostgREST の computed relationship(shared_list_places → saved_places・to-one)。保存した店の行は本物の保存した店の行(RLS が効く)。保存していない店の行は、place_id が行の place_id・user_id が本人の sub・ほかは null の作った 1 行(iOS 2.2.0 の詳細の読みが失敗しないため)。SECURITY INVOKER・session_ok が偽なら 0 行。EXECUTE は authenticated のみ';

notify pgrst, 'reload schema';

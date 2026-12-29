-- saved-shop-fields: 店の名前・ジャンル・場所を本人の行に持つ列と、同意の門・1 回で済む保存の関数(38 本目。harema#454)。
--
-- 何を:
--   1. public.saved_places に 7 列(shop_id・shop_name・genre・area・shop_latitude・shop_longitude・google_checked_at)を足し、place_id を null 可にする
--      (Google と結べていない店も保存できるように)。place_id と shop_name のどちらかは必ず在る。店名などは共有の places に足さない(本人の行を消せば消える)。
--   2. 同意の門: private.shop_fields_agreed(p_user_id)(番号と適用の日時を書く唯一の所)・private.shop_fields_ok()(本人)・public.shop_fields_open()(画面が読む口)。
--      改定の行が無い間(この migration だけを当てた間)・適用の前・番号が足りない人は偽(fail-closed)。改定の行はこの migration に入れない。
--   3. 門の当て方: insert は restrictive policy、update は「変えた列」だけを見る trigger。
--      update を policy にしない理由: with check は行の全体を見るので、名前の入った行は、門が閉じると状態やメモの変更まで止まる。
--   4. public.save_memo_shop(...): 保存とリストへの追加を 1 つのトランザクションで行う(SECURITY INVOKER。RLS・CHECK・門・リストの門がそのまま効く)。
--   5. computed relationship public.saved_places(shared_list_places) の作った 1 行に、足した列の null を足す(足さないと列の数が合わず、iOS の一時リストが開けない)。
--   6. public.claim_place_refresh_batch の対象から「places の座標が無く、保存している全員が自分の座標を持つ店」だけを外す(1 日の枠を使わない)。
--   7. place_id の無い行の数の上限(1 人ごと。3 の節の終わり): trigger 2 つ(insert と、place_id を null にする update)。
-- 今の web・iPhone のアプリに効かない理由: 足した列に値を書かない insert / update / delete は、門が閉じていても今までどおり通る。今ある行の列は null のまま。
-- SECURITY DEFINER は search_path を空に固定し、public・anon・authenticated・service_role の execute を revoke してから、要る物だけ grant する。
-- 公開済みの migration は書き換えない(新規 1 本)。

-- =============================
-- 1. 列・CHECK・一意
-- =============================
alter table public.saved_places alter column place_id drop not null;
alter table public.saved_places
  add column shop_id bigint
    constraint saved_places_shop_id_check check (shop_id between 1 and 9007199254740991),
  add column shop_name text
    constraint saved_places_shop_name_check check (char_length(shop_name) between 1 and 100),
  add column genre text
    constraint saved_places_genre_check check (char_length(genre) between 1 and 20),
  add column area text
    constraint saved_places_area_check check (char_length(area) between 1 and 40),
  add column shop_latitude numeric(10,7)
    constraint saved_places_shop_latitude_check check (shop_latitude between -90 and 90),
  add column shop_longitude numeric(10,7)
    constraint saved_places_shop_longitude_check check (shop_longitude between -180 and 180),
  add column google_checked_at timestamptz,
  add constraint saved_places_place_or_name_check check (place_id is not null or shop_name is not null),
  add constraint saved_places_shop_coords_check check (
    (shop_latitude is null) = (shop_longitude is null)
    and (shop_latitude is null or shop_id is not null)
  );

-- 同じ店データの店を、1 人が 2 行持たない(番号の無い行は数えない)。
create unique index saved_places_user_shop_key on public.saved_places (user_id, shop_id) where shop_id is not null;

comment on column public.saved_places.place_id is
  'places.id。Google の店と結べていない店(店データの店・書いた文字のままの店)は null。null の時は shop_name が必ず在る';
comment on column public.saved_places.shop_id is
  '店データの番号(任意)。1 人の中で重ならない。JS の数で誤差の出ない範囲。店データの表への外部キーは付けない';
comment on column public.saved_places.shop_name is '店の名前(任意、1〜100 文字)。店データの名前か、本人が書いた字。Google の店名は入れない';
comment on column public.saved_places.genre is 'ジャンル(任意、1〜20 文字)。店データの値か、本人が書いた字';
comment on column public.saved_places.area is '場所の名(任意、1〜40 文字)。店データの値か、本人が書いた字';
comment on column public.saved_places.shop_latitude is '店データの緯度(任意)。shop_id が在る行だけ。Google の座標は入れない';
comment on column public.saved_places.shop_longitude is '店データの経度(任意)。shop_id が在る行だけ。Google の座標は入れない';
comment on column public.saved_places.google_checked_at is
  'Google の店と結ぼうとして、結べなかった時刻(任意)。30 日以内なら引き直さない(候補の 1 日の上限は全員で共用のため)';

-- =============================
-- 2. 同意の門
-- =============================
-- 番号と適用の日時は、この関数の本体だけに書く。改定の番号が替わる時は、この関数だけを新しい migration で置き直す。
-- 利用者の ID を引数で受けるので、誰にも EXECUTE を付けない(SECURITY DEFINER の関数の中から呼ぶ)。
create function private.shop_fields_agreed(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_agreements a
     where a.user_id = p_user_id
       and coalesce(a.agreed_terms_version, 0) >= 5
       and coalesce(a.agreed_privacy_version, 0) >= 9
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'terms' and r.version = 5 and r.effective_at <= now()
       )
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'privacy' and r.version = 9 and r.effective_at <= now()
       )
  )
$$;
revoke all on function private.shop_fields_agreed(text) from public, anon, authenticated, service_role;
comment on function private.shop_fields_agreed(text) is
  '店の名前・ジャンル・場所などの保存を説明した改定に、その人が同意しているか。改定の行が無い・適用の前・番号が足りない・同意の行が無い時は偽。改定の番号を書く所はここだけ。EXECUTE は誰にも付けない';

create function private.shop_fields_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.shop_fields_agreed((select auth.jwt() ->> 'sub'))
$$;
revoke all on function private.shop_fields_ok() from public, anon, authenticated, service_role;
grant execute on function private.shop_fields_ok() to authenticated;
comment on function private.shop_fields_ok() is
  '本人(JWT の sub)で private.shop_fields_agreed を見る。saved_places の門(policy と trigger)と save_memo_shop が使う。ログインの有効さは見ない(session_ok と一緒に使う)';

create function public.shop_fields_open()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.session_ok() and private.shop_fields_ok()
$$;
revoke all on function public.shop_fields_open() from public, anon, authenticated, service_role;
grant execute on function public.shop_fields_open() to authenticated;
comment on function public.shop_fields_open() is
  '店の名前・ジャンル・場所などを保存できる人か(画面が読む口)。無効なログインは例外にせず偽。EXECUTE は authenticated のみ';

-- =============================
-- 3. 門の当て方(insert は policy・update は trigger)
-- =============================
create policy "saved_places_shop_insert_gate"
  on public.saved_places
  as restrictive
  for insert
  to authenticated
  with check (
    (select private.session_ok())
    and (
      (
        place_id is not null
        and num_nonnulls(shop_id, shop_name, genre, area, shop_latitude, shop_longitude, google_checked_at) = 0
      )
      or (select private.shop_fields_ok())
    )
  );

-- update は policy で見ない(with check は行の全体を見るので、名前の入った行の状態やメモの変更まで止まりうる)。
-- 変えた列だけを trigger で見る。値を消す(null にする)のは、門が閉じていても通す(place_id だけは、消すと新しい形の行になるので止める)。
-- current_user で見る: 利用者の要求だけを止める(持ち主の権限の関数と migration は、呼ぶ側が門を見る)。
create function private.saved_places_shop_gate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and (
          (new.place_id is null and old.place_id is not null)
       or (new.shop_id is not null and new.shop_id is distinct from old.shop_id)
       or (new.shop_name is not null and new.shop_name is distinct from old.shop_name)
       or (new.genre is not null and new.genre is distinct from old.genre)
       or (new.area is not null and new.area is distinct from old.area)
       or (new.shop_latitude is not null and new.shop_latitude is distinct from old.shop_latitude)
       or (new.shop_longitude is not null and new.shop_longitude is distinct from old.shop_longitude)
       or (new.google_checked_at is not null and new.google_checked_at is distinct from old.google_checked_at)
     )
     and not private.shop_fields_ok() then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.saved_places_shop_gate() from public, anon, authenticated, service_role;
comment on function private.saved_places_shop_gate() is
  'saved_places の update の門。同意が足りない人が、店の名前などの列を新しい値に変える時と、place_id を null にする時だけ consent_required(42501)で止める。状態・メモ・出典の変更と、列を空にする事は通す';

create trigger trg_saved_places_shop_gate
  before update on public.saved_places
  for each row
  execute function private.saved_places_shop_gate();

-- place_id の無い行は一意で数が限られないので、1 人の数を止める(在る行は places の数までなので数えない)。
create function private.enforce_saved_shop_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('saved_shops:' || new.user_id, 0));
  if (select pg_catalog.count(*) from public.saved_places s where s.user_id = new.user_id and s.place_id is null) >= 2000 then
    raise exception 'saved_shop_limit_exceeded' using errcode = '54000', detail = 'max=2000';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_saved_shop_limit() from public, anon, authenticated, service_role;
create trigger trg_saved_places_shop_limit_insert
  before insert on public.saved_places
  for each row when (new.place_id is null)
  execute function private.enforce_saved_shop_limit();
create trigger trg_saved_places_shop_limit_update
  before update on public.saved_places
  for each row when (new.place_id is null and old.place_id is not null)
  execute function private.enforce_saved_shop_limit();

-- =============================
-- 4. 保存とリストへの追加(public.save_memo_shop)
-- =============================
-- 1 回の呼び出し = 1 つのトランザクション。途中の誤りは全部戻る(保存だけ残ってリストに入らない、を作らない)。
-- 門を見るのは、足した列に入れる値が在る時と、place_id が無い時だけ。Google の候補を名前なしで保存する形と、在る店にリストだけを足す形は、
--   同意していない人でも通る。
-- p_id: 書く行ごとに画面が作る uuid(null 可)。新しい行の id になる。同じ id の本人の行が在れば、前の送信が済んでいたとみて exists を返す
--   (返事だけが届かずもう一度送った時に、書いた文字のままの店が 2 行にならない)。
-- 前から在る店(place_id か shop_id が同じ): メモ・出典・題のどれかを渡された時は何も書かず already_saved(書いた字を黙って捨てないため)。
--   ほかは exists で、名前・ジャンル・場所・座標の null だけを埋める(埋める物が無ければ update しない = updated_at を動かさない)。状態は変えない。
-- 書いた文字のままの店(place_id も shop_id も無い)は、名前で探さず新しい行にする(名前だけで同じ店と決めると、別の店をまとめてしまう)。
-- 2 周する理由: 同時の 2 回で insert が当たった時(on conflict do nothing で 0 行)に、もう一度探して在る行を返すため。
-- エラー: 有効なログインでなければ not authenticated・同意が足りない時は consent_required(42501)・番号と place_id の両方とリスト 4 個以上は 22023・
--   他人のリストと無いリストは 42501(RLS)・字数などは 23514・渡した id が他人の行なら save_memo_shop conflict。
create function public.save_memo_shop(
  p_id uuid,
  p_place_id uuid,
  p_shop_id bigint,
  p_shop_name text,
  p_genre text,
  p_area text,
  p_shop_latitude numeric,
  p_shop_longitude numeric,
  p_status public.saved_place_status,
  p_memo text,
  p_source_text text,
  p_source_title text,
  p_list_ids uuid[]
)
returns table (saved_place_id uuid, outcome text)
language plpgsql
set search_path = ''
as $$
declare
  v_sub text;
  v_id uuid;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';

  if (p_place_id is null
      or num_nonnulls(p_shop_id, p_shop_name, p_genre, p_area, p_shop_latitude, p_shop_longitude) > 0)
     and not private.shop_fields_ok() then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  if p_place_id is not null and p_shop_id is not null then
    raise exception 'invalid shop' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(coalesce(p_list_ids, '{}')) > 3 then
    raise exception 'invalid lists' using errcode = '22023';
  end if;

  for i in 1..2 loop
    if p_id is not null then
      select s.id into v_id from public.saved_places s where s.id = p_id and s.user_id = v_sub;
      if v_id is not null then
        outcome := 'exists';
        exit;
      end if;
    end if;
    if p_place_id is not null or p_shop_id is not null then
      select s.id into v_id
        from public.saved_places s
       where s.user_id = v_sub and (s.place_id = p_place_id or s.shop_id = p_shop_id)
         for update;
    end if;
    exit when v_id is not null;

    insert into public.saved_places (
      id, user_id, place_id, shop_id, shop_name, genre, area, shop_latitude, shop_longitude,
      status, memo, source_text, source_title
    )
    values (
      coalesce(p_id, pg_catalog.gen_random_uuid()), v_sub, p_place_id, p_shop_id, p_shop_name, p_genre, p_area,
      p_shop_latitude, p_shop_longitude, p_status, p_memo, p_source_text, p_source_title
    )
    on conflict do nothing
    returning id into v_id;
    if v_id is not null then
      outcome := 'created';
      exit;
    end if;
  end loop;
  if v_id is null then
    raise exception 'save_memo_shop conflict';
  end if;
  saved_place_id := v_id;

  if outcome is null then
    if p_memo is not null or p_source_text is not null or p_source_title is not null then
      outcome := 'already_saved';
      return next;
      return;
    end if;
    update public.saved_places s
       set shop_name = coalesce(s.shop_name, p_shop_name),
           genre = coalesce(s.genre, p_genre),
           area = coalesce(s.area, p_area),
           shop_latitude = coalesce(s.shop_latitude, p_shop_latitude),
           shop_longitude = coalesce(s.shop_longitude, p_shop_longitude)
     where s.id = v_id
       and s.user_id = v_sub
       and (
            (s.shop_name is null and p_shop_name is not null)
         or (s.genre is null and p_genre is not null)
         or (s.area is null and p_area is not null)
         or (s.shop_latitude is null and p_shop_latitude is not null)
       );
    outcome := 'exists';
  end if;

  insert into public.list_places (list_id, saved_place_id)
  select distinct u.id, v_id
    from pg_catalog.unnest(coalesce(p_list_ids, '{}')) as u(id)
  on conflict do nothing;
  return next;
end;
$$;
revoke all on function public.save_memo_shop(
  uuid, uuid, bigint, text, text, text, numeric, numeric, public.saved_place_status, text, text, text, uuid[]
) from public, anon, authenticated, service_role;
grant execute on function public.save_memo_shop(
  uuid, uuid, bigint, text, text, text, numeric, numeric, public.saved_place_status, text, text, text, uuid[]
) to authenticated;
comment on function public.save_memo_shop(
  uuid, uuid, bigint, text, text, text, numeric, numeric, public.saved_place_status, text, text, text, uuid[]
) is
  '店の保存とリストへの追加を 1 つのトランザクションで行う。戻りは必ず 1 行(saved_places.id と、created = 新しい行・exists = 前から在る行〔空いている項目を埋め、リストに足した〕・already_saved = 前から在る行にメモか出典を渡した〔何も書いていない〕)。SECURITY INVOKER。EXECUTE は authenticated のみ';

-- =============================
-- 5. computed relationship の作った 1 行に、足した列を足す(本体の決まりは 20261216000001 のまま)
-- =============================
create or replace function public.saved_places(public.shared_list_places)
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
         null::text, null::text, null::text, null::timestamptz, null::timestamptz,
         null::bigint, null::text, null::text, null::text, null::numeric, null::numeric, null::timestamptz
   where private.session_ok()
     and $1.saved_place_id is null
$$;

-- =============================
-- 6. 定期の取り直しの対象(本体は 20261103000001 のまま。変えるのは exists の条件だけ)
-- =============================
-- places の座標が在る店は今までどおり取り直す(出回っている iPhone の地図は places の座標だけを読む)。
-- 座標の無い店は、自分の座標(shop_latitude)を持たない人が 1 人でも保存している時だけ取り直す。
create or replace function public.claim_place_refresh_batch(p_limit integer)
returns table (google_place_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 265 then
    raise exception 'invalid p_limit';
  end if;

  insert into private.place_refresh_runs (run_day)
  values ((now() at time zone 'utc')::date)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return;
  end if;

  -- 座標の残る行(22〜28 日目)を先に、座標の消えた行は残りの枠で。その中は無作為(古い順にしない)。
  return query
    select p.google_place_id
      from public.places p
     where p.cached_at < now() - interval '22 days'
       and exists (
         select 1 from public.saved_places s
          where s.place_id = p.id
            and (p.latitude is not null or s.shop_latitude is null)
       )
     order by (p.latitude is null), random()
     limit p_limit;
end;
$$;
comment on function public.claim_place_refresh_batch is
  '定期の取り直しの対象(保存されていて cached_at が 22 日より前の places の google_place_id。座標が無く、保存している全員が自分の座標を持つ店は除く)を、UTC の 1 日に 1 回だけ最大 p_limit 件返す。service_role(サーバ)だけが呼べる。利用者の ID は返さない';

notify pgrst, 'reload schema';

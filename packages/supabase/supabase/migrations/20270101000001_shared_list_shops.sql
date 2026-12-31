-- shared-list-shops: 一時リストに、店の名前・ジャンル・場所と、Google の番号の無い店を入れられるようにする(42 本目。harema#509)。
--
-- 何を(計画 共有フォルダ harema/share-view-look/PLAN.md の 3 章):
--   1. public.shared_list_places の place_id を null 可にし、id(投票の照らし用)と、保存していない店の 6 列(shop_id・shop_name・genre・area・
--      shop_latitude・shop_longitude)を足す。保存した店の名前などは写さず、読む時に saved_places の本人の値を引く(直した・消した後に古い字を見せない)。
--   2. 同意の門: private.share_shops_agreed(p_user_id)・private.share_shops_ok()(本人)・public.shared_lists_shops_open()(入口)。
--      規約 5・ポリシー 9 の改定の行はこの migration に入れない(43 本目)。行が無い間は 3 つとも偽(fail-closed)。
--   3. BEFORE INSERT の trigger と insert の policy を置き直す(重なりは両方向で飛ばす・店データの値は DB が引く・番号の無い店は門の後だけ)。
--   4. create_shared_list(要素の形を 4 つに広げる)・shared_list_view(戻りの末尾に 6 列。drop して作り直す)・
--      shared_list_vote_row(行の id で照らす投票。新しい)・import_shared_list(名前などと番号の無い店も写す)。
--   5. computed relationship public.places(public.shared_list_places): iPhone 3.0.0 以前の詳細の読み(places(google_place_id))が、
--      番号の無い店の行で失敗して一時リストが開けなくなるのを防ぐ。
-- この migration だけを当てた間は、門が全員に閉じ、今の web・iPhone のアプリの動きは変わらない(公開の順は、この migration → web → 43 本目)。
-- 契約: Google から取った名前・住所・営業時間は、どの列にも入れない。DB は字の出どころを判定できないので、入れる道を作らない事で守る。
-- SECURITY DEFINER は search_path を空に固定し、public・anon・authenticated・service_role の execute を revoke してから、要る役にだけ grant する。
-- 公開済みの migration は書き換えない(新規 1 本)。

-- =============================
-- 1. 列・CHECK・一意(shared_list_places)
-- =============================
-- 字数と範囲は saved_places(38 本目)と同じ。拒む字(制御・ゼロ幅・方向制御)は shared_lists.name(29 本目)と同じ集合:
-- Data API から直に入れられると、ログインなしの人の画面の字の並びが崩れる。
alter table public.shared_list_places alter column place_id drop not null;
alter table public.shared_list_places
  add column id uuid not null default gen_random_uuid(),
  add column shop_id bigint
    constraint shared_list_places_shop_id_check check (shop_id between 1 and 9007199254740991),
  add column shop_name text
    constraint shared_list_places_shop_name_check check (char_length(shop_name) between 1 and 100),
  add column genre text
    constraint shared_list_places_genre_check check (char_length(genre) between 1 and 20),
  add column area text
    constraint shared_list_places_area_check check (char_length(area) between 1 and 40),
  add column shop_latitude numeric(10,7)
    constraint shared_list_places_shop_latitude_check check (shop_latitude between -90 and 90),
  add column shop_longitude numeric(10,7)
    constraint shared_list_places_shop_longitude_check check (shop_longitude between -180 and 180),
  add constraint shared_list_places_id_key unique (id),
  add constraint shared_list_places_text_check check (
    coalesce(shop_name, '') || coalesce(genre, '') || coalesce(area, '') !~ '[\u0001-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]'
  ),
  add constraint shared_list_places_shop_check check (saved_place_id is not null or place_id is not null or shop_name is not null),
  add constraint shared_list_places_saved_check check (
    saved_place_id is null or num_nonnulls(shop_id, shop_name, genre, area, shop_latitude, shop_longitude) = 0
  ),
  add constraint shared_list_places_shop_coords_check check (
    (shop_latitude is null) = (shop_longitude is null)
    and (shop_latitude is null or shop_id is not null)
  ),
  add constraint shared_list_places_one_number_check check (place_id is null or shop_id is null);

create unique index shared_list_places_saved_key on public.shared_list_places (shared_list_id, saved_place_id) where saved_place_id is not null;
create unique index shared_list_places_shop_key on public.shared_list_places (shared_list_id, shop_id) where shop_id is not null;

comment on table public.shared_list_places is
  '共有のリストに入れた店。保存した店(saved_place_id が非 null)と保存していない店(null)がある。保存した店の名前・ジャンル・場所は写さず saved_places から読む。保存していない店は、Google の番号(place_id)・店データの番号(shop_id)・書いた字(shop_name)のどれかを持つ。position 0〜19 が順と 20 店の上限。持ち主は shared_lists から決まる。UPDATE できるのは列 memo だけ';
comment on column public.shared_list_places.id is '行の識別子。ログインなしの投票(shared_list_vote_row)が、画面で選んだ店と同じ行かを照らすためだけに使う';
comment on column public.shared_list_places.place_id is
  '店(places)。Google の番号の無い店は null。保存した店から入れた行はトリガーが保存した店の place_id で上書きする(保存した店に後から番号が付いた時は null のままなので、読む時は coalesce(place_id, saved_places.place_id))。on delete cascade';
comment on column public.shared_list_places.shop_id is '保存していない店の、店データの番号。在る行の名前・ジャンル・場所・座標はトリガーが get_shop の値で上書きする。保存した店の行と place_id の在る行は null';
comment on column public.shared_list_places.shop_name is '保存していない店の名前(1〜100 文字)。shop_id が在れば店データの名前、無ければ本人が書いた字。Google の店名は入れない';
comment on column public.shared_list_places.genre is '保存していない店のジャンル(任意、1〜20 文字)。店データの値か、本人が書いた字。Google の値は入れない';
comment on column public.shared_list_places.area is '保存していない店の場所の名(任意、1〜40 文字)。店データの値か、本人が書いた字。Google の住所は入れない';
comment on column public.shared_list_places.shop_latitude is '店データの緯度(任意)。shop_id が在る行だけ。Google の座標は入れない';
comment on column public.shared_list_places.shop_longitude is '店データの経度(任意)。shop_id が在る行だけ。Google の座標は入れない';

-- =============================
-- 2. 同意の門
-- =============================
-- 本人の同意と適用の日時の両方を見る(同意の記録だけでは開かない)。番号は「以上」で見る(次の改定の行を足しても閉じない)。
-- 利用者の ID を引数で受けるので、誰にも EXECUTE を付けない(他人の同意の有無を引けないように。SECURITY DEFINER の関数の中から呼ぶ)。
create function private.share_shops_agreed(p_user_id text)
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
revoke all on function private.share_shops_agreed(text) from public, anon, authenticated, service_role;
comment on function private.share_shops_agreed(text) is
  '一時リストで店の名前などを人に見せる改定(規約 5・ポリシー 9)に、その人が同意しているか。改定の行が無い・適用の前・番号が足りない・同意の行が無い時は偽。EXECUTE は誰にも付けない';

create function private.share_shops_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.share_shops_agreed((select auth.jwt() ->> 'sub'))
$$;
revoke all on function private.share_shops_ok() from public, anon, authenticated, service_role;
grant execute on function private.share_shops_ok() to authenticated;
comment on function private.share_shops_ok() is
  '本人(JWT の sub)で private.share_shops_agreed を見る。shared_list_places の insert の policy(番号の無い店と、名前などを持つ行)が使う。ログインの有効さは見ない(session_ok と一緒に使う)。EXECUTE は authenticated のみ';

-- 入口(web と iPhone が、番号の無い店を選べるようにするかを決める)。本人の同意は見ない(shared_lists_search_open と同じ型。同意はお知らせで取る)。
create function public.shared_lists_shops_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.session_ok()
     and exists (select 1 from private.legal_revisions r where r.doc = 'terms' and r.version = 5 and r.effective_at <= now())
     and exists (select 1 from private.legal_revisions r where r.doc = 'privacy' and r.version = 9 and r.effective_at <= now())
$$;
revoke all on function public.shared_lists_shops_open() from public, anon, authenticated, service_role;
grant execute on function public.shared_lists_shops_open() to authenticated;
comment on function public.shared_lists_shops_open() is
  'Google の番号の無い店を一時リストに入れる入口を出してよいか(session_ok かつ legal_revisions に (terms, 5)・(privacy, 9) の行が在り両方の effective_at <= now())。本人の同意は見ない。有効なログインでなければ false(拒否の例外にしない)。EXECUTE は authenticated のみ';

-- =============================
-- 3. BEFORE INSERT の trigger と insert の policy
-- =============================
-- 保存した店の行: place_id を保存した店の値にする(null も。呼ぶ側の値は捨てる)。呼んだ人の RLS で見えない店(他人の店・無い店)は触らず、policy か外部キーが止める。
-- 店データの行(shop_id): 名前・ジャンル・場所・座標を get_shop の値で上書きする(呼ぶ側の字は信じない)。無い番号は 22023 shop_not_found。
-- 同じ店が既に在れば、保存した店・保存していない店のどちらの行でも NULL を返して飛ばす(一緒に入れる他の店まで落とさない)。
--   番号と shop_id は、入れる行も在る行も、保存した店の行なら保存した店の今の値で比べる(行を入れた後に番号の付いた店を見落とすと、同じ店が 2 行になり票が割れる)。
create or replace function private.shared_list_places_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $f$
declare
  v_place uuid;
  v_shop bigint;
begin
  if new.saved_place_id is not null then
    select sp.place_id, sp.shop_id into v_place, v_shop from public.saved_places sp where sp.id = new.saved_place_id;
    if found then
      new.place_id := v_place;
    end if;
  elsif new.shop_id is not null then
    select g.shop_name, g.genre, g.area, g.latitude, g.longitude
      into new.shop_name, new.genre, new.area, new.shop_latitude, new.shop_longitude
      from public.get_shop(new.shop_id) g;
    if not found then
      raise exception 'shop_not_found' using errcode = '22023';
    end if;
    v_shop := new.shop_id;
  end if;

  if exists (
    select 1
      from public.shared_list_places x
      left join public.saved_places xs on xs.id = x.saved_place_id
     where x.shared_list_id = new.shared_list_id
       and (
            x.saved_place_id = new.saved_place_id
         or coalesce(x.place_id, xs.place_id) = new.place_id
         or coalesce(x.shop_id, xs.shop_id) = v_shop
       )
  ) then
    return null;
  end if;
  return new;
end
$f$;
comment on function private.shared_list_places_before_insert() is
  '保存した店から入れる行の place_id を保存した店の値(null も)で上書きし、店データの番号の行の名前・ジャンル・場所・座標を get_shop の値で上書きする(無い番号は 22023 shop_not_found)。同じ保存した店・同じ Google の番号・同じ店データの番号の行が既に在れば行を飛ばす(NULL を返す)。SECURITY INVOKER・誰にも execute を付けない';

-- 持ち主の条件は or の外に置く(他人のリストには、どの枝でも書けない)。門(shared_list_places_gate・share_ok)は変えず、AND で合わさる。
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
        and (shared_list_places.place_id is not null or (select private.share_shops_ok()))
      )
      or (
        shared_list_places.saved_place_id is null
        and shared_list_places.place_id is not null
        and (select private.share_search_ok())
        and (
          num_nonnulls(shared_list_places.shop_name, shared_list_places.genre, shared_list_places.area) = 0
          or (select private.share_shops_ok())
        )
      )
      or (
        shared_list_places.saved_place_id is null
        and shared_list_places.place_id is null
        and (select private.share_shops_ok())
      )
    )
  );
comment on policy "shared_list_places_insert_own" on public.shared_list_places is
  '一時リストの店の insert。持ち主のリストにだけ。保存した店は本人の物だけで、Google の番号が無ければ private.share_shops_ok() も要る。保存していない店は、番号が在れば private.share_search_ok()(名前などを持つなら share_shops_ok() も)、番号が無ければ private.share_shops_ok() が真の時だけ';

-- =============================
-- 4. 作る(create_shared_list)
-- =============================
-- p_items の要素は、次の 4 つの形のどれか。どれにも memo(文字列か null)を付けてよい。値が null の鍵は無いのと同じに見る。知らない鍵は 22023。
--   {saved_place_id}・{place_id[, shop_name, area]}(shop_name・area は本人が書いた字だけ)・{shop_id}(店データの番号。数か数字の文字列)・{shop_name[, area]}
-- SECURITY INVOKER のまま(RLS・CHECK・trigger・上限 2 個がそのまま効く)。同じ店を 2 回渡すと、後の行は trigger が飛ばす。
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
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_items) e where pg_catalog.jsonb_typeof(e) is distinct from 'object') then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  if exists (
    select 1
      from pg_catalog.jsonb_array_elements(p_items) e
      cross join lateral (
        select num_nonnulls(e ->> 'saved_place_id', e ->> 'place_id', e ->> 'shop_id') as numbers,
               num_nonnulls(e ->> 'shop_name', e ->> 'area') as texts
      ) n
     where e - array['saved_place_id', 'place_id', 'shop_id', 'shop_name', 'area', 'memo'] <> '{}'::jsonb
        or n.numbers > 1
        or (n.numbers = 0 and (e ->> 'shop_name') is null)
        or (n.texts > 0 and ((e ->> 'saved_place_id') is not null or (e ->> 'shop_id') is not null))
        or (e ->> 'shop_id') !~ '^[0-9]{1,16}$'
        or pg_catalog.jsonb_typeof(e -> 'shop_name') not in ('string', 'null')
        or pg_catalog.jsonb_typeof(e -> 'area') not in ('string', 'null')
  ) then
    raise exception 'invalid items' using errcode = '22023';
  end if;

  perform private.agree_share_terms();

  insert into public.shared_lists (user_id, name, expires_at)
  values (v_sub, p_name, pg_catalog.now() + pg_catalog.make_interval(days => p_days))
  returning shared_lists.id, shared_lists.token, shared_lists.expires_at into v_id, v_token, v_expires;

  insert into public.shared_list_places (shared_list_id, position, saved_place_id, place_id, shop_id, shop_name, area, memo)
  select v_id, (e.ord - 1)::smallint, (e.item ->> 'saved_place_id')::uuid, (e.item ->> 'place_id')::uuid, (e.item ->> 'shop_id')::bigint,
         e.item ->> 'shop_name', e.item ->> 'area', e.item ->> 'memo'
    from pg_catalog.jsonb_array_elements(p_items) with ordinality as e(item, ord);

  return query select v_id, v_token, v_expires;
end;
$$;
comment on function public.create_shared_list(text, integer, jsonb) is
  '一時リストを 1 回の呼び出し(1 つのトランザクション)で作る(SECURITY INVOKER。最初に private.agree_share_terms() で規約 2・ポリシー 5 への同意を記録する。RLS・門・CHECK・上限 2 個がそのまま効く)。p_items(1〜20 個)の要素は {saved_place_id}・{place_id[, shop_name, area]}・{shop_id}・{shop_name[, area]} のどれかに memo を付けた形(ほかの形と知らない鍵は 22023 invalid items・無い shop_id は 22023 shop_not_found・同意が足りなければ 42501)。Google から取った名前は渡さない。p_days は 1〜90。戻り id・token・expires_at。EXECUTE は authenticated のみ';

-- =============================
-- 5. ログインなしの読み(shared_list_view)
-- =============================
-- 人に見せられない字(shared_lists.name の CHECK と同じ集合)を含む値を null にする。saved_places の側には字の条件が無いので、人に見せる・写す前に通す。
create function private.visible_shop_text(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_text !~ '[\u0001-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]' then p_text end
$$;
revoke all on function private.visible_shop_text(text) from public, anon, authenticated, service_role;
comment on function private.visible_shop_text(text) is
  '制御・ゼロ幅・方向制御の字を含む値を null にする(shared_list_places の CHECK と同じ集合)。shared_list_view と import_shared_list が使う。EXECUTE は誰にも付けない';

-- 戻りの末尾に 6 列を足すので drop して作り直す。今の 9 列の名・型・意味・順は変えない。
--   row_id: 行の識別子(投票の shared_list_vote_row に渡す)。
--   shop_name・genre・area: 持ち主が private.share_shops_agreed の時だけ。保存した店は saved_places の今の値、保存していない店は行の値。
--   shop_latitude・shop_longitude: 同じ条件で、Google の番号の無い店だけ(店データの座標)。
--   google_place_id: 保存した店に後から番号が付いた時も返す(coalesce)。
-- user_id・状態・保存した店のメモ・shop_id・saved_place_id は返さない。
drop function public.shared_list_view(text);
create function public.shared_list_view(p_token text)
returns table (
  list_name text,
  expires_at timestamptz,
  "position" smallint,
  google_place_id text,
  source_url text,
  source_title text,
  memo text,
  votes integer,
  voters text[],
  row_id uuid,
  shop_name text,
  genre text,
  area text,
  shop_latitude double precision,
  shop_longitude double precision
)
language sql
stable
security definer
set search_path = ''
as $$
  with l as materialized (
    select s.id, s.name, s.expires_at, private.share_shops_agreed(s.user_id) as agreed
      from public.shared_lists s
     where p_token ~ '^[0-9a-f]{64}$'
       and s.token = p_token
       and s.expires_at > now()
       and not exists (select 1 from private.withdrawal_marks w where w.sub = s.user_id)
  )
  select l.name, l.expires_at, slp.position, pl.google_place_id, u.url,
         case when u.url is not null then sp.source_title end,
         slp.memo,
         case when slp.position is not null then vt.n end,
         case when slp.position is not null then vt.names end,
         slp.id,
         case when l.agreed then private.visible_shop_text(coalesce(slp.shop_name, sp.shop_name)) end,
         case when l.agreed then private.visible_shop_text(coalesce(slp.genre, sp.genre)) end,
         case when l.agreed then private.visible_shop_text(coalesce(slp.area, sp.area)) end,
         case when l.agreed and pl.id is null then coalesce(slp.shop_latitude, sp.shop_latitude)::double precision end,
         case when l.agreed and pl.id is null then coalesce(slp.shop_longitude, sp.shop_longitude)::double precision end
    from l
    left join public.shared_list_places slp on slp.shared_list_id = l.id
    left join public.saved_places sp on sp.id = slp.saved_place_id
    left join public.places pl on pl.id = coalesce(slp.place_id, sp.place_id)
    cross join lateral (
      select case when sp.source_text ~ '^https?://\S+$' then sp.source_text end as url
    ) u
    left join lateral (
      select pg_catalog.count(*)::integer as n,
             coalesce(pg_catalog.array_agg(v.nickname order by v.voted_at, v.nickname_key), '{}'::text[]) as names
        from public.shared_list_votes v
       where v.shared_list_id = slp.shared_list_id and v.position = slp.position
    ) vt on true
   order by slp.position
$$;
revoke all on function public.shared_list_view(text) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_view(text) to anon;
comment on function public.shared_list_view(text) is
  'ログインなしで一時リストを読む(anon だけが実行できる)。形が違う・行が無い・期限が過ぎた・退会の印がある値は 0 行(理由を区別しない)。返す列は list_name・expires_at・position・google_place_id・source_url・source_title・memo(このリスト専用のメモ)・votes・voters・row_id(投票の照らしに使う行の識別子)・shop_name・genre・area・shop_latitude・shop_longitude の 15 だけ。shop_name から後ろの 5 つは、持ち主が private.share_shops_agreed の時だけで(ほかは null)、座標は Google の番号の無い店だけ。見せられない字を含む名前などは null。店が 0 の時は店の列が null の 1 行';

-- =============================
-- 6. 投票(shared_list_vote_row)
-- =============================
-- cast と change だけ。画面で選んだ行(shared_list_view の row_id)がまだ在るかを照らし、位置を引いて、4 引数の shared_list_vote に渡す。
-- 5 引数の形(google_place_id で照らす)は番号の無い店に使えず、4 引数の形だけでは、店を入れ替えた後の古い画面の票が別の店に入る(harema#388)。
-- 順: token → advisory lock(4 引数と同じ鍵。票の書き込みと同じ順で取る)→ 行を for key share(確定まで、作成者がその店を外すのを待たせる)。
-- 行が無ければ(外された・別のリストの行・null)書かずに place_changed。ほかの戻りと失敗の印は 4 引数の形のまま。取り消し(cancel)は 4 引数の形を使う。
create function public.shared_list_vote_row(p_token text, p_nickname text, p_action text, p_row uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list uuid;
  v_position smallint;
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
  if p_action is null or p_action not in ('cast', 'change') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('shared_list_votes:' || v_list::text, 0));

  select slp.position into v_position
    from public.shared_list_places slp
   where slp.shared_list_id = v_list and slp.id = p_row
     for key share;
  if not found then
    return 'place_changed';
  end if;
  return public.shared_list_vote(p_token, p_nickname, p_action, v_position);
end;
$$;
revoke all on function public.shared_list_vote_row(text, text, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_vote_row(text, text, text, uuid) to anon;
comment on function public.shared_list_vote_row(text, text, text, uuid) is
  '一時リストの投票・変更(ログインなし・anon だけ)。p_row は shared_list_view の row_id。その行がもう無ければ書かず place_changed。戻り: cast・changed・unchanged・taken・missing・place_changed。p_action が cast・change でなければ 22023 invalid_action。無効なリンクは P0002 shared_list_unavailable・名前の誤りは 22023 invalid_nickname・上限は 54000 shared_list_vote_limit。取り消しは 4 引数の shared_list_vote';

-- =============================
-- 7. まとめて保存(import_shared_list)
-- =============================
-- 店の名前などと番号の無い店も写す。写すのは、持ち主と受け手の両方が private.share_shops_agreed の時だけ。
--   DEFINER なので saved_places の insert の policy(saved_places_shop_insert_gate)は効かず、38 本目の trigger の門は update だけを見る。
--   止めているのは、この関数の中の share_shops_agreed だけ。
-- 受け手が未同意で番号の無い店を含む時は、何も書かずに 42501 consent_required(お知らせで同意を取ってからもう一度呼ぶ)。
--   番号の在る店だけなら、未同意でも今までの形(名前なし)で通す。
-- 見せられない字を含む名前などは null にして写す。番号も名前も残らない店は写さず、added にも already にも数えない。
-- 座標は、店データに番号が在れば店データの値(保存した店の行の座標は、作った人が Data API で書き換えられる)。
-- 受け手がもう持つ店(同じ番号・同じ shop_id・どちらも無い店は同じ名前と場所)は already に数え、書き換えない。
-- 出典は保存した店の行の URL の形の物とその題だけ。メモは写さない。Google を呼ばず places に触れない。番号の無い店の件数の上限(2,000)は 38 本目の trigger が見る。
create or replace function public.import_shared_list(p_token text)
returns table (added integer, already integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub text;
  v_list uuid;
  v_owner text;
  v_agreed boolean;
  r record;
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
  select s.id, s.user_id into v_list, v_owner
    from public.shared_lists s
   where s.token = p_token and s.expires_at > now()
     and not exists (select 1 from private.withdrawal_marks w where w.sub = s.user_id);
  if v_list is null then
    raise exception 'shared_list_unavailable' using errcode = 'P0002';
  end if;

  v_agreed := private.share_shops_agreed(v_sub);
  if not v_agreed and exists (
    select 1
      from public.shared_list_places slp
      left join public.saved_places sp on sp.id = slp.saved_place_id
     where slp.shared_list_id = v_list and coalesce(slp.place_id, sp.place_id) is null
  ) then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  v_agreed := v_agreed and private.share_shops_agreed(v_owner);

  -- 同じ人の同時の 2 回で、書いた字だけの店(一意が無い)が 2 行にならないように並べる。
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('import_shared_list:' || v_sub, 0));

  added := 0;
  already := 0;
  for r in
    select n.place_id, u.url, case when u.url is not null then sp.source_title end as title,
           case when v_agreed then coalesce(slp.shop_id, sp.shop_id) end as shop_id,
           case when v_agreed then private.visible_shop_text(coalesce(slp.shop_name, sp.shop_name)) end as shop_name,
           case when v_agreed then private.visible_shop_text(coalesce(slp.genre, sp.genre)) end as genre,
           case when v_agreed then private.visible_shop_text(coalesce(slp.area, sp.area)) end as area,
           case when v_agreed then coalesce(g.lat / 1e6, slp.shop_latitude, sp.shop_latitude) end as shop_latitude,
           case when v_agreed then coalesce(g.lng / 1e6, slp.shop_longitude, sp.shop_longitude) end as shop_longitude
      from public.shared_list_places slp
      left join public.saved_places sp on sp.id = slp.saved_place_id
      left join private.shops g on g.id = coalesce(slp.shop_id, sp.shop_id)
      cross join lateral (select coalesce(slp.place_id, sp.place_id) as place_id) n
      cross join lateral (
        select case when sp.source_text ~ '^https?://\S+$' then sp.source_text end as url
      ) u
     where slp.shared_list_id = v_list
     order by slp.position
  loop
    continue when r.place_id is null and r.shop_name is null;
    if not exists (
      select 1 from public.saved_places s
       where s.user_id = v_sub
         and (
              s.place_id = r.place_id
           or s.shop_id = r.shop_id
           or (r.place_id is null and r.shop_id is null and s.shop_name = r.shop_name and s.area is not distinct from r.area)
         )
    ) then
      insert into public.saved_places (
        user_id, place_id, status, source_text, source_title, shop_id, shop_name, genre, area, shop_latitude, shop_longitude
      )
      values (
        v_sub, r.place_id, 'want_to_go', r.url, r.title, r.shop_id, r.shop_name, r.genre, r.area, r.shop_latitude, r.shop_longitude
      )
      on conflict do nothing;
      if found then
        added := added + 1;
        continue;
      end if;
    end if;
    already := already + 1;
  end loop;
  return next;
end;
$$;
comment on function public.import_shared_list(text) is
  'ログインした人が共有のリストの店を自分の保存(want_to_go)にまとめて入れる。Google を呼ばず places に触れない。店の名前・ジャンル・場所・店データの番号と座標は、持ち主と受け手の両方が private.share_shops_agreed の時だけ写す。座標は、店データに番号が在れば店データの値。受け手が未同意で Google の番号の無い店を含む時は、何も書かずに 42501 consent_required。既にある行は変えない。出典は保存した店の行の URL の形の物とその題だけ写す。戻り added・already(番号も見せられる名前も無い店は、どちらにも数えない)。無効なリンクは P0002 shared_list_unavailable。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';

-- =============================
-- 8. computed relationship places(shared_list_places)
-- =============================
-- iPhone 3.0.0 以前の詳細の読みは、行ごとの places(google_place_id) が 1 行ある前提で書かれている。番号の無い行に、google_place_id が ' ' の作った 1 行を返す。
-- PostgREST は、外部キーから見つけた同じ名前の関係を、この関数で上書きする(saved_places(shared_list_places) と同じ仕組み。32 本目)。
-- 新しい web とアプリは使わない。places に列が足されても、この関数は直さなくてよい(作った行は places の行の型から作る)。
create function public.places(public.shared_list_places)
returns setof public.places
language sql
stable
rows 1
set search_path = ''
as $$
  select p.*
    from public.places p
   where private.session_ok()
     and p.id = coalesce($1.place_id, (select s.place_id from public.saved_places s where s.id = $1.saved_place_id))
  union all
  select (jsonb_populate_record(null::public.places, '{"google_place_id": " "}'::jsonb)).*
   where private.session_ok()
     and coalesce($1.place_id, (select s.place_id from public.saved_places s where s.id = $1.saved_place_id)) is null
$$;
revoke all on function public.places(public.shared_list_places) from public, anon, authenticated, service_role;
grant execute on function public.places(public.shared_list_places) to authenticated;
comment on function public.places(public.shared_list_places) is
  'PostgREST の computed relationship(shared_list_places → places・to-one)。Google の番号の在る行は本物の places の行、無い行は google_place_id が半角の空白 1 字でほかが null の作った 1 行(iPhone 3.0.0 以前の詳細の読みが失敗しないためだけの物)。SECURITY INVOKER・session_ok が偽なら 0 行。EXECUTE は authenticated のみ';

notify pgrst, 'reload schema';

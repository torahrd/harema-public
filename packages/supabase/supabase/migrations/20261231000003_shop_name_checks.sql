-- shop-name-checks: 今までに保存した店に、公開の店データの名前・ジャンル・場所を付ける時の、確かめの台帳と受け口(40 本目。harema#454)。
--
-- 何を:
--   1. private.shop_name_checks(保存した店ごとの進み。どこまで確かめたか・取った時刻・終わったか・最後に取った日とその日に取った軒数)と
--      private.shop_name_check_days(全員・日ごとの、Google に確かめに出てよいと返した軒数)。
--      店の名前も、相手の店の番号も残さない。利用者の識別子は、保存した店の行を通してだけたどれる(その行が消えれば一緒に消える)。
--      どちらも RLS 有効・policy 0・全役割から revoke(触るのは下の SECURITY DEFINER の関数だけ)。
--   2. public.claim_shop_name_checks()(本人の、名前の無い店の近くに在る店データを 4 軒ずつ返し、返した軒数だけ 1 日の数を取る)。
--   3. public.finish_shop_name_check(p_saved_place_id, p_shop_id)(確かめの結果を書く。同じ店だと分かった時だけ名前などを埋める)。
-- 何に頼るか(先に当てる): 38 本目(saved_places の shop_id・shop_name・genre・area・shop_latitude・shop_longitude と、門 private.shop_fields_ok())・
--   39 本目(private.find_shops_near と public.get_shop)・36 本目(日の区切り private.place_import_day)。
-- 門(改定に同意した本人か)は private.shop_fields_ok() だけが決める。改定の番号も適用の日時もここには書かない。門が偽の間は 0 行・偽を返すだけで、何も書かない。
-- 近くの店データが空の間(まだ入れていない時)も 0 行。空のまま動くと、全部の店が「近くに店が無い」で終わりになり、二度と付かないため。
-- 今の web・iPhone のアプリには効かない: 追加だけで、既存の行・列・policy・関数は変えない。
-- SECURITY DEFINER は search_path を空に固定し、public・anon・authenticated・service_role の execute を revoke してから、authenticated にだけ grant する。
-- 数(1 日 160 軒など)を main に入った後に替える時は、この file を書き換えず、関数を置き換える新しい migration にする。
-- 公開済みの migration は書き換えない(新規 1 本)。

-- =============================
-- 1. 台帳(2 表)
-- =============================
-- tried = 近い順に、確かめ終えた軒数(4 ずつ進む)。claimed_at = claim が返した時刻(finish が来たら null に戻る)。done = もう自動では付けない。
-- day・day_calls = 最後に取った日(太平洋時間)と、その日にこの行で取った軒数(1 人の 1 日の上限を数えるため。finish が来ても残る)。
create table private.shop_name_checks (
  saved_place_id uuid primary key references public.saved_places(id) on delete cascade,
  tried smallint not null default 0 check (tried between 0 and 24),
  claimed_at timestamptz,
  done boolean not null default false,
  day date,
  day_calls smallint not null default 0 check (day_calls >= 0)
);
create table private.shop_name_check_days (
  day date primary key,
  calls integer not null check (calls >= 0)
);

alter table private.shop_name_checks enable row level security;
alter table private.shop_name_check_days enable row level security;
-- ポリシーは作らない(fail-closed)。権限も付けない。
revoke all on table private.shop_name_checks from public, anon, authenticated, service_role;
revoke all on table private.shop_name_check_days from public, anon, authenticated, service_role;

-- =============================
-- 2. 確かめる店を取る関数(public.claim_shop_name_checks)
-- =============================
-- 1 行 = 確かめる店データ 1 軒。サーバは、返った軒数より多く Google を呼ばない。取った数は、後で失敗しても戻さない。
-- 対象は本人の行のうち、名前も店データの番号も無く、Google の店の座標が在り、終わっておらず、1 時間以内に取られていない物。
-- 並び: finish が来なかった行(claimed_at が残る行)は最後。その前は、確かめた軒数の少ない順 → 新しい順。
--   決まって失敗する店が在っても、その店が後ろの店をふさがないようにするため。
-- 4 軒の組は割らない(割ると、finish が 4 軒進めた時に、確かめていない店を飛ばす)。残りに入らない組が来たら、そこで終える。
-- 1 人が 1 日に取れるのは全員の半分まで(無いと、1 人が毎日使い切って、ほかの人の店にいつまでも付かない)。保存した店を消して保存し直した分は数え直しになる。
-- 全員を 1 つの advisory lock で並べる(並べないと、同時の要求が同じ残りを読んで上限を越える)。lock は要求の終わり(commit)で外れる。
create function public.claim_shop_name_checks()
returns table (
  saved_place_id uuid,
  google_place_id text,
  shop_id bigint,
  shop_name text,
  latitude double precision,
  longitude double precision
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- 全員で 1 日に返す軒数・1 人に 1 日に返す軒数・1 回に返す軒数・1 店につき 1 回に返す軒数・1 店につき合わせて確かめる軒数。
  -- c_step と c_shop_max は finish_shop_name_check と同じ値にする。
  c_day_calls constant integer := 160;
  c_user_day_calls constant integer := 80;
  c_call_shops constant integer := 40;
  c_step constant integer := 4;
  c_shop_max constant integer := 24;
  -- 近いとみなす距離(m)・1 回に見る保存した店の数(全員の lock を長く持たないため)。
  c_radius_m constant integer := 150;
  c_scan constant integer := 50;
  v_sub text;
  v_day date;
  v_left integer;
  v_used integer := 0;
  v_n integer;
  v_slice jsonb;
  r record;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  if not private.shop_fields_ok() then
    return;
  end if;
  v_sub := auth.jwt() ->> 'sub';

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('private.shop_name_checks', 0));

  select d.day into v_day from private.place_import_day(pg_catalog.now()) d;
  v_left := least(c_call_shops,
    c_day_calls - coalesce((select t.calls from private.shop_name_check_days t where t.day = v_day), 0),
    c_user_day_calls - coalesce((
      select pg_catalog.sum(c.day_calls)::integer
        from private.shop_name_checks c
        join public.saved_places s on s.id = c.saved_place_id
       where s.user_id = v_sub and c.day = v_day), 0));
  if v_left < 1 then
    return;
  end if;

  -- 店データが入っているか。飲食店が必ず在る所(東京駅の近く)に 1 軒も無ければ、まだ空とみなして何もしない。
  if not exists (select 1 from private.find_shops_near(35.6812, 139.7671, 300, 1)) then
    return;
  end if;

  for r in
    select s.id, p.google_place_id as gid,
           p.latitude::double precision as lat, p.longitude::double precision as lng,
           coalesce(c.tried, 0) as tried
      from public.saved_places s
      join public.places p on p.id = s.place_id
      left join private.shop_name_checks c on c.saved_place_id = s.id
     where s.user_id = v_sub
       and s.shop_name is null
       and s.shop_id is null
       and p.latitude is not null
       and p.longitude is not null
       and not coalesce(c.done, false)
       and (c.claimed_at is null or c.claimed_at <= pg_catalog.now() - interval '1 hour')
     order by c.claimed_at nulls first, coalesce(c.tried, 0), s.created_at desc, s.id
     limit c_scan
     -- 消している最中の行は飛ばす(待つと、消えた後に外部キーの誤りで全体が戻る)。
     for key share of s skip locked
  loop
    -- 近い順の r.tried + 1 〜 r.tried + c_step 番目。並びは find_shops_near の物(距離 → 番号)をそのまま使う。
    select pg_catalog.count(*)::integer, pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.n)
      into v_n, v_slice
      from (
        select f.shop_id as id, f.name, f.lat, f.lng, f.n
          from private.find_shops_near(r.lat, r.lng, c_radius_m, c_shop_max)
               with ordinality as f(shop_id, name, genre, area, lat, lng, distance_m, n)
      ) q
     where q.n > r.tried and q.n <= r.tried + c_step;

    -- 近くに無い・在る店を全部確かめた。終わりにする(1 日の数は使わない)。
    if v_n = 0 then
      insert into private.shop_name_checks as c (saved_place_id, tried, done) values (r.id, r.tried, true)
        on conflict on constraint shop_name_checks_pkey do update set done = true, claimed_at = null;
      continue;
    end if;
    exit when v_n > v_left;

    insert into private.shop_name_checks as c (saved_place_id, claimed_at, day, day_calls) values (r.id, pg_catalog.now(), v_day, v_n)
      on conflict on constraint shop_name_checks_pkey do update
        set claimed_at = excluded.claimed_at, day = excluded.day,
            day_calls = excluded.day_calls + case when c.day = excluded.day then c.day_calls else 0 end;
    return query
      select r.id, r.gid, e.id, e.name, e.lat, e.lng
        from pg_catalog.jsonb_to_recordset(v_slice)
             as e(id bigint, name text, lat double precision, lng double precision, n bigint)
       order by e.n;
    v_left := v_left - v_n;
    v_used := v_used + v_n;
    exit when v_left = 0;
  end loop;

  if v_used > 0 then
    -- 前の日の行はここで消す(定時の処理を足さない)。
    delete from private.shop_name_check_days t where t.day < v_day;
    insert into private.shop_name_check_days as t (day, calls) values (v_day, v_used)
      on conflict on constraint shop_name_check_days_pkey do update set calls = t.calls + excluded.calls;
  end if;
end;
$$;
revoke all on function public.claim_shop_name_checks() from public, anon, authenticated, service_role;
grant execute on function public.claim_shop_name_checks() to authenticated;

-- =============================
-- 3. 結果を書く関数(public.finish_shop_name_check)
-- =============================
-- p_shop_id が在る = その店データと同じ店だと確かめた。名前の無い行だけを埋め、本人が書いたジャンル・場所は残す。
-- p_shop_id が null = 返した組のどれでもなかった。確かめた軒数を 4 進め、次の組を待つ(24 軒に達したら終わり)。
-- 埋めた時だけ真。claim で取った本人の行でない時は、何も書かずに偽。一度終わった行は、名前を空にしても、もう自動では付けない。
-- 行の lock は saved_places → shop_name_checks の順に取る(店を消す時の cascade と同じ順。逆だと、本人の削除が deadlock で失敗しうる)。
create function public.finish_shop_name_check(p_saved_place_id uuid, p_shop_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- claim_shop_name_checks と同じ値にする。
  c_step constant integer := 4;
  c_shop_max constant integer := 24;
  v_sub text;
  v_shop record;
  v_filled boolean := false;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  if not private.shop_fields_ok() then
    return false;
  end if;
  v_sub := auth.jwt() ->> 'sub';

  perform 1 from public.saved_places s
    where s.id = p_saved_place_id and s.user_id = v_sub
    for no key update;
  if not found then
    return false;
  end if;
  perform 1 from private.shop_name_checks c
    where c.saved_place_id = p_saved_place_id and c.claimed_at is not null and not c.done
    for update;
  if not found then
    return false;
  end if;

  if p_shop_id is null then
    update private.shop_name_checks c
       set tried = least(c.tried + c_step, c_shop_max), claimed_at = null, done = (c.tried + c_step >= c_shop_max)
     where c.saved_place_id = p_saved_place_id;
    return false;
  end if;

  select g.shop_name, g.genre, g.area, g.latitude, g.longitude into v_shop from public.get_shop(p_shop_id) g;
  if found then
    begin
      update public.saved_places s
         set shop_id = p_shop_id,
             shop_name = v_shop.shop_name,
             genre = coalesce(s.genre, v_shop.genre),
             area = coalesce(s.area, v_shop.area),
             shop_latitude = v_shop.latitude,
             shop_longitude = v_shop.longitude
       where s.id = p_saved_place_id and s.user_id = v_sub
         and s.shop_name is null and s.shop_id is null and s.place_id is not null;
      v_filled := found;
    exception when unique_violation then
      -- 同じ人の別の行に、同じ番号の店が在る。埋めずに終わりにする。
      v_filled := false;
    end;
  end if;

  update private.shop_name_checks c set done = true, claimed_at = null where c.saved_place_id = p_saved_place_id;
  return v_filled;
end;
$$;
revoke all on function public.finish_shop_name_check(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function public.finish_shop_name_check(uuid, bigint) to authenticated;

-- =============================
-- 4. コメント
-- =============================
comment on table private.shop_name_checks is
  '保存した店に店データの名前を付ける確かめの進み(1 行 = 保存した店 1 つ)。tried は近い順に確かめ終えた軒数(4 ずつ・24 まで)、claimed_at は claim が返した時刻(finish で null に戻る)、done はもう自動では付けない印、day と day_calls は最後に取った日(太平洋時間)とその日に取った軒数(1 人の 1 日の上限に使う)。店の名前も店データの番号も持たない。保存した店の削除に連なって消える';
comment on table private.shop_name_check_days is
  '店データの名前を付ける確かめの、全員・太平洋時間の日ごとの軒数。利用者の識別子を持たない。claim_shop_name_checks だけが足し、前の日の行もその時に消す';
comment on function public.claim_shop_name_checks() is
  '本人の、名前の無い保存した店の近く(150 m)に在る店データを、1 店につき近い順に 4 軒ずつ・1 回に 40 軒まで返す(1 行 = 1 軒)。返した軒数だけ 1 日の数(全員で 160・1 人 80)を取る。門(private.shop_fields_ok)が偽・店データが空・残りが無い時は 0 行。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';
comment on function public.finish_shop_name_check(uuid, bigint) is
  'claim_shop_name_checks で取った本人の行に、確かめの結果を書く。番号が在れば名前の無い行だけを店データの値で埋めて終わりにし、null なら確かめた軒数を 4 進める(24 で終わり)。埋めた時だけ真。門が偽・取っていない行・他人の行は何も書かずに偽。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';

notify pgrst, 'reload schema';

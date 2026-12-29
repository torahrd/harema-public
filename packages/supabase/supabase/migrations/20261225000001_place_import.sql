-- place-import: Google マップの保存リストの取り込みの、件数の上限と門(36 本目。harema#119)。
--
-- 何を:
--   1. private.place_import_usage(利用者ごと・日ごとの件数)と private.place_import_totals(全員・日ごとの件数)。
--      全員の数を利用者ごとの行の合計から読まない理由: 退会で本人の行が消えると全員の数が減り、作り直しで上限を越えられる。
--      place_import_totals は利用者の識別子を持たない。どちらも RLS 有効・policy 0・全役割から revoke(触るのは下の SECURITY DEFINER の関数だけ)。
--   2. private.place_import_ok()(取り込みを使ってよい本人か)。private.pin_color_ok() の写しで、条件はポリシー 9 以上(8 はほかの改定〔harema#451〕が使う番号で、取り込みの説明が無い)。
--      ('privacy', 9) の行が無い間(この migration だけを当てた間)・適用の前・番号 9 に未同意は偽(fail-closed)。
--   3. private.place_import_day(p_at)(渡した時刻の太平洋時間の日と、次の 0 時)。日の区切りの計算はここの 1 か所だけ。
--      太平洋時間にする理由: Google の 1 日の上限と同じ区切りにするため(冬 17:00・夏 16:00 JST)。
--   4. public.place_import_state()(読み)・public.claim_place_import(p_count)(件数を取る。サーバが Google を呼ぶ前に必ず通す)。
--   5. public.save_imported_places(p_places, p_target)(確かめを通った店の保存と、リスト・一時リストへの追加を 1 つのトランザクションで行う)。
--   6. private.cleanup_place_import_usage() と毎時 47 分の cron(太平洋時間の今日より前の行を両方の表から消す)。
-- 上限の 4 つの数(1 人 1 日・全員 1 日・1 人の合計・全員の合計)は、place_import_state と claim_place_import の頭に同じ値で並べる(tests/27 が 2 つの一致を見る)。
--   合計の 2 つは saved_places から数える(手で保存した店も入る)。全員の合計は重なりを除いた店の数(守るのは座標の取り直しで、取り直しは店ごとに 1 回のため)。
--   main に入った後に替える時は、この file を書き換えず、2 つの関数を置き換える新しい migration にする。
-- 今の web・iPhone のアプリには効かない: 追加だけで、既存の行・列・policy・関数は変えない。手での保存は止めない。
-- SECURITY DEFINER は search_path を空に固定し、public・anon・authenticated・service_role の execute を revoke してから、public の 2 つだけ authenticated に grant する。
-- save_imported_places は SECURITY INVOKER(本人の権限で動き、RLS・CHECK・上限のトリガーがそのまま効く)。grant は同じ形。
-- 公開済みの migration は書き換えない(新規 1 本)。改定の行(ポリシー 9)は別の migration。

-- =============================
-- 1. 台帳(2 表)
-- =============================
create table private.place_import_usage (
  user_id text not null references public.profiles(id) on delete cascade,
  day date not null,
  saves integer not null default 0 check (saves >= 0),
  primary key (user_id, day)
);
create table private.place_import_totals (
  day date primary key,
  saves integer not null default 0 check (saves >= 0)
);

alter table private.place_import_usage enable row level security;
alter table private.place_import_totals enable row level security;
-- ポリシーは作らない(fail-closed)。権限も付けない。
revoke all on table private.place_import_usage from public, anon, authenticated, service_role;
revoke all on table private.place_import_totals from public, anon, authenticated, service_role;

-- =============================
-- 2. 門(private.place_import_ok)
-- =============================
-- 引数なし・本人は JWT の sub から決める。grant しない(呼ぶのは下の public の 2 つだけ)。
create function private.place_import_ok()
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
       and coalesce(a.agreed_privacy_version, 0) >= 9
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'privacy' and r.version = 9 and r.effective_at <= now()
       )
  )
$$;
revoke all on function private.place_import_ok() from public, anon, authenticated, service_role;

-- =============================
-- 3. 日の区切り(private.place_import_day)
-- =============================
-- 時刻を引数で受けるのは、検査で冬と夏の両方を見るため。呼ぶ側は now() を渡す。
create function private.place_import_day(p_at timestamptz)
returns table (day date, resets_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select d.day, ((d.day + 1)::timestamp at time zone 'America/Los_Angeles')
    from (select (p_at at time zone 'America/Los_Angeles')::date as day) d
$$;
revoke all on function private.place_import_day(timestamptz) from public, anon, authenticated, service_role;

-- =============================
-- 4. 読みの関数(public.place_import_state)
-- =============================
-- 必ず 1 行。門が閉じていれば import_open 偽・残りは 4 つとも 0。残りは、本人と全員・1 日と合計の 4 つを別々に返す
-- (1 つにまとめると、全員の分が埋まった日に、1 件も使っていない人へ「1 日の上限に達しました」と出る)。どれも 0 以上。
-- 全員の 2 つは、1 人の上限で頭を切る(切らないと、直に呼ぶ人に、全員で保存されている店の数が読める。選べる数は変わらない)。
create function public.place_import_state()
returns table (
  import_open boolean,
  user_day_left integer,
  all_day_left integer,
  user_total_left integer,
  all_total_left integer,
  resets_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- 上限の 4 つの数。claim_place_import と同じ値にする。
  c_user_day constant integer := 15;
  c_all_day constant integer := 30;
  c_user_total constant integer := 100;
  c_all_total constant integer := 600;
  v_sub text;
  v_day date;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';

  select d.day, d.resets_at into v_day, resets_at from private.place_import_day(now()) d;
  user_day_left := 0;
  all_day_left := 0;
  user_total_left := 0;
  all_total_left := 0;
  import_open := private.place_import_ok();
  if not import_open then
    return next;
    return;
  end if;

  user_day_left := greatest(0,
    c_user_day - coalesce((select u.saves from private.place_import_usage u where u.user_id = v_sub and u.day = v_day), 0));
  all_day_left := least(c_user_day, greatest(0,
    c_all_day - coalesce((select t.saves from private.place_import_totals t where t.day = v_day), 0)));
  user_total_left := greatest(0,
    c_user_total - (select count(*)::integer from public.saved_places s where s.user_id = v_sub));
  all_total_left := least(c_user_total, greatest(0,
    c_all_total - (select count(distinct s.place_id)::integer from public.saved_places s)));
  return next;
end;
$$;
revoke all on function public.place_import_state() from public, anon, authenticated, service_role;
grant execute on function public.place_import_state() to authenticated;

-- =============================
-- 5. 件数を取る関数(public.claim_place_import)
-- =============================
-- 取れた数 granted だけ、サーバが Google に確かめに出てよい。取った数は、後で失敗しても戻さない(戻すと、わざと失敗させて数え直せる)。
-- reason は granted が求めた数より少ない時に必ず返し、全部取れた時は null。効いた上限が 2 つ以上なら、時間で戻らない物を先にする
-- (user_total → capacity → user_day → all_day)。
-- 全員を 1 つの advisory lock で並べる(並べないと、同時の要求が同じ残りを読んで上限を越える)。lock は要求の終わり(commit)で外れる。
create function public.claim_place_import(p_count integer)
returns table (granted integer, reason text, resets_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- 上限の 4 つの数。place_import_state と同じ値にする。
  c_user_day constant integer := 15;
  c_all_day constant integer := 30;
  c_user_total constant integer := 100;
  c_all_total constant integer := 600;
  v_sub text;
  v_day date;
  v_user_day integer;
  v_all_day integer;
  v_user_total integer;
  v_all_total integer;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  if not private.place_import_ok() then
    raise exception 'place_import_closed' using errcode = '42501';
  end if;
  if p_count is null or p_count < 1 or p_count > c_user_day then
    raise exception 'invalid count' using errcode = '22023';
  end if;
  v_sub := auth.jwt() ->> 'sub';

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('private.place_import', 0));

  select d.day, d.resets_at into v_day, resets_at from private.place_import_day(now()) d;

  v_user_day := c_user_day - coalesce((select u.saves from private.place_import_usage u where u.user_id = v_sub and u.day = v_day), 0);
  v_all_day := c_all_day - coalesce((select t.saves from private.place_import_totals t where t.day = v_day), 0);
  v_user_total := c_user_total - (select count(*)::integer from public.saved_places s where s.user_id = v_sub);
  v_all_total := c_all_total - (select count(distinct s.place_id)::integer from public.saved_places s);

  granted := greatest(0, least(p_count, v_user_day, v_all_day, v_user_total, v_all_total));
  reason := case
    when granted = p_count then null
    when v_user_total <= granted then 'user_total'
    when v_all_total <= granted then 'capacity'
    when v_user_day <= granted then 'user_day'
    else 'all_day'
  end;

  if granted > 0 then
    insert into private.place_import_usage as u (user_id, day, saves) values (v_sub, v_day, granted)
      on conflict on constraint place_import_usage_pkey do update set saves = u.saves + excluded.saves;
    insert into private.place_import_totals as t (day, saves) values (v_day, granted)
      on conflict on constraint place_import_totals_pkey do update set saves = t.saves + excluded.saves;
  end if;
  return next;
end;
$$;
revoke all on function public.claim_place_import(integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_place_import(integer) to authenticated;

-- =============================
-- 6. 保存とリストへの追加(public.save_imported_places)
-- =============================
-- サーバが店を確かめた後に、本人の権限で 1 回だけ呼ぶ。1 回の呼び出し = 1 つのトランザクションで、途中の誤りは全部戻る
-- (作る時の数の上限 54000 だけは、作る所だけを囲んで受けて、state = limit で返す)。
-- p_places: 1〜15 個の {"place_id": places.id, "memo": 文字列か null, "saved": 真偽}。saved は、始めた時に本人が保存していた店の印。
-- p_target: null(追加しない)か、次の 4 つのどれか。
--   {"kind": "list" | "shared", "id": uuid}                                       今ある物
--   {"kind": "new_list", "name", "icon", "color", "knownIds": [uuid]}             これから作るリスト
--   {"kind": "new_shared", "name", "days", "knownIds": [uuid]}                    これから作る一時リスト
--   knownIds は、始めた時に在った本人の物の id。「knownIds に無い・同じ名前」の物が在れば、それを使う
--   (返事だけが失敗した時の呼び直しと、2 つのタブで同時に始めた時に、2 個目を作らない)。
-- 追加しない・リスト: saved が偽の店を「行きたい」で保存する(既に在る行は変えない)。saved が真の店は保存しない(始めた後に別の端末で
--   消した店を戻さない)。その後、本人が保存している店だけをリストに入れる。1 店も無ければ、リストを作らず target は null。
-- 一時リスト: saved_places に触らず、渡された店を全部、place_id だけで一時リストに入れる(「保存していない店」の形)。メモは入れない
--   (リンクを開いた人に見えるため)。空いた一番小さい位置から入力の順に入れ、入りきらない店は full に数える。
-- 戻り(必ず 1 行): new_place_ids = saved_places に新しく入った店・shared_place_ids = 渡した店のうち、終わった時に一時リストに在る店・
--   target = null か {"state": "gone" | "limit"} か {"state": "ok", "kind", "id", "name", "added", "full"(一時リストは "token"・"expiresAt" も)}。
--   gone = 無い・期限切れ・他人の物(区別しない)。saved_places の id は返さない。
-- 件数(claim_place_import)を通らずに直に呼ばれても、できる事は増えない: 本人は places に在る店を、今も REST で直に保存・追加できる。
-- エラー: 有効なログインでなければ not authenticated・形の誤りは 22023・同意が足りない一時リストは 42501(RLS)・名前などの CHECK は 23514。
create function public.save_imported_places(p_places jsonb, p_target jsonb)
returns table (new_place_ids uuid[], shared_place_ids uuid[], target jsonb)
language plpgsql
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$';
  v_sub text;
  v_kind text;
  v_known uuid[] := '{}';
  v_places uuid[];
  v_saved uuid[];
  v_id uuid;
  v_name text;
  v_token text;
  v_expires timestamptz;
  v_added integer;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';

  if p_places is null
     or pg_catalog.jsonb_typeof(p_places) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_places) not between 1 and 15
     or exists (
       select 1 from pg_catalog.jsonb_array_elements(p_places) e
        where pg_catalog.jsonb_typeof(e) is distinct from 'object'
           or pg_catalog.jsonb_typeof(e -> 'place_id') is distinct from 'string'
           or (e ->> 'place_id') !~ c_uuid
           or coalesce(pg_catalog.jsonb_typeof(e -> 'memo'), '') not in ('string', 'null')
           or pg_catalog.jsonb_typeof(e -> 'saved') is distinct from 'boolean'
     ) then
    raise exception 'invalid places' using errcode = '22023';
  end if;

  if pg_catalog.jsonb_typeof(p_target) is distinct from 'null' and p_target is not null then
    v_kind := p_target ->> 'kind';
    if v_kind in ('list', 'shared') then
      if coalesce(p_target ->> 'id', '') !~ c_uuid then
        raise exception 'invalid target' using errcode = '22023';
      end if;
    elsif v_kind in ('new_list', 'new_shared') then
      if pg_catalog.jsonb_typeof(p_target -> 'name') is distinct from 'string'
         or pg_catalog.jsonb_typeof(p_target -> 'knownIds') is distinct from 'array'
         or (v_kind = 'new_shared' and coalesce(p_target ->> 'days', '') !~ '^[0-9]{1,2}$') then
        raise exception 'invalid target' using errcode = '22023';
      end if;
      if exists (
        select 1 from pg_catalog.jsonb_array_elements(p_target -> 'knownIds') k
         where pg_catalog.jsonb_typeof(k) is distinct from 'string' or (k #>> '{}') !~ c_uuid
      ) then
        raise exception 'invalid target' using errcode = '22023';
      end if;
      select coalesce(pg_catalog.array_agg(k::uuid), '{}') into v_known
        from pg_catalog.jsonb_array_elements_text(p_target -> 'knownIds') k;
    else
      raise exception 'invalid target' using errcode = '22023';
    end if;
  end if;

  -- 利用者ごとに順に並べる(2 つのタブで同時に始めても、後の方が、先の方の作った物を見つける)。lock は要求の終わりで外れる。
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('save_imported_places:' || v_sub, 0));

  -- 渡された店(入力の順・同じ店は 1 つ)
  select pg_catalog.array_agg(d.place_id order by d.ord) into v_places
    from (
      select (e.item ->> 'place_id')::uuid as place_id, pg_catalog.min(e.ord) as ord
        from pg_catalog.jsonb_array_elements(p_places) with ordinality as e(item, ord)
       group by 1
    ) d;
  new_place_ids := '{}';
  shared_place_ids := '{}';
  target := null;

  -- ----- 一時リスト(saved_places に触らない) -----
  if v_kind in ('shared', 'new_shared') then
    if v_kind = 'shared' then
      select l.id, l.name, l.token, l.expires_at into v_id, v_name, v_token, v_expires
        from public.shared_lists l
       where l.id = (p_target ->> 'id')::uuid and l.user_id = v_sub and l.expires_at > pg_catalog.now();
      if v_id is null then
        target := pg_catalog.jsonb_build_object('state', 'gone');
        return next;
        return;
      end if;
    else
      select l.id, l.name, l.token, l.expires_at into v_id, v_name, v_token, v_expires
        from public.shared_lists l
       where l.name = p_target ->> 'name' and l.id <> all (v_known) and l.user_id = v_sub and l.expires_at > pg_catalog.now()
       order by l.created_at, l.id
       limit 1;
      if v_id is null then
        v_name := p_target ->> 'name';
        begin
          select c.id, c.token, c.expires_at into v_id, v_token, v_expires
            from public.create_shared_list(
              v_name,
              (p_target ->> 'days')::integer,
              (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('place_id', u.place_id, 'memo', null) order by u.ord)
                 from pg_catalog.unnest(v_places) with ordinality as u(place_id, ord))
            ) c;
        exception when sqlstate '54000' then
          target := pg_catalog.jsonb_build_object('state', 'limit');
          return next;
          return;
        end;
      end if;
    end if;

    -- 作った時は全部入っているので、0 行。既に在る店は空きを使わない。
    insert into public.shared_list_places (shared_list_id, position, place_id)
    select v_id, f.position, m.place_id
      from (
        select u.place_id, pg_catalog.row_number() over (order by u.ord) as n
          from pg_catalog.unnest(v_places) with ordinality as u(place_id, ord)
         where not exists (select 1 from public.shared_list_places x where x.shared_list_id = v_id and x.place_id = u.place_id)
      ) m
      join (
        select g::smallint as position, pg_catalog.row_number() over (order by g) as n
          from pg_catalog.generate_series(0, 19) g
         where not exists (select 1 from public.shared_list_places x where x.shared_list_id = v_id and x.position = g)
      ) f on f.n = m.n;

    select coalesce(pg_catalog.array_agg(x.place_id), '{}') into shared_place_ids
      from public.shared_list_places x where x.shared_list_id = v_id and x.place_id = any (v_places);
    target := pg_catalog.jsonb_build_object(
      'state', 'ok', 'kind', 'shared', 'id', v_id, 'name', v_name,
      'added', pg_catalog.cardinality(shared_place_ids),
      'full', pg_catalog.cardinality(v_places) - pg_catalog.cardinality(shared_place_ids),
      'token', v_token, 'expiresAt', v_expires
    );
    return next;
    return;
  end if;

  -- ----- 追加しない・リスト -----
  with ins as (
    insert into public.saved_places as s (user_id, place_id, status, memo)
    select v_sub, (e.item ->> 'place_id')::uuid, 'want_to_go'::public.saved_place_status, e.item ->> 'memo'
      from pg_catalog.jsonb_array_elements(p_places) with ordinality as e(item, ord)
     where not (e.item ->> 'saved')::boolean
     order by e.ord
    on conflict (user_id, place_id) do nothing
    returning s.place_id
  )
  select coalesce(pg_catalog.array_agg(ins.place_id), '{}') into new_place_ids from ins;

  if v_kind is null then
    return next;
    return;
  end if;
  select coalesce(pg_catalog.array_agg(s.id), '{}') into v_saved
    from public.saved_places s where s.user_id = v_sub and s.place_id = any (v_places);
  if pg_catalog.cardinality(v_saved) = 0 then
    return next;
    return;
  end if;

  if v_kind = 'list' then
    select l.id, l.name into v_id, v_name
      from public.lists l where l.id = (p_target ->> 'id')::uuid and l.user_id = v_sub;
    if v_id is null then
      target := pg_catalog.jsonb_build_object('state', 'gone');
      return next;
      return;
    end if;
  else
    select l.id, l.name into v_id, v_name
      from public.lists l
     where l.name = p_target ->> 'name' and l.id <> all (v_known) and l.user_id = v_sub
     order by l.created_at, l.id
     limit 1;
    if v_id is null then
      begin
        insert into public.lists as l (user_id, name, icon, color)
        values (v_sub, p_target ->> 'name', p_target ->> 'icon', p_target ->> 'color')
        returning l.id, l.name into v_id, v_name;
      exception when sqlstate '54000' then
        target := pg_catalog.jsonb_build_object('state', 'limit');
        return next;
        return;
      end;
    end if;
  end if;

  insert into public.list_places (list_id, saved_place_id)
  select v_id, u.id from pg_catalog.unnest(v_saved) as u(id)
  on conflict (list_id, saved_place_id) do nothing;

  select pg_catalog.count(*)::integer into v_added
    from public.list_places lp where lp.list_id = v_id and lp.saved_place_id = any (v_saved);
  target := pg_catalog.jsonb_build_object('state', 'ok', 'kind', 'list', 'id', v_id, 'name', v_name, 'added', v_added, 'full', 0);
  return next;
end;
$$;
revoke all on function public.save_imported_places(jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_imported_places(jsonb, jsonb) to authenticated;

-- =============================
-- 7. 掃除(pg_cron が毎時 47 分に呼ぶ。誰にも execute を付けない)
-- =============================
create function private.cleanup_place_import_usage()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
begin
  select d.day into v_day from private.place_import_day(now()) d;
  delete from private.place_import_usage u where u.day < v_day;
  delete from private.place_import_totals t where t.day < v_day;
end;
$$;
revoke all on function private.cleanup_place_import_usage() from public, anon, authenticated, service_role;

select cron.schedule(
  'cleanup_place_import_usage',
  '47 * * * *',
  $$select private.cleanup_place_import_usage();$$
);

-- =============================
-- 8. コメント
-- =============================
comment on table private.place_import_usage is '取り込みの件数の台帳(利用者ごと・太平洋時間の日ごと)。claim_place_import だけが足す。日の終わりの後に cron が消す。profiles の削除に連なって消える';
comment on table private.place_import_totals is '取り込みの件数の台帳(全員・太平洋時間の日ごと)。利用者の識別子を持たない(退会しても減らない)。claim_place_import だけが足す。日の終わりの後に cron が消す';
comment on function private.place_import_ok() is
  '取り込みを使ってよい本人か。本人(JWT の sub)の user_agreements の agreed_privacy_version が 9 以上で、legal_revisions に (privacy, 9) の行が在り effective_at <= now() のときだけ真。EXECUTE は誰にも付けない(place_import_state と claim_place_import だけが呼ぶ)';
comment on function private.place_import_day(timestamptz) is
  '渡した時刻の太平洋時間の日と、次の 0 時。取り込みの件数の日の区切りの唯一の計算。EXECUTE は誰にも付けない';
comment on function public.place_import_state() is
  '取り込みを使えるかと残りの件数を必ず 1 行で返す。残りは本人の 1 日・全員の 1 日・本人の合計・全員の合計の 4 つ(全員の 2 つは 1 人の上限で頭を切る)。門(private.place_import_ok)が偽なら import_open 偽・残りは 4 つとも 0。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';
comment on function public.claim_place_import(integer) is
  '取り込みの件数を取る(1〜15。1 人 1 日の上限と同じ)。取れた数 granted・足りない時の理由 reason(user_total・capacity・user_day・all_day)・次に戻る時刻 resets_at。門が偽なら 42501。EXECUTE は authenticated のみ';
comment on function public.save_imported_places(jsonb, jsonb) is
  '取り込みで確かめた店(1〜15)の保存と、リスト・一時リストへの追加を 1 つのトランザクションで行う(SECURITY INVOKER。RLS・CHECK・数の上限がそのまま効く)。追加しない・リストは「行きたい」に保存し(既に在る行は変えない)、一時リストは saved_places に触らず place_id だけで入れる(メモなし)。同じ引数でもう一度呼んでも同じ結果になる。戻り new_place_ids・shared_place_ids・target。形の誤りは 22023。EXECUTE は authenticated のみ';
comment on function private.cleanup_place_import_usage() is '太平洋時間の今日より前の、取り込みの件数の行を消す(pg_cron が毎時 47 分に呼ぶ)。EXECUTE は誰にも付けない';

notify pgrst, 'reload schema';

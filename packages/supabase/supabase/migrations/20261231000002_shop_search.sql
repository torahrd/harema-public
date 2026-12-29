-- shop-search: 公開の店のデータ(名前・ジャンル・場所)と、書いた字から候補を探す関数(39 本目。harema#454)。
--
-- 何を:
--   1. private.shops(店。日本の飲食 約 104 万行)と private.shop_spots(場所。出す名前と、探す時に当たる語)。
--      店のデータだけで、利用者の事は何も入れない。どちらも RLS 有効・policy 0・全役割から revoke(読むのは下の SECURITY DEFINER の関数だけ)。
--   2. private.shop_key・shop_grams・shop_tokens(店名と打った字を同じ形に揃え、2 字の組の印にする)。shops の索引はこの印の GIN 1 本。
--      pg_trgm を使わない理由: 3 字の組なので、日本語の 2 字の店名(「架空」)を途中一致で引けない。
--   3. public.search_shops(p_query)(候補 6 件まで)・public.get_shop(p_shop_id)(1 件)。
--      打った字は検索にだけ使い、どこにも残さない。改定(店のデータの取り扱い)に同意していない人の字は受けない(private.shop_fields_ok。38 本目)。
--      受け口は、public.shop_fields_open()(38 本目)が真の時だけ、打った字を search_shops に渡す。
--   4. private.find_shops_near(緯度経度の近くの店)。誰にも EXECUTE を付けない(今までに保存した店に名前を付ける関数の中からだけ呼ぶ)。
--   5. private.shop_data_begin()・private.shop_data_commit(件数)(データの入れ替え)。DB の管理者(postgres)だけが、
--      tools/shop-data/load.mjs から呼ぶ。裏の表に入れ終えてから、1 つのトランザクションで差し替える(読む側に空の時間を見せない。失敗したら前のデータが残る)。
-- この migration を当てただけの間は、表が空で、候補は 0 件(画面は Google の候補に移る)。
-- 今の web・iPhone のアプリには効かない: 追加だけで、既存の表・関数は変えない。
-- 公開済みの migration は書き換えない(新規 1 本)。

-- =============================
-- 1. 揃え方と印
-- =============================
-- 店名と打った字を同じ形にする: 全角半角と大小・ひらがなとカタカナ・ヶとケを揃え、空白と記号を除く。
-- tools/shop-data/build.py の key() と同じ結果にする(shop_data_commit が場所の語で照らす)。変える時は、索引とデータを作り直す。
create function private.shop_key(p_text text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    translate(
      lower(normalize(p_text, nfkc)),
      'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖヵヶ',
      'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴカケカケ'
    ),
    '[][\s・''’‘`´"“”.,‐‑–—―~〜!?&＆/\\|(){}【】「」『』<>:;*#@+_°☆★♪-]', '', 'g'
  )
$$;

-- 続いた 2 字の組の印。
create function private.shop_grams(p_key text)
returns integer[]
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(hashtext(substr(p_key, i, 2))), '{}') from generate_series(1, char_length(p_key) - 1) i
$$;

-- 1 行の印: 名前の 2 字の組(頭に ^、末尾に $)・場所・緯度経度の 0.01 度の枠。
create function private.shop_tokens(p_name text, p_spot integer, p_lat integer, p_lng integer)
returns integer[]
language plpgsql
immutable
strict
parallel safe
set search_path = ''
as $$
declare
  v_key text := '^' || private.shop_key(p_name) || '$';
  v_out integer[] := array[hashtext('s' || p_spot), hashtext('c' || p_lat / 10000 || ',' || p_lng / 10000)];
begin
  for i in 1 .. char_length(v_key) - 1 loop
    v_out := v_out || hashtext(substr(v_key, i, 2));
  end loop;
  return v_out;
end
$$;

revoke all on function private.shop_key(text) from public, anon, authenticated, service_role;
revoke all on function private.shop_grams(text) from public, anon, authenticated, service_role;
revoke all on function private.shop_tokens(text, integer, integer, integer) from public, anon, authenticated, service_role;

-- =============================
-- 2. データの入れ替え
-- =============================
-- 裏の表を作り直す。索引は、入れ終えた後に作る(その方が速く、小さい)。
create function private.shop_data_begin()
returns void
language plpgsql
set search_path = ''
as $$
begin
  drop table if exists private.shops_next, private.shop_spots_next;
  create table private.shop_spots_next (
    id integer not null,
    label text not null check (char_length(label) between 1 and 40),
    words text[] not null
  );
  create table private.shops_next (
    id bigint not null check (id between 1 and 9007199254740991),
    lat integer not null check (lat between 20000000 and 46000000),
    lng integer not null check (lng between 122000000 and 155000000),
    spot integer not null,
    score smallint not null,
    name text not null check (char_length(name) between 1 and 100),
    genre text check (char_length(genre) between 1 and 20)
  );
  alter table private.shop_spots_next enable row level security;
  alter table private.shops_next enable row level security;
  revoke all on table private.shop_spots_next, private.shops_next from public, anon, authenticated, service_role;
end
$$;

-- 件数と中身を確かめ、索引を作り、差し替える。呼んだ 1 つの文が 1 つのトランザクションで、途中で止まれば前のデータのまま。
create function private.shop_data_commit(p_spots integer, p_shops integer)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from private.shop_spots_next) is distinct from p_spots::bigint
     or (select count(*) from private.shops_next) is distinct from p_shops::bigint then
    raise exception 'shop data: count mismatch';
  end if;
  alter table private.shop_spots_next add primary key (id);
  alter table private.shops_next add primary key (id);
  if exists (select 1 from private.shops_next s where not exists (select 1 from private.shop_spots_next p where p.id = s.spot)) then
    raise exception 'shop data: unknown spot';
  end if;
  if exists (select 1 from private.shop_spots_next p, unnest(p.words) w where w is distinct from private.shop_key(w) or w = '') then
    raise exception 'shop data: words are not normalized';
  end if;
  create index on private.shop_spots_next using gin (words) with (fastupdate = off);
  create index on private.shops_next using gin (private.shop_tokens(name, spot, lat, lng)) with (fastupdate = off);
  analyze private.shop_spots_next;
  analyze private.shops_next;
  drop table if exists private.shops, private.shop_spots;
  alter table private.shop_spots_next rename to shop_spots;
  alter table private.shops_next rename to shops;
  -- 表の説明は、差し替えで前の表と一緒に消えるので、ここで付ける。
  comment on table private.shops is
    '店のデータの店(名前・ジャンル・緯度経度の 100 万倍・場所の番号)。公開のデータだけで、利用者の事は入れない。行は確かさ(score)の高い順に入れる。読むのは SECURITY DEFINER の関数だけで、直の権限は誰にも付けない';
  comment on table private.shop_spots is
    '店のデータの場所(label = 画面に出す名、words = 探す時に当たる語。private.shop_key で揃えた形)。直の権限は誰にも付けない';
end
$$;

revoke all on function private.shop_data_begin() from public, anon, authenticated, service_role;
revoke all on function private.shop_data_commit(integer, integer) from public, anon, authenticated, service_role;
comment on function private.shop_data_begin() is
  '店のデータの入れ替えの始め。裏の表 private.shops_next・private.shop_spots_next を空で作り直す。DB の管理者(postgres)が tools/shop-data/load.mjs から呼ぶ。EXECUTE は誰にも付けない';
comment on function private.shop_data_commit(integer, integer) is
  '店のデータの入れ替えの終わり。引数は場所と店の件数。件数・店の指す場所・語の揃え方を確かめ、索引を作って差し替える(どれかが違えば例外で、前のデータのまま)。shop_data_begin と 1 つのトランザクションで呼ぶ。EXECUTE は誰にも付けない';

-- 初めの(空の)表も、同じ関数で作る。
select private.shop_data_begin();
select private.shop_data_commit(0, 0);

-- =============================
-- 3. 探す
-- =============================
-- 揃えた字が、場所の語(駅・都道府県・市区町村・町名)か。
create function private.is_shop_area(p_key text)
returns boolean
language sql
stable
set search_path = ''
set enable_seqscan = off
as $$
  select p_key <> '' and exists (select 1 from private.shop_spots p where p.words @> array[p_key])
$$;

-- 名前の語と場所の語で、1 つの段(exact = 全部同じ・prefix = 頭から同じ・contains = 語を全部含む)の店の番号を良い順に返す。
-- 見る行は、場所なしで 400 行・場所ありで 3,000 行(広い地名は 1,500 行)まで。行は確かさの高い順に入れてあり、索引はその順に返すので、多い字(「カフェ」)でも確かな店が先に入る。
create function private.find_shop_ids(p_names text[], p_areas text[], p_level text, p_limit integer)
returns bigint[]
language plpgsql
stable
set search_path = ''
set enable_seqscan = off
as $$
declare
  v_whole text := array_to_string(p_names, '');
  v_grams integer[];
  v_spots integer[];
  v_wide boolean;
begin
  if v_whole = '' then
    return '{}';
  end if;
  v_grams := case p_level
    when 'exact' then private.shop_grams('^' || v_whole || '$')
    when 'prefix' then private.shop_grams('^' || v_whole)
    else (select coalesce(array_agg(g), '{}') from unnest(p_names) n, unnest(private.shop_grams(n)) g)
  end;

  if cardinality(p_areas) = 0 then
    if cardinality(v_grams) = 0 then
      return '{}';
    end if;
    return array(
      select b.id
        from (
          select s.id, s.score, private.shop_key(s.name) as k
            from private.shops s
           where private.shop_tokens(s.name, s.spot, s.lat, s.lng) @> v_grams
           limit 400
        ) b
       where case p_level
               when 'exact' then b.k = v_whole
               when 'prefix' then starts_with(b.k, v_whole)
               else not exists (select 1 from unnest(p_names) n where strpos(b.k, n) = 0)
             end
       order by char_length(b.k), b.score desc, b.id
       limit p_limit
    );
  end if;

  v_spots := array(select hashtext('s' || p.id) from private.shop_spots p where p.words @> p_areas limit 2001);
  if cardinality(v_spots) = 0 then
    return '{}';
  end if;
  -- 広い地名(「東京」)は場所の行が多いので、名前の側から見る。1 字の名前は組の印が無いので、場所の側だけで見る。
  v_wide := cardinality(v_spots) > 2000;
  if v_wide and cardinality(v_grams) = 0 then
    return '{}';
  end if;
  return array(
    select b.id
      from (
        select s.id, s.score, s.spot, private.shop_key(s.name) as k
          from (
            (select n.* from private.shops n
              where not v_wide
                and private.shop_tokens(n.name, n.spot, n.lat, n.lng) @> v_grams
                and private.shop_tokens(n.name, n.spot, n.lat, n.lng) && v_spots
              limit 3000)
            union all
            (select n.* from private.shops n
              where v_wide
                and private.shop_tokens(n.name, n.spot, n.lat, n.lng) @> v_grams
              limit 1500)
          ) s
      ) b
      join private.shop_spots p on p.id = b.spot and p.words @> p_areas
     where case p_level
             when 'exact' then b.k = v_whole
             when 'prefix' then starts_with(b.k, v_whole)
             else not exists (select 1 from unnest(p_names) n where strpos(b.k, n) = 0)
           end
     order by (private.shop_key(p.label) = any (p_areas)) desc, char_length(b.k), b.score desc, b.id
     limit p_limit
  );
end
$$;

revoke all on function private.is_shop_area(text) from public, anon, authenticated, service_role;
revoke all on function private.find_shop_ids(text[], text[], text, integer) from public, anon, authenticated, service_role;

-- 書いた字から候補を 6 件まで。
--   typed = 「書いた字のまま」書き足す時の店名と場所(末尾の語が地名なら場所に分ける)。shops = 良い順の候補。
-- エラー: 有効なログインでなければ not authenticated・改定に同意していなければ consent_required(42501)・字が 1〜100 字でなければ(整える前に 1,000 字を超える時も)22023・
--   1 人が同時に走らせる検索が 3 つを超えたら 54000。
-- volatile にし、店 → 場所の順に鍵を取る文を先に置く理由(get_shop も同じ):
--   入れ替え(shop_data_commit)と同じ順に鍵を取って deadlock を防ぐ。鍵を待った後の文を新しい snapshot で読ませ、在る店を 0 件と返さない
--   (stable だと、呼ばれた時の snapshot のまま、差し替わった後の表を読む)。
create function public.search_shops(p_query text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_max constant integer := 6;
  v_text text;
  v_raw text[];
  v_ends integer[] := '{}';
  v_words text[] := '{}';
  v_keys text[] := '{}';
  v_word text;
  v_key text;
  v_count integer;
  v_last text;
  v_names jsonb := '[]';
  v_areas jsonb := '[]';
  v_typed_name text;
  v_typed_area text;
  v_station boolean := false;
  v_order integer[];
  v_at integer;
  v_level text;
  v_ids bigint[] := '{}';
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  if not private.shop_fields_ok() then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  if p_query is null or char_length(p_query) > 1000 then
    raise exception 'invalid query' using errcode = '22023';
  end if;
  v_text := btrim(regexp_replace(p_query, '[\s　]+', ' ', 'g'));
  if char_length(v_text) not between 1 and 100 then
    raise exception 'invalid query' using errcode = '22023';
  end if;
  v_typed_name := v_text;
  -- 1 人が同時に走らせる検索は 3 つまで(1 回が重い字を並べて送り、DB を占めるのを止める)。待たせずに断る。鍵は要求が終わると外れ、何も残らない。
  if not exists (
    select 1 from generate_series(1, 3) n
     where pg_try_advisory_xact_lock(hashtextextended('search_shops:' || n || ':' || (auth.jwt() ->> 'sub'), 0))
  ) then
    raise exception 'too many searches' using errcode = '54000';
  end if;
  perform 1 from private.shops, private.shop_spots limit 0;

  -- 空白で語に分ける。6 つ目からは 5 つ目につなぐ。
  -- 記号だけの語(「PIZZA & BAR」の &)は探す時に見ない。typed の店名からは消さないため、元の語の並び(v_raw)と、残した語の位置(v_ends)を持つ。
  v_raw := string_to_array(v_text, ' ');
  for v_at in 1 .. cardinality(v_raw) loop
    v_word := v_raw[v_at];
    v_key := private.shop_key(v_word);
    if v_key <> '' then
      if cardinality(v_keys) = 5 then
        v_keys[5] := v_keys[5] || v_key;
        v_words[5] := v_words[5] || ' ' || v_word;
      else
        v_keys := v_keys || v_key;
        v_words := v_words || v_word;
        v_ends := v_ends || v_at;
      end if;
    end if;
  end loop;
  v_count := cardinality(v_keys);

  if v_count > 0 then
    -- 探し方の組(名前の語, 場所の語)。1 つ目はいつも「全部が名前」。
    v_names := jsonb_build_array(v_keys);
    v_areas := jsonb_build_array('{}'::text[]);
  end if;
  if v_count >= 2 then
    v_last := v_keys[v_count];
    if not private.is_shop_area(v_last) then
      v_last := case when v_last like '%_駅' and private.is_shop_area(left(v_last, -1)) then left(v_last, -1) end;
    end if;
    if v_last is not null then
      -- 画面に出す場所の名(駅の名)か。駅の名なら、その近くの店を先に出す(「鮨 銀座」)。町名などは店名の一部のことがあるので、つないだ名前を先にする(「麺屋 武蔵」)。
      v_station := exists (select 1 from private.shop_spots p where p.words @> array[v_last] and private.shop_key(p.label) = v_last);
      v_typed_name := array_to_string(v_raw[1:v_ends[v_count - 1]], ' ');
      v_typed_area := case when v_keys[v_count] = v_last then v_words[v_count] else left(v_words[v_count], -1) end;
      v_names := v_names || jsonb_build_array(v_keys[1:v_count - 1]);
      v_areas := v_areas || jsonb_build_array(array[v_last]);
      if v_count >= 3 and private.is_shop_area(v_keys[v_count - 1]) then
        -- 都道府県・市区町村の形の語だけ、店名からも除く(「寿司 北海道 小樽」→ 寿司。「麺屋 武蔵 新宿」の武蔵は残す)。
        if v_keys[v_count - 1] ~ '.[都道府県市区町村郡]$' then
          v_typed_name := array_to_string(v_raw[1:v_ends[v_count - 2]], ' ');
        end if;
        v_names := v_names || jsonb_build_array(v_keys[1:v_count - 2]);
        v_areas := v_areas || jsonb_build_array(array[v_keys[v_count - 1], v_last]);
      end if;
      -- 場所の列は 40 字まで(saved_places.area)。記号を挟んで長く書いた地名は分けず、全部を店名に残す。
      if char_length(v_typed_area) not between 1 and 40 then
        v_typed_name := v_text;
        v_typed_area := null;
      end if;
    end if;
    if private.is_shop_area(v_keys[1]) then
      v_names := v_names || jsonb_build_array(v_keys[2:v_count]);
      v_areas := v_areas || jsonb_build_array(array[v_keys[1]]);
    end if;
  end if;

  <<levels>>
  foreach v_level in array array['exact', 'prefix', 'contains'] loop
    v_order := array(select generate_series(0, jsonb_array_length(v_names) - 1));
    if v_station and v_level <> 'exact' then
      v_order := v_order[2:] || 0;
    end if;
    foreach v_at in array v_order loop
      v_ids := v_ids || array(
        select f.id
          from unnest(private.find_shop_ids(
                 array(select jsonb_array_elements_text(v_names -> v_at)),
                 array(select jsonb_array_elements_text(v_areas -> v_at)), v_level, c_max * 2)) with ordinality f(id, o)
         where f.id <> all (v_ids)
         order by f.o
      );
      -- つないだ名前の店が在り、末尾の語が駅の名でないなら、書いた字は全部が店名(「鮨 さくら」)。
      if v_level = 'exact' and v_at = 0 and not v_station and cardinality(v_ids) > 0 then
        v_typed_name := v_text;
        v_typed_area := null;
      end if;
      exit levels when cardinality(v_ids) >= c_max;
    end loop;
  end loop;

  -- 続けて書いた地名(「AFURI中目黒」)。1 語で何も無い時だけ、後ろの字が地名かを長い方から見る。
  if v_count = 1 and cardinality(v_ids) = 0 then
    <<cuts>>
    for i in 2 .. least(char_length(v_keys[1]) - 2, 40) loop
      v_last := substr(v_keys[1], i + 1);
      continue when not private.is_shop_area(v_last);
      foreach v_level in array array['exact', 'prefix', 'contains'] loop
        v_ids := v_ids || array(
          select f.id
            from unnest(private.find_shop_ids(array[left(v_keys[1], i)], array[v_last], v_level, c_max * 2)) with ordinality f(id, o)
           where f.id <> all (v_ids)
           order by f.o
        );
        exit cuts when cardinality(v_ids) >= c_max;
      end loop;
      exit cuts when cardinality(v_ids) > 0;
    end loop;
  end if;

  return jsonb_build_object(
    'typed', jsonb_build_object('shopName', v_typed_name, 'area', v_typed_area),
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
               'shopDataId', s.id::text, 'shopName', s.name, 'genre', s.genre, 'area', p.label,
               'position', jsonb_build_object('lat', s.lat / 1e6, 'lng', s.lng / 1e6)) order by f.o)
        from unnest(v_ids[1:c_max]) with ordinality f(id, o)
        join private.shops s on s.id = f.id
        join private.shop_spots p on p.id = s.spot
    ), '[]'::jsonb)
  );
end
$$;

-- 番号の店 1 件(保存の時に、名前・ジャンル・場所・緯度経度をサーバが引く)。無い番号は 0 行。
create function public.get_shop(p_shop_id bigint)
returns table (shop_name text, genre text, area text, latitude double precision, longitude double precision)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  perform 1 from private.shops, private.shop_spots limit 0;
  return query
    select s.name, s.genre, p.label, (s.lat / 1e6)::double precision, (s.lng / 1e6)::double precision
      from private.shops s
      join private.shop_spots p on p.id = s.spot
     where s.id = p_shop_id;
end
$$;

revoke all on function public.search_shops(text) from public, anon, authenticated, service_role;
revoke all on function public.get_shop(bigint) from public, anon, authenticated, service_role;
grant execute on function public.search_shops(text) to authenticated;
grant execute on function public.get_shop(bigint) to authenticated;
comment on function public.search_shops(text) is
  '書いた字(1〜100 字)から、店のデータの候補を良い順に 6 件まで返す(typed = 書いた字のままの店名と場所)。改定に同意していない人は consent_required(42501)・字の違いは 22023。字はどこにも残さない。EXECUTE は authenticated のみ';
comment on function public.get_shop(bigint) is
  '店データの番号の店 1 件(保存の時に、名前・ジャンル・場所・緯度経度をサーバが引く)。無い番号は 0 行。公開のデータだけを返すので同意は見ない。EXECUTE は authenticated のみ';

-- =============================
-- 4. 近くの店
-- =============================
-- 近い順(同じ距離は番号の順)。半径 300 m・50 件までに丸める。誰にも EXECUTE を付けない(SECURITY DEFINER の関数の中からだけ呼ぶ)。
create function private.find_shops_near(p_lat double precision, p_lng double precision, p_radius_m integer, p_limit integer)
returns table (shop_id bigint, name text, genre text, area text, lat double precision, lng double precision, distance_m integer)
language plpgsql
stable
set search_path = ''
set enable_seqscan = off
as $$
declare
  v_r double precision := least(greatest(p_radius_m, 1), 300);
  v_dlat double precision := v_r / 110574;
  v_dlng double precision := v_r / (111320 * cos(radians(p_lat)));
  v_cells integer[];
begin
  if p_lat is null or p_lng is null or p_lat not between 20 and 46 or p_lng not between 122 and 155 then
    return;
  end if;
  v_cells := array(
    select hashtext('c' || a || ',' || o)
      from generate_series(floor((p_lat - v_dlat) * 100)::integer, floor((p_lat + v_dlat) * 100)::integer) a,
           generate_series(floor((p_lng - v_dlng) * 100)::integer, floor((p_lng + v_dlng) * 100)::integer) o
  );
  return query
    select d.id, d.name, d.genre, p.label, d.y, d.x, round(d.m)::integer
      from (
        select c.*, 2 * 6371008.8 * asin(sqrt(power(sin(radians(c.y - p_lat) / 2), 2)
                 + cos(radians(p_lat)) * cos(radians(c.y)) * power(sin(radians(c.x - p_lng) / 2), 2))) as m
          from (
            select s.id, s.name, s.genre, s.spot, (s.lat / 1e6)::double precision as y, (s.lng / 1e6)::double precision as x
              from private.shops s
             where private.shop_tokens(s.name, s.spot, s.lat, s.lng) && v_cells
          ) c
      ) d
      join private.shop_spots p on p.id = d.spot
     where d.m <= v_r
     order by d.m, d.id
     limit least(greatest(p_limit, 0), 50);
end
$$;

revoke all on function private.find_shops_near(double precision, double precision, integer, integer) from public, anon, authenticated, service_role;
comment on function private.find_shops_near(double precision, double precision, integer, integer) is
  '緯度経度の近くの店を、近い順(同じ距離は番号の順)に返す。半径 300 m・50 件までに丸める。範囲の外の緯度経度は 0 行。EXECUTE は誰にも付けない(SECURITY DEFINER の関数の中からだけ呼ぶ)';

notify pgrst, 'reload schema';

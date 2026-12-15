-- 一時リストの投票(shared_list_vote)に、画面に出ていた店の印(google_place_id)を照らす 5 引数の関数を足す(harema#388)。
--
-- 何を: public.shared_list_vote(p_token, p_nickname, p_action, p_position, p_google_place_id) を足す(同じ名前の多重定義・引数に既定値なし)。
--   cast と change で、p_position の店の google_place_id(places の値。shared_list_view が既に返している)が p_google_place_id と同じか照らし、
--   合わなければ書かずに place_changed を返す。位置の店が無ければ no_place。
-- なぜ: 見る画面を開いた後に作成者が店を外して別の店を足すと、空いた位置(一番小さい空き)が別の店に使い直される。開いたままの画面から
--   位置だけを送ると、画面で選んだ店でなく、入れ替わった店に票が入る(#388)。リストの中で google_place_id は重ならない
--   (shared_list_places は (shared_list_id, saved_place_id) が一意・saved_places は (user_id, place_id) が一意・places.google_place_id は一意)ので、
--   位置の店の印で「画面の店と同じ店か」を決められる。
-- 照らす行には for key share を掛ける: 照らしと書き込みの間に作成者が同じ位置を外して足すと、票が入れ替わった店に入る。
--   行の鍵で、作成者の削除は票の書き込みの確定まで待ち、確定の後の cascade で票も消える。
-- 4 引数の関数(20261215000001)は変えず、残す: この migration を DB に当てた後・新しい web を公開する前の間は今の web(4 つの引数の呼び出し)が
--   投票を書き、新しい web の cancel も 4 引数のまま呼ぶ。公開済みの migration は書き換えない。
-- 本体は 4 引数の関数の写しに、照らしを足しただけ(token の確かめ・退会の印・ニックネームの正規化・advisory lock・100 人の上限は同じ)。
-- 表・行・policy は変えない。

create function public.shared_list_vote(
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
      join public.saved_places sp on sp.id = slp.saved_place_id
      join public.places pl on pl.id = sp.place_id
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
    join public.saved_places sp on sp.id = slp.saved_place_id
    join public.places pl on pl.id = sp.place_id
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
revoke all on function public.shared_list_vote(text, text, text, smallint, text) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_vote(text, text, text, smallint, text) to anon;

-- 4 引数の関数と同じ決まり(人の数え方・照合・advisory lock・上限 100 人・cancel)に、cast と change の照らしを足した。
-- cast(新しい票): 位置の店が無ければ no_place・店の印(google_place_id)が p_google_place_id と違えば(null を含む)place_changed・
--   照合の値が在れば taken・票が 100 人以上なら 54000 `shared_list_vote_limit`(detail `max=100`)・入れて cast。
-- change(投票先の変更): 照合の値が無ければ missing・位置の店が無ければ no_place・店の印が違えば place_changed・同じ店なら unchanged・
--   position と voted_at = now() を書いて changed。上限(100 人)でも通る。
-- cancel(取り消し): 位置と店の印は見ない。消して cancelled・無ければ missing。
comment on function public.shared_list_vote(text, text, text, smallint, text) is
  '一時リストの投票・変更・取り消し(ログインなし・anon だけ)。cast と change は、位置の店の google_place_id と p_google_place_id を照らし、違えば書かず place_changed(位置の店が無ければ no_place)。cancel は位置と店の印を見ない。戻り: cast・changed・unchanged・cancelled・taken・missing・no_place・place_changed。上限は 54000 shared_list_vote_limit。4 引数の shared_list_vote は照らしをしない(今の web 用)';

notify pgrst, 'reload schema';

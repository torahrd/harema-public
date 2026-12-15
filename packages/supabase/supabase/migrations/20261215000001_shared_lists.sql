-- shared-lists: 忘年会向けの一時的な「一時リスト」(リンクで共有・ログインなしで見る・ログインなしでニックネームで投票・ログインした人がまとめて保存)(29 本目)。
--
-- 何を(harema#152・harema#385・計画 /mnt/project-files/harema/share-link/PLAN.md の改訂 3 の §5):
--   1. 表 3 つ。public.shared_lists(リスト本体・リンクの値・期限)・public.shared_list_places(入れた店。saved_places を指す。
--      このリスト専用のメモ memo を持つ)・public.shared_list_votes(ニックネームごとの 1 票。表の権限は誰にも付けない)。
--      `lists` に列を足さず別の表にする理由: iOS 2.1.x が lists・list_places を RLS 越しに直に読むので、一時のリストがふつうの
--      リストとして出て、上限にも数えられてしまう。
--      shared_list_votes は 1 人 1 票(主キー = リストの id と照合の値 nickname_key)。照合の値は、NFKC にして前後の空白を除いた形の
--      ASCII の英字だけを小文字にした物(計画 §5.2)。ブラウザの印・IP・アカウントは置かない。
--   2. 門 private.share_ok()(規約 2 とポリシー 5 に同意した本人か。効力の日時は見ない)と、2 表の restrictive policy 2 本。
--      改定の行(規約 2・ポリシー 5)はこの migration に入れない(別の単位 share-policy の 30 本目)。行が無い間は門が全員に閉じ(fail-closed)、
--      入口 shared_lists_open() も偽になる。shared_list_votes は policy を持たず(RLS 有効・表の権限なし)、読み書きは下の SECURITY DEFINER の
--      関数だけが行う。
--   3. 関数。作る道 public.create_shared_list(1 回の呼び出し = 1 つのトランザクション・SECURITY INVOKER。最初に private.agree_share_terms() で
--      規約 2・ポリシー 5 への同意を記録する)・public.set_shared_list_expiry(期限を 1〜90 日に変える・SECURITY INVOKER)・
--      public.shared_lists_open()(web と iPhone が入口を出すかを決める)・
--      private.agree_share_terms()(作成するたびの確かめの窓の同意を記録する。下げない)・
--      public.shared_list_view(p_token)(ログインなしの読み。専用のメモと店ごとの票の数と投票者のニックネーム)・
--      public.shared_list_vote_status(p_token, p_nickname)(ログインなしの「次へ」の判定。anon だけ)・
--      public.shared_list_vote(p_token, p_nickname, p_action, p_position)(ログインなしの投票・変更・取り消し。anon だけ)・
--      public.shared_list_vote_counts(持ち主が店ごとの票の数と投票者を読む)・
--      public.import_shared_list(p_token)(ログインした人のまとめて保存。Google を呼ばない)・
--      private.purge_expired_shared_lists()(期限の消去。pg_cron が毎時 43 分に呼ぶ。票は外部キーで連なって消える)・
--      private.shared_lists_before_insert()(リンクの値の生成・作成日時の上書き・2 個の上限)。
--   4. anon が実行できる関数が入る: public.shared_list_view・public.shared_list_vote_status・public.shared_list_vote・public.check_request。
--      check_request を足す理由: PostgREST の pre-request(db_pre_request = public.check_request)は、役割を切り替えた後・
--      本体の前に、切り替え先の役割で呼ばれる(PostgREST の文書・20261024000001 の注)。anon が実行できないと、anon の要求は
--      全部 403(permission denied)になり、ログインなしで shared_list_view などを呼べない。check_request は claim の iss と role を
--      見るだけで、行を読まず、何も返さない(void)。
--   5. 表の権限は anon・service_role に 0(authenticated だけ)。shared_lists は select・insert・delete と列 expires_at の update、
--      shared_list_places は select・insert・delete と列 memo の update。名前・リンクの値・作成日時・店の位置と店は変えられない。
--      shared_list_votes は誰にも表の権限が無い。
--
-- SECURITY DEFINER は search_path を空に固定し、public・anon・authenticated・service_role の execute を revoke してから必要な役にだけ grant する。
-- 公開済みの migration は書き換えない(新規 1 本)。既存の関数・policy・grant は check_request の anon の grant と comment のほか変えない。
-- ファイル名は未公開の間だけ付け直してよい(規約の改定の migration より後ろに並べる。計画 §3.2 の 3)。
-- 閉じる手段(本番で問題が見つかった時): 共有フォルダ harema/share-link/CLOSE.sql の文(share_ok を常に偽・shared_list_view を常に 0 行・
--   shared_list_vote_status・shared_list_vote を常に P0002・import_shared_list を常に P0002)を新しい migration として当てる(この repo の migrations には置かない)。

-- =============================
-- 1. テーブル
-- =============================
create table public.shared_lists (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  -- リンクの値。BEFORE INSERT のトリガーが必ず作り直す(呼ぶ側の値は捨てる)。16 進 64 字・乱数 244 ビット。
  -- 既定値はトリガーと同じ式(生成した型で token・expires_at が必須にならないようにするだけ)。
  token text not null unique default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  -- 名前は 1〜15 字で、制御・ゼロ幅・方向制御の文字を含まない(shared の hasForbiddenUsernameCharacter と同じ集合の鏡。
  -- ZWJ U+200D と異体字セレクタ U+FE00〜FE0F は絵文字に要るので許す)。名前はログインなしの人とリンクを貼った先に出るので、
  -- Data API から直に入れられても見え方と中身が違う名前にならないよう DB でも拒む。
  name text not null check (
    char_length(name) between 1 and 15
    and name !~ '[\u0001-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]'
  ),
  -- 期限は既定 30 日。呼ぶ側が決められるが、作った時刻から 1〜90 日の幅に限る(CHECK)。
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  constraint shared_lists_expires_range check (
    expires_at between created_at + interval '1 day' and created_at + interval '90 days'
  )
);
create index idx_shared_lists_user on public.shared_lists (user_id);
create index idx_shared_lists_expires on public.shared_lists (expires_at);

create table public.shared_list_places (
  shared_list_id uuid not null references public.shared_lists(id) on delete cascade,
  -- 店の数の上限 20 は position の CHECK と主キーで決まる(トリガーは要らない)。
  position smallint not null check (position between 0 and 19),
  saved_place_id uuid not null references public.saved_places(id) on delete cascade,
  -- このリスト専用のメモ(普段のメモ saved_places.memo とは別。500 字まで・任意)。ログインなしの人とリンクを貼った先に出るので、
  -- 名前の CHECK と同じ集合(制御・ゼロ幅・方向制御。ZWJ と異体字セレクタは許す)を DB でも拒む。ただしメモは複数行を書けるので、
  -- 改行 U+000A だけは許す(CR U+000D は shared の関数が LF に直してから送り、DB は拒む)。
  memo text check (
    memo is null or (
      char_length(memo) between 1 and 500
      and memo !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]'
    )
  ),
  primary key (shared_list_id, position),
  unique (shared_list_id, saved_place_id)
);
create index idx_shared_list_places_saved_place on public.shared_list_places (saved_place_id);

-- 票。1 人(= リストごとのニックネームの照合の値)が 1 リストに 1 票(1 店)。主キー (shared_list_id, nickname_key) が 1 人 1 票を守る。
-- nickname = 保存する形(NFKC にして前後の空白を除いた形。表示にも使う)。nickname_key = 照合の値(その形の ASCII の英字だけを小文字にした物。
--   C の照合にする理由: 本番(Postgres 17)と local(16)で DB の既定の照合が違っても結果が変わらない)。
--   ひらがなとカタカナ・非 ASCII の大文字小文字は畳まない(計画 §5.2)。
-- CHECK は名前の CHECK と同じ集合(制御・ゼロ幅・方向制御。ZWJ と異体字セレクタは許す)を拒む。Data API からは書けない(表の権限なし)ので、
-- 関数の取りこぼしを DB で止める二重の守り。
-- 置かない物: IP・アカウント・ブラウザの値。読み書きは shared_list_view・shared_list_vote_status・shared_list_vote・shared_list_vote_counts だけ。
-- 店を外す(shared_list_places の行の削除)とその店の票と名前が、リストが消えると全部の票が、外部キーで連なって消える。
create table public.shared_list_votes (
  shared_list_id uuid not null references public.shared_lists(id) on delete cascade,
  nickname text not null check (
    nickname = pg_catalog.btrim(normalize(nickname, NFKC))
    and char_length(nickname) between 1 and 15
    and nickname !~ '[\u0001-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]'
  ),
  nickname_key text generated always as (lower(nickname collate "C")) stored,
  position smallint not null,
  -- 並び(投票した順)に使う。変更の時に書き換える(新しい店の投票者の最後に出る)。
  voted_at timestamptz not null default now(),
  primary key (shared_list_id, nickname_key),
  foreign key (shared_list_id, position) references public.shared_list_places (shared_list_id, position) on delete cascade
);
create index idx_shared_list_votes_place on public.shared_list_votes (shared_list_id, position, voted_at);

-- リンクの値・作成日時の生成と、1 人 2 個の上限(期限の残る行だけ数える)。list の enforce_list_limit の写し。
-- 期限は呼ぶ側の値を上書きしない(表の CHECK が作った時刻から 1〜90 日に限る)。
-- SECURITY INVOKER(既定)・search_path は空・execute は誰にも付けない(トリガーの発火時に EXECUTE は再検査されない)。
-- 塞ぐ損: REST から行を送り続けて DB を埋める・推測できる値を自分で決める。
-- gen_random_uuid は PostgreSQL 本体の関数(暗号用の乱数)。拡張に頼らない。
-- エラー: SQLSTATE 54000・message `shared_list_limit_exceeded`・detail `max=2`(名前の CHECK の 23514 と区別できる)。
create function private.shared_lists_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $f$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('shared_lists:' || new.user_id, 0));
  if (select pg_catalog.count(*) from public.shared_lists s
       where s.user_id = new.user_id and s.expires_at > pg_catalog.now()) >= 2 then
    raise exception 'shared_list_limit_exceeded' using errcode = '54000', detail = 'max=2';
  end if;
  new.token := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '')
            || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
  new.created_at := pg_catalog.now();
  return new;
end
$f$;
revoke all on function private.shared_lists_before_insert() from public, anon, authenticated, service_role;
create trigger trg_shared_lists_before_insert before insert on public.shared_lists
  for each row execute function private.shared_lists_before_insert();

comment on table public.shared_lists is '一時的な共有のリスト(リンクで共有・期限は既定 30 日で作った時刻から 1〜90 日・1 人 2 個まで)。持ち主だけが読み書きでき(書けるのは期限だけ)、ログインなしの読みは shared_list_view・投票の判定は shared_list_vote_status・投票は shared_list_vote だけ。profiles の削除に連なって消える';
comment on column public.shared_lists.token is 'リンクの値(16 進 64 字・244 ビットの乱数)。トリガーが作る。平文で持つ(作った人が後から写し直す)';
comment on column public.shared_lists.expires_at is '期限(既定は作ってから 30 日。CHECK が作った時刻から 1〜90 日に限る)。作る時は create_shared_list・変える時は set_shared_list_expiry が日数から数える。過ぎたリンクは shared_list_view が返さず、毎時の処理が行を消す';
comment on table public.shared_list_places is '共有のリストに入れた店(saved_places を指す)。position 0〜19 が順と 20 店の上限。持ち主は shared_lists から決まる。UPDATE できるのは列 memo だけ(位置と店は変えられない)';
comment on column public.shared_list_places.memo is 'このリスト専用のメモ(500 字まで・任意・改行を許す)。普段のメモ saved_places.memo とは別で、受け手が見る。まとめて保存では写らない';
comment on table public.shared_list_votes is '一時リストの票(1 人 1 票)。nickname は保存する形(NFKC・前後の空白なし・1〜15 字)、nickname_key は照合の値(ASCII の英字だけ小文字)で、主キー (shared_list_id, nickname_key) が 1 人 1 票を守る。IP・アカウント・ブラウザの値は置かない。どの役にも表の権限が無く、shared_list_view・shared_list_vote_status・shared_list_vote・shared_list_vote_counts だけが読み書きする。店を外す・リストが消える・期限・退会でその票と名前も連なって消える';

-- =============================
-- 2. 門(private.share_ok)と RLS
-- =============================
-- 引数なし・本人は JWT の sub から決める。真になるのは、本人の user_agreements が規約 2 以上かつポリシー 5 以上で、
-- legal_revisions に (terms, 2)・(privacy, 5) の行が在るときだけ。効力の日時(effective_at)は見ない: 窓(作成するたびの確かめ)で同意した人は、
-- 掲示から 3 日を待たず同意した時から使える(所有者の決定・計画 §2.1 の 20)。
-- 行が無い・user_agreements の行が無い(登録の前)は偽(fail-closed)。lists_ok() の写しから、効力の条件だけを外した。
create function private.share_ok()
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
       and coalesce(a.agreed_terms_version, 0) >= 2
       and coalesce(a.agreed_privacy_version, 0) >= 5
       and exists (
         select 1 from private.legal_revisions r where r.doc = 'terms' and r.version = 2
       )
       and exists (
         select 1 from private.legal_revisions r where r.doc = 'privacy' and r.version = 5
       )
  )
$$;
revoke all on function private.share_ok() from public, anon, authenticated, service_role;
grant execute on function private.share_ok() to authenticated;

alter table public.shared_lists enable row level security;
alter table public.shared_list_places enable row level security;
-- shared_list_votes は RLS を有効にして policy を 1 本も置かない(表の権限も無い。二重に閉じる)。
alter table public.shared_list_votes enable row level security;

-- 持ち主の SELECT にも expires_at > now() を置く: 期限の過ぎた行(毎時の消去の前)は持ち主にも見えない。端末の時計に頼らず DB の時刻で決め、
-- 上限 2 個の数え(トリガー)と同じ時計になる。DELETE の using は SELECT の policy にも当たるので、期限の過ぎた行は持ち主から消せないが、
-- 毎時の消去が消す。
create policy "shared_lists_select_own" on public.shared_lists for select to authenticated
  using (
    (select private.session_ok())
    and shared_lists.user_id = (select auth.jwt() ->> 'sub')
    and shared_lists.expires_at > now()
  );
create policy "shared_lists_insert_own" on public.shared_lists for insert to authenticated
  with check ((select private.session_ok()) and shared_lists.user_id = (select auth.jwt() ->> 'sub'));
create policy "shared_lists_delete_own" on public.shared_lists for delete to authenticated
  using ((select private.session_ok()) and shared_lists.user_id = (select auth.jwt() ->> 'sub'));
-- 期限を変える UPDATE(列の権限は expires_at だけ)。using に expires_at > now() を置くのは、期限の過ぎた行(毎時の消去の前)を延ばせない
-- ようにするため(列の権限で expires_at を直に UPDATE できるので、条件が無いと、期限の過ぎたリンクが生き返る)。with check は省き、
-- using を新しい行にも当てる(今より前の期限には変えられない)。
create policy "shared_lists_update_own" on public.shared_lists for update to authenticated
  using (
    (select private.session_ok())
    and shared_lists.user_id = (select auth.jwt() ->> 'sub')
    and shared_lists.expires_at > now()
  );

create policy "shared_list_places_select_own" on public.shared_list_places for select to authenticated
  using (
    (select private.session_ok())
    and exists (
      select 1 from public.shared_lists l
      where l.id = shared_list_places.shared_list_id and l.user_id = (select auth.jwt() ->> 'sub')
    )
  );
create policy "shared_list_places_insert_own" on public.shared_list_places for insert to authenticated
  with check (
    (select private.session_ok())
    and exists (
      select 1 from public.shared_lists l
      where l.id = shared_list_places.shared_list_id and l.user_id = (select auth.jwt() ->> 'sub')
    )
    and exists (
      select 1 from public.saved_places s
      where s.id = shared_list_places.saved_place_id and s.user_id = (select auth.jwt() ->> 'sub')
    )
  );
create policy "shared_list_places_delete_own" on public.shared_list_places for delete to authenticated
  using (
    (select private.session_ok())
    and exists (
      select 1 from public.shared_lists l
      where l.id = shared_list_places.shared_list_id and l.user_id = (select auth.jwt() ->> 'sub')
    )
  );

-- 専用のメモを直す UPDATE(列の権限は memo だけ)。with check は省き、using を新しい行にも当てる。
create policy "shared_list_places_update_own" on public.shared_list_places for update to authenticated
  using (
    (select private.session_ok())
    and exists (
      select 1 from public.shared_lists l
      where l.id = shared_list_places.shared_list_id and l.user_id = (select auth.jwt() ->> 'sub')
    )
  );

-- 門(restrictive・全操作)。permissive の持ち主の policy 8 本と AND で合わさる。条件は他の policy と同じく session_ok を先に持つ。
-- 退会・保存した店の削除が起こす外部キーの cascade は表の持ち主の権限で動き、policy を通らない。
create policy "shared_lists_gate" on public.shared_lists as restrictive for all to authenticated
  using ((select private.session_ok()) and (select private.share_ok()))
  with check ((select private.session_ok()) and (select private.share_ok()));
create policy "shared_list_places_gate" on public.shared_list_places as restrictive for all to authenticated
  using ((select private.session_ok()) and (select private.share_ok()))
  with check ((select private.session_ok()) and (select private.share_ok()));

-- 表の権限(宣言方式)。anon と service_role には 0。UPDATE は列の権限だけ(shared_lists.expires_at・shared_list_places.memo)。
-- shared_list_votes は誰にも付けない。
revoke all on table public.shared_lists from public, anon, authenticated, service_role;
revoke all on table public.shared_list_places from public, anon, authenticated, service_role;
revoke all on table public.shared_list_votes from public, anon, authenticated, service_role;
grant select, insert, delete on table public.shared_lists to authenticated;
grant select, insert, delete on table public.shared_list_places to authenticated;
grant update (expires_at) on table public.shared_lists to authenticated;
grant update (memo) on table public.shared_list_places to authenticated;

-- =============================
-- 3. 関数
-- =============================
-- web と iPhone が入口(帯の「一時リストを作成する」と「リスト」の段)を出すかを決める。session_ok かつ、legal_revisions に
-- (terms, 2)・(privacy, 5) の行が在るときだけ真。本人の同意は見ない(同意は作成する時に窓で取る)。
-- agreement_state() は置き換えない(iOS 2.1.x の戻りの形を変えない)。
create function public.shared_lists_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.session_ok()
     and exists (select 1 from private.legal_revisions r where r.doc = 'terms' and r.version = 2)
     and exists (select 1 from private.legal_revisions r where r.doc = 'privacy' and r.version = 5)
$$;
revoke all on function public.shared_lists_open() from public, anon, authenticated, service_role;
grant execute on function public.shared_lists_open() to authenticated;

-- 作成するたびの確かめの窓の「同意して作成する」で、規約 2・ポリシー 5 への同意を記録する(create_shared_list が最初に呼ぶ)。
-- 引数なし。本人は JWT の sub・番号と日時は DB が決める。private の schema は Data API に出ないので、クライアントは直に呼べない。
-- 戻り: recorded(上げた)・already(規約 2 以上かつポリシー 5 以上で、何もしない)・unregistered(user_agreements に本人の行が無い。
--   登録の前の人。何も書かない)。
-- エラー: 有効なログインでなければ `not authenticated`・(terms, 2) か (privacy, 5) の行が片方でも無ければ SQLSTATE P0002 `share_terms_not_posted`
--   (改定の行が入るまで、誰の同意も記録しない)。
-- 下げない: 本人の番号が既に 2・5 より大きければそのまま(規約 3・ポリシー 6 の人の番号は変わらない)。上げるのは、2 未満の規約を 2 に、5 未満の
--   ポリシーを 5 にするだけ。
create function private.agree_share_terms()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub text;
  v_row public.user_agreements;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';
  if not exists (select 1 from private.legal_revisions r where r.doc = 'terms' and r.version = 2)
     or not exists (select 1 from private.legal_revisions r where r.doc = 'privacy' and r.version = 5) then
    raise exception 'share_terms_not_posted' using errcode = 'P0002';
  end if;

  select * into v_row from public.user_agreements a where a.user_id = v_sub for update;
  if not found then
    return 'unregistered';
  end if;
  if coalesce(v_row.agreed_terms_version, 0) >= 2 and coalesce(v_row.agreed_privacy_version, 0) >= 5 then
    return 'already';
  end if;
  update public.user_agreements a
     set agreed_terms_version = greatest(coalesce(v_row.agreed_terms_version, 0), 2),
         agreed_privacy_version = greatest(coalesce(v_row.agreed_privacy_version, 0), 5),
         version_agreed_at = pg_catalog.now()
   where a.user_id = v_sub;
  return 'recorded';
end;
$$;
revoke all on function private.agree_share_terms() from public, anon, authenticated, service_role;
grant execute on function private.agree_share_terms() to authenticated;

-- 作る道(1 回の呼び出し = 1 つのトランザクション。途中で落ちれば全部戻り、空のリストが残らない)。web と iPhone が同じ道を使う。
-- SECURITY INVOKER: 呼んだ本人の権限で動き、RLS(持ち主・保存した店の持ち主・門)と CHECK とトリガー(2 個の上限)がそのまま効く。
-- p_items は jsonb の配列(1〜20 個)で、各要素は {"saved_place_id": uuid の文字列, "memo": 文字列 または null}。位置は配列の順(0 から)。
-- 日数 p_days は 1〜90。期限は呼ぶ側の時刻でなく、日数から DB が数える(now() + p_days 日)。
-- 頭の確かめの後、最初に private.agree_share_terms() で規約 2・ポリシー 5 への同意を記録する(同じトランザクション。作れなければ同意の記録も戻る)。
-- 戻り: id・token・expires_at の 1 行。エラー: 有効なログインでなければ `not authenticated`・日数と配列の形の誤りは SQLSTATE 22023・
-- 改定の行が無ければ P0002 `share_terms_not_posted`・上限は 54000(トリガー)・同意が記録できず門が閉じていれば 42501(RLS)・名前とメモの CHECK は 23514。
create function public.create_shared_list(p_name text, p_days integer, p_items jsonb)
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

  perform private.agree_share_terms();

  insert into public.shared_lists (user_id, name, expires_at)
  values (v_sub, p_name, pg_catalog.now() + pg_catalog.make_interval(days => p_days))
  returning shared_lists.id, shared_lists.token, shared_lists.expires_at into v_id, v_token, v_expires;

  insert into public.shared_list_places (shared_list_id, position, saved_place_id, memo)
  select v_id, (e.ord - 1)::smallint, (e.item ->> 'saved_place_id')::uuid, e.item ->> 'memo'
    from pg_catalog.jsonb_array_elements(p_items) with ordinality as e(item, ord);

  return query select v_id, v_token, v_expires;
end;
$$;
revoke all on function public.create_shared_list(text, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.create_shared_list(text, integer, jsonb) to authenticated;

-- 期限を変える。日数だけを受け、期限は作った時刻から数える(今から数えると、延ばし続けて 90 日を超えて残せてしまう)。
-- 期限の過ぎた行・持ち主でない行・今より前になる日数・門が閉じている人は 0 行 = SQLSTATE P0002 `shared_list_unavailable`(理由を区別しない)。
-- 日数が 1〜90 でなければ 22023。SECURITY INVOKER(RLS の policy shared_lists_update_own と列の権限 expires_at がそのまま効く)。
create function public.set_shared_list_expiry(p_shared_list_id uuid, p_days integer)
returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  v_expires timestamptz;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'invalid days' using errcode = '22023';
  end if;
  update public.shared_lists s
     set expires_at = s.created_at + pg_catalog.make_interval(days => p_days)
   where s.id = p_shared_list_id
     and s.user_id = (select auth.jwt() ->> 'sub')
     and s.expires_at > pg_catalog.now()
     and s.created_at + pg_catalog.make_interval(days => p_days) > pg_catalog.now()
  returning s.expires_at into v_expires;
  if not found then
    raise exception 'shared_list_unavailable' using errcode = 'P0002';
  end if;
  return v_expires;
end;
$$;
revoke all on function public.set_shared_list_expiry(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.set_shared_list_expiry(uuid, integer) to authenticated;

-- ログインなしの読み(anon だけが実行できる。web の見る画面は cookie を付けない anon の client で呼ぶ)。
-- p_token が 16 進 64 字でない・行が無い・期限が過ぎた・持ち主が退会の途中(private.withdrawal_marks に印が在る)は 0 行(理由は区別して返さない = リンクの値が在るかを探る手掛かりにしない)。
-- 停止は行の DELETE なので、行の有無と expires_at > now() が「期限と停止の確かめ」。
-- 返す列は 9 つだけ。店が 0 の時は店の列(位置・店の識別子・出典・メモ・票の数・投票者)が null の 1 行。普段のメモ・状態・user_id・ユーザー名・各 uuid・座標は返さない。
--   source_url は saved_places.source_text が `https?://` で始まる 1 語の時だけ(自由記述の出典は出さない)。
--   source_title は source_url が非 null の時だけ。
--   memo はこのリスト専用のメモ(shared_list_places.memo)。votes はその店の票の数。
--   voters はその店の投票者のニックネーム(保存した形)を、投票した順(voted_at・同じなら nickname_key)に並べた配列。票の無い店は空の配列。
--   nickname_key・voted_at は返さない。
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
    left join public.places pl on pl.id = sp.place_id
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
revoke all on function public.shared_list_view(text) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_view(text) to anon;

-- ログインなしの「次へ」の判定(anon だけが実行できる。書き込まない)。ニックネームの照合は計画 §5.2: 保存する形 = btrim(normalize(入力, NFKC))・
-- 照合の値 = その形の lower(… collate "C")。同じ規則を shared_list_vote も使う(DB の 1 か所が正本。画面の Zod は送る前の検査だけ)。
-- token の形とリストの有効(期限・停止・退会の印)が欠ければ SQLSTATE P0002 `shared_list_unavailable`(理由を区別しない)。
-- ニックネームが 1〜15 字・許す文字(名前の CHECK と同じ集合)でなければ SQLSTATE 22023 `invalid_nickname`。
-- 戻り(1 行): state = voted(照合の値が在る。position はその票の店の位置)・full(無く、このリストの票が 100 人以上)・new(ほか。position は null)。
-- 返すのは、リンクを開いた人に既に見えている物(名前と投票先・人数が上限か)だけ。
create function public.shared_list_vote_status(p_token text, p_nickname text)
returns table (state text, "position" smallint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_list uuid;
  v_nick text;
  v_key text;
  v_pos smallint;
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
  v_key := lower(v_nick collate "C");

  select v.position into v_pos
    from public.shared_list_votes v
   where v.shared_list_id = v_list and v.nickname_key = v_key;
  if found then
    return query select 'voted'::text, v_pos;
  elsif (select pg_catalog.count(*) from public.shared_list_votes v where v.shared_list_id = v_list) >= 100 then
    return query select 'full'::text, null::smallint;
  else
    return query select 'new'::text, null::smallint;
  end if;
end;
$$;
revoke all on function public.shared_list_vote_status(text, text) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_vote_status(text, text) to anon;

-- ログインなしの投票・変更・取り消し(anon だけが実行できる)。1 人 1 票(1 店)。人の数え方・照合は shared_list_vote_status と同じ。
-- token の形・リストの有効が欠ければ SQLSTATE P0002 `shared_list_unavailable`。ニックネームが 1〜15 字・許す文字でなければ・
-- p_action が cast・change・cancel のどれかでなければ SQLSTATE 22023。
-- リストごとに pg_advisory_xact_lock を取ってから数える(同時の要求で 101 人目が入る・同じ名前の同時の 2 件を防ぐ。別のリストは待たせない)。
-- cast(新しい票): 店(p_position)が無ければ no_place・照合の値が在れば taken・このリストの票が 100 人以上なら 54000 `shared_list_vote_limit`
--   (detail `max=100`)・入れて cast。
-- change(投票先の変更): 照合の値が無ければ missing・店が無ければ no_place・同じ店なら unchanged・position と voted_at = now() を書いて changed。
--   上限(100 人)でも通る。
-- cancel(取り消し): 消して cancelled・無ければ missing。上限でも通る。
-- 戻り: 上の文字列。DB に置くのはニックネーム(保存した形)・照合の値・店の位置・時刻だけ(IP・アカウント・ブラウザの値は置かない)。
-- 持ち主の門(share_ok)は確かめない: 門を通らなければリストを作れないので、門の外でリストに投票できる経路は無い。
create function public.shared_list_vote(p_token text, p_nickname text, p_action text, p_position smallint default null)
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
    if p_position is null
       or not exists (select 1 from public.shared_list_places slp where slp.shared_list_id = v_list and slp.position = p_position) then
      return 'no_place';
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
  if p_position is null
     or not exists (select 1 from public.shared_list_places slp where slp.shared_list_id = v_list and slp.position = p_position) then
    return 'no_place';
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
revoke all on function public.shared_list_vote(text, text, text, smallint) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_vote(text, text, text, smallint) to anon;

-- 持ち主が店ごとの票の数と投票者を読む(0 を含む)。session_ok かつ share_ok かつ持ち主が JWT の sub のリストだけ。
-- voters は shared_list_view と同じ並び(投票した順)。照合の値・時刻は返さない。
create function public.shared_list_vote_counts(p_shared_list_id uuid)
returns table ("position" smallint, votes integer, voters text[])
language sql
stable
security definer
set search_path = ''
as $$
  select slp.position, vt.n, vt.names
    from public.shared_list_places slp
    join public.shared_lists s on s.id = slp.shared_list_id
    cross join lateral (
      select pg_catalog.count(*)::integer as n,
             coalesce(pg_catalog.array_agg(v.nickname order by v.voted_at, v.nickname_key), '{}'::text[]) as names
        from public.shared_list_votes v
       where v.shared_list_id = slp.shared_list_id and v.position = slp.position
    ) vt
   where private.session_ok()
     and private.share_ok()
     and s.id = p_shared_list_id
     and s.user_id = (select auth.jwt() ->> 'sub')
   order by slp.position
$$;
revoke all on function public.shared_list_vote_counts(uuid) from public, anon, authenticated, service_role;
grant execute on function public.shared_list_vote_counts(uuid) to authenticated;

-- ログインした人のまとめて保存。自分の保存(want_to_go)に、共有のリストの店を足すだけ。Google は呼ばない・places には触れない
-- (places の行は共有元の人が保存した時に確かめ済み)。既にある行は状態も出典も変えない(on conflict do nothing)。
-- 出典は、見えている物(URL の形のものと、その題)だけを写す。メモ(受け手の普段のメモにも、このリスト専用のメモにも)は写さない:
-- 専用のメモは「この会のための一時の文」で、受け手の普段のメモに混ぜると、一時の文が受け手の保存に残り続ける。
-- 戻り: added(新しく入った数)・already(既に在った数)。
-- リンクが無効(期限・停止・誤り)は shared_list_unavailable(SQLSTATE P0002)。profiles に本人の行が無ければ拒む。
create function public.import_shared_list(p_token text)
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
    select v_sub, sp.place_id, 'want_to_go'::public.saved_place_status,
           u.url,
           case when u.url is not null then sp.source_title end
      from public.shared_list_places slp
      join public.saved_places sp on sp.id = slp.saved_place_id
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
revoke all on function public.import_shared_list(text) from public, anon, authenticated, service_role;
grant execute on function public.import_shared_list(text) to authenticated;

-- 期限の消去(誰にも execute を付けない。pg_cron は job の所有者の権限で呼ぶ)。
create function private.purge_expired_shared_lists()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.shared_lists s where s.expires_at <= pg_catalog.now()
$$;
revoke all on function private.purge_expired_shared_lists() from public, anon, authenticated, service_role;

select cron.schedule(
  'purge_expired_shared_lists',
  '43 * * * *',
  $$select private.purge_expired_shared_lists();$$
);

-- PostgREST の pre-request(public.check_request)は、役割を切り替えた後にその役割で呼ばれる。anon が実行できないと
-- ログインなしの要求が全部落ちる。claim を見るだけで行を読まず、何も返さない。
-- ただし、anon が check_request を実行できない間は、anon の要求が一律に pre-request で落ちており、grant と RLS に加わる
-- 3 枚目の壁になっていた。この grant でその壁が外れるので、開ける前に、anon が届く public の物が想定どおり
-- (shared_list_view・shared_list_vote_status・shared_list_vote の 3 つだけ)かを、当てる DB で確かめる(本番の ACL が local と違った前例がある: 2026-07-29。違えば、この migration ごと止まる)。
do $$
declare
  v_fns text[];
  v_rels text[];
begin
  select coalesce(pg_catalog.array_agg(p.oid::pg_catalog.regprocedure::text order by p.oid::pg_catalog.regprocedure::text collate "C"), '{}')
    into v_fns
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_fns is distinct from array['shared_list_view(text)', 'shared_list_vote(text,text,text,smallint)', 'shared_list_vote_status(text,text)'] then
    raise exception 'anon reachable functions in public differ from expected: %', v_fns;
  end if;

  select coalesce(pg_catalog.array_agg(c.relname::text order by c.relname), '{}')
    into v_rels
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'v', 'm', 'f', 'p', 'S')
     and (pg_catalog.has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          or (c.relkind = 'S' and pg_catalog.has_sequence_privilege('anon', c.oid, 'USAGE, SELECT, UPDATE')));
  if v_rels <> '{}' then
    raise exception 'anon reachable relations in public: %', v_rels;
  end if;
end
$$;
grant execute on function public.check_request() to anon;
comment on function public.check_request is
  'PostgREST の pre-request の関数。Firebase の発行(iss が https://securetoken.google.com/ で始まる)のトークンが role authenticated 以外を名乗れば 403 で拒む(DB の役割 service_role は BYPASSRLS のため RLS では止まらない)。行は読まない。EXECUTE は anon・authenticated・service_role(anon はログインなしの一時リストの読みと投票のために 29 本目で足した)';

-- =============================
-- 4. コメント
-- =============================
comment on function private.share_ok() is
  '一時リストを開いてよい本人か。本人(JWT の sub)の user_agreements が規約 2 以上・ポリシー 5 以上で、legal_revisions に (terms, 2)・(privacy, 5) の行が在るときだけ真(効力の日時は見ない)。行が無い・user_agreements の行が無いは偽。shared_lists・shared_list_places の restrictive policy と shared_list_vote_counts が使う。EXECUTE は authenticated のみ';
comment on policy "shared_lists_gate" on public.shared_lists is '一時リストの門(restrictive・全操作)。private.share_ok() が真の本人にだけ、持ち主の policy が効く';
comment on policy "shared_list_places_gate" on public.shared_list_places is '一時リストの門(restrictive・全操作)。private.share_ok() が真の本人にだけ、持ち主の policy が効く';
comment on function public.shared_lists_open() is
  '一時リストの入口を出してよいか(session_ok かつ legal_revisions に (terms, 2)・(privacy, 5) の行が在る)。本人の同意は見ない(同意は作成するたびの確かめの窓で取る)。有効なログインでなければ false(拒否の例外にしない)。EXECUTE は authenticated のみ';
comment on function private.agree_share_terms() is
  '作成するたびの確かめの窓の同意(規約 2・ポリシー 5)を記録する。create_shared_list が最初に呼ぶ。下げない(番号が既に以上なら already)・user_agreements に行が無ければ unregistered・改定の行が片方でも無ければ P0002 share_terms_not_posted・有効なログインでなければ not authenticated。EXECUTE は authenticated のみ(private の schema は Data API に出ない)';
comment on function public.shared_list_view(text) is
  'ログインなしで一時リストを読む(anon だけが実行できる)。形が違う・行が無い・期限が過ぎた・退会の印がある値は 0 行(理由を区別しない)。返す列は list_name・expires_at・position・google_place_id・source_url・source_title・memo(このリスト専用のメモ)・votes(店ごとの票の数)・voters(その店の投票者のニックネームを投票した順に並べた配列)の 9 つだけ。照合の値と時刻は返さない。店が 0 の時は店の列が null の 1 行';
comment on function public.shared_list_vote_status(text, text) is
  'ログインなしの「次へ」の判定(anon だけが実行できる。書き込まない)。ニックネームを NFKC・前後の空白を除く・ASCII の英字だけ小文字で照合し、voted(その票の店の position つき)・full(無く、票が 100 人以上)・new を返す。無効なリンクは P0002 shared_list_unavailable・1〜15 字でない・許さない文字は 22023 invalid_nickname';
comment on function public.shared_list_vote(text, text, text, smallint) is
  'ログインなしで一時リストに投票・変更・取り消しする(anon だけが実行できる)。p_action は cast・change・cancel。1 人 1 票(照合は shared_list_vote_status と同じ)。リストごとの pg_advisory_xact_lock の中で数える。戻りは cast・taken・no_place・changed・unchanged・cancelled・missing。無効なリンクは P0002 shared_list_unavailable・100 人に達していれば新しい名前の cast は 54000 shared_list_vote_limit(変更と取り消しは通る)・名前と action の誤りは 22023';
comment on function public.shared_list_vote_counts(uuid) is
  '持ち主が自分の一時リストの店ごとの票の数と投票者のニックネームを読む(0 を含む)。session_ok かつ share_ok かつ持ち主のリストだけ。EXECUTE は authenticated のみ';
comment on function public.create_shared_list(text, integer, jsonb) is
  '一時リストを 1 回の呼び出し(1 つのトランザクション)で作る(SECURITY INVOKER。最初に private.agree_share_terms() で規約 2・ポリシー 5 への同意を記録する。RLS・門・CHECK・上限 2 個がそのまま効く)。p_items は {saved_place_id, memo} の配列(1〜20 個)・p_days は 1〜90。戻り id・token・expires_at。EXECUTE は authenticated のみ';
comment on function public.set_shared_list_expiry(uuid, integer) is
  '共有のリストの期限を、作った時刻から p_days 日(1〜90)に変える(SECURITY INVOKER)。期限の過ぎた行・他人の行・今より前になる日数は P0002 shared_list_unavailable。戻りは新しい期限。EXECUTE は authenticated のみ';
comment on function public.import_shared_list(text) is
  'ログインした人が共有のリストの店を自分の保存(want_to_go)にまとめて入れる。Google を呼ばず places に触れない。既にある行は変えない。出典は URL の形の物とその題だけ写す。戻り added・already。無効なリンクは P0002 shared_list_unavailable。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';
comment on function private.purge_expired_shared_lists() is
  '期限の過ぎた共有のリストを消す(子の行は cascade)。pg_cron が毎時 43 分に呼ぶ。誰にも execute を付けない';

notify pgrst, 'reload schema';

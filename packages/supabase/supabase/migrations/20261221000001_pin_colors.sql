-- pin-colors: ピンの色とリストの色分けのデータ(34 本目)。
--
-- 何を:
--   1. public.pin_settings(利用者ごとの設定: 行きたいの色・また行きたいの色・リストの分け方のモード)。
--      別の表にする理由: profiles の列にすると、authenticated が持つ profiles の update の grant を通って、同意していない人も REST で書ける。
--      止めるには profiles の grant の付け直しか restrictive policy が要り、今動いているユーザー名・言語の書込に触れる。
--      新しい表なら grant と門を最初から宣言で決められる(lists と同じ形)。退会は profiles への外部キー(cascade)で消える。
--      色の null = 既定(今の藍・金のトークンの値そのまま)。既定の色は DB に書かない(行が無い人も既定)。
--   2. public.lists.color(リストの色。null = 色なし。icon はそのまま残す = アイコンと色の切り替えで消えない)。
--   3. private.pin_color_ok()(ピンの色の機能を開いてよい本人か)。lists_ok() の写しで、条件はポリシー 7 以上。
--      真になるのは、本人の user_agreements の agreed_privacy_version が 7 以上で、legal_revisions に ('privacy', 7) の行が在り、
--      その effective_at <= now() のときだけ。行が無い(この migration だけを当てた間)・適用の前・user_agreements の行が無いは偽(fail-closed)。
--   4. pin_settings の RLS: 持ち主の policy 3 本(select・insert・update。delete は作らない。退会の cascade は policy を通らない)と、
--      restrictive の門 pin_settings_gate 1 本(session_ok と pin_color_ok)。grant は authenticated に select・insert・update だけ。
--   5. private.guard_list_color()(トリガー): lists.color を書く(insert で color 付き・update で color が変わる)時だけ pin_color_ok() を見て、
--      偽なら 42501。塞ぐ損: 改定に同意していない人が REST で lists.color を書き、同意していない取り扱いが始まる。
--      色を変えない書込(2.3.0 と今の web の作成・名前・アイコンの変更)は見ないので、今のクライアントは壊れない。
--   6. public.pin_settings_state()(読みの関数): 「出すか」と「値」を 1 回の問い合わせで必ず 1 行で返す。門が偽なら既定だけを返す。
-- 2.3.0 と今の web に効かない理由: 今のクライアントの lists の読みは列を名指し(id, name, icon, created_at)で color を読まず、
--   書きは name・icon だけ。新しい表と関数は読まない。この migration は追加だけで、既存の行・列・policy・関数は変えない。
-- SECURITY DEFINER は search_path を固定し、public・anon・authenticated・service_role の execute を revoke してから authenticated だけに grant する。
-- 公開済みの migration は書き換えない(新規 1 本)。改定の行(ポリシー 7)は別の migration(35 本目)。行が無い間は門は全員に偽。

-- =============================
-- 1. 表と列
-- =============================
create table public.pin_settings (
  user_id text primary key references public.profiles(id) on delete cascade,
  want_to_go_color text check (want_to_go_color is null or want_to_go_color ~ '^#[0-9A-F]{6}$'),
  visit_again_color text check (visit_again_color is null or visit_again_color ~ '^#[0-9A-F]{6}$'),
  list_mode text not null default 'icon' check (list_mode in ('icon', 'color')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_pin_settings_updated_at before update on public.pin_settings
  for each row execute function public.set_updated_at();

alter table public.lists
  add column color text check (color is null or color ~ '^#[0-9A-F]{6}$');

-- =============================
-- 2. 門(private.pin_color_ok)
-- =============================
-- 引数なし・本人は JWT の sub から決める(呼ぶ側から ID を受けない)。stable は 1 文の中で now() が変わらないため。
create function private.pin_color_ok()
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
       and coalesce(a.agreed_privacy_version, 0) >= 7
       and exists (
         select 1 from private.legal_revisions r
          where r.doc = 'privacy' and r.version = 7 and r.effective_at <= now()
       )
  )
$$;
revoke all on function private.pin_color_ok() from public, anon, authenticated, service_role;
grant execute on function private.pin_color_ok() to authenticated;

-- =============================
-- 3. RLS(pin_settings)
-- =============================
alter table public.pin_settings enable row level security;

create policy "pin_settings_select_own" on public.pin_settings for select to authenticated
  using ((select private.session_ok()) and pin_settings.user_id = (select auth.jwt() ->> 'sub'));
create policy "pin_settings_insert_own" on public.pin_settings for insert to authenticated
  with check ((select private.session_ok()) and pin_settings.user_id = (select auth.jwt() ->> 'sub'));
create policy "pin_settings_update_own" on public.pin_settings for update to authenticated
  using ((select private.session_ok()) and pin_settings.user_id = (select auth.jwt() ->> 'sub'))
  with check ((select private.session_ok()) and pin_settings.user_id = (select auth.jwt() ->> 'sub'));

-- restrictive は上の permissive と AND で合わさる。画面・Server Action・mobile の REST のどれも、ここで止まる。
-- 条件は他の policy と同じく session_ok を先に持つ(10_session_ok の「全ての policy の条件に session_ok」の契約)。
create policy "pin_settings_gate" on public.pin_settings as restrictive for all to authenticated
  using ((select private.session_ok()) and (select private.pin_color_ok()))
  with check ((select private.session_ok()) and (select private.pin_color_ok()));

revoke all on table public.pin_settings from public, anon, authenticated, service_role;
grant select, insert, update on table public.pin_settings to authenticated;

-- =============================
-- 4. lists.color の書込の門(トリガー)
-- =============================
-- SECURITY INVOKER・search_path は空・execute は誰にも付けない(トリガーの発火時に EXECUTE は再検査されない。enforce_list_limit と同じ)。
-- insert で color 付き・update で color が変わる時だけ門を見る。色を変えない書込(今のクライアントの名前・アイコンの変更・作成)は見ない。
create function private.guard_list_color()
returns trigger
language plpgsql
set search_path = ''
as $f$
begin
  if (tg_op = 'INSERT' and new.color is not null)
     or (tg_op = 'UPDATE' and new.color is distinct from old.color) then
    if not (select private.pin_color_ok()) then
      raise exception 'pin_color_closed' using errcode = '42501';
    end if;
  end if;
  return new;
end
$f$;
revoke all on function private.guard_list_color() from public, anon, authenticated, service_role;
create trigger trg_lists_color_guard before insert or update on public.lists
  for each row execute function private.guard_list_color();

-- =============================
-- 5. 読みの関数(public.pin_settings_state)
-- =============================
-- 戻りは必ず 1 行。pin_open は門(private.pin_color_ok)。門が偽なら既定(色 2 つ null・'icon')だけを返し、同意していない人に設定の値を返さない。
-- 列名は pin_open(open は plpgsql の語)。本人は JWT の sub から決める。有効なログインでなければ not authenticated(agreement_state と同じ)。
create function public.pin_settings_state()
returns table (
  pin_open boolean,
  want_to_go_color text,
  visit_again_color text,
  list_mode text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub text;
begin
  if not private.session_ok() then
    raise exception 'not authenticated';
  end if;
  v_sub := auth.jwt() ->> 'sub';

  want_to_go_color := null;
  visit_again_color := null;
  list_mode := 'icon';
  pin_open := private.pin_color_ok();
  if not pin_open then
    return next;
    return;
  end if;

  select s.want_to_go_color, s.visit_again_color, s.list_mode
    into want_to_go_color, visit_again_color, list_mode
    from public.pin_settings s
   where s.user_id = v_sub;
  if not found then
    want_to_go_color := null;
    visit_again_color := null;
    list_mode := 'icon';
  end if;
  return next;
end;
$$;
revoke all on function public.pin_settings_state() from public, anon, authenticated, service_role;
grant execute on function public.pin_settings_state() to authenticated;

-- =============================
-- 6. コメント
-- =============================
comment on table public.pin_settings is '利用者ごとの表示の設定(行きたい・また行きたいのピンの色・リストの分け方のモード)。本人だけが読み書きできる(門 private.pin_color_ok が真のときだけ)。行が無い人は既定。profiles の削除に連なって消える';
comment on column public.pin_settings.user_id is '持ち主(Firebase uid)。RLS は auth.jwt() の sub と一致する行だけ';
comment on column public.pin_settings.want_to_go_color is '行きたいのピンの色(#RRGGBB・大文字)。null は既定(今の藍)。CHECK と shared の Zod(hexColorSchema)は同じ式';
comment on column public.pin_settings.visit_again_color is 'また行きたいのピンの色(#RRGGBB・大文字)。null は既定(今の金)。CHECK と shared の Zod は同じ式';
comment on column public.pin_settings.list_mode is 'リストの分け方のモード。icon(既定・今のまま)か color。icon と color の両方を持つリストは、切り替えても消えない';
comment on column public.lists.color is 'リストの色(#RRGGBB・大文字)。null は色なし。icon の列はそのまま残す。書込は private.guard_list_color が門(pin_color_ok)で止める。CHECK と shared の Zod は同じ式';
comment on function private.pin_color_ok() is
  'ピンの色の機能を開いてよい本人か。本人(JWT の sub)の user_agreements の agreed_privacy_version が 7 以上で、legal_revisions に (privacy, 7) の行が在り effective_at <= now() のときだけ真。行が無い・適用の前・user_agreements の行が無いは偽。pin_settings の restrictive policy・lists.color のトリガー・pin_settings_state が使う。EXECUTE は authenticated のみ';
comment on function private.guard_list_color() is 'lists.color の書込の門(トリガー関数・SECURITY INVOKER)。insert で color 付き・update で color が変わる時だけ pin_color_ok() を見て、偽なら 42501(pin_color_closed)。EXECUTE は誰にも付けない';
comment on policy "pin_settings_gate" on public.pin_settings is 'ピンの色の門(restrictive・全操作)。private.pin_color_ok() が真の本人にだけ、持ち主の policy が効く';
comment on function public.pin_settings_state() is
  'ピンの色の設定を必ず 1 行で返す。pin_open は private.pin_color_ok()。偽なら色 2 つ null・list_mode は icon。真なら本人の pin_settings の行(無ければ色 2 つ null・icon)。有効なログインでなければ not authenticated。EXECUTE は authenticated のみ';

notify pgrst, 'reload schema';

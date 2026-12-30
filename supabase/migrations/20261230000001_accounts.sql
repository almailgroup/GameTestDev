-- Nation 965 accounts.
-- A player is a username (small letters only) and four digits the system gives: ahmad#4478.
-- Playing alone needs none of this; only joining the online session does.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Words a username may not hold. The list itself lives only in the database.
-- anywhere: refused inside a longer name too; otherwise only as the whole name.
create table private.blocked_words (
  word text primary key check (word ~ '^[a-z]+$'),
  anywhere boolean not null default false
);
alter table private.blocked_words enable row level security;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[a-z]{3,16}$'),
  tag text not null check (tag ~ '^[0-9]{4}$'),
  created_at timestamptz not null default now(),
  username_changed_at timestamptz,
  unique (username, tag)
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
create policy "players see their own account" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

-- 'ok', 'letters' (something other than small letters), 'length' or 'blocked'
create function private.username_problem(name text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when name is null or name !~ '^[a-z]+$' then 'letters'
    when length(name) not between 3 and 16 then 'length'
    when exists (select 1 from private.blocked_words b
      where name = b.word or (b.anywhere and position(b.word in name) > 0)) then 'blocked'
    else 'ok' end
$$;

-- four free digits for a name, picked at random; null when all ten thousand are taken
create function private.free_tag(name text) returns text
language sql volatile security definer set search_path = '' as $$
  select t from (select lpad(n::text, 4, '0') as t from generate_series(0, 9999) n) d
  where not exists (select 1 from public.profiles p where p.username = name and p.tag = d.t)
  order by random() limit 1
$$;

-- every new account gets its player the moment it is made
create function private.new_player() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  name text := new.raw_user_meta_data ->> 'username';
  why text := private.username_problem(name);
  digits text;
begin
  if why <> 'ok' then raise exception 'username_%', why; end if;
  perform pg_advisory_xact_lock(hashtextextended(name, 965));
  digits := private.free_tag(name);
  if digits is null then raise exception 'username_full'; end if;
  insert into public.profiles (id, username, tag) values (new.id, name, digits);
  return new;
end $$;
create trigger new_player after insert on auth.users
  for each row execute function private.new_player();

-- the sign-up form asks this while a name is being typed
create function public.check_username(name text) returns text
language sql stable security definer set search_path = '' as $$
  select private.username_problem(name)
$$;

-- a new name once every 30 days; the digits stay when they are free
create function public.change_username(name text) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  why text := private.username_problem(name);
  digits text;
begin
  select * into me from public.profiles where id = (select auth.uid()) for update;
  if me.id is null then raise exception 'not_signed_in'; end if;
  if why <> 'ok' then raise exception 'username_%', why; end if;
  if me.username = name then raise exception 'username_same'; end if;
  if me.username_changed_at > now() - interval '30 days' then raise exception 'username_too_soon'; end if;
  perform pg_advisory_xact_lock(hashtextextended(name, 965));
  digits := me.tag;
  if exists (select 1 from public.profiles p where p.username = name and p.tag = digits) then
    digits := private.free_tag(name);
  end if;
  if digits is null then raise exception 'username_full'; end if;
  update public.profiles set username = name, tag = digits, username_changed_at = now()
    where id = me.id returning * into me;
  return me;
end $$;

-- Signing in with ahmad#4478: only the login function on the server may ask whose it is,
-- and it is told no more than ten times in a quarter of an hour for one player.
create table private.login_tries (
  who text not null,
  at timestamptz not null default now()
);
create index login_tries_who on private.login_tries (who, at);
alter table private.login_tries enable row level security;

create function public.login_email(name text, digits text) returns text
language plpgsql security definer set search_path = '' as $$
declare key text := name || '#' || digits;
begin
  delete from private.login_tries where at < now() - interval '1 day';
  if (select count(*) from private.login_tries where who = key and at > now() - interval '15 minutes') >= 10 then
    raise exception 'too_many_tries';
  end if;
  insert into private.login_tries (who) values (key);
  return (select u.email from public.profiles p join auth.users u on u.id = p.id
    where p.username = name and p.tag = digits);
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.check_username(text), public.change_username(text), public.login_email(text, text)
  from public, anon, authenticated;
grant execute on function public.check_username(text) to anon, authenticated;
grant execute on function public.change_username(text) to authenticated;
grant execute on function public.login_email(text, text) to service_role;

-- four free digits for a name, picked at random; null when all are taken. 7777 is the owner's, and never given out
create or replace function private.free_tag(name text) returns text
language sql volatile security definer set search_path = '' as $$
  select t from (select lpad(n::text, 4, '0') as t from generate_series(0, 9999) n) d
  where d.t <> '7777' and not exists (select 1 from public.profiles p where p.username = name and p.tag = d.t)
  order by random() limit 1
$$;

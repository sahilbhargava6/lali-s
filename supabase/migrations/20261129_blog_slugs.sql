-- Blog URL slugs: /blog/<slug>.
-- Run once in Supabase > SQL Editor. Safe to run more than once.
-- Can be run before or after deploying the website update: the site keeps working either way.

-- 1. Slug column
alter table public.blogs add column if not exists slug text;

-- 2. Give existing posts a slug made from their title (duplicates get -2, -3, ...)
with generated as (
  select
    id,
    created_at,
    coalesce(nullif(trim(both '-' from left(regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g'), 80)), ''), 'post') as base
  from public.blogs
  where slug is null
),
numbered as (
  select id, case when n = 1 then base else base || '-' || n end as candidate
  from (select id, base, row_number() over (partition by base order by created_at) as n from generated) g
)
update public.blogs b
set slug = numbered.candidate
from numbered
where b.id = numbered.id
  and not exists (select 1 from public.blogs other where other.slug = numbered.candidate);

-- Any post whose slug would clash with one already in use gets its short id appended
update public.blogs
set slug = coalesce(nullif(trim(both '-' from left(regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g'), 70)), ''), 'post')
  || '-' || left(id::text, 8)
where slug is null;

-- 3. Slugs must be unique and URL-safe
create unique index if not exists blogs_slug_key on public.blogs (slug);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'blogs_slug_format') then
    alter table public.blogs
      add constraint blogs_slug_format check (slug is null or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
  end if;
end $$;

-- 4. Make the API see the new column immediately
notify pgrst, 'reload schema';

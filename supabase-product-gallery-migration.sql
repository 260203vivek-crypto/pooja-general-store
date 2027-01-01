alter table public.products
  add column if not exists image_urls jsonb not null default '[]'::jsonb;
alter table public.products
  add column if not exists description text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_image_urls_max_three'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_image_urls_max_three check (
        case
          when jsonb_typeof(image_urls) = 'array' then jsonb_array_length(image_urls) <= 3
          else false
        end
      );
  end if;
end;
$$;

create or replace function public.get_store_product_categories()
returns setof text
language sql
stable
set search_path = public
as $$
  select distinct category
  from public.products
  where active and nullif(trim(category), '') is not null
  order by category;
$$;
revoke all on function public.get_store_product_categories() from public;
grant execute on function public.get_store_product_categories() to anon, authenticated;

notify pgrst, 'reload schema';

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

create or replace function public.create_store_order(
  p_customer_name text,
  p_customer_address text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_order_id bigint;
  v_tracking_code uuid;
  v_subtotal numeric(12, 2);
  v_delivery_fee numeric(12, 2);
begin
  if length(trim(coalesce(p_customer_name, ''))) not between 1 and 120 then
    raise exception 'Customer name is required (up to 120 characters).';
  end if;
  if length(trim(coalesce(p_customer_address, ''))) not between 1 and 500 then
    raise exception 'Delivery address is required (up to 500 characters).';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be a list.';
  end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'Order must contain between 1 and 100 different products.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as requested(id bigint, quantity integer)
    left join public.products as product
      on product.id = requested.id and product.active
    where requested.id is null
      or requested.quantity is null
      or requested.quantity < 1
      or requested.quantity > 10000
      or product.id is null
  ) then
    raise exception 'An item is unavailable or has an invalid quantity. Refresh the catalog and try again.';
  end if;

  if exists (
    select requested.id
    from jsonb_to_recordset(p_items) as requested(id bigint, quantity integer)
    group by requested.id
    having count(*) > 1
  ) then
    raise exception 'Each product can appear only once in an order.';
  end if;

  perform 1
  from jsonb_to_recordset(p_items) as requested(id bigint, quantity integer)
  join public.products as product on product.id = requested.id
  order by product.id
  for update of product;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as requested(id bigint, quantity integer)
    join public.products as product on product.id = requested.id
    where product.stock_quantity is not null
      and product.stock_quantity < requested.quantity
  ) then
    raise exception 'Not enough stock is available for one or more products.';
  end if;

  select round(coalesce(sum(
    (case
      when product.offer_price is not null
        and product.offer_price >= 0
        and product.offer_price < product.price then product.offer_price
      else product.price
    end) * requested.quantity
  ), 0), 2)
  into v_subtotal
  from jsonb_to_recordset(p_items) as requested(id bigint, quantity integer)
  join public.products as product on product.id = requested.id and product.active;

  select coalesce(nullif(value, '')::numeric, 0)
  into v_delivery_fee
  from public.store_settings
  where key = 'delivery_fee';
  v_delivery_fee := coalesce(v_delivery_fee, 0);
  if v_delivery_fee < 0 then
    raise exception 'Delivery charge cannot be negative.';
  end if;

  insert into public.store_orders (
    customer_name, customer_address, subtotal, delivery_fee, total
  ) values (
    trim(p_customer_name), trim(p_customer_address), v_subtotal, v_delivery_fee,
    v_subtotal + v_delivery_fee
  )
  returning id, tracking_code into v_order_id, v_tracking_code;

  insert into public.store_order_items (
    order_id, product_id, product_name, sku, unit, quantity, unit_price, line_total
  )
  select
    v_order_id,
    product.id,
    product.name,
    product.sku,
    product.unit,
    requested.quantity,
    case
      when product.offer_price is not null
        and product.offer_price >= 0
        and product.offer_price < product.price then product.offer_price
      else product.price
    end,
    round((
      case
        when product.offer_price is not null
          and product.offer_price >= 0
          and product.offer_price < product.price then product.offer_price
        else product.price
      end
    ) * requested.quantity, 2)
  from jsonb_to_recordset(p_items) as requested(id bigint, quantity integer)
  join public.products as product on product.id = requested.id and product.active;

  return jsonb_build_object(
    'tracking_code', v_tracking_code,
    'subtotal', v_subtotal,
    'delivery_fee', v_delivery_fee,
    'total', v_subtotal + v_delivery_fee,
    'items', (
      select jsonb_agg(jsonb_build_object(
        'name', product_name,
        'unit', unit,
        'quantity', quantity,
        'unit_price', unit_price,
        'line_total', line_total
      ) order by id)
      from public.store_order_items
      where order_id = v_order_id
    )
  );
end;
$$;

revoke all on function public.create_store_order(text, text, jsonb) from public;
grant execute on function public.create_store_order(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

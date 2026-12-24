# Supabase setup for Pooja General Store

The shop uses the Supabase project URL and publishable key in `supabase.js`.
The publishable key is intended for browser use; never add a `service_role` or
secret key to this website.

## Database setup and updates

1. Open the Supabase project and choose **SQL Editor → New query**.
2. Copy all of `supabase-setup.sql` into the query and choose **Run**. If the
   shop was set up earlier, run the updated SQL again to add stock, offer,
   delivery settings, order tracking, and inventory indexes; the script
   preserves existing products.
3. In **Authentication → Users**, add the shop owner's email and a new password.
4. In SQL Editor, run the following after replacing the email with that user's
   email address:

   ```sql
   insert into public.store_admins (user_id)
   select id from auth.users where email = 'YOUR_ADMIN_EMAIL'
   on conflict do nothing;
   ```

Only users listed in `store_admins` can add, edit, or delete products and upload
photos. Customers can read active products and public product photos.
Order customer names and addresses are visible only to store admins; customers
need the private order reference from their WhatsApp message to check status.

## Adding products

- Sign in at `/admin.html` with the email and password created in Supabase.
- Add products one at a time and select a photo from the phone. Photos must be
  JPEG, PNG, WebP, or GIF and no larger than 10 MB.
- For a large initial list, use CSV import in the admin page. The CSV needs
  `Name` and `Price`; it can also include
  `Product ID`, `Category`, `Unit`, `Image URL`, `Available`, `Stock`, and
  `Offer Price`. Existing products with the same Product ID are updated; new
  IDs are inserted.
- A CSV `Image URL` must already be publicly viewable. To upload a new photo
  from the phone, use the product form instead.
- In the product form, set stock to `0` to show the item as out of stock and
  disable ordering. Leave stock blank when you do not want to track quantity.
  Add an optional offer price below the regular price for a sale badge.
- Update shop hours, delivery area, and delivery charge in **Delivery aur shop
  timings**. Customers can then submit their name and address with a WhatsApp
  order. Each order is saved first and gets a private reference code; customers
  can use that code on the shop page to check its status.
- New orders appear on the admin page. Confirming an order deducts tracked
  stock; cancelling a confirmed order restores it. Move orders through
  confirmed, preparing, ready, and delivered in the admin page.

The public shop reads the same database, so active product changes are shared
with customers within about 30 seconds. Customer pages fetch 24 products at a
time; the admin list fetches 100 at a time and searches in the database. There
is no application limit of 10,000 products, though practical capacity and
response times depend on the Supabase plan and the size of product photos/CSV
data. Rerun `supabase-setup.sql` after updates to apply its additive columns
and search indexes.

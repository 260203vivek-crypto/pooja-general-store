# Supabase setup for Pooja General Store

The shop uses the Supabase project URL and publishable key in `supabase.js`.
The publishable key is intended for browser use; never add a `service_role` or
secret key to this website.

## One-time database setup

1. Open the Supabase project and choose **SQL Editor → New query**.
2. Copy all of `supabase-setup.sql` into the query and choose **Run**.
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

## Adding products

- Sign in at `/admin.html` with the email and password created in Supabase.
- Add products one at a time and select a photo from the phone. Photos must be
  JPEG, PNG, WebP, or GIF and no larger than 10 MB.
- For a large initial list, use **10,000 products CSV se import karein** in the
  admin page. The CSV needs `Name` and `Price`; it can also include
  `Product ID`, `Category`, `Unit`, `Image URL`, and `Available`. Existing
  products with the same Product ID are updated; new IDs are inserted.
- A CSV `Image URL` must already be publicly viewable. To upload a new photo
  from the phone, use the product form instead.

The public shop reads the same database, so active product changes are shared
with customers after they reload the shop page.

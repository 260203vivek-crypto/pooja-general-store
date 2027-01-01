# Supabase setup for Pooja General Store

The shop uses the Supabase project URL and publishable key in `supabase.js`.
The publishable key is intended for browser use; never add a `service_role` or
secret key to this website.

## Database setup and updates

1. Open the Supabase project and choose **SQL Editor → New query**.
2. For an existing shop, run `supabase-product-gallery-migration.sql` when
   product gallery fields are missing, then run
   `supabase-commerce-migration.sql` for phone/pincode checkout, payment
   tracking, coupons, delivery rules, and sales/stock reports. Then run
   `supabase-storefront-upgrades-migration.sql` for verified reviews, pickup,
   delivery slots, and expanded sales analytics. For a new database, run
   `supabase-setup.sql`, then both migrations; the setup script also contains
   100 demo catalog rows.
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
Order customer names, phone numbers, and addresses are visible only to store
admins; customers need the private order reference from their WhatsApp message
to check status.

## Adding products

- Sign in at `/admin.html` with the email and password created in Supabase.
- Add products one at a time, choose a category (or enter a new one), and
  select up to three photos. Photos must be JPEG, PNG, WebP, or GIF and no
  larger than 10 MB each. Customers can open a product to browse its photos,
  description, price, and offer.
- The category list includes **Medical**; only add pharmacy products from a
  verified, current supplier inventory and follow local medicine-sale rules.
- For a large initial list, use CSV import in the admin page. The CSV needs
  `Name` and `Price`; it can also include
  `Product ID`, `Category`, `Unit`, `Description`, `Image URL`, `Image URLs`,
  `Available`, `Stock`, and `Offer Price`. `Image URLs` accepts up to three
  public URLs separated by `|`. Existing products with the same Product ID
  are updated; new IDs are inserted.
- Download the blank `products-import-template.csv` from the admin page rather
  than importing the example/demo products in `products-template.csv`.
- CSV image URLs must already be publicly viewable. To upload photos from a
  phone or computer, use the product form instead.
- In the product form, set stock to `0` to show the item as out of stock and
  disable ordering. Leave stock blank when you do not want to track quantity.
  Add an optional offer price below the regular price to show the savings and
  discount percentage to customers.
- Update shop hours, delivery area, and delivery charge in **Delivery aur shop
  timings**. Customers can then submit their name and address with a WhatsApp
  order. Each order is saved first and gets a private reference code; customers
  can use that code on the shop page to check its status.
- New orders appear on the admin page. Confirming an order deducts tracked
  stock; cancelling a confirmed order restores it. Move orders through
  confirmed, preparing, ready, and delivered in the admin page.
- Configure the store phone, address, UPI ID/optional QR image, minimum order, low-stock
  threshold, and return/exchange policy in admin settings. UPI is available
  only after a valid UPI ID is saved. Payments are manually verified by the
  admin; no payment gateway or automatic payment verification is configured.
- Optional delivery zone charges use one `pincode:charge` per line, for
  example `481001:20`. If any zones are listed, checkout is available only for
  those pincodes; otherwise the general delivery charge applies.
- Manage coupons in the admin coupon section. Coupons support percentage or
  fixed discounts, minimum cart amounts, optional discount caps, usage limits,
  start times, and expiry times. The database validates the coupon again when
  an order is saved.
- Customers can review only items from delivered orders by entering their
  private order reference. Reviews stay private until an admin approves them.
- Add one offer banner, an exact Google Maps share link, and optional delivery
  windows in store settings. Delivery slots are offered for the next seven
  days; store pickup has no delivery charge.
- The admin report counts delivered orders as sales and shows products at or
  below the configured stock threshold. The CSV export includes customer
  contact/address details; keep downloaded files private.
- The admin can download a private JSON backup of products, orders, coupons,
  settings, and reviews. It contains customer contact and address data; store
  it securely. This is a manual download, not an automated Supabase backup.
- Loyalty points and referral rewards remain disabled until verified customer
  phone sign-in is configured. Do not enable rewards based only on an unverified
  phone number.

The public shop reads the same database, so active product changes are shared
with customers within about 30 seconds. Customer pages fetch 24 products at a
time; the admin list fetches 100 at a time and searches in the database. The
CSV importer has no fixed 10,000-product cap, imports in batches, and reports
progress; 100,000 rows will take many requests, and practical capacity and
response times depend on the Supabase plan and the size of product photos/CSV
data. Product category filters are populated from active products. For an
existing shop, run `supabase-product-gallery-migration.sql` when the gallery
schema is missing and `supabase-commerce-migration.sql` for the new
checkout/report features; avoid rerunning the full setup script on a live
catalog. Run `supabase-storefront-upgrades-migration.sql` after the commerce
migration before using reviews, pickup, or delivery slots.

Installed apps check for new versions when opened or brought back into view.
An update notice appears and reloads the app only after the customer taps it.
The first rollout from older cached versions may activate automatically once;
later releases use the update notice.

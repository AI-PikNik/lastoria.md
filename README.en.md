# La Storia — pizzeria website with an admin panel

🇷🇺 [Русская версия](README.md) · 📘 User guide: [English](docs/user-guide.en.md) / [Русский](docs/user-guide.ru.md)

A production-ready pizzeria website for the Moldovan market: a public catalog
with cart and checkout **in 4 languages** (Romanian, Russian, English, Italian)
styled as a vintage Italian poster, plus a private admin panel (in Russian) for
managing the catalog, translations, delivery, promotions, orders, stock, ad links
and analytics.

This README has two parts:

1. **[Running on your computer](#running-on-your-computer-for-developers)** — for a developer working on the code.
2. **[Running the site on a server with aaPanel](#running-the-site-on-a-server-with-aapanel)** — a step-by-step guide for a site owner without IT experience, done mostly through the web panel's buttons with very few console commands.

If you just want to put the site online, go straight to the second part. How to
*use* the admin panel is described in the [user guide](docs/user-guide.en.md). The
same guide opens inside the admin panel: the «Руководство» (User guide) menu item
and the “?” button in the header. The admin language is RU / EN, switched in the
header (English dictionary: `lib/admin-i18n/en.ts`; untranslated strings:
`node scripts/i18n-keys.mjs`).

## Contents

- [Tech stack](#tech-stack)
- [What lives where](#what-lives-where-for-non-developers)
- **Running on your computer**
  - [1. Start PostgreSQL locally](#1-start-postgresql-locally)
  - [2. Environment variables](#2-environment-variables)
  - [3. Dependencies, migrations and seed data](#3-dependencies-migrations-and-seed-data)
  - [4. Staff: administrators, hall managers, operators](#4-staff-administrators-hall-managers-operators)
  - [4.1. Editing site texts](#41-editing-site-texts)
  - [4.2. Orders and customers](#42-orders-and-customers)
  - [4.3. Stock](#43-stock)
  - [4.4. Activity log and notifications](#44-activity-log-and-notifications)
  - [4.5. Promotions](#45-promotions)
  - [4.6. Links and QR codes](#46-links-and-qr-codes)
  - [4.7. Export to 1C and accounting systems](#47-export-to-1c-and-accounting-systems)
  - [5. Telegram bot](#5-telegram-bot)
  - [6. E-mail: own server, Resend or console](#6-e-mail-own-server-resend-or-console)
  - [7. Languages, SEO, hreflang, JSON-LD, llms.txt](#7-languages-seo-hreflang-json-ld-llmstxt)
  - [8. Tests](#8-tests)
  - [8.1. Site theme](#81-site-theme)
  - [9. File uploads](#9-file-uploads)
  - [10. Rate limiting](#10-rate-limiting)
  - [11. Capacity and scaling](#11-capacity-and-scaling)
- **Running the site on a server with aaPanel**
  - [Step 1. aaPanel plugins](#step-1-aapanel-plugins)
  - [Step 2. PostgreSQL with Docker Manager](#step-2-postgresql-with-docker-manager)
  - [Step 3. Upload the project](#step-3-upload-the-project)
  - [Step 4. Configure .env](#step-4-configure-env)
  - [Step 5. Node.js project](#step-5-nodejs-project)
  - [Step 5.1. Project commands](#step-51-project-commands)
  - [Step 6. Prepare the database](#step-6-prepare-the-database)
  - [Step 7. Start the site](#step-7-start-the-site)
  - [Step 8. Domain and SSL](#step-8-domain-and-ssl)
    - [Step 8.1. HTTP/2](#step-81-http2-faster-loading-pagespeed-modern-http)
  - [Step 9. Check](#step-9-check)
  - [Step 10. Photos not saving / files not found](#step-10-photos-not-saving--files-not-found)
  - [Node.js 24 and security](#nodejs-24-and-security)
  - [Updating the site](#updating-the-site)
- [Project structure](#project-structure)
- [Out of scope](#out-of-scope)
- [Known assumptions](#known-assumptions)

## Tech stack

- **Next.js 16 (App Router)** + TypeScript (strict)
- **next-intl 4** — 4 site languages: `ro` (default, no prefix), `/ru`, `/en`, `/it`
- **Tailwind CSS v4** + own shadcn/ui-style components
- **Prisma 7 + PostgreSQL** (driver adapter `@prisma/adapter-pg`)
- **NextAuth v5 (Credentials)** — sign-in for `/admin` only
- **Zod** — validation of all forms and actions
- **Recharts** — admin charts
- E-mail: **own SMTP server**, **Resend**, or console logging (dev)
- **Telegram Bot API** — order and stock notifications
- Product photos: **stored on the site's own server** by default, optionally an S3-compatible bucket
- **DB-IP Lite** (built in, CC BY 4.0) — visitor country for link analytics, no external service
- **Vitest** — unit tests: pricing and promotions, limits, order statuses, languages and fallbacks, phones, consent, SEO, delivery, stock, links, export

## What lives where (for non-developers)

| Folder/file | What's there | Do you need to touch it? |
| --- | --- | --- |
| **`public/uploads/`** | **All uploaded product photos**. Copy this folder to back up images. | Only for backups — photos are uploaded through the admin |
| **`.env`** | Site settings and secrets: database address, admin login, Telegram and e-mail keys. | Yes, once during setup |
| **`theme/`** | **Site look ("template")**: colours (`tokens.css`), fonts (`fonts.ts`), decor (`decor.css`, `decor/`). | Only a designer/developer re-styling the site |
| **`messages/`** | Base interface texts in 4 languages. | No — texts are edited in the admin: **Translations** |
| **`docs/`** | User guide in English and Russian, screenshots. | Read it |
| **`scripts/aapanel-update.sh`** | All-in-one server script: install, database update, build, permissions. | Run on install and on every update (step 6) |
| `.env.example` | Settings template you copy to `.env`. | Copy once |
| `app/`, `components/`, `lib/` | Program code. | **No** |
| `prisma/` | Database structure and demo data. | **No** |
| `prisma/migrations/` | Database change history used on updates. | **No — never delete it** |
| `node_modules/` | Libraries, created on install. | **No.** Safe to delete if something breaks — it is rebuilt |

In short: **photos are in `public/uploads`, secrets and settings in `.env`,
everything else is code you don't need to touch.**

---

# Running on your computer (for developers)

## 1. Start PostgreSQL locally

Any PostgreSQL 14+. The easiest is Docker:

```bash
docker run --name lastoria-postgres \
  -e POSTGRES_USER=lastoria \
  -e POSTGRES_PASSWORD=lastoria \
  -e POSTGRES_DB=lastoria \
  -p 5432:5432 -d postgres:16
```

Or a local PostgreSQL (Ubuntu/Debian):

```bash
sudo service postgresql start
sudo -u postgres psql -c "CREATE USER lastoria WITH PASSWORD 'lastoria' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE lastoria OWNER lastoria;"
```

## 2. Environment variables

Copy `.env.example` to `.env` and fill it in:

```bash
cp .env.example .env
```

"How to apply" — what to do on the server after changing a value in `.env`:

- **Restart** — the Restart button on the aaPanel Node project card (the site
  re-reads `.env` on start);
- **update** — `bash scripts/aapanel-update.sh --no-seed`, then Restart: the value
  is baked in at build time, Restart alone is not enough;
- **admin:sync** — `npm run admin:sync` (or the update script); the value is
  written to the database, no Restart needed.

| Variable | Purpose | How to apply |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection string | Restart; a new **empty** database — update (creates tables) |
| `NEXT_PUBLIC_SITE_URL` | public site address: links in e-mails and Telegram, sitemap, canonical, hreflang, OG, trusted Server Actions origin behind a proxy | **update** |
| `PORT` | site port, default 3000. Must match **Port** on the aaPanel project card. A `PORT` in the process environment wins; the start log says which port and where it came from | Restart |
| `AUTH_SECRET` | admin sign-in secret — any long random string (`openssl rand -base64 32`, or just type 40+ random characters). Changing it signs everyone out; reconnect the bot: Settings → Notifications → "Connect bot to site" | Restart |
| `AUTH_URL` | site address for admin sign-in (same as `NEXT_PUBLIC_SITE_URL`) | Restart |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | main administrator. Applied only if the pair changed since last time; a new e-mail creates a **new** administrator (see 4) | **admin:sync** |
| `ADMIN_NAME` | main administrator's name — only when it is **created**; rename existing ones in "Staff" | **admin:sync** |
| `EMAIL_PROVIDER` | `smtp` (own mail server) / `resend` (Resend) / `console` (e-mails go to the log only). **Any other value or an empty `SMTP_HOST` = `console`** | Restart |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | mail server for `smtp`; `SMTP_SECURE="true"` for port 465, `"false"` for 587 | Restart |
| `SMTP_TLS_SERVERNAME` | usually empty. If "Test notification" says "Hostname/IP does not match certificate's altnames" (the certificate is for e.g. `pro-team.dev`, while `SMTP_HOST` is `mail.pro-team.dev`), enter the certificate name: `SMTP_TLS_SERVERNAME="pro-team.dev"`. The connection still goes to `SMTP_HOST` and the certificate is still verified. Re-issuing the certificate for `mail.…` is the cleaner fix | Restart |
| `RESEND_API_KEY` | key for `resend` | Restart |
| `EMAIL_FROM` | sender of all e-mails. Use the same mailbox as `SMTP_USER`, otherwise the server may refuse or the mail lands in spam | Restart |
| `ADMIN_NOTIFICATION_EMAIL` | shared mailbox that receives a copy of **every new order**. Cancellations and "Time to restock" go only to staff who enabled them in "My notifications". Empty — don't send | Restart |
| `TELEGRAM_BOT_TOKEN` | notification bot token (see 5). New bot — press "Connect bot to site", staff reconnect Telegram | Restart |
| `TELEGRAM_ADMIN_CHAT_ID` | shared chat, optional. A chat set in the admin (Settings → Notifications) wins. Forum topics are set only in the admin | Restart |
| `UPLOAD_PROVIDER` | `local` (default, recommended) or `s3` (optional, advanced) | Restart |
| `S3_*` | S3 settings, only with `UPLOAD_PROVIDER=s3` | Restart |
| `EXPORT_API_TOKEN` | token for automatic 1C/ERP export (`/api/export/…`, header `Authorization: Bearer …`), at least 24 characters. Empty — token export disabled; downloads from the admin "Export to 1C" page always work | Restart |
| `GEOIP_DB_PATH` | usually empty: visitor country comes from DB-IP Lite, which the site downloads by itself once a month into `data/geoip/` (not `public/` — it is not served). Path to your own MMDB file (DB-IP, MaxMind GeoLite2 Country) — then there is no auto-update | Restart |
| `GEOIP_AUTO_UPDATE` | `off` — do not download the country database automatically. Manually: `npx tsx scripts/geoip-update.ts` (the update script runs it too) | Restart |

**Checking e-mail** after setup: "My notifications" → your e-mail → **"Test
notification"**. "Sent: e-mail" means it works; an error contains the mail server's reply.

## 3. Dependencies, migrations and seed data

```bash
npm install
npm run db:migrate   # prisma migrate dev — creates the schema
npm run db:seed       # demo data
npm run dev            # http://localhost:3000
```

`npm run db:seed` creates the administrator (`ADMIN_EMAIL` / `ADMIN_PASSWORD`),
product groups, demo products with SVG placeholder images, two promotions, Chișinău
delivery zones and demo orders so the dashboard and analytics aren't empty. It is
idempotent.

> **Dev vs prod migrations.** `npm run db:migrate` (`prisma migrate dev`) is for
> local development: it may create migrations interactively and reset the database
> on conflicts. On the server use `npm run db:deploy` (`prisma migrate deploy`) — it
> only applies existing migrations. See part two.

## 4. Staff: administrators, hall managers, operators

Staff are added in the admin: **Staff → Add staff member**. The password is entered
twice.

| Role | Can |
| --- | --- |
| **Administrator** | everything, including **Data cleanup** and other administrators' accounts, assigning the stock manager and stock approval rules |
| **Hall manager** | everything else: catalog, prices, **stock** and recipes, promotions, links, delivery, texts, settings, customers, activity log, export, **staff** (operators and hall managers) |
| **Operator** | **Dashboard**, **Orders**, "My notifications". **No stock access**: ingredients are deducted by recipe when an order is confirmed and returned on cancellation |

You can also change a staff member's password, disable them (sign-in is blocked
immediately) or delete them. You can't delete, disable or change the role of
yourself, or delete the last administrator.

**Data cleanup** (administrator only) — e.g. after test orders. Tick what to delete,
type `УДАЛИТЬ` and your password:

| Option | Effect |
| --- | --- |
| All order history | deletes all orders with lines and status history, customers and the notification log; revenue and analytics reset; stock balances unchanged |
| All customers | if orders are kept — name, phone, e-mail, address and comment are erased from completed and cancelled orders (totals stay); unfinished orders untouched |
| All staff except administrators | deletes hall manager and operator accounts |

It cannot be undone — back up the database first (aaPanel → **Databases** →
**Backup**). The cleanup itself is recorded in the activity log.

**Main administrator password from `.env`.** `ADMIN_EMAIL` / `ADMIN_PASSWORD` are
applied on every run of `scripts/aapanel-update.sh` (and `db:seed` / `admin:sync`)
**if you changed them** since last time. A password changed in the admin is not
overwritten as long as `.env` stays the same (only a fingerprint of the `.env`
value is stored).

## 4.1. Editing site texts

| What | Where in the admin |
| --- | --- |
| "About us", "Delivery", policies, home page story, cookie banner, footer text | **Page texts** → page → fields in 4 languages → **Save**. "Default" restores the original; an empty field hides the paragraph |
| FAQ at the bottom of "Delivery" | **FAQ**: add, edit, hide, delete, reorder by dragging. Answers may use `{min}`, `{address}`, `{hours}` |
| Locations on "About us" | **Locations** → edit / add: text, address, phone, hours, gallery |
| Home page blocks: "Short answer", "Story", "Delivery / Pickup / Payment" cards | **Settings → Home page: blocks** |
| Copyright line | **Settings → Footer: copyright** (`{year}`, `{name}`) |
| Phone, address, e-mail, hours, minimum order | **Settings → Restaurant** |
| Delivery zones and prices | **Delivery** |
| Products, descriptions, photos | **Products** |
| Any other interface text (buttons, labels, e-mails) | **Translations** — searchable table |
| Groups shown on the home page | **Product groups** → **"On home page"** switch |
| Group icon on the home page | **Product groups → Edit → Group image** (44 px round icon, square works best) |

## 4.2. Orders and customers

- **New order** — "+ New order" on the dashboard and in "Orders": product tiles with
  search and sections, +/− quantities, totals with promotions calculated exactly like
  on the site. Source "By phone" or "In restaurant"; a returning customer's name and
  last address are filled in by phone number. The order is created already confirmed
  (can be unticked). In the restaurant, phone and name are optional.
- **Restaurant-only items** (coffee etc.): turn off "Show on site" in the product
  card — the item is visible only in "New order".
- **Discount in New order**: discounts available to the staff member's role (see
  Promotions → "Where it applies"); limited promotions that ran out are marked "Not
  applied".
- **Pizza by the slice** (restaurant only): "Sold by the slice", number of slices and
  slice price. Shown as "2 sl. Margherita".
- **Delivery address** — separate fields: street and house required; flat, entrance,
  floor and intercom optional. The intercom code is visible only to staff.
- **Kitchen receipt** (not fiscal): "Print receipt" in the order, dashboard and list.
  Paper width 58/80 mm, footer line and **print shift to the right** — Settings →
  Kitchen receipt (enter half of the margin difference, e.g. left 2 mm, right 7 mm →
  `2.5`). Every print is recorded in the order history.
- **This device** (⚙ in the admin header) — per-device settings: new-order sound,
  repeat every minute while there are unconfirmed orders, "Test sound", **auto-print**
  after "Confirm order" and after creating an order. 🔔 quickly mutes. Sound works
  after the first tap on the page (browser requirement).
- **Dashboard**: each column can be sorted oldest/newest first (remembered).

**Printing without a dialog.** A browser can't print with no confirmation at all,
except Chrome/Edge on a computer in kiosk mode. Windows: create a shortcut
`"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing https://your-site/admin`
(receipt printer as the Windows default) and open the admin through it. Android
tablet and iPad: the print dialog opens — one tap "Print".

**Android tablet or phone + network receipt printer (e.g. HPRT TP805L, 80 mm paper,
72 mm print width).** Chrome on Android needs a print service. Tested with **Open
ESC/POS Print Service** (open-source, network printing):

1. Printer connected by cable to the router; tablet on the same Wi-Fi. Reserve the
   printer's IP (from its self-test page) in the router.
2. In Open ESC/POS add the printer:

   | Setting | Value | Why |
   | --- | --- | --- |
   | Driver | ESC/POS | receipt printer language |
   | Address | `printer-IP:9100` | network printing |
   | DPI | 203 | TP805L resolution |
   | Paper width (cm) | **7.2** | 72 mm print width; 8.0 is wider than the print head |
   | Paper height (cm) | **100** | the height of one "page": Chrome splits the receipt into pages of this height and the app cuts after each. 5–10 cm cuts the receipt into pieces; 100 cm fits any receipt |
   | Margins | 0 | the receipt sets its own margins. "Bottom margin" doesn't apply when printing from Chrome — the site adds the paper feed before the cutter |
   | **Media type** | **Label** | only with "Label" does the app send the **cut** command ("Receipt" doesn't cut) |
   | Skip white space at page end | **on — required** | the white rest of the page isn't printed; without it a metre of blank paper follows each receipt |
   | Dithering | **None** | sharper text, and the feed marker stays invisible |

3. Enable the service: Android Settings → Connected devices → Printing.
4. **"Receipt to printer paper width (Android)"** is enabled automatically on Android
   (manually — ⚙ **This device**, visible only on Android). In this mode a 1.7 cm white
   feed with a tiny light-grey marker is added after the receipt: the cutter sits
   1–1.5 cm past the print head, and without the feed the last lines would end up on
   the next receipt. With **Dithering: None** the marker doesn't print.
5. "Print receipt" → choose the printer in the dialog → "Print".
6. **Print without dialog**: ⚙ **This device** → **"Print without dialog (Open
   ESC/POS)"** (Android only). The receipt goes straight to the printer **set as
   default in Open ESC/POS**; with auto-print — automatically after "Confirm order".
   Use **Media type "Label"** and **Bottom margin 0**. If a receipt didn't print, the
   notification has a "Retry" button. Tested on TP805L with **Chrome and Firefox** for
   Android. For dialog printing use Chrome — Firefox prints the page scaled down.

RawBT also works as a print service; if the receipt comes out small, enable the same
mode in ⚙ and check the paper width in RawBT (80 mm / 72 mm).

**Other order features**

- **Dashboard**: today's figures (Chișinău time), "Awaiting confirmation" (confirmed
  inside the order) and "In progress" (next status and cancel right on the card).
  Refreshes every 15 seconds; new orders trigger a pop-up and a sound.
- **Orders**: the "Confirmed (in progress)" tab excludes completed orders; a row opens
  the order; "Back" returns with the same filters.
- **Edit order** (until completed or cancelled): quantities, add/remove products,
  contacts, address, payment, delivery fee. Existing lines keep price and discount,
  new ones use the current price. The history records "Order changed" and a Telegram
  notification is sent.
- **Customers** → click a name: all orders, edit name / phone / e-mail across orders,
  **delete personal data** (totals stay in statistics); not possible while the
  customer has unfinished orders.
- **Analytics**: period and chart step; sales over time (revenue / orders / average
  check), sales by products and groups (up to 6 lines), sales structure, top 15
  products, promotion performance.
- **Site version** — at the bottom of the admin menu (`ver: 0.16.1`); click for the
  changelog. Numbering 0.Y.Z: Y — new features, Z — fixes.
- **Age 18+** is confirmed with one checkbox at checkout when the cart has alcohol.
  The "Are you 18?" window for the alcohol section is off by default — **Settings →
  Alcohol 18+**.
- **Admin menu on tablets**: at 768–1279 px the side menu is collapsed to icons, at
  1280+ expanded; the button at the top toggles it and the choice is remembered.

## 4.3. Stock

**Stock** (administrator and hall manager; hidden from operators):

- **Balances** — ingredients and products by section, in kg, g, l, ml or pcs. Item
  buttons: **Receipt**, **Write off** (with a reason), **Count** (set the actual
  balance). Items with history can only be hidden, not deleted.
- **New item with suggestions**: typing a name shows existing items (click → receipt
  for it, so no duplicates) and catalog products (resale drinks, unit "pcs"). Duplicate
  names are not allowed.
- **Recipe** — in the product card, "Recipe (stock)": usage per item (0.150 kg =
  150 g). Pizza with sizes: "for all variants" and an optional per-variant recipe. A
  resale drink — one line "1 pcs". A slice deducts 1/N of the recipe.
- **Automatic deduction**: confirming an order deducts ingredients, cancelling returns
  them, editing recalculates the difference; all visible in the **Journal** with a link
  to the order. Products without a recipe aren't deducted. A negative balance means a
  stock count is due.
- **Minimum quantity** → one **"Time to restock"** alert (shared chat and staff who
  enabled it); the next one after restocking. The **To buy** tab lists items below the
  minimum with "to minimum" and "2× stock".
- **Portions left** — how many of each product can be made from current stock.
- **Sections** — "Edit" next to a section name renames it for all items; an existing
  name merges sections.
- **Products on the site only when in stock**: a product is shown only if it has a
  **recipe** and stock for **at least one item**. When an ingredient runs out the
  product disappears from the site immediately and returns after a receipt; a missing
  large size hides only that size. "New order" in the admin still sells everything.
  - **"Show on site regardless of stock"** (product card) always shows it.
  - The **Products** list marks hidden items: "Hidden: no recipe" / "Hidden: out of
    stock (Mozzarella)"; forced ones: "Regardless of stock".
- **Supplier** — a field in "Receipt" with suggestions from previous deliveries; the
  item's last supplier is filled in. Visible in the journal and the export.
- **1C code** on stock items and **"SKU / 1C code"** on products — used to match export
  rows with the accounting system's catalogs.
- **Stock manager**: the administrator turns on the **"Stock"** switch for a staff
  member in "Staff" (administrator or hall manager). Until then everything works as
  before. Once assigned:
  - **Write-offs** and **counts** by others become **requests** ("Send for approval").
    The set of operations is changed by the administrator: Stock → Requests →
    "Accounting rules" (receipts can be added).
  - The stock manager gets requests in Telegram / by e-mail, sees them above the
    balances and in the **Requests** tab: **Approve** applies the operation (the
    journal shows who requested and who approved), **Reject** requires a reason. The
    author is notified and can withdraw a pending request. An approved count sets the
    balance to exactly the counted value.
  - The initial quantity of a new item is also a count and goes for approval.

## 4.4. Activity log and notifications

**Activity log** (administrator only) — who did what and when:

| Section | Logged |
| --- | --- |
| Orders | status changes (confirm, cancel with reason, next), edits, new admin orders, receipt reprints |
| Stock | receipts, write-offs, counts, items created/changed/deleted, recipe changes |
| Stock: requests | write-off/count requests, approvals and rejections with reasons, withdrawals |
| Products, groups | create, change (incl. price), hide/show, order, delete, photo upload |
| Promotions, links and QR, delivery, texts, FAQ, locations, translations, media, settings | create, change, delete |
| Export to 1C | who downloaded which dataset for which period |
| Staff, customers | staff added/changed/deleted, personal notifications, customer edits and deletion |
| Admin sign-ins | successful sign-ins and wrong passwords (with IP) |

Filters: section, staff member, period (Chișinău time), text search. Entries older
than 400 days are deleted automatically. Intercom codes and passwords are never logged.

**Staff notifications**

- **My notifications** — each staff member: "Connect Telegram" (bot → "Start" →
  "Refresh"), e-mail, and what to receive: new orders, cancellations, "Time to
  restock" (administrators and hall managers only). "Test notification" checks it.
- Administrators and hall managers can change this for staff: **Staff → Notifications**.
- For "Connect Telegram" to work, press once **Settings → Notifications → "Connect bot
  to site"** (needs an HTTPS `NEXT_PUBLIC_SITE_URL` and `TELEGRAM_BOT_TOKEN`).
- The shared chat from Settings still receives all notifications; in a forum group —
  in the chosen topics (section 5).

## 4.5. Promotions

- **Scope**: "Specific products" (search, grouped by menu section, "select all" per
  group, selected items as chips), "Product groups" (menu sections, including products
  added later), "All groups of one type" (type is set on each group; each type lists its
  groups), "Whole order".
- **Dates**: calendar and 15-minute time list, "Now", "+7 days", "+30 days", "+1 year".
- **Where it applies**:

  | Value | Site | Admin "New order" |
  | --- | --- | --- |
  | Site and admin orders | no code — automatic; with code — by code | no code — automatic; with code — staff selects it |
  | Site only | as usual | doesn't apply |
  | Admin only | doesn't apply | staff ticks it in "New order" |

  **"Who can select it in New order"** — role checkboxes; others don't see it and the
  server won't apply it. Of several non-combinable discounts, the best one applies.
- **Participant limit**: "Order limit" (e.g. 100) and "One order per phone number" —
  together "first 100 people". Site and admin orders count; cancelled ones free their
  place. When the limit is reached the promotion stops applying even for someone with
  the code or link ("The offer has ended" in the cart); at checkout the server re-checks
  the limit under a row lock, so two simultaneous orders can't take the last place. If
  the total changed (offer ended, number already used, price changed), the order isn't
  placed until the customer sees the new total. The promotions list shows "Orders"
  (e.g. "37 / 100").
- **Ad-link-only promotion** (needs a promo code, applies on the site): a manually typed
  code doesn't work; the discount applies only to someone who came through a link with
  this promotion and only until their first purchase. A link forwarded after the order
  (same ad click ID) shows "This link has already been used for an order".

## 4.6. Links and QR codes

**Links and QR** (administrator and hall manager) — your own "dynamic" link instead
of paid QR services:

1. **New link** → name, address (`lastoria.md/go/stol`), destination (home, menu,
   group, product), language, promotion, UTM tags.
2. The link page shows the **QR code**: "SVG for print" (lossless) and PNG. High error
   correction: the code can be styled or carry a logo. Print at least 2.5 × 2.5 cm,
   keep the white margin.
3. The destination can be changed at any time — the printed code stays the same.
   **Don't change the link address (`/go/…`) after printing**: old codes would lead
   to the home page. `/go` without a name also leads to the home page.

Language choice: fixed in the link → the language the visitor already chose on the
site → the phone's language (Romanian and Russian take priority over English) →
Romanian.

A link with a promotion puts the code into the cart and shows an "Offer activated"
banner (and "Places left" if limited); an ended offer shows "The offer has ended".
Only promotions with a code that apply on the site can be attached; make a separate
link per platform.

**Counters and analytics.** Opens: total, 7 and 30 days, per day (Chișinău days);
link previews by Facebook, Telegram, WhatsApp bots aren't counted. **Unique visits**:
one person until a purchase — Facebook, Instagram, Google, TikTok add a unique click ID
(`fbclid`, `gclid`, `ttclid`…); repeat opens by the same person (same click ID or same
browser) count as repeats. Only a hash of the click ID is stored. An **order closes**
the visit, so you see which visit brought which order. "Visit analytics" (7 / 30 / 90
days / all time): unique visits, repeat opens, orders, conversion, revenue, breakdown
by **platform**, **country**, **device** and **OS**, latest visits. Telegram, WhatsApp
and Viber open links in a normal browser without hints — give them their own link with
source `telegram` / `viber`. **Country** comes from the IP via the built-in [DB-IP
Lite](https://db-ip.com) database (CC BY 4.0, attribution on the analytics page); the
IP isn't stored. The site sets an `ls_visit` cookie (30 days, server-only) linking an
order to a visit — add it to the cookie policy text.

## 4.7. Export to 1C and accounting systems

**Export to 1C** (administrator and hall manager): period, dataset, format → "Download".

| Dataset | Contents |
| --- | --- |
| Sales by product | code, product, variant, quantity, amount before discount, discount, amount |
| Orders by line | date, number, status, source, fulfilment, payment + lines; delivery as a "Delivery" line, code `DELIVERY` |
| Ingredient consumption | per stock item: consumption by orders (by recipe, net of returns) and manual write-offs |
| Stock movements | receipts with supplier, write-offs, counts, order deductions and returns |
| Stock balances | current balances and minimums |

- **CSV**: ";" separator with decimal comma (how Excel and 1C open CSV with
  Russian/Romanian settings) or "," with a point; UTF-8 (default) or Windows-1251 for
  older 1C versions (Romanian letters lose diacritics). **JSON** — for ERP/CRM and 1C
  processors.
- Orders: "all except cancelled" or "completed only"; dates in Chișinău time by order
  creation. Ingredients are deducted on confirmation, so unconfirmed orders aren't in
  the consumption report.
- **Automatic exchange**: set `EXPORT_API_TOKEN` in `.env` (24+ characters, Restart);
  the accounting system can then fetch
  `GET https://lastoria.md/api/export/sales?from=2026-12-01&to=2026-12-31&format=json`
  with the header `Authorization: Bearer <token>`. Datasets: `sales`, `orders`,
  `consumption`, `movements`, `stock`. JSON keys are Latin and stable across versions.
  Downloads from the admin are recorded in the activity log.

## 5. Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather), put the token in
   `TELEGRAM_BOT_TOKEN`, Restart.
2. In the admin: **Settings → Notifications → "Connect bot to site"** (once; needs an
   HTTPS `NEXT_PUBLIC_SITE_URL`). Staff can then connect their personal Telegram, and
   the bot gets the `/chatid` command.
3. **Shared chat** (optional) — a group receiving all notifications: add the bot to the
   group, send `/chatid` there (pick it from the "/" menu so Telegram appends the bot
   name), and enter the reply (group IDs start with `-100`) in **Settings →
   Notifications → "Shared chat: chat ID"** (or `TELEGRAM_ADMIN_CHAT_ID`).
4. **Forum group (topics)**: send `/chatid` inside a topic — the bot replies with the
   group chat ID and the **topic number**. In Settings:

   | Field | Value |
   | --- | --- |
   | Shared chat: chat ID | group chat ID |
   | Topic for orders | topic number for new orders, cancellations, edits; empty — General |
   | Topic for "Time to restock" | another topic for stock alerts; empty — same as orders |

   Save and press **"Test shared chat"**. "Topic not found" means a wrong or closed
   topic. If only admins can post in the group, make the bot an admin.
5. In groups the bot answers only `/chatid`. Personal staff notifications go to private
   chats regardless of topics.
6. Without a configured bot, Telegram notifications aren't sent — the event is logged in
   `NotificationLog` as `FAILED` / `not configured` (expected).

## 6. E-mail: own server, Resend or console

`EMAIL_PROVIDER` selects how the site sends e-mails (order confirmation to the
customer, new-order copy to the shared mailbox):

- **`smtp`** — recommended if you already have a mailbox (hosting/domain mail etc.).
  Fill `SMTP_HOST`, `SMTP_PORT` (usually `587`), `SMTP_USER`, `SMTP_PASSWORD`,
  `SMTP_SECURE` (`true` only for `465`). No third-party service needed.
- **`resend`** — the [Resend](https://resend.com/) cloud service, needs `RESEND_API_KEY`.
- **`console`** (default) — e-mails are only printed to the server log.

## 7. Languages, SEO, hreflang, JSON-LD, llms.txt

**Language URLs.** Romanian is the default, without a prefix (`/menu`); others use a
prefix: `/ru/menu`, `/en/menu`, `/it/menu`. The language switcher keeps the current
page and remembers the choice in the `NEXT_LOCALE` cookie for a year. Search engine
bots don't send cookies, so they always see all 4 versions.

**Missing translations** fall back to Romanian, then to the first filled language
(`lib/i18n/translate.ts`); the admin marks them with a yellow "no translation" badge.

Checks from a terminal:

```bash
# hreflang (ro, ru, en, it + x-default) and canonical on a product page
curl -s http://localhost:3000/ru/menu/pizza-margarita | grep -o '<link rel="\(alternate\|canonical\)"[^>]*>'
# og:locale
curl -s http://localhost:3000/it | grep -o 'og:locale[^>]*>'
# JSON-LD (Restaurant, Organization, Menu, Product/Offer, FAQPage, BreadcrumbList)
curl -s http://localhost:3000/delivery | grep -o '"@type":"[A-Za-z]*"' | sort | uniq -c
# sitemap: all pages × 4 languages + groups + products, with xhtml:link hreflang
curl -s http://localhost:3000/sitemap.xml | head -40
curl http://localhost:3000/robots.txt
# reference for AI assistants — built automatically from menu, delivery and settings
curl http://localhost:3000/llms.txt
```

Or online: [Google Rich Results Test](https://search.google.com/test/rich-results) and
any hreflang validator.

Every public page has a unique `<title>` and description in its language, a canonical
URL, `hreflang` for all 4 versions plus `x-default` (→ Romanian), `og:locale` and
`og:locale:alternate`. There are deliberately no reviews or ratings (AggregateRating) —
they must not be made up.

**"Short answers"** (40–80 words) on the home and product pages — a factual summary
for people and AI search; if the admin field is empty it is generated from real data.
The admin product page has a **per-language SEO checklist**; Settings shows how many
products lack SEO per language. **`/llms.txt`** is generated automatically.

## 8. Tests

```bash
npm test
```

Unit tests (`tests/`) cover: i18n fallbacks and identical keys/variables in all 4
dictionaries; phone validation (`+373…` / `0…`); cookie consent; delivery fees;
`/llms.txt`; the pricing engine (`calculateCartPricing`: percent, category, conflicts,
stacking, dates, minimum amount, special price); promotion limits and link-only
promotions; order status lifecycle; SEO helpers; stock calculations, approvals and
supplier suggestions; ad links (language choice, bot filtering, click IDs, platform and
device detection, GeoIP); CSV/JSON export and encodings; receipts; environment
variables documented in this README.

## 8.1. Site theme

All styling lives in `theme/`:

| File | Changes |
| --- | --- |
| `theme/tokens.css` | Poster palette (parchment, wine, olive, terracotta, charcoal, fire, gold) and the neutral admin theme (`[data-theme="admin"]`) |
| `theme/fonts.ts` | Playfair Display (headings), Cormorant Garamond italic (subtitles), Source Sans 3 (body) — all with Cyrillic and Romanian letters |
| `theme/decor.css` | Paper texture, gold frames, parchment plaques, checkered tablecloth, Italian flag strip |
| `theme/decor/index.tsx` | SVG decor: olive branch, gold flourish, flag, section titles, text logo |

Components use semantic colours (`bg-primary`, `text-muted-foreground`, `border-gold`…),
so changing `tokens.css` is enough. Tailwind utilities are kept **outside** CSS layers in
`app/globals.css`, so third-party rules like `button { color: … }` from browser
extensions can't override them; put site-wide rules into `@layer base`. **Logo, favicon
and home page image** are uploaded in **Settings → Brand**.

## 9. File uploads

By default (`UPLOAD_PROVIDER=local`, recommended) images are stored on the site's
server in `public/uploads` and served by Next.js — **no third-party services**. Back up
photos by copying that folder. Optionally `UPLOAD_PROVIDER=s3` with `S3_*` uses an
S3-compatible bucket (AWS S3, MinIO, DigitalOcean Spaces…); both implement the same
`StorageAdapter` (`lib/uploads/types.ts`).

## 10. Rate limiting

`lib/rate-limit.ts` is a simple in-memory limiter within **one** app instance:
checkout (5 orders per 10 minutes per IP), promo code checks (30 per 10 minutes per
IP), admin sign-in (5 failures per e-mail or 20 per IP → 15-minute pause), export token
attempts. It resets on restart and isn't shared between instances — horizontal scaling
needs an external store (Redis etc.).

## 11. Capacity and scaling

How many people the site can serve depends on the server's CPU, network and database,
so measure on your own server. Reference numbers measured with
[autocannon](https://github.com/mcollina/autocannon) (50 parallel connections, 10 s)
against a production build on a 4-core / 16 GB machine, one Node.js process (it uses
one CPU core):

| Request | What happens | Throughput | Median latency |
| --- | --- | --- | --- |
| Menu page `/ru/menu` | ready page from the ISR cache (≈ 124 KB HTML, ≈ 22 KB gzipped) | ~360 req/s | ~130 ms |
| Ad link `/go/…` | database read + 2 writes + redirect | ~680 req/s | ~70 ms |
| Order status page `/order/…` | full server render with database queries on every request | ~60 req/s | ~800 ms |

**How to estimate.** A browsing visitor makes roughly one page request every 15–30
seconds plus a few light cart recalculations (static files — scripts, styles, images —
are cached by the browser and nginx). Taking ~0.1 heavy requests per second per active
visitor and keeping 30 % headroom:

```
simultaneous visitors ≈ max requests per second × 0.7 / 0.1
```

With ~360 req/s for menu pages that is roughly **2,500 visitors on the site at the same
moment** on one core — far above what a pizzeria kitchen can serve (the real bottleneck
is orders per hour, not the website). Dynamic pages (order status, checkout actions) are
the heaviest, but each customer opens them only a few times.

**What limits it in practice**

- **CPU**: one Node.js process uses one core. More cores help only with several
  instances (PM2 cluster or several aaPanel Node projects behind nginx) — the in-memory
  rate limits then become per instance.
- **Network**: a gzipped menu page is ~22 KB; 100 Mbit/s ≈ 550 page loads per second.
  Make sure gzip/brotli is on in nginx.
- **Database**: Prisma's PostgreSQL pool has 10 connections by default; PostgreSQL in
  Docker on the same server is fine for this load.
- **aaPanel WAF (Nginx firewall)**: its CC protection blocks many requests from one IP.
  Mobile operators put many customers behind one IP (CGNAT), so if customers report
  blocked pages during peaks, relax the CC limits or whitelist `/go/` and the site paths.
- **Notifications**: Telegram and e-mail are sent while the order is being placed;
  a slow mail server makes checkout slower, not the site in general.

**Measure on your server** (from another machine, or on the server against
`http://127.0.0.1:3000` to bypass nginx and the WAF), and watch CPU with `htop`:

```bash
npx autocannon -c 50 -d 20 http://127.0.0.1:3000/ru/menu
```

Run it at a quiet time: during the test the site is slower for real visitors.

---

# Running the site on a server with aaPanel

A guide for a site owner without programming experience, written for **aaPanel
8.0.6**. Menu names may differ slightly between panel versions and languages.

**Principle: as much as possible with the panel's buttons, as few commands as
possible.** You need the terminal only once — in step 6 (preparing the database).

You need a server with aaPanel and a domain whose A record points to the server.

## Step 1. aaPanel plugins

**App Store** → install:

1. **Docker Manager** — to start PostgreSQL with one click.
2. **Node.js Version Manager** — install **Node.js 24.22.3** (26.13.1+ also works, but
   **not 26.13.0 and not 22.x** — they have known vulnerabilities; see "Node.js 24 and
   security").

## Step 2. PostgreSQL with Docker Manager

1. **Docker Manager → Images**, search `postgres`, **Pull** the official image, tag `16`.
2. **Docker Manager → Containers → Create container**:
   - **Image**: `postgres:16`
   - **Name**: `lastoria-postgres`
   - **Port**: host `5432` → container `5432` (if 5432 is taken, use e.g. `15432` on
     the host side and remember it)
   - **Environment**: `POSTGRES_USER` = `lastoria`, `POSTGRES_PASSWORD` = a strong
     password (write it down), `POSTGRES_DB` = `lastoria`
   - **Volume**: host `/www/dockerdata/lastoria-pgdata` → container
     `/var/lib/postgresql/data`
   - **Restart policy**: `always`
3. **Confirm/Create** and check the status is "Running".

Connection string for step 4:

```
postgresql://lastoria:YOUR_PASSWORD@127.0.0.1:5432/lastoria?schema=public
```

(replace `5432` with `15432` if you changed the host port). If your aaPanel has a
**PostgreSQL Manager** plugin, you can use it instead of Docker.

## Step 3. Upload the project

1. Download the project from GitHub as ZIP (**Code → Download ZIP**).
2. aaPanel **File Manager** → `/www/wwwroot/` → **New folder** `lastoria`.
3. Open it → **Upload** the ZIP.
4. Right-click the archive → **Extract** to the current folder; delete the archive.

The project path is now `/www/wwwroot/lastoria`. If you named the folder differently
(e.g. `lastoria.md`), use your name everywhere below.

### Step 3.1. File permissions — required

aaPanel runs the site as the **`www`** user, while files uploaded or created as `root`
are often readable only by root. Then the build, `db:seed` and photo uploads fail.

File Manager: right-click the project folder → **Permission** → **755**, owner **www**,
tick **Apply to subdirectories** → **Confirm**. Or in the terminal:

```bash
chown -R www:www /www/wwwroot/lastoria && chmod -R u+rwX,go+rX,go-w /www/wwwroot/lastoria
```

The step 6 script does this itself at the end of every run.

*(Developers can use `cd /www/wwwroot && git clone <URL> lastoria` instead.)*

## Step 4. Configure .env

1. **File Manager** → `/www/wwwroot/lastoria`.
2. Copy `.env.example` and rename the copy to `.env` (leading dot, no `.txt`).
3. Double-click `.env` and fill in:

   | Line | Value |
   | --- | --- |
   | `DATABASE_URL` | connection string from step 2 |
   | `NEXT_PUBLIC_SITE_URL` | `https://your-domain` |
   | `AUTH_URL` | `https://your-domain` |
   | `AUTH_SECRET` | any long random string (40+ characters) |
   | `PORT` | `3000` (the same number goes into step 5) |
   | `ADMIN_EMAIL` | your admin sign-in e-mail |
   | `ADMIN_PASSWORD` | admin password (change later in `.env` + step 6 script, or in the admin → Staff) |

   Optionally fill `TELEGRAM_*` (section 5) and `EMAIL_PROVIDER` / `SMTP_*` (section 6).
4. **Save**.

## Step 5. Node.js project

1. **Website → Node project → Add Node project**.
2. Fill in:
   - **Project path**: `/www/wwwroot/lastoria`
   - **Run directory**: the same folder
   - **Run opt** (older panels: **Startup file**): `start [node scripts/start.mjs]`
     (older panels: type `npm`)
   - **Pkg Manager**: `npm` (if the panel switches to `yarn` by itself — see 5.1)
   - **Port**: `3000` — the same as `PORT` in `.env`
   - **Node version**: `24.22.3`
3. **Confirm**.
4. **Don't install libraries with the panel button.** Don't use the **Module** tab /
   **One-key install** — the panel may use `yarn` and unchecked versions. The step 6
   script installs libraries strictly from `package-lock.json` (`npm ci`) and removes
   anything the panel installed.

## Step 5.1. Project commands

**Run opt** on the project card is the command aaPanel uses to **start the site and
restart it with the Restart button**. Only one command is valid there:

| Project card field | Choose |
| --- | --- |
| **Run opt** | `start [node scripts/start.mjs]` — **only this** |
| **Port** | `3000` — same as `PORT` in `.env` |
| **User** | `www` |
| **Node** | `v24.22.3` |
| **Pkg Manager** | `npm` (or `yarn` if the panel insists — see below) |

> ℹ️ **If Pkg Manager keeps switching to `yarn`.** For starting the site it doesn't
> matter: `yarn start` and `npm start` run the same command. What matters is **who
> installs the libraries**: only `bash scripts/aapanel-update.sh` (via `npm ci`, from
> `package-lock.json`, install scripts only for allowed packages — `allowScripts`). Don't
> press **One-key install**. If the panel created `yarn.lock` / `pnpm-lock.yaml`, the
> update script removes them and `npm ci` rebuilds `node_modules`.

Other commands are **one-off maintenance** — never select them in Run opt; run them in
the terminal if needed (`cd /www/wwwroot/lastoria && npm run <command>`). Usually the
update script does everything in the right order.

| Command | What it does | When | On the server |
| --- | --- | --- | --- |
| `start` | starts the built site on `PORT` (env → `.env` → 3000) | always — **Run opt** | ✅ via Run opt |
| `build` | Prisma client + `next build` | after code updates (script does it) | ✅ |
| `server:update` | same as `bash scripts/aapanel-update.sh` | **updating** after `git pull` (with `--no-seed`) | ✅ main update command |
| `db:deploy` | applies **new migrations** (data kept) + Prisma client | after updates (script does it) | ✅ |
| `db:generate` | Prisma client for the current schema | on "column … does not exist" errors | ✅ safe |
| `db:upgrade-data` | **one-off data upgrades** of a new version; each runs once and overwrites nothing | script does it | ✅ safe to repeat |
| `admin:sync` | applies `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` **if changed** (forgotten password reset) | when needed | ✅ safe |
| `db:seed` | **demo data** and missing translations | **first** install only | ⚠️ first install only |
| `db:migrate` | `prisma migrate dev` — **developer only** | never on the server | ⛔ may **reset the database** |
| `db:studio` | Prisma Studio (port 5555) | developer machine | ⛔ exposes the database |
| `dev` | development mode | developer machine | ⛔ not for production |
| `lint` | ESLint | developer | not needed |
| `test` | Vitest unit tests | developer; safe to run | changes nothing |

**Summary:** Run opt — `start`; don't press One-key install; update with
`git pull && bash scripts/aapanel-update.sh --no-seed` and **Restart**. Never run ⛔
commands on the production server.

## Step 6. Prepare the database

The only step that needs the aaPanel **Terminal**. Make sure `.env` is filled in, then:

```bash
bash /www/wwwroot/lastoria/scripts/aapanel-update.sh
```

What it does (each step is shown on screen):

1. finds the `npm` installed by *Node.js Version Manager* (not on the default PATH);
2. fixes file permissions (e.g. `node_modules/.bin/prisma: Permission denied`);
3. installs libraries strictly from `package-lock.json` (`npm ci`);
4. generates the Prisma client — **without it you'd see errors like
   `The column settings.deliveryZones does not exist`**;
5. creates/updates tables (`prisma migrate deploy` — deletes nothing);
6. seeds demo products and missing translations (overwrites nothing you edited; use
   `--no-seed` for an empty catalog);
7. builds the site (`next build`, 1–3 minutes);
8. sets permissions: owner `www`, folders 755, files 644, `.env` 600.

It ends with a green **"Готово!"** (Done). A red **"ОШИБКА: …"** (error) says what's
missing. The `npm warn config init.module` line is a harmless npm warning.

<details>
<summary>The same manually</summary>

```bash
export PATH=$PATH:$(ls -d /www/server/nodejs/v*/bin | sort -V | tail -n 1)
cd /www/wwwroot/lastoria
npm install
npm run db:deploy
npm run db:seed          # optional demo data
npm run build
chown -R www:www /www/wwwroot/lastoria && chmod -R u+rwX,go+rX,go-w /www/wwwroot/lastoria
```

If `npm` isn't found, use the full path, e.g. `/www/server/nodejs/v24.22.3/bin/npm`.

</details>

## Step 7. Start the site

**Website → Node project** → project card → **Start** (or **Restart** if already
running). The **Log** tab should show `✓ Ready` and no red errors.

## Step 8. Domain and SSL

1. In the Node project card add your domain (**Domain / Add domain**), e.g.
   `lastoria.md`. The panel creates the site and the reverse proxy to the port — no
   manual nginx editing needed.
2. In the **SSL** section issue a free **Let's Encrypt** certificate and enable forced
   HTTPS.

If the admin sign-in page shows a domain or CSRF/Server Actions error, make sure the
reverse proxy passes `X-Forwarded-Host` with your domain (`next.config.ts` already has
a fallback based on `NEXT_PUBLIC_SITE_URL`).

### Step 8.1. HTTP/2 (faster loading, PageSpeed “Modern HTTP”)

Over HTTP/1.1 the browser downloads the site's files a few at a time; over HTTP/2 —
all at once over one connection. It is enabled in Nginx; no code changes needed.

1. aaPanel → **Website** → your site → **Conf** (the Nginx config file).
2. Find the line `listen 443 ssl;` (there may be two — also `listen [::]:443 ssl;`).
3. Check the Nginx version: `nginx -v` in Terminal.
   - **1.25.1 or newer:** keep `listen 443 ssl;` and add `http2 on;` on the next line.
   - **older than 1.25.1:** append `http2` to the line itself:
     `listen 443 ssl http2;` (and `listen [::]:443 ssl http2;`).
4. **Save** — the panel validates the config and reloads Nginx. If it refuses to
   save, there is a typo: revert the change.
5. Check (from a computer):
   `curl -sI --http2 https://lastoria.md -o /dev/null -w '%{http_version}\n'` → `2`.
   Or rerun PageSpeed — the “Modern HTTP” item disappears.

If aaPanel rewrites the config (e.g. when renewing SSL), repeat steps 2–4. HTTP/3
(QUIC) needs Nginx built with QUIC and open UDP port 443; after HTTP/2 it gives no
noticeable gain, so it can stay off.

## Step 9. Check

- `https://your-domain/` — the home page opens.
- `https://your-domain/admin/login` — sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- `https://your-domain/sitemap.xml`, `/robots.txt` — served.
- Place a test order — it appears in `/admin/orders` as "Awaiting confirmation".

## Step 10. Photos not saving / files not found

Almost always permissions: files owned by `root` while the site runs as `www`. Repeat
**step 3.1** (or run the step 6 script) and **Restart**.

## Node.js 24 and security

The site runs on **Node.js 24.22.3** (LTS) or **26.13.1+**; the update script picks a
suitable version from `/www/server/nodejs/` and stops with a hint if there is none.

**Moving from Node.js 22 (once):** App Store → Node.js Version Manager → install
`v24.22.3`; Node project → Setting → **Node version** = `24.22.3`; in the terminal
`cd /www/wwwroot/lastoria.md && git pull && bash scripts/aapanel-update.sh --no-seed`;
**Restart**.

**Other protections:** `npm audit` after installing libraries; npm 11 runs install
scripts only for packages in `allowScripts`; admin sign-in lockout (5 failures per
e-mail or 20 per IP → 15 minutes); uploaded images checked by content, SVGs with
scripts rejected; security headers (HSTS, no framing, `nosniff`, permissions policy);
**Content-Security-Policy** (`lib/csp.ts`): scripts, images and outgoing requests only
from the site itself and Google Analytics (+ the `S3_PUBLIC_URL` photo storage). No
nonce, so pages stay cached (ISR); Next.js inline scripts are therefore allowed. When
adding a new external service (map, chat, pixel), add its host to `lib/csp.ts`,
otherwise the browser blocks it ("Refused to load … Content Security Policy").

**Nginx** (aaPanel → site → Reverse proxy → configuration): IP-based limits need the
real visitor IP. The `location /` block should contain (standard in aaPanel):

```nginx
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

## Updating the site

**If the project was cloned with git**:

```bash
cd /www/wwwroot/lastoria
git checkout -- package-lock.json   # in case an old npm install changed it
git pull
bash scripts/aapanel-update.sh --no-seed
```

then **Restart** on the Node project card.

> **Changed only `.env`?** No update needed: most settings need just Restart,
> `NEXT_PUBLIC_SITE_URL` needs the update script, `ADMIN_*` — `npm run admin:sync`
> (see "2. Environment variables").

The script also runs one-off data upgrades of the new version
(`prisma/data-upgrades.ts`); each runs once and overwrites nothing (manually —
`npm run db:upgrade-data`).

- `detected dubious ownership in repository` on `git pull`: run once
  `git config --global --add safe.directory /www/wwwroot/lastoria` (the script does it
  automatically).
- `Your branch is behind ... can be fast-forwarded`: run `git pull`.

**If the project was uploaded as an archive:** replace the changed files via File
Manager, run `bash /www/wwwroot/lastoria/scripts/aapanel-update.sh --no-seed`, then
**Restart**.

---

## Project structure

```
app/
  [locale]/        public site in 4 languages: home, /menu, /menu/group/[slug], /menu/[slug],
                    /cart, /checkout, /order/[id], /about, /delivery, /contacts, /privacy,
                    /terms, /age-policy, /cookies, 404
  llms.txt/         automatic /llms.txt
  uploads/          fallback serving of uploaded photos
  go/               ad links and QR codes: visitor language → site page + promo code
  api/export/       1C/ERP export (admin session or EXPORT_API_TOKEN)
  admin/            private admin (noindex)
    (dashboard)/    pages after sign-in
    login/          sign-in page
  api/auth/         NextAuth route handler
  sitemap.ts, robots.ts, manifest.ts, icon.tsx, apple-icon.tsx
docs/             user guide (EN/RU) and screenshots
i18n/             next-intl setup: languages, URLs, dictionaries
messages/         base UI dictionaries ro/ru/en/it (edited in the admin "Translations")
theme/            theme: colours, fonts, decor
proxy.ts          language detection by URL and cookie (former middleware)
lib/
  i18n/             languages, translation fallbacks, dictionaries with admin edits
  catalog.ts        products/groups in the right language + prices with promotions
  delivery*.ts      cities and zones, fee calculation
  phone.ts          +373 / 0… phone validation
  consent.ts        cookie consent
  llms.ts           /llms.txt builder
  pricing.ts        cart pricing engine with promotions (pure, tested)
  pricing-data.ts   pricing for the catalog (promotions from the DB)
  promo-limits*.ts  promotion limits: "first N", "one per phone", lock at checkout
  promo-link.ts     ad links /go/…: language choice, bot filtering, redirect target
  link-visit*.ts    unique visits: click ID, platform, device, closing by order
  geoip.ts          country by IP (built-in DB-IP Lite, IP not stored)
  qr.ts             QR code as SVG (no external services)
  stock*.ts         stock calculations, deductions, approval policy
  export-*.ts       1C/ERP export: datasets, CSV (UTF-8 / Windows-1251), JSON
  notifications.ts  Telegram/e-mail notifications + NotificationLog
  email/            mail adapters (smtp / resend / console)
  uploads/          storage adapter (local / s3)
  seo.ts            Metadata API and JSON-LD
  actions/          server actions
  validation.ts     Zod schemas for all forms and mutations
prisma/
  schema.prisma     domain model
  migrations/       database migrations
  seed.ts           demo data
components/
  ui/               base components (shadcn/ui style)
  public/, admin/   site and admin components
tests/              Vitest unit tests
```

## Out of scope

- online card payment (cash or card to the courier);
- admin panel in 4 languages (the admin is in Russian by design);
- automatic translation of texts;
- live courier map;
- customer accounts (customers track orders by a public link `/order/[token]`);
- marketplace / multiple restaurants;
- native mobile apps.

## Known assumptions

- Seed product images are generated SVG placeholders — replace them in the admin.
- Demo translations into Romanian, English and Italian are machine-made — have a native
  speaker review them (admin → Translations).
- Demo delivery prices for Chișinău zones are placeholders (50 MDL) — set real prices
  in admin → Delivery.
- Restaurant phone, address and e-mail in the demo data are placeholders (Settings →
  Restaurant).
- A promotion with a promo code applies only after the code is entered (or via an ad
  link); without a code — automatically.

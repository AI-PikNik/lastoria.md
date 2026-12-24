# La Storia — user guide

A guide for the pizzeria owner and staff: how to work in the site's admin panel,
what each section does and how to handle common tasks. It describes version
**0.29**. The current version is shown at the bottom of the admin menu (`ver: …`);
click it to see the changelog.

The admin panel can be switched to English (RU / EN in the header). The guide
gives the Russian label of buttons and sections in quotes, followed by the English
one — useful when the admin panel is in Russian.

🇷🇺 [Русская версия](user-guide.ru.md) · Installing and updating the site — [README](../README.en.md)

## Contents

- [1. Getting started](#1-getting-started)
  - [1.1. Signing in and staff roles](#11-signing-in-and-staff-roles)
  - [1.2. The admin interface](#12-the-admin-interface)
  - [1.3. This device settings](#13-this-device-settings)
  - [1.4. Personal notifications](#14-personal-notifications)
- [2. Orders](#2-orders)
  - [2.1. Dashboard](#21-dashboard)
  - [2.2. Order statuses](#22-order-statuses)
  - [2.3. New order by phone or in the restaurant](#23-new-order-by-phone-or-in-the-restaurant)
  - [2.4. Editing and cancelling an order](#24-editing-and-cancelling-an-order)
  - [2.5. Kitchen receipt](#25-kitchen-receipt)
  - [2.6. Customers](#26-customers)
- [3. Catalog](#3-catalog)
  - [3.1. Products](#31-products)
  - [3.2. Product groups](#32-product-groups)
  - [3.3. Media library](#33-media-library)
- [4. Stock](#4-stock)
  - [4.1. Items and sections](#41-items-and-sections)
  - [4.2. Receipt, write-off, stock count](#42-receipt-write-off-stock-count)
  - [4.3. Recipes and automatic deduction](#43-recipes-and-automatic-deduction)
  - [4.4. Stock manager and approval requests](#44-stock-manager-and-approval-requests)
  - [4.5. To buy, portions left, journal](#45-to-buy-portions-left-journal)
  - [4.6. Products shown on the site only when in stock](#46-products-shown-on-the-site-only-when-in-stock)
  - [4.7. Several warehouses and locations](#47-several-warehouses-and-locations)
- [5. Promotions and discounts](#5-promotions-and-discounts)
  - [5.1. Discount type and scope](#51-discount-type-and-scope)
  - [5.2. Promo code and where the discount applies](#52-promo-code-and-where-the-discount-applies)
  - [5.3. Participant limit](#53-participant-limit)
  - [5.4. Ad-link-only promotion](#54-ad-link-only-promotion)
  - [5.5. “Promotions” section on the website](#55-promotions-section-on-the-website)
- [6. Links and QR codes](#6-links-and-qr-codes)
  - [6.1. Creating a link](#61-creating-a-link)
  - [6.2. QR code for printing](#62-qr-code-for-printing)
  - [6.3. UTM tags](#63-utm-tags)
  - [6.4. Visit analytics](#64-visit-analytics)
  - [6.5. Editing, disabling and deleting a link](#65-editing-disabling-and-deleting-a-link)
- [7. Delivery](#7-delivery)
- [8. Site texts and translations](#8-site-texts-and-translations)
- [9. Settings](#9-settings)
  - [9.1. Site appearance](#91-site-appearance)
- [10. Sales analytics](#10-sales-analytics)
- [11. Export to 1C](#11-export-to-1c)
- [12. Activity log](#12-activity-log)
- [13. Staff and data cleanup](#13-staff-and-data-cleanup)
  - [13.1. Access by section](#131-access-by-section)
  - [13.2. Session length and activity](#132-session-length-and-activity)
- [14. Step-by-step scenarios](#14-step-by-step-scenarios)
  - [14.1. "First 100" Instagram promotion](#141-first-100-instagram-promotion)
  - [14.2. QR sticker on a table](#142-qr-sticker-on-a-table)
  - [14.3. Receiving a delivery from a supplier](#143-receiving-a-delivery-from-a-supplier)
  - [14.4. Stock count with approval](#144-stock-count-with-approval)
  - [14.5. Phone order with a discount](#145-phone-order-with-a-discount)
  - [14.6. Monthly export to 1C](#146-monthly-export-to-1c)
- [15. FAQ](#15-faq)

---

## 1. Getting started

### 1.1. Signing in and staff roles

The admin panel is at `https://lastoria.md/admin`. Sign in with the e-mail and
password the administrator gave you. After 5 wrong passwords in a row, sign-in for
that e-mail is blocked for 15 minutes.

| Role | Access |
| --- | --- |
| **Administrator** («Администратор») | everything, including data cleanup, other administrators' accounts, assigning the stock manager and stock approval rules |
| **Hall manager** («Менеджер зала») | everything except data cleanup and administrator accounts: catalog, prices, stock, promotions, links, delivery, texts, settings, analytics, export, staff (operators and hall managers) |
| **Operator** («Оператор») | dashboard, orders (new orders, confirmation, statuses, editing, receipt printing) and their own notifications. The operator does not see stock: ingredients are deducted automatically by recipe |

These are the **default** permissions. The administrator can change them for a
whole role or for an individual employee — see [13.1](#131-access-by-section). A
sign-in lasts as long as the administrator set (30 days by default) — see
[13.2](#132-session-length-and-activity).

### 1.2. The admin interface

- **Left menu** — sections. On a tablet (screen width 768–1279 px) the menu is
  collapsed to icons; the section name appears on hover. The button at the top of
  the menu expands and collapses it, and the choice is remembered in this browser.
  On a computer (1280 px and wider) the menu is expanded. On a phone the sections
  are a scrollable strip at the top.
- **Header**: staff name and role, 🔔 — quickly mute or unmute sound, ⚙ —
  [this device settings](#13-this-device-settings), «Выйти» (sign out).
- **Admin language — RU / EN** in the header. The choice is saved per staff
  member, so everyone keeps their own language on all devices. All sections and
  messages are translated; data (product names, website texts, the activity log)
  stays as it was entered.
- **“?” in the header** opens this guide at the section about the current page.
  The whole guide is the **«Руководство» (User guide)** menu item.
- **Version** — at the bottom of the menu (`ver: 0.29.1`); click it to see what's new.
- All dates and times are in Chișinău time.

![Dashboard](images/admin-dashboard.png)

### 1.3. This device settings

⚙ in the header opens the settings of this particular computer, tablet or phone
(other devices have their own):

| Setting | What it does |
| --- | --- |
| Sound for new orders | a signal on every new order, repeated every minute while there are unconfirmed orders. Sound starts working after the first tap on the page, as browsers require |
| Test sound | play the signal now |
| Auto-print receipt | print the kitchen receipt right after «Подтвердить заказ» (confirm order) and after creating a new order |
| Receipt to paper width (Android) | Android only: the receipt stretches to the printer's paper width |
| Print without dialog (Open ESC/POS) | Android only: the receipt goes straight to the printer, without the print dialog (printer setup — see README) |

### 1.4. Personal notifications

**«Мои уведомления»** (My notifications, in the menu) — every staff member has their own:

1. **«Подключить Telegram»** (connect Telegram) → the bot opens → «Start» → come back and press «Обновить» (refresh).
2. Enter an e-mail if you want e-mails.
3. Choose what to receive: **new orders**, **cancellations**, **"Time to restock"**
   (the last one is for administrators and hall managers).
4. **«Пробное уведомление»** (test notification) checks that everything arrives.

Administrators and hall managers can set this up for a staff member:
**«Сотрудники» (Staff) → «Уведомления»**. The stock manager receives approval
requests the same way — in Telegram and by e-mail.

---

## 2. Orders

### 2.1. Dashboard

- At the top — **today's** figures: revenue (confirmed orders), number of orders,
  average check, cancellations.
- **«Ожидают подтверждения»** (awaiting confirmation) — new orders; «Открыть»
  opens the order, where it is confirmed.
- **«В работе»** (in progress) — confirmed orders: next status, cancel and print
  receipt right on the card.
- Each column can be sorted "oldest first / newest first" (remembered).
- The page refreshes itself every 15 seconds; a new order triggers a pop-up and a
  sound.
- **«+ Новый заказ»** — create an order taken by phone or in the restaurant.

### 2.2. Order statuses

`Awaiting confirmation → Confirmed → Preparing → Ready for pickup → On the way → Completed`.
"On the way" is **for delivery only**: pickup, dine-in and phone orders without
delivery go straight from "Ready for pickup" to "Completed". An order can be
cancelled at any step before "Completed" (with a reason). The order number is
always written with a space: `№ 2VK9V2X8`.

| Button | Where | What it does |
| --- | --- | --- |
| Green «Подтвердить заказ» (confirm order) | inside the order | confirms it, deducts ingredients from stock, prints the receipt (if auto-print is on) |
| Wine-red "next status →" | order, dashboard, list | moves the order to the next status |
| Red-outlined «Отменить» (cancel) | order, dashboard | cancels after confirmation; ingredients return to stock, a place in a limited promotion is freed |

The **«Заказы»** (Orders) list: tabs by status; «Подтверждённые (в работе)» excludes
completed orders. Click a row to open the order; «Назад» (back) returns to the same
filters.

![Orders](images/admin-orders.png)

### 2.3. New order by phone or in the restaurant

**«Заказы» → «+ Новый заказ»** (or the button on the dashboard):

1. Find products by search or by section and tap the tiles (quantity with +/−). For
   a product with sizes, a size picker opens. **«Кусок»** (slice) sells pizza by the
   slice (in the restaurant only).
2. **Source**: «По телефону» (by phone) or «На месте» (in the restaurant). Entering
   a phone number fills in the name and last address of a returning customer. In
   the restaurant, phone and name are optional.
3. **Fulfilment**: pickup or delivery (zone, address: street and house are required;
   flat, entrance, floor, intercom code are optional; the delivery fee follows the
   zone tariff and can be set manually).
4. **Discount**: tick one of those available to your role (see
   [5.2](#52-promo-code-and-where-the-discount-applies)). If a limited promotion has
   run out or this phone number has already used it, a «Не применено» (not applied)
   note appears next to the total.
5. **«Сразу подтвердить»** (confirm immediately) is on by default — the order goes
   to "In progress" and stock is deducted at once. Untick it to leave the order
   awaiting confirmation.

![New order](images/admin-new-order.png)

"Restaurant-only" items (coffee etc.) are visible only here — see [3.1](#31-products).

### 2.4. Editing and cancelling an order

**«Изменить заказ»** (edit order), while the order is neither completed nor
cancelled: quantities, add or remove products, contacts, address, payment, delivery
fee. Existing lines keep their price and discount; new ones use the current price.
The order history gets an "Order changed" entry listing the edits, stock is
recalculated by the difference, and a Telegram notification is sent.

### 2.5. Kitchen receipt

A slip for the kitchen and the courier (not a fiscal receipt): the **«Печать чека»**
(print receipt) button in the order, on the dashboard and in the list. Every print
is recorded in the order history.

**Two copies** are printed, each cut separately:

| Copy | Contents |
| --- | --- |
| **КУХНЯ** (kitchen) | the whole order and the customer's **comment** (for the cook and the courier) |
| **КОПИЯ КЛИЕНТА** (customer copy) | the whole order **without the comment** and a **QR code to the order page**: the customer scans it to see the status and items |

The customer copy can be turned off: **Settings → Kitchen receipt → «Печатать
копию для клиента»**.

- Paper width 58 or 80 mm, a footer line and a print shift to the right —
  **«Настройки» (Settings) → «Служебный чек»**. Use the shift if the right margin is
  noticeably wider than the left: enter half of the difference (left 2 mm, right
  7 mm → `2.5`).
- Printing from a computer without a dialog — Chrome in kiosk mode; from an Android
  tablet to a network receipt printer — the **Open ESC/POS Print Service** app.
  Step-by-step setup is in the [README](../README.en.md#42-orders-and-customers).

### 2.6. Customers

**«Клиенты»** (Customers) — everyone who has ordered (by phone number). Click a name
to see all the customer's orders, correct the name, phone and e-mail across all
their orders, or **delete personal data** (name, phone, e-mail and addresses are
erased; order totals stay in the statistics). This is not possible while the
customer has unfinished orders.

---

## 3. Catalog

### 3.1. Products

**«Товары» (Products) → «Новый товар»**, or click a product. Main fields:

| Field | Notes |
| --- | --- |
| Name, description, ingredients | in 4 languages (RO / RU / EN / IT tabs); an empty language falls back to Romanian and is marked «нет перевода» (no translation) in the admin |
| Group | the menu section |
| Price, old price | the old price is shown crossed out; real discounts are better done with [promotions](#5-promotions-and-discounts) |
| Variants | sizes (25 cm / 35 cm) with a price supplement. On the site, a product with several sizes has a «Выбрать» (choose) button that opens a size picker right in the menu; with one size it goes straight to the cart |
| Sold by the slice | restaurant only: number of slices and price per slice |
| Show on site | turn off for restaurant-only items — they are sold through "New order" |
| Show on site regardless of stock | see [4.6](#46-products-shown-on-the-site-only-when-in-stock) |
| Bestseller, vegetarian, spicy, alcohol 18+ | labels on the card; alcohol requires age confirmation at checkout |
| SKU / 1C code | the product code in the accounting system, included in the [export](#11-export-to-1c) |
| Photos | several; the first is the main one, reorder by dragging |
| SEO | title, description, keywords, "short answer" per language; SEO checklist on the right |
| Recipe (stock) | ingredients used per item — see [4.3](#43-recipes-and-automatic-deduction) |

The **Products** list shows the SKU column and labels such as «Скрыт: нет рецепта»
(hidden: no recipe), «Скрыт: нет на складе (Моцарелла)» (hidden: out of stock) and
«Без учёта склада» (regardless of stock).

![Products](images/admin-products.png)

### 3.2. Product groups

Groups are menu sections (Pizza, Drinks, Alcohol…). A group has: a name in 4
languages, a **type** (Pizza, Drinks, Alcohol, Other, Custom — it sets the icon and
how photos are shown: drinks are shown whole), an icon image, sort order, «Показывать»
(show) and **«На главной»** (on the home page, in the "What we cook" block)
switches, "18+" for the whole group, and a "custom group for analytics" name
(groups with the same name are counted together in analytics).

### 3.3. Media library

All uploaded images: preview, «Скопировать ссылку» (copy link), delete. Images are
checked on upload; SVG files with scripts are rejected. Delete only files that are
definitely not used anywhere.

Files are shown 48 per page (“← Back / Next →” at the bottom), with folders at the top:
Products, Product groups, Locations, Promotions, Site appearance. Previews are
downsized, each file shows its size, and the header shows how many files there are and
how much space they take.

---

## 4. Stock

For administrators and hall managers.

![Stock](images/admin-stock.png)

### 4.1. Items and sections

- An **item** is an ingredient (flour, mozzarella) or a resale product (Coca-Cola
  0.5 l). Units: kg, g, l, ml, pcs.
- **Warehouse** — the top of the item card shows which warehouse the stock and
  minimum belong to. Name, section and unit are shared by all warehouses. When adding
  an item with several warehouses, you choose the warehouse for the initial stock.
- **Wrong unit** (pcs instead of kg) — «Изменить единицу» (change unit) in the item
  card: new unit, factor and reason. For kg ↔ g and l ↔ ml the factor is filled in
  (×1000 / ÷1000); 1 keeps the numbers (the unit was simply chosen wrong). Stock and
  minimums in all warehouses, recipes, the journal and pending requests are
  recalculated; the journal gets a «Смена единицы» (unit change) entry.
  If a person responsible for stock is assigned, for an item with history
  (movements, recipes, stock) a change by other staff goes to them **for approval** —
  in the «Заявки» (requests) tab. A new item without history can be changed by anyone
  with "Edit" access to stock.
- **«Добавить позицию»** (add item): while you type the name, existing items appear
  — clicking one opens a receipt for it, so you don't create a duplicate — and so
  do catalog products (for drinks). Two items with the same name cannot exist.
- **Minimum quantity** — below it, a "Time to restock" alert is sent.
- **1C code** — for the [export](#11-export-to-1c).
- **Sections** ("Cheese", "Drinks") — «Изменить» (edit) next to a section name
  renames it for all its items; picking an existing section from the suggestions
  moves the items into it. **«Удалить раздел»** (delete section) — items are not
  deleted, they move to "No section".
- Fields with suggestions (section, supplier) show all options when tapped — pick
  one or type your own.
- On a computer, any window can be **dragged by its title** to see what is under it.
- An item with movement history cannot be deleted — only switched off ("In use").

### 4.2. Receipt, write-off, stock count

Buttons on every item:

| Button | When | What to enter |
| --- | --- | --- |
| **«Приход»** (receipt) | a delivery arrived | quantity; **supplier** — with suggestions from previous deliveries (start typing and pick from the list); the item's last supplier is filled in automatically; comment (invoice No.) |
| **«Списать»** (write off) | spoilage, staff use | quantity and reason |
| **«Факт»** (stock count) | inventory | how much is **actually** in stock — the balance becomes exactly that |

The resulting balance is shown below the field. If the operation needs approval by
the stock manager, the button reads «Отправить на подтверждение» (send for approval)
— see [4.4](#44-stock-manager-and-approval-requests).

### 4.3. Recipes and automatic deduction

The **«Рецепт (склад)»** block in the product card lists how much of each stock item
one product uses: `0.150 kg` = 150 g. A pizza with sizes has a recipe "for all
variants" and, if needed, its own recipe per variant (it replaces the general one).
A resale drink has one line "1 pcs". A pizza slice deducts 1/N of the recipe.

- **Confirming an order** (or a new order created already confirmed) deducts
  ingredients; **cancelling** returns them; **editing** recalculates the
  difference. Everything is visible in the stock journal with a link to the order.
- A product without a recipe is not deducted from stock.
- The balance can go negative — a signal to do a stock count.

### 4.4. Stock manager and approval requests

The administrator assigns a **stock manager** (the person responsible for stock
accounting): **«Сотрудники» (Staff) →** the **«Склад»** switch on an administrator
or hall manager. While nobody is assigned, all operations are applied immediately,
as before.

Once assigned:

- **Write-offs** and **stock counts** by other staff do not change the balance —
  they become a **request**. The stock manager receives it in Telegram / by e-mail
  and sees it above the stock list and in the **«Заявки»** (requests) tab.
- **«Подтвердить»** (approve) applies the operation (the journal shows who requested
  and who approved). **«Отклонить»** (reject) requires a reason. The author is notified.
- The author can **withdraw** a request until it is reviewed.
- A stock count, when approved, sets the balance to exactly the given number even
  if it changed since the request ("now … / will be …" is shown).
- The initial quantity of a new item is also a stock count and also goes for approval.
- **Accounting rules** («Правила учёта», in the Requests tab, edited by the
  administrator): which operations need approval — receipt, write-off, stock count.
  Default: write-off and stock count.

![Stock requests](images/admin-stock-requests.png)

### 4.5. To buy, portions left, journal

- **«Закупить»** (to buy) — items below the minimum: how much is missing to the
  minimum and to "2× the minimum". The "Time to restock" alert is sent once; the
  next one only after restocking and a new drop.
- **«Хватит на»** (portions left) — how many of each product can be made from the
  current stock.
- **«Журнал»** (journal) — all movements: receipts (with supplier), write-offs,
  stock counts, deductions and returns for orders. The 🕘 icon on an item opens its
  journal.

### 4.6. Products shown on the site only when in stock

A product is shown in the site menu only if it has a **recipe** and the stock is
enough for **at least one item**. When an ingredient runs out, the product
disappears from the site immediately; after a delivery it comes back. If only the
large size can't be made, only that size disappears. In the admin "New order",
products are sold as usual.

The **«Показывать на сайте без учёта склада»** (show regardless of stock) switch in
the product card always shows it — for example, until the recipe is filled in.

With several warehouses, a product is hidden only if it can't be made in **any**
warehouse (see [4.7](#47-several-warehouses-and-locations)).

### 4.7. Several warehouses and locations

If you run several pizzerias, each can have its own warehouse — or two pizzerias can
share one.

- **«Склад» → «Склады»** (Stock → Warehouses): the list of warehouses. «Добавить
  склад» (add), rename (click the name), «Сделать основным» (make main), the
  «работает» (active) switch. Only a warehouse without history can be deleted —
  otherwise disable it.
- **«Заведения и их склады»** (Locations and their warehouses, same tab): choose a
  warehouse for each location. Choose the same warehouse for two locations and they
  share the stock.
- **Each warehouse has its own set of items.** A warehouse shows only its items,
  and its sections are built from them. The **«Позиции других складов»** (items of
  other warehouses) switch shows the rest — with an **«Добавить на этот склад»** (add to
  this warehouse) button. A new item is created in the chosen warehouse; a receipt or
  transfer also adds the item to a warehouse. **«Убрать со склада»** (remove from
  warehouse, in the item card) — only with zero stock, no pending requests, and if the
  item exists in another warehouse.
- **Recipes are shared.** If an order writes off an item from a warehouse where it is
  missing, it appears there with a negative balance — a signal to restock. Balances,
  minimums ("Time to buy"), journal and requests are per warehouse. The warehouse switcher is at the top of
  the Stock section; by default it opens the staff member's location warehouse.
- **«Переместить»** (transfer) on an item moves a quantity to another warehouse.
  Both journals show «Перемещение →» / «Перемещение ←». If write-offs need approval,
  transfers are made by the person responsible for stock.
- A new warehouse is empty: enter balances with «Факт» (actual) or transfer from
  another warehouse.

**Where an order is written off from.** An order writes off ingredients from **its
location's** warehouse:

| Order | Location |
| --- | --- |
| Site delivery | the zone's location: **Delivery →** zone → «Какое заведение доставляет» (which location delivers) |
| Site pickup | the point the customer chose (the choice appears when there is more than one pickup point: **Locations →** «Точка самовывоза») |
| Admin "New order" | the «Заведение» (location) field; defaults to the staff member's location, for delivery — the zone's location |

- **Staff member's location** — **Staff →** the drop-down next to the person.
- On the order page the location can be changed: for a confirmed order the
  ingredients return to the previous warehouse and are written off from the new one.
- The orders list has a «Заведение» filter; the location name is printed on the
  receipt and included in the new-order notification (when there is more than one
  location).
- Orders without a location and locations without a warehouse use the **main
  warehouse**. After updating to 0.26 all balances and the journal are in «Основной
  склад» (main warehouse).

---

## 5. Promotions and discounts

**«Промо и скидки» (Promotions) → «Новое промо»**. The list shows how many orders
have already got the discount ("37 / 100"), whether there is a limit, and links
using the promotion.

![Promotion form](images/admin-promo-form.png)

### 5.1. Discount type and scope

| Type | Example |
| --- | --- |
| Percent | −20% |
| Fixed amount | −50 MDL — a **discount**, not a set price |
| Special product price | Margherita for 79 MDL |
| **Bundle for a fixed price** | Margherita + Diavola + Vegan for 350 MDL; any 3 pizzas for 350 MDL |

**Bundle.** The discount applies only when the whole bundle is in the cart:
- **«Все выбранные товары — по 1 шт.»** (all selected products, 1 of each; scope
  "specific products", at least 2): every selected pizza is required. Without one of
  them — regular price.
- **«Любые N шт. из выбранных»** (any N items) — products, groups or a type: e.g. any 3
  pizzas from the "Pizza" group. The most expensive matching items go into the bundle.
- Discount = bundle items total − bundle price. Two full bundles — discount on both;
  extra items at the regular price. Sizes (25/35 cm) count by their price.

Common mistake: "3 pizzas for 350" set up as "Fixed amount" is a 350 MDL discount, and
a single 100 MDL pizza becomes free. Use "Bundle" for such offers.

| Scope | When to use |
| --- | --- |
| **«Отдельные товары»** (specific products) | particular items. Search by name, products grouped by menu section, "select all" per group, selected items shown as chips at the top (remove with ×) |
| **«Группы товаров»** (menu sections) | a whole section such as "Pizza" or "Drinks", including products added later |
| **«Все группы одного типа»** (all groups of one type) | every group with the same type (e.g. "Classic pizza" and "Premium pizza" — both of type "Pizza"). Each type lists the groups it currently includes |
| **«Весь заказ»** (whole order) | a discount on the entire cart |

Also: **minimum order amount**, **start and end** (calendar, 15-minute steps,
"Now", "+7 days", "+30 days", "+1 year" buttons), **"Combines with other
promotions"**. Of several non-combinable discounts, the most favourable one applies.
The public name of the promotion (in 4 languages) is shown to the customer in the cart.

### 5.2. Promo code and where the discount applies

- **Without a promo code** — the discount applies automatically.
- **With a promo code** — only after the code is entered in the cart (or when the
  customer arrives through a [link with the promotion](#6-links-and-qr-codes)).

| "Where it applies" | On the site | In "New order" |
| --- | --- | --- |
| Site and admin orders | without a code — automatically, with a code — by code | without a code — automatically, with a code — staff tick it manually |
| Site only | as usual | does not apply |
| Admin only | does not apply | staff tick it in "New order" |

**"Who can select it in New order"** — role checkboxes; other roles don't see the
discount and the server won't apply it.

### 5.3. Participant limit

The **«Ограничение участников»** (participant limit) block:

- **Order limit** — how many orders get the discount (e.g. 100);
- **One order per phone number** — a repeat order from the same number doesn't get
  the discount.

Together this means "first 100 people". Orders from the site and from the admin
both count; cancelled orders free their place. Once the places run out, nobody gets
the discount — not even someone with the code or the link: the customer sees "The
offer has ended" in the cart. Two simultaneous orders cannot both take the last
place. If the total changes while the customer is checking out, the site shows the
new total and asks them to confirm again.

### 5.4. Ad-link-only promotion

The **«Только по рекламной ссылке»** (ad link only) switch requires a promo code and
a promotion that applies on the site. Then:

- a manually entered code does not work;
- the discount applies only to someone who came through a [link](#6-links-and-qr-codes)
  with this promotion, and only until their first purchase;
- if the link is forwarded to someone else after the order (with the same ad click
  ID), the site shows "This link has already been used for an order" and gives no
  discount;
- a new click on the ad is a new visit, so the discount is available again. To allow
  one purchase per person, also enable "One order per phone number".

### 5.5. “Promotions” section on the website

The website has a **«Акции» (Promotions)** section (a menu item next to “Menu”). It
shows cards of the promotions you decided to show to customers, in two blocks:
**“Current promotions”** and **“Past promotions”**. If there is nothing to show — a
placeholder page “Promotions coming soon” with a “View the menu” button.

**How to show a promotion.** In the promotion form, the **«Раздел «Акции» на сайте»
(“Promotions” section on the website)** block:

| Field | What it does |
| --- | --- |
| Show on website | the promotion card appears in the section |
| Promotion description for customers | terms in plain words in 4 languages; an empty language → Romanian |
| Promotion image | optional, landscape 16:9; without it — a red panel with the discount |

To show or hide quickly — the **«На сайте / Скрыта» (On website / Hidden)** button
in the promo list.

**Card order.** Above the promotions list there is a **«Порядок на странице
«Акции»»** (order on the Promotions page) block — shown when the site has two or
more running promotions. Rows go top to bottom exactly as on the site: drag a row
or use ↑/↓. **«Закрепить»** (pin) puts a promotion above all unpinned ones,
«Открепить» returns it to the common list. A promotion that has ended (time or
places ran out) moves to "Ended promotions" and does not stay on top, even if it
was pinned.

**What the customer sees:** the discount in large type (“−20%”, “−50 MDL” or a
special price), the name and description, the end date (“Until 31.12.2026”), the
minimum total, places left when there is a limit, the promo code with a “Copy”
button (or “The discount applies automatically”), and the menu sections or products
of the promotion with prices and an “Add to cart” button.

**Important:**

- **a hidden promotion keeps working** — automatically, by promo code or by link.
  The flag only affects the showcase;
- while the promotion is on, its period is running and places remain — it is under
  “Current”;
- when it expires, runs out of places or you turn it off — the card moves to
  **“Past promotions”** marked “The promotion ended on …” / “All places have been
  taken” / “The promotion has ended”, without the promo code or buy buttons. The
  latest 12 past promotions are shown; to remove a card completely, turn off “Show
  on website”;
- “ad link only” and “admin only” promotions cannot be shown: they can only be
  obtained via the link or from staff;
- the “Promotions” menu item is always there; the empty placeholder page is not
  indexed by search engines, and the section with cards is in the sitemap for Google.

The promo list has two tabs: **«Действуют сейчас» (Running now)** — on, in period,
with places left — and **«Все» (All)**. Next to them — how many promotions are on
the website now and an “Open” link.

**Example.** “Drinks −10% with code DRINKS10”: description “Any drink from the menu
10% cheaper”, turn on “Show on website”. The website shows a card with the code, a
“Copy” button and a link to the “Drinks” section.

---

## 6. Links and QR codes

Your own "dynamic" link instead of paid QR services: the code points to
`lastoria.md/go/…`, and the site decides where to go next. You can change the
destination at any time — a printed code stays the same.

![Links and QR](images/admin-links.png)

### 6.1. Creating a link

**«Ссылки и QR» (Links and QR) → «Новая ссылка»**:

| Field | Notes |
| --- | --- |
| Name | for yourself: "Instagram, December — pizza −20%" |
| Link address | `/go/insta-dec` — Latin letters, digits, hyphen. The shorter, the simpler the QR code. After the first visits the address is **locked**, see [6.5](#65-editing-disabling-and-deleting-a-link) |
| Destination | home page, menu, product group, a specific product |
| Site language | "visitor's browser" or a fixed language (e.g. Russian for a Russian-language ad) |
| Promotion | a promotion with a code that applies on the site: the code is put into the cart automatically and a banner "Offer activated" appears at the top of the site ("Places left" if there is a limit) |
| UTM tags | see [6.3](#63-utm-tags) |
| Link works | a disabled link leads to the home page, without the promotion |

**How the language is chosen:** fixed in the link → the language the visitor already
chose on the site → the phone's language (Romanian and Russian take priority over
English) → Romanian. `/go` without a link name leads to the home page.

### 6.2. QR code for printing

The link page shows the QR code with **«SVG для печати»** (SVG for print — for the
print shop, scales without quality loss) and **PNG** buttons. Below the code — the
design:

| Field | Options |
| --- | --- |
| Design | **Square** or **Round with pattern** (a circle with a decorative pattern around the code) |
| Center label | e.g. “SCAN ME” (a button fills it in), up to 2 lines; empty — no label |
| Caption below the code | e.g. “La Storia”; empty — no caption |
| Color | black or burgundy, as on the website |

The choice is remembered in this browser. Error correction is high: the center label
covers about 5% of the code and the scanner restores it. All variants were checked
with two different scanners.

- Print at least **2.5 × 2.5 cm**, the round one — **from 3 cm**.
- **Don't crop the white margin around the code**: the scanner finds the code's
  edges by contrast with it. In the round design this is the white ring between the
  code and the pattern — the pattern is just decoration.
- After printing, test the code with a phone camera.
«Проверить» (check) opens the link the same way a visitor would.

### 6.3. UTM tags

Tags let you tell visits apart in Google Analytics and in the link analytics. Below
the "Source" and "Medium" fields there are buttons with ready-made values: tap one
and it replaces the text in the field. You can also type your own word (Latin
letters, digits, dot, hyphen, underscore); the cross in the field clears it.

| Where the link is used | Source | Medium | Campaign |
| --- | --- | --- | --- |
| Table sticker | `qr` | `offline` | `stol` |
| Flyer, delivery box | `qr` | `offline` | `flyer`, `box` |
| Instagram ad | `instagram` | `paid` | `insta-dec` |
| Post or story | `instagram` | `social` / `story` | — |
| Facebook ad | `facebook` | `paid` | — |
| Telegram channel | `telegram` | `social` | — |
| Viber broadcast | `viber` | `sms` | — |

Rule: **one platform — one link**. An empty campaign defaults to the link address.

### 6.4. Visit analytics

On the link page:

- **Link opens** — all opens by people for all time, 7 and 30 days, per day. Link
  previews in social networks and messengers (bots) are not counted.
- **Visit analytics** (today / 7 / 30 / 90 days / all time):
  - **unique visits** — one person from the first open until a purchase; repeat
    opens by the same person (same ad click ID or same browser) are counted
    separately;
  - **orders, conversion, revenue** — a visit is "closed" by an order;
  - breakdown by **platform** (Instagram, Facebook, Telegram, TikTok, Google, QR
    code…), **country**, **device** and **operating system**;
  - **latest visits** with the status "no purchase" / "Order for … MDL";
  - "Opens of a used link" — how often an already used link was opened (e.g.
    forwarded after the order).
- **Promotion** — how many orders used the promotion's code and their total.

![Link analytics](images/admin-link-analytics.png)

The country is detected from the IP address with the built-in DB-IP Lite database;
the IP itself is not stored. Telegram, WhatsApp and Viber open links in an external
browser without platform hints — create a separate link with source `telegram` /
`viber` for them. The site sets an `ls_visit` cookie (30 days) that links the order
to the visit — mention it in the cookie policy («Тексты страниц», Page texts).

Country flags are shown as images: Windows cannot draw emoji flags. An unknown
country (local network, VPN without a country) shows a globe icon.

### 6.5. Editing, disabling and deleting a link

A link that already has visits can be changed almost completely without breaking
the printed QR code: destination, promotion, language, tags.

| Action | What happens |
| --- | --- |
| Change the **address** | The field is locked (padlock). The "Edit" button asks for confirmation: after the change old QR codes lead to the home page without the promotion |
| Change the **UTM tags** | The QR code keeps working; in Google Analytics new visits go under the new tags — the form reminds you |
| **Disable** | Asks for confirmation. Printed codes lead to the home page without the promotion; statistics are kept and you can turn it back on at any time |
| **Delete** | A warning with the number of visits: statistics are deleted too. If the link is simply no longer needed, disable it instead |

**Visits to deleted and disabled links** — a block at the bottom of the «Ссылки и
QR» (Links and QR) page (last 30 days). It shows "lost" codes: the address, what
happened to it (deleted, address changed to …, disabled, never existed), the number
of visits and the last one. If there are visits, printed QR codes or ads are still
out there: create a link with the same address again or turn the disabled one back
on. Bots are not counted; at most 200 different addresses are recorded per day
(protection against scanners).

---

## 7. Delivery

**«Доставка»** (Delivery) — cities and zones. A zone has a name in 4 languages, a
**delivery fee** and **"free from amount"** (optional); «Скрыть» / «Показать»
(hide / show) buttons and zone order. The customer picks the city and zone at
checkout and the fee is calculated automatically. The minimum order amount is in
**Settings → Restaurant**. With several locations, each zone has **«Какое заведение
доставляет»** (which location delivers) — ingredients are written off from its
warehouse ([4.7](#47-several-warehouses-and-locations)).

## 8. Site texts and translations

| What to change | Where |
| --- | --- |
| "About us", "Delivery", policies, home page story, cookie banner | **«Тексты страниц»** (Page texts) → page → fields in 4 languages. "Default" restores the original text; an empty field hides the paragraph |
| FAQ at the bottom of "Delivery" | **«Вопросы и ответы»** (FAQ): add, hide, reorder by dragging. Answers can use `{min}`, `{address}`, `{hours}` |
| Locations on the "About us" page | **«Заведения»** (Locations): text, address, phone, hours, photo gallery |
| Any interface text (buttons, labels, e-mails) | **«Переводы»** (Translations) — a searchable table of all texts |

## 9. Settings

| Block | Contents |
| --- | --- |
| Restaurant | name, phone, pickup address, e-mail, minimum order amount, map coordinates, opening hours (text on the site) |
| Website ordering hours | **ordering hours** per weekday (days off, windows past midnight, "stop accepting N minutes before closing"). Outside these hours the cart and checkout show "We are not taking online orders right now" and when ordering opens; the server rejects such orders. **Orders can always be placed from the admin panel** — e.g. for events. Off — the website takes orders around the clock |
| Brand | logo; **site icon** (square, 512×512+) — the site makes all sizes from it: tab 16/32/48 and `/favicon.ico`, iPhone 180, Android 192/512; **simplified tab icon** (optional) — a simple mark for sizes 16–48, where the full logo is unreadable; home page image |
| Default SEO | home page title and description, "short answer" |
| Site footer | two columns of links ("Information", "Documents"): order — drag or ↑/↓, ⇄ moves to the other column, a switch hides a link from the footer (the page still opens by its direct link), column headings in 4 languages (empty — default). "Alcohol 18+" disappears by itself when the site has no 18+ products |
| Footer: copyright | `{year}` — current year, `{name}` — restaurant name |
| Kitchen receipt | paper width, footer line, print shift to the right, customer copy with QR |
| Notifications | shared Telegram chat (chat ID), forum topics for orders and "Time to restock", "Connect bot to site", "Test shared chat" |
| Home page: blocks | "Short answer", "Story", "Delivery / Pickup / Payment" cards |
| Alcohol 18+ | the "Are you 18?" window when entering the alcohol section |
| Cookies and analytics | cookie banner, **Google Analytics ID** (`G-…`) — analytics loads only after the visitor's consent |
| Google: product descriptions | **Product returns** for Google product markup: “Do not specify” or “Returns not accepted (food products)”. Set it only if it is true. The delivery fee is taken from “Delivery” automatically |

### 9.1. Site appearance

The **«Оформление» (Appearance)** menu item (administrators only) holds seasonal
modules you can switch on and off without a developer. There is one module so far:
**snowflakes** — drawn six-armed crystals of three kinds that fall and slowly
rotate over the website.

| Field | What it does |
| --- | --- |
| Switch | turns the module on |
| From / To (day.month) | display period. It may span New Year: `01.12` — `15.01` |
| How much snow | Light / Normal / Heavy |
| Show on phones | turn off if snow makes the menu hard to read on a phone |

- Outside the period there is no snow even if the module is on: no need to turn it
  off after the holidays, and next December the snow comes back by itself.
- Snowflakes do not block taps and do not slow the site down: they appear after
  the page has loaded and stop while the tab is hidden.
- Visitors who turned on “reduce motion” in their system settings do not see snow.
- After «Сохранить» (Save) the website updates within a minute.

**Example.** For New Year: turn the module on, period `05.12` — `10.01`,
“Normal”. On 11 January the snow disappears by itself.

## 10. Sales analytics

**«Аналитика»** (Analytics): period (today … a year, or custom dates) and chart step
(hours, days, weeks, months).

- **Sales over time** — revenue, orders, average check.
- **Sales by products and groups** — up to 6 lines (products, groups, types),
  revenue or units, a table with shares.
- **Sales structure** — shares by type or group; click to expand the products.
- **Top 15 products** — by revenue or quantity.
- **Promotion performance** — orders with a discount, total and average discount.

![Analytics](images/admin-analytics.png)

## 11. Export to 1C

**«Выгрузка в 1С»** (Export to 1C): what to export, period, format → **«Скачать»** (download).

| Dataset | Contents |
| --- | --- |
| Sales by product | code, product, variant, quantity, amount before discount, discount, amount |
| Orders by line | date, number, status, source, fulfilment, payment + lines; delivery as a "Delivery" line (code `DELIVERY`) |
| Ingredient consumption | per stock item: consumption by orders and manual write-offs |
| Stock movements | receipts with supplier, write-offs, stock counts, deductions and returns |
| Stock balances | current balances and minimums |

- **CSV**: separator ";" with decimal comma (Excel and 1C with Russian/Romanian
  settings) or "," with decimal point; UTF-8, or Windows-1251 for older 1C versions.
- **JSON** — for ERP, CRM and 1C data processors.
- Orders — "all except cancelled" or "completed only". Ingredient consumption appears
  when an order is confirmed.
- **Automatic exchange**: if `EXPORT_API_TOKEN` is set in the server's `.env`, the
  accounting system can fetch data from `/api/export/…` itself (the address and
  parameters are shown on the export page).
- Codes for matching 1C catalogs: "SKU / 1C code" on products and "1C code" on stock
  items.
- **Several warehouses**: the «Склад» (warehouse) field, or the `wh=…` parameter in
  the exchange address. Sales and orders — orders of that warehouse's locations;
  consumption, movements and balances — of that warehouse. Files have "Warehouse"
  and "Location" columns.

![Export to 1C](images/admin-export.png)

## 12. Activity log

**«Журнал действий»** (Activity log, administrator; other roles if given "View" access) — who did what and when: orders
(statuses, cancellations with reasons, edits, receipt prints), stock (operations,
requests, recipes), products and prices, promotions, links, texts, settings, staff,
customers, exports, admin sign-ins (and wrong passwords with IP). Filters: section,
staff member, period, search. Entries are kept for 400 days. Passwords and intercom
codes are never logged.

## 13. Staff and data cleanup

**«Сотрудники» (Staff) → «Добавить сотрудника»**: name, e-mail, role, password twice.
Also: change password, disable (sign-in is blocked immediately), delete, the staff
member's notifications, and the **«Склад»** switch (stock manager, assigned by the
administrator). You cannot delete or disable yourself, change your own role, or
delete the last administrator.

### 13.1. Access by section

Each admin section has three levels:

| Level | Meaning |
| --- | --- |
| **Hidden** («Скрыто») | the section is not in the menu and the page does not open |
| **View** («Просмотр») | everything is visible but buttons and fields are disabled; a "View only" banner is shown. Search, filters, copying a link and downloading a QR code still work |
| **Change** («Изменение») | full access to the section |

- **Role permissions** («Права ролей») — a table at the bottom of the Staff page
  (administrator only): what hall managers and operators get by default. "Reset to
  original" restores the initial permissions.
- **Personal access** — the **«Доступ»** (Access) button next to an employee: for
  any section choose "As for the role" or a personal value. Example: «Выгрузка в
  1С» (1C export) is hidden for the hall manager role, but the accountant manager
  personally gets "View".
- Analytics, export and the activity log can only be viewed — they have no "Change"
  level. The administrator always sees everything; data cleanup is
  administrator-only.
- Only the administrator changes permissions. Changes apply immediately, without
  signing in again. The server checks permissions too: a disabled button cannot be
  bypassed.
- Only an employee with "Change" access to stock can be the stock manager; "Time to
  restock" alerts go only to those who can see stock.

### 13.2. Session length and activity

In the **Access** dialog you set how long a sign-in lasts: **until midnight (00:00
Chișinău time)**, 8 or 12 hours, 24 hours, 7 or 30 days, or **no limit**. It counts
from sign-in; when it expires the admin panel asks to sign in again ("Session
ended"). **End all sessions** signs the employee out on all devices. Changing another
employee's password ends their sessions automatically.

After updating to version 0.24 every employee has to sign in once more.

Activity in the staff list:

- **online** — used the admin panel within the last 5 minutes; otherwise, when they
  were last seen;
- **actions today** and **last action** — from the activity log;
- **log** — opens the activity log filtered by this employee;
- session length and a "personal access" mark if set.

### 13.3. Data cleanup

**«Очистка данных»** (Data cleanup, administrator only) — e.g. after test orders,
before launch: all order history, all customers, all staff except administrators.
You have to type the word `УДАЛИТЬ` and your password. **This cannot be undone** —
back up the database first (aaPanel → Databases → Backup).

---

## 14. Step-by-step scenarios

### 14.1. "First 100" Instagram promotion

Goal: −20% on all pizza for the first 100 customers coming from an Instagram ad; no
repeat discount; the discount cannot be passed on to a friend.

1. **Promotions → New promotion**: name "Instagram −20% pizza", public name in 4
   languages, type "Percent", value `20`, scope "Product groups" → "Pizza", promo code
   `INSTA20`, "Where it applies" — "Site only".
2. "Participant limit": limit `100`, **"One order per phone number"**, **"Ad link
   only"**. Save.
3. **Links and QR → New link**: "Instagram December", address `insta-dec`,
   destination group "Pizza", language — visitor's browser, promotion "Instagram −20%
   pizza", source `instagram`, medium `paid`.
4. Paste `https://lastoria.md/go/insta-dec` into Meta Ads Manager.
5. Monitor: **Links and QR → the link → Visit analytics** (visits, orders,
   conversion, countries) and **Promotions** ("37 / 100").

### 14.2. QR sticker on a table

1. **Links and QR → New link**: "Table", address `stol`, destination "Menu",
   language — visitor's browser, no promotion, source `qr`, medium `offline`.
2. On the link page — **"SVG for print"** → send to the print shop (at least 2.5 cm,
   don't crop the white margin).
3. Later, to point the sticker to the New Year menu or a promotion, change
   "Destination" / "Promotion" in the same link — no reprinting needed.

### 14.3. Receiving a delivery from a supplier

1. **Stock** → find the item (search) → **Receipt**.
2. Quantity, **supplier** (start typing and pick from the suggestions), comment
   "invoice No. …" → **«Записать»** (save).
3. Products hidden from the site because of a shortage come back automatically.

### 14.4. Stock count with approval

1. The administrator assigns the stock manager: **Staff →** the **«Склад»** switch on
   the accountant / senior manager.
2. A hall manager counts the cheese: **Stock → Mozzarella → Count** → `4` → "Send
   for approval".
3. The stock manager gets a Telegram message, opens **Stock → Requests**, checks
   "now 2.8 kg → will be 4 kg" and presses **«Подтвердить»** (approve) — or
   **«Отклонить»** (reject) with the reason "recount, please".

### 14.5. Phone order with a discount

1. **Dashboard → "+ New order"** → «По телефону» (by phone).
2. Enter the number — a returning customer's name and address are filled in.
3. Add products, tick the discount in the «Скидка» (discount) block.
4. Leave "Confirm immediately" on → **«Оформить заказ»** (place order) — the receipt
   prints automatically if auto-print is enabled.

### 14.6. Monthly export to 1C

1. **Export to 1C** → "Sales by product", last month, "Completed only", CSV, ";",
   UTF-8 → **Download** → import into 1C.
2. Then "Ingredient consumption" for the same period — for writing off materials.
3. To automate it, ask the server administrator to set `EXPORT_API_TOKEN` and
   configure a 1C exchange processor with the address from the export page.

---

## 15. FAQ

**No sound for new orders.** Tap the page once after opening it (browsers require
it), check 🔔 in the header and ⚙ "This device → Test sound".

**A product disappeared from the site.** Most likely an ingredient ran out: the
**Products** list shows "Hidden: out of stock (…)". Record a receipt or enable "Show
on site regardless of stock".

**A customer says the discount didn't apply.** Check in **Promotions**: dates,
"Active", minimum amount, limit ("100 / 100" — no places left), "One order per phone
number" (the number has already used it), "Ad link only" (a manually entered code
doesn't work).

**The QR code opens the home page instead of the menu.** The link is disabled,
deleted, or its address was changed after printing. Check **Links and QR**.

**The operator can't see the stock.** By design: stock is for administrators and hall
managers; for operators, ingredients are deducted automatically by recipe.

**A write-off "hangs" and doesn't change the balance.** It is waiting for the stock
manager's approval: **Stock → Requests**.

**Where is the site's change history?** At the bottom of the admin menu — `ver: …`;
click it for the changelog by version.

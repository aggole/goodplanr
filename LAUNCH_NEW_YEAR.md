# Launching next year's planner

## 1. Code (one line)
- `lib/planner-config.ts` → change `PLANNER_YEAR` to the new year.
- Optional: update `"year"` in `config/classic_config.json` (only used by the /builder page).
- Push to the branch Vercel deploys from (usually `main`).

## 2. Lemon Squeezy (app.lemonsqueezy.com)
1. **Products → New product** (or duplicate last year's): name it "GoodPlanr {YEAR} Digital Planner", set the price.
2. On the product, turn on **Generate license keys**. Each buyer gets a key in their receipt email.
   They enter it on the site to unlock the download.
3. Optional: under **Confirmation modal / email**, add a button linking to `https://<your-site>/`
   so buyers come back to enter their key.
4. Copy the product's checkout link (**Share** button), e.g. `https://goodplanr.lemonsqueezy.com/checkout/buy/...`.
5. Make sure the store is activated (Settings → Store) so it can take live payments, not only test mode.

## 3. Vercel → Project → Settings → Environment Variables
| Variable | Value |
|---|---|
| `NEXT_PUBLIC_CHECKOUT_URL` | where the Buy button goes (shop product page or checkout link). Leave empty to hide the button |
| `LEMONSQUEEZY_STORE_ID` | your store ID (Settings → Stores), optional |
| `LEMONSQUEEZY_PRODUCT_IDS` | the new product's ID, optional. Set it so last year's keys don't unlock this year |
| `ACCESS_CODES` | comma-separated manual codes for Shopify/Etsy/gift customers. **Required** for codes to work. Use long random codes, never guessable ones like `PLAN2027`, and never put them in the code (the repo is public) |

After changing env vars, **redeploy** (Deployments → ⋯ → Redeploy).

**Each new year:** set `LEMONSQUEEZY_PRODUCT_IDS` to the *new* product's ID only, and replace last year's
code in `ACCESS_CODES` with a new random one (and print the new one in the new year's how-to PDF). Otherwise last year's buyers can unlock the new planner.
License keys are set to **Unlimited** length on purpose: the product, not the expiry, decides which year a key unlocks.

## 4. Test
- Make a test-mode purchase in Lemon Squeezy, enter the key on the site, download, and check that the PDF says the new year.
- Check holidays for a couple of countries. China/Taiwan/HK/JP holiday dates for a new year are only
  final once their governments publish them, so check those against the official calendars.

## 5. Shopify
Once Lemon Squeezy sales work, point your shop links (Instagram, Etsy listings, etc.) to the site,
then cancel the Shopify plan.

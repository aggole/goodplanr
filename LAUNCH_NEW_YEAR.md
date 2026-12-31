# Launching next year's planner

## 1. Code (one line)
- `lib/planner-config.ts` → change `PLANNER_YEAR` to the new year.
- Optional: update `"year"` in `config/classic_config.json` (only used by the /builder page).
- Merge to `main`; Vercel deploys it.

## 2. New access code
1. Make a new random code (16 letters/numbers, nothing guessable like `PLAN2028`).
2. Vercel → Project → Settings → Environment Variables → edit `ACCESS_CODES` (type **Secret**)
   and replace last year's code with the new one, so last year's buyers can't unlock the new planner.
   Never put codes in the code: this repository is public.
3. Redeploy (Deployments → ⋯ → Redeploy).

## 3. Shop (Shopify)
1. Update the how-to PDF: new year, new code, link to goodplanr.com, fresh screenshot.
2. Shopify product: not a physical product (no shipping); attach the PDF with the Digital Downloads app.
3. Optional: set `NEXT_PUBLIC_CHECKOUT_URL` (type **Config**) in Vercel to the product page,
   to show a "Buy the {year} Planner" button on goodplanr.com. Redeploy after changing it.

## Vercel environment variables
| Variable | Type | Value |
|---|---|---|
| `ACCESS_CODES` | Secret | this year's code(s), comma-separated |
| `NEXT_PUBLIC_CHECKOUT_URL` | Config | optional: where the Buy button goes |
| `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET` | Config | Sanity (banner slider, reviews) |

Sanity also needs the site's domains in its **CORS origins** (sanity.io/manage → API), or the slider and reviews stay empty.

## 4. Test
- Buy (or use the code), download, and check the PDF says the new year and the links work.
- Check holidays for a couple of countries. China/Taiwan/HK/JP holiday dates for a new year are only
  final once their governments publish them, so check those against the official calendars.

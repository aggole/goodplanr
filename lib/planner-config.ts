// The year the shop is currently selling. Change this once a year to launch the next planner.
export const PLANNER_YEAR = 2027;

// Lemon Squeezy checkout link for the current planner product.
// Set NEXT_PUBLIC_LEMONSQUEEZY_CHECKOUT_URL in Vercel to the 2027 product's checkout link
// (Lemon Squeezy > Products > your product > Share). The fallback is the old 2026 link.
export const LEMONSQUEEZY_CHECKOUT_URL =
    process.env.NEXT_PUBLIC_LEMONSQUEEZY_CHECKOUT_URL ||
    'https://goodplanr.lemonsqueezy.com/checkout/buy/952fbb0d-c13f-457f-9d4d-811b6ed1e3e8';

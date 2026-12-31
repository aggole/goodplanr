// The year the shop is currently selling. Change this once a year to launch the next planner.
export const PLANNER_YEAR = 2027;

// Where the "Buy" button sends customers: a Shopify product page, a Stripe payment link,
// or a Lemon Squeezy checkout link. Set NEXT_PUBLIC_CHECKOUT_URL in Vercel (type: Config).
// If it's not set, the Buy button is hidden and customers only see the access-code box.
export const CHECKOUT_URL =
    process.env.NEXT_PUBLIC_CHECKOUT_URL || process.env.NEXT_PUBLIC_LEMONSQUEEZY_CHECKOUT_URL || '';

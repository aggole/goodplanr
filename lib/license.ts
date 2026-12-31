/**
 * Server-side access check for planner downloads.
 *
 * A customer gets in with either:
 *  1. A Lemon Squeezy license key (turn on "Generate license keys" on the
 *     product in Lemon Squeezy; the key is in the customer's receipt email), or
 *  2. A manual access code (for Etsy / Shopify / gift customers), set in the
 *     ACCESS_CODES env var as a comma-separated list. Keep codes out of the code:
 *     this repository is public.
 *
 * Optional env vars that tighten the Lemon Squeezy check:
 *  - LEMONSQUEEZY_STORE_ID:   only accept keys from this store
 *  - LEMONSQUEEZY_PRODUCT_IDS: only accept keys for these products (comma-separated),
 *    e.g. just the 2027 planner, so a 2026 key doesn't unlock 2027
 */


function listFromEnv(value: string | undefined): string[] {
    return (value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

// Codes live only in the ACCESS_CODES env var (Vercel), never in this public repo.
function accessCodes(): string[] {
    const codes = listFromEnv(process.env.ACCESS_CODES).map((c) => c.toUpperCase());
    if (codes.length === 0) console.warn('ACCESS_CODES is not set: no access codes will work');
    return codes;
}

export type AccessResult = { valid: boolean; source?: 'code' | 'lemonsqueezy'; error?: string };

export async function checkAccess(rawKey: unknown): Promise<AccessResult> {
    if (typeof rawKey !== 'string' || !rawKey.trim()) {
        return { valid: false, error: 'Please enter your license key or access code.' };
    }
    const key = rawKey.trim();

    if (accessCodes().includes(key.toUpperCase())) {
        return { valid: true, source: 'code' };
    }

    try {
        const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ license_key: key }).toString(),
        });
        const data = await res.json().catch(() => null);

        if (!data?.valid) {
            return { valid: false, error: 'Invalid license key or access code.' };
        }

        const storeId = process.env.LEMONSQUEEZY_STORE_ID;
        if (storeId && String(data.meta?.store_id) !== storeId) {
            return { valid: false, error: 'This license key is not for GoodPlanr.' };
        }

        const productIds = listFromEnv(process.env.LEMONSQUEEZY_PRODUCT_IDS);
        if (productIds.length > 0 && !productIds.includes(String(data.meta?.product_id))) {
            return { valid: false, error: 'This license key is for a different product.' };
        }

        return { valid: true, source: 'lemonsqueezy' };
    } catch (error) {
        console.error('Lemon Squeezy license check failed:', error);
        return { valid: false, error: 'Could not check your key right now. Please try again in a minute.' };
    }
}

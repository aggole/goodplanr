/**
 * Server-side access check for planner downloads.
 *
 * Customers unlock downloads with an access code from their purchase (the code printed
 * in the how-to PDF that Shopify delivers). Codes are set in the ACCESS_CODES env var
 * in Vercel (type: Secret) as a comma-separated list. Keep codes out of the code:
 * this repository is public.
 */

function listFromEnv(value: string | undefined): string[] {
    return (value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

function accessCodes(): string[] {
    const codes = listFromEnv(process.env.ACCESS_CODES).map((c) => c.toUpperCase());
    if (codes.length === 0) console.warn('ACCESS_CODES is not set: no access codes will work');
    return codes;
}

export type AccessResult = { valid: boolean; error?: string };

export async function checkAccess(rawKey: unknown): Promise<AccessResult> {
    if (typeof rawKey !== 'string' || !rawKey.trim()) {
        return { valid: false, error: 'Please enter your access code.' };
    }
    if (accessCodes().includes(rawKey.trim().toUpperCase())) {
        return { valid: true };
    }
    return { valid: false, error: 'Invalid access code.' };
}

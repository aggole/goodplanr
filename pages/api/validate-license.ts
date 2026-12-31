import type { NextApiRequest, NextApiResponse } from 'next';
import { checkAccess } from '../../lib/license';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
        res.status(405).json({ valid: false, error: 'Only POST requests allowed' });
        return;
    }

    const result = await checkAccess(req.body?.key);
    res.status(result.valid ? 200 : 401).json({ valid: result.valid, error: result.error });
}

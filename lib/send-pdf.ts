import type { NextApiResponse } from 'next';

const CHUNK_SIZE = 1024 * 1024; // 1MB

/**
 * Sends a PDF as a streamed (chunked) response.
 * Vercel limits non-streamed function responses to 4.5MB; streamed responses
 * don't have that limit, so this works for the 6-10MB CJK planners too.
 */
export async function sendPdf(res: NextApiResponse, pdfBytes: Uint8Array, filename: string): Promise<void> {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    // No Content-Length on purpose: the response goes out in chunks.

    const buffer = Buffer.from(pdfBytes.buffer, pdfBytes.byteOffset, pdfBytes.byteLength);
    for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
        const ok = res.write(buffer.subarray(offset, offset + CHUNK_SIZE));
        if (!ok) await new Promise<void>((resolve) => res.once('drain', () => resolve()));
    }
    res.end();
}

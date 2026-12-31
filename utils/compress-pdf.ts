import ILovePDFApi from '@ilovepdf/ilovepdf-nodejs';
import ILovePDFFile from '@ilovepdf/ilovepdf-nodejs/ILovePDFFile';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// Give up on compression after this long and send the uncompressed PDF instead,
// so a slow or unresponsive iLovePDF never leaves the download stuck.
const COMPRESSION_TIMEOUT_MS = Number(process.env.ILOVEPDF_TIMEOUT_MS) || 90_000;

// The planner now shrinks itself (lib/pdf-dedupe.ts) to about 3MB, so iLovePDF is only
// used as a backup if a PDF is still bigger than this (Vercel can send about 4.5MB).
const ILOVEPDF_ONLY_ABOVE_BYTES = 4 * 1024 * 1024;

/**
 * Compresses a PDF using iLovePDF API
 * @param pdfBytes - Input PDF as Uint8Array
 * @returns Compressed PDF as Uint8Array
 */
export async function compressPdfWithILovePDF(
    pdfBytes: Uint8Array
): Promise<Uint8Array> {
    if (pdfBytes.length <= ILOVEPDF_ONLY_ABOVE_BYTES) {
        console.log(`PDF is already ${(pdfBytes.length / 1024 / 1024).toFixed(2)}MB, skipping iLovePDF`);
        return pdfBytes;
    }

    // API key should be set in environment variable
    const apiKey = process.env.ILOVEPDF_PUBLIC_KEY;

    if (!apiKey) {
        console.warn('iLovePDF API key not configured, skipping compression');
        return pdfBytes;
    }

    let currentStep = 'starting';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<Uint8Array>((resolve) => {
        timer = setTimeout(() => {
            console.warn(`iLovePDF compression timed out after ${COMPRESSION_TIMEOUT_MS / 1000}s (stuck at: ${currentStep}), sending uncompressed PDF`);
            resolve(pdfBytes);
        }, COMPRESSION_TIMEOUT_MS);
    });

    try {
        return await Promise.race([compress(pdfBytes, apiKey, (step) => {
            currentStep = step;
            console.log(`iLovePDF: ${step}`);
        }), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

async function compress(
    pdfBytes: Uint8Array,
    apiKey: string,
    onStep: (step: string) => void
): Promise<Uint8Array> {
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `input-${Date.now()}.pdf`);
    const outputPath = path.join(tmpDir, `compressed-${Date.now()}.pdf`);

    try {
        // Write input PDF to temp file
        fs.writeFileSync(inputPath, Buffer.from(pdfBytes));

        // Initialize iLovePDF API
        const instance = new ILovePDFApi(apiKey, process.env.ILOVEPDF_SECRET_KEY || '');

        // Create compress task
        const task = instance.newTask('compress');
        onStep('starting task');
        await task.start();

        // Add file
        const file = new ILovePDFFile(inputPath);
        onStep(`uploading ${(pdfBytes.length / 1024 / 1024).toFixed(1)}MB`);
        await task.addFile(file);

        // Process compression task
        onStep('compressing');
        await task.process();

        // Download compressed file - returns the data
        onStep('downloading result');
        const data = await task.download();

        // Write to output file
        fs.writeFileSync(outputPath, data);

        // Read compressed PDF
        const compressedBytes = fs.readFileSync(outputPath);

        console.log(`Compression successful: ${(pdfBytes.length / 1024 / 1024).toFixed(2)}MB → ${(compressedBytes.length / 1024 / 1024).toFixed(2)}MB`);

        return new Uint8Array(compressedBytes);

    } catch (error) {
        console.error('iLovePDF compression failed:', error);
        // Return original PDF if compression fails
        return pdfBytes;
    } finally {
        // Clean up temp files
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    }
}

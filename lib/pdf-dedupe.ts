import { createHash } from 'crypto';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRawStream, PDFRef } from 'pdf-lib';

/**
 * Shrinks a PDF by merging identical objects.
 *
 * The planner copies the same template page (backgrounds, icons, fonts) onto
 * hundreds of pages, and pdf-lib stores a full copy each time. This keeps one
 * copy of each identical stream/dictionary and points every page at it.
 * Pages, the page tree and link annotations are never merged.
 */

const NEVER_MERGE = new Set(['/Page', '/Pages', '/Catalog', '/Annot']);

function typeOf(obj: PDFObject): string | undefined {
    const dict = obj instanceof PDFRawStream ? obj.dict : obj instanceof PDFDict ? obj : undefined;
    return dict?.get(PDFName.of('Type'))?.toString();
}

function keyOf(obj: PDFObject): string | undefined {
    if (obj instanceof PDFRawStream) {
        return createHash('sha1').update(obj.dict.toString()).update(obj.contents).digest('hex');
    }
    if (obj instanceof PDFDict) {
        const type = typeOf(obj);
        if (type && NEVER_MERGE.has(type)) return undefined;
        return createHash('sha1').update(obj.toString()).digest('hex');
    }
    if (obj instanceof PDFArray) {
        // e.g. color spaces like [/ICCBased 12 0 R]
        return createHash('sha1').update('array:' + obj.toString()).digest('hex');
    }
    return undefined;
}

function rewriteRefs(obj: PDFObject, replace: Map<string, PDFRef>): void {
    const visit = (value: PDFObject): PDFObject => {
        if (value instanceof PDFRef) return replace.get(value.toString()) ?? value;
        if (value instanceof PDFDict || value instanceof PDFArray) rewriteRefs(value, replace);
        return value;
    };
    if (obj instanceof PDFRawStream) {
        rewriteRefs(obj.dict, replace);
    } else if (obj instanceof PDFDict) {
        for (const [key, value] of obj.entries()) obj.set(key, visit(value));
    } else if (obj instanceof PDFArray) {
        for (let i = 0; i < obj.size(); i++) obj.set(i, visit(obj.get(i)));
    }
}

export function dedupePdf(doc: PDFDocument, maxPasses = 20): number {
    const context = doc.context;
    let removedTotal = 0;

    // Several passes: merging fonts makes the resource dicts that use them identical, and so on.
    for (let pass = 0; pass < maxPasses; pass++) {
        const firstByKey = new Map<string, PDFRef>();
        const replace = new Map<string, PDFRef>();

        for (const [ref, obj] of context.enumerateIndirectObjects()) {
            const key = keyOf(obj);
            if (!key) continue;
            const first = firstByKey.get(key);
            if (first) replace.set(ref.toString(), first);
            else firstByKey.set(key, ref);
        }
        if (replace.size === 0) break;

        for (const [, obj] of context.enumerateIndirectObjects()) rewriteRefs(obj, replace);
        for (const refString of replace.keys()) {
            const [num, gen] = refString.split(' ').map(Number);
            context.delete(PDFRef.of(num, gen));
        }
        removedTotal += replace.size;
    }
    return removedTotal;
}

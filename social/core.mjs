import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { channels, isVideo } from './channels.mjs';

export const LATE_HOURS = 12; // older than this is skipped, so switching the tool on never sends a backlog

/** Secrets are named BRAND_NAME, e.g. GOODPLANR_THREADS_TOKEN. Returns null if any is missing. */
export function secretsFor(brand, channel, env = process.env) {
    const out = {};
    for (const name of channels[channel].secrets) {
        out[name] = env[`${brand.toUpperCase()}_${name}`];
        if (!out[name]) return null;
    }
    return out;
}

export const channelsOf = (post) => [...Object.keys(post.captions), ...(post.story ? ['story'] : [])];

/** X counts a link as 23 characters, and Japanese characters and emoji as 2. */
export function xLength(text) {
    return [...text.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].reduce((n, c) => {
        const p = c.codePointAt(0);
        return n + (p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2);
    }, 0);
}

export function validate(posts, publicDir) {
    const problems = [];
    const ids = new Set();
    for (const p of posts) {
        const bad = (m) => problems.push(`${p.id}: ${m}`);
        if (!/^[\w-]+$/.test(p.id || '')) bad('id may only use letters, numbers, - and _');
        if (ids.has(p.id)) bad('id is used twice');
        ids.add(p.id);
        if (!/^[a-z]\w*$/i.test(p.brand || '')) bad('brand is missing or has odd characters');
        if (!/T.*(Z|[+-]\d\d:\d\d)$/.test(p.at || '') || isNaN(Date.parse(p.at))) bad('"at" needs a date, time and time zone');
        if (!p.media?.length) bad('needs at least one image or video');
        if (p.media?.length > 1 && p.media.some(isVideo)) bad('a video must be the only media');
        if (p.media?.length > 10) bad('more than 10 images');
        for (const f of [...(p.media || []), p.cover, p.story].filter(Boolean)) {
            if (!/\.(jpg|mp4)$/.test(f)) bad(`${f} must be .jpg or .mp4`);
            if (!existsSync(path.join(publicDir, f))) bad(`${f} is not in the public folder`);
        }
        const c = p.captions || {};
        if (!Object.keys(c).length) bad('has no captions');
        for (const k of Object.keys(c)) if (!channels[k] || k === 'story') bad(`unknown network "${k}"`);
        if (c.instagram?.length > 2200) bad('Instagram caption is over 2200 characters');
        if (c.threads?.length > 500) bad('Threads caption is over 500 characters');
        if (c.x && xLength(c.x) > 280) bad(`X caption is ${xLength(c.x)} of 280`);
    }
    return problems;
}

export function statusOf(post, channel, state, now = Date.now()) {
    const done = state[`${post.id}:${channel}`];
    if (done) return done.status;
    if (post.hold) return 'hold';
    const age = now - Date.parse(post.at);
    return age < 0 ? 'scheduled' : age > LATE_HOURS * 3600e3 ? 'missed' : 'due';
}

/**
 * Publish to one network. The state is saved as "posting" first: if the run dies halfway,
 * the next one sees that and leaves it alone instead of posting twice.
 */
export async function publish(post, channel, { store, state, mediaBase, publicDir, env, log = console.log }) {
    const key = `${post.id}:${channel}`;
    const media = channel === 'story' ? [post.story] : post.media;
    const url = (f) => new URL(f, mediaBase).href;
    const record = async (entry) => {
        state[key] = { ...entry, time: new Date().toISOString() };
        await store.save(state);
    };
    if (channel !== 'x') {
        // The networks fetch the media themselves, so it has to be online first.
        for (const f of media) {
            const res = await fetch(url(f), { method: 'HEAD' });
            if (!res.ok) {
                log(`FAILED   ${key}: ${url(f)} is not online yet (${res.status}). Nothing was posted.`);
                return false;
            }
        }
    }
    await record({ status: 'posting' });
    let id;
    try {
        id = await channels[channel].publish(secretsFor(post.brand, channel, env), {
            urls: media.map(url),
            files: media.map((f) => path.join(publicDir, f)),
            coverUrl: post.cover && url(post.cover),
            caption: post.captions[channel],
        });
    } catch (e) {
        await record({ status: 'failed', error: e.message });
        log(`FAILED   ${key}: ${e.message}`);
        return false;
    }
    await record({ status: 'posted', id });
    log(`POSTED   ${key}`);
    return true;
}

export const fileStore = (file) => ({
    load: async () => (existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {}),
    save: (s) => writeFile(file, JSON.stringify(s, null, 2)),
});

/** Keeps state.json on its own branch, so it survives between runs without touching main. */
export function githubStore({ repo, token, sha: from, branch = 'social-state', api = 'https://api.github.com' }) {
    const file = `/repos/${repo}/contents/social-state.json`;
    let sha;
    const gh = async (method, p, body, okMissing) => {
        const res = await fetch(api + p, {
            method, body: body && JSON.stringify(body),
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
        });
        if (okMissing && res.status === 404) return null;
        if (!res.ok) throw new Error(`Could not ${method === 'GET' ? 'read' : 'save'} the posting log (GitHub ${res.status})`);
        return res.json();
    };
    return {
        async load() {
            if (!(await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`, null, true))) {
                await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: from });
            }
            const f = await gh('GET', `${file}?ref=${branch}`, null, true);
            sha = f?.sha;
            return f ? JSON.parse(Buffer.from(f.content, 'base64').toString()) : {};
        },
        async save(state) {
            const content = Buffer.from(JSON.stringify(state, null, 2)).toString('base64');
            sha = (await gh('PUT', file, { message: 'Update posting log', content, branch, sha })).content.sha;
        },
    };
}

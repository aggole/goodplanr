// How to publish one post on each network. Every publish function returns the new post's id.
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v25.0'}`;
const THREADS = 'https://graph.threads.net/v1.0';
const X = 'https://api.x.com/2';
export const isVideo = (file) => file.endsWith('.mp4');

export const wait = { ms: (ms) => new Promise((r) => setTimeout(r, ms)) }; // tests replace this

async function send(url, init) {
    const res = await fetch(url, init);
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok || data.error) {
        // Only the network's own message: never the request, which holds the token.
        const e = data.error;
        throw new Error(e?.message || data.detail || data.errors?.[0]?.message || data.title || `HTTP ${res.status}`);
    }
    return data;
}

function meta(base, token) {
    const headers = { Authorization: `Bearer ${token}` };
    return {
        get: (p, params = {}) => send(`${base}${p}?${new URLSearchParams(params)}`, { headers }),
        post: (p, params) => send(`${base}${p}`, { method: 'POST', headers, body: new URLSearchParams(params) }),
    };
}

/** Meta downloads and processes media in the background. Publishing before it is FINISHED fails. */
async function untilReady(api, id, field) {
    for (let i = 0; i < 60; i++) {
        const s = await api.get(`/${id}`, { fields: field === 'status' ? 'status,error_message' : 'status_code,status' });
        if (s[field] === 'FINISHED') return;
        if (s[field] === 'ERROR' || s[field] === 'EXPIRED') throw new Error(`Media was rejected: ${s.error_message || s.status}`);
        await wait.ms(5000);
    }
    throw new Error('Media was still processing after 5 minutes');
}

async function instagramAccount(api) {
    const page = await api.get('/me', { fields: 'name,instagram_business_account{id,username}' });
    if (!page.instagram_business_account) throw new Error(`No Instagram professional account is linked to the Facebook Page "${page.name}"`);
    return page.instagram_business_account;
}

async function instagramPublish(api, ig, containerId) {
    await untilReady(api, containerId, 'status_code');
    return (await api.post(`/${ig}/media_publish`, { creation_id: containerId })).id;
}

export const channels = {
    facebook: {
        secrets: ['META_PAGE_TOKEN'],
        check: async (s) => (await meta(GRAPH, s.META_PAGE_TOKEN).get('/me', { fields: 'name' })).name,
        async publish(s, { urls, caption }) {
            const api = meta(GRAPH, s.META_PAGE_TOKEN);
            const { id: page } = await api.get('/me', { fields: 'id' });
            if (isVideo(urls[0])) return (await api.post(`/${page}/videos`, { file_url: urls[0], description: caption })).id;
            const body = { message: caption };
            for (const [i, url] of urls.entries()) {
                const photo = await api.post(`/${page}/photos`, { url, published: 'false' });
                body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: photo.id });
            }
            return (await api.post(`/${page}/feed`, body)).id;
        },
    },

    instagram: {
        secrets: ['META_PAGE_TOKEN'],
        check: async (s) => '@' + (await instagramAccount(meta(GRAPH, s.META_PAGE_TOKEN))).username,
        async publish(s, { urls, caption, coverUrl }) {
            const api = meta(GRAPH, s.META_PAGE_TOKEN);
            const { id: ig } = await instagramAccount(api);
            let params;
            if (isVideo(urls[0])) {
                params = { media_type: 'REELS', video_url: urls[0], caption, ...(coverUrl && { cover_url: coverUrl }) };
            } else if (urls.length === 1) {
                params = { image_url: urls[0], caption };
            } else {
                const children = [];
                for (const url of urls) {
                    const { id } = await api.post(`/${ig}/media`, { image_url: url, is_carousel_item: 'true' });
                    await untilReady(api, id, 'status_code');
                    children.push(id);
                }
                params = { media_type: 'CAROUSEL', children: children.join(','), caption };
            }
            return instagramPublish(api, ig, (await api.post(`/${ig}/media`, params)).id);
        },
    },

    story: {
        secrets: ['META_PAGE_TOKEN'],
        async publish(s, { urls }) {
            const api = meta(GRAPH, s.META_PAGE_TOKEN);
            const { id: ig } = await instagramAccount(api);
            return instagramPublish(api, ig, (await api.post(`/${ig}/media`, { media_type: 'STORIES', image_url: urls[0] })).id);
        },
    },

    threads: {
        secrets: ['THREADS_TOKEN'],
        check: async (s) => '@' + (await meta(THREADS, s.THREADS_TOKEN).get('/me', { fields: 'username' })).username,
        async publish(s, { urls, caption }) {
            const api = meta(THREADS, s.THREADS_TOKEN);
            const item = (url) => (isVideo(url) ? { media_type: 'VIDEO', video_url: url } : { media_type: 'IMAGE', image_url: url });
            let params;
            if (urls.length === 1) {
                params = { ...item(urls[0]), text: caption };
            } else {
                const children = [];
                for (const url of urls) {
                    const { id } = await api.post('/me/threads', { ...item(url), is_carousel_item: 'true' });
                    await untilReady(api, id, 'status');
                    children.push(id);
                }
                params = { media_type: 'CAROUSEL', children: children.join(','), text: caption };
            }
            const { id } = await api.post('/me/threads', params);
            await untilReady(api, id, 'status');
            return (await api.post('/me/threads_publish', { creation_id: id })).id;
        },
    },

    x: {
        secrets: ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'],
        check: async (s) => '@' + (await xCall(s, 'GET', '/users/me')).data.username,
        async publish(s, { files, caption }) {
            const media_ids = [];
            for (const file of files.slice(0, 4)) media_ids.push(await xUpload(s, file)); // X allows 4 images
            return (await xCall(s, 'POST', '/tweets', { text: caption, media: { media_ids } })).data.id;
        },
    },
};

const enc = (v) => encodeURIComponent(v).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** OAuth 1.0a header. JSON and multipart bodies are not part of the signature; query parameters are. */
export function oauthHeader(s, method, url, extra = {}) {
    const u = new URL(url);
    const oauth = {
        oauth_consumer_key: s.X_API_KEY,
        oauth_nonce: crypto.randomBytes(16).toString('hex'),
        oauth_signature_method: 'HMAC-SHA1',
        oauth_timestamp: String(Math.floor(Date.now() / 1000)),
        oauth_token: s.X_ACCESS_TOKEN,
        oauth_version: '1.0',
        ...extra,
    };
    const params = [...Object.entries(oauth), ...u.searchParams]
        .map(([k, v]) => [enc(k), enc(v)])
        .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
        .map((p) => p.join('=')).join('&');
    const base = [method, enc(u.origin + u.pathname), enc(params)].join('&');
    oauth.oauth_signature = crypto.createHmac('sha1', `${enc(s.X_API_SECRET)}&${enc(s.X_ACCESS_SECRET)}`).update(base).digest('base64');
    return 'OAuth ' + Object.entries(oauth).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ');
}

function xCall(s, method, p, body) {
    const url = X + p;
    const headers = { Authorization: oauthHeader(s, method, url) };
    const form = body instanceof FormData;
    if (body && !form) headers['Content-Type'] = 'application/json';
    return send(url, { method, headers, body: body && !form ? JSON.stringify(body) : body });
}

async function xUpload(s, file) {
    const bytes = await readFile(file);
    const video = isVideo(file);
    const { data: { id } } = await xCall(s, 'POST', '/media/upload/initialize', {
        media_type: video ? 'video/mp4' : 'image/jpeg',
        media_category: video ? 'tweet_video' : 'tweet_image',
        total_bytes: bytes.length,
    });
    const size = 4 * 1024 * 1024;
    for (let i = 0; i * size < bytes.length; i++) {
        const form = new FormData();
        form.set('segment_index', String(i));
        form.set('media', new Blob([bytes.subarray(i * size, (i + 1) * size)]), path.basename(file));
        await xCall(s, 'POST', `/media/upload/${id}/append`, form);
    }
    let info = (await xCall(s, 'POST', `/media/upload/${id}/finalize`)).data?.processing_info;
    for (let i = 0; info && info.state !== 'succeeded'; i++) {
        if (info.state === 'failed') throw new Error(`X rejected the video: ${info.error?.message || 'unknown reason'}`);
        if (i === 60) throw new Error('X was still processing the video after several minutes');
        await wait.ms((info.check_after_secs || 5) * 1000);
        info = (await xCall(s, 'GET', `/media/upload?command=STATUS&media_id=${id}`)).data?.processing_info;
    }
    return id;
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { channels, oauthHeader, wait } from '../channels.mjs';
import { githubStore, publish, statusOf, validate, xLength } from '../core.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicDir = path.join(root, 'public');
const posts = JSON.parse(await readFile(path.join(root, 'social/posts.json'), 'utf8'));
const env = Object.fromEntries(Object.values(channels).flatMap((c) => c.secrets).map((s) => [`GOODPLANR_${s}`, `secret-${s}`]));
const launch = posts.find((p) => p.id.endsWith('launch'));
const video = posts.find((p) => p.id.endsWith('video'));

let calls;
let reply;
wait.ms = async () => {};
beforeEach(() => {
    calls = [];
    let n = 0;
    reply = () => null;
    globalThis.fetch = async (url, init = {}) => {
        const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
        const call = { method: init.method || 'GET', url: String(url), body };
        calls.push(call);
        const custom = reply(call);
        if (custom) return custom;
        return Response.json({
            id: `id${++n}`, status: 'FINISHED', status_code: 'FINISHED',
            instagram_business_account: { id: 'IG' }, data: { id: `x${n}` },
        });
    };
});
const run = (post, channel, state = {}) => {
    const saves = [];
    const lines = [];
    const store = { save: async (s) => saves.push(structuredClone(s)) };
    return publish(post, channel, { store, state, env, publicDir, mediaBase: 'https://m.test', log: (l) => lines.push(l) })
        .then((ok) => ({ ok, saves, lines, state }));
};
const posted = () => calls.filter((c) => c.method === 'POST');

test('the real post list is valid', () => assert.deepEqual(validate(posts, publicDir), []));

test('validation catches mistakes', () => {
    const p = { ...launch, at: '2027-01-01T20:00:00', media: ['/social/nope.png'], captions: { x: 'あ'.repeat(141) } };
    const out = validate([p, p], publicDir).join('\n');
    for (const m of ['time zone', 'must be .jpg', 'not in the public folder', '282 of 280', 'used twice']) assert.match(out, new RegExp(m));
});

test('X length counts links as 23 and Japanese as 2', () => assert.equal(xLength('ab あ https://example.com/very/long/path?x=1'), 29));

test('status: scheduled, due, missed, hold, and never again once attempted', () => {
    const p = { id: 'a', at: '2027-01-03T20:00:00+09:00' };
    const t = Date.parse(p.at);
    assert.equal(statusOf(p, 'x', {}, t - 1), 'scheduled');
    assert.equal(statusOf(p, 'x', {}, t + 1), 'due');
    assert.equal(statusOf(p, 'x', {}, t + 13 * 3600e3), 'missed');
    assert.equal(statusOf({ ...p, hold: 'x' }, 'x', {}, t + 1), 'hold');
    for (const status of ['posting', 'failed', 'posted']) assert.equal(statusOf(p, 'x', { 'a:x': { status } }, t + 1), status);
});

test('Instagram carousel: children, then parent, then publish', async () => {
    assert.ok((await run(launch, 'instagram')).ok);
    const p = posted();
    assert.equal(p.length, 7);
    assert.equal(p[0].body.is_carousel_item, 'true');
    assert.equal(p[5].body.media_type, 'CAROUSEL');
    assert.equal(p[5].body.children.split(',').length, 5);
    assert.equal(p[5].body.caption, launch.captions.instagram);
    assert.ok(p[6].url.endsWith('/IG/media_publish'));
});

test('Instagram video is a Reel with its cover', async () => {
    await run(video, 'instagram');
    assert.equal(posted()[0].body.media_type, 'REELS');
    assert.match(posted()[0].body.cover_url, /cover\.jpg$/);
});

test('Story, Facebook photos, Facebook video, Threads', async () => {
    await run(launch, 'story');
    assert.equal(posted()[0].body.media_type, 'STORIES');
    calls = [];
    await run(launch, 'facebook');
    assert.equal(posted()[0].body.published, 'false');
    assert.ok(JSON.parse(posted()[5].body['attached_media[4]']).media_fbid);
    calls = [];
    await run(video, 'facebook');
    assert.match(posted()[0].url, /\/videos$/);
    calls = [];
    await run(launch, 'threads');
    assert.equal(posted()[5].body.text, launch.captions.threads);
    assert.match(posted()[6].url, /threads_publish$/);
});

test('X uploads 4 images, waits for video processing, then posts', async () => {
    await run(launch, 'x');
    assert.equal(posted().at(-1).body.media.media_ids.length, 4);
    calls = [];
    let polls = 0;
    reply = (c) => (/finalize|STATUS/.test(c.url) ? Response.json({ data: { id: '1', processing_info: { state: polls++ ? 'succeeded' : 'pending' } } }) : null);
    await run(video, 'x');
    assert.equal(calls.filter((c) => /STATUS/.test(c.url)).length, 1);
    assert.equal(posted()[0].body.media_category, 'tweet_video');
});

test('OAuth signature matches the example in X\'s documentation', () => {
    const h = oauthHeader({
        X_API_KEY: 'xvz1evFS4wEEPTGEFPHBog', X_API_SECRET: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
        X_ACCESS_TOKEN: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', X_ACCESS_SECRET: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
    }, 'POST', 'https://api.twitter.com/1.1/statuses/update.json?include_entities=true&status=' + encodeURIComponent('Hello Ladies + Gentlemen, a signed OAuth request!'),
    { oauth_nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg', oauth_timestamp: '1318622958' });
    assert.match(h, /oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"/);
});

test('"posting" is saved before anything is sent, and a failure is recorded without the token', async () => {
    reply = (c) => (c.method === 'POST' ? Response.json({ error: { message: 'Token expired' } }, { status: 400 }) : null);
    const r = await run(launch, 'threads');
    assert.equal(r.ok, false);
    assert.deepEqual(r.saves.map((s) => Object.values(s)[0].status), ['posting', 'failed']);
    assert.match(r.lines[0], /Token expired/);
    assert.doesNotMatch(JSON.stringify(r), /secret-/);
});

test('nothing is posted while the media is offline', async () => {
    reply = (c) => (c.method === 'HEAD' ? new Response(null, { status: 404 }) : null);
    const r = await run(launch, 'instagram');
    assert.equal(r.ok, false);
    assert.equal(posted().length, 0);
    assert.equal(r.saves.length, 0);
});

test('rejected media stops the post', async () => {
    reply = (c) => (c.method === 'GET' && /fields=status_code/.test(c.url) ? Response.json({ status_code: 'ERROR', status: 'bad ratio' }) : null);
    assert.match((await run(launch, 'instagram')).lines[0], /bad ratio/);
    assert.ok(!calls.some((c) => /media_publish/.test(c.url)));
});

test('the log branch is created once and saves use the latest version', async () => {
    let v = 0;
    reply = (c) => {
        if (/git\/ref\/|contents.*ref=/.test(c.url)) return new Response('{}', { status: 404 });
        if (c.method === 'PUT') return Response.json({ content: { sha: `v${++v}` } });
        return null;
    };
    const s = githubStore({ repo: 'o/r', token: 't', sha: 'abc' });
    assert.deepEqual(await s.load(), {});
    await s.save({ a: 1 });
    await s.save({ a: 2 });
    assert.equal(calls.find((c) => /git\/refs$/.test(c.url)).body.sha, 'abc');
    assert.deepEqual(calls.filter((c) => c.method === 'PUT').map((c) => c.body.sha), [undefined, 'v1']);
});

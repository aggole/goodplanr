// node social/run.mjs plan | check | due | post <id> [network]      (see social/README.md)
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { channels } from './channels.mjs';
import { channelsOf, fileStore, githubStore, publish, secretsFor, statusOf, validate } from './core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '../public');
const env = process.env;
const live = env.SOCIAL_LIVE === 'true';
const [command = 'plan', id, only] = process.argv.slice(2);

const posts = JSON.parse(await readFile(path.join(here, 'posts.json'), 'utf8'));
const problems = validate(posts, publicDir);
if (problems.length) {
    console.error('Fix these in social/posts.json:\n- ' + problems.join('\n- '));
    process.exit(1);
}

const store = env.GITHUB_ACTIONS
    ? githubStore({ repo: env.GITHUB_REPOSITORY, token: env.GITHUB_TOKEN, sha: env.GITHUB_SHA })
    : fileStore(path.join(here, 'state.local.json'));
const context = { store, publicDir, env, mediaBase: env.SOCIAL_MEDIA_BASE || 'https://goodplanr.vercel.app' };
let failed = false;

async function send(post, names) {
    for (const c of names) {
        if (!secretsFor(post.brand, c)) console.log(`SKIPPED  ${post.id}:${c} (not connected)`);
        else if (!live) console.log(`WOULD POST ${post.id}:${c} (SOCIAL_LIVE is not "true")`);
        else if (!(await publish(post, c, context))) failed = true;
    }
}

if (command === 'check') {
    for (const brand of new Set(posts.map((p) => p.brand))) {
        for (const [name, c] of Object.entries(channels)) {
            if (!c.check) continue;
            const secrets = secretsFor(brand, name);
            if (!secrets) { console.log(`-        ${brand} ${name}: not connected`); continue; }
            try {
                console.log(`OK       ${brand} ${name}: ${await c.check(secrets)}`);
            } catch (e) {
                failed = true;
                console.log(`PROBLEM  ${brand} ${name}: ${e.message}`);
            }
        }
    }
} else if (command === 'plan' || command === 'due') {
    context.state = await store.load();
    for (const p of posts) {
        const names = channelsOf(p);
        if (command === 'plan') console.log(`${p.at}  ${p.id}  ${names.map((c) => `${c}=${statusOf(p, c, context.state)}`).join(' ')}`);
        else await send(p, names.filter((c) => statusOf(p, c, context.state) === 'due'));
    }
    console.log(live ? 'Live posting is ON' : 'Live posting is OFF');
} else if (command === 'post') {
    const post = posts.find((p) => p.id === id);
    if (!post) throw new Error(`No post called "${id}"`);
    if (only && !channelsOf(post).includes(only)) throw new Error(`"${id}" has nothing for "${only}"`);
    context.state = await store.load();
    // Posted ones are never repeated. Failed or interrupted ones are, but only when the network is named.
    await send(post, channelsOf(post).filter((c) => {
        if (only && c !== only) return false;
        const s = context.state[`${id}:${c}`]?.status;
        if (!s || (only && s !== 'posted')) return true;
        console.log(`SKIPPED  ${id}:${c} (${s})`);
        return false;
    }));
} else {
    throw new Error(`Unknown command "${command}"`);
}
process.exitCode = failed ? 1 : 0;

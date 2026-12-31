# Social posting

Posts to Instagram, Facebook, Threads and X from `social/posts.json`. A GitHub job checks every
30 minutes and publishes what is due. GitHub can start a job late, so expect a post within the hour.

**Nothing goes live until the repository variable `SOCIAL_LIVE` is `true`.**
This repository is public: tokens go in GitHub Secrets only, and planned posts can be read by anyone.

## Set up
GitHub → Settings → Secrets and variables → Actions.

| Secret | For | Where it comes from |
|---|---|---|
| `GOODPLANR_META_PAGE_TOKEN` | Facebook, Instagram, Stories | A Meta app: a Page token made from a **long-lived** user token, with `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish` |
| `GOODPLANR_THREADS_TOKEN` | Threads | A Meta app with the Threads use case: a long-lived token with `threads_basic`, `threads_content_publish`. **Lasts 60 days** |
| `GOODPLANR_X_API_KEY`, `_X_API_SECRET`, `_X_ACCESS_TOKEN`, `_X_ACCESS_SECRET` | X (optional) | An X developer app with **Read and write** permission. X charges per post |

- Instagram must be a professional account linked to the Facebook Page.
- Networks without secrets are skipped, so you can connect one at a time.
- The secrets and the schedule only work once this is on `main`.

Then: Actions → Social posting → Run workflow:
1. `check` shows which account each token belongs to.
2. `plan` lists every post and its status.
3. Add the variable `SOCIAL_LIVE` = `true` to switch posting on. Delete it to stop everything.

## Posts
`at` is the time with its time zone. Images are `.jpg` in `public/social/`; videos are `.mp4`.
`"hold": "reason"` keeps a post from going out by itself (running `post` with its id still sends it). X only gets the first 4 images.

## When something fails
GitHub emails you and the job log says why. A failed post is never retried by itself, because it may
have gone out anyway. Look at the account first, then run `post` with the post id **and** the network.
A post more than 12 hours late is marked `missed`; change its `at`, or run `post`.

What was posted is recorded in `social-state.json` on the `social-state` branch. Don't delete that branch:
without it the tool can't tell what already went out.

## Another brand
Set `"brand"` on its posts, and copy the secrets block in `.github/workflows/social.yml` with the
brand's name in capitals.

Tests: `npm run test:social`

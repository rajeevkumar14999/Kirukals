# Kirukals console

A private dashboard of who uses Kirukals, and the small service the app reports to. It runs on Cloudflare, apart from the website, so a fault in one cannot stop the other.

- **Kept:** name, email, app version, when they registered, when they last used it.
- **Never sent:** scripts, notes, passwords. The service drops anything it does not expect.
- **Nobody is listed who did not agree.** The app sends which wording of the notice they agreed to.
- **People can be taken off** by the owner here, or by the app itself (`/v1/forget`).

## Trying it here

    npm run console        # http://localhost:5495, with made-up people
    npm run test:console

## What the app sends

`POST https://api.kirukals.in/v1/…`, as JSON. `id` is a random UUID made when they register, and `key` 64 random hex digits that stay on their computer.

| Address | Body | Answers |
|---|---|---|
| `register` | `id, key, name, email, version, agreedTo` | 204 |
| `opened` | `id, key, version` | 204, or 410 if they were removed: stop reporting |
| `forget` | `id, key` | 204 |

## Putting it online

In this order, so the console is never open to anybody else:

1. In Cloudflare Zero Trust, add an Access application for `console.kirukals.in` that allows one email, with a one-time code. Do not add one for `api.kirukals.in`: the app has to reach it.
2. Make the database with `npx wrangler d1 create kirukals-console` and put its id under `env.production` in `wrangler.jsonc`.
3. `npx wrangler d1 migrations apply kirukals-console --remote --env production`
4. `npx wrangler deploy --env production`
5. Set the secrets `OWNER_EMAIL`, `ACCESS_TEAM` (like `name.cloudflareaccess.com`) and `ACCESS_AUD` with `npx wrangler secret put … --env production`. Until all three are set, the console refuses everybody.
6. For visits, also set `STATS_TOKEN` (Account Analytics, read only), `STATS_ACCOUNT` and `STATS_SITE`.

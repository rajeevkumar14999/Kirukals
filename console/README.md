# Kirukals console

A private dashboard of who uses Kirukals, and the small service the app reports to. It runs on Cloudflare, apart from the website, so a fault in one cannot stop the other.

- **Kept:** name, email, app version, when they registered, when they last used it.
- **Never sent:** scripts, notes, passwords. The service drops anything it does not expect.
- **Nobody is listed who did not agree.** The app sends which wording of the notice they agreed to.
- **People can be taken off** by the owner here, or by the app itself (`/v1/forget`).

## Trying it here

    npm run console        # http://localhost:5495, with made-up people
                           # owner@example.com, try-the-console
    npm run test:console

## What the app sends

`POST https://api.kirukals.in/v1/…`, as JSON. `id` is a random UUID made when they register, and `key` 64 random hex digits that stay on their computer.

| Address | Body | Answers |
|---|---|---|
| `register` | `id, key, name, email, version, agreedTo` | 204 |
| `opened` | `id, key, version` | 204, or 410 if they were removed: stop reporting |
| `forget` | `id, key` | 204 |

## Signing in

One email and one password, kept as the secrets `OWNER_EMAIL` and `OWNER_PASSWORD` (at least 14 characters) in Cloudflare, and never in this project. There is no other account. Until both are set, nobody gets in. Changing the password signs every browser out.

## Putting it online

1. Make a D1 database called `kirukals-console`. Its id is under `env.production` in `wrangler.jsonc`.
2. Run the files in `migrations/`, in order, in the database's Console in Cloudflare, or `npx wrangler d1 migrations apply kirukals-console --remote --env production`.
3. `npx wrangler deploy --env production`. It makes the DNS records itself: do not add any for `console` or `api`.
4. Set the two secrets, under the Worker's Settings, Variables and Secrets.
5. For visits, also set `STATS_TOKEN` (Account Analytics, read only), `STATS_ACCOUNT` and `STATS_SITE`.

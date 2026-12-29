# Kirukals console

A private dashboard of who uses Kirukals, and the accounts people register with on kirukals.in. It runs on Cloudflare, apart from the website, so a fault in one cannot stop the other.

- **Kept:** name, email, when they registered and downloaded, and for each computer the app version and when they last signed in.
- **Never sent:** scripts, notes, passwords. The browser and the app send what `public/secret.js` makes of a password, and only a salted hash of that is kept. Changing `secret.js` locks everybody out.
- **Emails are not checked.** Anybody can register one that is not theirs.
- **Forgotten passwords** are replaced by the owner, in the list of people.

## Trying it here

    npm run console        # http://localhost:5495, with made-up people
                           # owner@example.com, try-the-console
    npm run test:console

## What it answers

`POST https://api.kirukals.in/v1/…`, as JSON, from kirukals.in or the app. `key` is 64 hex digits from `secret.js`.

| Address | Body | Answers |
|---|---|---|
| `register` | `name, email, key, agreedTo` | 201, or 409 if the email is taken |
| `sign-in` | `email, key`, and from the app `computer, version` | 200 with the name, or 401 |
| `downloaded` | `email, key` | 204 |
| `password` | `email, key, newKey` | 204, or 401 |

Too many tries get 429. The app lets somebody who has signed in on a computer before go on without an answer, but not after a 401.

## Signing in

One email and one password, kept as the secrets `OWNER_EMAIL` and `OWNER_PASSWORD` (at least 14 characters) in Cloudflare, and never in this project. There is no other account. Until both are set, nobody gets in. Changing the password signs every browser out.

## Putting it online

1. Make a D1 database called `kirukals-console`. Its id is under `env.production` in `wrangler.jsonc`.
2. Run the files in `migrations/`, in order, in the database's Console in Cloudflare, or `npx wrangler d1 migrations apply kirukals-console --remote --env production`.
3. `npx wrangler deploy --env production`. It makes the DNS records itself: do not add any for `console` or `api`.
4. Set the two secrets, under the Worker's Settings, Variables and Secrets.
5. For visits, also set the secret `STATS_TOKEN`: an API token with one permission, Account Analytics, Read.

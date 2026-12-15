# One login, more than one company

Some owners run two businesses that are both LMS clients. They keep one login and switch between
the companies from the account chip at the top right of the portal.

## How it works

- `users.client_id` is the login's home company. Every new session opens there.
- Each row in `client_access` (user, client) gives that login one more company.
- `sessions.active_client_id` is the company the session has open. Null means the home company.
  `viewerForSession` (src/lib/data/companies.ts) only honours it while the matching
  `client_access` row exists, so taking access away sends an open session back home at once.
- Data functions keep reading `viewer.clientId`, so a switch moves every page, the live updates
  stream and the notifications bell together. No data is copied between companies.
- Client emails, the "View as client" person list and Settled's owner lookup count shared logins
  as people on the second company (`loginsByClient`, `belongsToClient`).

## Giving a login a second company

- Admin: the client's Settings page, "Same owner as another client", enter the email they already
  log in with.
- MCP: `share_client_login` with `clientId` and `email` (or `userId`).

The person needs no new link or password. The chip turns into a menu the next time a page loads.

## Taking it away

On the second client's Settings page the login shows "(also has another company)" and the button
reads "Remove this company": it removes only that company. MCP: `remove_client_user` with
`clientId` set to the second client. Without `clientId`, `remove_client_user` deletes the login.

## Known limit

`users.notifications_seen_at` is per person, not per company: opening the bell on one company also
clears the glow for anything older on the other.

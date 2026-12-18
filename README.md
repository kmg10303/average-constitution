# The People's Constitution

Anyone can rewrite any clause of the US Constitution. Duels decide which version becomes the text: people see two versions of a clause and pick the better one. Every edit costs five duels, or however many are left to play if that is fewer.

## Deploy on Render

1. Push this folder to a GitHub repo.
2. In Render, choose **New > Blueprint**, pick the repo, and apply. `render.yaml` creates the web service and its Postgres database.
3. When it is live, open the service's **Environment** tab and copy `ADMIN_KEY`.
4. Go to `/admin` on your site and sign in with that key to remove versions.

The free database expires 30 days after it is created. Upgrade it before then, or set `DATABASE_URL` to a Postgres database somewhere else.

## Run locally

    npm install
    npm start

Then open http://localhost:3000. Without `DATABASE_URL`, versions are kept in memory and disappear on restart. Set `ADMIN_KEY` to try the owner tools.

`npm test` checks the text comparison and the duel ranking.

## Files

- `server.js`: serves the page, stores versions and duels, picks matchups, limits abuse. `PRICE` is the number of duels per edit.
- `seeds.js`: 100 AI-written starter versions, added once to a new database and labeled “Starter” on the site. Set `NO_SEEDS=1` to skip them.
- `public/rank.js`: the Bradley-Terry ranking. `MIN_DUELS` is how many duels a version needs before it can replace the original.
- `public/diff.js`: the word comparison used for highlighting
- `public/constitution.js`: the starting text. Clause ids are stored in the database, so keep them.
- `public/app.js`, `public/index.html`: the page

Run one instance only. The server keeps a working copy of all versions and duels in memory, so two instances would drift apart.

# The average Constitution

Anyone can rewrite any clause of the US Constitution. Every clause reads as the average of everyone's versions: the wording closest to all the others wins, and numbers are averaged.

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

`npm test` checks the averaging rules.

## Files

- `server.js`: serves the page, stores versions, streams changes, limits abuse
- `public/engine.js`: the averaging
- `public/constitution.js`: the starting text. Clause ids are stored in the database, so keep them.
- `public/app.js`, `public/index.html`: the page

Run one instance only. The server keeps a working copy of all versions in memory, so two instances would drift apart.

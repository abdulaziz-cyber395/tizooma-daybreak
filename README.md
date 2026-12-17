# TIZOOMA

**Consistency, made visible.** A habit tracker that runs entirely in your browser: no account, no server, no database service. Built with HTML, CSS and vanilla JavaScript.

## Run it

You need it served over `http://` (browsers block JavaScript modules and offline support when you double-click `index.html`).

With Node.js installed, from this folder:

    node tools/serve.mjs        # then open http://localhost:8080

Or with Python: `python3 -m http.server 8080`.

No installation or build step is needed to run the app.

Updating an installed copy: upload the new files to the **same address**, then open the app and reload once. Your data stays. A different address starts empty, so export a backup before moving.

## Put it online

Upload this folder to any static host. On Netlify, drag the folder onto the "Deploy manually" area. Use HTTPS, which offline support and installation require.

## Install and use offline

Open the hosted site once, then choose **Install app** (Chrome, Edge, Android) or **Share → Add to Home Screen** (iPhone, iPad). After that first load it works without a connection.

## Your data

- Stored in IndexedDB, in this browser on this device, under this web address. Moving to another address or device means exporting and restoring a backup.
- Clearing site data deletes it. Safari can also remove data from sites left unused for a while if they are not installed.
- **Settings → Export JSON** makes a full backup. Restore offers *Merge* or *Replace*.

## Reminders

They appear only while TIZOOMA is open. Without a server, a web app cannot reliably notify you after it is closed, and browsers may delay timers in background tabs.

## Develop

    npm install      # only needed for the tests (fake-indexeddb)
    npm run check    # syntax and import check, then tests
    npm run sw       # run after changing any app file, so installed copies update

See `docs/` for architecture, design system and how numbers are calculated.

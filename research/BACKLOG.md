# Backlog

Everything not started yet. The current work is in [PLAN.md](PLAN.md).

## Before launch

* **Caps**: a size limit per source file and a board count per account, in the Storage and database rules.
* **The launch checklist**: take out the noindex header; a `robots.txt` that allows crawling and names `sitemap.xml`; no draft left in the nav that shouldn't be; the home page's hero image; "Edit this page on GitHub".

## Studio

* **Share a board by link**: a `public` flag in the rules, and either the owner in the link or a `shared/{shareId}` branch that points at the board.
* **Email verification**: needed once a board can be shared with a named person.
* **Bundling**: rollup, terser and `?v=` stamps, when load time calls for it.
* **Cloud Functions**: only when something can't be done from the client under rules.

## The docs

* **Write the pages** behind the "coming soon" drafts. `nav.mjs` is the list.

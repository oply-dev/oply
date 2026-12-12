# Contributing to Oply

Thank you for wanting to help. Pull requests and issues are welcome.

## Ground rules

- Tools must run entirely in the browser. Do not upload user data, call remote APIs, or add tracking.
- Do not add outbound links from the site. The one exception is this repository on GitHub (the source and "Star on GitHub" links).
- Optional AI requests must be explicitly initiated and go directly to the chosen provider; core tools stay local and Oply never sees keys. No other external runtime requests: no web fonts from a CDN, no third-party analytics, no third-party scripts. Self-host anything the site needs. The only counting is the anonymous same-origin page counter described in the README (`site/js/visits.js`); do not add cookies, stored IDs or fingerprinting to it.
- Keep it accessible: full keyboard use, visible focus, labels on every control, WCAG 2.2 AA contrast in both themes, and nothing that moves when the visitor asks for reduced motion.
- A new tool needs one line in `site/js/tools.js` as well as its module entry. See "Adding a tool" in the README.
- Keep new dependencies permissive (MIT, Apache-2.0, BSD, or similar) and record them in `THIRD_PARTY_LICENSES.txt`.
- Do not add personal names, emails, or private identifiers to the site.

## Local setup

```sh
python3 -m http.server 8000 --directory site
```

Open [http://localhost:8000/](http://localhost:8000/).

## Tests

```sh
npm install
npx playwright-core install chromium
npm test
```

Please run the tests before you open a pull request.

## Adding a tool

1. Add the tool object `{ id, name, desc, category, icon, render(root) }` to the matching module under `site/js/` and include it in that module's exported array. Existing modules cover text, developer, privacy, images, PDF, converters, labs, motion and extras. If you create a module, add its loader and exported-array name to `loaders` in `site/js/app.js`.
2. Add a matching entry to `TOOLS` in `site/js/tools.js`. The home page, search, command palette and 3D belt use this catalogue; keep its `id`, name, description and category consistent with the tool object and choose a 1–4 character tile glyph.
3. To add a category, add its display name to `CATEGORIES` in `site/js/tools.js`, its `data-cat` colour rules and CSS custom properties in `site/css/app.css`, and any category-specific presentation needed by the home page.
4. Build the interface with the shared helpers in `site/js/common.js`. If `render(root)` registers listeners, timers, observers or other resources, return a cleanup function; `route()` calls the previous view's cleanup before rendering the next route.
5. Add a Playwright case in `tests/run-tests.js` and run `npm test`. The suite also checks that the catalogue and lazily loaded tool modules agree.

Tools run entirely in the browser: no uploads, remote APIs, tracking or new outbound site links. Record every new bundled dependency in `THIRD_PARTY_LICENSES.txt`; only permissive licenses such as MIT, Apache-2.0 and BSD are accepted.

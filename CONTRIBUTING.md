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

# Oply

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/oply-dev/oply/badge)](https://scorecard.dev/viewer/?uri=github.com/oply-dev/oply)

Oply is a set of free, private tools that run entirely in your browser. Core tools keep your input on your device. Optional AI features send only submitted text directly to your chosen provider; Oply never sees your keys. The site sets no cookies; on oply.dev it counts anonymous page views (page name, country and referring host, no IP address and no ID). See [Visit counting](#visit-counting).

Live site: [https://oply.dev](https://oply.dev)

![Oply home](docs/screenshot.png)

## 67 tools

- **Privacy (13):** Password generator, Hash generator, What my browser reveals, Temporary / local notes, Image EXIF viewer & stripper, Hidden character scanner, Image redactor, MCP config checker, HAR file sanitizer, Claude Code permissions checker, Key & certificate checker, Tracker leak finder, Hidden page instruction finder.
- **Images (3):** Image compressor & resizer, Simple whiteboard, Color picker & converter.
- **PDF (6):** PDF merge, PDF split & extract, Unlock PDF, PDF metadata remover, Images to PDF, Image to text OCR.
- **Developer (18):** JSON formatter & validator, Base64 encoder / decoder, JWT decoder, Regex tester, UUID generator, URL encoder & parser, Unix timestamp converter, QR code generator, Cron expression explainer, chmod calculator, IPv4 subnet calculator, App alternatives finder, AI crawler robots.txt checker, GitHub Actions workflow checker, DMARC report viewer, Post-quantum key exchange checker, Terraform state secret finder, Security headers checker.
- **Text (8):** Text diff, Markdown editor, Word & character counter, Case converter, Lorem ipsum generator, Sort & tidy lines, Slugify & text cleaner, Resume line checker.
- **Converters (5):** Unit converter, Number base converter, CSV ↔ JSON converter, Pay period calculator, Sun & Moon calculator.
- **Labs (11):** Load balancer lab, Cache lab, Consistent hashing lab, Tokenizer lab, TCP handshake lab, DNS resolution lab, Sorting race, Rate limiter lab, Raft election lab, Git branching lab, Bloom filter lab.
- **Motion (3):** Cubic-bezier easing designer, Tone generator, Breathing pacer.

The newest tools (the TCP, DNS, sorting, rate limiter, Raft, Git and Bloom filter labs and the Motion tools) are animated, with play, pause, step and speed controls where they simulate something. They respect your system's reduced-motion setting.

## Run locally

The site is static files. Serve the `site` directory with any static file server, for example:

```sh
python3 -m http.server 8000 --directory site
```

Then open [http://localhost:8000/](http://localhost:8000/).

## How it is put together

Everything under `site/` is served as it is. There is no build step.

| File | What it holds |
| --- | --- |
| `index.html` | The shell (header, footer, command palette) and the home and tool page templates |
| `css/app.css` | Design tokens at the top (dark by default, light as an override), then every component |
| `js/app.js` | Routing, home, search, the tool page, the command palette, theme, toasts, shortcuts |
| `js/tools.js` | The catalogue: one line per tool. Home and search read only this file |
| `js/belt.js` | The 3D belt on the home page and the tiles that fly from it. Decoration only |
| `js/common.js` | Helpers shared by tools, including the `io()` / `pane()` tool page template |
| `js/<group>.js` | The tools themselves, loaded the first time one is opened |
| `sw.js` | Keeps a copy of the site so it opens offline after one visit |
| `fonts/` | One self-hosted display font (Bricolage Grotesque, OFL-1.1) |

Open `#/kit` on the running site to see every component in both themes.

### Adding a tool

1. Add its object, `{ id, name, desc, category, icon, render(root) }`, to a module and to that module's exported list.
2. Add one line for it to `site/js/tools.js` with the same id, name, description and category, plus a tile glyph of one to four characters.
3. Run the tests. They fail if the catalogue and the modules disagree.

Lay the tool out with `io(pane("in", …), pane("out", …))` from `common.js` so it matches the rest. The JSON formatter and the Password generator are the two reference examples.

## Tests

```sh
npm install
npx playwright-core install chromium
npm test
```

To test an already-running site, set `BASE_URL` (for example `BASE_URL=https://oply.dev npm test`).

## License

Oply's own code is [MIT](LICENSE), Copyright (c) 2026 Oply contributors. Bundled libraries and their licenses are listed in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contact

Contact: [hello@oply.dev](mailto:hello@oply.dev)

Security reports: [sam@oply.dev](mailto:sam@oply.dev)

## Visit counting

oply.dev counts page views so we can see which tools are used. It is built to keep the site's promises:

- `site/js/visits.js` sends one same-origin `POST /_v` with the page name (the home page or a tool id from the catalogue), `load` or `view`, and on the first page the referring host name only. It uses `navigator.sendBeacon`.
- It does nothing on localhost, on oply.surge.sh, when Do Not Track or Global Privacy Control is on, or for any name that is not in the catalogue.
- `worker/visits.mjs` is a Cloudflare Worker on `oply.dev/_v`. It rejects anything that is not on the allowlist, adds the country from Cloudflare, and adds one to a daily counter in D1 (`worker/schema.sql`: day, page, country, referrer host, kind, count; daily totals only: no time of day and no per-visit record). No cookies, no IDs, no IP address is read or stored, and the content-security-policy permits the optional AI providers.
- `GET /_v/stats?days=7` returns totals (per day, page, referrer host, country) to the site owner only, with a secret bearer key held in the Worker; the key is not in this repository.
- The Worker also passes the home page through with `Cache-Control: no-transform`, so Cloudflare never injects its own Web Analytics script into the HTML. Optional AI requests go directly to your chosen provider when you use them.
- Cloudflare's own zone analytics count requests at the edge without any script on the page.

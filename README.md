# Oply

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/oply-dev/oply/badge)](https://scorecard.dev/viewer/?uri=github.com/oply-dev/oply)

Oply is a set of free, private tools that run entirely in your browser. Nothing you enter is uploaded, and the site does no tracking.

Live site: [https://oply.dev](https://oply.dev)

![Oply home](docs/screenshot.png)

## Run locally

The site is static files. Serve the `site` directory with any static file server, for example:

```sh
python3 -m http.server 8000 --directory site
```

Then open [http://localhost:8000/](http://localhost:8000/).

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

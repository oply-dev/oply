# Oply

Oply is a collection of free browser-based tools. The site runs as static files; serve this directory with any local web server, for example:

```sh
python3 -m http.server 8000 --directory site
```

Open `http://localhost:8000/` in a browser. Tool processing runs on the device, and bundled libraries and language data are served locally.

Oply's own code is available under the [MIT License](LICENSE). Bundled components and their licenses are documented in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt) and on the site's licenses page.

After the first visit the site also works offline: `sw.js` keeps a copy of its own files, and the PDF and OCR engines are kept once a tool has used them.

## 51 tools

- **Privacy (5):** Password generator, Hash generator, What my browser reveals, Temporary / local notes, Image EXIF viewer & stripper.
- **Images (3):** Image compressor & resizer, Simple whiteboard, Color picker & converter.
- **PDF (4):** PDF merge, PDF split & extract, Images to PDF, Image to text OCR.
- **Developer (12):** JSON formatter & validator, Base64 encoder / decoder, JWT decoder, Regex tester, UUID generator, URL encoder & parser, Unix timestamp converter, QR code generator, Cron expression explainer, chmod calculator, IPv4 subnet calculator, App alternatives finder.
- **Text (8):** Text diff, Markdown editor, Word & character counter, Case converter, Lorem ipsum generator, Sort & tidy lines, Slugify & text cleaner, Resume line checker.
- **Converters (5):** Unit converter, Number base converter, CSV ↔ JSON converter, Pay period calculator, Sun & Moon calculator.
- **Labs (11):** Load balancer lab, Cache lab, Consistent hashing lab, Tokenizer lab, TCP handshake lab, DNS resolution lab, Sorting race, Rate limiter lab, Raft election lab, Git branching lab, Bloom filter lab.
- **Motion (3):** Cubic-bezier easing designer, Tone generator, Breathing pacer.

## Contact

Contact: [hello@oply.dev](mailto:hello@oply.dev)

Security reports: [sam@oply.dev](mailto:sam@oply.dev)

// The catalogue.
//
// Home, search, the belt and the command palette read only this file, so the
// home page never has to download a tool's code. Each tool's logic still lives
// in its own module as { id, name, desc, category, icon, render(root) } and is
// imported the first time the tool is opened (see loaders in app.js).
//
// To add a tool: add its object to a module as before, then add one line here.
// `npm test` fails if this list and the modules disagree.

export const CATEGORIES = [
  "Text",
  "Developer",
  "Privacy",
  "Images",
  "PDF",
  "Converters",
  "Labs",
  "Motion",
];

// id, name, one-line purpose, category, tile glyph (1-4 characters),
// module file (without .js), extra words that search should match.
const t = (id, name, desc, category, glyph, module, words = "") => ({
  id,
  name,
  desc,
  category,
  glyph,
  module,
  words,
});

export const TOOLS = [
  // Text
  t("diff", "Text diff", "Compare two pieces of text, line by line.", "Text", "±", "text", "compare changes"),
  t("markdown", "Markdown editor", "Write Markdown and see a safe, live preview.", "Text", "md", "text", "preview readme"),
  t("wordcount", "Word & character counter", "Count words, characters, sentences, and reading time.", "Text", "wc", "text", "length letters"),
  t("case", "Case converter", "Change text between common writing and code styles.", "Text", "aA", "text", "camel snake kebab upper lower title"),
  t("lorem", "Lorem ipsum generator", "Create placeholder paragraphs for designs and drafts.", "Text", "¶", "text", "dummy filler"),
  t("sortlines", "Sort & tidy lines", "Sort, deduplicate, reverse, or shuffle lines of text.", "Text", "a-z", "extras", "unique dedupe order"),
  t("slug", "Slugify & text cleaner", "Turn a title into a neat, URL-friendly slug.", "Text", "a-b", "extras", "url seo clean"),
  t("resume", "Resume line checker", "Get simple, local suggestions for clearer resume bullets.", "Text", "cv", "extras", "bullet job"),

  // Developer
  t("json", "JSON formatter & validator", "Format, validate, minify, and sort JSON.", "Developer", "{}", "developer", "pretty print beautify lint"),
  t("base64", "Base64 encoder / decoder", "Encode or decode text and files, safely in UTF-8.", "Developer", "64", "developer", "b64"),
  t("jwt", "JWT decoder", "Inspect a token’s header and payload locally.", "Developer", "jwt", "developer", "auth bearer claims"),
  t("regex", "Regex tester", "Test expressions, inspect matches, and try replacements.", "Developer", ".*", "developer", "regular expression pattern"),
  t("uuid", "UUID generator", "Generate one or many random v4 or time-ordered v7 IDs.", "Developer", "id", "developer", "guid unique"),
  t("urlcodec", "URL encoder & parser", "Encode or decode text and inspect query parameters.", "Developer", "%20", "developer", "percent query string uri"),
  t("entities", "HTML entity encoder / decoder", "Encode or decode HTML entities, fully in your browser.", "Developer", "&;", "developer", "html escape unescape amp quot lt gt"),
  t("timestamp", "Unix timestamp converter", "Convert seconds, milliseconds, and readable dates.", "Developer", "ts", "developer", "epoch date time"),
  t("qr", "QR code generator", "Make a QR code for text or a link, with custom colors.", "Developer", "qr", "developer", "barcode"),
  t("cron", "Cron expression explainer", "Understand a five-field cron schedule and its next runs.", "Developer", "*/5", "extras", "crontab schedule"),
  t("chmod", "chmod calculator", "Translate file permissions between checkboxes and octal.", "Developer", "755", "extras", "unix rwx"),
  t("cidr", "IPv4 subnet calculator", "Find network, broadcast, mask, and usable host range.", "Developer", "/24", "extras", "ip cidr netmask"),
  t("alternatives", "App alternatives finder", "Browse a small editorial list of free or open-source alternatives.", "Developer", "alt", "extras", "replace software"),
  t("aicrawlers", "AI crawler robots.txt checker", "See which AI training, AI search and user-request crawlers your robots.txt lets in.", "Developer", "bot", "more", "robots.txt gptbot claudebot oai-searchbot perplexitybot google-extended ai bots block training seo llm"),
  t("httpstatus", "HTTP status code reference", "Search every HTTP status code and see what it means.", "Developer", "200", "more", "http status codes 404 418 429 500 retry"),
  t("actionscheck", "GitHub Actions workflow checker", "Find script injection, unpinned actions and risky triggers in a GitHub Actions workflow.", "Developer", "ci", "more", "github actions workflow yaml ci pull_request_target pin sha permissions github_token script injection zizmor actionlint supply chain"),
  t("dmarc", "DMARC report viewer", "Open a DMARC aggregate report (.xml, .gz or .zip) and see who sends mail as your domain.", "Developer", "@✓", "more", "dmarc rua aggregate report xml spf dkim alignment email deliverability spoofing outlook gmail yahoo p=none quarantine reject"),
  t("pqcheck", "Post-quantum key exchange checker", "Check that your SSH and TLS setup really uses ML-KEM post-quantum key exchange, and get the fix.", "Developer", "pq", "more", "post-quantum pqc ml-kem mlkem768x25519 x25519mlkem768 kyber ssh kexalgorithms sshd_config ssh_config nginx ssl_ecdh_curve apache haproxy caddy traefik openssl tls 1.3 harvest now decrypt later quantum"),
  t("tfsecrets", "Terraform state secret finder", "Find the passwords, keys and tokens stored in a Terraform state or plan file, and get a rotation list.", "Developer", "tf", "more", "terraform tfstate terraform.tfstate state file plan json terraform show -json hcp terraform cloud tfe breach rotate secrets sensitive aws_iam_access_key random_password tls_private_key opentofu credentials leak"),

  t("headers", "Security headers checker", "Paste response headers and see what to fix in CSP, HSTS, cookies and more.", "Developer", "H!", "more2", "http response security csp hsts cookie cors policy"),

  // Privacy
  t("password", "Password generator", "Create a strong, random password in a few clicks.", "Privacy", "***", "privacy", "secure passphrase"),
  t("hash", "Hash generator", "Calculate common hashes for text or a local file.", "Privacy", "#", "privacy", "md5 sha sha256 checksum"),
  t("fingerprint", "What my browser reveals", "See the small details your browser shares with websites.", "Privacy", "o_o", "privacy", "user agent tracking fingerprint"),
  t("notes", "Temporary / local notes", "Jot things down and keep them on this device.", "Privacy", "txt", "privacy", "scratchpad memo"),
  t("exif", "Image EXIF viewer & stripper", "Inspect image metadata and remove it before sharing.", "Privacy", "f/2", "privacy", "gps photo location"),
  t("hiddenchars", "Hidden character scanner", "Find invisible characters and hidden instructions in prompts and agent rule files.", "Privacy", "⍰", "more", "zero width unicode tag bidi prompt injection agents.md claude.md cursorrules homoglyph"),
  t("redact", "Image redactor", "Black out or pixelate private parts of a screenshot, then save a clean copy.", "Privacy", "▇", "more", "censor blur hide screenshot pixelate black box"),
  t("mcpcheck", "MCP config checker", "Check an MCP config for plaintext secrets, unpinned packages and risky servers.", "Privacy", "mcp", "more", "mcp.json claude desktop cursor vscode agent server token secret npx uvx supply chain audit lint"),
  t("harclean", "HAR file sanitizer", "Remove cookies, tokens and passwords from a HAR file before you send it to support.", "Privacy", "har", "more", "har network log devtools export cookies bearer token jwt session redact scrub sanitize support"),
  t("agentperms", "Claude Code permissions checker", "Find secrets saved by “don't ask again” and risky allow rules in Claude Code settings.", "Privacy", "cc", "more", "claude code settings.local.json settings.json permissions allow deny bash dont ask again secret token leak agent coding agent allowedtools"),
  t("keycheck", "Key & certificate checker", "Find SSH, PGP and TLS keys on P-256, Ed25519 or other algorithms you should replace now.", "Privacy", "key", "more", "ssh key pgp gpg certificate x509 pem jwk jwks p-256 ed25519 curve25519 rsa ecdsa p-384 ml-dsa post-quantum quantum fingerprint authorized_keys known_hosts nsa advisory weak key audit"),
  t("trackleak", "Tracker leak finder", "Open a HAR file to see what a page sent to ad and analytics companies, even hidden in base64, gzip or hashes.", "Privacy", "px", "more", "tracking pixel tracker ad tag meta pixel linkedin insight tag google analytics tiktok hubspot hashed email sha256 base64 gzip har network leak file names pii third party privacy audit"),

  t("hiddenprompt", "Hidden page instruction finder", "Find text in a web page that people cannot see but AI agents read.", "Privacy", "h!", "more2", "html hidden prompt injection agent instructions source unicode"),

  // Images
  t("imgcompress", "Image compressor & resizer", "Resize, compress, or convert an image in your browser.", "Images", "px", "images", "jpeg png webp shrink"),
  t("imgcrop", "Crop, rotate & flip image", "Trim a photo, turn it 90° or mirror it on your device.", "Images", "⤢", "images", "square aspect ratio portrait landscape png jpeg webp"),
  t("passport", "Passport & ID photo maker", "Crop passport, visa, or ID photos locally and build 300 DPI print sheets.", "Images", "id", "images", "passport visa id photo 2x2 35x45 50x70 33x48 4x6 a4 letter print sheet 300 dpi cropper"),
  t("whiteboard", "Simple whiteboard", "Sketch, erase, and save a little space for ideas.", "Images", "~", "images", "draw doodle"),
  t("colorpicker", "Color picker & converter", "Explore color values, contrast, and matching shades.", "Images", "rgb", "images", "hex hsl palette colour"),

  // PDF
  t("pdfmerge", "PDF merge", "Combine multiple PDFs in the order you choose.", "PDF", "a+b", "pdf", "join combine"),
  t("pdfunlock", "Unlock PDF", "Remove a PDF password or restrictions using a password you know.", "PDF", "key", "pdf", "decrypt password"),
  t("pdfmeta", "PDF metadata remover", "Inspect and remove PDF metadata before sharing.", "PDF", "meta", "pdf", "privacy author xmp"),
  t("pdfcompress", "Compress PDF", "Shrink a PDF by recompressing its photos, without uploading it.", "PDF", "-kb", "pdf", "shrink reduce size smaller email upload"),
  t("pdfsplit", "PDF split & extract", "Pick pages from a PDF or split it into single pages.", "PDF", "a|b", "pdf", "pages separate"),
  t("pdftext", "PDF to text", "Pull the text out of a PDF to copy, search or save as .txt.", "PDF", "txt", "pdf", "extract copy text layer convert txt"),
  t("pdftable", "PDF table to CSV / Excel", "Turn the tables in a PDF into rows and columns, fix them, and save as Excel or CSV.", "PDF", "a|1", "pdftable", "extract table spreadsheet xlsx google sheets bank statement invoice price list convert tabula"),
  t("pdfcompare", "Compare PDFs", "See which words changed between two versions of a PDF, page by page.", "PDF", "a≠b", "pdfcompare", "diff difference differences changes versions contract lease redline"),
  t("pdforganize", "Organize PDF pages", "Reorder, rotate and delete the pages of a PDF.", "PDF", "1↕2", "pdf", "rotate reorder delete remove rearrange"),
  t("pdfwatermark", "Watermark PDF", "Add a centered or tiled text watermark to selected PDF pages.", "PDF", "Aa", "pdf", "stamp draft copy confidential"),
  t("img2pdf", "Images to PDF", "Turn a collection of JPG or PNG images into one PDF.", "PDF", "2pdf", "pdf", "photos scan"),
  t("invoice", "Invoice generator", "Fill in a form and download a clean PDF invoice, with no signup or watermark.", "PDF", "inv", "pdf", "bill billing freelance contractor receipt vat gst tax template"),
  t("ocr", "Image to text OCR", "Extract English text from an image on your device.", "PDF", "[a]", "pdf", "scan recognize recognise"),

  // Converters
  t("units", "Unit converter", "Convert everyday measurements in a few clicks.", "Converters", "km", "converters", "length weight temperature"),
  t("numbase", "Number base converter", "Convert large integers between binary, octal, decimal, and hex.", "Converters", "0x", "converters", "hexadecimal bits"),
  t("csvjson", "CSV ↔ JSON converter", "Convert table data with support for quotes and delimiters.", "Converters", "a,b", "extras", "spreadsheet"),
  t("salary", "Pay period calculator", "Convert a pay amount between common time periods.", "Converters", "/hr", "extras", "salary wage hourly annual"),
  t("sunmoon", "Sun & Moon calculator", "Estimate sunrise, sunset, day length, and lunar phase.", "Converters", "sun", "extras", "daylight"),
  t("timezones", "Time zone converter", "Convert a date and time between time zones, DST included.", "Converters", "t/z", "more", "world clock utc dst daylight saving offset"),
  t("xlsxcsv", "Excel (XLSX) to CSV", "Preview a workbook and save one sheet or all sheets as CSV or TSV.", "Converters", "x→c", "converters", "excel xlsx spreadsheet sheets csv tsv workbook zip delimiter"),
  t("vcard", "vCard (.vcf) to CSV & splitter", "Convert, merge, and split .vcf contact files into CSV or individual cards.", "Converters", "vcf", "converters", "vcard vcf contacts address book apple icloud outlook android csv merge split quoted-printable"),

  // Labs
  t("lb", "Load balancer lab", "See how routing choices affect busy servers and latency.", "Labs", "lb", "labs", "round robin"),
  t("lru", "Cache lab", "Compare eviction policies across different workloads.", "Labs", "lru", "labs", "lfu fifo"),
  t("ring", "Consistent hashing lab", "See how a hash ring moves keys when nodes change.", "Labs", "h()", "labs", "sharding"),
  t("tokenizer", "Tokenizer lab", "Train a tiny byte-pair tokenizer and inspect its tokens.", "Labs", "tok", "labs", "bpe llm"),
  t("tcp", "TCP handshake lab", "Follow a connection from handshake to teardown.", "Labs", "syn", "labs2", "network socket ack fin"),
  t("dnswalk", "DNS resolution lab", "Trace a simulated lookup and see a cache hit.", "Labs", "dns", "labs2", "resolver domain lookup"),
  t("sortrace", "Sorting race", "Race four sorting algorithms on the same array.", "Labs", "↕", "labs2", "algorithm quicksort mergesort bubble"),
  t("ratelimit", "Rate limiter lab", "Compare four rate limits on seeded traffic.", "Labs", "r/s", "labs2", "token bucket throttle"),
  t("raft", "Raft election lab", "Watch nodes elect leaders and handle failures.", "Labs", "raft", "labs2", "consensus leader distributed"),
  t("gitgraph", "Git branching lab", "Practice branching commands in a simulated graph.", "Labs", "git", "labs2", "branch merge rebase commit"),
  t("bloom", "Bloom filter lab", "See how bits can answer membership questions.", "Labs", "0|1", "labs2", "probabilistic hash set"),

  // Motion
  t("easing", "Cubic-bezier easing designer", "Shape easing curves and compare their motion.", "Motion", "ease", "motion", "animation css curve bezier"),
  t("tone", "Tone generator", "Explore waveforms, pitch, and musical notes.", "Motion", "Hz", "motion", "sound audio frequency sine"),
  t("breathe", "Breathing pacer", "Follow a gentle breathing rhythm at your pace.", "Motion", "in", "motion", "calm relax breath box"),
];

// Ideas that are not built yet. Shown as a teaser, never as links.
const s = (id, name, desc, glyph, note = "") => ({ id, name, desc, glyph, note });

export const SOON = [
  s("temp-email", "Temporary email inbox", "A short-lived inbox for messages you do not need to keep.", "@"),
  s("file-transfer", "Encrypted file transfer", "Share an encrypted file with a one-time link.", "p2p"),
  s("paste", "Encrypted expiring paste", "Share a private note that disappears after a set time.", "ttl"),
  s("unshorten", "URL unshortener", "See where a shortened link leads before opening it.", "url?"),
  s("dns", "DNS leak test", "Check which DNS resolver your connection uses.", "dns"),
  s("secret", "One-time secret links", "Share a secret that can only be opened once.", "1x"),
  s("codeguard", "Code protector", "An idea to harden JavaScript, TypeScript, WebAssembly, Python, compiled binaries, and AI models against automated analysis and reconstruction; heavy processing needs a server.", "obf"),
  s("satellite", "Satellite pass finder", "Find overhead passes using current orbit data.", "sat", "Needs live orbit data"),
  s("roles", "Open roles radar", "Explore current opportunities from a live listings service.", "jobs", "Needs a job-listings server"),
];

export const catKey = (category) => category.toLowerCase().replace(/[^a-z]/g, "");

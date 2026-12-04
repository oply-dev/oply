import { $, esc, copyButton, clamp } from "./common.js";
function parseCSV(text, delimiter) {
  let rows = [],
    row = [],
    field = "",
    quoted = false,
    afterQuote = false;
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        afterQuote = true;
      } else field += c;
    } else if (c === '"' && field === "") {
      quoted = true;
      afterQuote = false;
    } else if (c === delimiter) {
      row.push(field);
      field = "";
      afterQuote = false;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      afterQuote = false;
    } else {
      if (afterQuote && !/\s/.test(c))
        throw Error("Unexpected text after a closing quote.");
      if (!afterQuote) field += c;
    }
  }
  if (quoted) throw Error("A quoted field is not closed.");
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
const csvjson = {
  id: "csvjson",
  name: "CSV ↔ JSON converter",
  desc: "Convert table data with support for quotes and delimiters.",
  category: "Converters",
  icon: "⇄",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="csv-delimiter">Delimiter</label><select id="csv-delimiter"><option value=",">Comma</option><option value=";">Semicolon</option><option value="tab">Tab</option><option value="|">Pipe</option></select></div><div class="grid-two"><div class="field"><label for="csv-input">Input</label><textarea id="csv-input" class="mono" placeholder="Paste CSV or JSON"></textarea></div><div class="field"><div class="output-head"><label for="csv-output">Output</label>${copyButton("csv-output")}</div><textarea id="csv-output" class="mono" readonly></textarea></div></div><div class="button-group"><button id="csv-to-json" class="button primary">CSV → JSON</button><button id="json-to-csv" class="button">JSON → CSV</button></div><div id="csv-error" class="error" role="status"></div><p class="hint">CSV uses the first row as field names. JSON should be an array of objects or arrays.</p></div>`;
    let delim = () =>
      $(root, "#csv-delimiter").value === "tab"
        ? "\t"
        : $(root, "#csv-delimiter").value;
    $(root, "#csv-to-json").onclick = () => {
      try {
        let text = $(root, "#csv-input").value;
        if (!text.trim()) {
          $(root, "#csv-output").value = "";
          return;
        }
        let rows = parseCSV(text, delim()),
          headers = rows.shift();
        $(root, "#csv-output").value = JSON.stringify(
          rows.map((row) =>
            Object.fromEntries(headers.map((h, i) => [h, row[i] ?? ""])),
          ),
          null,
          2,
        );
        $(root, "#csv-error").textContent = "";
      } catch (e) {
        $(root, "#csv-error").textContent = e.message;
      }
    };
    $(root, "#json-to-csv").onclick = () => {
      try {
        let input = $(root, "#csv-input").value;
        if (!input.trim()) {
          $(root, "#csv-output").value = "";
          return;
        }
        let data = JSON.parse(input);
        if (!Array.isArray(data)) throw Error("JSON must be an array.");
        let d = delim(),
          quote = (x) => {
            let s =
              x == null
                ? ""
                : typeof x === "object"
                  ? JSON.stringify(x)
                  : String(x);
            return s.includes(d) || /["\r\n]/.test(s)
              ? '"' + s.replace(/"/g, '""') + '"'
              : s;
          };
        if (!data.length) $(root, "#csv-output").value = "";
        else if (Array.isArray(data[0]))
          $(root, "#csv-output").value = data
            .map((row) => row.map(quote).join(d))
            .join("\n");
        else {
          let keys = [...new Set(data.flatMap((o) => Object.keys(o)))];
          $(root, "#csv-output").value = [
            keys.map(quote).join(d),
            ...data.map((o) => keys.map((k) => quote(o[k])).join(d)),
          ].join("\n");
        }
        $(root, "#csv-error").textContent = "";
      } catch (e) {
        $(root, "#csv-error").textContent = e.message || "Invalid JSON.";
      }
    };
  },
};
const cronMonths = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const cronWeekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const cronShortcuts = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};
function cronNames(field, names, offset) {
  return field.replace(/[a-z]+/gi, (name) => {
    const index = names.findIndex(
      (value) => value.slice(0, 3).toLowerCase() === name.toLowerCase(),
    );
    if (index < 0) throw Error("Use three-letter month or weekday names.");
    return String(index + offset);
  });
}
function cronField(field, min, max, dow = false) {
  const result = new Set();
  for (const part of field.split(",")) {
    const [range, stepRaw, ...rest] = part.split("/");
    if (rest.length) throw Error("Invalid step.");
    const step = stepRaw === undefined ? 1 : Number(stepRaw);
    if (!Number.isInteger(step) || step < 1)
      throw Error("Steps must be positive integers.");
    let a, b;
    if (range === "*") {
      a = min;
      b = max;
    } else if (/^\d+-\d+$/.test(range)) {
      [a, b] = range.split("-").map(Number);
    } else if (/^\d+$/.test(range)) {
      a = Number(range);
      b = stepRaw === undefined ? a : max;
    } else throw Error("Use numbers, ranges, lists, * or / steps.");
    if (a < min || b > max || a > b)
      throw Error(`Values must be between ${min} and ${max}.`);
    for (let i = a; i <= b; i += step) result.add(dow && i === 7 ? 0 : i);
  }
  return result;
}
function cronList(values) {
  if (values.length <= 1) return values[0] || "";
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(", ")}, and ${values.at(-1)}`;
}
function cronSelection(values, format = String) {
  const consecutive =
    values.length >= 3 &&
    values.every(
      (value, index) => index === 0 || value === values[index - 1] + 1,
    );
  return consecutive
    ? `${format(values[0])} through ${format(values.at(-1))}`
    : cronList(values.map(format));
}
function cronDescription(fields, sets) {
  const [minutes, hours, days, months, weekdays] = sets.map((set) =>
    [...set].sort((a, b) => a - b),
  );
  const pad = (number) => String(number).padStart(2, "0");
  const everyMinute = minutes.length === 60;
  const everyHour = hours.length === 24;
  const step = fields[0].match(/^\*\/(\d+)$/);
  let phrase;
  if (minutes.length === 1 && hours.length === 1) {
    phrase = `At ${pad(hours[0])}:${pad(minutes[0])}`;
  } else if (everyMinute) {
    phrase = "Every minute";
  } else if (step && 60 % Number(step[1]) === 0) {
    phrase = `Every ${Number(step[1])} minutes`;
  } else {
    phrase = `At ${minutes.length === 1 ? "minute" : "minutes"} ${cronSelection(minutes, pad)}`;
    if (everyHour) phrase += " of every hour";
  }
  const parts = [phrase];
  if (!everyHour && !(minutes.length === 1 && hours.length === 1)) {
    const consecutive = hours.every(
      (hour, index) => index === 0 || hour === hours[index - 1] + 1,
    );
    if (hours.length === 1) {
      parts.push(`during the ${pad(hours[0])}:00 hour`);
    } else if (consecutive) {
      parts.push(`between ${pad(hours[0])}:00 and ${pad(hours.at(-1))}:59`);
    } else {
      parts.push(
        `during the hours beginning at ${cronList(hours.map((hour) => `${pad(hour)}:00`))}`,
      );
    }
  }
  const dayOfMonth = `${days.length === 1 ? "day" : "days"} ${cronSelection(days)} of the month`;
  const dayOfWeek = cronSelection(weekdays, (day) => cronWeekdays[day]);
  const eitherDayMatches =
    !fields[2].startsWith("*") && !fields[4].startsWith("*");
  if (eitherDayMatches) {
    // Traditional five-field cron uses OR when neither day field starts with *.
    if (days.length < 31 && weekdays.length < 7)
      parts.push(`on either ${dayOfMonth} or ${dayOfWeek}`);
  } else if (days.length < 31 && weekdays.length < 7) {
    parts.push(
      `on ${dayOfMonth} when ${days.length === 1 ? "it falls" : "they fall"} on ${dayOfWeek}`,
    );
  } else if (days.length < 31) {
    parts.push(`on ${dayOfMonth}`);
  } else if (weekdays.length < 7) {
    parts.push(weekdays.length === 1 ? `on ${dayOfWeek}` : dayOfWeek);
  }
  if (months.length < 12)
    parts.push(`in ${cronSelection(months, (month) => cronMonths[month - 1])}`);
  if (parts.length === 1 && minutes.length === 1 && hours.length === 1)
    parts.push("every day");
  return `${parts.join(", ")}.`;
}
function cronNextRuns(fields, sets) {
  const [minutes, hours, days, months, weekdays] = sets;
  const now = new Date();
  const deadline = new Date(now);
  deadline.setFullYear(deadline.getFullYear() + 5);
  // Use noon as the day cursor because some time zones change at midnight.
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const next = [];
  while (next.length < 5) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (start > deadline) break;
    const dom = days.has(date.getDate());
    const dow = weekdays.has(date.getDay());
    const eitherDayMatches =
      !fields[2].startsWith("*") && !fields[4].startsWith("*");
    const dayMatches = eitherDayMatches ? dom || dow : dom && dow;
    if (months.has(date.getMonth() + 1) && dayMatches) {
      const end = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + 1,
      );
      // Walk actual minutes so skipped and repeated local times are handled.
      for (let time = start.getTime(); time < end.getTime(); time += 60000) {
        const run = new Date(time);
        if (
          run > now &&
          run <= deadline &&
          hours.has(run.getHours()) &&
          minutes.has(run.getMinutes())
        )
          next.push(run);
        if (next.length === 5) return next;
      }
    }
    date.setDate(date.getDate() + 1);
  }
  return next;
}
const cron = {
  id: "cron",
  name: "Cron expression explainer",
  desc: "Understand a five-field cron schedule and its next runs.",
  category: "Developer",
  icon: "◷",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="cron-input">Five-field cron expression</label><input id="cron-input" class="mono" value="0 9 * * 1-5" placeholder="minute hour day month weekday"></div><p class="hint">Uses this device’s local time. Fields: minute, hour, day of month, month, day of week (0 or 7 is Sunday). Month and weekday names and shortcuts such as @daily are supported. If either day field starts with *, both day fields must match; otherwise, either can match.</p><div class="output-head"><strong>Schedule</strong>${copyButton("cron-output")}</div><div id="cron-output" class="result-box" aria-live="polite"></div></div>`;
    let timer;
    function run() {
      let text = $(root, "#cron-input").value.trim();
      const out = $(root, "#cron-output");
      if (!text) {
        out.textContent = "Enter a cron expression.";
        return;
      }
      try {
        if (text.startsWith("@")) {
          const expanded = cronShortcuts[text.toLowerCase()];
          if (!expanded) throw Error("Unrecognized cron shortcut.");
          text = expanded;
        }
        const fields = text.split(/\s+/);
        if (fields.length !== 5) throw Error("Enter exactly five fields.");
        fields[3] = cronNames(fields[3], cronMonths, 1);
        fields[4] = cronNames(fields[4], cronWeekdays, 0);
        const sets = [
          cronField(fields[0], 0, 59),
          cronField(fields[1], 0, 23),
          cronField(fields[2], 1, 31),
          cronField(fields[3], 1, 12),
          cronField(fields[4], 0, 7, true),
        ];
        const next = cronNextRuns(fields, sets);
        const phrase = cronDescription(fields, sets);
        out.innerHTML = `<p><strong>${esc(phrase)}</strong></p><strong>Next ${next.length} run${next.length === 1 ? "" : "s"}:</strong>${next.length ? "<ol>" + next.map((date) => `<li>${esc(date.toLocaleString())}</li>`).join("") + "</ol>" : "<p>No runs found in the next five years.</p>"}`;
      } catch (e) {
        out.textContent = e.message;
      }
    }
    $(root, "#cron-input").oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(run, 150);
    };
    run();
    return () => clearTimeout(timer);
  },
};
const chmod = {
  id: "chmod",
  name: "chmod calculator",
  desc: "Translate file permissions between checkboxes and octal.",
  category: "Developer",
  icon: "⊞",
  render(root) {
    root.innerHTML = `<div class="stack"><p>Choose read, write, and execute permissions for the owner, group, and everyone else.</p><div class="grid-three">${[
      "Owner",
      "Group",
      "Others",
    ]
      .map(
        (name, i) =>
          `<div class="metric"><strong style="font-size:15px">${name}</strong><div class="stack" style="gap:7px;margin-top:10px">${[
            ["Read", 4],
            ["Write", 2],
            ["Execute", 1],
          ]
            .map(
              ([n, v]) =>
                `<label class="check"><input type="checkbox" data-chmod="${i}" value="${v}"> ${n}</label>`,
            )
            .join("")}</div></div>`,
      )
      .join(
        "",
      )}</div><div class="grid-two"><div class="field"><label for="chmod-octal">Octal</label><input id="chmod-octal" class="mono" value="755" maxlength="3"></div><div class="field"><label for="chmod-symbolic">Symbolic</label><input id="chmod-symbolic" class="mono" value="rwxr-xr-x" maxlength="9"></div></div><div id="chmod-error" class="error" role="status"></div></div>`;
    let oct = $(root, "#chmod-octal"),
      sym = $(root, "#chmod-symbolic"),
      checks = [...root.querySelectorAll("[data-chmod]")];
    function fromOct() {
      let s = oct.value;
      if (!/^[0-7]{3}$/.test(s)) {
        $(root, "#chmod-error").textContent =
          "Enter three octal digits from 0 to 7.";
        return;
      }
      checks.forEach(
        (c) =>
          (c.checked = !!(
            Number(s[Number(c.dataset.chmod)]) & Number(c.value)
          )),
      );
      sym.value = [...s]
        .map(
          (n) =>
            (n & 4 ? "r" : "-") + (n & 2 ? "w" : "-") + (n & 1 ? "x" : "-"),
        )
        .join("");
      $(root, "#chmod-error").textContent = "";
    }
    function fromChecks() {
      oct.value = [0, 1, 2]
        .map((i) =>
          checks
            .filter((c) => Number(c.dataset.chmod) === i && c.checked)
            .reduce((a, c) => a + Number(c.value), 0),
        )
        .join("");
      fromOct();
    }
    oct.oninput = fromOct;
    sym.oninput = () => {
      let s = sym.value;
      if (!/^[r-][w-][x-][r-][w-][x-][r-][w-][x-]$/.test(s)) {
        $(root, "#chmod-error").textContent =
          "Enter a nine-character symbolic permission.";
        return;
      }
      oct.value = [0, 3, 6]
        .map(
          (i) =>
            (s[i] === "r" ? 4 : 0) +
            (s[i + 1] === "w" ? 2 : 0) +
            (s[i + 2] === "x" ? 1 : 0),
        )
        .join("");
      fromOct();
    };
    checks.forEach((c) => (c.onchange = fromChecks));
    fromOct();
  },
};
const cidr = {
  id: "cidr",
  name: "IPv4 subnet calculator",
  desc: "Find network, broadcast, mask, and usable host range.",
  category: "Developer",
  icon: "⌗",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="cidr-input">IPv4 address / prefix</label><input id="cidr-input" class="mono" value="192.168.1.42/24" placeholder="192.168.1.42/24"></div><div class="output-head"><strong>Subnet details</strong>${copyButton("cidr-output")}</div><div id="cidr-output" class="result-box" aria-live="polite"></div></div>`;
    function run() {
      let s = $(root, "#cidr-input").value.trim(),
        out = $(root, "#cidr-output");
      if (!s) {
        out.textContent = "Enter an IPv4 address and prefix.";
        return;
      }
      let m = s.match(
        /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/,
      );
      if (!m || m.slice(1, 5).some((x) => +x > 255) || +m[5] > 32) {
        out.textContent =
          "Enter a valid IPv4 address and prefix, such as 192.168.1.42/24.";
        return;
      }
      let n = m.slice(1, 5).reduce((a, x) => (a * 256 + Number(x)) >>> 0, 0),
        prefix = +m[5],
        mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0,
        network = (n & mask) >>> 0,
        broadcast = (network | (~mask >>> 0)) >>> 0,
        total = 2 ** (32 - prefix),
        hosts = prefix >= 31 ? total : total - 2,
        first = prefix >= 31 ? network : network + 1,
        last = prefix >= 31 ? broadcast : broadcast - 1,
        ip = (x) => [24, 16, 8, 0].map((k) => (x >>> k) & 255).join(".");
      out.innerHTML = `<table class="data-table"><tbody>${[
        ["Network", ip(network) + "/" + prefix],
        ["Subnet mask", ip(mask)],
        ["Broadcast", ip(broadcast)],
        ["Host range", ip(first) + " – " + ip(last)],
        ["Usable hosts", hosts.toLocaleString()],
        ["Total addresses", total.toLocaleString()],
      ]
        .map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`)
        .join("")}</tbody></table>`;
    }
    $(root, "#cidr-input").oninput = run;
    run();
  },
};
const sortlines = {
  id: "sortlines",
  name: "Sort & tidy lines",
  desc: "Sort, deduplicate, reverse, or shuffle lines of text.",
  category: "Text",
  icon: "≡",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="grid-two"><div class="field"><label for="sort-input">Lines</label><textarea id="sort-input" placeholder="One item per line"></textarea></div><div class="field"><div class="output-head"><label for="sort-output">Result</label>${copyButton("sort-output")}</div><textarea id="sort-output" readonly></textarea></div></div><div class="button-group"><button class="button primary" data-op="sort">Sort A–Z</button><button class="button" data-op="dedupe">Remove duplicates</button><button class="button" data-op="reverse">Reverse</button><button class="button" data-op="shuffle">Shuffle</button></div></div>`;
    root.onclick = (e) => {
      let b = e.target.closest("[data-op]");
      if (!b) return;
      let text = $(root, "#sort-input").value;
      if (!text) {
        $(root, "#sort-output").value = "";
        return;
      }
      let lines = text.split(/\r?\n/);
      switch (b.dataset.op) {
        case "sort":
          lines.sort((a, b) =>
            a.localeCompare(b, undefined, {
              numeric: true,
              sensitivity: "base",
            }),
          );
          break;
        case "dedupe":
          lines = [...new Set(lines)];
          break;
        case "reverse":
          lines.reverse();
          break;
        case "shuffle":
          for (let i = lines.length - 1; i > 0; i--) {
            let j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
            [lines[i], lines[j]] = [lines[j], lines[i]];
          }
      }
      $(root, "#sort-output").value = lines.join("\n");
    };
  },
};
const slug = {
  id: "slug",
  name: "Slugify & text cleaner",
  desc: "Turn a title into a neat, URL-friendly slug.",
  category: "Text",
  icon: "—",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="slug-input">Text</label><textarea id="slug-input" placeholder="A title or phrase"></textarea></div><div class="field"><div class="output-head"><label for="slug-output">Slug</label>${copyButton("slug-output")}</div><input id="slug-output" class="mono" readonly></div><p class="hint">Accents are simplified and punctuation becomes hyphens.</p></div>`;
    $(root, "#slug-input").oninput = (e) =>
      ($(root, "#slug-output").value = e.target.value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-+|-+$/g, ""));
  },
};
const salary = {
  id: "salary",
  name: "Pay period calculator",
  desc: "Convert a pay amount between common time periods.",
  category: "Converters",
  icon: "◈",
  render(root) {
    root.innerHTML = `<div class="stack"><p>A simple calculator for comparing pay periods; this is not a market-pay estimate.</p><div class="grid-two"><div class="field"><label for="pay-amount">Amount</label><input id="pay-amount" type="number" min="0" step="any" value="25"></div><div class="field"><label for="pay-period">Period</label><select id="pay-period"><option value="hourly">Hourly</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="annual">Annual</option></select></div><div class="field"><label for="pay-hours">Hours per week</label><input id="pay-hours" type="number" min="1" step="any" value="40"></div><div class="field"><label for="pay-weeks">Weeks per year</label><input id="pay-weeks" type="number" min="1" max="52" step="any" value="52"></div><div class="field"><label for="pay-symbol">Currency symbol</label><input id="pay-symbol" value="$" maxlength="8"></div></div><div class="output-head"><strong>Converted pay</strong>${copyButton("pay-results")}</div><div class="metric-grid" id="pay-results"><div class="metric"><span>Annual</span><strong id="pay-annual">—</strong></div><div class="metric"><span>Monthly</span><strong id="pay-monthly">—</strong></div><div class="metric"><span>Weekly</span><strong id="pay-weekly">—</strong></div><div class="metric"><span>Daily (5-day week)</span><strong id="pay-daily">—</strong></div><div class="metric"><span>Hourly</span><strong id="pay-hourly">—</strong></div></div></div>`;
    function run() {
      let amount = Number($(root, "#pay-amount").value),
        hours = Number($(root, "#pay-hours").value),
        weeks = Number($(root, "#pay-weeks").value),
        period = $(root, "#pay-period").value,
        symbol = $(root, "#pay-symbol").value;
      if (!hours || !weeks || !Number.isFinite(amount)) {
        ["annual", "monthly", "weekly", "daily", "hourly"].forEach(
          (x) => ($(root, "#pay-" + x).textContent = "—"),
        );
        return;
      }
      let annual =
          amount *
          {
            hourly: hours * weeks,
            daily: 5 * weeks,
            weekly: weeks,
            monthly: 12,
            annual: 1,
          }[period],
        v = {
          annual,
          monthly: annual / 12,
          weekly: annual / weeks,
          daily: annual / (weeks * 5),
          hourly: annual / (weeks * hours),
        };
      for (let k in v)
        $(root, "#pay-" + k).textContent =
          symbol +
          v[k].toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
    }
    [
      "#pay-amount",
      "#pay-period",
      "#pay-hours",
      "#pay-weeks",
      "#pay-symbol",
    ].forEach((s) => ($(root, s).oninput = run));
    run();
  },
};
const resume = {
  id: "resume",
  name: "Resume line checker",
  desc: "Get simple, local suggestions for clearer resume bullets.",
  category: "Text",
  icon: "✓",
  render(root) {
    root.innerHTML = `<div class="stack"><p>This is a simple rule-based check, not a hiring prediction. Review suggestions in context; they may not fit every role.</p><div class="field"><label for="resume-input">Resume text</label><textarea id="resume-input" placeholder="Paste your resume text here"></textarea></div><div class="metric"><span>Heuristic score</span><strong id="resume-score">—</strong></div><div><div class="output-head"><h2 class="sub">Line-by-line suggestions</h2>${copyButton("resume-output")}</div><div id="resume-output" class="result-box">Paste text to see suggestions.</div></div></div>`;
    function run() {
      let text = $(root, "#resume-input").value,
        lines = text
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean);
      if (!lines.length) {
        $(root, "#resume-score").textContent = "—";
        $(root, "#resume-output").textContent =
          "Paste text to see suggestions.";
        return;
      }
      let verbs =
          /^(built|created|led|improved|reduced|increased|developed|designed|managed|delivered|launched|implemented|analyzed|automated|organized|produced|achieved|supported|coordinated|mentored|wrote|tested|resolved|planned|shipped|scaled|optimized|introduced|established|spearheaded)\b/i,
        score = 100,
        suggestions = [];
      lines.forEach((line, i) => {
        let bullet = /^(?:[-*•]|\d+[.)])\s*/.test(line),
          content = line.replace(/^(?:[-*•]|\d+[.)])\s*/, "");
        let tips = [];
        if (line.length > 180) {
          tips.push("Consider shortening this line.");
          score -= 3;
        }
        if (bullet && !verbs.test(content)) {
          tips.push("Consider starting with a specific action verb.");
          score -= 3;
        }
        if (bullet && !/\d/.test(content)) {
          tips.push("A relevant number or outcome could add context.");
          score -= 2;
        }
        if (/\b(responsible for|helped with|duties included)\b/i.test(line)) {
          tips.push("Replace a weak phrase with what you actually did.");
          score -= 4;
        }
        if (/\b(was|were|been|being)\s+\w+ed\b/i.test(line)) {
          tips.push("Check whether active voice would make this clearer.");
          score -= 2;
        }
        if (/\b(i|me|my|mine)\b/i.test(line)) {
          tips.push("Personal pronouns are often omitted in resume bullets.");
          score -= 2;
        }
        if (tips.length)
          suggestions.push(
            `<div><strong>Line ${i + 1}:</strong> ${esc(tips.join(" "))}<div class="hint">${esc(line)}</div></div>`,
          );
      });
      if (text.length < 100) score -= 10;
      if (text.length > 12000) score -= 10;
      $(root, "#resume-score").textContent = Math.max(0, score) + "/100";
      $(root, "#resume-output").innerHTML = suggestions.length
        ? suggestions.join('<hr class="divider">')
        : "No rule-based suggestions found. Check the wording and facts yourself.";
    }
    $(root, "#resume-input").oninput = run;
  },
};
// Product names are included only as entries in this local editorial list.
const appAlternatives = [
  ["Photoshop", "GIMP", "Photo editing", "Desktop"],
  ["Illustrator", "Inkscape", "Vector illustration", "Desktop"],
  ["InDesign", "Scribus", "Page layout", "Desktop"],
  ["Premiere Pro", "Kdenlive", "Video editing", "Desktop"],
  ["After Effects", "Natron", "Compositing", "Desktop"],
  ["Lightroom", "Darktable", "Photo workflow", "Desktop"],
  ["Audition", "Audacity", "Audio editing", "Desktop"],
  ["Animate", "OpenToonz", "2D animation", "Desktop"],
  ["Acrobat", "PDF Arranger", "Rearrange PDF pages", "Desktop"],
  ["Dreamweaver", "VSCodium", "Code editing", "Desktop"],
  ["Final Cut Pro", "Shotcut", "Video editing", "Desktop"],
  ["Motion", "Blender", "Animation and compositing", "Desktop"],
  ["Logic Pro", "Ardour", "Audio production", "Desktop"],
  ["Pro Tools", "Ardour", "Audio recording", "Desktop"],
  ["FL Studio", "LMMS", "Music production", "Desktop"],
  ["Ableton Live", "LMMS", "Music production", "Desktop"],
  ["Cubase", "Rosegarden", "Music sequencing", "Desktop"],
  ["Affinity Photo", "Krita", "Painting and image editing", "Desktop"],
  ["Affinity Designer", "Inkscape", "Vector illustration", "Desktop"],
  ["Affinity Publisher", "Scribus", "Page layout", "Desktop"],
  ["AutoCAD", "LibreCAD", "2D drafting", "Desktop"],
  ["SketchUp", "FreeCAD", "3D modeling", "Desktop"],
  ["Cinema 4D", "Blender", "3D creation", "Desktop"],
  ["Maya", "Blender", "3D creation", "Desktop"],
  ["3ds Max", "Blender", "3D creation", "Desktop"],
  ["ZBrush", "Blender", "Digital sculpting", "Desktop"],
  ["Substance Painter", "ArmorPaint", "Texture painting", "Desktop"],
  ["Excel", "LibreOffice Calc", "Spreadsheets", "Desktop"],
  ["Word", "LibreOffice Writer", "Documents", "Desktop"],
  ["PowerPoint", "LibreOffice Impress", "Presentations", "Desktop"],
  ["OneNote", "Joplin", "Notes", "Desktop / mobile"],
  ["WinRAR", "7-Zip", "File archives", "Desktop"],
  ["WinZip", "PeaZip", "File archives", "Desktop"],
  ["Sublime Text", "VSCodium", "Code editing", "Desktop"],
  ["TextMate", "VSCodium", "Code editing", "Desktop"],
  ["Mathematica", "SageMath", "Mathematics", "Desktop"],
  ["MATLAB", "Octave", "Numerical computing", "Desktop"],
  ["SPSS", "jamovi", "Statistics", "Desktop"],
  ["Stata", "PSPP", "Statistics", "Desktop"],
  ["Snagit", "Flameshot", "Screenshots", "Desktop"],
  ["Camtasia", "OBS Studio", "Screen recording", "Desktop"],
  ["Fraps", "OBS Studio", "Screen recording", "Desktop"],
];
const alternatives = {
  id: "alternatives",
  name: "App alternatives finder",
  desc: "Browse a small editorial list of free or open-source alternatives.",
  category: "Developer",
  icon: "⇄",
  render(root) {
    root.innerHTML = `<div class="stack"><p>An editorial list of ideas, not a ranking. Alternatives may differ in features, licensing, and platform support; this list may be incomplete.</p><div class="field"><label for="alt-input">Search apps or tasks</label><input id="alt-input" type="search" placeholder="Try photo editing or a product name"></div><div class="output-head"><strong>Editorial list</strong>${copyButton("alt-output")}</div><div id="alt-output" class="table-scroll"></div></div>`;
    function run() {
      let q = $(root, "#alt-input").value.trim().toLowerCase(),
        items = appAlternatives.filter((row) =>
          row.join(" ").toLowerCase().includes(q),
        );
      $(root, "#alt-output").innerHTML = items.length
        ? `<table class="data-table"><thead><tr><th>Instead of</th><th>Consider</th><th>Use / platform</th></tr></thead><tbody>${items.map(([a, b, c, d]) => `<tr><td>${esc(a)}</td><td><strong>${esc(b)}</strong></td><td>${esc(c)} · ${esc(d)}</td></tr>`).join("")}</tbody></table>`
        : "No matches in this list.";
    }
    $(root, "#alt-input").oninput = run;
    run();
  },
};
const sunmoon = {
  id: "sunmoon",
  name: "Sun & Moon calculator",
  desc: "Estimate sunrise, sunset, day length, and lunar phase.",
  category: "Converters",
  icon: "☼",
  render(root) {
    let now = new Date(),
      today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    root.innerHTML = `<div class="stack"><p>Estimate solar times for a date and location, plus the Moon’s approximate phase. Times are shown in UTC and your device’s local time.</p><div class="grid-three"><div class="field"><label for="sun-lat">Latitude</label><input id="sun-lat" type="number" min="-90" max="90" step="any" value="0"></div><div class="field"><label for="sun-lon">Longitude</label><input id="sun-lon" type="number" min="-180" max="180" step="any" value="0"></div><div class="field"><label for="sun-date">Date</label><input id="sun-date" type="date" value="${today}"></div></div><div class="button-group"><button id="sun-run" class="button primary">Calculate</button></div><div class="output-head"><strong>Results</strong>${copyButton("sun-output")}</div><div id="sun-output" class="result-box" aria-live="polite"></div><p class="hint">Estimates use a simplified solar model and lunar cycle; terrain, weather, and observer elevation are not included.</p></div>`;
    function run() {
      let lat = Number($(root, "#sun-lat").value),
        lon = Number($(root, "#sun-lon").value),
        date = $(root, "#sun-date").value,
        out = $(root, "#sun-output");
      if (
        !date ||
        $(root, "#sun-lat").value === "" ||
        $(root, "#sun-lon").value === "" ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
      ) {
        out.textContent = "Enter a valid date, latitude, and longitude.";
        return;
      }
      let [y, m, d] = date.split("-").map(Number),
        midnight = Date.UTC(y, m - 1, d),
        day = Math.floor((midnight - Date.UTC(y, 0, 0)) / 86400000),
        gamma = ((2 * Math.PI) / 365) * (day - 1),
        eq =
          229.18 *
          (0.000075 +
            0.001868 * Math.cos(gamma) -
            0.032077 * Math.sin(gamma) -
            0.014615 * Math.cos(2 * gamma) -
            0.040849 * Math.sin(2 * gamma)),
        dec =
          0.006918 -
          0.399912 * Math.cos(gamma) +
          0.070257 * Math.sin(gamma) -
          0.006758 * Math.cos(2 * gamma) +
          0.000907 * Math.sin(2 * gamma) -
          0.002697 * Math.cos(3 * gamma) +
          0.00148 * Math.sin(3 * gamma),
        rad = Math.PI / 180,
        cosH =
          Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) -
          Math.tan(lat * rad) * Math.tan(dec),
        solar;
      if (cosH > 1)
        solar =
          "<div>Sunrise / sunset: polar night on this date.</div><div>Day length: 0 h</div>";
      else if (cosH < -1)
        solar =
          "<div>Sunrise / sunset: midnight sun on this date.</div><div>Day length: 24 h</div>";
      else {
        let h = Math.acos(cosH) / rad,
          noon = 720 - 4 * lon - eq,
          rise = new Date(midnight + (noon - 4 * h) * 60000),
          set = new Date(midnight + (noon + 4 * h) * 60000),
          clock = (t) =>
            `${t.toISOString().slice(11, 16)} UTC (${t.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} local)`,
          mins = Math.round(8 * h);
        solar = `<div><strong>Sunrise:</strong> ${esc(clock(rise))}</div><div><strong>Sunset:</strong> ${esc(clock(set))}</div><div><strong>Day length:</strong> ${Math.floor(mins / 60)} h ${mins % 60} min</div>`;
      }
      let jd = midnight / 86400000 + 2440587.5 + 0.5,
        phase = ((((jd - 2451550.1) / 29.530588853) % 1) + 1) % 1,
        illum = (1 - Math.cos(phase * 2 * Math.PI)) / 2,
        names = [
          "New Moon",
          "Waxing crescent",
          "First quarter",
          "Waxing gibbous",
          "Full Moon",
          "Waning gibbous",
          "Last quarter",
          "Waning crescent",
        ],
        index = Math.round(phase * 8) % 8;
      out.innerHTML = `${solar}<hr class="divider"><div><strong>Moon phase:</strong> ${names[index]}</div><div><strong>Illumination:</strong> ${(illum * 100).toFixed(1)}%</div>`;
    }
    ["#sun-lat", "#sun-lon", "#sun-date"].forEach(
      (s) => ($(root, s).oninput = run),
    );
    $(root, "#sun-run").onclick = run;
    run();
  },
};
export const extraTools = [
  csvjson,
  cron,
  chmod,
  cidr,
  sortlines,
  slug,
  salary,
  resume,
  alternatives,
  sunmoon,
];

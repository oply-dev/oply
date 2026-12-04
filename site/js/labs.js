import { $, esc, seeded, clamp, copyButton } from "./common.js";
const lb = {
  id: "lb",
  name: "Load balancer lab",
  desc: "See how routing choices affect busy servers and latency.",
  category: "Labs",
  icon: "⇉",
  render(root) {
    root.innerHTML = `<div class="stack"><p>Requests arrive over time and wait in a server’s queue. Compare routing strategies to see how a slow or unavailable server changes the result.</p><div class="grid-three"><div class="field"><label for="lb-servers">Servers (2–12)</label><input id="lb-servers" type="number" min="2" max="12" value="4"></div><div class="field"><label for="lb-strategy">Strategy</label><select id="lb-strategy"><option value="round-robin">Round robin</option><option value="random">Random</option><option value="least-connections">Least connections</option><option value="weighted">Weighted</option><option value="power-of-two">Power of two choices</option></select></div><div class="field"><label for="lb-rate">Request rate / second</label><input id="lb-rate" type="number" min="1" max="200" value="25"></div><div class="field"><label for="lb-seed">Random seed</label><input id="lb-seed" value="oply"></div><div class="field"><label for="lb-requests">Requests</label><input id="lb-requests" type="number" min="10" max="10000" value="1000"></div></div><div class="checks"><label class="check"><input id="lb-slow" type="checkbox"> Slow first server</label><label class="check"><input id="lb-down" type="checkbox"> Last server down</label></div><div><button id="lb-run" class="button primary">Run simulation</button></div><div class="output-head"><strong>Simulation results</strong>${copyButton("lb-results")}</div><div class="metric-grid" id="lb-results"><div class="metric"><span>p50 latency</span><strong id="lb-p50">—</strong></div><div class="metric"><span>p95 latency</span><strong id="lb-p95">—</strong></div><div class="metric"><span>p99 latency</span><strong id="lb-p99">—</strong></div><div class="metric"><span>Throughput</span><strong id="lb-throughput">—</strong></div></div><div><h2 class="sub">Requests handled by server</h2><div id="lb-load" class="stack"></div></div></div>`;
    function run() {
      let n = clamp(
          Math.floor(Number($(root, "#lb-servers").value) || 4),
          2,
          12,
        ),
        rate = clamp(Number($(root, "#lb-rate").value) || 25, 1, 200),
        count = clamp(
          Math.floor(Number($(root, "#lb-requests").value) || 1000),
          10,
          10000,
        ),
        rnd = seeded($(root, "#lb-seed").value),
        strategy = $(root, "#lb-strategy").value;
      let servers = Array.from({ length: n }, (_, i) => ({
        speed:
          (7 + (i % 3) * 2) *
          (i === 0 && $(root, "#lb-slow").checked ? 0.2 : 1),
        down: i === n - 1 && $(root, "#lb-down").checked,
        finishes: [],
        last: 0,
        handled: 0,
      }));
      let live = servers.map((s, i) => (s.down ? -1 : i)).filter((i) => i >= 0),
        time = 0,
        latencies = [];
      for (let r = 0; r < count; r++) {
        time += -Math.log(Math.max(1e-10, 1 - rnd())) / rate;
        for (let s of servers)
          while (s.finishes.length && s.finishes[0] <= time) s.finishes.shift();
        let choice;
        if (strategy === "round-robin") choice = live[r % live.length];
        else if (strategy === "random")
          choice = live[Math.floor(rnd() * live.length)];
        else if (strategy === "least-connections")
          choice = live.reduce(
            (best, i) =>
              servers[i].finishes.length < servers[best].finishes.length
                ? i
                : best,
            live[0],
          );
        else if (strategy === "power-of-two") {
          let a = live[Math.floor(rnd() * live.length)],
            b = live[Math.floor(rnd() * live.length)];
          choice =
            servers[a].finishes.length <= servers[b].finishes.length ? a : b;
        } else {
          let total = live.reduce((sum, i) => sum + servers[i].speed, 0),
            x = rnd() * total;
          choice = live[live.length - 1];
          for (let i of live) {
            x -= servers[i].speed;
            if (x <= 0) {
              choice = i;
              break;
            }
          }
        }
        let server = servers[choice],
          duration = -Math.log(Math.max(1e-10, 1 - rnd())) / server.speed,
          finish = Math.max(time, server.last) + duration;
        server.last = finish;
        server.finishes.push(finish);
        server.handled++;
        latencies.push((finish - time) * 1000);
      }
      latencies.sort((a, b) => a - b);
      let percentile = (p) =>
        latencies[
          Math.min(latencies.length - 1, Math.ceil(p * latencies.length) - 1)
        ];
      $(root, "#lb-p50").textContent = percentile(0.5).toFixed(1) + " ms";
      $(root, "#lb-p95").textContent = percentile(0.95).toFixed(1) + " ms";
      $(root, "#lb-p99").textContent = percentile(0.99).toFixed(1) + " ms";
      let end = Math.max(...servers.map((s) => s.last));
      $(root, "#lb-throughput").textContent = (count / end).toFixed(1) + "/s";
      let max = Math.max(...servers.map((s) => s.handled), 1);
      $(root, "#lb-load").innerHTML = servers
        .map(
          (s, i) =>
            `<div class="server-row"><span>Server ${i + 1}${s.down ? " (down)" : ""}</span><div class="bar"><span style="width:${(s.handled / max) * 100}%"></span></div><span>${s.handled}</span></div>`,
        )
        .join("");
    }
    $(root, "#lb-run").onclick = run;
    run();
  },
};
const lru = {
  id: "lru",
  name: "Cache lab",
  desc: "Compare eviction policies across different workloads.",
  category: "Labs",
  icon: "▦",
  render(root) {
    root.innerHTML = `<div class="stack"><p>A cache keeps recently requested items close by. Run the same seeded workload with different policies to compare hits and evictions.</p><div class="grid-three"><div class="field"><label for="lru-capacity">Capacity: <span id="lru-capacity-value">10</span></label><input id="lru-capacity" type="range" min="1" max="50" value="10"></div><div class="field"><label for="lru-policy">Eviction policy</label><select id="lru-policy"><option value="LRU">LRU</option><option value="FIFO">FIFO</option><option value="LFU">LFU</option></select></div><div class="field"><label for="lru-workload">Workload</label><select id="lru-workload"><option value="uniform">Uniform</option><option value="zipf">Zipf skew</option><option value="scan">Scan</option></select></div><div class="field"><label for="lru-requests">Requests</label><input id="lru-requests" type="number" min="1" max="20000" value="1000"></div><div class="field"><label for="lru-seed">Random seed</label><input id="lru-seed" value="oply"></div></div><div><button id="lru-run" class="button primary">Run simulation</button></div><div class="metric-grid"><div class="metric"><span>Hit rate</span><strong id="lru-hitrate">—</strong></div><div class="metric"><span>Hits / requests</span><strong id="lru-hits">—</strong></div></div><div><div class="output-head"><h2 class="sub">Cache contents after the run</h2>${copyButton("lru-contents")}</div><div id="lru-contents" class="result-box"></div></div></div>`;
    $(root, "#lru-capacity").oninput = (e) =>
      ($(root, "#lru-capacity-value").textContent = e.target.value);
    function run() {
      let cap = Number($(root, "#lru-capacity").value),
        count = clamp(
          Math.floor(Number($(root, "#lru-requests").value) || 1000),
          1,
          20000,
        ),
        policy = $(root, "#lru-policy").value,
        work = $(root, "#lru-workload").value,
        rnd = seeded($(root, "#lru-seed").value),
        cache = new Map(),
        hits = 0,
        weights = Array.from({ length: 100 }, (_, i) => 1 / (i + 1)),
        sum = weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < count; i++) {
        let key;
        if (work === "uniform") key = Math.floor(rnd() * 100);
        else if (work === "scan") key = i % 100;
        else {
          let x = rnd() * sum;
          key = 99;
          for (let k = 0; k < weights.length; k++) {
            x -= weights[k];
            if (x <= 0) {
              key = k;
              break;
            }
          }
        }
        if (cache.has(key)) {
          hits++;
          let item = cache.get(key);
          item.used = i;
          item.freq++;
        } else {
          if (cache.size >= cap) {
            let victim = [...cache.entries()].reduce((a, b) => {
              let av =
                  policy === "LRU"
                    ? a[1].used
                    : policy === "FIFO"
                      ? a[1].born
                      : a[1].freq,
                bv =
                  policy === "LRU"
                    ? b[1].used
                    : policy === "FIFO"
                      ? b[1].born
                      : b[1].freq;
              return bv < av || (bv === av && b[1].born < a[1].born) ? b : a;
            });
            cache.delete(victim[0]);
          }
          cache.set(key, { born: i, used: i, freq: 1 });
        }
      }
      $(root, "#lru-hitrate").textContent =
        ((100 * hits) / count).toFixed(1) + "%";
      $(root, "#lru-hits").textContent = `${hits} / ${count}`;
      $(root, "#lru-contents").textContent =
        [...cache.entries()]
          .map(([key, v]) => `${key} (${v.freq})`)
          .join(" · ") || "Empty";
    }
    $(root, "#lru-run").onclick = run;
    run();
  },
};
function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}
const ring = {
  id: "ring",
  name: "Consistent hashing lab",
  desc: "See how a hash ring moves keys when nodes change.",
  category: "Labs",
  icon: "◌",
  render(root) {
    root.innerHTML = `<div class="stack"><p>Keys go to the next virtual node around the ring. Add or remove a node to compare how many keys move against ordinary modulo hashing.</p><div class="grid-three"><div class="field"><label for="ring-keys">Number of keys</label><input id="ring-keys" type="number" min="10" max="10000" value="1000"></div><div class="field"><label for="ring-vnodes">Virtual nodes per server</label><input id="ring-vnodes" type="number" min="1" max="100" value="20"></div><div class="field"><label for="ring-seed">Key seed</label><input id="ring-seed" value="oply"></div></div><div class="button-group"><button id="ring-add" class="button primary">Add node</button><button id="ring-remove" class="button">Remove node</button></div><div class="metric-grid"><div class="metric"><span>Keys moved · hash ring</span><strong id="ring-moved">0</strong></div><div class="metric"><span>Keys moved · modulo</span><strong id="ring-moved-mod">0</strong></div><div class="metric"><span>Nodes</span><strong id="ring-nodes">3</strong></div></div><canvas id="ring-canvas" class="ring-canvas" width="420" height="350" aria-label="Consistent hash ring visualization"></canvas></div>`;
    let nodes = [0, 1, 2],
      next = 3;
    function state(ns) {
      let vn = clamp(
          Math.floor(Number($(root, "#ring-vnodes").value) || 20),
          1,
          100,
        ),
        seed = $(root, "#ring-seed").value,
        points = ns
          .flatMap((id) =>
            Array.from({ length: vn }, (_, i) => ({
              hash: hash32(`node:${id}:${i}`),
              id,
            })),
          )
          .sort((a, b) => a.hash - b.hash),
        count = clamp(
          Math.floor(Number($(root, "#ring-keys").value) || 1000),
          10,
          10000,
        ),
        assign = [],
        mod = [];
      for (let i = 0; i < count; i++) {
        let h = hash32(`${seed}:${i}`),
          lo = 0,
          hi = points.length;
        while (lo < hi) {
          let mid = (lo + hi) >> 1;
          if (points[mid].hash < h) lo = mid + 1;
          else hi = mid;
        }
        assign.push(points[lo % points.length].id);
        mod.push(ns[h % ns.length]);
      }
      return { points, assign, mod };
    }
    function draw(data) {
      let c = $(root, "#ring-canvas"),
        ctx = c.getContext("2d"),
        cx = 210,
        cy = 175,
        r = 125;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.strokeStyle = "#91aa96";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      let colors = [
        "#2f8667",
        "#cf9255",
        "#786eb2",
        "#ca7184",
        "#559bb5",
        "#9ca44d",
        "#c77253",
        "#4e95a0",
        "#8d74a9",
        "#699552",
        "#b5825a",
        "#a66476",
      ];
      for (let p of data.points) {
        let a = (p.hash / 4294967296) * Math.PI * 2 - Math.PI / 2;
        ctx.fillStyle = colors[p.id % colors.length];
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = getComputedStyle(root).color;
      ctx.font = "bold 19px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(`${nodes.length} nodes`, cx, cy + 6);
    }
    function update(old) {
      let fresh = state(nodes);
      if (old) {
        let moved = fresh.assign.filter((x, i) => x !== old.assign[i]).length,
          mod = fresh.mod.filter((x, i) => x !== old.mod[i]).length;
        $(root, "#ring-moved").textContent = moved;
        $(root, "#ring-moved-mod").textContent = mod;
      } else {
        $(root, "#ring-moved").textContent = "0";
        $(root, "#ring-moved-mod").textContent = "0";
      }
      $(root, "#ring-nodes").textContent = nodes.length;
      $(root, "#ring-add").disabled = nodes.length >= 12;
      $(root, "#ring-remove").disabled = nodes.length <= 1;
      draw(fresh);
    }
    $(root, "#ring-add").onclick = () => {
      let old = state(nodes);
      nodes.push(next++);
      update(old);
    };
    $(root, "#ring-remove").onclick = () => {
      let old = state(nodes);
      nodes.pop();
      update(old);
    };
    ["#ring-keys", "#ring-vnodes", "#ring-seed"].forEach(
      (s) => ($(root, s).onchange = () => update()),
    );
    update();
  },
};
const tokenizer = {
  id: "tokenizer",
  name: "Tokenizer lab",
  desc: "Train a tiny byte-pair tokenizer and inspect its tokens.",
  category: "Labs",
  icon: "▥",
  render(root) {
    root.innerHTML = `<div class="stack"><p>Start with UTF-8 bytes, then repeatedly merge the most common adjacent pair. This toy trainer is deterministic and helps show how tokenization works.</p><div class="field"><label for="tok-input">Training text</label><textarea id="tok-input">low lower lowest low lower</textarea></div><div class="grid-three"><div class="field"><label for="tok-merges">Number of merges</label><input id="tok-merges" type="number" min="0" max="100" value="10"></div><div class="field"><label for="tok-test">Text to tokenize</label><input id="tok-test" value="lower lowest"></div><div class="field"><label for="tok-seed">Tie-break seed</label><input id="tok-seed" value="oply"></div></div><div><button id="tok-run" class="button primary">Train &amp; tokenize</button></div><div class="metric"><span>Tokens compared with characters</span><strong id="tok-count">—</strong></div><div><div class="output-head"><h2 class="sub">Learned merges &amp; tokens</h2>${copyButton("tok-output")}</div><div id="tok-output" class="result-box"></div></div></div>`;
    function run() {
      let train = $(root, "#tok-input").value.slice(0, 30000),
        num = clamp(
          Math.floor(Number($(root, "#tok-merges").value) || 0),
          0,
          100,
        ),
        toBytes = (s) =>
          [...new TextEncoder().encode(s)].map((x) => String.fromCharCode(x)),
        tokens = toBytes(train),
        merges = [];
      function merge(seq, a, b) {
        let out = [];
        for (let i = 0; i < seq.length; i++)
          if (i + 1 < seq.length && seq[i] === a && seq[i + 1] === b) {
            out.push(a + b);
            i++;
          } else out.push(seq[i]);
        return out;
      }
      for (let i = 0; i < num && tokens.length > 1; i++) {
        let counts = new Map();
        for (let j = 0; j < tokens.length - 1; j++) {
          let key = JSON.stringify([tokens[j], tokens[j + 1]]);
          counts.set(key, (counts.get(key) || 0) + 1);
        }
        let ranked = [...counts.entries()].sort(
          (a, b) =>
            b[1] - a[1] ||
            hash32($(root, "#tok-seed").value + a[0]) -
              hash32($(root, "#tok-seed").value + b[0]) ||
            a[0].localeCompare(b[0]),
        );
        if (!ranked.length || ranked[0][1] < 2) break;
        let [a, b] = JSON.parse(ranked[0][0]);
        merges.push([a, b, ranked[0][1]]);
        tokens = merge(tokens, a, b);
      }
      let test = $(root, "#tok-test").value,
        parts = toBytes(test);
      for (let [a, b] of merges) parts = merge(parts, a, b);
      let show = (s) => {
        let str = new TextDecoder().decode(
          Uint8Array.from([...s].map((c) => c.charCodeAt(0))),
        );
        return str.replace(/\n/g, "↵").replace(/ /g, "␠") || "∅";
      };
      $(root, "#tok-count").textContent =
        `${parts.length} tokens / ${[...test].length} characters`;
      $(root, "#tok-output").innerHTML =
        `<p><strong>Tokens:</strong> ${parts.length ? parts.map((s) => `<code>[${esc(show(s))}]</code>`).join(" ") : "None"}</p><p><strong>Merges:</strong> ${merges.length ? merges.map(([a, b, n]) => `<code>${esc(show(a))} + ${esc(show(b))}</code> (${n})`).join(" · ") : "No repeated pairs found."}</p>`;
    }
    $(root, "#tok-run").onclick = run;
    run();
  },
};
export const labTools = [lb, lru, ring, tokenizer];

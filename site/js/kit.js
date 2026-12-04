// The component kit page (#/kit): every building block a tool can use, shown
// in one place. It is only fetched when someone opens that page.
export const KIT_HTML = `
<article class="tool-page is-narrow view">
  <nav class="crumbs" aria-label="Breadcrumb">
    <a class="back-link" href="#/">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      All tools
    </a>
  </nav>
  <header class="tool-header">
    <span class="tile tile--xl tile--ghost" aria-hidden="true">kit</span>
    <div>
      <h1 tabindex="-1">Component kit</h1>
      <p>Every building block a tool can use, in both themes. Copy the markup; the styles come with it.</p>
    </div>
  </header>

  <div class="kit">
    <section class="kit-block">
      <h2>Tiles</h2>
      <div class="kit-row">
        <span class="tile" data-cat="text" aria-hidden="true">aA</span>
        <span class="tile" data-cat="developer" data-len="2" aria-hidden="true">{}</span>
        <span class="tile" data-cat="privacy" data-len="3" aria-hidden="true">***</span>
        <span class="tile" data-cat="images" data-len="3" aria-hidden="true">rgb</span>
        <span class="tile" data-cat="pdf" data-len="3" aria-hidden="true">a+b</span>
        <span class="tile" data-cat="converters" aria-hidden="true">0x</span>
        <span class="tile" data-cat="labs" data-len="3" aria-hidden="true">tok</span>
        <span class="tile tile--ghost" data-len="3" aria-hidden="true">dns</span>
      </div>
      <p class="hint">One colour per category, the same in light and dark. The glyph is always dark ink on the tile, 6.8:1 or better.</p>
    </section>

    <section class="kit-block">
      <h2>Buttons</h2>
      <div class="kit-row">
        <button class="button primary" type="button">Format JSON</button>
        <button class="button" type="button">Minify</button>
        <button class="button quiet" type="button">Clear</button>
        <button class="button danger" type="button">Delete note</button>
        <button class="button" type="button" disabled>Disabled</button>
        <button class="button small" type="button">Copy</button>
        <button class="button small" type="button" aria-pressed="true">Wrap lines</button>
      </div>
    </section>

    <section class="kit-block">
      <h2>Inputs</h2>
      <div class="grid-two">
        <div class="field"><label for="kit-text">Text input</label><input id="kit-text" type="text" placeholder="A title to slugify"></div>
        <div class="field"><label for="kit-select">Select</label><select id="kit-select"><option>Kilometres</option><option>Miles</option></select></div>
      </div>
      <div class="field"><label for="kit-area">Textarea</label><textarea id="kit-area" placeholder="Paste text here"></textarea></div>
    </section>

    <section class="kit-block">
      <h2>File drop zone</h2>
      <div class="field">
        <label for="kit-file">Drop an image here, or choose one</label>
        <input id="kit-file" type="file" accept="image/*">
        <span class="hint">The file is read on this device. It is never uploaded.</span>
      </div>
    </section>

    <section class="kit-block">
      <h2>Toggles, checkboxes and sliders</h2>
      <div class="checks">
        <label class="toggle"><input type="checkbox" checked><span>Sort keys</span></label>
        <label class="toggle"><input type="checkbox"><span>URL-safe</span></label>
        <label class="check"><input type="checkbox" checked> Numbers</label>
        <label class="check"><input type="checkbox"> Symbols</label>
        <label class="check"><input type="radio" name="kit-radio" checked> Spaces</label>
        <label class="check"><input type="radio" name="kit-radio"> Tabs</label>
      </div>
      <div class="field"><label for="kit-range">Password length</label><input id="kit-range" type="range" min="4" max="128" value="20"></div>
      <div class="bar" role="img" aria-label="Strength: good"><span style="width:64%"></span></div>
    </section>

    <section class="kit-block">
      <h2>Tabs</h2>
      <div class="tabs" role="tablist" aria-label="Example tabs">
        <button role="tab" type="button" id="kit-tab-1" aria-controls="kit-panel-1" aria-selected="true">Encode</button>
        <button role="tab" type="button" id="kit-tab-2" aria-controls="kit-panel-2" aria-selected="false" tabindex="-1">Decode</button>
        <button role="tab" type="button" id="kit-tab-3" aria-controls="kit-panel-3" aria-selected="false" tabindex="-1">Inspect</button>
      </div>
      <div role="tabpanel" id="kit-panel-1" aria-labelledby="kit-tab-1" tabindex="0"><p class="hint">Turn text into its encoded form.</p></div>
      <div role="tabpanel" id="kit-panel-2" aria-labelledby="kit-tab-2" tabindex="0" hidden><p class="hint">Turn encoded text back into something readable.</p></div>
      <div role="tabpanel" id="kit-panel-3" aria-labelledby="kit-tab-3" tabindex="0" hidden><p class="hint">Break the value into its parts.</p></div>
    </section>

    <section class="kit-block">
      <h2>States</h2>
      <p class="status" data-state="ok">Valid JSON</p>
      <p class="status" data-state="error">Unexpected token } at line 3, column 14</p>
      <p class="status" data-state="busy">Reading the image…</p>
      <div class="empty-state"><strong>Nothing to compare yet</strong><span>Paste text into both sides to see what changed.</span></div>
      <div class="notice warning">This file is larger than 50 MB. It will still work, but it may take a while.</div>
      <div class="stack" aria-hidden="true"><div class="skeleton" style="width:72%"></div><div class="skeleton" style="width:48%"></div></div>
      <div class="kit-row"><button class="button" type="button" data-toast="Copied">Show a toast</button></div>
    </section>

    <section class="kit-block">
      <h2>Code and output</h2>
      <div class="output-head">
        <strong>Result</strong>
        <span class="button-group">
          <button class="button small" type="button" data-wrap="kit-code" aria-pressed="false">Wrap lines</button>
          <button class="button small" type="button" data-copy="kit-code">Copy</button>
        </span>
      </div>
      <pre class="code" id="kit-code" tabindex="0">{
  "name": "oply",
  "promise": "Everything on this page runs on your own device, so nothing you type or open is ever sent anywhere else.",
  "tools": 51
}</pre>
    </section>
  </div>
</article>
`;

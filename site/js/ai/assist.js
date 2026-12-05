import { onChange } from './store.js';
import { ask, status } from './index.js';
export function attachAssist(id, panel) {
  if (!['regex', 'cron', 'json', 'diff'].includes(id)) return () => {};
  let block, controller, detach;
  const field = (selector) => panel.querySelector(selector);
  const clean = (text) => text.trim().replace(/^```[^\n]*\n?/, '').replace(/\n?```\s*$/, '').trim();
  function render() {
    controller?.abort(); detach?.(); block?.remove(); block = null; const state = status(); if (!state.connected) return;
    block = document.createElement('section'); block.className = 'ai-assist stack';
    const controls = id === 'regex' ? '<button type="button" class="button" data-act="explain">Explain pattern</button><div class="field"><label for="ai-description">Generate from description</label><input id="ai-description" type="text"></div><button type="button" class="button" data-act="generate">Generate from description</button>' : id === 'cron' ? '<div class="field"><label for="ai-description">Describe the schedule</label><input id="ai-description" placeholder="every weekday at 9:30"></div><button type="button" class="button" data-act="generate">From plain English</button>' : id === 'json' ? '<button type="button" class="button" data-act="fix">Fix invalid JSON</button>' : '<button type="button" class="button" data-act="explain">Explain the changes</button>';
    block.innerHTML = `<h2>AI assist</h2><p data-label></p>${controls}<button type="button" class="button" data-cancel hidden>Cancel</button><div class="result-box" data-result role="status" aria-live="polite" hidden></div>`;
    block.querySelector('[data-label]').textContent = `Sends this text to your AI: ${state.providerLabel} (${state.model})`; panel.append(block);
    const result = block.querySelector('[data-result]'), cancel = block.querySelector('[data-cancel]');
    function validate() { if (id !== 'json') return; try { JSON.parse(field('#json-input').value); block.querySelector('[data-act]').disabled = true; } catch (e) { block.querySelector('[data-act]').disabled = false; } }
    if (id === 'json') { field('#json-input').addEventListener('input', validate); detach = () => field('#json-input')?.removeEventListener('input', validate); validate(); }
    cancel.onclick = () => controller?.abort();
    block.querySelectorAll('[data-act]').forEach((button) => button.onclick = async () => {
      const action = button.dataset.act; let prompt;
      if (id === 'regex') prompt = action === 'explain' ? `Explain this regex pattern: ${field('#regex-pattern').value}\nFlags: ${field('#regex-flags').value}` : `Return only a regex pattern for: ${block.querySelector('#ai-description').value}`;
      if (id === 'cron') prompt = `Return only a five-field cron expression for: ${block.querySelector('#ai-description').value}`;
      if (id === 'json') prompt = `Fix this JSON. Return only valid JSON:\n${field('#json-input').value}`;
      if (id === 'diff') prompt = `Explain the changes between these texts.\nOriginal:\n${field('#diff-a').value}\nChanged:\n${field('#diff-b').value}`;
      controller = new AbortController(); cancel.hidden = false; result.hidden = false; result.innerHTML = '<span class="spinner" aria-hidden="true"></span> Thinking…'; button.disabled = true;
      try { const reply = await ask(prompt, { signal: controller.signal }); if ((id === 'regex' && action === 'generate') || id === 'cron' || id === 'json') { const target = field(id === 'regex' ? '#regex-pattern' : id === 'cron' ? '#cron-input' : '#json-input'); target.value = clean(reply); target.dispatchEvent(new Event('input', { bubbles: true })); result.textContent = 'Updated.'; } else result.textContent = reply; } catch (e) { result.textContent = e.name === 'AbortError' ? 'Cancelled.' : e.message; } finally { cancel.hidden = true; button.disabled = false; validate(); }
    });
  }
  const off = onChange(render); render(); return () => { off(); controller?.abort(); detach?.(); block?.remove(); };
}

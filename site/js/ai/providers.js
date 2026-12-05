// Provider adapters make requests only when explicitly called.
async function request(url, options = {}) {
  let response;
  // No redirects (a redirect could carry x-api-key to another host), no cookies, no referrer, no cache.
  try { response = await fetch(url, { redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...options }); } catch (error) { if (error.name === 'AbortError') throw error; throw new Error('Could not reach the provider.'); }
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}.`);
  return response.json();
}
const json = (body) => ({ 'Content-Type': 'application/json', ...body });
const bearer = (key) => ({ Authorization: `Bearer ${key}` });
const anthropic = (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });
function compatible(label, origin, extra = {}) {
  return { label, origin, hint: 'Enter a model ID',
    async models({ key, signal }) { const data = await request(origin + '/models', { headers: { ...bearer(key), ...extra }, signal }); return data.data.map((x) => x.id); },
    async chat({ key, model, prompt, system, signal }) { const data = await request(origin + '/chat/completions', { method: 'POST', headers: json({ ...bearer(key), ...extra }), body: JSON.stringify({ model, messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }] }), signal }); return data.choices[0].message.content; },
  };
}
async function ollama(path, options) {
  try { return await request('http://localhost:11434' + path, options); }
  catch (error) { if (error.name === 'AbortError' || /HTTP/.test(error.message)) throw error; return request('http://127.0.0.1:11434' + path, options); }
}
export const providers = {
  openrouter: compatible('OpenRouter', 'https://openrouter.ai/api/v1', { 'HTTP-Referer': 'https://oply.dev', 'X-Title': 'Oply' }),
  anthropic: { label: 'Anthropic', origin: 'https://api.anthropic.com', hint: 'Enter a model ID',
    async models({ key, signal }) { return (await request(this.origin + '/v1/models', { headers: anthropic(key), signal })).data.map((x) => x.id); },
    async chat({ key, model, prompt, system, signal }) { const data = await request(this.origin + '/v1/messages', { method: 'POST', headers: json(anthropic(key)), body: JSON.stringify({ model, max_tokens: 2048, ...(system ? { system } : {}), messages: [{ role: 'user', content: prompt }] }), signal }); return data.content.filter((x) => x.type === 'text').map((x) => x.text).join(''); } },
  openai: compatible('OpenAI', 'https://api.openai.com/v1'),
  xai: compatible('xAI', 'https://api.x.ai/v1'),
  gemini: { label: 'Google Gemini', origin: 'https://generativelanguage.googleapis.com', hint: 'Enter a model ID',
    async models({ key, signal }) { const data = await request(this.origin + '/v1beta/models', { headers: { 'x-goog-api-key': key }, signal }); return data.models.filter((x) => x.supportedGenerationMethods?.includes('generateContent')).map((x) => x.name.replace(/^models\//, '')); },
    async chat({ key, model, prompt, system, signal }) { const data = await request(this.origin + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', { method: 'POST', headers: json({ 'x-goog-api-key': key }), body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: [{ role: 'user', parts: [{ text: prompt }] }] }), signal }); return data.candidates[0].content.parts.map((x) => x.text || '').join(''); } },
  ollama: { label: 'Ollama', origin: 'http://localhost:11434', hint: 'Enter a local model',
    async models({ signal }) { return (await ollama('/api/tags', { signal })).models.map((x) => x.name); },
    async chat({ model, prompt, system, signal }) { return (await ollama('/api/chat', { method: 'POST', headers: json({}), body: JSON.stringify({ model, messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }], stream: false }), signal })).message.content; } },
  bridge: { label: 'Use my subscription', origin: 'http://127.0.0.1:47821', hint: 'Enter a CLI provider',
    async pair(code, signal) { return (await request(this.origin + '/v1/pair', { method: 'POST', headers: json({}), body: JSON.stringify({ code }), signal })).token; },
    async health(signal) { return request(this.origin + '/v1/health', { signal }); },
    async unpair(key) { return request(this.origin + '/v1/unpair', { method: 'POST', headers: json(bearer(key)), body: '{}' }); },
    async models({ key, signal }) { return (await request(this.origin + '/v1/providers', { headers: bearer(key), signal })).providers.map((x) => x.id); },
    async chat({ key, model, prompt, system, signal }) { return (await request(this.origin + '/v1/ask', { method: 'POST', headers: json(bearer(key)), body: JSON.stringify({ provider: model, prompt, system }), signal })).text; } },
};

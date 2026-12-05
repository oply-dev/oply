import { get } from './store.js';
import { providers } from './providers.js';
import { openPanel } from './panel.js';
export function status() { const state = get(); const provider = state && providers[state.provider]; return { connected: !!(provider && state.model), provider: state?.provider || null, providerLabel: provider?.label || null, model: state?.model || '' }; }
export function connected() { return status().connected; }
export async function ask(prompt, { system, signal } = {}) { const state = get(); if (!connected()) throw new Error('No AI connected. Open Connect your AI first.'); return providers[state.provider].chat({ key: state.token || state.key, model: state.model, prompt, system, signal }); }
window.oply = Object.assign(window.oply || {}, { ai: Object.freeze({ ask, status, connected, open: openPanel }) });

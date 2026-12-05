const name = 'oply-ai';
const listeners = new Set();
function read(storage) { try { return JSON.parse(storage.getItem(name)); } catch (e) { return null; } }
export function get() { return read(sessionStorage) || read(localStorage); }
export function remembered() { return !!read(localStorage); }
export function save(state, { remember = false } = {}) { const target = remember ? localStorage : sessionStorage; const other = remember ? sessionStorage : localStorage; target.setItem(name, JSON.stringify(state)); other.removeItem(name); listeners.forEach((fn) => fn()); }
export function forget() { sessionStorage.removeItem(name); localStorage.removeItem(name); sessionStorage.removeItem('oply-ai-pkce'); listeners.forEach((fn) => fn()); }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

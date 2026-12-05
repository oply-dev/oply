import { save } from './store.js';
const entry = 'oply-ai-pkce';
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function signIn() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  sessionStorage.setItem(entry, JSON.stringify({ verifier, state }));
  location.assign(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(location.origin + '/')}&code_challenge=${challenge}&code_challenge_method=S256&state=${state}`);
}
export async function handleCallback() {
  const params = new URLSearchParams(location.search); if (!params.has('code')) return false;
  // Act only when this tab started an OpenRouter sign-in; leave unrelated ?code= URLs alone.
  let saved; try { saved = JSON.parse(sessionStorage.getItem(entry)); } catch (e) {}
  if (!saved?.verifier) return false;
  if (!params.get('state') || saved.state !== params.get('state')) { sessionStorage.removeItem(entry); history.replaceState(null, '', location.pathname + location.hash); return false; }
  history.replaceState(null, '', location.pathname + '#/ai');
  sessionStorage.removeItem(entry);
  const response = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: params.get('code'), code_verifier: saved.verifier, code_challenge_method: 'S256' }) });
  if (!response.ok) throw new Error(`OpenRouter returned HTTP ${response.status}.`);
  const data = await response.json(); save({ provider: 'openrouter', key: data.key }); return true;
}

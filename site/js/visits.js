// Anonymous visit counting.
//
// What is sent: one small same-origin POST to /_v with the page name (the home
// page or a tool id from the catalogue), whether this is the first page of a
// visit or a later one, and, on the first page only, the host name of the site
// that linked here. Nothing else: no cookie, no stored ID, no IP address, no
// fingerprint, no third-party request. The server adds the visitor's country
// and writes one counter row; see worker/visits.mjs.
//
// It only runs on https://oply.dev, where that endpoint exists. It stays quiet
// on localhost, on oply.surge.sh and in offline copies, when the browser asks
// not to be tracked (Do Not Track or Global Privacy Control), and when a name
// is not in the catalogue.
import { TOOLS } from "./tools.js";

export const ENDPOINT = "/_v";
export const COUNTED_HOSTS = ["oply.dev"];

const IDS = new Set(TOOLS.map((tool) => tool.id));

// "#/" -> "home", "#/tool/json" -> "json", anything else -> null (not counted).
export function routeName(hash) {
  if (hash === "" || hash === "#" || /^#\/?(?:[?].*)?$/.test(hash)) return "home";
  const match = hash.match(/^#\/tool\/([^/?]+)/);
  if (!match) return null;
  let id = "";
  try {
    id = decodeURIComponent(match[1]);
  } catch (e) {
    return null;
  }
  return IDS.has(id) ? id : null;
}

export function optedOut(nav = navigator, win = window) {
  return (
    nav.doNotTrack === "1" ||
    win.doNotTrack === "1" ||
    nav.msDoNotTrack === "1" ||
    nav.globalPrivacyControl === true
  );
}

// The referring site's host name only, never a path or query, never our own.
export function referrerHost(referrer, ownHost) {
  try {
    const url = new URL(referrer);
    if (!/^https?:$/.test(url.protocol)) return "";
    const host = url.hostname.toLowerCase();
    if (host === ownHost || host.endsWith("." + ownHost) || host.length > 100) return "";
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || !/[a-z]/.test(host.slice(host.lastIndexOf(".") + 1))) return "";
    return host;
  } catch (e) {
    return "";
  }
}

let lastSent = null;
let first = true;

export function track(hash) {
  try {
    if (!COUNTED_HOSTS.includes(location.hostname) || optedOut()) return;
    const name = routeName(hash);
    if (!name) {
      lastSent = null;
      return;
    }
    if (name === lastSent) return;
    lastSent = name;
    // A visit starts when the browser navigates here. A reload or back button is a view, not a new visit.
    const starts = first && (performance.getEntriesByType?.("navigation")[0]?.type || "navigate") === "navigate";
    const body = { r: name, k: starts ? "load" : "view" };
    if (starts) body.ref = referrerHost(document.referrer, location.hostname);
    first = false;
    navigator.sendBeacon(ENDPOINT, JSON.stringify(body));
  } catch (e) {
    // Counting must never get in the way of a tool.
  }
}

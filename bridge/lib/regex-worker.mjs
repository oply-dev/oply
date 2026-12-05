import { parentPort, workerData } from 'node:worker_threads';
try {
  const { pattern, flags, text, replacement } = workerData;
  const re = new RegExp(pattern, flags);
  const matches = [];
  let m;
  while ((m = re.exec(text)) && matches.length < 1000) {
    matches.push({ match: m[0], index: m.index, groups: m.groups || m.slice(1) });
    if (!re.global && !re.sticky) break;
    if (!m[0]) re.lastIndex++;
  }
  const result = { matches };
  if (replacement !== undefined)
    result.replacement = text.replace(new RegExp(pattern, flags), replacement);
  parentPort.postMessage(JSON.stringify(result, null, 2));
} catch (e) {
  parentPort.postMessage(`Error: ${e.message}`);
}

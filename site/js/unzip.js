// ZIPs and gzip streams are unpacked locally with a shared output budget.
export async function inflate(bytes, format, budget) {
  if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot unpack compressed files.");
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    budget.left -= value.length;
    if (budget.left < 0) { await reader.cancel(); throw new Error(budget.error || "The unpacked reports are larger than 20 MB in total."); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// Read the entries of a ZIP file (stored or deflate). Returns [{ name, bytes }].
export async function unzip(bytes, budget, options) {
  try { return await readZip(bytes, budget, options); } catch (err) { if (err instanceof RangeError) throw new Error("This ZIP file is damaged or incomplete."); throw err; }
}
async function readZip(bytes, budget, { maxEntries, maxSize, include }) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This ZIP file is damaged or incomplete.");
  const count = dv.getUint16(eocd + 10, true);
  if (count > maxEntries) throw new Error(`This ZIP has ${count} files; the limit is ${maxEntries}.`);
  let p = dv.getUint32(eocd + 16, true);
  if (p === 0xffffffff) throw new Error("ZIP64 archives are not supported.");
  const files = [];
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("This ZIP file is damaged.");
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/") || /(^|\/)__MACOSX\//.test(name) || /(^|\/)\._/.test(name)) continue;
    if (include && !include(name)) continue;
    if (flags & 1) throw new Error("This ZIP file is password-protected.");
    if (csize === 0xffffffff || usize > maxSize) throw new Error("A file in this ZIP is too large.");
    if (local + 30 > bytes.length || dv.getUint32(local, true) !== 0x04034b50) throw new Error("This ZIP file is damaged.");
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    if (start + csize > bytes.length) throw new Error("This ZIP file is damaged or incomplete.");
    const data = bytes.subarray(start, start + csize);
    if (method === 0) {
      budget.left -= data.length;
      if (budget.left < 0) throw new Error(budget.error || "The unpacked reports are larger than 20 MB in total.");
      files.push({ name, bytes: data });
    } else if (method === 8) files.push({ name, bytes: await inflate(data, "deflate-raw", budget) });
    else throw new Error(`This ZIP uses a compression method (${method}) that browsers cannot unpack.`);
  }
  return files;
}

import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const [pkg, version, filename] = process.argv.slice(2);
if (!pkg || !version || !filename) throw new Error('package version wheel-filename required');
const json = await (await fetch(`https://pypi.org/pypi/${pkg}/${version}/json`)).json();
const item = json.urls.find((x) => x.filename === filename);
if (!item) throw new Error('Wheel not found');
const parts = [];
const chunk = 1024 * 1024;
await mkdir(`.runtime/wheels/${filename}.parts`, { recursive: true });
let next = 0,
  done = 0;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (next < item.size) {
      const start = next;
      next += chunk;
      const end = Math.min(start + chunk, item.size) - 1;
      const index = start / chunk;
      const path = `.runtime/wheels/${filename}.parts/${index}`;
      try {
        const cached = await readFile(path);
        if (cached.length === end - start + 1) {
          parts[index] = cached;
          done++;
          continue;
        }
      } catch {}
      for (let attempt = 0; attempt < 6; attempt++)
        try {
          const r = await fetch(item.url, {
            headers: { Range: `bytes=${start}-${end}` },
            signal: AbortSignal.timeout(20000),
          });
          if (r.status !== 206) throw new Error(`Expected partial response, received ${r.status}`);
          const bytes = new Uint8Array(await r.arrayBuffer());
          if (bytes.length !== end - start + 1) throw new Error('Partial length mismatch');
          parts[index] = bytes;
          await writeFile(path, bytes);
          done++;
          if (done % 10 === 0)
            console.log(`${filename}: ${Math.round((done / Math.ceil(item.size / chunk)) * 100)}%`);
          break;
        } catch (e) {
          if (attempt === 5) throw e;
        }
    }
  }),
);
const content = Buffer.concat(parts);
if (createHash('sha256').update(content).digest('hex') !== item.digests.sha256)
  throw new Error('SHA256 mismatch');
await mkdir('.runtime/wheels', { recursive: true });
await writeFile(`.runtime/wheels/${filename}`, content);
console.log('SHA256 verified');

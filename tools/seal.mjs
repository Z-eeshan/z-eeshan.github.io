// Re-seals the career section. Run after editing any job in index.html:
//   node tools/seal.mjs
// Keep data-f elements free of nested tags; the hash must match assets/chain.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const file = new URL('../index.html', import.meta.url);
let html = readFileSync(file, 'utf8');
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

const records = html.match(/<article class="rec"[\s\S]*?<\/article>/g).reverse();
let prev = '0'.repeat(64);
for (const rec of records) {
  const text = [...rec.matchAll(/<(\w+)[^>]*\sdata-f>([\s\S]*?)<\/\1>/g)]
    .map((m) => decode(m[2]).replace(/\s+/g, ' ').trim()).join('\n');
  prev = createHash('sha256').update(prev + '\n' + text).digest('hex');
  html = html.replace(rec, () => rec
    .replace(/data-hash="[^"]*"/, `data-hash="${prev}"`)
    .replace(/<code>[^<]*<\/code>/, `<code>${prev.slice(0, 16)}</code>`));
}
writeFileSync(file, html);
console.log(`Sealed ${records.length} records. Head: ${prev.slice(0, 16)}`);

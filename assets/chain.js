// Tamper-evident CV. Records are listed newest first; each hash covers the
// record's own text plus the hash of the older record beneath it.
// The published hashes live in data-hash and are written by tools/seal.mjs.
const chain = document.querySelector('.chain');
const recs = [...chain.querySelectorAll('.rec')].reverse(); // oldest first
const fields = [...chain.querySelectorAll('[data-f]')];
const original = fields.map((f) => f.textContent);
const $ = (id) => document.getElementById(id);
const [status, forge, edit, restore] = ['status', 'forge', 'edit', 'restore'].map($);

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const sha256 = async (s) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

let run = 0;
async function verify() {
  const mine = ++run;
  const hashes = [];
  let prev = '0'.repeat(64);
  for (const rec of recs) {
    const text = [...rec.querySelectorAll('[data-f]')].map((f) => clean(f.textContent)).join('\n');
    prev = await sha256(prev + '\n' + text);
    hashes.push(prev);
  }
  if (mine !== run) return; // a newer edit is already being checked

  const first = recs.findIndex((r, i) => hashes[i] !== r.dataset.hash);
  recs.forEach((rec, i) => {
    const bad = hashes[i] !== rec.dataset.hash;
    rec.style.setProperty('--d', first < 0 ? '0s' : `${Math.max(0, i - first) * 0.12}s`);
    rec.classList.toggle('bad', bad);
    rec.querySelector('.seal-state').textContent = bad ? 'Broken' : 'Sealed';
    rec.querySelector('code').textContent = hashes[i].slice(0, 16);
  });
  const broken = first < 0 ? 0 : recs.length - first;
  status.classList.toggle('bad', broken > 0);
  status.textContent = broken
    ? `${broken} of ${recs.length} seals broken. The tampering starts at ${recs[first].dataset.org}.`
    : `All ${recs.length} seals intact.`;
  restore.disabled = !fields.some((f, i) => f.textContent !== original[i]);
}

function setEditing(on) {
  edit.setAttribute('aria-pressed', on);
  edit.textContent = on ? 'Stop editing' : 'Edit it yourself';
  fields.forEach((f) => {
    if (!on) return f.removeAttribute('contenteditable');
    f.setAttribute('contenteditable', 'plaintext-only');
    if (f.contentEditable !== 'plaintext-only') f.setAttribute('contenteditable', 'true');
  });
}

if (globalThis.crypto?.subtle) {
  recs.forEach((r) => { r.dataset.org = r.querySelector('.org').textContent; });
  document.querySelector('.controls').hidden = false;
  forge.addEventListener('click', () => {
    recs.find((r) => r.dataset.org === 'Afiniti').querySelector('h3').textContent = 'Chief Everything Officer';
    verify();
  });
  edit.addEventListener('click', () => setEditing(edit.getAttribute('aria-pressed') !== 'true'));
  restore.addEventListener('click', () => {
    fields.forEach((f, i) => { f.textContent = original[i]; });
    setEditing(false);
    verify();
    edit.focus(); // restore is about to be disabled
  });
  chain.addEventListener('input', verify);
  verify();
}

// Records seal themselves the first time they scroll into view.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!calm && 'IntersectionObserver' in window) {
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      target.classList.remove('waiting');
      settle(target.querySelector('code'));
    }
  }, { rootMargin: '0px 0px -18% 0px' });
  recs.forEach((r) => { r.classList.add('waiting'); seen.observe(r); });
  addEventListener('beforeprint', () => recs.forEach((r) => r.classList.remove('waiting')));
}

// Random hex resolving, left to right, into the real hash.
function settle(code) {
  const final = code.textContent;
  let shown = final;
  let n = 0;
  const timer = setInterval(() => {
    if (code.textContent !== shown) return clearInterval(timer); // re-verified meanwhile
    n += 1;
    shown = final.slice(0, n) + [...final.slice(n)].map(() => (Math.random() * 16 | 0).toString(16)).join('');
    code.textContent = shown;
    if (n >= final.length) clearInterval(timer);
  }, 45);
}

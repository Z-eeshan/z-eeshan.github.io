// The toy firewall. Works without WebGL; the 3D scene is loaded on top.
const RULES = [
  ['SQL injection', /('|"|\b)\s*(or|and)\s+['"]?\w+['"]?\s*=\s*['"]?\w+|union\s+(all\s+)?select|;\s*drop\s+table|\bsleep\s*\(/i],
  ['cross-site scripting', /<\s*(script|iframe|svg|img|object)\b|javascript:|\bon(error|load|click|mouseover)\s*=/i],
  ['path traversal', /\.\.[\\/]|\/etc\/(passwd|shadow)/i],
  ['Log4Shell lookup', /\$\{\s*(jndi|lower|upper|env|::-)/i],
  ['command injection', /[;|&`]\s*(cat|curl|wget|bash|sh|nc|whoami|id)\b|\$\(/i],
  ['metadata server access', /169\.254\.169\.254|metadata\.google\.internal/i],
];

function inspect(raw) {
  let text = raw.replace(/\+/g, ' ');
  for (let i = 0; i < 3; i++) { // unwrap repeated URL encoding
    try {
      const next = decodeURIComponent(text);
      if (next === text) break;
      text = next;
    } catch { break; }
  }
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

const form = document.getElementById('request');
const input = document.getElementById('payload');
const verdict = document.getElementById('verdict');
let scene = null;
let sent = 0;

async function send() {
  const mine = ++sent;
  const rule = inspect(input.value);
  verdict.className = '';
  verdict.textContent = 'Inspecting…';
  await scene?.fire(Boolean(rule));
  if (mine !== sent) return;
  verdict.classList.toggle('blocked', Boolean(rule));
  verdict.textContent = rule
    ? `403. Blocked by the ${rule} rule.`
    : '200. Let through: no rule matched.';
}

form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
form.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
  input.value = b.dataset.p;
  send();
}));

import('./scene.js')
  .then((m) => { scene = m.start(document.getElementById('scene'), document.getElementById('motion')); })
  .catch((e) => console.info('3D scene unavailable, continuing without it.', e.message));

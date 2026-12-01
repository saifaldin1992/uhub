// Enforces docs/standards.md: small files, short lines, layer boundaries, and brand kept out of the code.
// Usage: node scripts/check-standards.js   (exit code 1 on any violation)
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MAX_LINES = 200;
const MAX_LINE_LEN = 160;
const SCOPES = ['app/public/js', 'app/public/css', 'app/public/brand', 'app/src', 'supabase/functions'];
const COLOR_ALLOWED = ['app/public/css/tokens.css', 'app/public/brand/theme.css'];
const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(/;
// layer -> layers it must never import from
const FORBIDDEN_IMPORTS = { core: ['data', 'shell', 'app', 'features'], data: ['shell', 'app', 'features'], shell: ['app', 'features'] };
// only js/data/ may talk to the backend service, so the service can be replaced by rewriting js/data/ alone
const BACKEND_IMPORT = /from '(\/vendor\/supabase\.js|.*data\/client\.js)'/;   // the backend client only; other vendor code (e.g. QR) is not backend

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const problems = [];
const report = (file, line, msg) => problems.push(`${file}${line ? `:${line}` : ''}  ${msg}`);

function checkFile(abs) {
  const rel = path.relative(ROOT, abs).split(path.sep).join('/');
  if (!/\.(js|ts|css)$/.test(rel)) return;
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  if (lines.length > MAX_LINES) report(rel, 0, `${lines.length} lines (max ${MAX_LINES}): split the file`);
  const isFrontend = rel.startsWith('app/public/');
  const layer = rel.match(/^app\/public\/js\/([^/]+)\//)?.[1];
  lines.forEach((text, i) => {
    const n = i + 1;
    if (text.length > MAX_LINE_LEN) report(rel, n, `line is ${text.length} chars (max ${MAX_LINE_LEN})`);
    if (isFrontend && !COLOR_ALLOWED.includes(rel) && COLOR.test(text) && !/\.svg/.test(text)) {
      report(rel, n, 'literal color: use a token from css/tokens.css or brand/theme.css');
    }
    if (isFrontend && rel.endsWith('.js') && /\buhub\b/i.test(text) && !/accounts\.uhub\.example|UHUB_CONFIG/.test(text)) {
      report(rel, n, 'brand name in code: read it from brand/brand.json');
    }
    const imp = text.match(/^import .* from '\.\.\/([^/]+)\//);
    if (layer && imp && (FORBIDDEN_IMPORTS[layer] || []).includes(imp[1])) {
      report(rel, n, `layer "${layer}" must not import from "${imp[1]}"`);
    }
    if (layer && layer !== 'data' && BACKEND_IMPORT.test(text)) {
      report(rel, n, 'backend access outside js/data/: add a function to js/data/ and call it');
    }
  });
}

SCOPES.flatMap((s) => walk(path.join(ROOT, s))).forEach(checkFile);

// every browser module must parse as an ES module (e.g. a name exported twice breaks the whole app at load time)
const { spawnSync } = require('child_process');
walk(path.join(ROOT, 'app/public/js')).filter((f) => f.endsWith('.js')).forEach((abs) => {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(abs) });
  if (r.status !== 0) report(path.relative(ROOT, abs), 0, `does not parse: ${String(r.stderr).split('\n').find((l) => /Error/.test(l)) || 'syntax error'}`);
});

// decision 10 (docs/separation.md): every table created in migrations/ is classified in migrations/tenancy.json, so an
// institution can always be separated: 'institution', 'via' (through a parent row), 'central' or 'mixed'
const tenancy = JSON.parse(fs.readFileSync(path.join(ROOT, 'migrations/tenancy.json'), 'utf8'));
const SCOPE_NAMES = ['institution', 'via', 'central', 'mixed'];
fs.readdirSync(path.join(ROOT, 'migrations')).filter((f) => f.endsWith('.sql')).forEach((f) => {
  const sql = fs.readFileSync(path.join(ROOT, 'migrations', f), 'utf8');
  for (const m of sql.matchAll(/create table (?:if not exists )?(?:public\.)?([a-z_]+)/gi)) {
    const t = tenancy[m[1].toLowerCase()];
    if (!t || !SCOPE_NAMES.includes(t.scope)) report(`migrations/${f}`, 0, `table "${m[1]}" is not classified in migrations/tenancy.json`);
  }
});

if (problems.length) {
  console.error(`Code standards: ${problems.length} problem(s)\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('Code standards: OK');

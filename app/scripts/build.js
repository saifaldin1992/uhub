// Builds the app for publishing into dist/ (served by the worker; see wrangler.toml). The source in public/ stays as it is:
// small files, one per screen. The build:
//  - bundles and minifies the JavaScript from js/main.js; each screen becomes its own small file, loaded when it is opened;
//  - joins the style sheets into one minified file (the brand's theme.css stays its own file, in brand/);
//  - names every built file after its content (main-XXXXXXXX.js), so browsers may keep it for a year: a new version has new names;
//  - writes source maps (.map, not linked from the files) to trace errors reported from the built files to the source;
//  - copies everything else (brand, images, the service worker, the start-up guard) unchanged.
// Usage: node scripts/build.js   (npm run build)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

const APP = path.resolve(__dirname, '..');
const SRC = path.join(APP, 'public');
const OUT = path.join(APP, 'dist');
const CSS = ['tokens', 'base', 'shell', 'components', 'cards', 'idcard', 'loading', 'credential'];

// the source imports the prebuilt libraries by their address (/vendor/...); the bundle takes them from public/vendor
const vendor = {
  name: 'vendor',
  setup(build) { build.onResolve({ filter: /^\/vendor\// }, (a) => ({ path: path.join(SRC, a.path) })); },
};

function copy(from, to) {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copy(a, b); } else fs.copyFileSync(a, b);
  }
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const dir of fs.readdirSync(SRC)) {
    if (dir === 'js' || dir === 'css') continue;
    const from = path.join(SRC, dir);
    if (fs.statSync(from).isDirectory()) { fs.mkdirSync(path.join(OUT, dir)); copy(from, path.join(OUT, dir)); }
    else fs.copyFileSync(from, path.join(OUT, dir));
  }
  fs.mkdirSync(path.join(OUT, 'js'));
  fs.copyFileSync(path.join(SRC, 'js', 'boot-guard.js'), path.join(OUT, 'js', 'boot-guard.js'));   // a plain script, not bundled

  const js = await esbuild.build({
    entryPoints: { main: path.join(SRC, 'js', 'main.js') }, bundle: true, splitting: true, format: 'esm', platform: 'browser',
    target: 'es2022', minify: true, outdir: path.join(OUT, 'js'), entryNames: '[name]-[hash]', chunkNames: 's/[hash]',
    plugins: [vendor], metafile: true, legalComments: 'none', absWorkingDir: APP,
    sourcemap: 'external',   // .map files beside the built ones: an error reported as s/XXXX.js:17:306 can be traced to its source file
  });
  const mainFile = Object.keys(js.metafile.outputs).find((f) => /\/main-[A-Z0-9]+\.js$/.test(f)).replace(/^dist\//, '');

  const css = (await esbuild.transform(CSS.map((n) => fs.readFileSync(path.join(SRC, 'css', `${n}.css`), 'utf8')).join('\n'),
    { loader: 'css', minify: true })).code;
  const cssFile = `css/app-${crypto.createHash('sha256').update(css).digest('hex').slice(0, 8).toUpperCase()}.css`;
  fs.mkdirSync(path.join(OUT, 'css'));
  fs.writeFileSync(path.join(OUT, cssFile), css);

  const indexPath = path.join(OUT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(/<link rel="stylesheet" href="\/css\/[a-z]+\.css">\n/g, '');
  html = html.replace('<link rel="stylesheet" href="/brand/theme.css">', `<link rel="stylesheet" href="/${cssFile}">\n<link rel="stylesheet" href="/brand/theme.css">`);
  html = html.replace('src="/js/main.js"', `src="/${mainFile}"`);
  if (!html.includes(mainFile) || !html.includes(cssFile)) throw new Error('index.html was not rewritten');
  fs.writeFileSync(indexPath, html);

  const files = Object.keys(js.metafile.outputs).filter((f) => f.endsWith('.js'));
  const size = (f) => fs.statSync(path.join(APP, f)).size;
  console.log(`built ${mainFile} (${Math.round(size(`dist/${mainFile}`) / 1024)} KB) + ${files.length - 1} files, ${cssFile} (${Math.round(css.length / 1024)} KB)`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });

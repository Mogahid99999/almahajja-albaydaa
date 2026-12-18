// Re-point an already-built static web export (admin.almahajja.app) to a new API URL
// WITHOUT rebuilding it, so exactly the deployed code keeps running.
//   node admin-web-repoint.mjs <siteDir> <oldUrl> <newUrl>
// Bundles are fingerprinted and cached for ever, so a changed file must get a NEW name:
// every .js containing the old URL is written as <name>.r<tag>.js with the URL replaced; any
// .js referencing a renamed file is renamed the same way (repeated until nothing changes);
// .html files (served no-cache) are edited in place. Old files stay, so open tabs keep working.
import fs from 'node:fs';
import path from 'node:path';

const [dir, oldUrl, newUrl] = process.argv.slice(2);
if (!dir || !oldUrl || !newUrl) { console.error('usage: admin-web-repoint.mjs <siteDir> <oldUrl> <newUrl>'); process.exit(2); }
const tag = 'r' + Date.now().toString(36);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(dir);
const js = files.filter((f) => f.endsWith('.js') && !/\.r[a-z0-9]+\.js$/.test(f));
const html = files.filter((f) => f.endsWith('.html'));
const read = (f) => fs.readFileSync(f, 'utf8');
const content = new Map(js.map((f) => [f, read(f)]));
const rename = new Map(); // old basename -> new basename
const marked = new Set(js.filter((f) => content.get(f).includes(oldUrl)));
let grew = true;
while (grew) {
  grew = false;
  for (const f of marked) if (!rename.has(path.basename(f))) rename.set(path.basename(f), path.basename(f).replace(/\.js$/, `.${tag}.js`));
  for (const f of js) {
    if (marked.has(f)) continue;
    const c = content.get(f);
    if ([...rename.keys()].some((b) => c.includes(b))) { marked.add(f); grew = true; }
  }
}
const fix = (c) => {
  let s = c.split(oldUrl).join(newUrl);
  for (const [a, b] of rename) s = s.split(a).join(b);
  return s;
};
for (const f of marked) fs.writeFileSync(path.join(path.dirname(f), rename.get(path.basename(f))), fix(content.get(f)));
let htmlChanged = 0;
for (const f of html) { const c = read(f); const n = fix(c); if (n !== c) { fs.writeFileSync(f, n); htmlChanged++; } }
const left = walk(dir).filter((f) => (f.endsWith('.html') || /\.r[a-z0-9]+\.js$/.test(f)) && read(f).includes(oldUrl));
console.log(`js renamed: ${marked.size}, html edited: ${htmlChanged}, files still holding the old URL among served ones: ${left.length}`);
process.exit(left.length || !marked.size ? 1 : 0);

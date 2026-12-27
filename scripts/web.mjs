import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const read = (p) => readFileSync(p, 'utf8');
const renderer = read('src/renderer/index.html');
const meter = renderer.slice(renderer.indexOf('<div id="pech"'), renderer.indexOf('<div id="live"'));
const css =
  read('src/renderer/style.css').replace(
    /url\('\.\.\/\.\.\/(.*?)'\)/g,
    (_, file) => 'url(data:font/woff2;base64,' + readFileSync(file).toString('base64') + ')',
  ) + read('web/web.css');
const buildResult = await build({
  entryPoints: ['web/play.js'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  write: false,
  minify: true,
  legalComments: 'inline',
});
const html = read('web/index.html')
  .replace('<!-- METER -->', () => meter)
  .replace('/* STYLES */', () => css)
  .replace('/* GAME */', () => buildResult.outputFiles[0].text);
const licenses = ['three/LICENSE', '@fontsource-variable/outfit/LICENSE', '@fontsource/fraunces/LICENSE'].map(
  (p) => read('node_modules/' + p),
);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html + '\n<!--\n' + licenses.join('\n').replaceAll('--', '- -') + '\n-->\n');

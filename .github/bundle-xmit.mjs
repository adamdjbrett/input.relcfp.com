// Xmit upload only. Warm HTTP/3 navigation in WebKit can commit empty
// documents on short compressed responses (relcfp Actions run 50447660504).
// Deliver the current theme and SVG icon in the initial HTML. Remove this
// build step once unbundled pages work on that connection.
import { createHash } from 'node:crypto';
import { brotliCompressSync, constants } from 'node:zlib';
import { readFileSync, writeFileSync, globSync } from 'node:fs';

const css = readFileSync('_site/css/style.css', 'utf8').replace(/^\uFEFF/, '');
const js = readFileSync('_site/js/scripts.js', 'utf8');
const icon = readFileSync('_site/favicon.svg').toString('base64');
if (/<\/style/i.test(css) || /<\/script/i.test(js)) {
  throw new Error('Theme assets cannot be safely included in HTML');
}
const stylesheet = /<link rel="stylesheet" href="\/css\/style\.css(?:\?[^"]*)?">/;
const script = /<script src="\/js\/scripts\.js(?:\?[^"]*)?"><\/script>/;
const favicon = '<link rel="icon" href="/favicon.svg" type="image/svg+xml">';
let count = 0;
for (const path of globSync('_site/**/*.html')) {
  const html = readFileSync(path, 'utf8');
  if (!html.includes('href="/css/style.css')) continue;
  if (!stylesheet.test(html) || !script.test(html) || !html.includes(favicon)) {
    throw new Error('Check updated theme markup in ' + path);
  }
  const bundled = html
    .replace(stylesheet, () => '<style>' + css + '</style>')
    .replace(script, () => '<script>' + js + '\n</script>')
    .replace(favicon, () => '<link rel="icon" href="data:image/svg+xml;base64,' + icon + '" type="image/svg+xml">');
  writeFileSync(path, bundled);
  count++;
}
if (!count) throw new Error('No themed pages found');
console.log('Bundled existing theme assets for Xmit in %d documents', count);

// Temporary Xmit workaround, isolated to the upload. On a warm HTTP/3
// connection WebKit committed empty XML for small compressed feeds even
// with a 200 response (relcfp Actions run 50448966444). The same XML worked
// uncompressed. Remove when the original feed passes repeat navigation.
// The deterministic comment follows the root, so Atom data and IDs are
// untouched. Standard Base64 cannot contain the forbidden XML pair "--".
const feedPath = '_site/feed.xml';
const feed = readFileSync(feedPath, 'utf8');
if (!feed.trimEnd().endsWith('</feed>') || /<\?xml-stylesheet\b/i.test(feed)) {
  throw new Error('Expected a raw, unstyled Atom document');
}
const brotli = text => brotliCompressSync(text, {
  params: { [constants.BROTLI_PARAM_QUALITY]: 6 }
}).length;
const targetBytes = 40 * 1024;
const missing = targetBytes - brotli(feed);
if (missing > 0) {
  // Stable across identical builds so feed polling does not see false changes.
  const padding = createHash('shake256', {outputLength: missing})
    .update('input.relcfp.com WebKit transport padding').digest('base64');
  writeFileSync(feedPath, feed.trimEnd() + '\n<!-- Xmit WebKit transport padding\n' + padding + '\n-->\n');
}

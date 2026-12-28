// Lux bootcamp handouts: page images, the manifest and the open/locked state, in their own private Blob store.
// Nothing here is a public URL: api/lux-resources.js checks the day is open before it streams a page.
const { put, get } = require('@vercel/blob');
const MANIFEST = 'manifest.json', STATE = 'state.json';
function options() {
  const token = process.env.LUX_RESOURCES_READ_WRITE_TOKEN;
  if (!token) throw new Error('Resource storage is not configured');
  return { token };
}
async function readJson(pathname) {
  const r = await get(pathname, { ...options(), access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) throw new Error(pathname + ' could not be loaded');
  return new Response(r.stream).json();
}
const writeJson = (pathname, data) => put(pathname, JSON.stringify(data), {
  ...options(), access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
});
async function readPage(pathname) {
  const r = await get(pathname, { ...options(), access: 'private' });
  if (!r || r.statusCode !== 200) throw new Error('Page could not be loaded');
  return Buffer.from(await new Response(r.stream).arrayBuffer());
}
const writePage = (pathname, bytes) => put(pathname, bytes, {
  ...options(), access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'image/webp',
});
module.exports = {
  readManifest: () => readJson(MANIFEST), readState: () => readJson(STATE), readPage, writePage,
  writeManifest: m => writeJson(MANIFEST, m), writeState: s => writeJson(STATE, s),
};

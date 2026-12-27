#!/usr/bin/env node
// Lux bootcamp handouts: upload pages and open or lock a day. Needs LUX_RESOURCES_READ_WRITE_TOKEN.
//   node tools/lux-resources.js publish DIR   upload DIR/manifest.json and its page images (does not change what is open)
//   node tools/lux-resources.js open 2        open a day (live within seconds, no deploy)
//   node tools/lux-resources.js lock 2        lock it again
//   node tools/lux-resources.js status
const fs = require('node:fs'), path = require('node:path');
const store = require('../services/lux-api/lib/lux-resources-store');
const { BlobNotFoundError } = require('../services/lux-api/node_modules/@vercel/blob');
async function state() {
  try { return await store.readState(); }
  catch (e) { if (e instanceof BlobNotFoundError || /could not be loaded/.test(e.message)) return null; throw e; }
}
(async () => {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'publish') {
    const m = JSON.parse(fs.readFileSync(path.join(arg, 'manifest.json'), 'utf8'));
    const files = m.days.flatMap(d => d.docs.flatMap(x => x.pages.map(p => p.file)));
    for (let i = 0; i < files.length; i += 6) {
      await Promise.all(files.slice(i, i + 6).map(f => store.writePage(f, fs.readFileSync(path.join(arg, f)))));
    }
    if (!await state()) await store.writeState({ open: [], log: [] });
    await store.writeManifest(m);   // last, so it never points at a page that isn't there
    console.log(`uploaded ${files.length} pages`);
  } else if (cmd === 'open' || cmd === 'lock') {
    const day = Number(arg), m = await store.readManifest(), s = await state();
    if (!m.days.some(d => d.day === day)) throw new Error('No such day: ' + arg);
    if (!s) throw new Error('Publish first');
    const open = new Set(s.open); cmd === 'open' ? open.add(day) : open.delete(day);
    await store.writeState({ open: [...open].sort((a, b) => a - b), log: [...(s.log || []), { at: new Date().toISOString(), cmd, day }] });
  } else if (cmd !== 'status') { console.error('publish DIR | open N | lock N | status'); process.exit(1); }
  const [m, s] = [await store.readManifest(), await state()];
  for (const d of m.days) console.log(`Day ${d.day} ${s.open.includes(d.day) ? 'OPEN  ' : 'locked'} ${d.docs.map(x => x.id).join(', ') || '(nothing yet)'}`);
})().catch(e => { console.error(e.message); process.exit(1); });

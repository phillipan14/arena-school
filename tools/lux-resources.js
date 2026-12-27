#!/usr/bin/env node
// Lux bootcamp handouts: upload pages and open or lock a day. Needs LUX_RESOURCES_READ_WRITE_TOKEN.
//   node tools/lux-resources.js publish DIR   upload DIR/manifest.json and its page images (does not change what is open)
//   node tools/lux-resources.js open 2          open a day's guides (live within seconds, no deploy)
//   node tools/lux-resources.js open 2 slides   open that day's slides
//   node tools/lux-resources.js lock 2 [slides] lock them again
//   node tools/lux-resources.js status
const fs = require('node:fs'), path = require('node:path');
const store = require('../services/lux-api/lib/lux-resources-store');
const { BlobNotFoundError } = require('../services/lux-api/node_modules/@vercel/blob');
async function state() {
  try { return await store.readState(); }
  catch (e) { if (e instanceof BlobNotFoundError || /could not be loaded/.test(e.message)) return null; throw e; }
}
(async () => {
  const [cmd, arg, part] = process.argv.slice(2);
  if (cmd === 'publish') {
    const m = JSON.parse(fs.readFileSync(path.join(arg, 'manifest.json'), 'utf8'));
    const files = m.days.flatMap(d => d.docs.flatMap(x => Object.values(x.pages).flat().map(p => p.file)));
    for (let i = 0; i < files.length; i += 6) {
      await Promise.all(files.slice(i, i + 6).map(f => store.writePage(f, fs.readFileSync(path.join(arg, f)))));
    }
    if (!await state()) await store.writeState({ open: [], slides: [], log: [] });
    await store.writeManifest(m);   // last, so it never points at a page that isn't there
    console.log(`uploaded ${files.length} pages`);
  } else if (cmd === 'open' || cmd === 'lock') {
    const day = Number(arg), m = await store.readManifest(), s = await state();
    if (!m.days.some(d => d.day === day)) throw new Error('No such day: ' + arg);
    if (!s) throw new Error('Publish first');
    if (part && part !== 'slides') throw new Error('Say "slides" or nothing after the day');
    const key = part ? 'slides' : 'open', set = new Set(s[key]); cmd === 'open' ? set.add(day) : set.delete(day);
    await store.writeState({ ...s, [key]: [...set].sort((a, b) => a - b), log: [...(s.log || []), { at: new Date().toISOString(), cmd, day, part: key }] });
  } else if (cmd !== 'status') { console.error('publish DIR | open N [slides] | lock N [slides] | status'); process.exit(1); }
  const [m, s] = [await store.readManifest(), await state()];
  const names = l => l.map(x => x.id + (x.pages.zh ? '' : ' (English only)')).join(', ') || '(nothing yet)', word = (l, d) => l?.includes(d) ? 'OPEN  ' : 'locked';
  for (const d of m.days) {
    const slides = d.docs.filter(x => x.kind === 'slides');
    console.log(`Day ${d.day} guides ${word(s.open, d.day)} ${names(d.docs.filter(x => x.kind !== 'slides'))}`);
    if (slides.length) console.log(`      slides ${word(s.slides, d.day)} ${names(slides)}`);
  }
})().catch(e => { console.error(e.message); process.exit(1); });

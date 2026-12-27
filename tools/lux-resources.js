#!/usr/bin/env node
// Lux bootcamp handouts: upload pages and open or lock a day. Needs LUX_RESOURCES_READ_WRITE_TOKEN.
//   node tools/lux-resources.js publish DIR   upload DIR/manifest.json and its page images (does not change what is open)
//   node tools/lux-resources.js open 2          open a day's guides (live within seconds, no deploy)
//   node tools/lux-resources.js open interview-guide   open one guide before the rest of its day (lock works too)
//   node tools/lux-resources.js open 2 slides   open that day's slides
//   node tools/lux-resources.js lock 2 [slides] lock them again, including any guide opened on its own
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
    const m = await store.readManifest(), s = await state();
    const one = m.days.flatMap(d => d.docs).find(x => x.id === arg && x.kind !== 'slides'), day = Number(arg), whole = m.days.find(d => d.day === day);
    if (!one && !whole) throw new Error('No such day or guide: ' + arg);
    if (one && part) throw new Error('A guide has no slides');
    if (!s) throw new Error('Publish first');
    if (part && part !== 'slides') throw new Error('Say "slides" or nothing after the day');
    const key = one ? 'docs' : part ? 'slides' : 'open', value = one ? arg : day, set = new Set(s[key]); cmd === 'open' ? set.add(value) : set.delete(value);
    const next = { ...s, [key]: one ? [...set] : [...set].sort((a, b) => a - b) };
    if (cmd === 'lock' && whole && !part) next.docs = (s.docs || []).filter(id => !whole.docs.some(x => x.id === id));
    if (cmd === 'lock' && one && m.days.some(d => s.open.includes(d.day) && d.docs.includes(one))) throw new Error('Its whole day is open, so lock the day instead');
    await store.writeState({ ...next, log: [...(s.log || []), { at: new Date().toISOString(), cmd, [one ? 'doc' : 'day']: value, part: key }] });
  } else if (cmd !== 'status') { console.error('publish DIR | open N [slides] | open GUIDE | lock N [slides] | lock GUIDE | status'); process.exit(1); }
  const [m, s] = [await store.readManifest(), await state()];
  const names = l => l.map(x => x.id + (s.docs?.includes(x.id) ? ' (OPEN on its own)' : '') + (x.pages.zh ? '' : ' (English only)')).join(', ') || '(nothing yet)', word = (l, d) => l?.includes(d) ? 'OPEN  ' : 'locked';
  for (const d of m.days) {
    const slides = d.docs.filter(x => x.kind === 'slides');
    console.log(`Day ${d.day} guides ${word(s.open, d.day)} ${names(d.docs.filter(x => x.kind !== 'slides'))}`);
    if (slides.length) console.log(`      slides ${word(s.slides, d.day)} ${names(slides)}`);
  }
})().catch(e => { console.error(e.message); process.exit(1); });

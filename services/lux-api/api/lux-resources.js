// Handouts for the Lux bootcamp page. A locked day never leaves this function: no page image, text or link.
//   GET ?                        days, titles and which are open
//   GET ?doc=ID&lang=zh          page shapes, links and copyable prompts (open days only; English if there is no Chinese)
//   GET ?doc=ID&lang=zh&page=N   one page image (open days only, and only when asked for by the viewer)
// One guide can open before the rest of its day (state.docs).
// A day's slides open separately from its guides, and aren't mentioned until they do.
const store = require('../lib/lux-resources-store');
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false }); }
  let manifest, state;
  try { [manifest, state] = await Promise.all([store.readManifest(), store.readState()]); }
  catch { return res.status(503).json({ ok: false }); }   // never guess: no state means nothing is open
  const has = (list, day) => Array.isArray(list) && list.includes(day);
  const isOpen = (day, doc) => doc.kind === 'slides' ? has(state.slides, day) : has(state.open, day) || has(state.docs, doc.id);
  const { doc: id, page, lang } = req.query || {};
  if (id === undefined) {
    return res.status(200).json({ ok: true, days: manifest.days.map(d => ({
      day: d.day, date: d.date, open: has(state.open, d.day),
      docs: d.docs.filter(x => x.kind !== 'slides').map(x => ({ id: x.id, title: x.title, about: x.about, open: isOpen(d.day, x) })),
      slides: d.docs.filter(x => x.kind === 'slides' && isOpen(d.day, x)).map(x => ({ id: x.id, title: x.title })),
    })) });
  }
  const day = manifest.days.find(d => d.docs.some(x => x.id === id));
  if (!day) return res.status(404).json({ ok: false });
  const doc = day.docs.find(x => x.id === id);
  if (!isOpen(day.day, doc)) return res.status(403).json({ ok: false, locked: true });
  const shown = lang === 'zh' && doc.pages.zh ? 'zh' : 'en', pages = doc.pages[shown];
  if (page === undefined) {
    return res.status(200).json({ ok: true, id, title: doc.title, kind: doc.kind, lang: shown, pages: pages.map(({ file, ...rest }) => rest) });
  }
  const p = /^\d{1,3}$/.test(page) && pages[Number(page) - 1];
  if (!p) return res.status(404).json({ ok: false });
  // Opening the address by itself would show a bare image that is easy to save.
  if (req.headers['x-arena-viewer'] !== '1') return res.status(403).json({ ok: false });
  try {
    const bytes = await store.readPage(p.file);
    res.setHeader('Content-Type', 'image/webp');
    return res.status(200).send(bytes);
  } catch { return res.status(503).json({ ok: false }); }
};

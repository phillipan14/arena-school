// Handouts for the Lux bootcamp page. A locked day never leaves this function: no page image, text or link.
//   GET ?                 days, titles and which are open
//   GET ?doc=ID           page sizes, links and copyable prompts (open days only)
//   GET ?doc=ID&page=N    one page image (open days only, and only when asked for by the viewer)
const store = require('../lib/lux-resources-store');
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false }); }
  let manifest, state;
  try { [manifest, state] = await Promise.all([store.readManifest(), store.readState()]); }
  catch { return res.status(503).json({ ok: false }); }   // never guess: no state means nothing is open
  const isOpen = day => Array.isArray(state.open) && state.open.includes(day);
  const { doc: id, page } = req.query || {};
  if (id === undefined) {
    return res.status(200).json({ ok: true, days: manifest.days.map(d => ({
      day: d.day, date: d.date, open: isOpen(d.day),
      docs: d.docs.map(x => ({ id: x.id, title: x.title, about: x.about, pages: x.pages.length })),
    })) });
  }
  const day = manifest.days.find(d => d.docs.some(x => x.id === id));
  if (!day) return res.status(404).json({ ok: false });
  if (!isOpen(day.day)) return res.status(403).json({ ok: false, locked: true });
  const doc = day.docs.find(x => x.id === id);
  if (page === undefined) {
    return res.status(200).json({ ok: true, id, title: doc.title, pages: doc.pages.map(({ file, ...rest }) => rest) });
  }
  const p = /^\d{1,3}$/.test(page) && doc.pages[Number(page) - 1];
  if (!p) return res.status(404).json({ ok: false });
  // Opening the address by itself would show a bare image that is easy to save.
  if (req.headers['x-arena-viewer'] !== '1') return res.status(403).json({ ok: false });
  try {
    const bytes = await store.readPage(p.file);
    res.setHeader('Content-Type', 'image/webp');
    return res.status(200).send(bytes);
  } catch { return res.status(503).json({ ok: false }); }
};

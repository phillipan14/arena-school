// Team view: list, filter, update payment status and export ISB winter registrations.
// Every value from a registration goes into the page with textContent, never as HTML.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const endpoint = '/api/isb-registrations';
  const LABEL = { registered: 'Registered', deposit: 'Deposit received', paid: 'Paid in full' };
  const STATUSES = Object.keys(LABEL);
  let records = [], filter = 'all', loading = false, saving = 0;
  // The payment notes parents were shown (register.js): ISB-[child's name]-1 for the deposit, -2 for the balance,
  // with the name trimmed and inner spaces collapsed. The reference stays the record key.
  const noteName = name => String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  const payNote = (name, n) => noteName(name) ? `ISB-${noteName(name)}-${n}` : '';

  const time = v => v ? new Date(v).toLocaleString('en-GB', { timeZone: 'Asia/Shanghai', hour12: false, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  function el(tag, text, cls) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; }
  function message(text, ok) { $('#message').textContent = text || ''; $('#message').classList.toggle('is-ok', Boolean(ok)); }

  function locked() {
    records = []; $('#rows').textContent = ''; $('#dashboard').hidden = true; $('#login').hidden = false;
  }
  async function api(options = {}) {
    const res = await fetch(endpoint, { ...options, cache: 'no-store', credentials: 'same-origin' });
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    if (res.status === 401) { locked(); throw Object.assign(Error(data.error || 'Please sign in again.'), { status: 401 }); }
    if (!res.ok || !data.ok) throw Object.assign(Error(data.error || 'Could not load registrations.'), { status: res.status });
    return data;
  }
  const post = body => api({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  function counts() {
    for (const s of ['all', ...STATUSES]) $('#n-' + s).textContent = s === 'all' ? records.length : records.filter(r => r.status === s).length;
    const isb = records.filter(r => r.registration.isbStudent === 'yes').length;
    const other = records.length - isb;
    $('#split').textContent = records.length ? `${isb} ISB ${isb === 1 ? 'student' : 'students'}, ${other} from other schools (${other === 1 ? 'needs' : 'need'} campus entry names).` : '';
  }

  function haystack(r) {
    const g = r.registration;
    return [r.reference, payNote(g.studentName, 1), payNote(g.studentName, 2), g.parentName, g.email, g.contact, g.studentName, g.school, g.pickupNames, g.notes].join(' ').toLocaleLowerCase();
  }

  function statusCell(r) {
    const td = el('td'), select = el('select');
    select.setAttribute('aria-label', 'Status for ' + r.reference);
    for (const s of STATUSES) { const o = el('option', LABEL[s]); o.value = s; select.append(o); }
    select.value = r.status; select.dataset.status = r.status;
    const note = el('small', r.statusUpdatedAt ? 'Updated ' + time(r.statusUpdatedAt) : '', 'ad-saved');
    select.addEventListener('change', async () => {
      const from = r.status, to = select.value;
      let conflict = false;
      select.disabled = true; saving++; note.classList.remove('is-err'); note.textContent = 'Saving…';
      try {
        const out = await post({ action: 'status', reference: r.reference, status: to, from });
        r.status = out.status; r.statusUpdatedAt = out.statusUpdatedAt;
        select.dataset.status = r.status; note.textContent = 'Saved ' + time(out.statusUpdatedAt);
        counts();
      } catch (e) {
        select.value = from; note.classList.add('is-err'); note.textContent = e.message;
        conflict = e.status === 409;
      } finally { saving--; select.disabled = false; }
      if (conflict) { await load(true); message('Someone else changed that status. The list is refreshed: check it and try again.'); }
    });
    td.append(select, note);
    return td;
  }

  function render() {
    const q = noteName($('#search').value).toLocaleLowerCase();
    const visible = records.filter(r => (filter === 'all' || r.status === filter) && (!q || haystack(r).includes(q)));
    $('#shown').textContent = `Showing ${visible.length} of ${records.length} registrations, newest first.`;
    const rows = $('#rows'); rows.textContent = '';
    if (!visible.length) {
      const td = el('td', records.length ? 'No registrations match.' : 'No registrations yet. They appear here as soon as a family submits the form.', 'ad-empty');
      td.colSpan = 11; const tr = el('tr'); tr.append(td); rows.append(tr); return;
    }
    for (const r of visible) {
      const g = r.registration, tr = el('tr');
      const contact = el('td', undefined, 'ad-contact'); contact.append(el('span', g.email), el('small', g.contact));
      // The student's name, then the notes the parent was shown for the deposit and the balance.
      const student = el('td', undefined, 'ad-student'); student.append(el('span', g.studentName, 'ad-student-name'));
      for (const [n, label] of [[1, 'Deposit'], [2, 'Balance']]) { const line = el('span', undefined, 'ad-note'); line.append(el('small', label), el('code', payNote(g.studentName, n))); student.append(line); }
      tr.append(
        el('td', r.reference),
        el('td', time(r.submittedAt), 'ad-nowrap'),
        statusCell(r),
        el('td', g.parentName),
        contact,
        student,
        el('td', g.grade, 'ad-nowrap'),
        el('td', g.school),
        el('td', g.isbStudent === 'yes' ? 'Yes' : 'No', 'ad-nowrap'),
        el('td', g.isbStudent === 'yes' ? '' : g.pickupNames),
        el('td', g.notes || ''),
      );
      rows.append(tr);
    }
  }

  async function load(silent = false) {
    if (loading) return;
    loading = true; $('#refresh').disabled = true;
    try {
      const data = await api();
      records = Array.isArray(data.registrations) ? data.registrations : [];
      $('#login').hidden = true; $('#dashboard').hidden = false;
      if (!silent) message('');
      $('#updated').textContent = 'Updated ' + time(data.updatedAt);
      counts(); render();
    } catch (e) {
      if (!(silent && e.status === 401)) message(e.message);
    } finally { loading = false; $('#refresh').disabled = false; }
  }

  // Spreadsheet-safe CSV: values that start with = + - @ tab or CR are prefixed with ' so they are not run as formulas.
  const cell = v => '"' + String(v == null ? '' : v).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""') + '"';
  function csv(list) {
    const head = ['Reference', 'Submitted (Beijing time)', 'Status', 'Status updated', 'Parent or guardian', 'Email', 'WeChat or phone', 'Student', 'Deposit payment note', 'Balance payment note', 'Grade', 'School', 'ISB student', 'Drop-off and pick-up adults', 'Allergies or notes', 'Form language'];
    const rows = list.map(r => { const g = r.registration; return [r.reference, time(r.submittedAt), LABEL[r.status] || r.status, time(r.statusUpdatedAt), g.parentName, g.email, g.contact, g.studentName, payNote(g.studentName, 1), payNote(g.studentName, 2), g.grade, g.school, g.isbStudent === 'yes' ? 'Yes' : 'No', g.pickupNames, g.notes, g.lang]; });
    return '﻿' + [head, ...rows].map(row => row.map(cell).join(',')).join('\r\n');
  }

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const button = e.currentTarget.querySelector('button'); button.disabled = true;
    try { await post({ password: $('#password').value }); $('#password').value = ''; await load(); }
    catch (err) { message(err.message); }
    finally { button.disabled = false; }
  });
  $('#logout').addEventListener('click', async () => { try { await post({ action: 'logout' }); locked(); message('Signed out.', true); } catch (e) { message(e.message); } });
  $('#refresh').addEventListener('click', () => load());
  $('#search').addEventListener('input', render);
  document.querySelectorAll('.ad-stat').forEach(b => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    document.querySelectorAll('.ad-stat').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    render();
  }));
  $('#export').addEventListener('click', () => {
    const blob = new Blob([csv(records)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = el('a');
    a.href = url; a.download = 'ISB-winter-2027-registrations-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  window.__isbAdmin = { csv, cell, payNote };
  load(true);
  setInterval(() => {
    const active = document.activeElement && document.activeElement.tagName === 'SELECT';
    if (!$('#dashboard').hidden && !document.hidden && !saving && !active) load(true);
  }, 60000);
})();

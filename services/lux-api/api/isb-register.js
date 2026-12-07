// POST /api/isb-register: AI Fundamentals for Students @ International School of Beijing (Jan 5 to 8, 2027).
// The registration is saved in private storage before the parent gets a reference. Notifications (Slack to
// #p-isb, a confirmation email to the parent) come after and never fail a saved registration.
// Never log registration content: it holds children's names.
const store = require('../lib/isb-store');

const PROGRAM = {
  en: 'AI Fundamentals for Students @ International School of Beijing',
  zh: '学生AI基础营 · 北京顺义国际学校',
};
const FEES = { total: '¥12,000', deposit: '¥6,000', balance: '¥6,000' };
const DEADLINE = { en: 'Tuesday, December 29, 2026', zh: '2026年12月29日（周二）' };
const PAGE = 'https://arenaschool.org/events/isb-winter-2027/register';
const SLACK_CHANNEL = 'C0C4U3NS4TB'; // #p-isb
const LIMITS = { parentName: 120, email: 200, contact: 120, studentName: 120, school: 160, pickupNames: 300, notes: 1000 };
const GRADES = ['6', '7', '8', '9', '10', '11', '12'];

const MESSAGES = {
  required: ['Please fill in this field.', '请填写此项。'],
  email: ['Please enter a valid email address.', '请填写有效的邮箱地址。'],
  grade: ['Please choose a grade from 6 to 12.', '请选择6至12年级中的一项。'],
  isbStudent: ['Please choose yes or no.', '请选择“是”或“否”。'],
  pickupNames: ['Please list the adults doing drop-off and pick-up.', '请填写负责接送的成人姓名。'],
  unreadable: ['We could not read the form. Please refresh and try again.', '无法读取表单，请刷新后重试。'],
  tooMany: ['Too many submissions. Please try again in a few minutes.', '提交次数较多，请几分钟后再试。'],
  unavailable: ['We could not save your registration just now. Please try again. Your answers are still on this page.', '暂时无法保存报名，请稍后重试。您填写的内容仍保留在本页。'],
};
const fail = (res, code, key, field) => res.status(code).json({ ok: false, field, error: MESSAGES[key][0], errorZh: MESSAGES[key][1] });

const clean = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '';
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
// Payment notes: parents put ISB-[child's name]-1 (deposit) and -2 (balance) in the WeChat Pay or Alipay note; the
// register page shows them with the name filled in. The email keeps the pattern, so it never carries the child's name.
const NOTE = { en: n => `ISB-[child’s name]-${n}`, zh: n => `ISB-孩子姓名-${n}` };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escHtml = s => esc(s).replace(/"/g, '&quot;');

class FieldError extends Error { constructor(field, key) { super(key); this.field = field; this.key = key; } }

function validate(body) {
  const r = {};
  for (const [k, max] of Object.entries(LIMITS)) r[k] = clean(body[k], max);
  for (const k of ['parentName', 'email', 'contact', 'studentName']) if (!r[k]) throw new FieldError(k, 'required');
  if (!isEmail(r.email)) throw new FieldError('email', 'email');
  r.grade = String(body.grade ?? '');
  if (!GRADES.includes(r.grade)) throw new FieldError('grade', 'grade');
  if (!r.school) throw new FieldError('school', 'required');
  if (!['yes', 'no'].includes(body.isbStudent)) throw new FieldError('isbStudent', 'isbStudent');
  r.isbStudent = body.isbStudent;
  // ISB students enter campus as usual; everyone else needs the adults' names on the security list.
  if (r.isbStudent === 'yes') r.pickupNames = '';
  else if (!r.pickupNames) throw new FieldError('pickupNames', 'pickupNames');
  r.lang = body.lang === 'zh' ? 'zh' : 'en';
  return r;
}

// Team channel: reference, parent's name, grade and school only. No student name, contact details or notes.
function slackText(r, reference) {
  return [
    `New registration · ${PROGRAM.en}`,
    `Reference: ${reference}`,
    `Parent: ${esc(r.parentName)}`,
    `Grade ${esc(r.grade)} · ${esc(r.school)}`,
    'Deposit pending. Match it by its payment note in the private registrations view.',
  ].join('\n');
}

function payLink(reference, lang) { return `${PAGE}?lang=${lang}&ref=${encodeURIComponent(reference)}#pay`; }

function confirmationEmail(r, reference) {
  const en = [
    `Dear ${r.parentName},`,
    '',
    `Thank you for registering for ${PROGRAM.en}, Tuesday to Friday, January 5 to 8, 2027, 9:00 to 17:00, on the ISB campus.`,
    '',
    `Deposit to pay now: ${FEES.deposit} (total fee ${FEES.total}). Payment note: ${NOTE.en(1)}`,
    `Balance: ${FEES.balance}, due ${DEADLINE.en}. Payment note: ${NOTE.en(2)}`,
    '',
    `Pay the deposit by WeChat Pay or Alipay with ${NOTE.en(1)} in the payment note, using your child’s name as you entered it in the form, so we can match it. The payment codes are here:`,
    payLink(reference, 'en'),
    '',
    'After paying, tap “I’ve paid the deposit” on the same page to join the parent WeChat group. Once the deposit arrives, our team will confirm your child’s place.',
    `Questions? Reply to this email. Your registration reference is ${reference}.`,
    '',
    'The Arena School team',
  ];
  const zh = [
    `${r.parentName}您好：`,
    '',
    `感谢您报名${PROGRAM.zh}。时间为2027年1月5日（周二）至8日（周五），每天9:00至17:00，在 ISB 校园上课。`,
    '',
    `现在支付定金：${FEES.deposit}（总费用${FEES.total}），付款备注：${NOTE.zh(1)}`,
    `尾款：${FEES.balance}，请于${DEADLINE.zh}前付清，付款备注：${NOTE.zh(2)}`,
    '',
    `请用微信支付或支付宝付定金，付款备注填写 ${NOTE.zh(1)}（“孩子姓名”请换成报名时登记的姓名），方便我们核对。付款二维码在这里：`,
    payLink(reference, 'zh'),
    '',
    '付完定金后，在同一页面点“已支付定金”，即可加入家长微信群。收到定金后，我们的团队会确认孩子的名额。',
    `如有问题，直接回复这封邮件即可。您的报名编号是 ${reference}。`,
    '',
    'Arena School 团队',
  ];
  const [first, second] = r.lang === 'zh' ? [zh, en] : [en, zh];
  const text = [...first, '', '* * *', '', ...second].join('\n');
  const block = lines => lines.map(l => l ? `<p style="margin:0 0 12px">${escHtml(l).replace(/(https:\/\/\S+)/g, '<a href="$1" style="color:#22458A">$1</a>')}</p>` : '').join('');
  const html = `<div style="font:15px/1.6 -apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#111827;max-width:560px">${block(first)}<hr style="border:0;border-top:1px solid #E2E6EE;margin:24px 0">${block(second)}</div>`;
  const subject = r.lang === 'zh'
    ? `报名信息与付款方式 · ${PROGRAM.zh}`
    : `Your registration and how to pay · ${PROGRAM.en}`;
  return { subject, text, html };
}

async function notifySlack(r, reference) {
  const token = process.env.ARENA_SLACK_BOT_TOKEN;
  if (!token) return false;
  const res = await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ channel: process.env.ISB_SLACK_CHANNEL || SLACK_CHANNEL, text: slackText(r, reference), mrkdwn: false, unfurl_links: false, unfurl_media: false }),
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  return Boolean(res.ok && data.ok);
}

async function emailParent(r, reference) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const { subject, text, html } = confirmationEmail(r, reference);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || 'Arena School <notes@arenaschool.org>',
      to: [r.email], reply_to: 'contact@arenaschool.org', subject, text, html,
    }),
    signal: AbortSignal.timeout(8000),
  });
  return res.ok;
}

const hits = new Map();
function rateLimited(req, now = Date.now()) {
  const ip = String(req.headers?.['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  for (const [k, t] of hits) if (now - t.start > 600000) hits.delete(k);
  const bucket = hits.get(ip) || { start: now, n: 0 };
  if (bucket.n >= 20) return true;
  bucket.n++; hits.set(ip, bucket);
  return false;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method === 'HEAD') return res.status(store.configured() ? 204 : 503).end();
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST, HEAD'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body || Array.isArray(body) || typeof body !== 'object' || JSON.stringify(body).length > 8000) throw Error();
  } catch { return fail(res, 400, 'unreadable'); }
  if (body.website) return res.status(200).json({ ok: true }); // honeypot: pretend success, store nothing
  let r;
  try { r = validate(body); } catch (e) {
    if (e instanceof FieldError) return fail(res, 400, e.key, e.field);
    return fail(res, 400, 'unreadable');
  }
  if (rateLimited(req)) return fail(res, 429, 'tooMany');

  let saved;
  try { saved = await store.createRegistration(r, { submissionId: typeof body.submissionId === 'string' ? body.submissionId : '' }); }
  catch { return fail(res, 503, 'unavailable'); }
  if (saved.repeated) return res.status(200).json({ ok: true, reference: saved.reference, emailed: false });

  const [slack, email] = await Promise.allSettled([notifySlack(r, saved.reference), emailParent(r, saved.reference)]);
  void slack; // the team also sees every registration in the private view, so a Slack failure needs no retry here
  return res.status(200).json({ ok: true, reference: saved.reference, emailed: email.status === 'fulfilled' && email.value === true });
};

module.exports._test = { validate, slackText, confirmationEmail, payLink, NOTE, hits, FieldError };

"""Parent one-pager for AI Fundamentals for Students @ International School of Beijing (Jan 5 to 8, 2027); EN + CN.

Meeting-kit material (CONTENT-RULES §1 and §8): the hour-by-hour day lives here, never on the public site.
`kits/` is in .vercelignore, so nothing in this folder is served by arenaschool.org.

Outputs, next to this file (A4, one page per language):
  isb-ai-fundamentals-one-pager-{en,cn}.pdf   the sheet Jing Jing attaches to the bilingual email
  isb-ai-fundamentals-one-pager-{en,cn}.png   a 2x preview of the page (Chromium screenshot of the same render)
  isb-ai-fundamentals-one-pager-{en,cn}.html  the source the PDF is printed from

Reuses tools/one-pager/build.py: its icons, 12-column grid (10mm margins, 4mm gutters), base CSS (Newsreader and Geist,
navy palette, header band, section heads, closing band) and the same kind of browser checks. The six existing
one-pagers are untouched (this script only imports that module).

The build fails unless each PDF has exactly one page per sheet, nothing overflows its sheet or its box, every grid item
sits on the 12-column grid, the schedule rows line up across the four days, and no text is under 7pt.

The day schedule is a DRAFT for Jing Jing to confirm. Anything in [brackets] is still open and is highlighted on the
sheet so it cannot ship by accident.

  python3 kits/2027-01-isb-ai-fundamentals/build.py [en|cn ...]
Needs Node with Playwright (set ARENA_PW to a folder whose node_modules has playwright; default ROOT/.ds-sync, then
/tmp/arena-pw). Starts its own static server on a free port. CN needs a Chinese sans on the machine (PingFang on a Mac;
Noto Sans SC on Linux); headings use the repo's self-hosted Noto Serif SC.
"""
import functools
import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'one-pager'))
import build as OP  # noqa: E402  (the existing one-pager system: icons, grid spans, base CSS)

NAME = 'isb-ai-fundamentals-one-pager'
REL = os.path.relpath(HERE, ROOT).replace(os.sep, '/')

# Lucide icons (ISC) not in tools/lucide_icons.json, same stroke style
OP.ICONS.update({
    'utensils': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    'laptop': '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
    'credit-card': '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
    'code': '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
})
ic = OP.ic


def tbc(s):
    """Open items stay in [brackets] and are highlighted, so a draft can't go out unnoticed."""
    return re.sub(r'\[([^\]]+)\]', r'<mark class="tbc">[\1]</mark>', s)


# ---------------------------------------------------------------- copy
# Day names and wording: events/isb-winter-2027.html and -cn.html. Times: DRAFT, for Jing Jing to confirm.
C = {
 'en': dict(
   eyebrow='For families · Winter break 2027',
   h1='AI Fundamentals for Students <em>@ International School of Beijing</em>',
   lede='Four days at the end of winter break. Students learn AI tools and use them to turn an idea into a real product. No STEM background or coding needed.',
   cap='Demo day at the International School of Beijing, 2026',
   facts=[('calendar', 'When', 'Tuesday to Friday, January 5 to 8, 2027', '9:00 a.m. to 5:00 p.m. each day'),
          ('map-pin', 'Where', 'International School of Beijing', 'On the ISB campus'),
          ('graduation-cap', 'Who', 'Grades 6 to 12', 'No coding or STEM background needed'),
          ('users', 'Taught by', 'Jing Jing Yang and Phillip&nbsp;An', 'Our co-founders. In English, with Chinese support.')],
   s1=('What your child does each day', 'Short lessons each morning, then project time with our team beside every student.'),
   s2=('Practical questions', 'Campus entry, lunch, laptops, and AI tools.'),
   kinds=dict(lesson='Lesson', proj='Project time', share='Share', final='Presentations'),
   t=dict(lesson='9:00 a.m.', am='9:45 a.m.', pm='1:00 p.m.', share='4:15 p.m.', final='[time]'),
   days=[('Day 1 · Tue, Jan 5', 'Choose',
          'What makes a project worth making',
          'Pick something they care about: a sport, a cause, a hobby, or a subject they love.',
          'Write a one-page plan: who it’s for, the problem, and what the first version does.',
          'Each student shares their plan.'),
         ('Day 2 · Wed, Jan 6', 'Interview and build',
          'Interviews, and AI tools for building',
          'Talk to the people it’s for, and take interview notes.',
          'Make a first working version with AI coding tools.',
          'Each student shows their first version.'),
         ('Day 3 · Thu, Jan 7', 'Test and design',
          'Testing with users, and design basics',
          'Classmates try it. Students decide what to fix and what to cut.',
          'Make the fixes, then name it and style it.',
          'What changed since yesterday, and why.'),
         ('Day 4 · Fri, Jan 8', 'Launch and present',
          'Launching, and presenting your work',
          'Final fixes, then the project goes live at its own link.',
          'Rehearse the presentation.',
          'Each student presents their project. [Can families attend?]')],
   lunch=('12:00 to 1:00 p.m.', 'Lunch break', 'Students usually order food delivery. See “Is lunch provided?” below.'),
   end=('5:00 p.m.', 'Day ends', 'Pick-up time.'),
   faq=[('shield-check', 'My child isn’t at ISB. How do they get on campus?',
         'They are very welcome. To enter campus, please send us, in advance, the names of the adults who will drop off and pick up your child. Deadline: [date].'),
        ('utensils', 'Is lunch provided?',
         'Lunch is usually not provided, so students tend to order food delivery. There is also a café across the street, and our team can take students there if needed.'),
        ('laptop', 'Does my child need to bring a laptop?',
         'No. ISB provides laptops that can access the apps we use. If your child would rather use their own, please install a VPN on it before the first day.'),
        ('credit-card', 'Will we need to pay for any AI tools?',
         'No. The AI tools used in class are included [confirm with Jing Jing]. Some students may ask you about an AI tool subscription of their own. That is optional, and always your decision.'),
        ('code', 'Does my child need to know how to code?',
         'No. Students use AI coding tools to make their project, learn how it works, and make every decision along the way.'),
        ('link', 'What happens after the four days?',
         'Students keep the project, its code, and its link. To keep going, ask about our Year-Long Project Mentorship.')],
   cta=('Questions? Just reply to our email.', 'Our team is happy to help with anything not covered here.'),
 ),
 'cn': dict(
   eyebrow='写给家长 · 2027年寒假',
   h1='学生AI基础营 · <em>北京顺义国际学校</em>',
   lede='寒假的最后四天，学生学会使用AI工具，并用它们把一个想法做成真正能用的产品。不是理科生、没有编程基础，也完全可以。',
   cap='北京顺义国际学校路演日，2026年',
   facts=[('calendar', '时间', '2027年1月5日至8日', '周二至周五，每天9:00至17:00'),
          ('map-pin', '地点', '北京顺义国际学校', '在 ISB 校园内'),
          ('graduation-cap', '对象', '初高中学生', '无需编程或理科基础'),
          ('users', '授课', '羊筱涵与安广宁', '联合创始人亲自授课<br />英文授课，提供中文支持')],
   s1=('孩子每天做什么', '每天上午是简短的讲解，之后是动手做项目的时间，我们的团队在每个学生身边。'),
   s2=('家长关心的几件事', '进校登记、午餐、电脑与AI工具。'),
   kinds=dict(lesson='讲解', proj='项目时间', share='当天分享', final='成果展示'),
   t=dict(lesson='9:00', am='9:45', pm='13:00', share='16:15', final='[时间]'),
   days=[('第1天 · 1月5日（周二）', '选定项目',
          '什么样的项目值得做',
          '选一件自己在意的事：一项运动、一个公益议题、一个爱好，或一门喜欢的学科。',
          '写成一页纸的计划：为谁而做、解决什么问题、第一版做什么。',
          '每个学生分享自己的计划。'),
         ('第2天 · 1月6日（周三）', '访谈与第一版',
          '怎样做访谈，怎样用AI工具动手做',
          '访谈项目要服务的人，记下访谈笔记。',
          '用AI编程工具，做出第一个能运行的版本。',
          '每个学生展示自己的第一版。'),
         ('第3天 · 1月7日（周四）', '试用与设计',
          '怎样请人试用，以及设计的基本功',
          '请同学试用，决定哪里要改、哪里要砍。',
          '改好以后，起名字、定风格。',
          '讲讲改了什么、为什么改。'),
         ('第4天 · 1月8日（周五）', '上线与展示',
          '怎样上线，怎样上台展示',
          '最后修改，项目上线，有了自己的链接。',
          '排练展示。',
          '每个学生上台展示作品。[家长能否到场观看]')],
   lunch=('12:00至13:00', '午餐时间', '学生一般点外卖，详见下方关于午餐的问题。'),
   end=('17:00', '放学', '家长来接孩子。'),
   faq=[('shield-check', '孩子不是 ISB 的学生，怎么进校园？',
         '非常欢迎！进校园需要提前登记：请在[日期]前，把负责接送孩子的大人的姓名发给我们。'),
        ('utensils', '提供午餐吗？',
         '一般不提供，学生通常点外卖。学校对面也有一家咖啡馆，如有需要，我们的团队可以带学生过去。'),
        ('laptop', '需要自带电脑吗？',
         '不需要。ISB 会提供笔记本电脑，可以正常使用课上用到的应用。如果孩子想用自己的电脑，请提前在电脑上装好VPN。'),
        ('credit-card', '需要为AI工具另外付费吗？',
         '不需要。课上用到的AI工具已经包含在内[与 Jing Jing 确认]。有的学生可能会想自己订阅某个AI工具，并来征求您的同意。这完全自愿，由您决定。'),
        ('code', '孩子需要会写代码吗？',
         '不需要。学生用AI编程工具做项目，弄懂它怎么运作，一路上每个决定都由自己拍板。'),
        ('link', '四天结束以后呢？',
         '项目、代码和链接都归学生自己。想继续做下去的家庭，可以了解我们的学年项目导师计划。')],
   cta=('还有问题？直接回复我们的邮件就好。', '这里没写到的事，我们的团队都乐意解答。'),
 ),
}
MAIL, WEB = 'contact@arenaschool.org', 'arenaschool.org'
SPANS4 = ['c1-3', 'c4-6', 'c7-9', 'c10-12']


# ---------------------------------------------------------------- markup
def header(lang):
    c, L = C[lang], OP.L[lang]
    return ('<header class="top"><div class="g12 topgrid"><div class="c1-8 top-copy">'
            '<div class="brandrow"><img class="wm" src="/logos/arena/wordmark-ivory-1600.png" alt="Arena School" /><span class="bsep"></span>'
            '<span class="bmem"><span class="blab">%s</span><img src="/logos/partners/anthropic.svg" alt="Anthropic Startup Program" style="height:2.2mm" />'
            '<img src="/logos/partners/openai.svg" alt="OpenAI Partner Network" style="height:4mm" /></span></div>'
            '<span class="eyebrow">%s</span><h1>%s</h1><p class="lede">%s</p></div></div>'
            '<figure class="photo"><img src="/photos/isb-2026/pitch-duo-1600.webp" alt="" /><figcaption>%s</figcaption></figure></header>'
            % (L['member'], c['eyebrow'], c['h1'], c['lede'], c['cap']))


def facts(lang):
    cells = ''.join('<div class="%s fc">%s<div><span class="k">%s</span><b>%s</b><span class="s">%s</span></div></div>' % (sp, ic(i), k, v, s)
                    for sp, (i, k, v, s) in zip(SPANS4, C[lang]['facts']))
    return '<section class="facts g12">%s</section>' % cells


def shead(n, title, dek):
    return ('<div class="g12"><div class="sh c1-12"><span class="num">%02d</span><div class="sht"><h2>%s</h2><p>%s</p></div></div></div>'
            % (n, title, dek))


def schedule(lang):
    c = C[lang]
    k, t = c['kinds'], c['t']
    cell = lambda sp, cls, tm, kind, txt: ('<div class="%s blk %s"><span class="tk"><i>%s</i>%s</span><span class="tx">%s</span></div>'
                                           % (sp, cls, tbc(tm), kind, tbc(txt)))
    band = lambda cls, tm, kind, txt: ('<div class="c1-12 band %s"><span class="tk"><i>%s</i>%s</span><span class="tx">%s</span></div>'
                                       % (cls, tm, kind, txt))
    heads = ''.join('<div class="%s dh%s"><span class="dn">%s</span><b>%s</b></div>' % (sp, ' is-last' if j == 3 else '', d[0], d[1])
                    for j, (sp, d) in enumerate(zip(SPANS4, c['days'])))
    row = lambda f: ''.join(f(j, sp, d) for j, (sp, d) in enumerate(zip(SPANS4, c['days'])))
    lesson = row(lambda j, sp, d: cell(sp, 'lesson', t['lesson'], k['lesson'], d[2]))
    am = row(lambda j, sp, d: cell(sp, 'proj', t['am'], k['proj'], d[3]))
    pm = row(lambda j, sp, d: cell(sp, 'proj', t['pm'], k['proj'], d[4]))
    share = row(lambda j, sp, d: cell(sp, 'final', t['final'], k['final'], d[5]) if j == 3 else cell(sp, 'share', t['share'], k['share'], d[5]))
    return ('<div class="g12 sched">%s%s%s%s%s%s%s</div>'
            % (heads, lesson, am, band('lunch', *c['lunch']), pm, share, band('end', *c['end'])))


def faq(lang):
    items = ''.join('<div class="%s qa"><div class="qh">%s<b>%s</b></div><p>%s</p></div>' % (sp, ic(i), q, tbc(a))
                    for sp, (i, q, a) in zip(['c1-6', 'c7-12'] * 3, C[lang]['faq']))
    return '<div class="g12 faq">%s</div>' % items


def footer(lang):
    h, p = C[lang]['cta']
    return ('<footer class="cta g12"><div class="c1-8"><h2>%s</h2><p>%s</p></div><div class="c9-12 contact"><b>%s</b><span>%s</span></div></footer>'
            % (h, p, MAIL, WEB))


def page(lang):
    cn = lang == 'cn'
    c = C[lang]
    fonts = '<link rel="stylesheet" href="/fonts/gf.css" />' + ('<link rel="stylesheet" href="/fonts/zh/zh.css?v=2" /><link rel="stylesheet" href="/fonts/zh/zh-fallback.css" />' if cn else '')
    serif = ("'Newsreader', 'Arena Serif SC', 'Noto Serif SC', 'Songti SC', Georgia, serif" if cn else "'Newsreader', Georgia, serif")
    root = re.search(r'(?s):root\s*\{.*?\n\}', open(os.path.join(ROOT, 'css', 'pro.css'), encoding='utf-8').read()).group(0)
    body = ('<section class="sec">%s%s</section><section class="sec">%s%s</section>'
            % (shead(1, *c['s1']), schedule(lang), shead(2, *c['s2']), faq(lang)))
    jj = '<!-- JJ review: CN copy for the ISB winter one-pager (Dec 2026) -->\n' if cn else ''
    return ('<!doctype html>\n<html lang="%s">\n<head>\n<meta charset="utf-8" />\n<title>%s</title>\n%s%s\n<style>\n%s\n%s\n%s\n</style>\n</head>\n<body>\n'
            '<main class="op kit">\n%s\n%s\n<div class="body">%s</div>\n%s\n</main>\n</body>\n</html>\n'
            % ('zh-CN' if cn else 'en', '学生AI基础营 · 家长须知' if cn else 'AI Fundamentals for Students: family one-pager', jj, fonts, root,
               OP.CSS.replace('SERIF', serif), KIT_CSS.replace('SERIF', serif), header(lang), facts(lang), body, footer(lang)))


KIT_CSS = r"""
:lang(zh) body { font-family: 'Arena Sans SC Punct', 'Geist', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', system-ui, sans-serif; }
/* header: the v2 navy band with the demo-day photo on the right */
.kit .top { height: 46mm; }
.kit .brandrow { margin-bottom: 2.8mm; }
.kit .top h1 { margin: 1.2mm 0 2.2mm; }
.kit .photo { left: 104mm; }
.kit .top h1 { font-size: 19pt; line-height: 1.1; max-width: 118mm; }
.kit .top h1 em { white-space: nowrap; }
.kit .lede { max-width: 112mm; }
:lang(zh) .kit .top h1 { font-size: 21pt; line-height: 1.3; } :lang(zh) .kit .top h1 em { font-style: normal; }
/* key facts strip */
.facts { padding-top: 2.8mm; padding-bottom: 2.8mm; background: #F6F7FA; border-bottom: 1px solid var(--pro-line); align-items: start; }
.fc { display: flex; gap: 2.2mm; align-items: flex-start; min-width: 0; }
.fc .ic { margin-top: .4mm; }
.fc .k { display: block; margin-bottom: 1mm; }
.fc b { display: block; font: 600 8.4pt/1.28 'Geist', system-ui, sans-serif; color: var(--pro-ink); }
:lang(zh) .fc b { font: 600 9pt/1.35 SERIF; }
.fc .s { display: block; margin-top: .4mm; font-size: 7.6pt; line-height: 1.35; color: #3A4466; }
/* body: two sections, even gaps */
.kit .body { padding: 1mm 0; justify-content: space-evenly; }
.kit .sh { margin-bottom: 2.6mm; }
.kit .sht h2 { font-size: 13.5pt; }
.kit .sht p { font-size: 8.2pt; }
/* the day schedule: four day columns, rows line up across days; lunch and day-end span the width */
.sched { row-gap: 1.5mm; align-items: stretch; }
.dh { display: flex; flex-direction: column; gap: 1mm; padding: 2mm 2.6mm 2.2mm; border-top: 3px solid var(--pro-action); background: color-mix(in srgb, var(--pro-action) 7%, #fff); border-radius: 0 0 1.4mm 1.4mm; }
.dh .dn { font: 600 7.2pt/1.2 'Geist', system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: var(--pro-action); }
:lang(zh) .dh .dn { letter-spacing: .02em; font-size: 7.6pt; }
.dh b { font: 500 12pt/1.15 SERIF; color: var(--pro-ink); }
.dh.is-last { background: #0B1A4A; border-top-color: #0B1A4A; } .dh.is-last .dn { color: #C9D6F2; } .dh.is-last b { color: #fff; }
.blk { display: flex; flex-direction: column; gap: .9mm; padding: 1.7mm 2.4mm 1.9mm; border: 1px solid var(--pro-line); border-radius: 1.4mm; background: #fff; min-width: 0; }
.tk { display: flex; align-items: baseline; gap: 1.6mm; font: 600 7pt/1.2 'Geist', system-ui, sans-serif; letter-spacing: .07em; text-transform: uppercase; color: #4A5578; }
:lang(zh) .tk { letter-spacing: .02em; font-size: 7.4pt; }
.tk i { font-style: normal; letter-spacing: 0; text-transform: none; color: var(--pro-action); font-weight: 700; }
.tx { font-size: 8pt; line-height: 1.36; color: #2E3858; }
:lang(zh) .tx { font-size: 8.2pt; line-height: 1.45; }
.blk.lesson { background: #F3F5FA; border-color: #F3F5FA; }
.blk.lesson .tx { font: 500 9pt/1.25 SERIF; color: var(--pro-ink); }
.blk.proj { border-left: 2px solid var(--pro-action); }
.blk.share { border-style: dashed; border-color: var(--pro-line-2); }
.blk.final { background: #0B1A4A; border-color: #0B1A4A; } .blk.final .tk { color: #C9D6F2; } .blk.final .tk i { color: #fff; } .blk.final .tx { color: #fff; }
.band { display: flex; align-items: baseline; gap: 3mm; padding: 1.5mm 2.6mm; border-radius: 1.4mm; background: #F3F5FA; }
.band .tk { flex: none; } .band .tx { font-size: 8pt; }
.band.end { background: none; border-top: 1px solid var(--pro-line); border-radius: 0; padding-top: 1.4mm; padding-bottom: 0; }
/* FAQ: three rows of two, hairline above each answer */
.faq { row-gap: 2.4mm; align-items: start; }
.qa { padding-top: 2.2mm; border-top: 1px solid var(--pro-line); min-width: 0; }
.qh { display: flex; align-items: center; gap: 2mm; margin-bottom: 1.1mm; }
.qh .ic { width: 4.6mm; height: 4.6mm; }
.qh b { font: 500 10pt/1.2 SERIF; color: var(--pro-ink); }
:lang(zh) .qh b { font-weight: 600; font-size: 10pt; }
.qa p { margin: 0; padding-left: 6.6mm; font-size: 8.3pt; line-height: 1.42; color: #2E3858; }
:lang(zh) .qa p { line-height: 1.55; }
/* open items, highlighted until confirmed */
mark.tbc { white-space: nowrap; background: #FFE58A; color: #3A2A00; padding: 0 .6mm; border-radius: .6mm; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.blk.final mark.tbc { white-space: nowrap; background: #FFE58A; color: #3A2A00; }
.kit .cta { padding-top: 4mm; padding-bottom: 4mm; }
.kit .sec + .sec { padding-top: 2.4mm; }
"""


RENDER_JS = r"""
const { chromium } = require('playwright');
(async () => {
  const [src, pdf, png] = process.argv.slice(1);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  await p.emulateMedia({ media: 'print' });
  await p.goto(src, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => {
    const out = { over: [], inner: [], offgrid: [], uneven: [], clipped: [], edges: [], min: 99, tofu: [] };
    const sheets = [...document.querySelectorAll('.op')];
    sheets.forEach((m, si) => {
      const H = m.getBoundingClientRect().height;
      const sum = [...m.children].reduce((a, k) => a + k.getBoundingClientRect().height, 0);
      if (sum - H > 1) out.over.push(si + ':' + Math.round(sum - H));
      const bd = m.querySelector('.body');
      const need = [...bd.children].reduce((a, k) => a + k.scrollHeight, 0) + parseFloat(getComputedStyle(bd).paddingTop) + parseFloat(getComputedStyle(bd).paddingBottom);
      if (need - bd.clientHeight > 1) out.inner.push(si + ':' + Math.round(need - bd.clientHeight));
    });
    // every grid item on the 12-column grid
    const g = document.querySelector('.body .g12'), gr = g.getBoundingClientRect(), cs = getComputedStyle(g);
    const cols = cs.gridTemplateColumns.split(' ').map(parseFloat), gap = parseFloat(cs.columnGap), pl = parseFloat(cs.paddingLeft);
    const starts = [], ends = []; let x = gr.left + pl; cols.forEach(w => { starts.push(x); ends.push(x + w); x += w + gap; });
    document.querySelectorAll('.g12 > *').forEach(c => { const q = c.getBoundingClientRect(); if (!q.width) return;
      if (!starts.some(s => Math.abs(s - q.left) < .6) || !ends.some(e => Math.abs(e - q.right) < .6)) out.offgrid.push((c.className || c.tagName) + ' ' + q.left.toFixed(1) + '-' + q.right.toFixed(1)); });
    // content edges: first and last items of each row sit on the outer columns
    const L0 = starts[0], R0 = ends[11];
    ['.sh', '.facts > :first-child', '.sched > .c1-3', '.faq > .c1-6', '.cta > :first-child', '.band'].forEach(s => document.querySelectorAll(s).forEach(e => { if (Math.abs(e.getBoundingClientRect().left - L0) > 1) out.edges.push('L ' + s); }));
    ['.facts > :last-child', '.sched > .c10-12', '.faq > .c7-12', '.cta .contact', '.band'].forEach(s => document.querySelectorAll(s).forEach(e => { if (Math.abs(e.getBoundingClientRect().right - R0) > 1) out.edges.push('R ' + s); }));
    // schedule rows: cells that share a row have the same top and height
    const rows = {}; document.querySelectorAll('.sched > *').forEach(c => { const q = c.getBoundingClientRect(); const k = Math.round(q.top); (rows[k] = rows[k] || []).push(Math.round(q.height)); });
    Object.entries(rows).forEach(([k, hs]) => { if (Math.max(...hs) - Math.min(...hs) > 1) out.uneven.push(k + ': ' + hs.join('/')); });
    if (Object.keys(rows).length !== 7) out.uneven.push('rows ' + Object.keys(rows).length);
    // nothing spills out of its box
    document.querySelectorAll('.blk, .dh, .band, .qa, .fc, .top-copy, .cta > *').forEach(e => { if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.clipped.push(e.className + ': ' + e.textContent.slice(0, 40)); });
    const hb = document.querySelector('.top').getBoundingClientRect(), hc = document.querySelector('.top-copy').getBoundingClientRect();
    if (hc.top < hb.top + 8 || hc.bottom > hb.bottom - 8) out.clipped.push('header copy outside band');
    const fc = document.querySelector('.photo figcaption'); if (fc.getBoundingClientRect().height > 14) out.clipped.push('caption wraps');
    // smallest text
    document.querySelectorAll('.op *').forEach(e => { if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && !e.closest('svg')) out.min = Math.min(out.min, parseFloat(getComputedStyle(e).fontSize)); });
    out.min = +(out.min * .75).toFixed(2);
    out.sheets = sheets.length;
    return out;
  });
  await p.pdf({ path: pdf, format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  const sheets = await p.$$('.op');
  for (let i = 0; i < sheets.length; i++) await sheets[i].screenshot({ path: sheets.length > 1 ? png.replace(/\.png$/, '-p' + (i + 1) + '.png') : png });
  console.log(JSON.stringify(r)); await b.close();
})();
"""


def pw_dir():
    for d in (os.environ.get('ARENA_PW'), os.path.join(ROOT, '.ds-sync'), '/tmp/arena-pw'):
        if d and os.path.isdir(os.path.join(d, 'node_modules', 'playwright')):
            return d
    sys.exit('Playwright not found: set ARENA_PW to a folder with node_modules/playwright')


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    h = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), h)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def pdf_pages(path):
    data = open(path, 'rb').read()
    return len(re.findall(rb'/Type\s*/Page(?![a-z])', data))


def build(lang, port, pw):
    base = os.path.join(HERE, '%s-%s' % (NAME, lang))
    open(base + '.html', 'w', encoding='utf-8').write(page(lang))
    url = 'http://127.0.0.1:%d/%s/%s-%s.html' % (port, REL, NAME, lang)
    out = subprocess.run(['node', '-e', RENDER_JS, url, base + '.pdf', base + '.png'], capture_output=True, text=True, cwd=pw)
    if out.returncode:
        sys.exit(out.stderr)
    r = json.loads(out.stdout.strip().splitlines()[-1])
    pages = pdf_pages(base + '.pdf')
    ok = (pages == r['sheets'] and not r['over'] and not r['inner'] and not r['offgrid'] and not r['uneven'] and not r['clipped']
          and not r['edges'] and r['min'] >= 6.95)
    print('%s-%s  pages %d/%d | overflow %s %s | off-grid %s | edges %s | rows %s | clipped %s | min %spt | %s'
          % (NAME, lang, pages, r['sheets'], r['over'], r['inner'], r['offgrid'][:3], r['edges'], r['uneven'], r['clipped'][:3], r['min'], 'OK' if ok else 'FAIL'))
    return ok


if __name__ == '__main__':
    langs = [a for a in sys.argv[1:] if a in C] or list(C)
    httpd = serve()
    try:
        fails = [l for l in langs if not build(l, httpd.server_address[1], pw_dir())]
    finally:
        httpd.shutdown()
    if fails:
        sys.exit('FAILED: ' + ', '.join(fails))

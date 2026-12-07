"""Parent one-pager for AI Fundamentals for Students @ International School of Beijing (Jan 5 to 8, 2027); EN + CN.

Meeting-kit material (CONTENT-RULES §1 and §8): the hour-by-hour day lives here, never on the public site.
`kits/` is in .vercelignore, so nothing in this folder is served by arenaschool.org.

Outputs, next to this file (A4, one page per language):
  isb-ai-fundamentals-one-pager-{en,cn}.pdf   the sheet Jing Jing attaches to the bilingual email
  isb-ai-fundamentals-one-pager-{en,cn}.png   a 2x preview of the page (Chromium screenshot of the same render)
  isb-ai-fundamentals-one-pager-{en,cn}.html  the source the PDF is printed from

Reuses tools/one-pager/build.py: its icons, 12-column grid (10mm margins, 4mm gutters), base CSS (Newsreader and Geist,
navy palette, header band, section heads, closing band). The six existing one-pagers are untouched (this script only
imports that module).

Checks (the build fails on any of them; .claude/skills/format-audit/SKILL.md is the standard):
  layout   one PDF page, nothing overflows the sheet or its box, every grid item on the 12-column grid, no text under 7pt
  ink      from a 2x pixel scan, not from CSS boxes: every table cell, label, number square, fact, FAQ heading, highlight
           and band has its ink centered vertically within 1px (number squares and highlights also horizontally), and
           icons share a center line with the text beside them
  lines    no orphans (EN: last line of 2+ words; CN: 3+ characters), no CN line starting with closing punctuation,
           no break inside a date, time, or name (those are nowrap or non-breaking)
Chromium runs with --font-render-hinting=none: with hinting on (the Linux default) glyph advances are rounded and Geist
renders with uneven letter gaps ("s tudents") in both the PDF and the PNG.

The day schedule is a DRAFT for Jing Jing to confirm. Anything in [brackets] is still open and is highlighted on the
sheet so it cannot ship by accident.

  python3 kits/2027-01-isb-ai-fundamentals/build.py [en|cn ...] [--crops DIR]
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
import struct
import subprocess
import sys
import threading
import zlib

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
    """Open items stay in [brackets] and are highlighted, so a draft can't go out unnoticed. {phrase} never breaks."""
    s = re.sub(r'\{([^}]*)\}', r'<span class="nw">\1</span>', s)
    return re.sub(r'\[([^\]]+)\]', r'<mark class="tbc">[\1]</mark>', s)


def nw(s):
    return '<span class="nw">%s</span>' % s


# ---------------------------------------------------------------- copy
# Day names and wording: events/isb-winter-2027.html and -cn.html. Times: DRAFT, for Jing Jing to confirm.
# Campus-entry deadline: three days before the program starts (Jing Jing, Dec 7, 2026): Saturday, January 2, 2027.
C = {
 'en': dict(
   eyebrow='For families · Winter break 2027',
   h1='AI Fundamentals for Students <em>@ International School of Beijing</em>',
   lede='Four days at the end of winter break. Students learn AI tools and use them to turn an idea into a real product. No STEM background or coding needed.',
   cap='Demo day at the International School of Beijing, 2026',
   facts=[('calendar', 'When', 'Tuesday to Friday, %s' % nw('January 5 to 8, 2027'), '9:00 a.m. to 5:00 p.m. each day'),
          ('map-pin', 'Where', 'International School of Beijing', 'On the ISB campus'),
          ('graduation-cap', 'Who', 'Students in grades 6 to 12', 'No coding or STEM background needed'),
          ('users', 'Taught by', 'Co-founders %s and %s' % (nw('Jing Jing Yang'), nw('Phillip An')), 'In English, with Chinese support')],
   s1=('What your child does each day', 'Short lessons each morning, then project time with our team beside every student.'),
   s2=('Practical questions', 'Campus entry, lunch, laptops, and AI tools.'),
   kinds=dict(lesson='Lesson', proj='Project time', lunch='Lunch', share='Share', end='Day ends'),
   t=dict(lesson='9:00 a.m.', am='9:45 a.m.', lunch='12:00 p.m.', pm='1:00 p.m.', share='4:15 p.m.', end='5:00 p.m.'),
   days=[('Day 1 · Tue, Jan 5', 'Choose',
          'What makes a project worth making',
          'Pick something they care about: a sport, a cause, a hobby, or a subject.',
          'Write a one-page plan: who it’s for and what it does.',
          'Students share their plans.'),
         ('Day 2 · Wed, Jan 6', 'Interview and build',
          'Interviewing, and AI tools for building',
          'Talk to the people it’s for, and take notes.',
          'Make a first working version with AI coding tools.',
          'Students show their first versions.'),
         ('Day 3 · Thu, Jan 7', 'Test and design',
          'Testing with users, and design basics',
          'Classmates try it. Students decide what to fix and cut.',
          'Make the fixes, then name it and style it.',
          'Students show what changed, and why.'),
         ('Day 4 · Fri, Jan 8', 'Demo day',
          'Launching, and presenting your work',
          'Final fixes, then it goes live at its own link.',
          'Practice presenting.',
          '<b class="ct">2:00 p.m.</b>Students present, and families are welcome.')],
   lunch='Until 1:00 p.m. Students usually order food delivery; see “Is lunch provided?” below.',
   end='Pick-up time. We’ll confirm the demo day details with families closer to the day.',
   faq=[('shield-check', 'My child isn’t at ISB. How do they get on campus?',
         'They are very welcome. To enter campus, please send us the names of the adults who will drop off and pick up your child by %s.' % nw('Saturday, January 2')),
        ('utensils', 'Is lunch provided?',
         'Lunch is usually not provided, so students tend to order food delivery. There is also a café across the street, and our team can take students there if needed.'),
        ('laptop', 'Does my child need to bring a laptop?',
         'No. ISB provides laptops that can access the apps we use. Students who would rather use their own laptop need a VPN installed on it before the first day.'),
        ('credit-card', 'Will we need to pay for any AI tools?',
         'Some AI tools are included in the program. Your child may ask you about subscribing to an AI tool of their own; that is optional and entirely at your discretion.'),
        ('code', 'Does my child need to know how to code?',
         'No. Students use AI coding tools to make their project, learn how it works, and make every decision along the way.'),
        ('rocket', 'What is the outcome after the four days?',
         'A working project or tool, presented in full at demo day, that your child can keep building on.')],
   cta=('Questions? Just reply to our email.', 'Our team is happy to help with anything not covered here.'),
 ),
 'cn': dict(
   eyebrow='写给家长 · 2027年寒假',
   h1='学生AI基础营 · <em>北京顺义国际学校</em>',
   lede='寒假的最后四天，学生学会使用AI工具，并用它们把一个想法做成真正能用的产品。不是理科生、没有编程基础，也完全可以。',
   cap='北京顺义国际学校路演日，2026年',
   facts=[('calendar', '时间', '2027年1月5日至8日（周二至周五）', '每天9:00至17:00'),
          ('map-pin', '地点', '北京顺义国际学校', '在 ISB 校园内'),
          ('graduation-cap', '对象', '初高中学生', '无需编程或理科基础'),
          ('users', '授课', '联合创始人羊筱涵、安广宁', '英文授课，提供中文支持')],
   s1=('孩子每天做什么', '每天上午是简短的讲解，之后是动手做项目的时间，我们的团队在每个学生身边。'),
   s2=('家长关心的几件事', '进校登记、午餐、电脑与AI工具。'),
   kinds=dict(lesson='讲解', proj='项目时间', lunch='午餐', share='当天分享', end='放学'),
   t=dict(lesson='9:00', am='9:45', lunch='12:00', pm='13:00', share='16:15', end='17:00'),
   days=[('第1天 · 1月5日（周二）', '选定项目',
          '什么样的项目值得做',
          '{选一件自己在意的事：}{运动、公益、爱好，}{或一门喜欢的学科。}',
          '{写成一页纸的计划：}{为谁而做、}{解决什么问题、}{第一版做什么。}',
          '分享各自的计划。'),
         ('第2天 · 1月6日（周三）', '访谈与第一版',
          '{怎样做访谈，}{怎样用AI工具动手做}',
          '{访谈项目要服务的人，}{记下访谈笔记。}',
          '{用AI编程工具，}{做出第一个}{能运行的版本。}',
          '展示各自的第一版。'),
         ('第3天 · 1月7日（周四）', '试用与设计',
          '{怎样请人试用，}{以及设计的基本功}',
          '{请同学试用，}{决定哪里要改、}{哪里要砍。}',
          '{把要改的改好，}{再起名字、}{定风格。}',
          '讲讲改了什么、为什么改。'),
         ('第4天 · 1月8日（周五）', '路演日',
          '{怎样上线，}{怎样上台展示}',
          '{最后修改，}{项目上线，}{有了自己的链接。}',
          '一起排练展示。',
          '<b class="ct">14:00</b>{学生上台展示项目，}{欢迎家长到场。}')],
   lunch='到13:00结束。学生一般点外卖，详见下方关于午餐的问题。',
   end='家长来接孩子。路演日的具体安排，我们会在临近时通知各位家长。',
   faq=[('shield-check', '孩子不是 ISB 的学生，怎么进校园？',
         '{非常欢迎！}{进校园需要提前登记：}{请在1月2日（周六）前，}{把负责接送孩子的}{大人的姓名发给我们。}'),
        ('utensils', '提供午餐吗？',
         '一般不提供，学生通常点外卖。学校对面也有一家咖啡馆，如有需要，我们的团队可以带学生过去。'),
        ('laptop', '需要自带电脑吗？',
         '不需要。ISB 会提供笔记本电脑，可以正常使用课上用到的应用。如果孩子想用自己的电脑，请提前在电脑上装好VPN。'),
        ('credit-card', '需要为AI工具另外付费吗？',
         '课程包含部分AI工具。孩子可能会和您商量，想自己订阅{某个AI工具；}这完全自愿，{由您决定。}'),
        ('code', '孩子需要会写代码吗？',
         '不需要。学生用AI编程工具做项目，弄懂它怎么运作，一路上{每个决定}都由自己拍板。'),
        ('rocket', '四天下来，最终成果是什么？',
         '一个能用的项目或工具，{会在路演日完整地展示出来；}{课程结束后，}{孩子还可以继续完善。}')],
   cta=('还有问题？直接回复我们的邮件就好。', '这里没写到的事，我们的团队都乐意解答。'),
 ),
}
MAIL, WEB = 'contact@arenaschool.org', 'arenaschool.org'


# ---------------------------------------------------------------- markup
def header(lang):
    c, L = C[lang], OP.L[lang]
    return ('<header class="top"><div class="g12 topgrid"><div class="c1-8 top-copy" data-o="hdr">'
            '<div class="brandrow"><img class="wm" src="/logos/arena/wordmark-ivory-1600.png" alt="Arena School" /><span class="bsep"></span>'
            '<span class="bmem"><span class="blab">%s</span><img src="/logos/partners/anthropic.svg" alt="Anthropic Startup Program" style="height:2.2mm" />'
            '<img src="/logos/partners/openai.svg" alt="OpenAI Partner Network" style="height:4mm" /></span></div>'
            '<span class="eyebrow">%s</span><h1>%s</h1><p class="lede">%s</p></div></div>'
            '<figure class="photo"><img src="/photos/isb-2026/pitch-duo-1600.webp" alt="" /><figcaption>%s</figcaption></figure></header>'
            % (L['member'], c['eyebrow'], c['h1'], c['lede'], c['cap']))


def facts(lang):
    """Two rows of two: icon disc, label, then the value over one supporting line; every part centered on one line."""
    cells = ''.join('<div class="%s fc" data-o="facts"><span class="fi" data-o="fi%d">%s</span><div class="fv"><span class="flab" data-o="fl%d">%s</span><b>%s</b><span class="s">%s</span></div></div>'
                    % (sp, n, ic(i), n, k, v, s) for n, (sp, (i, k, v, s)) in enumerate(zip(['c1-6', 'c7-12'] * 2, C[lang]['facts'])))
    return '<section class="facts g12">%s</section>' % cells


def shead(n, title, dek):
    return ('<div class="g12"><div class="sh c1-12"><span class="num" data-o="n%d"><span data-o="nt%d">%02d</span></span><div class="sht"><h2>%s</h2><p>%s</p></div></div></div>'
            % (n, n, n, title, dek))


def schedule(lang):
    """One table: a time column, then one column per day. Lunch and the end of the day span all four days."""
    c = C[lang]
    k, t = c['kinds'], c['t']
    ci = lambda r, j, x: '<div class="ci" data-o="c%d-%d">%s</div>' % (r, j, x)   # cell content; the optical pass may nudge it
    head = ''.join('<th class="dh%s">%s</th>' % (' d4' if j == 3 else '', ci(0, j + 1, '<span class="dn">%s</span><b>%s</b>' % (d[0], d[1])))
                   for j, d in enumerate(c['days']))
    tm = lambda r, key, kind: '<th class="tm">%s</th>' % ci(r, 0, '<i>%s</i><span>%s</span>' % (t[key], k[kind]))
    row = lambda r, cls, key, kind, idx: ('<tr class="%s">%s%s</tr>' % (cls, tm(r, key, kind), ''.join(
        '<td%s>%s</td>' % (' class="final"' if (idx == 5 and j == 3) else '', ci(r, j + 1, tbc(d[idx]))) for j, d in enumerate(c['days']))))
    span = lambda r, cls, key, kind, txt: '<tr class="%s">%s<td colspan="4">%s</td></tr>' % (cls, tm(r, key, kind), ci(r, 1, txt))
    return ('<div class="g12"><div class="c1-12"><table class="tt"><colgroup><col class="c0" /><col /><col /><col /><col /></colgroup>'
            '<thead><tr><th class="corner"></th>%s</tr></thead><tbody>%s%s%s%s%s%s</tbody></table></div></div>'
            % (head, row(1, 'lesson', 'lesson', 'lesson', 2), row(2, 'proj', 'am', 'proj', 3), span(3, 'lunch', 'lunch', 'lunch', c['lunch']),
               row(4, 'proj', 'pm', 'proj', 4), row(5, 'share', 'share', 'share', 5), span(6, 'end', 'end', 'end', c['end'])))


def faq(lang):
    items = ''.join('<div class="%s qa"><div class="qh"><span class="qi" data-o="q%d">%s</span><b>%s</b></div><p>%s</p></div>' % (sp, n, ic(i), q, tbc(a))
                    for n, (sp, (i, q, a)) in enumerate(zip(['c1-6', 'c7-12'] * 3, C[lang]['faq'])))
    return '<div class="g12 faq">%s</div>' % items


def footer(lang):
    h, p = C[lang]['cta']
    return ('<footer class="cta g12"><div class="c1-8" data-o="cta0"><h2>%s</h2><p>%s</p></div><div class="c9-12 contact" data-o="cta1"><b>%s</b><span>%s</span></div></footer>'
            % (h, p, MAIL, WEB))


def page(lang, corr=None):
    cn = lang == 'cn'
    c = C[lang]
    fonts = '<link rel="stylesheet" href="/fonts/gf.css" />' + ('<link rel="stylesheet" href="/fonts/zh/zh.css?v=2" /><link rel="stylesheet" href="/fonts/zh/zh-fallback.css" />' if cn else '')
    serif = ("'Newsreader', 'Arena Serif SC', 'Noto Serif SC', 'Songti SC', Georgia, serif" if cn else "'Newsreader', Georgia, serif")
    root = re.search(r'(?s):root\s*\{.*?\n\}', open(os.path.join(ROOT, 'css', 'pro.css'), encoding='utf-8').read()).group(0)
    body = ('<section class="sec">%s%s</section><section class="sec">%s%s</section>'
            % (shead(1, *c['s1']), schedule(lang), shead(2, *c['s2']), faq(lang)))
    jj = '<!-- JJ review: CN copy for the ISB winter one-pager (Dec 2026) -->\n' if cn else ''
    return ('<!doctype html>\n<html lang="%s">\n<head>\n<meta charset="utf-8" />\n<title>%s</title>\n%s%s\n<style>\n%s\n%s\n%s\n</style>\n</head>\n<body>\n'
            '<main class="op kit">\n%s\n%s\n<div class="body">%s</div>\n%s\n</main>\n%s</body>\n</html>\n'
            % ('zh-CN' if cn else 'en', '学生AI基础营 · 家长须知' if cn else 'AI Fundamentals for Students: family one-pager', jj, fonts, root,
               OP.CSS.replace('SERIF', serif), KIT_CSS.replace('SERIF', serif) + optical_css(corr), header(lang), facts(lang), body, footer(lang), ZH_WORDS if cn else ''))


# Chinese has no spaces, so the browser may break a line inside a word (工/具, 应/用). Wrap every word the ICU segmenter
# finds in a no-break span; lines then break only between words (and the browser still never starts a line with ，。).
ZH_WORDS = r"""<script>
(() => { const seg = new Intl.Segmenter('zh', { granularity: 'word' });
  const w = document.createTreeWalker(document.querySelector('.op'), NodeFilter.SHOW_TEXT, { acceptNode: n =>
    /[\u4e00-\u9fff]/.test(n.data) && !n.parentElement.closest('svg, .nw, .zw') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  nodes.forEach(n => { const f = document.createDocumentFragment();
    for (const { segment, isWordLike } of seg.segment(n.data)) {
      if (isWordLike && segment.length > 1 && /[\u4e00-\u9fff]/.test(segment)) { const s = document.createElement('span'); s.className = 'zw'; s.textContent = segment; f.appendChild(s); }
      else f.appendChild(document.createTextNode(segment)); }
    n.replaceWith(f); });
})();
</script>
"""


def optical_css(corr):
    """Measured optical nudges (CSS px), written by the build's ink pass; transforms only, so layout never moves."""
    if not corr:
        return ''
    rules = ''.join('[data-o="%s"] { transform: translate(%.2fpx, %.2fpx); }\n' % (k, dx, dy) for k, (dx, dy) in sorted(corr.items()) if abs(dx) + abs(dy) >= .05)
    return '\n/* optical centering: measured from the 2x render by build.py (ink top to baseline; CN by full ink) */\n' + rules


KIT_CSS = r"""
.kit { --tx: #1E2740; --tx-2: #3A4466; }
body { color: var(--tx); }
:lang(zh) body { font-family: 'Arena Sans SC Punct', 'Geist', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', system-ui, sans-serif; }
.nw, .zw { white-space: nowrap; }
/* header: the v2 navy band with the demo-day photo on the right */
.kit .top { height: 47mm; }
.kit .brandrow { margin-bottom: 3mm; }
.kit .top h1 { margin: 1.4mm 0 2.4mm; font-size: 19pt; line-height: 1.1; max-width: 118mm; }
.kit .top h1 em { white-space: nowrap; }
.kit .photo { left: 104mm; }
.kit .lede { max-width: 112mm; }
:lang(zh) .kit .top h1 { font-size: 21pt; line-height: 1.3; } :lang(zh) .kit .top h1 em { font-style: normal; }
/* key facts: two rows of two; icon disc, label, value over one line, all centered on the row */
.facts { padding-top: 3.2mm; padding-bottom: 3.2mm; row-gap: 2.6mm; background: #F6F7FA; border-bottom: 1px solid var(--pro-line); align-items: center; }
.fc { display: grid; grid-template-columns: 8mm minmax(0, 1fr); column-gap: 3mm; align-items: center; min-width: 0; }
.fi { width: 8mm; height: 8mm; border-radius: 50%; display: grid; place-items: center; background: #fff; border: 1px solid var(--pro-line-2); }
.fi .ic { width: 4.2mm; height: 4.2mm; }
/* label and value share one baseline; the supporting line sits under the value */
.fv { display: grid; grid-template-columns: 15.5mm minmax(0, 1fr); column-gap: 2mm; row-gap: .4mm; align-items: baseline; }
:lang(zh) .fv { grid-template-columns: 9mm minmax(0, 1fr); }
.flab { grid-row: 1; font: 600 7.2pt/1.2 'Geist', system-ui, sans-serif; letter-spacing: .1em; text-transform: uppercase; color: var(--pro-action); white-space: nowrap; }
:lang(zh) .flab { letter-spacing: .04em; font-size: 7.8pt; }
.fv b { grid-row: 1; grid-column: 2; font: 600 8.8pt/1.3 'Geist', system-ui, sans-serif; color: var(--pro-ink); }
:lang(zh) .fv b { font: 600 9.2pt/1.35 SERIF; }
.fv .s { grid-row: 2; grid-column: 2; font-size: 8pt; line-height: 1.35; color: var(--tx-2); }
/* body: two sections, even gaps */
.kit .body { padding: 2.6mm 0 2.6mm; justify-content: space-evenly; }
.kit .sh { margin-bottom: 2.8mm; }
.kit .sht h2 { font-size: 14pt; }
.kit .sht p { font-size: 8.4pt; color: var(--tx-2); }
/* the schedule table */
.tt { width: 100%; border-collapse: collapse; table-layout: fixed; }
.tt col.c0 { width: 21mm; }
:lang(zh) .tt col.c0 { width: 18mm; }
.tt th, .tt td { text-wrap: pretty; padding: 1.9mm 2.4mm; vertical-align: middle; text-align: left; font-weight: 400; border-bottom: 1px solid var(--pro-line); }
.tt td { font-size: 8.4pt; line-height: 1.38; color: var(--tx); }
:lang(zh) .tt td { font-size: 8.6pt; line-height: 1.45; }
.tt td, .tt th.dh { border-left: 1px solid var(--pro-line); }
.tt thead th { padding: 2.2mm 2.6mm 2.4mm; border-bottom: 1px solid var(--pro-line-2); }
.tt thead th.dh { border-top: 3px solid var(--pro-action); background: color-mix(in srgb, var(--pro-action) 7%, #fff); border-left-color: #fff; }
.tt thead th.corner { border-bottom-color: var(--pro-line-2); }
.dh .dn { display: block; font: 600 7.2pt/1.2 'Geist', system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: var(--pro-action); white-space: nowrap; }
:lang(zh) .dh .dn { letter-spacing: .02em; font-size: 7.8pt; }
.dh b { display: block; margin-top: .9mm; font: 500 12pt/1.15 SERIF; color: var(--pro-ink); white-space: nowrap; }
.tt thead th.d4 { background: #0B1A4A; border-top-color: #0B1A4A; } .d4 .dn { color: #C9D6F2; } .d4 b { color: #fff; }
.tm i { display: block; font: 700 8.4pt/1.2 'Geist', system-ui, sans-serif; font-style: normal; color: var(--pro-action); white-space: nowrap; }
.tm .ci > span { display: block; margin-top: .4mm; font-size: 7.8pt; line-height: 1.2; color: var(--tx-2); white-space: nowrap; }
.tt tr.lesson td { font: 500 9.4pt/1.28 SERIF; color: var(--pro-ink); }
:lang(zh) .tt tr.lesson td { font-weight: 500; font-size: 9.4pt; line-height: 1.45; }
.tt tr.lunch th, .tt tr.lunch td { background: #F3F5FA; }
.tt tr.lunch td, .tt tr.end td { border-left-color: transparent; }
.tt tr.end th, .tt tr.end td { border-bottom: 0; }
.tt td.final { background: #0B1A4A; color: #fff; border-left-color: #0B1A4A; }
.ct { display: block; margin-bottom: .5mm; font: 700 8.4pt/1.2 'Geist', system-ui, sans-serif; color: #C9D6F2; white-space: nowrap; }
/* FAQ: three rows of two, hairline above each */
.faq { row-gap: 3mm; align-items: start; }
.qa { padding-top: 2.4mm; border-top: 1px solid var(--pro-line); min-width: 0; }
.qh { display: flex; align-items: center; gap: 2.2mm; margin-bottom: 1.2mm; }
.qh .ic { width: 4.6mm; height: 4.6mm; display: block; } .qi { flex: none; display: block; }
.num > span { display: block; }
.qh b { font: 500 10.2pt/1.25 SERIF; color: var(--pro-ink); }
:lang(zh) .qh b { font-weight: 600; font-size: 10pt; }
.qa p { text-wrap: pretty; margin: 0; padding-left: 6.8mm; font-size: 8.6pt; line-height: 1.45; color: var(--tx); }
:lang(zh) .qa p { line-height: 1.55; }
/* open items, highlighted until confirmed */
mark.tbc { white-space: nowrap; background: #FFE58A; color: #3A2A00; padding: .25mm .7mm; border-radius: .6mm; }
.kit .cta { padding-top: 4.4mm; padding-bottom: 4.4mm; }
.kit .cta p { font-size: 8.4pt; }
.kit .sec + .sec { padding-top: 2mm; }
"""


RENDER_JS = r"""
const { chromium } = require('playwright');
(async () => {
  const [src, pdf, png, crops] = process.argv.slice(1);
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] });
  const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  await p.emulateMedia({ media: 'print' });
  await p.goto(src, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => {
    const out = { over: [], inner: [], offgrid: [], clipped: [], edges: [], min: 99, lines: [], multi: [], ink: [] };
    const R = e => { const q = e.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height }; };
    const m = document.querySelector('.op'), H = m.getBoundingClientRect().height;
    const sum = [...m.children].reduce((a, k) => a + k.getBoundingClientRect().height, 0);
    if (sum - H > 1) out.over.push(Math.round(sum - H));
    const bd = m.querySelector('.body');
    const need = [...bd.children].reduce((a, k) => a + k.scrollHeight, 0) + parseFloat(getComputedStyle(bd).paddingTop) + parseFloat(getComputedStyle(bd).paddingBottom);
    if (need - bd.clientHeight > 1) out.inner.push(Math.round(need - bd.clientHeight));
    out.slack = Math.round(bd.clientHeight - need);
    // breathing room between the stacked blocks (at least 3mm = 11px)
    const Y = (sel, edge) => document.querySelector(sel).getBoundingClientRect()[edge];
    const qas = [...document.querySelectorAll('.qa')], lastQa = Math.max(...qas.map(e => e.getBoundingClientRect().bottom));
    [['facts to section 1', Y('.facts', 'bottom'), Y('.body .sec:first-child .sh', 'top')], ['schedule to section 2', Y('.tt', 'bottom'), Y('.body .sec:last-child .sh', 'top')],
     ['FAQ to footer', lastQa, Y('.cta', 'top')]].forEach(([n, a, b2]) => { if (b2 - a < 11) out.clipped.push('tight gap ' + n + ': ' + (b2 - a).toFixed(1) + 'px'); });
    // grid
    const g = document.querySelector('.body .g12'), gr = g.getBoundingClientRect(), cs = getComputedStyle(g);
    const cols = cs.gridTemplateColumns.split(' ').map(parseFloat), gap = parseFloat(cs.columnGap), pl = parseFloat(cs.paddingLeft);
    const starts = [], ends = []; let x = gr.left + pl; cols.forEach(w => { starts.push(x); ends.push(x + w); x += w + gap; });
    document.querySelectorAll('.g12 > *').forEach(c => { const q = c.getBoundingClientRect(); if (!q.width) return;
      if (!starts.some(s => Math.abs(s - q.left) < .6) || !ends.some(e => Math.abs(e - q.right) < .6)) out.offgrid.push((c.className || c.tagName) + ' ' + q.left.toFixed(1) + '-' + q.right.toFixed(1)); });
    const L0 = starts[0], R0 = ends[11];
    ['.top-copy', '.sh', '.facts > .c1-6', '.tt', '.faq > .c1-6', '.cta > :first-child'].forEach(s => document.querySelectorAll(s).forEach(e => { if (Math.abs(e.getBoundingClientRect().left - L0) > 1) out.edges.push('L ' + s); }));
    ['.facts > .c7-12', '.tt', '.faq > .c7-12', '.cta .contact'].forEach(s => document.querySelectorAll(s).forEach(e => { if (Math.abs(e.getBoundingClientRect().right - R0) > 1) out.edges.push('R ' + s); }));
    document.querySelectorAll('.tt th, .tt td, .fc, .qa, .top-copy, .cta > *, mark').forEach(e => { if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.clipped.push(e.className + ': ' + e.textContent.slice(0, 40)); });
    const hb = document.querySelector('.top').getBoundingClientRect(), hc = document.querySelector('.top-copy').getBoundingClientRect();
    if (hc.top < hb.top + 8 || hc.bottom > hb.bottom - 8) out.clipped.push('header copy outside band');
    document.querySelectorAll('.op *').forEach(e => { if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && !e.closest('svg')) out.min = Math.min(out.min, parseFloat(getComputedStyle(e).fontSize)); });
    out.min = +(out.min * .75).toFixed(2);
    // lines: every text block, split into rendered lines by character position
    const cn = document.documentElement.lang.startsWith('zh');
    const isBlock = e => !/^inline/.test(getComputedStyle(e).display);
    const ownText = e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim());
    const blocks = [...document.querySelectorAll('.op *')].filter(e => isBlock(e) && !e.closest('svg') && e.textContent.trim() &&
      (ownText(e) || ![...e.querySelectorAll('*')].some(k => isBlock(k) && !k.closest('svg') && k.textContent.trim())));
    const open = '，。、：；？！）」”』》';
    blocks.forEach(e => {
      const rows = []; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { for (let i = 0; i < n.length; i++) { const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1);
        const rc = rg.getClientRects()[0]; if (!rc || !rc.width) continue; const y = rc.top + rc.height / 2;
        let row = rows.find(r => Math.abs(r.y - y) < rc.height * .45); if (!row) rows.push(row = { y, t: '' }); row.t += n.data[i]; } }
      rows.sort((a, b) => a.y - b.y);
      const id = (e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 34);
      if (rows.length > 1) {
        out.multi.push(rows.length + ' ' + id);
        const last = rows[rows.length - 1].t.trim();
        if (cn) { const hz = last.replace(/[，。、：；？！（）“”\s\[\]]/g, ''); if (hz.length < 3) out.lines.push('orphan "' + last + '" in ' + id);
          rows.slice(1).forEach(r => { if (open.includes(r.t.trim()[0])) out.lines.push('line starts with punctuation "' + r.t.trim().slice(0, 6) + '" in ' + id); }); }
        else if (last.split(/\s+/).filter(Boolean).length < 2) out.lines.push('orphan "' + last + '" in ' + id);
      }
    });
    // ink targets. Text is centered optically: from the top of its ink to the baseline of its last line (descenders
    // hang, so cells in one row keep one baseline). v = vertical centering in a box; hv = both axes, pure ink (digits,
    // highlights); pair = two items whose centers share a line.
    const ink = out.ink;
    const base = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, last = null; while ((n = w.nextNode())) if (n.data.trim()) last = n;
      if (!last) return null; const mk = document.createElement('span'); mk.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      last.parentNode.insertBefore(mk, last.nextSibling); const y = mk.getBoundingClientRect().top; mk.remove(); return y; };
    const B = el => ({ r: R(el), base: cn ? null : base(el) });
    const O = el => el.dataset.o;
    document.querySelectorAll('.tt th:not(.corner), .tt td').forEach(e => { const q = R(e), top = parseFloat(getComputedStyle(e).borderTopWidth);
      ink.push({ id: 'cell ' + e.textContent.trim().slice(0, 26), mode: 'v', o: O(e.querySelector('.ci')), r: { x: q.x + 2, y: q.y + top + 1, w: q.w - 4, h: q.h - top - 2 }, base: cn ? null : base(e) }); });
    document.querySelectorAll('.num').forEach(e => ink.push({ id: 'num ' + e.textContent, mode: 'hv', o: O(e.firstElementChild), r: R(e) }));
    document.querySelectorAll('mark.tbc').forEach(e => ink.push({ id: 'highlight ' + e.textContent, mode: 'hv', r: R(e), tol: 1.5 }));
    document.querySelectorAll('.sh').forEach(e => ink.push({ id: 'section head ' + e.textContent.slice(0, 20), mode: 'pair', o: O(e.querySelector('.num')), a: { r: R(e.querySelector('.num')) }, b: B(e.querySelector('.sht')) }));
    document.querySelectorAll('.fc').forEach(e => { ink.push({ id: 'fact icon/text ' + e.textContent.slice(0, 16), mode: 'pair', o: O(e.querySelector('.fi')), a: { r: R(e.querySelector('.fi')) }, b: B(e.querySelector('.fv')) });
      ink.push({ id: 'fact label/value ' + e.textContent.slice(0, 16), mode: 'pair', o: O(e.querySelector('.flab')), a: B(e.querySelector('.flab')), b: B(e.querySelector('.fv b')) }); });
    const fs = R(document.querySelector('.facts'));
    ink.push({ id: 'facts strip', mode: 'v', o: 'facts', r: { x: fs.x + 4, y: fs.y + 1, w: fs.w - 8, h: fs.h - 3 } });
    const fcs = [...document.querySelectorAll('.fc')]; [[0, 1], [2, 3]].forEach(([i, j]) => ink.push({ id: 'facts row ' + i, mode: 'pair', a: B(fcs[i].querySelector('.fv')), b: B(fcs[j].querySelector('.fv')) }));
    document.querySelectorAll('.qh').forEach(e => ink.push({ id: 'faq icon ' + e.textContent.slice(0, 20), mode: 'pair', o: O(e.querySelector('.qi')), a: { r: R(e.querySelector('.qi')) }, b: B(e.querySelector('b')) }));
    const ct = R(document.querySelector('.cta')); document.querySelectorAll('.cta > *').forEach(e => { const q = R(e);
      ink.push({ id: 'cta ' + e.textContent.slice(0, 16), mode: 'v', o: O(e), r: { x: q.x, y: ct.y + 1, w: q.w, h: ct.h - 2 }, base: cn ? null : base(e) }); });
    const tp = R(document.querySelector('.top')); ink.push({ id: 'header copy', mode: 'v', o: 'hdr', r: { x: tp.x + 30, y: tp.y + 1, w: 360, h: tp.h - 2 }, base: cn ? null : base(document.querySelector('.top .lede')) });
    return out;
  });
  await p.pdf({ path: pdf, format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await p.locator('.op').screenshot({ path: png });
  if (crops) { const fs = require('fs'); fs.mkdirSync(crops, { recursive: true });
    for (const [nm, sel] of [['header', '.top'], ['facts', '.facts'], ['schedule', '.body .sec:first-child'], ['faq', '.body .sec:last-child'], ['footer', '.cta']])
      await p.locator(sel).screenshot({ path: crops + '/' + nm + '.png' }); }
  console.log(JSON.stringify(r)); await b.close();
})();
"""


# ---------------------------------------------------------------- ink measurement (stdlib PNG decoder, no PIL)
def read_png(path):
    data = open(path, 'rb').read()
    pos, idat, w = 8, b'', 0
    while pos < len(data):
        n, typ = struct.unpack('>I4s', data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + n]
        if typ == b'IHDR':
            w, h, depth, ctype = struct.unpack('>IIBB', chunk[:10])
            bpp = {2: 3, 6: 4}[ctype]
        elif typ == b'IDAT':
            idat += chunk
        pos += 12 + n
    raw, stride = zlib.decompress(idat), w * bpp
    rows, prev = [], bytearray(stride)
    for y in range(h):
        f, line = raw[y * (stride + 1)], bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for i in range(stride):
            a = line[i - bpp] if i >= bpp else 0
            b, c = prev[i], (prev[i - bpp] if i >= bpp else 0)
            if f == 1:
                line[i] = (line[i] + a) & 255
            elif f == 2:
                line[i] = (line[i] + b) & 255
            elif f == 3:
                line[i] = (line[i] + (a + b) // 2) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(bytes(line))
        prev = line
    return w, h, bpp, rows


def ink_box(img, r, scale=2):
    """Bounding box (device px) of pixels that differ from the region's dominant color."""
    w, h, bpp, rows = img
    x0, y0 = max(0, int(round(r['x'] * scale))), max(0, int(round(r['y'] * scale)))
    x1, y1 = min(w, int(round((r['x'] + r['w']) * scale))), min(h, int(round((r['y'] + r['h']) * scale)))
    counts = {}
    for y in range(y0, y1, 3):
        row = rows[y]
        for x in range(x0, x1, 3):
            k = row[x * bpp:x * bpp + 3]
            counts[k] = counts.get(k, 0) + 1
    bg = max(counts, key=counts.get)
    found = None
    for y in range(y0, y1):
        row = rows[y]
        for x in range(x0, x1):
            p = row[x * bpp:x * bpp + 3]
            if abs(p[0] - bg[0]) + abs(p[1] - bg[1]) + abs(p[2] - bg[2]) > 60:
                if found is None:
                    found = [x, y, x, y]
                else:
                    found[0], found[1], found[2], found[3] = min(found[0], x), min(found[1], y), max(found[2], x), max(found[3], y)
    return (x0, y0, x1, y1), found


def ink_checks(png, targets, scale=2):
    """Returns (problems, nudges): nudges are the (dx, dy) CSS px that would center each mover."""
    img = read_png(png)
    bad, nudge = [], {}

    def span(t):
        _, f = ink_box(img, t['r'], scale)
        if not f:
            return None
        return f[1], (t['base'] * scale if t.get('base') is not None else f[3] + 1)

    def add(t, dx, dy):
        if t.get('o'):
            ox, oy = nudge.get(t['o'], (0, 0))
            nudge[t['o']] = (ox + dx, oy + dy)

    for t in targets:
        tol = t.get('tol', 1) * scale
        if t['mode'] in ('v', 'hv'):
            (x0, y0, x1, y1), f = ink_box(img, t['r'], scale)
            if not f:
                continue
            bottom = t['base'] * scale if t.get('base') is not None else f[3] + 1
            top, bot = f[1] - y0, y1 - bottom
            dx = 0
            if abs(top - bot) > tol:
                bad.append('%s: %.1fpx above, %.1fpx below' % (t['id'], top / scale, bot / scale))
            if t['mode'] == 'hv':
                lf, rt = f[0] - x0, x1 - (f[2] + 1)
                dx = (rt - lf) / 2 / scale
                if abs(lf - rt) > tol:
                    bad.append('%s: %.1fpx left, %.1fpx right' % (t['id'], lf / scale, rt / scale))
            add(t, dx, (bot - top) / 2 / scale)
        else:
            a, b = span(t['a']), span(t['b'])
            if a and b:
                d = (b[0] + b[1]) / 2 - (a[0] + a[1]) / 2
                if abs(d) > tol:
                    bad.append('%s: centers %.1fpx apart (first is %s)' % (t['id'], abs(d) / scale, 'higher' if d > 0 else 'lower'))
                add(t, 0, d / scale)
    return bad, nudge


def pw_dir():
    for d in (os.environ.get('ARENA_PW'), os.path.join(ROOT, '.ds-sync'), '/tmp/arena-pw'):
        if d and os.path.isdir(os.path.join(d, 'node_modules', 'playwright')):
            return d
    sys.exit('Playwright not found: set ARENA_PW to a folder with node_modules/playwright')


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def pdf_pages(path):
    return len(re.findall(rb'/Type\s*/Page(?![a-z])', open(path, 'rb').read()))


def render(lang, port, pw, corr, crops=None):
    base = os.path.join(HERE, '%s-%s' % (NAME, lang))
    open(base + '.html', 'w', encoding='utf-8').write(page(lang, corr))
    url = 'http://127.0.0.1:%d/%s/%s-%s.html' % (port, REL, NAME, lang)
    args = ['node', '-e', RENDER_JS, url, base + '.pdf', base + '.png'] + ([os.path.join(crops, lang)] if crops else [])
    out = subprocess.run(args, capture_output=True, text=True, cwd=pw)
    if out.returncode:
        sys.exit(out.stderr)
    r = json.loads(out.stdout.strip().splitlines()[-1])
    bad, nudge = ink_checks(base + '.png', r['ink'])
    return base, r, bad, nudge


def build(lang, port, pw, crops=None):
    """Render, measure the ink, write the measured nudges into the page, and re-render until every target is within 1px."""
    corr, first = {}, None
    for rnd in range(4):
        base, r, bad, nudge = render(lang, port, pw, corr, crops)
        first = bad if first is None else first
        if not bad:
            break
        for k, (dx, dy) in nudge.items():
            ox, oy = corr.get(k, (0, 0))
            corr[k] = (round(ox + dx, 2), round(oy + dy, 2))
    pages = pdf_pages(base + '.pdf')
    ok = (pages == 1 and not r['over'] and not r['inner'] and not r['offgrid'] and not r['clipped'] and not r['edges']
          and r['min'] >= 6.95 and not r['lines'] and not bad)
    print('%s-%s  pages %d | overflow %s %s (slack %spx) | off-grid %s | edges %s | clipped %s | min %spt | ink: %d off before the optical pass, %d after %d render(s) | %s'
          % (NAME, lang, pages, r['over'], r['inner'], r['slack'], r['offgrid'][:3], r['edges'], r['clipped'][:3], r['min'], len(first), len(bad), rnd + 1, 'OK' if ok else 'FAIL'))
    for x in r['lines']:
        print('   lines: ' + x)
    for x in bad:
        print('   ink:   ' + x)
    if '-v' in sys.argv:
        print('   before the optical pass:\n     ' + '\n     '.join(first))
        print('   nudges (px): ' + ', '.join('%s %+.1f/%+.1f' % (k, dx, dy) for k, (dx, dy) in sorted(corr.items())))
        print('   multi-line blocks:\n     ' + '\n     '.join(r['multi']))
    return ok


if __name__ == '__main__':
    langs = [a for a in sys.argv[1:] if a in C] or list(C)
    crops = sys.argv[sys.argv.index('--crops') + 1] if '--crops' in sys.argv else None
    httpd = serve()
    try:
        fails = [l for l in langs if not build(l, httpd.server_address[1], pw_dir(), crops)]
    finally:
        httpd.shutdown()
    if fails:
        sys.exit('FAILED: ' + ', '.join(fails))

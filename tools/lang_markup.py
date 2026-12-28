"""Open the site in the visitor's language: an inline <script data-lang> on every EN/CN page, plus hreflang tags.

A link to a Chinese page always opens in Chinese: -cn pages never redirect. Only English pages do, because their addresses
are also the site's plain ones (arenaschool.org, /about). There the language is chosen before first paint (REDIRECT below):
  1. ?lang=en or ?lang=zh in the address (use ?lang=en to share a link that must stay in English)
  2. the last EN/中文 toggle click, kept in localStorage "arena.lang"
  3. the first Chinese or English entry in navigator.languages (any zh variant is Chinese)
  4. English
It acts only when somebody arrives from outside the site: never on a click inside it, Back, or a reload, never in an
iframe, never for crawlers and link-preview bots, and never on localhost (so audits and previews see the page asked for).

Which pages: an English page moves to its twin only if both files exist here at build time. Left out on purpose: FORMS below,
and every noindex page not in UNLISTED_OK (enrollment, payment, recording and any private page added later). Pages left
out still remember a toggle click. decks/, talks/ and zero-to-launch/lux-scholar/ are not touched, except the pages with
the site header (site_nav.INCLUDE). hreflang goes on indexable pairs that have canonical tags; x-default is English.
  python3 tools/lang_markup.py            write
  python3 tools/lang_markup.py --check    lint: report pages that would change
Test: npm run test:lang
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import site_nav  # noqa: E402

FORMS = {'contact'}                                                        # the page is a form
UNLISTED_OK = {'zero-to-launch', 'card/jingjing', 'card/phillip'}          # noindex, but ordinary public pages

# Remember a toggle click. If storage is blocked, the choice travels in the link instead (?lang=).
TOGGLE = ('d.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(".lang-switch a,a.lg"),l;if(!a)return;'
          'l=/中/.test(a.textContent)?"zh":"en";'
          'try{localStorage.setItem(K,l);if(localStorage.getItem(K)===l)return}catch(x){}'
          'if(!/[?&]lang=/.test(a.search))a.search+=(a.search?"&":"?")+"lang="+l},true);')
BOTS = ('bot|crawl|spider|slurp|preview|lighthouse|inspection|externalhit|externalagent|facebookcatalog|mediapartners|'
        'apis-google|googleother|google-|pagespeed|embedly|iframely|vkshare|archiver|^whatsapp|-user\\\\/')
# cubot is a phone brand. The page is hidden while the twin loads; it comes back after 10 s if the twin never arrives.
REDIRECT = ('var L=location,n=navigator,u=(n.userAgent||"").replace(/cubot/ig,""),r=(d.referrer.split("/")[2]||"").replace(/^www\\./,""),t,v,i,m,a;'
            'if(self!==top||/^(localhost|127\\..*|)$/.test(L.hostname)||new RegExp("' + BOTS + '","i").test(u)||r===L.host.replace(/^www\\./,""))return;'
            'try{t=performance.getEntriesByType("navigation")[0];t=t?t.type:["navigate","reload","back_forward"][performance.navigation.type]}catch(x){}'
            'if(t==="reload"||t==="back_forward")return;'
            'v=(/[?&]lang=(en|zh)(?![\\w-])/.exec(L.search)||[])[1];'
            'if(!v)try{v=localStorage.getItem(K)}catch(x){}'
            'if(v!=="en"&&v!=="zh"){v="en";a=n.languages&&n.languages.length?n.languages:[n.language||""];'
            'for(i=0;i<a.length;i++)if(m=/^(en|zh)(?![a-z])/i.exec(a[i])){v=m[1].toLowerCase();break}}'
            'if(v==="zh"){var h=d.documentElement;h.style.display="none";setTimeout(function(){h.style.display=""},1e4);L.replace("%(to)s"+L.search+L.hash)}')

SCRIPT_RX = re.compile(r'<script data-lang>.*?</script>\n', re.S)
ALT_RX = re.compile(r'<link rel="alternate" hreflang="[^"]*"[^>]*>\n')
CANON_RX = re.compile(r'<link rel="canonical" href="([^"]*)"\s*/?>\n')
CHARSET_RX = re.compile(r'<meta charset="[^"]*"\s*/?>\n(?:<script data-pro>.*?</script>\n)?')
NOINDEX_RX = re.compile(r'<meta name="robots" content="[^"]*noindex')


def read(rel):
    return open(os.path.join(ROOT, rel), encoding='utf-8').read()


def pages():
    yield from site_nav.pages()
    for f in sorted(os.listdir(os.path.join(ROOT, 'card'))):
        if f.endswith('.html'):
            yield 'card/' + f


def apply(rel, s):
    stem = rel[:-5]
    cn = stem.endswith('-cn')
    base = stem[:-3] if cn else stem
    twin = base + ('' if cn else '-cn') + '.html'
    paired = os.path.exists(os.path.join(ROOT, twin))
    other = read(twin) if paired else ''
    noindex = bool(NOINDEX_RX.search(s) or NOINDEX_RX.search(other))

    js = 'var K="arena.lang";' + TOGGLE
    if paired and not cn and base not in FORMS and (not noindex or base in UNLISTED_OK):
        js += REDIRECT.replace('%(to)s', '/' + twin[:-5])
    s = SCRIPT_RX.sub('', s)
    m = CHARSET_RX.search(s)
    if not m:
        sys.exit('lang_markup: no <meta charset> line in ' + rel)
    s = s[:m.end()] + '<script data-lang>(function(d){%s})(document)</script>\n' % js + s[m.end():]

    s = ALT_RX.sub('', s)
    mine, theirs = CANON_RX.search(s), CANON_RX.search(other)
    if mine and theirs and not noindex:
        en, zh = (theirs, mine) if cn else (mine, theirs)
        tags = ''.join('<link rel="alternate" hreflang="%s" href="%s" />\n' % x
                       for x in (('en', en.group(1)), ('zh-CN', zh.group(1)), ('x-default', en.group(1))))
        s = s[:mine.end()] + tags + s[mine.end():]
    return s


if __name__ == '__main__':
    check = '--check' in sys.argv
    n = 0
    for rel in pages():
        s = read(rel)
        t = apply(rel, s)
        if t != s:
            n += 1
            if not check:
                open(os.path.join(ROOT, rel), 'w', encoding='utf-8').write(t)
    print(('Would change' if check else 'Changed') + ' %d pages' % n)

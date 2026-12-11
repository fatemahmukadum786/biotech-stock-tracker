"""Regenerate the Stocks, Catalyst calendar and Recent readouts sections of README.md from data/.
Run from the repo root: python3 scripts/update_readme.py"""
import json, re, datetime

prices = json.load(open('data/prices.json'))
trials = {c['ticker']: c for c in json.load(open('data/trials.json'))['companies']}
MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
NON_TRIAL = re.compile(r'sales|launch|partnership|^q\d 20\d\d$', re.I)

def fdate(d, exact=True):
    m = re.match(r'^(\d{4})-(\d{2})(?:-(\d{2}))?$', str(d or ''))
    if m:
        return (f"{MON[int(m[2])-1]} {int(m[3])}, {m[1]}" if m[3] and exact is not False else f"{MON[int(m[2])-1]} {m[1]}")
    q = re.match(r'^(\d{4})-(Q\d)$', str(d or ''))
    return f"{q[2]} {q[1]}" if q else str(d or '')

def key(s):
    s = str(s)
    m = re.search(r'(\d{4})-(\d{2})(?:-(\d{2}))?', s)
    if m: return int(m[1]) + (int(m[2])-1)/12 + (int(m[3]) if m[3] else 15)/365
    m = re.search(r'(20\d\d)-Q(\d)', s)
    if m: return int(m[1]) + (int(m[2])-1)/4 + .1
    m = re.search(r'Q(\d) (20\d\d)|(\d)Q (20\d\d)', s)
    if m: return int(m[2] or m[4]) + (int(m[1] or m[3])-1)/4 + .2
    m = re.search(r'(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)', s)
    if m: return int(m[2]) + MON.index(m[1])/12 + .04
    y = re.search(r'20\d\d', s)
    if not y: return 9999
    b, t = int(y[0]), s.lower()
    return b + (.85 if re.search(r'end|late|2h', t) else .5 if 'mid' in t else .25 if re.search(r'1h|early', t) else .6)

def quarter(k):
    if k >= 9999: return 'Date not set'
    y = int(k); f = k - y
    return f"Q{1 if f < .25 else 2 if f < .5 else 3 if f < .75 else 4} {y}"

cell = lambda x: str(x).replace('|', '\\|').replace('\n', ' ')

def stocks():
    out = ['| Ticker | Company | Sector | Price | Next FDA decision | Why it\'s on the list |', '|---|---|---|---:|---|---|']
    for s in prices['stocks']:
        reg = [r for r in trials.get(s['ticker'], {}).get('regulatory', []) if r.get('status') == 'upcoming']
        pd = '; '.join(f"PDUFA {fdate(r['date'], r.get('exact'))} ({r['drug']})" for r in reg) or '—'
        ch = (s['price']/s['prev_close']-1)*100
        out.append(f"| **{s['ticker']}** | {cell(s['name'])} | {cell(s.get('sector',''))} | ${s['price']:,.2f} ({'+' if ch>=0 else '−'}{abs(ch):.1f}%) | {cell(pd)} | {cell(s.get('blurb',''))} |")
    out.append(f"\n_Prices are delayed snapshots as of {prices['as_of']}._")
    return '\n'.join(out)

def calendar():
    today = datetime.date.today().isoformat()
    items = []
    for t, c in trials.items():
        for r in c.get('regulatory', []):
            if r.get('status') == 'upcoming':
                items.append((key(r['date']), t, f"**PDUFA:** {r['event']}", fdate(r['date'], r.get('exact')), r['drug']))
        for p in c['programs']:
            for x in p.get('next_catalysts', []):
                if x['event'].startswith('PDUFA'): continue
                if re.match(r'^\d{4}-\d{2}-\d{2}$', x['timing']) and x['timing'] < today: continue
                items.append((key(x['timing']), t, x['event'], fdate(x['timing']) if re.match(r'^\d{4}-', x['timing']) else x['timing'], p['drug']))
    items.sort(key=lambda i: i[0])
    out, last = [], None
    for k, t, ev, when, drug in items:
        q = quarter(k)
        if q != last:
            out += ['', f'**{q}**', '', '| Stock | Catalyst | Timing | Drug |', '|---|---|---|---|']; last = q
        out.append(f"| {t} | {cell(ev)} | {cell(when)} | {cell(drug)} |")
    return '\n'.join(out).strip()

def readouts():
    d0 = datetime.date.today() - datetime.timedelta(days=183)
    cutoff = f"{d0.year}-{d0.month:02d}"
    rows = []
    for t, c in trials.items():
        for p in c['programs']:
            r = p.get('latest_readout')
            if not r or NON_TRIAL.search(str(r.get('trial', ''))) or str(p.get('phase', '')).startswith('Approved'): continue
            if not re.match(r'^\d{4}-\d{2}', str(r.get('date', ''))) or str(r['date'])[:7] < cutoff: continue
            rows.append((str(r.get('date', '')), t, c['name'], p, r))
    rows.sort(key=lambda x: x[0], reverse=True)
    out = []
    for d, t, name, p, r in rows:
        tone = {'positive': '🟢 Positive', 'negative': '🔴 Negative', 'mixed': '🟡 Mixed'}.get(r.get('sentiment'), '⚪ ' + str(r.get('sentiment', '')).capitalize())
        src = f" ([source]({r['source']}))" if str(r.get('source', '')).startswith('https://') else ''
        out += [f"### {t} · {p['drug']}: {r.get('trial', 'Update')} ({fdate(d)})",
                f"{tone} · {p.get('phase', '')} · {', '.join(p.get('indications', []))}", '',
                f"- **Result:** {r['summary']}{src}",
                f"- **The science:** {p['science']}"]
        nxt = '; '.join(f"{x['event']} ({x['timing']})" for x in p.get('next_catalysts', []))
        if nxt: out.append(f"- **What's next:** {nxt}")
        out.append('')
    return '\n'.join(out).strip()

readme = open('README.md').read()
for name, fn in (('stocks', stocks), ('catalysts', calendar), ('readouts', readouts)):
    readme = re.sub(rf'(<!-- {name}:start -->).*?(<!-- {name}:end -->)', lambda m: f"{m[1]}\n{fn()}\n{m[2]}", readme, flags=re.S)
open('README.md', 'w').write(readme)
print('README updated')

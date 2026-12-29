"""Ekstraksi tabel 'High Level Update' dari PDF Weekly Report Project ASYST.
Membaca warna teks label persentase: merah=Backlog, oranye=In Progress, hijau=Done.
Pemakaian: python3 -I extract_highlevel.py <pdf> <period_id>  -> JSON ke stdout
"""
import sys, json, re, pdfplumber

COL = {'backlog': (0.937, 0.267, 0.267), 'inprogress': (0.851, 0.467, 0.024), 'done': (0.020, 0.588, 0.412)}

def kind(c):
    import colorsys
    if not c or not isinstance(c, (list, tuple)) or len(c) < 3: return None
    h, s, v = colorsys.rgb_to_hsv(*c[:3])
    if s < 0.35: return None
    h *= 360
    if h < 12 or h > 340: return 'backlog'
    if 18 <= h <= 50: return 'inprogress'
    if 90 <= h <= 175: return 'done'
    return None

def fillkind(page, w):
    import colorsys
    cx, cy = (w['x0'] + w['x1']) / 2, (w['top'] + w['bottom']) / 2
    for c in page.curves + page.rects:
        f = c.get('non_stroking_color')
        if not isinstance(f, (list, tuple)) or len(f) != 3: continue
        if c['x0'] <= cx <= c['x1'] and c['top'] <= cy <= c['bottom'] and (c['x1'] - c['x0']) < 400:
            h, sat, v = colorsys.rgb_to_hsv(*f)
            if sat < 0.08: continue
            h *= 360
            if h < 12 or h > 340: return 'backlog'
            if 18 <= h <= 60: return 'inprogress'
            if 90 <= h <= 175: return 'done'
    return None

def boxes(page):
    out = []
    for c in page.curves + page.rects:
        f = c.get('non_stroking_color')
        if isinstance(f, (list, tuple)) and len(f) == 3 and all(x > 0.99 for x in f) and (c['x1'] - c['x0']) > 450 and 20 < (c['bottom'] - c['top']) < 90:
            out.append((c['top'], c['bottom'], c['x0'], c['x1']))
    out = sorted(set((round(a, 1), round(b, 1), round(x0), round(x1)) for a, b, x0, x1 in out))
    return out

def main(path, period):
    pdf = pdfplumber.open(path)
    rows = []
    for pi, page in enumerate(pdf.pages):
        txt = (page.extract_text() or '')[:80]
        if not txt.startswith('High Level Update'): continue
        group = txt.split('\n')[0].replace('High Level Update', '').strip() or 'Others'
        words = page.extract_words(extra_attrs=['non_stroking_color'], keep_blank_chars=False)
        for (t, b, x0, x1) in boxes(page):
            ws = [w for w in words if w['top'] >= t - 2 and w['bottom'] <= b + 2]
            if not ws: continue
            name = [w for w in ws if w['x0'] < 205]
            isnum = lambda w: re.fullmatch(r'[\d.,]*%?', w['text']) is not None
            pct = [w for w in ws if 205 <= w['x0'] < 440 and isnum(w)]
            stat = [w for w in ws if 425 <= w['x0'] < 515 and not isnum(w)]
            uat = [w for w in ws if 515 <= w['x0'] < 590]
            rel = [w for w in ws if w['x0'] >= 590]
            def j(L): return ' '.join(w['text'] for w in sorted(L, key=lambda w: (round(w['top'] / 4), w['x0']))).strip()
            vals = {'backlog': None, 'inprogress': None, 'done': None}
            # merge tokens like '95' '%'
            seq = sorted(pct, key=lambda w: w['x0'])
            i = 0
            while i < len(seq):
                w = seq[i]; s = w['text']; k = kind(w['non_stroking_color'])
                if s == '%' : i += 1; continue
                if re.fullmatch(r'[\d.,]+', s) and i + 1 < len(seq) and seq[i + 1]['text'] == '%':
                    s = s + '%'; i += 1
                if not k: k = fillkind(page, w)
                m = re.fullmatch(r'([\d.,]+)\s*%', s)
                if m and k:
                    v = float(m.group(1).replace(',', '.'))
                    vals[k] = v if vals[k] is None else vals[k]
                i += 1
            rows.append({'period': period, 'page': pi + 1, 'group': group, 'name': j(name), 'status': j(stat), 'uat': j(uat), 'release': j(rel), **vals})
    json.dump(rows, sys.stdout, ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])

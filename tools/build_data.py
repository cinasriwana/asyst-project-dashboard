# -*- coding: utf-8 -*-
"""Bangun dataset dashboard ASYST Internal dari raw-highlevel periode W1 Agu–W4 Sep 2026.
Hanya PMO dengan Customer=ASYST pada workbook 1. Asyst Projects.xlsx yang dapat diimpor
oleh aplikasi (allowlist lengkap berada di js/config.js).

Pemakaian: python3 -I tools/build_data.py [raw_dir] [output_dir]
"""
import csv, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, 'data', 'raw-highlevel')
OUT = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(ROOT, 'data')
PERIODS = [
    ('2026-08-W1', 'W1 Agu 2026', '1. Weekly Report Project - W1 AUG 2026.pptx.pdf'),
    ('2026-08-W2', 'W2 Agu 2026', '2. Weekly Report Project - W2 AUG 2026.pptx.pdf'),
    ('2026-08-W3', 'W3 Agu 2026', '3. Weekly Report Project - W3 AUG 2026.pdf'),
    ('2026-08-W4', 'W4 Agu 2026', '4. Weekly Report Project - W4 AUG 2026.pdf'),
    ('2026-09-W1', 'W1 Sep 2026', '5. Weekly Report Project - W1 Sep 2026.pptx.pdf'),
    ('2026-09-W2', 'W2 Sep 2026', '6. Weekly Report Project - W2 Sep 2026.pptx.pdf'),
    ('2026-09-W3', 'W3 Sep 2026', '7. Weekly Report Project - W3 Sep 2026.pptx.pdf'),
    ('2026-09-W4', 'W4 Sep 2026', '8. Weekly Report Project - W4 Sep 2026.pptx.pdf'),
]
PROJECTS = [
    dict(id='PMO-658', pmo='PMO 658', shortName='Asyst Corporate Website Revamp 2023', title='PMO 658 – Asyst Corporate Website Revamp 2023', group='ASYST Internal', pm='Putri Ayu Ananda', pmRaw='Nanda', pms=['Putri Ayu Ananda'], startDate='2 Jul 2023', endDate='28 Sep 2023'),
    dict(id='PMO-763', pmo='PMO 763', shortName='Development Replacement Message Switching Edifly Fase 1', title='PMO 763 – Development Replacement Message Switching Edifly Fase 1', group='ASYST Internal', pm='Robby', pmRaw='Robby', pms=['Robby'], startDate='8 Mei 2025', endDate='8 Jun 2025'),
    dict(id='PMO-791', pmo='PMO 791', shortName='Enhancement Eleasoft Fase 1', title='PMO 791 – Enhancement Eleasoft Fase 1', group='ASYST Internal', pm='Anisa Nur Aeni', pmRaw='Anisa Nur Aeni', pms=['Anisa Nur Aeni'], startDate=None, endDate=None),
    dict(id='PMO-813', pmo='PMO 813', shortName='Refactor Amala - Redemption Air', title='PMO 813 – Refactor Amala - Redemption Air', group='ASYST Internal', pm='Reza Atthariq', pmRaw='Reza', pms=['Reza Atthariq'], startDate='30 Mar 2026', endDate=None),
    dict(id='PMO-831', pmo='PMO 831', shortName='Pentest Amala 2026', title='PMO 831 – Pentest Amala 2026', group='ASYST Internal', pm='Reza Atthariq', pmRaw='Reza', pms=['Reza Atthariq'], startDate='24 Apr 2026', endDate=None),
    dict(id='PMO-833', pmo='PMO 833', shortName='Re Deploy ERP asyst', title='PMO 833 – Re Deploy ERP asyst', group='ASYST Internal', pm='Robby', pmRaw='Robby', pms=['Robby'], startDate='15 Jun 2026', endDate='W4 Jun 26'),
]
PROJECT_BY_PMO = {p['id'].split('-')[1]: p for p in PROJECTS}

# Nama baku dari Excel untuk menjaga nama proyek konsisten di delapan periode.
NAMES = {
    '658': 'PMO 658 Asyst Corporate Website Revamp 2023',
    '763': 'PMO 763 Development Replacement Message Switching Edifly Fase 1',
    '791': 'PMO 791 Enhancement Eleasoft Fase 1',
    '813': 'PMO 813 Refactor Amala - Redemption Air',
    '831': 'PMO 831 Pentest Amala 2026',
    '833': 'PMO 833 Re Deploy ERP asyst',
}

# Raw values are copied from the weekly High Level Update tables. Missing backlog on
# PMO 833 and other absent rows are intentionally kept as null / absent.
MANUAL_W3_AUG = {
    '831': dict(backlog=85.0, inprogress=10.0, done=5.0, status='Risk', uat='—', release='Jul 26', page=7),
    '813': dict(backlog=33.3, inprogress=55.6, done=11.1, status='On Track', uat='—', release='July 2026', page=11),
    '833': dict(backlog=None, inprogress=43.0, done=57.0, status='On Track', uat='—', release='July 26', page=11),
    '791': dict(backlog=20.0, inprogress=50.0, done=30.0, status='On Track', uat='—', release='July 2026', page=11),
    '763': dict(backlog=20.0, inprogress=50.0, done=30.0, status='On Track', uat='—', release='Aug 26', page=11),
    '658': dict(backlog=None, inprogress=10.0, done=90.0, status='On Track', uat='—', release='Done redeploy Apr 26', page=11),
}

def pmo_digits(text):
    m = re.search(r'(\d+)', str(text or ''))
    return m.group(1) if m else ''

def load_rows(period_id):
    path = os.path.join(RAW, period_id + '.json')
    with open(path, encoding='utf-8') as f:
        rows = json.load(f)
    out, seen = [], set()
    for r in rows:
        digits = pmo_digits(r.get('name')) or pmo_digits(r.get('pmo'))
        if digits not in PROJECT_BY_PMO or digits in seen:
            continue
        seen.add(digits)
        if period_id == '2026-08-W3':
            v = MANUAL_W3_AUG.get(digits)
            if not v:
                continue
        else:
            v = {
                'backlog': r.get('backlog'), 'inprogress': r.get('inprogress'), 'done': r.get('done'),
                'status': r.get('status'), 'uat': r.get('uat'), 'release': r.get('release'), 'page': r.get('page')
            }
        out.append(dict(
            period=period_id, page=v.get('page') or r.get('page'), group='ASYST Internal',
            name=NAMES[digits], pmo=digits, status=v.get('status') or None,
            uat=v.get('uat') or None, release=v.get('release') or None,
            backlog=v.get('backlog'), inprogress=v.get('inprogress'), done=v.get('done')
        ))
    return sorted(out, key=lambda x: int(x['pmo']))

def main():
    data_periods = [dict(id=i, label=l, sourceFile=s, order=n) for n, (i, l, s) in enumerate(PERIODS, 1)]
    snapshots, quality = [], []
    filtered_rows = []
    for period_id, label, _ in PERIODS:
        rows = load_rows(period_id)
        filtered_rows.extend(rows)
        for r in rows:
            snapshots.append(dict(
                period=period_id, projectId='PMO-' + r['pmo'], backlog=r['backlog'],
                inProgress=r['inprogress'], done=r['done'], statusReport=r['status'],
                uatDate=r['uat'], planRelease=r['release'], sourcePage=r['page']
            ))
        # Keep absent project rows absent; don't infer a status for a project omitted by a report.
        if not rows:
            quality.append(dict(period=period_id, projectId=None, text='Tidak ditemukan baris proyek ASYST pada tabel High Level periode ini.'))
    quality.extend([
        dict(period='2026-08-W3', projectId=None, text='Tabel High Level W3 Agu dibaca ulang secara manual dari PDF halaman 7 dan 11 karena hasil ekstraksi otomatis menggabungkan kolom. Angka dan STATUS pada enam baris ASYST disimpan sesuai tampilan sumber.'),
        dict(period=None, projectId='PMO-658', text='Perbedaan sumber tanggal: Excel mencatat Expiration Date 28 Sep 2023, sedangkan Weekly Report menampilkan PLAN RELEASE “Done redeploy Apr 26” pada W1–W3 Agu 2026. Kedua nilai tidak disamakan.'),
        dict(period=None, projectId='PMO-763', text='Excel mencatat Expiration Date 8 Jun 2025, tetapi proyek masih tercantum pada Weekly Report hingga W4 Sep 2026. Tanggal akhir perlu dikonfirmasi; dashboard mempertahankan tanggal Excel.'),
        dict(period=None, projectId='PMO-791', text='Nama proyek di Excel adalah “Enhancement Eleasoft Fase 1”, sedangkan tabel High Level menulis “Enhancement Eleasoft Service Desk”. Nama master dashboard mengikuti Excel.'),
        dict(period=None, projectId='PMO-833', text='Kolom Backlog tidak ditampilkan pada tabel sumber untuk PMO 833. Nilai disimpan kosong (null), bukan 0%.'),
        dict(period=None, projectId=None, text='Dataset awal hanya memuat snapshot High Level Update. Slide detail, milestone, Notes, Risk detail, dan Next Action belum ditranskripsikan ke dataset ini; status Risk/Hold pada tabel High Level tetap dipertahankan.'),
        dict(period=None, projectId=None, text='Master Customer=ASYST di workbook memuat 122 nomor PMO unik. Enam proyek yang memiliki baris pada laporan W1 Agu–W4 Sep 2026 dimuat sebagai data awal. PDF tambahan hanya akan menerima nomor PMO pada allowlist Customer=ASYST.'),
    ])
    data = dict(
        meta=dict(
            title='IT Project Monitoring Dashboard – PT Aero Systems Indonesia (ASYST)',
            dataset='ASYST Internal — Weekly Report W1 Agu sampai W4 Sep 2026',
            kind='report',
            confidentiality='Sumber bertanda “PMO Team Confidential” dan “Don’t share or reproduce without ASYST consent”.',
            extractedWith='Snapshot High Level Update dari delapan Weekly Report; baris dibatasi ke Customer=ASYST berdasarkan 1. Asyst Projects.xlsx. W3 Agu diverifikasi manual dari PDF halaman 7 dan 11.'
        ),
        periods=data_periods,
        projects=PROJECTS,
        snapshots=snapshots,
        milestones=[],
        notes=[],
        planActual=[],
        dataQuality=quality,
    )
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'asyst-data.js'), 'w', encoding='utf-8') as f:
        f.write('/* Dihasilkan oleh tools/build_data.py — data ASYST Internal W1 Agu–W4 Sep 2026. */\n')
        f.write('window.ASYST_DATA = ' + json.dumps(data, ensure_ascii=False, indent=2) + ';\n')
    csv_dir = os.path.join(OUT, 'csv')
    os.makedirs(csv_dir, exist_ok=True)
    tables = {
        'periods.csv': (data['periods'], ['id','label','order','sourceFile']),
        'projects.csv': (PROJECTS, ['id','pmo','shortName','title','group','pm','pmRaw','startDate','endDate']),
        'weekly_snapshots.csv': (snapshots, ['period','projectId','backlog','inProgress','done','statusReport','uatDate','planRelease','sourcePage']),
        'milestones.csv': ([], ['period','projectId','seq','group','name','progress','statusReport','dueText','actualText','actualSource','pic','note']),
        'notes.csv': ([], ['period','projectId','type','text','pic','targetText']),
    }
    for filename, (rows, fields) in tables.items():
        with open(os.path.join(csv_dir, filename), 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.DictWriter(f, fieldnames=fields, extrasaction='ignore')
            w.writeheader()
            for row in rows:
                w.writerow({k: '' if row.get(k) is None else row.get(k) for k in fields})
    print(f"{len(PROJECTS)} proyek; {len(data_periods)} periode; {len(snapshots)} snapshot; {len(quality)} catatan kualitas data")

if __name__ == '__main__':
    main()

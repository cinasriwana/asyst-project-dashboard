# -*- coding: utf-8 -*-
"""Menggabungkan index.html + CSS + JS + data menjadi satu berkas HTML mandiri.
Pemakaian (dari folder proyek): python3 -I tools/bundle.py [--demo-only]
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
demo_only = '--demo-only' in sys.argv
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()


def inline_css(m):
    css = open(os.path.join(ROOT, m.group(1)), encoding='utf-8').read()
    return '<style>\n' + css + '\n</style>'


def inline_js(m):
    src = m.group(1).partition('?')[0]
    if demo_only and src == 'data/asyst-data.js':
        return '<!-- data laporan tidak disertakan (versi demo) -->'
    js = open(os.path.join(ROOT, src), encoding='utf-8').read().replace('</script', '<\\/script')
    return '<script>/* ' + src + ' */\n' + js + '\n</script>'


html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_css, html)
html = re.sub(r'<script src="([^"]+)"></script>', inline_js, html)
# simpan salinan HTML mandiri saat dibuka, agar halaman "Tambah Laporan" bisa mengunduh versi terbaru (1 file)
# (diletakkan paling akhir: dijalankan setelah semua skrip ter-parse, sebelum DOMContentLoaded / boot aplikasi)
k = html.rfind('</body>')
html = html[:k] + '<script>window.__ASYST_SOURCE_HTML = document.documentElement.outerHTML;</script>\n' + html[k:]
name = 'asyst-dashboard-demo.html' if demo_only else 'asyst-dashboard-standalone.html'
open(os.path.join(ROOT, name), 'w', encoding='utf-8').write(html)
print(name, round(len(html.encode('utf-8')) / 1024), 'KB')

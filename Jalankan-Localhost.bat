@echo off
cd /d "%~dp0"
echo Dashboard berjalan di http://localhost:5510  (tutup jendela ini untuk berhenti)
start "" http://localhost:5510
python tools\serve.py 5510

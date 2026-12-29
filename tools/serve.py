"""Server lokal untuk pratinjau dashboard: python tools/serve.py [port]
Hanya dapat dibuka dari komputer ini (127.0.0.1 dan ::1)."""
import functools, os, socket, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5510
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # perubahan berkas langsung terlihat setelah refresh
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128  # bawaan 5: terlalu kecil, sebagian berkas JS bisa ditolak
    allow_reuse_address = False


class Server6(Server):
    address_family = socket.AF_INET6


handler = functools.partial(Handler, directory=ROOT)
main = Server(("127.0.0.1", PORT), handler)
try:
    v6 = Server6(("::1", PORT), handler)
    threading.Thread(target=v6.serve_forever, daemon=True).start()
except OSError:
    pass  # IPv6 tidak aktif: 127.0.0.1 tetap berjalan
print(f"Dashboard: http://localhost:{PORT}", flush=True)
try:
    main.serve_forever()
except KeyboardInterrupt:
    pass

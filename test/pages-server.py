#!/usr/bin/env python3
"""Serve site/ the way GitHub Pages serves a project site: under /luanti-demo/, and without the
two isolation headers the game needs.   python3 test/pages-server.py [port]"""
import http.server, os, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=root, **k)
    def translate_path(self, p):
        if not p.startswith("/luanti-demo/"): return os.path.join(root, "no-such-file")
        return super().translate_path(p[len("/luanti-demo"):])
    def end_headers(self):
        self.send_header("Cache-Control", "max-age=600")
        super().end_headers()
    def log_message(self, *a): pass
    def log_request(self, code='-', size='-'): print(code, self.path, flush=True)
port = int(sys.argv[1]) if len(sys.argv) > 1 else 4031
print(f"http://127.0.0.1:{port}/luanti-demo/", flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()

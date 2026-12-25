"""Serve the practice site and its optional Java checker on the local Mac."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from threading import BoundedSemaphore

from grader import grade_code


DOCS = Path(__file__).resolve().parents[1] / "docs"
ADDRESS = ("127.0.0.1", 18765)
HOST = f"{ADDRESS[0]}:{ADDRESS[1]}"
ORIGIN = "http://" + HOST
CHECKERS = BoundedSemaphore(2)
TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
}


def asset(url):
    path = url.partition("?")[0]
    if path in ("/", "/index.html"):
        file = DOCS / "index.html"
        mime = "text/html; charset=utf-8"
    elif re.fullmatch(r"/app/(?:[\w-]+/)*[\w-]+(?:\.[\w-]+)+", path):
        file = DOCS / path[1:]
        mime = TYPES.get(file.suffix)
    else:
        return None
    # A symlink in any component would resolve to a different absolute path.
    if mime and file.is_file() and file.resolve() == file:
        return file, mime
    return None


class Site(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://raw.githubusercontent.com https://huggingface.co https://*.huggingface.co https://*.hf.co; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
            "object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        )
        super().end_headers()

    def send(self, status, body, mime="application/json; charset=utf-8"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def local_request(self, *, posting=False):
        if self.headers.get_all("Host") != [HOST]:
            return False
        # Direct navigation and same-origin GETs often omit Origin.
        origins = self.headers.get_all("Origin", [])
        if (posting or origins) and origins != [ORIGIN]:
            return False
        sites = self.headers.get_all("Sec-Fetch-Site", [])
        return not sites or sites == ["same-origin"] or (not posting and sites == ["none"])

    def do_GET(self):
        if not self.local_request():
            return self.send(403, {"error": "仅允许本机同源访问。"})
        try:
            found = asset(self.path)
            if found:
                path, mime = found
                return self.send(200, path.read_bytes(), mime)
        except OSError:
            pass
        self.send(404, {"error": "文件不存在。"})

    do_HEAD = do_GET

    def do_POST(self):
        if not self.local_request(posting=True):
            return self.send(403, {"error": "请从本地练习页提交。"})
        if self.path != "/api/java":
            return self.send(404, {"error": "未知地址。"})
        if (
            len(self.headers.get_all("Content-Type", [])) != 1
            or self.headers.get_content_type() != "application/json"
            or "Transfer-Encoding" in self.headers
            or "Content-Encoding" in self.headers
        ):
            return self.send(415, {"error": "请提交未压缩的 JSON。"})
        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1 or not re.fullmatch("[0-9]{1,8}", lengths[0]):
            return self.send(400, {"error": "请求长度有误。"})
        size = int(lengths[0])
        if not 0 < size <= 65_536:
            return self.send(413, {"error": "请将请求控制在 64 KiB 以内。"})
        try:
            raw = self.rfile.read(size)
            if len(raw) != size:
                raise ValueError
            submission = json.loads(raw.decode("utf-8"))
            if not isinstance(submission, dict) or submission.keys() != {"id", "code"}:
                raise ValueError
            question = self.server.questions[submission["id"]]
            code = submission["code"]
            if not isinstance(code, str) or not code.strip():
                raise ValueError
            code.encode("utf-8")
        except (KeyError, ValueError, TypeError, RecursionError):
            return self.send(400, {"error": "请检查题目编号与 Java 代码。"})
        if len(code) > 14_000:
            return self.send(413, {"error": "代码最多 14,000 个字符。"})
        if not CHECKERS.acquire(blocking=False):
            return self.send(429, {"error": "判题任务已满，请稍后再试。"})
        try:
            result = grade_code(question, code)
        except OSError:
            return self.send(503, {"error": "请检查本机 JDK 和 macOS 沙盒工具。"})
        finally:
            CHECKERS.release()
        self.send(200, result)


if __name__ == "__main__":
    data = json.loads((DOCS / "app" / "data.json").read_text(encoding="utf-8"))
    with ThreadingHTTPServer(ADDRESS, Site) as server:
        server.questions = {q["id"]: q for q in data["bank"] if q["type"] == "java"}
        print(f"Java practice · {ORIGIN}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

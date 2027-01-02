import argparse
import asyncio
import hashlib
import mimetypes
import socket
import admin_store
from contextlib import asynccontextmanager
from pathlib import Path

mimetypes.add_type("image/webp", ".webp")

import uvicorn
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

import accounts
import admin_chat
import anti_addiction
import calendar_api
import live
import media
import publishing
import site_search
import push
import scheduled
import spreadsheets
import weather
from db import connect, init
from storage import Storage

BASE = Path(__file__).resolve().parent
WEB = BASE / "web"
APP_VERSION = "1.7.13"


def _is_etag_api(path: str) -> bool:
    return (
        path == "/api/home"
        or path.startswith("/api/posts")
        or path.startswith("/api/messages")
        or path.startswith("/api/calendar")
        or path in ("/api/teachers", "/api/groups")
    )


def create_app(root, demo=False, secure=True, *, storage=None, ntfy=None):
    root = Path(root)
    init(root)
    storage = storage or (Storage(root) if demo else Storage.from_env(root))
    db = connect(root)
    try:
        media.prune(db, storage)
        if demo:
            from sample import seed

            seed(db)
    finally:
        db.close()
    if ntfy is None and not demo:
        ntfy = push.Ntfy.from_env()

    @asynccontextmanager
    async def lifespan(app):
        worker = asyncio.create_task(ntfy.worker(root)) if ntfy else None
        scheduler = scheduled.start(app.state)
        try:
            yield
        finally:
            scheduler.shutdown(wait=False)
            if worker:
                worker.cancel()
                await asyncio.gather(worker, return_exceptions=True)

    app = FastAPI(
        lifespan=lifespan,
        title="石榴云",
        version=APP_VERSION,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.state.live = live.Hub()
    app.state.ntfy = ntfy
    app.state.root = root
    app.state.storage = storage
    app.state.secure = secure

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        error = exc.errors()[0]
        msg = (
            error["msg"].removeprefix("Value error, ")
            if error["type"] == "value_error"
            else "输入格式或长度有误"
        )
        return JSONResponse({"detail": msg}, 422)

    @app.middleware("http")
    async def protect(request: Request, call_next):
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            if (
                request.headers.get("x-hly") != "1"
                or request.headers.get("sec-fetch-site") == "cross-site"
            ):
                return JSONResponse({"detail": "请从本站提交"}, 403)
            size = request.headers.get("content-length", "0")
            upload = request.url.path == "/api/media"
            if (
                not size.isdecimal()
                or len(size) > 9
                or int(size) > (media.MAX_IMAGE if upload else 1024 * 1024)
            ):
                return JSONResponse({"detail": "请求过大"}, 413)
            if request.method in ("POST", "PATCH", "PUT") and (
                "content-length" not in request.headers
                or "transfer-encoding" in request.headers
            ):
                return JSONResponse({"detail": "缺少文件长度"}, 411)
        res = await call_next(request)
        p = request.url.path
        etag_applied = False
        if (
            request.method == "GET"
            and res.status_code == 200
            and _is_etag_api(p)
            and "application/json" in (res.headers.get("content-type") or "").lower()
        ):
            raw_body = getattr(res, "body", None)
            if raw_body is not None:
                body = bytes(raw_body)
            else:
                chunks = []
                async for chunk in res.body_iterator:
                    chunks.append(chunk if isinstance(chunk, bytes) else chunk.encode("utf-8"))
                body = b"".join(chunks)
            etag = f'W/"{hashlib.blake2b(body, digest_size=12).hexdigest()}"'
            kept = [
                (k, v)
                for k, v in res.headers.raw
                if k.lower() not in (b"content-length", b"etag", b"cache-control", b"vary")
            ]
            if request.headers.get("if-none-match") == etag:
                res = Response(status_code=304)
            else:
                res = Response(content=body, status_code=200, media_type="application/json")
            res.raw_headers = kept + [
                (b"etag", etag.encode("ascii")),
                (b"cache-control", b"private, no-cache"),
                (b"vary", b"Cookie"),
            ]
            if res.status_code == 200:
                res.raw_headers.append((b"content-length", str(len(body)).encode("ascii")))
            etag_applied = True
        res.headers["X-Content-Type-Options"] = "nosniff"
        res.headers["Referrer-Policy"] = "no-referrer"
        oss_origin = getattr(storage, "public_origin", "")
        oss_src = f" {oss_origin}" if oss_origin else ""
        res.headers["Content-Security-Policy"] = (
            f"default-src 'self'; connect-src 'self' https://api.open-meteo.com{oss_src} wss: ws:; "
            f"worker-src 'self'; object-src 'none'; base-uri 'none'; "
            f"form-action 'self'; frame-ancestors 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:{oss_src}"
        )
        static_ext = (".webp", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".woff2", ".mjs")
        if p.startswith("/api/"):
            if not etag_applied:
                res.headers["Cache-Control"] = "private, no-store"
        elif p == "/sw.js":
            res.headers["Cache-Control"] = "no-cache"
        elif (p.startswith("/static/") or p.startswith("/plugins/")) and (
            "v" in request.query_params or p.endswith(static_ext)
        ):
            res.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            res.headers["Cache-Control"] = "no-cache"
        renew_tok = getattr(request.state, "_renew_session_token", None)
        if (
            renew_tok
            and res.status_code < 400
            and not any(
                k.lower() == b"set-cookie" and v.startswith(b"hly=")
                for k, v in res.headers.raw
            )
        ):
            res.set_cookie(
                "hly",
                renew_tok,
                max_age=accounts.SESSION_TTL,
                httponly=True,
                samesite="strict",
                secure=request.app.state.secure,
            )
        return res

    app.include_router(accounts.router)
    app.include_router(admin_chat.router)
    app.include_router(anti_addiction.router)
    app.include_router(calendar_api.router)
    app.include_router(publishing.router)
    app.include_router(site_search.router)
    app.include_router(scheduled.router)
    app.include_router(spreadsheets.router)
    app.include_router(media.router)
    app.include_router(live.router)
    app.include_router(push.router)
    app.include_router(weather.router)

    @app.get("/api/config")
    def config():
        return {"demo": demo, "version": APP_VERSION}

    @app.get("/sw.js")
    def service_worker():
        return FileResponse(WEB / "sw.js", media_type="application/javascript")

    @app.get("/")
    def index():
        return FileResponse(WEB / "index.html")

    @app.get("/phone")
    def phone():
        return FileResponse(WEB / "phone.html")

    app.mount(
        "/plugins", StaticFiles(directory=BASE / "assets" / "dist"), name="plugins"
    )
    app.mount("/static", StaticFiles(directory=WEB), name="static")
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--local", action="store_true")
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--open-browser", action="store_true")
    parser.add_argument("--init-admin", action="store_true")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3000)
    args = parser.parse_args()
    root = BASE / ("demo-data" if args.demo else "data")
    if args.init_admin:
        if args.demo:
            parser.error("演示模式不支持初始化管理员")
        init(root)
        db = connect(root)
        try:
            if db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
                parser.error("管理员已存在")
            admin_store.register(db, "admin", "管理员", admin_store.prompt())
        except ValueError as exc:
            parser.error(str(exc))
        finally:
            db.close()
    else:
        if args.demo and args.local:
            parser.error("演示模式和本地正式库不能同时使用")
        local = args.demo or args.local
        if local and args.host != "127.0.0.1":
            parser.error("本地模式仅允许 127.0.0.1")
        if args.open_browser and not local:
            parser.error("自动打开网页仅限本机模式")
        application = create_app(root, args.demo, secure=not local)
        if args.open_browser:
            import threading
            import webbrowser

            # Keep the selected socket open so another process cannot claim the port.
            listener = socket.socket()
            try:
                listener.bind((args.host, args.port))
            except OSError:
                listener.bind((args.host, 0))
            args.port = listener.getsockname()[1]
            url = f"http://127.0.0.1:{args.port}/"
            print("石榴云本机服务", url, "请勿录入真实学生资料。按 Ctrl+C 停止。")

            class LocalServer(uvicorn.Server):
                async def startup(self, sockets=None):
                    await super().startup(sockets=sockets)
                    if self.started:
                        threading.Thread(
                            target=webbrowser.open, args=(url,), daemon=True
                        ).start()

            config = uvicorn.Config(
                application,
                host=args.host,
                port=args.port,
                proxy_headers=False,
                access_log=False,
            )
            with listener:
                LocalServer(config).run(sockets=[listener])
            raise SystemExit
        uvicorn.run(
            application,
            host=args.host,
            port=args.port,
            proxy_headers=not local,
            forwarded_allow_ips="127.0.0.1",
            access_log=False,
        )

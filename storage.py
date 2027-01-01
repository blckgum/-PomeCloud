"""Private attachment storage. Only the application serves content to a browser."""

import base64
import hashlib
import hmac
import io
import os
import re
import time
from contextlib import contextmanager
from email.utils import formatdate
from urllib.error import HTTPError as UrlHTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

from fastapi import HTTPException
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from starlette.background import BackgroundTask

from db import check


def service_url(value):
    # Only administrators configure endpoints. Never derive them from a request.
    url = urlsplit(value)
    loopback = url.hostname in {"127.0.0.1", "::1", "localhost"}
    if (
        not url.hostname
        or url.username is not None
        or url.path not in ("", "/")
        or url.query
        or url.fragment
        or not (url.scheme == "https" or (url.scheme == "http" and loopback))
    ):
        raise ValueError(
            "服务地址需要 HTTPS 且不能含账号、路径或参数，仅本机测试允许 HTTP"
        )
    return url


def configured(names):
    values = [os.getenv("HLY_" + name, "").strip() for name in names]
    if any(values) and not all(values):
        raise ValueError("请完整配置 " + "、".join("HLY_" + n for n in names))
    return values if all(values) else None


def byte_range(header, size):
    """Support the single closed, open-ended and suffix ranges used by WebView."""
    if not header:
        return 0, size
    match = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})", header, re.ASCII)
    if match:
        left, right = match.groups()
        if left:
            start = int(left)
            end = min(size, int(right) + 1) if right else size
            if start < end:
                return start, end - start
        elif right and int(right):
            length = min(int(right), size)
            return size - length, length
    raise HTTPException(
        416, "请求范围无效", headers={"Content-Range": f"bytes */{size}"}
    )


def _normalize_oss_host(value):
    raw = (value or "").strip()
    if "://" in raw:
        raw = urlsplit(raw).hostname or ""
    raw = raw.strip("/").lower()
    if not raw or not re.fullmatch(r"[a-z0-9.-]+", raw):
        raise ValueError("OSS Endpoint 格式有误")
    return raw


class OssClient:
    """Minimal zero-dependency Aliyun OSS client (V1 HMAC-SHA1 signature)."""

    def __init__(
        self,
        bucket,
        endpoint,
        access_key,
        secret_key,
        public_endpoint="",
        prefix="media/",
        sign_ttl=300,
    ):
        self.bucket = bucket.strip()
        self.endpoint = _normalize_oss_host(endpoint)
        pub = public_endpoint.strip() or self.endpoint.replace("-internal.", ".")
        self.public_host = _normalize_oss_host(pub)
        self.access_key = access_key.strip()
        self.secret_key = secret_key.strip()
        norm_prefix = (prefix or "").strip().strip("/")
        self.prefix = (norm_prefix + "/") if norm_prefix else ""
        try:
            ttl = int(sign_ttl)
        except (TypeError, ValueError):
            ttl = 300
        self.sign_ttl = max(60, min(3600, ttl))

    @property
    def public_origin(self):
        return f"https://{self.bucket}.{self.public_host}"

    def _obj_key(self, key):
        return self.prefix + key.lstrip("/")

    def _sign(self, string_to_sign):
        mac = hmac.new(
            self.secret_key.encode("utf-8"),
            string_to_sign.encode("utf-8"),
            hashlib.sha1,
        ).digest()
        return base64.b64encode(mac).decode("ascii")

    def _auth_header(self, method, obj_key, date_str, content_type=""):
        resource = f"/{self.bucket}/{obj_key}"
        sig = self._sign(f"{method}\n\n{content_type}\n{date_str}\n{resource}")
        return f"OSS {self.access_key}:{sig}"

    def put(self, key, content, mime):
        obj_key = self._obj_key(key)
        date_str = formatdate(usegmt=True)
        url = f"https://{self.bucket}.{self.endpoint}/{quote(obj_key, safe='/')}"
        req = Request(
            url,
            data=content,
            method="PUT",
            headers={
                "Date": date_str,
                "Content-Type": mime,
                "Authorization": self._auth_header("PUT", obj_key, date_str, mime),
            },
        )
        try:
            with urlopen(req, timeout=30) as resp:
                resp.read()
        except (UrlHTTPError, URLError, OSError) as exc:
            raise HTTPException(503, "对象存储上传失败") from exc

    def delete(self, key):
        obj_key = self._obj_key(key)
        date_str = formatdate(usegmt=True)
        url = f"https://{self.bucket}.{self.endpoint}/{quote(obj_key, safe='/')}"
        req = Request(
            url,
            method="DELETE",
            headers={
                "Date": date_str,
                "Authorization": self._auth_header("DELETE", obj_key, date_str),
            },
        )
        try:
            with urlopen(req, timeout=15) as resp:
                resp.read()
        except UrlHTTPError as exc:
            if exc.code != 404:
                raise HTTPException(503, "对象存储删除失败") from exc
        except (URLError, OSError) as exc:
            raise HTTPException(503, "对象存储暂不可用") from exc

    def presign_get(self, key):
        obj_key = self._obj_key(key)
        expires = int(time.time()) + self.sign_ttl
        resource = f"/{self.bucket}/{obj_key}"
        sig = self._sign(f"GET\n\n\n{expires}\n{resource}")
        return (
            f"{self.public_origin}/{quote(obj_key, safe='/')}"
            f"?OSSAccessKeyId={quote(self.access_key, safe='')}"
            f"&Expires={expires}"
            f"&Signature={quote(sig, safe='')}"
        )


class Storage:
    def __init__(self, root, client=None, bucket=None, oss=None):
        self.directory = root / "media"
        self.client = client
        self.bucket = bucket
        self.oss = oss
        self.default = (
            "oss" if oss is not None else ("minio" if client is not None else "local")
        )
        self.public_origin = oss.public_origin if oss is not None else ""

    @classmethod
    def from_env(cls, root):
        oss_cfg = configured(
            ["OSS_BUCKET", "OSS_ENDPOINT", "OSS_ACCESS_KEY", "OSS_SECRET_KEY"]
        )
        if oss_cfg:
            bucket, endpoint, access, secret = oss_cfg
            oss = OssClient(
                bucket=bucket,
                endpoint=endpoint,
                access_key=access,
                secret_key=secret,
                public_endpoint=os.getenv("HLY_OSS_PUBLIC_ENDPOINT", ""),
                prefix=os.getenv("HLY_OSS_PREFIX", "media/"),
                sign_ttl=os.getenv("HLY_OSS_SIGN_TTL", "300"),
            )
            return cls(root, oss=oss)
        cfg = configured(
            ["MINIO_URL", "MINIO_BUCKET", "MINIO_ACCESS_KEY", "MINIO_SECRET_KEY"]
        )
        if not cfg:
            return cls(root)
        import urllib3
        from minio import Minio

        endpoint, bucket, access, secret = cfg
        url = service_url(endpoint)
        client = Minio(
            url.netloc,
            access_key=access,
            secret_key=secret,
            secure=url.scheme == "https",
            region=os.getenv("HLY_MINIO_REGION", "us-east-1"),
            http_client=urllib3.PoolManager(
                timeout=urllib3.Timeout(connect=3, read=30),
                retries=urllib3.Retry(total=2, redirect=0, backoff_factor=0.2),
                cert_reqs="CERT_REQUIRED",
            ),
        )
        return cls(root, client, bucket)

    @contextmanager
    def remote(self):
        check(self.client is not None, "此附件需要连接已配置的对象存储", 503)
        from minio.error import MinioException, S3Error
        from urllib3.exceptions import HTTPError

        try:
            yield self.client
        except S3Error as exc:
            if exc.code in ("NoSuchKey", "NoSuchObject"):
                raise HTTPException(404, "附件不存在") from exc
            raise HTTPException(503, "对象存储访问失败") from exc
        except (MinioException, HTTPError, OSError) as exc:
            raise HTTPException(503, "对象存储暂不可用") from exc

    def put(self, key, content, mime):
        if self.default == "local":
            (self.directory / key).write_bytes(content)
        elif self.default == "oss":
            check(self.oss is not None, "此附件需要连接已配置的阿里云 OSS", 503)
            self.oss.put(key, content, mime)
        else:
            with self.remote() as client:
                client.put_object(
                    self.bucket,
                    key,
                    io.BytesIO(content),
                    len(content),
                    content_type=mime,
                )

    def delete(self, backend, key, poster):
        keys = (key, key + ".jpg") if poster else (key,)
        for item in keys:
            if backend == "local":
                (self.directory / item).unlink(missing_ok=True)
            elif backend == "oss":
                check(self.oss is not None, "此附件需要连接已配置的阿里云 OSS", 503)
                self.oss.delete(item)
            else:
                with self.remote() as client:
                    client.remove_object(self.bucket, item)

    def response(self, row, header, poster=False):
        key = row["id"] + (".jpg" if poster else "")
        mime = "image/jpeg" if poster else row["type"]
        if row["backend"] == "local":
            path = self.directory / key
            check(path.is_file(), "附件不存在", 404)
            return FileResponse(path, media_type=mime)
        if row["backend"] == "oss":
            check(self.oss is not None, "此附件需要连接已配置的阿里云 OSS", 503)
            return RedirectResponse(
                self.oss.presign_get(key),
                status_code=302,
                headers={"Cache-Control": "private, no-store"},
            )
        with self.remote() as client:
            size = client.stat_object(self.bucket, key).size
            start, length = byte_range(header, size)
            stream = client.get_object(self.bucket, key, offset=start, length=length)
        headers = {"Content-Length": str(length), "Accept-Ranges": "bytes"}
        if header:
            headers["Content-Range"] = f"bytes {start}-{start + length - 1}/{size}"

        def close():
            stream.close()
            stream.release_conn()

        return StreamingResponse(
            stream.stream(64 * 1024),
            status_code=206 if header else 200,
            headers=headers,
            media_type=mime,
            background=BackgroundTask(close),
        )

"""Serve a guarded GET-only recognition reader from a fresh fictional PG lab."""
import argparse
from base64 import urlsafe_b64decode, urlsafe_b64encode
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import partial
from hashlib import sha256
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import signal
import subprocess
import sys
import tempfile
from urllib.parse import parse_qs, urlsplit

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from portable import DB, Local, lit
from portable_rc import frozen, install, rc

from fresh_scorer_handoff import (
    HANDLE, HEX, apply_in_lab, load_reviewed_portfolio, matches, need, participants, read as read_review,
)
from mixed_product import apply_product, load_product
from seed import publish, query, seed_demo

PROFILE = "lts-local-recognition/v1"
KEYS = {
    "contributor": re.compile(r"[a-z0-9][a-z0-9-]{0,38}"),
    "problem": re.compile(r"[A-Za-z0-9_.'-]{1,300}"),
    "receipt": re.compile(r"[a-z0-9][a-z0-9-]{0,63}"),
}
CURSOR = re.compile(r"[A-Za-z0-9_~-]{1,256}")
MAX_BYTES = 192_000


def statement(function, *args):
    return "select recognition_read." + function + "(" + ",".join(args) + ");"


@dataclass(frozen=True)
class Reader:
    psql: Path
    port: int
    home: Path
    password: str
    token: str
    cursor_key: bytes

    def outcome(self, sql):
        env = {
            "PATH": os.defpath, "HOME": str(self.home), "TZ": "UTC", "LC_ALL": "C",
            "PGHOST": "127.0.0.1", "PGPORT": str(self.port), "PGDATABASE": DB,
            "PGUSER": "recognition_reader", "PGPASSWORD": self.password, "PGSSLMODE": "disable",
            "PGCONNECT_TIMEOUT": "1", "PGAPPNAME": "fictional-recognition-reader",
            "PGOPTIONS": "-c statement_timeout=2200 -c default_transaction_read_only=on",
        }
        return subprocess.run(
            [self.psql, "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1"],
            input=sql, text=True, capture_output=True, timeout=3,
            env=env,
        )

    def encode_cursor(self, scope, key, limit, data, cutoff, expires):
        fingerprint = urlsafe_b64encode(bytes.fromhex(data["fingerprint"])).decode().rstrip("=")
        contents = [data["last"], fingerprint, cutoff, expires]
        value = urlsafe_b64encode(json.dumps(contents, separators=(",", ":")).encode()).decode().rstrip("=")
        return value + "~" + self.sign(scope, key, limit, value)

    def sign(self, scope, key, limit, value):
        payload = json.dumps([scope, key, limit, value], separators=(",", ":")).encode()
        digest = hmac.new(self.cursor_key, payload, sha256).digest()[:16]
        return urlsafe_b64encode(digest).decode().rstrip("=")

    def decode_cursor(self, scope, key, limit, cursor):
        value, sep, signature = cursor.partition("~")
        if not sep or not hmac.compare_digest(self.sign(scope, key, limit, value), signature):
            return None
        anchor, fingerprint, cutoff, expires = json.loads(urlsafe_b64decode(value + "=" * (-len(value) % 4)))
        return anchor, urlsafe_b64decode(fingerprint + "=").hex(), cutoff, expires

    def read(self, scope, key, limit, cursor):
        envelope = {
            "schema": "native-recognition-economic/v1" if scope == "economic" else "native-recognition/v1",
            "audience": "public", "scope": scope, "key": key,
        }
        cursor_fields = self.decode_cursor(scope, key, limit, cursor) if cursor else None
        if cursor and not cursor_fields:
            return {**envelope, "status": "changed"}
        anchor = cursor_fields[0] if cursor_fields else None
        try:
            result = self.outcome(statement("read_page", lit(scope), lit(key), lit(anchor), str(limit)))
            if result.returncode or len(result.stdout.encode()) > MAX_BYTES:
                return {**envelope, "status": "unavailable"}
            data = json.loads(result.stdout)
        except (OSError, ValueError, subprocess.TimeoutExpired):
            return {**envelope, "status": "unavailable"}
        if data["status"] in ("withdrawn", "stale"):
            return {**envelope, "status": data["status"]}
        cutoff, expires = data["cutoff"], data["expires"]
        if cursor_fields:
            _, fingerprint, cutoff, cursor_expiry = cursor_fields
            # The signed cursor uses PostgreSQL's UTC Z form, also on Python 3.9 stages.
            if (data["fingerprint"] != fingerprint or
                datetime.fromisoformat(cursor_expiry.replace("Z", "+00:00")) <= datetime.now(timezone.utc)):
                return {**envelope, "status": "changed"}
            expires = min(expires, cursor_expiry)
        if data["status"] != "current":
            return {**envelope, "status": "unavailable"}
        if scope == "economic":
            if data["fictionalAccrual"] is None:
                return {**envelope, "status": "unavailable"}
            return {**envelope, "status": "current", "cutoff": cutoff, "expires": expires,
                    "posting": False, "officialPoints": None, "fictionalAccrual": data["fictionalAccrual"]}
        if not data["records"]:
            return {**envelope, "status": "unavailable"}
        next_cursor = self.encode_cursor(scope, key, limit, data, cutoff, expires) if data["last"] else None
        return {**envelope, "status": "current", "cutoff": cutoff, "expires": expires,
                "records": data["records"], "support": data["support"], "complete": data["complete"], "next": next_cursor}


class Handler(BaseHTTPRequestHandler):
    def __init__(self, request, address, server, *, reader):
        self.reader = reader
        request.settimeout(4)
        super().__init__(request, address, server)

    def log_message(self, _format, *_args):
        pass

    def respond(self, code, body):
        payload = json.dumps(body, separators=(",", ":"), ensure_ascii=False).encode()
        if len(payload) > MAX_BYTES:
            payload = b'{"status":"unavailable"}'
            code = 503
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "private, no-store, max-age=0")
        self.send_header("X-Robots-Tag", "noindex")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def do_GET(self):
        tokens = self.headers.get_all("x-lts-local-recognition", [])
        if (len(tokens) != 1 or not tokens[0].isascii() or not hmac.compare_digest(tokens[0], self.reader.token)
            or self.headers.get_all("Host") != [f"127.0.0.1:{self.server.server_port}"]):
            self.respond(404, {"status": "unavailable"})
            return
        try:
            if len(self.path) > 1600:
                raise ValueError()
            request = urlsplit(self.path)
            if request.scheme or request.netloc or request.fragment:
                raise ValueError()
            entries = parse_qs(request.query, keep_blank_values=True, strict_parsing=True, max_num_fields=5)
            if any(len(values) != 1 for values in entries.values()):
                raise ValueError()
            data = {key: values[0] for key, values in entries.items()}
            key, audience = data.pop("key", ""), data.pop("audience", "")
            if audience != "public":
                raise ValueError()
            if request.path == "/v1/economic-view" and not data and KEYS["receipt"].fullmatch(key):
                self.respond(200, self.reader.read("economic", key, 1, None))
                return
            scope, cursor, limit = data.pop("scope", ""), data.pop("cursor", None), data.pop("limit", "12")
            if (request.path != "/v1/public-view" or data or scope not in KEYS or not KEYS[scope].fullmatch(key)
                or cursor is not None and not CURSOR.fullmatch(cursor)
                or limit not in tuple(str(n) for n in range(1, 13))):
                raise ValueError()
        except ValueError:
            self.respond(400, {"status": "unavailable"})
            return
        self.respond(200, self.reader.read(scope, key, int(limit), cursor))

    def reject_mutation(self):
        self.respond(405, {"status": "unavailable"})

    do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_TRACE = do_CONNECT = reject_mutation


def install_reader(lab):
    install(lab)
    lab.query(frozen("sql/recognition-read.sql"), role="admin")
    password = secrets.token_urlsafe(27)
    lab.query(f"alter role recognition_reader login password '{password}';", role="admin")
    return Reader(lab.pg / "psql", lab.port, lab.home, password, secrets.token_urlsafe(32), secrets.token_bytes(32))


def write_endpoint(path, server, token):
    if path.exists() or path.is_symlink():
        raise FileExistsError(path)
    fd, filename = tempfile.mkstemp(prefix=".recognition-endpoint-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            body = {"profile": PROFILE, "url": f"http://127.0.0.1:{server.server_port}", "token": token}
            json.dump(body, file)
        os.link(filename, path)
    finally:
        Path(filename).unlink()


def load_reviewed_recognition(args):
    plans, source = load_reviewed_portfolio(args.portfolio, args.allocation_plan, args.plan_sha256)
    recognition, digest = read_review(args.recognition_plan, 16_384)
    need(matches(HEX, args.recognition_sha256) and digest == args.recognition_sha256,
         "external reviewed recognition-plan SHA-256 mismatch")
    need(type(recognition) is dict and set(recognition) == {
        "profile", "allocation_plan_sha256", "portfolio_sha256", "record",
    } and recognition["profile"] == "lts.reviewed-fictional-recognition-handoff/1"
         and recognition["allocation_plan_sha256"] == source["plan_sha256"]
         and recognition["portfolio_sha256"] == source["portfolio_sha256"],
         "recognition approval does not bind the exact reviewed allocation plan and scorer output")
    record = recognition["record"]
    need(type(record) is dict and "journal" not in record and record.get("recognition") == "recognized"
         and type(record.get("attribution")) is list and len(record["attribution"]) <= 20,
         "review requires recognized fictional metadata with no caller-supplied journal reference")
    for role in record["attribution"]:
        need(type(role) is dict and matches(HANDLE, role.get("handle")) and len(role["handle"]) <= 39,
             "recognition roles require bounded fictional public identities")
    return plans, record


def publish_reviewed_projection(lab, plans, record):
    accrual = apply_in_lab(lab, plans)["journal_projection"]
    allocated = participants(plans)
    attributed = {"fixture:" + role["handle"] for role in record["attribution"]}
    for person in sorted(attributed - allocated):
        need(lab.query(rc("new_person", lit(person)), role="setup") == "t", "fictional role identity enrollment refused")
    for person in sorted(attributed | allocated):
        handle = person.removeprefix("fixture:")
        need(query(lab, "new_account", "setup", lit(handle), lit(person)) == "t",
             "fictional public identity enrollment refused")
    exact_reference = {
        "effect": accrual["effect_id"], "head": accrual["head"], "visibility": accrual["visibility_revision"],
    }
    publish(lab, {**record, "journal": exact_reference}, 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", required=True, type=Path)
    parser.add_argument("--endpoint-file", required=True, type=Path)
    parser.add_argument("--portfolio", type=Path)
    parser.add_argument("--allocation-plan", type=Path)
    parser.add_argument("--plan-sha256")
    parser.add_argument("--recognition-plan", type=Path)
    parser.add_argument("--recognition-sha256")
    parser.add_argument("--mixed-plan", type=Path)
    parser.add_argument("--mixed-plan-sha256")
    args = parser.parse_args()
    handoff_options = (args.portfolio, args.allocation_plan, args.plan_sha256, args.recognition_plan, args.recognition_sha256)
    if any(value is not None for value in handoff_options) and not all(value is not None for value in handoff_options):
        parser.error("reviewed publisher mode requires all five portfolio, allocation, and recognition options")
    if (args.mixed_plan is None) != (args.mixed_plan_sha256 is None) or (args.mixed_plan is not None and args.portfolio is not None):
        parser.error("mixed publisher mode requires a separate complete reviewed plan and its external SHA-256")

    def finish(_sig, _frame):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, finish)
    signal.signal(signal.SIGINT, finish)
    try:
        reviewed = load_reviewed_recognition(args) if args.portfolio is not None else None
        product = load_product(args.mixed_plan, args.mixed_plan_sha256) if args.mixed_plan is not None else None
        with Local(args.pg_bin) as lab:
            reader = install_reader(lab)
            if product is not None:
                print(json.dumps(apply_product(lab, product), separators=(",", ":")), flush=True)
            elif reviewed is not None:
                publish_reviewed_projection(lab, *reviewed)
            else:
                seed_demo(lab)
            with HTTPServer(("127.0.0.1", 0), partial(Handler, reader=reader)) as server:
                write_endpoint(args.endpoint_file, server, reader.token)
                try:
                    server.serve_forever()
                finally:
                    args.endpoint_file.unlink(missing_ok=True)
    except (OSError, ValueError, RuntimeError, TypeError, KeyError, RecursionError, IndexError) as exc:
        parser.exit(2, f"HOLD: {exc}\n")


if __name__ == "__main__":
    main()

"""Expose the owned fictional catch-up projection through the existing guarded reader."""
import hmac
import json
import re
from subprocess import TimeoutExpired
from urllib.parse import parse_qs, urlsplit

from portable import lit
from run import Handler

KEY = re.compile(r"fixture:[a-z0-9][a-z0-9./_-]{0,95}")
GENERATION = re.compile(r"0|[1-9][0-9]{0,14}")


def handler_for(lab, activation):
    read_epoch = ('activation_catchup.read_launch_epoch'
                  if activation.get('read_epoch') == 'activation_catchup.read_launch_epoch' else 'activation_catchup.read_epoch')
    class ActivationHandler(Handler):
        def do_GET(self):
            if not self.path.startswith("/v1/activation-review"):
                return super().do_GET()
            tokens = self.headers.get_all("x-lts-local-recognition", [])
            if (len(tokens) != 1 or not tokens[0].isascii() or not hmac.compare_digest(tokens[0], self.reader.token)
                or self.headers.get_all("Host") != [f"127.0.0.1:{self.server.server_port}"]):
                self.respond(404, {"status": "unavailable"})
                return
            try:
                request = urlsplit(self.path)
                if (len(self.path) > 400 or request.scheme or request.netloc or request.fragment
                    or request.path != "/v1/activation-review"):
                    raise ValueError()
                values = parse_qs(request.query, keep_blank_values=True, strict_parsing=True, max_num_fields=4) if request.query else {}
                if any(len(entries) != 1 for entries in values.values()):
                    raise ValueError()
                scope = values.pop("scope", ["aggregate"])[0]
                key = values.pop("key", [""])[0]
                generation = values.pop("generation", [""])[0]
                after = values.pop("after", [""])[0]
                if (values or scope not in ("aggregate", "profile", "problem")
                    or (key != "" if scope == "aggregate" else not KEY.fullmatch(key))
                    or (generation and not GENERATION.fullmatch(generation))
                    or (after and (scope == "aggregate" or not generation or not KEY.fullmatch(after)))):
                    raise ValueError()
            except ValueError:
                self.respond(400, {"status": "unavailable"})
                return
            try:
                cut = generation or "null"
                data = lab.query("begin read only; set local statement_timeout = '2s'; "
                    f"select {read_epoch}({cut}::bigint,{lit(scope)},{lit(key or None)},{lit(after or None)},13); commit;", role="reader")
                result = json.loads(data)
                if result["status"] == "current" and activation.get("accounting_changed"):
                    result = {"status": "stale", "generation": result["generation"]}
                self.respond(200, result)
            except (OSError, ValueError, RuntimeError, TimeoutExpired):
                self.respond(503, {"status": "unavailable"})

    return ActivationHandler

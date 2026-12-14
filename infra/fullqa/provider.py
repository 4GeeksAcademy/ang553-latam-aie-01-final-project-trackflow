"""Local HTTP fixture for the four Full QA smoke scenarios."""
import ast
import json
import re
import signal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RETURNS_DOC = "returns-policy"
RETURN_WINDOW = re.compile(r"\b(?:return|returns|devoluci[oó]n|devoluciones)\b", re.I)
STANDARD_WINDOW = re.compile(r"30 (?:days|días)", re.I)
FIXTURE_DIR = Path(__file__).with_name("fixtures")


def fixture_symbol(filename, name):
    tree = ast.parse((FIXTURE_DIR / filename).read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == name for target in node.targets
        ):
            return ast.literal_eval(node.value)
        if isinstance(node, ast.FunctionDef) and node.name == name:
            return node
    raise ValueError(f"Missing versioned fixture symbol {name}")


def academic_rfp_fixture():
    base = "test_rfp_e2e_isolated.py"
    academic = "test_rfp_hito9_academic_e2e.py"
    namespace = {
        "STUB_CODE": fixture_symbol(base, "STUB_CODE"),
        "ACADEMIC_MODAVIVA_ASPECTS": fixture_symbol(academic, "ACADEMIC_MODAVIVA_ASPECTS"),
    }
    builder = fixture_symbol(academic, "_academic_stub_code")
    exec(compile(ast.Module(body=[builder], type_ignores=[]), academic, "exec"), namespace)
    handlers, delimiter, _ = namespace["_academic_stub_code"]().partition(
        "class Handler(BaseHTTPRequestHandler):"
    )
    if not delimiter:
        raise ValueError("Versioned RFP fixture format changed")
    exec(compile(handlers, base, "exec"), namespace)
    # The historical fixture injects one invalid reply. This smoke uses its
    # successful academic path; retry faults already have their own tests.
    namespace["failed_modaviva"] = True
    return namespace["content_for"]


def embed(value):
    slot = 0 if RETURN_WINDOW.search(value) else (
        1 if re.search(r"storage|warehouse", value, re.I) else
        2 if re.search(r"delivery|carrier|SLA", value, re.I) else 3
    )
    vector = [0.0] * 1024
    vector[slot] = 1.0
    return vector


def memory_fixture(schema, prompt):
    """Deterministic memory evaluation for Full QA."""

    empty = json.dumps({
        "should_propose": False,
        "proposals": [],
    })

    prefix = chr(10).join([
        "Candidate category: carrier_coverage",
        "<untrusted_user_text>Correction: SEUR now covers ES.</untrusted_user_text>",
        "<untrusted_answer_text>",
    ])

    if (
        schema != "trackflow_memory_carrier_coverage"
        or not prompt.startswith(prefix)
        or not prompt.endswith("</untrusted_answer_text>")
    ):
        return empty

    return json.dumps({
        "should_propose": True,
        "proposals": [{
            "carrier": "SEUR",
            "country": "ES",
            "coverage_rule": "SEUR now covers ES."
        }]
    })


def answer(body, rfp_content):
    messages = body["messages"]
    prompt = messages[-1]["content"]
    schema = (body.get("response_format") or {}).get("json_schema", {}).get("name")
    if schema and schema.startswith("trackflow_rfp_"):
        return rfp_content(schema, prompt)

    if schema and schema.startswith("trackflow_memory_"):
        return memory_fixture(schema, prompt)


    question, _, context = prompt.partition("\n\n")
    _, separator, reference_json = context.partition("\n[")
    references = json.loads("[" + reference_json) if separator else []
    selected = next(
        (i for i, ref in enumerate(references)
         if RETURN_WINDOW.search(question)
         and ref.get("source_document") == RETURNS_DOC
         and ref.get("retrieval_kind") == "primary"
         and STANDARD_WINDOW.search(ref.get("text", ""))),
        None,
    )
    if '"coverage"' in messages[0]["content"]:
        return json.dumps({
            "coverage": "complete" if selected is not None else "insufficient",
            "evidence": [selected] if selected is not None else [],
        })
    return references[selected]["text"] if selected is not None else "INSUFFICIENT_CONTEXT"


def handler_for(rfp_content):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            # Never log prompts, request headers or fixture data.
            pass

        def json_response(self, status, data):
            encoded = json.dumps(data).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def do_GET(self):
            self.json_response(200 if self.path == "/health" else 404, {"fixture": "fullqa"})

        def do_POST(self):
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 2_000_000:
                    raise ValueError("Request size")
                request = json.loads(self.rfile.read(length))
                if self.path == "/v1/embeddings":
                    items = request["input"]
                    if isinstance(items, str):
                        items = [items]
                    self.json_response(200, {"data": [
                        {"index": i, "embedding": embed(item)} for i, item in enumerate(items)
                    ]})
                elif self.path == "/v1/chat/completions":
                    content = answer(request, rfp_content)
                    if request.get("stream"):
                        self.stream_response(content)
                    else:
                        self.json_response(200, {"choices": [
                            {"message": {"content": content}, "finish_reason": "stop"}
                        ]})
                else:
                    self.json_response(404, {"error": "unknown fixture endpoint"})
            except (KeyError, TypeError, ValueError):
                self.json_response(422, {"error": "unsupported Full QA fixture"})

        def stream_response(self, content):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for offset in range(0, len(content), 64):
                chunk = {"choices": [{"delta": {"content": content[offset:offset + 64]}}]}
                self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())
                self.wfile.flush()
            self.wfile.write(b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
    return Handler


def stop_on_sigterm(_signum, _frame):
    # Python runs as PID 1; register a handler so Docker's SIGTERM can exit.
    raise SystemExit(0)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop_on_sigterm)
    with ThreadingHTTPServer(("0.0.0.0", 8080), handler_for(academic_rfp_fixture())) as server:
        server.serve_forever()

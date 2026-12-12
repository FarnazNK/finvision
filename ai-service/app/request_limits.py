"""Limit selected JSON bodies before parsing, including chunked requests."""
from starlette.responses import JSONResponse


class BoundedJsonBody:
    def __init__(self, app, max_bytes: int = 1_000_000):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if (scope["type"] != "http" or scope.get("method") != "POST"
                or scope.get("path") not in {"/api/insights", "/api/portfolio/valuation"}):
            await self.app(scope, receive, send)
            return
        chunks = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body = message.get("body", b"")
            if len(chunks) + len(body) > self.max_bytes:
                await JSONResponse({"detail": "Request body exceeds 1 MB"}, status_code=413)(scope, receive, send)
                return
            chunks.extend(body)
            if not message.get("more_body", False):
                break
        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": bytes(chunks), "more_body": False}
            return await receive()

        await self.app(scope, replay, send)

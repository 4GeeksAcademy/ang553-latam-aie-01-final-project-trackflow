FROM python:3.12-slim@sha256:191083cdf6c7bda8c76158983163ead5d5cf7b77cf3033e805bb0f5296f51b4b
COPY --from=ghcr.io/astral-sh/uv:0.12.5@sha256:e85be844203885286c60ffad8a858d48afb6c5a5c237ca0e67f12e74b8f174b1 /uv /bin/uv
WORKDIR /app
COPY mcps/trackflow/pyproject.toml mcps/trackflow/uv.lock ./
COPY mcps/trackflow/trackflow_mcp/ ./trackflow_mcp/
RUN uv --no-config sync --frozen --no-dev --no-cache
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER 10002:10002
CMD ["/app/.venv/bin/uvicorn", "trackflow_mcp.runtime:create_runtime_app", "--factory", "--host", "127.0.0.1", "--port", "8010"]

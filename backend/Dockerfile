# The KIKI API, for Google Cloud Run (or any container host).
#   Build:    docker build -t kiki-api backend/
#   Run:      docker run -p 8080:8080 --env-file backend/.env kiki-api
#   Migrate:  docker run --env-file backend/.env kiki-api alembic upgrade head   (before each release)
FROM python:3.13-slim

# uv installs the exact versions in uv.lock.
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/app/.venv PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app

# Never run as root.
RUN useradd --create-home --uid 10001 kiki && chown -R kiki /app
USER kiki

ENV APP_ENV=production PORT=8080
EXPOSE 8080
# Cloud Run sends traffic through Google's load balancer; the firewall reads visitor IPs as set by FIREWALL_TRUST.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --no-server-header"]

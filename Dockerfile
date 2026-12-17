FROM python:3.14-alpine

RUN apk upgrade --no-cache && \
    addgroup -g 10001 appgroup && \
    adduser -u 10001 -G appgroup -h /home/appuser -D appuser

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    rm -rf /usr/local/lib/python3.14/site-packages/pip* \
           /usr/local/lib/python3.14/ensurepip \
           /usr/local/bin/pip*

COPY --chown=10001:10001 pyproject.toml README.md ./
COPY --chown=10001:10001 src ./src

ENV PYTHONPATH=/app/src \
    PYTHONUNBUFFERED=1 \
    MCP_HOST=0.0.0.0 \
    MCP_PORT=8000

USER 10001

EXPOSE 8000
ENTRYPOINT ["python", "-m", "ecommerce_mcp.http_server"]

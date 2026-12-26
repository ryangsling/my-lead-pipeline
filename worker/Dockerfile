FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv
WORKDIR /app
RUN useradd -m voice && chown voice /app
USER voice
COPY --chown=voice pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY --chown=voice agent.py hub.py flow.py providers.py ./
RUN .venv/bin/python agent.py download-files
CMD [".venv/bin/python", "agent.py", "start"]

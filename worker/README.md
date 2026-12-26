# Agent Hub voice worker

Use Python 3.12 and uv from this directory. See [Hub setup](../docs/LIVEKIT.md)
for local environment variables and the browser check. The worker reads exported
environment variables. It does not load the Hub's local env file.

```sh
uv sync --locked
uv run --locked ruff check .
uv run --locked python -m pytest -q
```

For a credentialed development session run `uv run --locked python agent.py download-files`
and `uv run --locked python agent.py dev`. The named worker listens for
`hub-voice` dispatches. Use a dedicated test project. Keep the Docker build
context at this directory. The container runs the start command.

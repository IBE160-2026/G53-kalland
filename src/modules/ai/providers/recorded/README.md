# Saved Claude API responses

Messages API responses in the API's own shape (the pilot's `runs/*/raw/*.json`), replayed by a fake client in `../contract.test.ts`, so the tests need no network or key.

- `refusal.json` and `max-tokens.json` are written by hand: a refusal with no text, and an answer cut off at `max_tokens`.
- `success.json` holds a real answer: the text block and token usage are those of pilot image `06.jpg` in the Story 3.5 hand run of prompt v3 (`research/pilot-haiku-metadata-2026-10-28/runs/2026-11-29-v3/generations.json`). The ids, signature and other envelope fields are in the API's shape, since the app stores only the text and usage.

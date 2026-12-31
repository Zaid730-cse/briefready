# BriefReady (Team Atomizers)

Paste a vague project request and get a labelled, editable brief.

## Run

Needs Python 3.10 or newer. The first start needs internet.

- Windows: double-click `start.bat`
- Mac: double-click `start.command`
- Linux: `sh start.sh`

Or by hand:

    pip install -r requirements.txt
    uvicorn app:app

## Accounts

Optional. Stored in `accounts.db` next to the app (name, email, salted password
hash). Delete that file to remove every account. There is no password reset or
email verification. The session cookie is marked `secure` when served over HTTPS.

## Test

    python -m pytest

## Optional AI

Off by default. To turn it on, set these before starting the server
(any OpenAI-compatible chat completions endpoint):

    BRIEFREADY_AI_URL     full URL of the chat completions endpoint
    BRIEFREADY_AI_KEY     your API key (do not commit it)
    BRIEFREADY_AI_MODEL   model name

## Limits

- The rules read English only and rely on keywords, so check every label.
- A quote proves the words exist, not that they were understood.
- Nothing is saved: reloading the page clears the brief.

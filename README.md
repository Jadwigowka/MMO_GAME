# Stealth Game

A standalone repository for the Stealth Game project.

The repository is intended to hold the complete game as its design and architecture develop. The current contents are an initial multiplayer/networking prototype. This is infrastructure, not a finished game implementation.

## Current structure

- `extension/` — TurboWarp custom extension for multiplayer communication.
- `server/` — Python FastAPI WebSocket server used by the extension.
- `render.yaml` — Render deployment configuration.
- `docs/` — notes about the current networking prototype.

## Multiplayer prototype

The extension currently supports:
- connecting to a WebSocket server;
- joining a room with a player name;
- listing players and receiving join/leave events;
- broadcasting and sending direct messages;
- sending structured room announcements with JSON data;
- sharing room-wide string variables that are restored when someone rejoins the same room;
- storing and synchronizing per-player string variables, readable by player ID;
- synchronizing player X/Y positions, including position snapshots for players who join later;
- leaving a room without closing the server connection;
- manually reconnecting to the last server and rejoining the previous room;
- connection and disconnection event hats, plus player-name reporters.

### Run the server locally

Requirements: Python 3.10 or newer.

Linux/macOS:

```sh
cd server
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 3000 --ws-max-size 16384
```

Windows:

```powershell
cd server
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 3000
```

The server listens on port `3000`. Its WebSocket endpoint is `ws://localhost:3000/ws`; health endpoint: `http://localhost:3000/health`.

In the TurboWarp extension, use the WebSocket URL of your server when connecting.

### Deploy on Render

The root `render.yaml` configures a Python web service. Render installs `server/requirements.txt` and starts the FastAPI application with Uvicorn.

## Status

Early prototype. Room variables survive while the server process is running, including periods when a room is empty, but they are not saved to disk and are cleared when the server restarts. Announcements are live events, not message history. Room IDs are public and there is no authentication, matchmaking, moderation, or end-to-end encryption. Player variables are client-writable and must not be trusted for scores, currency, inventory, or other cheat-sensitive state.

The final game architecture and gameplay systems are intentionally not fixed yet. This remains a networking prototype: it does not yet provide a persistent MMO world, accounts, authoritative movement simulation, or anti-cheat validation.

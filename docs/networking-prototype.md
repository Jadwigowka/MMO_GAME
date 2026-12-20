# Networking prototype

This document describes only the initial multiplayer prototype. It is not a commitment to the final game's network architecture.

## Components

- The TurboWarp extension is the game-side adapter.
- The Python FastAPI server relays room events between connected clients.
- The server currently keeps room and player state in memory. Restarting it clears all rooms.

## Protocol messages

Client to server:
- `join`: join a room and set a display name;
- `broadcast`: send a message to everyone in the room;
- `direct`: send a message to one player ID;
- `variable`: update a room-wide string key/value pair. The server stores it and sends the current variable snapshot to players when they join;
- `announcement`: send a room-wide announcement with a title and JSON data payload (up to 4 KiB);
- `player_variable`: update a string variable owned by the sending player. The server stores it on that player and broadcasts the change to the room;
- `position`: publish numeric X/Y coordinates; the server updates the player's state and broadcasts the position to the whole room;
- `leave`: leave the current room while keeping the WebSocket connection open.

Server to client:
- `joined`, `players`, `player_joined`, `player_left`;
- `message`, `announcement`, `variable`, `player_variable`, `position`;
- `error`, `left`.

## Running locally

From the `server/` directory:

```sh
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 3000
```

The WebSocket endpoint is `ws://localhost:3000/ws`; health endpoint: `http://localhost:3000/health`.

## Known limitations

- Room IDs are public and guessable.
- There is no account or identity verification.
- Room variables are kept in server memory even when a room becomes empty, but are cleared on server restart. They are not yet stored in a database.
- Player variables are currently client-writable; the server relays and stores them but does not validate game rules. Do not trust them for scores, currency, inventory, or other cheat-sensitive state.
- There is no authoritative game simulation or anti-cheat validation.
- The extension's default server URL is a placeholder and must be configured.
- Reconnection is currently user-triggered with the reconnect block; it attempts to rejoin the last room after the socket opens.
- The prototype has not yet been validated in a complete end-to-end multiplayer game session.

These limitations should be addressed only after the actual game requirements and threat model are defined.

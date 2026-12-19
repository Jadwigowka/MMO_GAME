# Stealth Game

A standalone repository for the Stealth Game project.

The repository is intended to hold the complete game as its design and architecture develop. The current contents are an initial multiplayer/networking prototype carried over from the separate TurboWarp work. This is infrastructure, not a finished game implementation.

## Current structure

- `extension/` — TurboWarp custom extension for multiplayer communication.
- `server/` — WebSocket relay server used by the extension.
- `render.yaml` — Render deployment configuration.
- `docs/` — notes about the current networking prototype.

## Multiplayer prototype

The extension currently supports:
- connecting to a WebSocket server;
- joining a room with a player name;
- listing players and receiving join/leave events;
- broadcasting and sending direct messages;
- sharing room-wide string variables;
- storing and synchronizing per-player string variables, readable by player ID;
- synchronizing player X/Y positions.

### Run the relay locally

Requirements: Node.js 18 or newer.

```sh
cd server
npm install
npm start
```

The relay listens on port `3000`. Its WebSocket endpoint is `ws://localhost:3000/ws`; health endpoint: `http://localhost:3000/health`.

In the TurboWarp extension, use the local WebSocket URL when connecting from a compatible environment.

## Status

Early prototype. The relay has basic payload and rate limits, but room IDs are public and there is no authentication, persistence, matchmaking, moderation, or end-to-end encryption. Do not use it for sensitive data or production-critical sessions.

The final game architecture, gameplay systems, and multiplayer design are intentionally not fixed yet.

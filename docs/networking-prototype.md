# Networking prototype

This document describes only the initial multiplayer prototype. It is not a commitment to the final game's network architecture.

## Components

- The TurboWarp extension is the game-side adapter.
- The Node.js relay forwards room events between connected clients.
- The relay currently keeps room and player state in memory. Restarting it clears all rooms.

## Protocol messages

Client to server:
- `join`: join a room and set a display name;
- `broadcast`: send a message to everyone in the room;
- `direct`: send a message to one player ID;
- `variable`: publish a string key/value update;
- `position`: publish numeric X/Y coordinates.

Server to client:
- `joined`, `players`, `player_joined`, `player_left`;
- `message`, `variable`, `position`;
- `error`.

## Known limitations

- Room IDs are public and guessable.
- There is no account or identity verification.
- State is in memory and is not persisted.
- There is no authoritative game simulation or anti-cheat validation.
- The extension's default server URL is a placeholder and must be configured.
- The prototype has not yet been validated in a complete end-to-end multiplayer game session.

These limitations should be addressed only after the actual game requirements and threat model are defined.

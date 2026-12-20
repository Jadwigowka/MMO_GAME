import asyncio
import json
import os
import re
import time
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import PlainTextResponse
from starlette.websockets import WebSocketState


PORT = int(os.getenv("PORT", "3000"))
MAX_ROOM_SIZE = min(32, max(2, int(os.getenv("MAX_ROOM_SIZE", "12"))))
MAX_MESSAGE_BYTES = 16 * 1024
RATE_LIMIT = 80
RATE_WINDOW_SECONDS = 10

rooms: dict[str, dict[str, dict]] = {}
room_variables: dict[str, dict[str, str]] = {}
clients: dict[WebSocket, dict] = {}
state_lock = asyncio.Lock()


def public_player(player: dict) -> dict:
    return {
        "id": player["id"],
        "name": player["name"],
        "x": player["x"],
        "y": player["y"],
        "variables": dict(player["variables"]),
    }


def room_players(room: dict) -> list[dict]:
    return [public_player(player) for player in room.values()]


async def send_json(websocket: WebSocket, payload: dict) -> None:
    if websocket.client_state == WebSocketState.CONNECTED:
        try:
            await websocket.send_json(payload)
        except (RuntimeError, WebSocketDisconnect):
            pass


async def broadcast(room: dict, payload: dict, except_ws: WebSocket | None = None) -> None:
    targets = [
        player["ws"]
        for player in list(room.values())
        if player["ws"] is not except_ws
    ]
    if targets:
        await asyncio.gather(
            *(send_json(websocket, payload) for websocket in targets),
            return_exceptions=True,
        )


async def fail(websocket: WebSocket, message: str) -> None:
    await send_json(websocket, {"type": "error", "message": message})


async def leave_room(player: dict) -> None:
    room_id = player.get("room", "")
    if not room_id:
        return

    async with state_lock:
        room = rooms.get(room_id)
        if room is not None:
            room.pop(player["id"], None)
            if not room:
                rooms.pop(room_id, None)
                room = None
        player["room"] = ""

    if room is not None:
        await broadcast(room, {"type": "player_left", "playerId": player["id"]})
        await broadcast(room, {"type": "players", "players": room_players(room)})


async def handle_message(websocket: WebSocket, player: dict, data: dict) -> None:
    message_type = data.get("type")
    if not isinstance(message_type, str):
        await fail(websocket, "Invalid message")
        return

    if message_type == "leave":
        await leave_room(player)
        await send_json(websocket, {"type": "left"})
        return

    if message_type == "join":
        await leave_room(player)

        room_id = str(data.get("room") or "").strip()[:32]
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,32}", room_id):
            await fail(websocket, "Room ID may contain only letters, numbers, _ and -")
            return

        async with state_lock:
            room = rooms.setdefault(room_id, {})
            if len(room) >= MAX_ROOM_SIZE:
                if not room:
                    rooms.pop(room_id, None)
                await fail(websocket, "Room is full")
                return

            raw_name = str(data.get("name") or "Player").strip()
            name = re.sub(r"[<>\x00-\x1f]", "", raw_name)[:24] or "Player"
            player["room"] = room_id
            player["name"] = name
            room[player["id"]] = player
            snapshot = room_players(room)
            variables_snapshot = dict(room_variables.setdefault(room_id, {}))

        await send_json(websocket, {
            "type": "joined",
            "playerId": player["id"],
            "room": room_id,
            "players": snapshot,
            "roomVariables": variables_snapshot,
        })
        await broadcast(room, {
            "type": "player_joined",
            "player": public_player(player),
        }, except_ws=websocket)
        await broadcast(room, {"type": "players", "players": room_players(room)})
        return

    room_id = player.get("room", "")
    if not room_id:
        await fail(websocket, "Join a room first")
        return

    room = rooms.get(room_id)
    if room is None:
        return

    if message_type == "position":
        try:
            x = float(data.get("x"))
            y = float(data.get("y"))
        except (TypeError, ValueError):
            return
        if not (abs(x) <= 100000 and abs(y) <= 100000):
            return
        player["x"] = x
        player["y"] = y
        await broadcast(room, {
            "type": "position",
            "playerId": player["id"],
            "x": x,
            "y": y,
        })

    elif message_type == "variable":
        key = str(data.get("key") or "")[:40]
        value = str(data.get("value") if data.get("value") is not None else "")[:500]
        if key:
            room_variables.setdefault(room_id, {})[key] = value
            await broadcast(room, {
                "type": "variable",
                "playerId": player["id"],
                "key": key,
                "value": value,
            })

    elif message_type == "player_variable":
        key = str(data.get("key") or "").strip()[:40]
        value = str(data.get("value") if data.get("value") is not None else "")[:500]
        if not key:
            return
        player["variables"][key] = value
        await broadcast(room, {
            "type": "player_variable",
            "playerId": player["id"],
            "key": key,
            "value": value,
        })

    elif message_type == "broadcast":
        message = str(data.get("message") or "")[:1000]
        await broadcast(room, {
            "type": "message",
            "from": player["id"],
            "message": message,
        })

    elif message_type == "announcement":
        title = str(data.get("title") or "").strip()[:100]
        payload = data.get("data", {})
        try:
            encoded_payload = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        except (TypeError, ValueError):
            await fail(websocket, "Announcement data must be valid JSON")
            return
        if len(encoded_payload.encode("utf-8")) > 4096:
            await fail(websocket, "Announcement data is too large")
            return
        if not title:
            await fail(websocket, "Announcement title cannot be empty")
            return
        await broadcast(room, {
            "type": "announcement",
            "id": str(uuid.uuid4()),
            "from": player["id"],
            "title": title,
            "data": payload,
        })

    elif message_type == "direct":
        target_id = str(data.get("playerId") or "")
        target = room.get(target_id)
        if target:
            await send_json(target["ws"], {
                "type": "message",
                "from": player["id"],
                "message": str(data.get("message") or "")[:1000],
            })


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield


app = FastAPI(title="Stealth Game Multiplayer Server", lifespan=lifespan)


@app.get("/", response_class=PlainTextResponse)
async def index() -> str:
    return "Stealth Game Python multiplayer server is running.\n"


@app.get("/health")
async def health() -> dict:
    return {
        "ok": True,
        "rooms": len(rooms),
        "players": len(clients),
        "runtime": "python",
    }


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await websocket.accept()
    player = {
        "id": str(uuid.uuid4()),
        "name": "Player",
        "room": "",
        "x": 0,
        "y": 0,
        "variables": {},
        "ws": websocket,
        "window_started_at": time.monotonic(),
        "message_count": 0,
    }
    clients[websocket] = player

    try:
        while True:
            raw = await websocket.receive_text()
            now = time.monotonic()

            if now - player["window_started_at"] > RATE_WINDOW_SECONDS:
                player["window_started_at"] = now
                player["message_count"] = 0

            player["message_count"] += 1
            if player["message_count"] > RATE_LIMIT:
                await fail(websocket, "Rate limit exceeded")
                await websocket.close(code=1008, reason="Rate limit exceeded")
                break

            if len(raw.encode("utf-8")) > MAX_MESSAGE_BYTES:
                await fail(websocket, "Message too large")
                await websocket.close(code=1009, reason="Message too large")
                break

            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                await fail(websocket, "Invalid JSON")
                continue

            if not isinstance(data, dict):
                await fail(websocket, "Invalid message")
                continue

            await handle_message(websocket, player, data)

    except WebSocketDisconnect:
        pass
    finally:
        await leave_room(player)
        clients.pop(websocket, None)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=PORT)

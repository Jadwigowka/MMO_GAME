const http = require('node:http');
const crypto = require('node:crypto');
const {WebSocketServer, WebSocket} = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOM_SIZE = Math.min(32, Math.max(2, Number(process.env.MAX_ROOM_SIZE) || 12));
const MAX_MESSAGE_BYTES = 16 * 1024;
const rooms = new Map();
const clients = new Map();

const server = http.createServer((request, response) => {
    if (request.url === '/health') {
        response.writeHead(200, {'content-type': 'application/json'});
        response.end(JSON.stringify({ok: true, rooms: rooms.size, players: clients.size}));
        return;
    }
    response.writeHead(200, {'content-type': 'text/plain'});
    response.end('TurboWarp Multiplayer relay is running.\n');
});
const wss = new WebSocketServer({noServer: true, maxPayload: MAX_MESSAGE_BYTES});
const heartbeat = setInterval(() => {
    for (const client of wss.clients) if (client.readyState === WebSocket.OPEN) client.ping();
}, 30000);
server.on('close', () => clearInterval(heartbeat));
server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
    }
    wss.handleUpgrade(request, socket, head, ws => wss.emit('connection', ws, request));
});
const send = (ws, payload) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
};
const publicPlayer = player => ({id: player.id, name: player.name, x: player.x, y: player.y, variables: {...player.variables}});
const roomPlayers = room => Array.from(room.values(), publicPlayer);
const broadcast = (room, payload, except = null) => {
    for (const player of room.values()) if (player.ws !== except) send(player.ws, payload);
};
const leaveRoom = player => {
    if (!player.room) return;
    const room = rooms.get(player.room);
    if (room) {
        room.delete(player.id);
        broadcast(room, {type: 'player_left', playerId: player.id});
        if (room.size === 0) rooms.delete(player.room);
        else broadcast(room, {type: 'players', players: roomPlayers(room)});
    }
    player.room = '';
};
const fail = (ws, message) => send(ws, {type: 'error', message});

wss.on('connection', ws => {
    const player = {
        id: crypto.randomUUID(), name: 'Player', room: '', x: 0, y: 0, variables: Object.create(null), ws,
        windowStartedAt: Date.now(), messageCount: 0
    };
    clients.set(ws, player);
    ws.on('message', raw => {
        const now = Date.now();
        if (now - player.windowStartedAt > 10000) {
            player.windowStartedAt = now;
            player.messageCount = 0;
        }
        if (++player.messageCount > 80) {
            fail(ws, 'Rate limit exceeded');
            ws.close(1008, 'Rate limit exceeded');
            return;
        }
        let data;
        try { data = JSON.parse(raw.toString()); }
        catch { fail(ws, 'Invalid JSON'); return; }
        if (!data || typeof data.type !== 'string') { fail(ws, 'Invalid message'); return; }
        if (data.type === 'join') {
            if (player.room) leaveRoom(player);
            const roomId = String(data.room || '').trim().slice(0, 32);
            if (!/^[a-zA-Z0-9_-]{1,32}$/.test(roomId)) {
                fail(ws, 'Room ID may contain only letters, numbers, _ and -');
                return;
            }
            const room = rooms.get(roomId) || new Map();
            if (room.size >= MAX_ROOM_SIZE) { fail(ws, 'Room is full'); return; }
            player.room = roomId;
            player.name = String(data.name || 'Player').trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 24) || 'Player';
            room.set(player.id, player);
            rooms.set(roomId, room);
            send(ws, {type: 'joined', playerId: player.id, room: roomId, players: roomPlayers(room)});
            broadcast(room, {type: 'player_joined', player: publicPlayer(player)}, ws);
            broadcast(room, {type: 'players', players: roomPlayers(room)});
            return;
        }
        if (!player.room) { fail(ws, 'Join a room first'); return; }
        const room = rooms.get(player.room);
        if (!room) return;
        if (data.type === 'position') {
            const x = Number(data.x), y = Number(data.y);
            if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 100000 || Math.abs(y) > 100000) return;
            player.x = x; player.y = y;
            broadcast(room, {type: 'position', playerId: player.id, x, y}, ws);
        } else if (data.type === 'variable') {
            const key = String(data.key || '').slice(0, 40);
            const value = String(data.value ?? '').slice(0, 500);
            if (key) broadcast(room, {type: 'variable', playerId: player.id, key, value});
        } else if (data.type === 'player_variable') {
            const key = String(data.key || '').trim().slice(0, 40);
            const value = String(data.value ?? '').slice(0, 500);
            if (!key) return;
            player.variables[key] = value;
            broadcast(room, {type: 'player_variable', playerId: player.id, key, value});
        } else if (data.type === 'broadcast') {
            broadcast(room, {type: 'message', from: player.id, message: String(data.message || '').slice(0, 1000)});
        } else if (data.type === 'direct') {
            const target = room.get(String(data.playerId || ''));
            if (target) send(target.ws, {type: 'message', from: player.id, message: String(data.message || '').slice(0, 1000)});
        }
    });
    ws.on('close', () => { leaveRoom(player); clients.delete(ws); });
    ws.on('error', () => { leaveRoom(player); clients.delete(ws); });
});
server.listen(PORT, '0.0.0.0', () => console.log('Multiplayer relay listening on port ' + PORT));

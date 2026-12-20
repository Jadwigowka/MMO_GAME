/* TurboWarp Multiplayer Extension
 * Load this file in TurboWarp with "Load extension from URL".
 * Requires the companion WebSocket relay server in multiplayer-server/.
 */
(function (Scratch) {
    'use strict';

    if (!Scratch || !Scratch.extensions) {
        throw new Error('This extension must be loaded by TurboWarp.');
    }

    const DEFAULT_SERVER = 'wss://YOUR-SERVER.onrender.com/ws';

    class MultiplayerExtension {
        constructor() {
            this.socket = null;
            this.serverUrl = DEFAULT_SERVER;
            this.room = '';
            this.playerName = 'Player';
            this.playerId = '';
            this.players = [];
            this._lastMessage = '';
            this._lastSender = '';
            this._lastError = '';
            this._lastEvent = '';
            this.variables = Object.create(null);
            this._lastAnnouncementTitle = '';
            this._lastAnnouncementData = '{}';
            this._lastAnnouncementSender = '';
            this.playerVariables = Object.create(null);
            this.positions = Object.create(null);
            this._connected = false;
            this.joined = false;
            this._lastDisconnectReason = '';
        }

        getInfo() {
            return {
                id: 'twmultiplayer',
                name: 'Multiplayer',
                color1: '#3977C3',
                color2: '#285B9B',
                color3: '#1C4478',
                blocks: [
                    {opcode: 'connect', blockType: Scratch.BlockType.COMMAND, text: 'connect to server [URL]', arguments: {URL: {type: Scratch.ArgumentType.STRING, defaultValue: DEFAULT_SERVER}}},
                    {opcode: 'disconnect', blockType: Scratch.BlockType.COMMAND, text: 'disconnect'},
                    {opcode: 'reconnect', blockType: Scratch.BlockType.COMMAND, text: 'reconnect to last server'},
                    {opcode: 'joinRoom', blockType: Scratch.BlockType.COMMAND, text: 'join room [ROOM] as [NAME]', arguments: {ROOM: {type: Scratch.ArgumentType.STRING, defaultValue: 'lobby'}, NAME: {type: Scratch.ArgumentType.STRING, defaultValue: 'Player'}}},
                    {opcode: 'leaveRoom', blockType: Scratch.BlockType.COMMAND, text: 'leave room'},
                    '---',
                    {opcode: 'broadcastMessage', blockType: Scratch.BlockType.COMMAND, text: 'send message [MESSAGE] to everyone', arguments: {MESSAGE: {type: Scratch.ArgumentType.STRING, defaultValue: 'hello!'}}},
                    {opcode: 'sendAnnouncement', blockType: Scratch.BlockType.COMMAND, text: 'announce [TITLE] with data [DATA]', arguments: {TITLE: {type: Scratch.ArgumentType.STRING, defaultValue: 'Alarm'}, DATA: {type: Scratch.ArgumentType.STRING, defaultValue: '{"event":"alarm","level":3}'}}},
                    {opcode: 'sendToPlayer', blockType: Scratch.BlockType.COMMAND, text: 'send [MESSAGE] to player [PLAYER]', arguments: {MESSAGE: {type: Scratch.ArgumentType.STRING, defaultValue: 'hello!'}, PLAYER: {type: Scratch.ArgumentType.STRING, defaultValue: ''}}},
                    {opcode: 'setSharedVariable', blockType: Scratch.BlockType.COMMAND, text: 'set room variable [KEY] = [VALUE]', arguments: {KEY: {type: Scratch.ArgumentType.STRING, defaultValue: 'score'}, VALUE: {type: Scratch.ArgumentType.STRING, defaultValue: '0'}}},
                    {opcode: 'setMyVariable', blockType: Scratch.BlockType.COMMAND, text: 'set my player variable [KEY] = [VALUE]', arguments: {KEY: {type: Scratch.ArgumentType.STRING, defaultValue: 'health'}, VALUE: {type: Scratch.ArgumentType.STRING, defaultValue: '100'}}}, 
                    {opcode: 'sendPosition', blockType: Scratch.BlockType.COMMAND, text: 'send my position x: [X] y: [Y]', arguments: {X: {type: Scratch.ArgumentType.NUMBER, defaultValue: 0}, Y: {type: Scratch.ArgumentType.NUMBER, defaultValue: 0}}},
                    '---',
                    {opcode: 'whenMessageReceived', blockType: Scratch.BlockType.HAT, text: 'when multiplayer message received'},
                    {opcode: 'whenAnnouncementReceived', blockType: Scratch.BlockType.HAT, text: 'when an announcement is received'},
                    {opcode: 'whenPlayerJoined', blockType: Scratch.BlockType.HAT, text: 'when a player joins'},
                    {opcode: 'whenPlayerLeft', blockType: Scratch.BlockType.HAT, text: 'when a player leaves'},
                    {opcode: 'whenConnected', blockType: Scratch.BlockType.HAT, text: 'when connected to server'},
                    {opcode: 'whenDisconnected', blockType: Scratch.BlockType.HAT, text: 'when disconnected from server'},
                    {opcode: 'whenJoinedWorld', blockType: Scratch.BlockType.HAT, text: 'when joined world'},
                    {opcode: 'whenLeftWorld', blockType: Scratch.BlockType.HAT, text: 'when left world'},
                    {opcode: 'whenSharedVariable', blockType: Scratch.BlockType.HAT, text: 'when room variable changes'},
                    {opcode: 'whenPlayerVariable', blockType: Scratch.BlockType.HAT, text: 'when a player variable changes'},
                    '---',
                    {opcode: 'connected', blockType: Scratch.BlockType.BOOLEAN, text: 'connected?'},
                    {opcode: 'inRoom', blockType: Scratch.BlockType.BOOLEAN, text: 'in a room?'},
                    {opcode: 'myId', blockType: Scratch.BlockType.REPORTER, text: 'my player ID'},
                    {opcode: 'myName', blockType: Scratch.BlockType.REPORTER, text: 'my player name'},
                    {opcode: 'playerName', blockType: Scratch.BlockType.REPORTER, text: 'name of player [PLAYER]', arguments: {PLAYER: {type: Scratch.ArgumentType.STRING, defaultValue: ''}}},
                    {opcode: 'playerCount', blockType: Scratch.BlockType.REPORTER, text: 'players in room'},
                    {opcode: 'playerList', blockType: Scratch.BlockType.REPORTER, text: 'player IDs'},
                    {opcode: 'lastMessage', blockType: Scratch.BlockType.REPORTER, text: 'last message'},
                    {opcode: 'lastAnnouncementTitle', blockType: Scratch.BlockType.REPORTER, text: 'last announcement title'},
                    {opcode: 'lastAnnouncementData', blockType: Scratch.BlockType.REPORTER, text: 'last announcement data (JSON)'},
                    {opcode: 'lastAnnouncementSender', blockType: Scratch.BlockType.REPORTER, text: 'last announcement sender ID'},
                    {opcode: 'lastSender', blockType: Scratch.BlockType.REPORTER, text: 'last sender ID'},
                    {opcode: 'lastEvent', blockType: Scratch.BlockType.REPORTER, text: 'last multiplayer event'},
                    {opcode: 'lastError', blockType: Scratch.BlockType.REPORTER, text: 'connection error'},
                    {opcode: 'getSharedVariable', blockType: Scratch.BlockType.REPORTER, text: 'room variable [KEY]', arguments: {KEY: {type: Scratch.ArgumentType.STRING, defaultValue: 'score'}}},
                    {opcode: 'getMyVariable', blockType: Scratch.BlockType.REPORTER, text: 'my player variable [KEY]', arguments: {KEY: {type: Scratch.ArgumentType.STRING, defaultValue: 'health'}}},
                    {opcode: 'getPlayerVariable', blockType: Scratch.BlockType.REPORTER, text: 'player [PLAYER] variable [KEY]', arguments: {PLAYER: {type: Scratch.ArgumentType.STRING, defaultValue: ''}, KEY: {type: Scratch.ArgumentType.STRING, defaultValue: 'health'}}},
                    {opcode: 'getPlayerX', blockType: Scratch.BlockType.REPORTER, text: 'player [PLAYER] x', arguments: {PLAYER: {type: Scratch.ArgumentType.STRING, defaultValue: ''}}},
                    {opcode: 'getPlayerY', blockType: Scratch.BlockType.REPORTER, text: 'player [PLAYER] y', arguments: {PLAYER: {type: Scratch.ArgumentType.STRING, defaultValue: ''}}}
                ]
            };
        }

        _send(data) {
            if (this.socket && this.socket.readyState === WebSocket.OPEN) {
                this.socket.send(JSON.stringify(data));
                return true;
            }
            this._lastError = 'Not connected';
            return false;
        }

        connect(args) {
            const url = String(args.URL || '').trim();
            if (!/^wss?:\/\/[^ ]+$/i.test(url)) {
                this._lastError = 'Server URL must start with ws:// or wss://';
                return;
            }
            const previousRoom = this.room;
            const previousName = this.playerName;
            this.disconnect();
            this.room = previousRoom;
            this.playerName = previousName;
            this.serverUrl = url;
            try {
                const socket = new WebSocket(url);
                this.socket = socket;
                socket.onopen = () => {
                    this._connected = true;
                    this._lastError = '';
                    this._lastEvent = 'connected';
                    this._startHat('whenConnected');
                    if (previousRoom) {
                        this._send({type: 'join', room: previousRoom, name: previousName});
                    }
                };
                socket.onmessage = event => this._handleMessage(event.data);
                socket.onerror = () => {
                    this._lastError = 'WebSocket connection failed';
                };
                socket.onclose = () => {
                    this._connected = false;
                    this.joined = false;
                    this.playerId = '';
                    this.players = [];
                    this._lastEvent = 'disconnected';
                    this._lastDisconnectReason = 'Connection closed';
                    this._startHat('whenDisconnected');
                };
            } catch (error) {
                this._lastError = String(error && error.message || error);
            }
        }

        reconnect() {
            if (!this.serverUrl) {
                this._lastError = 'No previous server URL';
                return;
            }
            this.connect({URL: this.serverUrl});
        }

        disconnect() {
            if (this.socket) {
                const oldSocket = this.socket;
                this.socket = null;
                oldSocket.onclose = null;
                oldSocket.close();
            }
            this._connected = false;
            this.joined = false;
            this.playerId = '';
            this.players = [];
            this.positions = Object.create(null);
            this.playerVariables = Object.create(null);
            this.room = '';
        }

        joinRoom(args) {
            const room = String(args.ROOM || '').trim();
            const name = String(args.NAME || 'Player').trim();
            if (!this._connected) {
                this._lastError = 'Connect to a server first';
                return;
            }
            if (!/^[a-zA-Z0-9_-]{1,32}$/.test(room)) {
                this._lastError = 'Room name: 1–32 letters, numbers, _ or -';
                return;
            }
            this.room = room;
            this.playerName = name.slice(0, 24) || 'Player';
            this._send({type: 'join', room, name: this.playerName});
        }

        leaveRoom() {
            if (!this.joined) return;
            this._send({type: 'leave'});
            this.joined = false;
            this.room = '';
            this.players = [];
            this.positions = Object.create(null);
            this.playerVariables = Object.create(null);
        }

        broadcastMessage(args) {
            this._send({type: 'broadcast', message: String(args.MESSAGE ?? '')});
        }

        sendAnnouncement(args) {
            const title = String(args.TITLE ?? '').trim();
            const rawData = String(args.DATA ?? '{}');
            let data;
            try {
                data = JSON.parse(rawData);
            } catch (error) {
                this._lastError = 'Announcement data must be valid JSON';
                return;
            }
            this._send({type: 'announcement', title, data});
        }

        sendToPlayer(args) {
            this._send({type: 'direct', playerId: String(args.PLAYER || ''), message: String(args.MESSAGE ?? '')});
        }

        setSharedVariable(args) {
            this._send({type: 'variable', key: String(args.KEY || ''), value: String(args.VALUE ?? '')});
        }

        setMyVariable(args) {
            this._send({type: 'player_variable', key: String(args.KEY || ''), value: String(args.VALUE ?? '')});
        }

        sendPosition(args) {
            this._send({type: 'position', x: Number(args.X) || 0, y: Number(args.Y) || 0});
        }

        _handleMessage(raw) {
            let data;
            try {
                data = JSON.parse(raw);
            } catch (error) {
                this._lastError = 'Invalid message received from server';
                return;
            }

            switch (data.type) {
            case 'joined':
                this.joined = true;
                this.playerId = String(data.playerId || '');
                this.players = Array.isArray(data.players) ? data.players : [];
                this.positions = Object.create(null);
                this.playerVariables = Object.create(null);
                for (const player of this.players) {
                    if (!player || !player.id) continue;
                    this.positions[player.id] = {x: Number(player.x) || 0, y: Number(player.y) || 0};
                    this.playerVariables[player.id] = Object.assign(Object.create(null), player.variables || {});
                }
                this.variables = Object.assign(Object.create(null), data.roomVariables || {});
                this._lastEvent = 'joined';
                this._startHat('whenJoinedWorld');
                break;
            case 'players':
                this.players = Array.isArray(data.players) ? data.players : [];
                for (const player of this.players) {
                    if (!player || !player.id) continue;
                    this.positions[player.id] = {x: Number(player.x) || 0, y: Number(player.y) || 0};
                    this.playerVariables[player.id] = Object.assign(Object.create(null), player.variables || {});
                }
                break;
            case 'left':
                this.joined = false;
                this.room = '';
                this.players = [];
                this.positions = Object.create(null);
                this.playerVariables = Object.create(null);
                this._lastEvent = 'left room';
                this._startHat('whenLeftWorld');
                break;
            case 'player_joined':
                if (data.player && data.player.id) {
                    this.players = this.players.filter(p => p.id !== data.player.id).concat(data.player);
                    this.positions[data.player.id] = {x: Number(data.player.x) || 0, y: Number(data.player.y) || 0};
                    this.playerVariables[data.player.id] = Object.assign(Object.create(null), data.player.variables || {});
                }
                this._lastSender = String(data.player && data.player.id || '');
                this._lastEvent = 'player joined';
                this._startHat('whenPlayerJoined');
                break;
            case 'player_left':
                this.players = this.players.filter(p => p.id !== data.playerId);
                delete this.positions[String(data.playerId || '')];
                delete this.playerVariables[String(data.playerId || '')];
                this._lastSender = String(data.playerId || '');
                this._lastEvent = 'player left';
                this._startHat('whenPlayerLeft');
                break;
            case 'announcement':
                this._lastAnnouncementTitle = String(data.title || '');
                this._lastAnnouncementData = JSON.stringify(data.data ?? {});
                this._lastAnnouncementSender = String(data.from || '');
                this._lastEvent = 'announcement';
                this._lastSender = this._lastAnnouncementSender;
                this._startHat('whenAnnouncementReceived');
                break;
            case 'message':
                this._lastMessage = String(data.message ?? '');
                this._lastSender = String(data.from || '');
                this._lastEvent = 'message';
                this._startHat('whenMessageReceived');
                break;
            case 'variable':
                this.variables[String(data.key)] = String(data.value ?? '');
                this._lastSender = String(data.playerId || '');
                this._lastEvent = 'variable';
                this._startHat('whenSharedVariable');
                break;
            case 'player_variable': {
                const playerId = String(data.playerId || '');
                const key = String(data.key || '');
                if (!this.playerVariables[playerId]) this.playerVariables[playerId] = Object.create(null);
                this.playerVariables[playerId][key] = String(data.value ?? '');
                const player = this.players.find(item => item.id === playerId);
                if (player) {
                    if (!player.variables) player.variables = Object.create(null);
                    player.variables[key] = String(data.value ?? '');
                }
                this._lastSender = playerId;
                this._lastEvent = 'player variable';
                this._startHat('whenPlayerVariable');
                break;
            }
            case 'position': {
                const id = String(data.playerId || '');
                const position = {x: Number(data.x) || 0, y: Number(data.y) || 0};
                this.positions[id] = position;
                const player = this.players.find(item => item.id === id);
                if (player) {
                    player.x = position.x;
                    player.y = position.y;
                }
                break;
            }
            case 'error':
                this._lastError = String(data.message || 'Server error');
                break;
            }
        }

        _startHat(opcode) {
            if (Scratch.vm && Scratch.vm.runtime) {
                Scratch.vm.runtime.startHats('twmultiplayer_' + opcode);
            }
        }

        connected() { return this._connected; }
        inRoom() { return this.joined; }
        myId() { return this.playerId; }
        myName() { return this.playerName; }
        playerName(args) {
            const id = String(args.PLAYER || '');
            const player = this.players.find(item => item.id === id);
            return player ? String(player.name || '') : '';
        }
        playerCount() { return this.players.length; }
        playerList() { return this.players.map(p => p.id).join(', '); }
        lastMessage() { return this._lastMessage; }
        lastAnnouncementTitle() { return this._lastAnnouncementTitle; }
        lastAnnouncementData() { return this._lastAnnouncementData; }
        lastAnnouncementSender() { return this._lastAnnouncementSender; }
        lastSender() { return this._lastSender; }
        lastEvent() { return this._lastEvent; }
        lastError() { return this._lastError; }
        getSharedVariable(args) { return this.variables[String(args.KEY)] ?? ''; }
        getMyVariable(args) { return this.getPlayerVariable({PLAYER: this.playerId, KEY: args.KEY}); }
        getPlayerVariable(args) {
            const playerId = String(args.PLAYER || '');
            const key = String(args.KEY || '');
            const player = this.players.find(item => item.id === playerId);
            return this.playerVariables[playerId]?.[key] ?? player?.variables?.[key] ?? '';
        }
        getPlayerX(args) {
            const player = this._findPlayer(args.PLAYER);
            return player ? Number(player.x) || 0 : 0;
        }
        getPlayerY(args) {
            const player = this._findPlayer(args.PLAYER);
            return player ? Number(player.y) || 0 : 0;
        }
        _findPlayer(id) {
            const key = String(id || '');
            const player = this.players.find(p => p.id === key);
            const pos = this.positions[key];
            if (pos) return pos;
            return player || null;
        }
    }

    Scratch.extensions.register(new MultiplayerExtension());
})(Scratch);

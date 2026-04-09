import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TOKEN_FILE = path.join(__dirname, '../data/spotify_tokens.json');

class SpotifyController {
    constructor(clientId, clientSecret, redirectUri) {
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
        this.accessToken = null;
        this.refreshToken = null;
        this.expiresAt = 0;

        // Multi-device support
        this.knownDevices = {};      // { deviceId: { name, type, alias, lastUsed } }
        this.defaultDeviceId = null;  // Fallback device when no name is specified
        this.lastUsedDeviceId = null; // Last device that was used for playback

        this._loadTokens();
    }

    // === AUTH ===

    getAuthUrl() {
        const scopes = [
            'user-read-playback-state',
            'user-modify-playback-state',
            'user-read-currently-playing',
            'streaming',
            'app-remote-control'
        ].join(' ');

        return `https://accounts.spotify.com/authorize?` +
            `client_id=${this.clientId}` +
            `&response_type=code` +
            `&redirect_uri=${encodeURIComponent(this.redirectUri)}` +
            `&scope=${encodeURIComponent(scopes)}`;
    }

    async handleCallback(code) {
        const res = await fetch('https://accounts.spotify.com/api/token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': 'Basic ' + Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')
            },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                redirect_uri: this.redirectUri
            })
        });

        if (!res.ok) throw new Error('Spotify auth failed: ' + await res.text());

        const data = await res.json();
        this.accessToken = data.access_token;
        this.refreshToken = data.refresh_token;
        this.expiresAt = Date.now() + (data.expires_in * 1000) - 60000;
        this._saveTokens();

        // Auto-discover devices after auth
        await this.refreshDeviceList();
        return true;
    }

    async _refreshAccessToken() {
        if (!this.refreshToken) throw new Error('Not authenticated with Spotify. Visit /auth/spotify');

        const res = await fetch('https://accounts.spotify.com/api/token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': 'Basic ' + Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')
            },
            body: new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: this.refreshToken
            })
        });

        if (!res.ok) throw new Error('Token refresh failed');

        const data = await res.json();
        this.accessToken = data.access_token;
        if (data.refresh_token) this.refreshToken = data.refresh_token;
        this.expiresAt = Date.now() + (data.expires_in * 1000) - 60000;
        this._saveTokens();
    }

    async _getToken() {
        if (Date.now() >= this.expiresAt) await this._refreshAccessToken();
        return this.accessToken;
    }

    isAuthenticated() {
        return !!this.refreshToken;
    }

    // === DEVICE MANAGEMENT ===

    // Refresh the list of known devices from Spotify
    async refreshDeviceList() {
        try {
            const devices = await this.getDevices();
            for (const d of devices) {
                // Merge with existing known device data (preserve aliases)
                const existing = this.knownDevices[d.id] || {};
                this.knownDevices[d.id] = {
                    name: d.name,
                    type: d.type.toLowerCase(),  // Smartphone, Computer, Tablet, Speaker, etc.
                    alias: existing.alias || null,
                    lastUsed: existing.lastUsed || null,
                    isActive: d.is_active
                };
            }
            this._saveTokens();
            console.log(`[Spotify] Refreshed devices: ${devices.map(d => `${d.name} (${d.type})`).join(', ') || 'none online'}`);
            return devices;
        } catch (e) {
            console.warn('[Spotify] Could not refresh devices:', e.message);
            return [];
        }
    }

    // Set a friendly alias for a device (e.g., "my phone", "bedroom speaker")
    setDeviceAlias(deviceId, alias) {
        if (this.knownDevices[deviceId]) {
            this.knownDevices[deviceId].alias = alias.toLowerCase();
        } else {
            this.knownDevices[deviceId] = { name: 'Unknown', type: 'unknown', alias: alias.toLowerCase(), lastUsed: null };
        }
        this._saveTokens();
    }

    // Set the default device (used when user doesn't specify a device name)
    setDefaultDevice(deviceId) {
        this.defaultDeviceId = deviceId;
        this._saveTokens();
        const dev = this.knownDevices[deviceId];
        console.log(`[Spotify] Default device set: ${dev?.name || deviceId}`);
    }

    // Smart device resolution — find a device by name, alias, or type
    async resolveDevice(query = null) {
        // Refresh devices to get current online list
        const liveDevices = await this.getDevices();

        // Update known devices with live status
        const liveIds = new Set();
        for (const d of liveDevices) {
            liveIds.add(d.id);
            const existing = this.knownDevices[d.id] || {};
            this.knownDevices[d.id] = {
                name: d.name,
                type: d.type.toLowerCase(),
                alias: existing.alias || null,
                lastUsed: existing.lastUsed || null,
                isActive: d.is_active
            };
        }

        // If a specific device name/alias was requested, find it
        if (query) {
            const q = query.toLowerCase().trim();

            // Common aliases → device type mapping
            const typeAliases = {
                'phone': 'smartphone',
                'mobile': 'smartphone',
                'cell': 'smartphone',
                'iphone': 'smartphone',
                'android': 'smartphone',
                'ipad': 'tablet',
                'tablet': 'tablet',
                'computer': 'computer',
                'pc': 'computer',
                'laptop': 'computer',
                'desktop': 'computer',
                'mac': 'computer',
                'macbook': 'computer',
                'speaker': 'speaker',
                'tv': 'tv',
                'cast': 'castaudio',
                'chromecast': 'castaudio',
                'web': 'computer',
                'web player': 'computer',
            };

            // 1. Try exact alias match
            for (const [id, dev] of Object.entries(this.knownDevices)) {
                if (dev.alias && dev.alias === q && liveIds.has(id)) {
                    return id;
                }
            }

            // 2. Try name match (fuzzy — contains)
            for (const d of liveDevices) {
                if (d.name.toLowerCase().includes(q) || q.includes(d.name.toLowerCase())) {
                    return d.id;
                }
            }

            // 3. Try type alias match
            const targetType = typeAliases[q] || q;
            for (const d of liveDevices) {
                if (d.type.toLowerCase() === targetType) {
                    return d.id;
                }
            }

            // 4. Try partial type match
            for (const d of liveDevices) {
                if (d.type.toLowerCase().includes(q) || q.includes(d.type.toLowerCase())) {
                    return d.id;
                }
            }

            console.warn(`[Spotify] No device matched "${query}". Available: ${liveDevices.map(d => d.name).join(', ')}`);
        }

        // No query or no match — use smart fallback
        // Priority: active device → default device → last used → first available
        const activeDevice = liveDevices.find(d => d.is_active);
        if (activeDevice) return activeDevice.id;

        if (this.defaultDeviceId && liveIds.has(this.defaultDeviceId)) {
            return this.defaultDeviceId;
        }

        if (this.lastUsedDeviceId && liveIds.has(this.lastUsedDeviceId)) {
            return this.lastUsedDeviceId;
        }

        if (liveDevices.length > 0) return liveDevices[0].id;

        throw new Error('No Spotify devices found. Open Spotify on any of your devices first.');
    }

    // Get all known devices with their online status
    async getDevicesStatus() {
        const liveDevices = await this.getDevices();
        const liveMap = {};
        for (const d of liveDevices) {
            liveMap[d.id] = d;
        }

        const result = [];
        // First add live devices
        for (const d of liveDevices) {
            const known = this.knownDevices[d.id] || {};
            result.push({
                id: d.id,
                name: d.name,
                type: d.type,
                alias: known.alias || null,
                isActive: d.is_active,
                isOnline: true,
                isDefault: d.id === this.defaultDeviceId
            });
        }

        // Then add known-but-offline devices
        for (const [id, dev] of Object.entries(this.knownDevices)) {
            if (!liveMap[id]) {
                result.push({
                    id,
                    name: dev.name,
                    type: dev.type,
                    alias: dev.alias || null,
                    isActive: false,
                    isOnline: false,
                    isDefault: id === this.defaultDeviceId
                });
            }
        }

        return result;
    }

    // === API CALLS ===

    async _api(endpoint, method = 'GET', body = null) {
        const token = await this._getToken();
        const opts = {
            method,
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
        };
        if (body) opts.body = JSON.stringify(body);

        const res = await fetch(`https://api.spotify.com/v1${endpoint}`, opts);

        if (res.status === 204) return null;
        if (!res.ok) {
            const err = await res.text();
            throw new Error(`Spotify API (${endpoint}): ${err}`);
        }
        return res.json();
    }

    // Get all available devices
    async getDevices() {
        const data = await this._api('/me/player/devices');
        return data.devices || [];
    }

    // Get current playback state
    async getPlayback() {
        return this._api('/me/player');
    }

    // === PLAYBACK CONTROLS (all support optional device name) ===

    async play(deviceQuery = null) {
        const deviceId = await this.resolveDevice(deviceQuery);
        await this._api(`/me/player/play?device_id=${deviceId}`, 'PUT');
        this._markLastUsed(deviceId);
    }

    async pause() {
        await this._api('/me/player/pause', 'PUT');
    }

    async next(deviceQuery = null) {
        const deviceId = await this.resolveDevice(deviceQuery);
        await this._api(`/me/player/next?device_id=${deviceId}`, 'POST');
        this._markLastUsed(deviceId);
    }

    async previous(deviceQuery = null) {
        const deviceId = await this.resolveDevice(deviceQuery);
        await this._api(`/me/player/previous?device_id=${deviceId}`, 'POST');
        this._markLastUsed(deviceId);
    }

    async setVolume(percent, deviceQuery = null) {
        const deviceId = await this.resolveDevice(deviceQuery);
        await this._api(`/me/player/volume?volume_percent=${percent}&device_id=${deviceId}`, 'PUT');
        this._markLastUsed(deviceId);
    }

    // Transfer playback to a specific device
    async transferPlayback(deviceQuery) {
        const deviceId = await this.resolveDevice(deviceQuery);
        await this._api('/me/player', 'PUT', {
            device_ids: [deviceId],
            play: true
        });
        this._markLastUsed(deviceId);
        const dev = this.knownDevices[deviceId];
        return dev?.name || deviceQuery;
    }

    // Search and play a song — optionally on a specific device
    async playSong(query, deviceQuery = null) {
        const deviceId = await this.resolveDevice(deviceQuery);

        // Search first
        const results = await this._api(`/search?q=${encodeURIComponent(query)}&type=track&limit=1`);

        if (!results?.tracks?.items?.length) {
            throw new Error(`No results found for "${query}"`);
        }

        const track = results.tracks.items[0];

        // Play on the target device
        await this._api(`/me/player/play?device_id=${deviceId}`, 'PUT', {
            uris: [track.uri]
        });

        this._markLastUsed(deviceId);
        const deviceName = this.knownDevices[deviceId]?.name || 'your device';
        return { trackName: `${track.name} by ${track.artists[0].name}`, deviceName };
    }

    // Mark a device as last used
    _markLastUsed(deviceId) {
        this.lastUsedDeviceId = deviceId;
        if (this.knownDevices[deviceId]) {
            this.knownDevices[deviceId].lastUsed = Date.now();
        }
        this._saveTokens();
    }

    // === BACKWARD COMPAT ===
    // Keep setPreferredDevice working for the auth flow
    async setPreferredDevice(deviceId) {
        this.setDefaultDevice(deviceId);
    }

    get preferredDeviceId() {
        return this.defaultDeviceId;
    }

    // === TOKEN PERSISTENCE ===

    _saveTokens() {
        try {
            const dir = path.dirname(TOKEN_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(TOKEN_FILE, JSON.stringify({
                accessToken: this.accessToken,
                refreshToken: this.refreshToken,
                expiresAt: this.expiresAt,
                knownDevices: this.knownDevices,
                defaultDeviceId: this.defaultDeviceId,
                lastUsedDeviceId: this.lastUsedDeviceId
            }));
        } catch (e) {
            console.warn('[Spotify] Could not save tokens:', e.message);
        }
    }

    _loadTokens() {
        try {
            if (fs.existsSync(TOKEN_FILE)) {
                const data = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf-8'));
                this.accessToken = data.accessToken;
                this.refreshToken = data.refreshToken;
                this.expiresAt = data.expiresAt || 0;
                this.knownDevices = data.knownDevices || {};
                this.defaultDeviceId = data.defaultDeviceId || data.preferredDeviceId || null;
                this.lastUsedDeviceId = data.lastUsedDeviceId || null;
                console.log('[Spotify] Tokens loaded — authenticated');
            }
        } catch (e) {
            console.warn('[Spotify] No saved tokens found');
        }
    }
}

export default SpotifyController;

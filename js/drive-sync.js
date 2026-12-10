// drive-sync.js — Sincronización LWW con un archivo en Google Drive appDataFolder
class DriveSyncManager {
    constructor() {
        this.SYNC_FILENAME = 'txanpon-sync.json';
        this.SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
        this.PUSH_DEBOUNCE_MS = 3000;
        this.tokenClient = null;
        this.accessToken = null;
        this.tokenExpiresAt = 0;
        this.pushTimer = null;
        this.pushInFlight = false;
        this.pullInFlight = false;
        this.app = null;
        this._onlineHandlerBound = false;
    }

    get clientId() {
        return (typeof GOOGLE_CLIENT_ID !== 'undefined' && GOOGLE_CLIENT_ID) || '';
    }

    isConfigured() {
        const id = this.clientId.trim();
        return !!id && !id.includes('YOUR_GOOGLE_CLIENT_ID');
    }

    isEnabled() {
        return localStorage.getItem('driveSyncConnected') === '1';
    }

    isConnected() {
        return this.isEnabled() && !!this.accessToken && Date.now() < this.tokenExpiresAt - 5000;
    }

    getMeta() {
        return {
            fileId: localStorage.getItem('driveFileId') || null,
            lastLocalChangeAt: localStorage.getItem('lastLocalChangeAt') || null,
            lastSyncedRemoteAt: localStorage.getItem('lastSyncedRemoteAt') || null
        };
    }

    setMeta(partial) {
        if (partial.fileId !== undefined) {
            if (partial.fileId) localStorage.setItem('driveFileId', partial.fileId);
            else localStorage.removeItem('driveFileId');
        }
        if (partial.lastLocalChangeAt !== undefined) {
            if (partial.lastLocalChangeAt) localStorage.setItem('lastLocalChangeAt', partial.lastLocalChangeAt);
            else localStorage.removeItem('lastLocalChangeAt');
        }
        if (partial.lastSyncedRemoteAt !== undefined) {
            if (partial.lastSyncedRemoteAt) localStorage.setItem('lastSyncedRemoteAt', partial.lastSyncedRemoteAt);
            else localStorage.removeItem('lastSyncedRemoteAt');
        }
    }

    attach(app) {
        this.app = app;
        if (!this._onlineHandlerBound) {
            this._onlineHandlerBound = true;
            window.addEventListener('online', () => {
                if (this.isEnabled()) this.schedulePush();
            });
        }
    }

    async waitForGis(timeoutMs = 10000) {
        const start = Date.now();
        while (typeof google === 'undefined' || !google.accounts?.oauth2) {
            if (Date.now() - start > timeoutMs) {
                throw new Error('Google Identity Services no cargó. Revisa la conexión.');
            }
            await new Promise((r) => setTimeout(r, 100));
        }
    }

    ensureTokenClient() {
        if (this.tokenClient) return;
        if (!this.isConfigured()) {
            throw new Error('Configura GOOGLE_CLIENT_ID en js/google-config.js');
        }
        this.tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: this.clientId,
            scope: this.SCOPE,
            callback: () => {}
        });
    }

    requestAccessToken(prompt) {
        return new Promise(async (resolve, reject) => {
            try {
                await this.waitForGis();
                this.ensureTokenClient();
                this.tokenClient.callback = (resp) => {
                    if (resp.error) {
                        reject(new Error(resp.error));
                        return;
                    }
                    this.accessToken = resp.access_token;
                    const expiresIn = (resp.expires_in || 3600) * 1000;
                    this.tokenExpiresAt = Date.now() + expiresIn;
                    resolve(resp);
                };
                this.tokenClient.requestAccessToken({ prompt: prompt || '' });
            } catch (err) {
                reject(err);
            }
        });
    }

    async ensureAccessToken({ interactive = false } = {}) {
        if (this.isConnected()) return this.accessToken;
        try {
            await this.requestAccessToken(interactive ? 'consent' : '');
            return this.accessToken;
        } catch (err) {
            if (!interactive) {
                await this.requestAccessToken('consent');
                return this.accessToken;
            }
            throw err;
        }
    }

    async connect() {
        await this.ensureAccessToken({ interactive: true });
        localStorage.setItem('driveSyncConnected', '1');
        await this.ensureSyncFile();
        return true;
    }

    disconnect() {
        if (this.accessToken && typeof google !== 'undefined' && google.accounts?.oauth2) {
            try {
                google.accounts.oauth2.revoke(this.accessToken, () => {});
            } catch (_) { /* ignore */ }
        }
        this.accessToken = null;
        this.tokenExpiresAt = 0;
        localStorage.removeItem('driveSyncConnected');
        // Conservamos driveFileId / timestamps por si reconecta el mismo dispositivo
        if (this.pushTimer) {
            clearTimeout(this.pushTimer);
            this.pushTimer = null;
        }
    }

    async driveFetch(url, options = {}) {
        await this.ensureAccessToken({ interactive: false });
        const headers = {
            Authorization: `Bearer ${this.accessToken}`,
            ...(options.headers || {})
        };
        const res = await fetch(url, { ...options, headers });
        if (res.status === 401) {
            this.accessToken = null;
            await this.ensureAccessToken({ interactive: true });
            headers.Authorization = `Bearer ${this.accessToken}`;
            return fetch(url, { ...options, headers });
        }
        return res;
    }

    async findSyncFile() {
        const q = encodeURIComponent(`name='${this.SYNC_FILENAME}' and trashed=false`);
        const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`;
        const res = await this.driveFetch(url);
        if (!res.ok) {
            const text = await res.text();
            throw new Error(`No se pudo listar archivos de Drive (${res.status}): ${text}`);
        }
        const data = await res.json();
        return (data.files && data.files[0]) || null;
    }

    async ensureSyncFile() {
        const meta = this.getMeta();
        if (meta.fileId) {
            const check = await this.driveFetch(
                `https://www.googleapis.com/drive/v3/files/${meta.fileId}?fields=id,name`,
            );
            if (check.ok) return meta.fileId;
            this.setMeta({ fileId: null });
        }
        const existing = await this.findSyncFile();
        if (existing) {
            this.setMeta({ fileId: existing.id });
            return existing.id;
        }
        // Crear archivo vacío; el primer push lo rellenará
        const metadata = {
            name: this.SYNC_FILENAME,
            parents: ['appDataFolder']
        };
        const form = new FormData();
        form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
        form.append('file', new Blob([JSON.stringify({ version: '1.0', timestamp: null, data: null })], { type: 'application/json' }));
        const res = await this.driveFetch(
            'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
            { method: 'POST', body: form }
        );
        if (!res.ok) {
            const text = await res.text();
            throw new Error(`No se pudo crear el archivo de sync (${res.status}): ${text}`);
        }
        const created = await res.json();
        this.setMeta({ fileId: created.id });
        return created.id;
    }

    getDeviceId() {
        let deviceId = localStorage.getItem('deviceId');
        if (!deviceId) {
            deviceId = `device_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
            localStorage.setItem('deviceId', deviceId);
        }
        return deviceId;
    }

    bumpLocalChange() {
        const now = new Date().toISOString();
        this.setMeta({ lastLocalChangeAt: now });
        return now;
    }

    schedulePush() {
        if (!this.isEnabled()) return;
        if (this.pushTimer) clearTimeout(this.pushTimer);
        this.pushTimer = setTimeout(() => {
            this.pushTimer = null;
            this.pushNow().catch((err) => {
                console.error('Drive push error:', err);
                this.app?.showToast?.('No se pudo subir a Drive: ' + (err.message || err), 'error');
            });
        }, this.PUSH_DEBOUNCE_MS);
    }

    notifyDataChanged() {
        this.bumpLocalChange();
        this.schedulePush();
    }

    async downloadPayload() {
        const fileId = await this.ensureSyncFile();
        const res = await this.driveFetch(
            `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`
        );
        if (!res.ok) {
            if (res.status === 404) return null;
            const text = await res.text();
            throw new Error(`Error descargando sync (${res.status}): ${text}`);
        }
        const text = await res.text();
        if (!text || !text.trim()) return null;
        try {
            return JSON.parse(text);
        } catch {
            return null;
        }
    }

    async uploadPayload(payload) {
        const fileId = await this.ensureSyncFile();
        const body = JSON.stringify(payload);
        const res = await this.driveFetch(
            `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
            {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body
            }
        );
        if (!res.ok) {
            const text = await res.text();
            throw new Error(`Error subiendo sync (${res.status}): ${text}`);
        }
        return res.json().catch(() => ({}));
    }

    async pushNow() {
        if (!this.isEnabled()) return { skipped: true, reason: 'disabled' };
        if (!navigator.onLine) return { skipped: true, reason: 'offline' };
        if (this.pushInFlight) return { skipped: true, reason: 'busy' };
        this.pushInFlight = true;
        try {
            if (!this.app?.db) throw new Error('App no lista');
            const data = await this.app.db.exportAllData();
            const timestamp = this.getMeta().lastLocalChangeAt || new Date().toISOString();
            const payload = {
                version: '1.0',
                timestamp,
                deviceId: this.getDeviceId(),
                data
            };
            await this.uploadPayload(payload);
            this.setMeta({ lastSyncedRemoteAt: timestamp });
            this.updateStatusUI();
            return { ok: true, timestamp };
        } finally {
            this.pushInFlight = false;
        }
    }

    async pullIfNewer({ force = false } = {}) {
        if (!this.isEnabled() && !force) return { skipped: true, reason: 'disabled' };
        if (!navigator.onLine) return { skipped: true, reason: 'offline' };
        if (this.pullInFlight) return { skipped: true, reason: 'busy' };
        this.pullInFlight = true;
        try {
            await this.ensureAccessToken({ interactive: force });
            const remote = await this.downloadPayload();
            const meta = this.getMeta();
            const remoteTs = remote?.timestamp || null;
            const localTs = meta.lastLocalChangeAt;
            const lastSynced = meta.lastSyncedRemoteAt;

            if (!remote || !remoteTs || !remote.data) {
                // No hay remoto útil → subir local
                if (localTs || (await this.app.db.exportAllData()).transactions?.length >= 0) {
                    await this.pushNow();
                }
                return { action: 'pushed_initial' };
            }

            const remoteNewer = !localTs || remoteTs > localTs;
            const localNewer = localTs && (!remoteTs || localTs > remoteTs);

            if (remoteNewer) {
                const hadUnsyncedLocal = localTs && lastSynced && localTs > lastSynced;
                if (hadUnsyncedLocal) {
                    this.app?.showToast?.(
                        'Drive tenía una copia más reciente: se ha aplicado (cambios locales no subidos se han perdido).',
                        'warning'
                    );
                }
                await this.app.db.importAllData(remote.data);
                this.setMeta({
                    lastSyncedRemoteAt: remoteTs,
                    lastLocalChangeAt: remoteTs
                });
                await this.app.loadInitialData();
                await this.app.refreshCurrentView?.();
                this.updateStatusUI();
                this.app?.showToast?.('Datos actualizados desde Google Drive', 'success');
                return { action: 'pulled', timestamp: remoteTs };
            }

            if (localNewer) {
                await this.pushNow();
                return { action: 'pushed', timestamp: localTs };
            }

            this.setMeta({ lastSyncedRemoteAt: remoteTs || lastSynced });
            this.updateStatusUI();
            return { action: 'in_sync' };
        } finally {
            this.pullInFlight = false;
        }
    }

    async syncNow() {
        if (!this.isEnabled()) {
            await this.connect();
        } else {
            await this.ensureAccessToken({ interactive: true });
        }
        return this.pullIfNewer({ force: true });
    }

    formatStatusText() {
        if (!this.isConfigured()) {
            return 'Configura GOOGLE_CLIENT_ID en js/google-config.js';
        }
        if (!this.isEnabled()) {
            return 'No conectado';
        }
        const meta = this.getMeta();
        const when = meta.lastSyncedRemoteAt
            ? new Date(meta.lastSyncedRemoteAt).toLocaleString('es-ES')
            : 'nunca';
        return `Conectado · última sync: ${when}`;
    }

    updateStatusUI() {
        const el = document.getElementById('driveSyncStatus');
        if (el) el.textContent = this.formatStatusText();
        const connectBtn = document.getElementById('driveConnectBtn');
        const disconnectBtn = document.getElementById('driveDisconnectBtn');
        const syncNowBtn = document.getElementById('driveSyncNowBtn');
        if (connectBtn) connectBtn.classList.toggle('hidden', this.isEnabled());
        if (disconnectBtn) disconnectBtn.classList.toggle('hidden', !this.isEnabled());
        if (syncNowBtn) syncNowBtn.disabled = !this.isConfigured();

        const syncBtn = document.getElementById('syncBtn');
        const dot = document.getElementById('driveSyncDot');
        if (dot) dot.classList.toggle('hidden', !this.isEnabled());
        if (syncBtn) {
            syncBtn.classList.toggle('text-emerald-300', this.isEnabled());
            syncBtn.title = this.isEnabled()
                ? 'Drive conectado — sincronizar ahora'
                : 'Sincronizar con Google Drive';
        }
    }
}

window.DriveSyncManager = DriveSyncManager;

// Backup.js - Gestión de backups locales cifrados y comprimidos
class BackupManager {
    constructor() {
        this.encryption = new EncryptionManager();
        this.lastBackupTime = null;
    }

    // Exportar datos a archivo JSON (cifrado opcional con AES-GCM)
    async exportData(data, password = null) {
        try {
            const encrypted = await this.encryption.encrypt(data, password);

            const backup = {
                version: '1.0',
                timestamp: new Date().toISOString(),
                deviceId: await this.getDeviceId(),
                encrypted: encrypted.encrypted,
                data: encrypted.data
            };

            this.lastBackupTime = new Date();
            return JSON.stringify(backup, null, 2);
        } catch (error) {
            console.error('Error exportando datos:', error);
            throw error;
        }
    }

    // Importar datos desde JSON (soporta backups planos, cifrados o comprimidos)
    async importData(backupString, password = null) {
        try {
            let parsed = typeof backupString === 'string'
                ? JSON.parse(backupString)
                : backupString;

            if (this.isCompressed(parsed)) {
                parsed = await this.decompressData(parsed);
            }

            if (!parsed || !parsed.version || !parsed.timestamp) {
                throw new Error('Formato de backup inválido');
            }

            const data = ('encrypted' in parsed)
                ? await this.encryption.decrypt(parsed, password)
                : (this.encryption.isEncrypted(parsed.data)
                    ? await this.encryption.decrypt(parsed.data, password)
                    : parsed.data);

            if (!data || typeof data !== 'object') {
                throw new Error('Datos de backup inválidos');
            }

            return {
                data,
                metadata: {
                    version: parsed.version,
                    timestamp: parsed.timestamp,
                    deviceId: parsed.deviceId,
                    encrypted: !!parsed.encrypted
                }
            };
        } catch (error) {
            console.error('Error importando datos:', error);
            throw error;
        }
    }

    // Crear paquete de backup completo (con compresión/metadatos opcionales)
    async createBackup(data, options = {}) {
        const {
            password = null,
            compress = true,
            includeMetadata = true
        } = options;

        try {
            const backupData = {
                version: '1.0',
                timestamp: new Date().toISOString(),
                deviceId: await this.getDeviceId(),
                appVersion: this.getAppVersion(),
                data
            };

            if (includeMetadata) {
                backupData.metadata = {
                    userAgent: navigator.userAgent,
                    platform: navigator.platform,
                    language: navigator.language,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    databaseSize: this.calculateDataSize(data)
                };
            }

            let finalData = backupData;
            if (password) {
                finalData = await this.encryption.encrypt(backupData, password);
            }
            if (compress) {
                finalData = await this.compressData(finalData);
            }

            const filename = this.generateBackupFilename();
            this.lastBackupTime = new Date();

            return {
                data: finalData,
                filename,
                timestamp: this.lastBackupTime,
                size: this.calculateDataSize(finalData)
            };
        } catch (error) {
            console.error('Error creando backup:', error);
            throw new Error('No se pudo crear el backup: ' + error.message);
        }
    }

    // Restaurar paquete generado por createBackup
    async restoreBackup(backupData, password = null) {
        try {
            let data = backupData;
            if (this.isCompressed(data)) {
                data = await this.decompressData(data);
            }
            if (this.encryption.isEncrypted(data)) {
                data = await this.encryption.decrypt(data, password);
            }

            this.validateBackupStructure(data);

            return {
                data: data.data,
                metadata: {
                    version: data.version,
                    timestamp: data.timestamp,
                    deviceId: data.deviceId,
                    appVersion: data.appVersion,
                    ...data.metadata
                }
            };
        } catch (error) {
            console.error('Error restaurando backup:', error);
            throw new Error('No se pudo restaurar el backup: ' + error.message);
        }
    }

    // Verificar integridad básica de un backup JSON
    async verifyBackup(backupString) {
        try {
            const backup = JSON.parse(backupString);
            if (!backup.version || !backup.timestamp || backup.data === undefined) {
                return { valid: false, error: 'Estructura de backup inválida' };
            }
            if (!backup.encrypted && typeof backup.data !== 'object') {
                return { valid: false, error: 'Datos de backup corruptos' };
            }
            return { valid: true };
        } catch (error) {
            return { valid: false, error: 'Error parsing backup: ' + error.message };
        }
    }

    // Generar nombre de archivo para descarga
    generateBackupFilename() {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-');
        return `finanzas_bizkaia_backup_${dateStr}_${timeStr}.json`;
    }

    // Obtener ID del dispositivo
    async getDeviceId() {
        let deviceId = localStorage.getItem('deviceId');
        if (!deviceId) {
            deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
            localStorage.setItem('deviceId', deviceId);
        }
        return deviceId;
    }

    getAppVersion() {
        return '1.6.1';
    }

    calculateDataSize(data) {
        return new Blob([JSON.stringify(data)]).size;
    }

    async compressData(data) {
        try {
            if ('CompressionStream' in window) {
                const stringData = typeof data === 'string' ? data : JSON.stringify(data);
                const stream = new CompressionStream('gzip');
                const writer = stream.writable.getWriter();
                const reader = stream.readable.getReader();

                writer.write(new TextEncoder().encode(stringData));
                writer.close();

                const chunks = [];
                let done = false;
                while (!done) {
                    const { value, done: readerDone } = await reader.read();
                    done = readerDone;
                    if (value) chunks.push(value);
                }

                return {
                    compressed: true,
                    data: Array.from(new Uint8Array(chunks.reduce((acc, chunk) => [...acc, ...chunk], [])))
                };
            }
            return data;
        } catch (error) {
            console.error('Error comprimiendo datos:', error);
            return data;
        }
    }

    async decompressData(compressedData) {
        try {
            if ('DecompressionStream' in window && compressedData.compressed) {
                const stream = new DecompressionStream('gzip');
                const writer = stream.writable.getWriter();
                const reader = stream.readable.getReader();

                writer.write(new Uint8Array(compressedData.data));
                writer.close();

                const chunks = [];
                let done = false;
                while (!done) {
                    const { value, done: readerDone } = await reader.read();
                    done = readerDone;
                    if (value) chunks.push(value);
                }

                const decompressed = new Uint8Array(chunks.reduce((acc, chunk) => [...acc, ...chunk], []));
                return JSON.parse(new TextDecoder().decode(decompressed));
            }
            return compressedData;
        } catch (error) {
            console.error('Error descomprimiendo datos:', error);
            return compressedData;
        }
    }

    isCompressed(data) {
        return !!(data && typeof data === 'object' && data.compressed === true);
    }

    validateBackupStructure(backup) {
        const requiredFields = ['version', 'timestamp', 'data'];
        for (const field of requiredFields) {
            if (!(field in backup)) {
                throw new Error(`Estructura de backup inválida: falta el campo '${field}'`);
            }
        }
        if (!backup.data || typeof backup.data !== 'object') {
            throw new Error('Datos de backup inválidos');
        }
        return true;
    }

    compareVersions(version1, version2) {
        const v1parts = version1.split('.').map(Number);
        const v2parts = version2.split('.').map(Number);
        for (let i = 0; i < Math.max(v1parts.length, v2parts.length); i++) {
            const v1part = v1parts[i] || 0;
            const v2part = v2parts[i] || 0;
            if (v1part > v2part) return 1;
            if (v1part < v2part) return -1;
        }
        return 0;
    }
}

window.BackupManager = BackupManager;

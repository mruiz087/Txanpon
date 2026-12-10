// Backup.js - Funcionalidades específicas de backup y sincronización
class BackupManager {
    constructor() {
        this.encryption = new EncryptionManager();
        this.googleDriveConfigured = false;
        this.lastBackupTime = null;
        this.backupQueue = [];
        this.isProcessing = false;
    }

    // Inicializar Google Drive API
    async initGoogleDrive() {
        try {
            // Cargar Google API
            await this.loadGoogleAPI();
            
            // Inicializar OAuth2
            await this.initOAuth2();
            
            this.googleDriveConfigured = true;
            console.log('Google Drive API configurada correctamente');
            
        } catch (error) {
            console.error('Error configurando Google Drive:', error);
            this.googleDriveConfigured = false;
        }
    }

    // Cargar Google API
    loadGoogleAPI() {
        return new Promise((resolve, reject) => {
            if (typeof gapi !== 'undefined') {
                resolve();
                return;
            }

            const script = document.createElement('script');
            script.src = 'https://apis.google.com/js/api.js';
            script.onload = () => {
                gapi.load('client:auth2', () => {
                    gapi.client.init({
                        apiKey: 'YOUR_API_KEY',
                        clientId: 'YOUR_CLIENT_ID',
                        discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'],
                        scope: 'https://www.googleapis.com/auth/drive.file'
                    }).then(resolve).catch(reject);
                });
            };
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    // Inicializar OAuth2
    async initOAuth2() {
        return new Promise((resolve, reject) => {
            gapi.auth2.getAuthInstance().signIn().then(resolve).catch(reject);
        });
    }

    // Crear backup completo
    async createBackup(data, options = {}) {
        const {
            password = null,
            compress = true,
            includeMetadata = true
        } = options;

        try {
            // Preparar datos para backup
            const backupData = {
                version: '1.0',
                timestamp: new Date().toISOString(),
                deviceId: await this.getDeviceId(),
                appVersion: this.getAppVersion(),
                data: data
            };

            // Añadir metadatos si se solicita
            if (includeMetadata) {
                backupData.metadata = {
                    userAgent: navigator.userAgent,
                    platform: navigator.platform,
                    language: navigator.language,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    databaseSize: this.calculateDataSize(data)
                };
            }

            // Cifrar datos si se proporciona contraseña
            let finalData = backupData;
            if (password) {
                finalData = await this.encryption.encrypt(backupData, password);
            }

            // Comprimir si se solicita
            if (compress) {
                finalData = await this.compressData(finalData);
            }

            // Generar nombre de archivo
            const filename = this.generateBackupFilename();

            this.lastBackupTime = new Date();
            
            return {
                data: finalData,
                filename: filename,
                timestamp: this.lastBackupTime,
                size: this.calculateDataSize(finalData)
            };

        } catch (error) {
            console.error('Error creando backup:', error);
            throw new Error('No se pudo crear el backup: ' + error.message);
        }
    }

    // Restaurar backup
    async restoreBackup(backupData, password = null) {
        try {
            // Descomprimir si es necesario
            let data = backupData;
            if (this.isCompressed(data)) {
                data = await this.decompressData(data);
            }

            // Descifrar si es necesario
            if (this.encryption.isEncrypted(data)) {
                data = await this.encryption.decrypt(data, password);
            }

            // Validar estructura del backup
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

    // Subir backup a Google Drive
    async uploadToGoogleDrive(backup, folderName = 'FinanzasBizkaia') {
        if (!this.googleDriveConfigured) {
            await this.initGoogleDrive();
        }

        try {
            // Crear o obtener carpeta de backups
            const folderId = await this.getOrCreateFolder(folderName);

            // Subir archivo
            const fileMetadata = {
                name: backup.filename,
                parents: [folderId]
            };

            const form = new FormData();
            form.append('metadata', new Blob([JSON.stringify(fileMetadata)], { type: 'application/json' }));
            form.append('file', new Blob([backup.data], { type: 'application/json' }));

            const response = await gapi.client.drive.files.create({
                resource: fileMetadata,
                media: {
                    mimeType: 'application/json',
                    body: backup.data
                },
                fields: 'id,name,size,createdTime,modifiedTime'
            });

            return response.result;

        } catch (error) {
            console.error('Error subiendo a Google Drive:', error);
            throw new Error('No se pudo subir el backup a Google Drive');
        }
    }

    // Listar backups en Google Drive
    async listGoogleDriveBackups(folderName = 'FinanzasBizkaia') {
        if (!this.googleDriveConfigured) {
            await this.initGoogleDrive();
        }

        try {
            const folderId = await this.getFolderId(folderName);
            if (!folderId) {
                return [];
            }

            const response = await gapi.client.drive.files.list({
                q: `'${folderId}' in parents and trashed=false`,
                orderBy: 'modifiedTime desc',
                fields: 'files(id,name,size,createdTime,modifiedTime,webViewLink)'
            });

            return response.result.files.map(file => ({
                id: file.id,
                name: file.name,
                size: parseInt(file.size),
                createdTime: file.createdTime,
                modifiedTime: file.modifiedTime,
                downloadUrl: file.webViewLink
            }));

        } catch (error) {
            console.error('Error listando backups de Google Drive:', error);
            throw new Error('No se pudieron listar los backups');
        }
    }

    // Descargar backup desde Google Drive
    async downloadFromGoogleDrive(fileId) {
        if (!this.googleDriveConfigured) {
            await this.initGoogleDrive();
        }

        try {
            const response = await gapi.client.drive.files.get({
                fileId: fileId,
                alt: 'media'
            });

            return response.body;

        } catch (error) {
            console.error('Error descargando backup de Google Drive:', error);
            throw new Error('No se pudo descargar el backup');
        }
    }

    // Eliminar backup de Google Drive
    async deleteFromGoogleDrive(fileId) {
        if (!this.googleDriveConfigured) {
            await this.initGoogleDrive();
        }

        try {
            await gapi.client.drive.files.delete({
                fileId: fileId
            });

            return true;

        } catch (error) {
            console.error('Error eliminando backup de Google Drive:', error);
            throw new Error('No se pudo eliminar el backup');
        }
    }

    // Sincronización automática
    async autoSync(data, options = {}) {
        const {
            interval = 24 * 60 * 60 * 1000, // 24 horas
            maxBackups = 10,
            password = null
        } = options;

        try {
            // Verificar si es hora de sincronizar
            const lastSync = localStorage.getItem('lastAutoSync');
            const now = Date.now();
            
            if (lastSync && (now - parseInt(lastSync)) < interval) {
                console.log('No es necesario sincronizar aún');
                return;
            }

            // Crear backup
            const backup = await this.createBackup(data, { password });
            
            // Subir a Google Drive
            await this.uploadToGoogleDrive(backup);
            
            // Limpiar backups antiguos
            await this.cleanupOldBackups(maxBackups);
            
            // Actualizar timestamp
            localStorage.setItem('lastAutoSync', now.toString());
            
            console.log('Sincronización automática completada');
            
        } catch (error) {
            console.error('Error en sincronización automática:', error);
        }
    }

    // Limpiar backups antiguos
    async cleanupOldBackups(maxBackups) {
        try {
            const backups = await this.listGoogleDriveBackups();
            
            if (backups.length > maxBackups) {
                const backupsToDelete = backups.slice(maxBackups);
                
                for (const backup of backupsToDelete) {
                    await this.deleteFromGoogleDrive(backup.id);
                }
                
                console.log(`Eliminados ${backupsToDelete.length} backups antiguos`);
            }
            
        } catch (error) {
            console.error('Error limpiando backups antiguos:', error);
        }
    }

    // Obtener o crear carpeta
    async getOrCreateFolder(folderName) {
        let folderId = await this.getFolderId(folderName);
        
        if (!folderId) {
            folderId = await this.createFolder(folderName);
        }
        
        return folderId;
    }

    // Obtener ID de carpeta
    async getFolderId(folderName) {
        try {
            const response = await gapi.client.drive.files.list({
                q: `name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
                fields: 'files(id,name)'
            });

            const folders = response.result.files;
            return folders.length > 0 ? folders[0].id : null;

        } catch (error) {
            console.error('Error obteniendo ID de carpeta:', error);
            return null;
        }
    }

    // Crear carpeta
    async createFolder(folderName) {
        try {
            const response = await gapi.client.drive.files.create({
                resource: {
                    name: folderName,
                    mimeType: 'application/vnd.google-apps.folder'
                },
                fields: 'id'
            });

            return response.result.id;

        } catch (error) {
            console.error('Error creando carpeta:', error);
            throw new Error('No se pudo crear la carpeta');
        }
    }

    // Generar nombre de archivo
    generateBackupFilename() {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
        const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '');
        return `finanzas_bizkaia_backup_${dateStr}_${timeStr}.json`;
    }

    // Obtener ID del dispositivo
    async getDeviceId() {
        let deviceId = localStorage.getItem('deviceId');
        if (!deviceId) {
            deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('deviceId', deviceId);
        }
        return deviceId;
    }

    // Obtener versión de la app
    getAppVersion() {
        return '1.0.0'; // Esto podría venir de un archivo de configuración
    }

    // Calcular tamaño de datos
    calculateDataSize(data) {
        return new Blob([JSON.stringify(data)]).size;
    }

    // Comprimir datos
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

    // Descomprimir datos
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

    // Verificar si los datos están comprimidos
    isCompressed(data) {
        return data && typeof data === 'object' && data.compressed === true;
    }

    // Validar estructura del backup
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

    // Comparar versiones de backup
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

    // Obtener estado de sincronización
    getSyncStatus() {
        return {
            googleDriveConfigured: this.googleDriveConfigured,
            lastBackupTime: this.lastBackupTime,
            isProcessing: this.isProcessing,
            queueLength: this.backupQueue.length
        };
    }

    // Forzar sincronización manual
    async forceSync(data, options = {}) {
        if (this.isProcessing) {
            throw new Error('Ya hay una sincronización en progreso');
        }
        
        this.isProcessing = true;
        
        try {
            await this.autoSync(data, { ...options, interval: 0 });
        } finally {
            this.isProcessing = false;
        }
    }
}

// Exportar la clase
window.BackupManager = BackupManager;

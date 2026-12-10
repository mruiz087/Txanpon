// Encryption.js - Sistema de cifrado AES para datos locales
class EncryptionManager {
    constructor() {
        this.algorithm = 'AES-GCM';
        this.keyLength = 256;
        this.ivLength = 12; // 96 bits para AES-GCM
    }

    // Generar una clave a partir de una contraseña
    async deriveKey(password, salt) {
        const encoder = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
            'raw',
            encoder.encode(password),
            { name: 'PBKDF2' },
            false,
            ['deriveBits', 'deriveKey']
        );

        return crypto.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: salt,
                iterations: 100000,
                hash: 'SHA-256'
            },
            keyMaterial,
            { name: this.algorithm, length: this.keyLength },
            false,
            ['encrypt', 'decrypt']
        );
    }

    // Generar salt aleatorio
    generateSalt() {
        return crypto.getRandomValues(new Uint8Array(16));
    }

    // Generar IV aleatorio
    generateIV() {
        return crypto.getRandomValues(new Uint8Array(this.ivLength));
    }

    // Cifrar datos
    async encrypt(data, password) {
        try {
            if (!password) {
                // Si no hay contraseña, devolver datos sin cifrar
                return {
                    encrypted: false,
                    data: data
                };
            }

            const salt = this.generateSalt();
            const iv = this.generateIV();
            const key = await this.deriveKey(password, salt);

            const encoder = new TextEncoder();
            const dataBytes = encoder.encode(JSON.stringify(data));

            const encrypted = await crypto.subtle.encrypt(
                {
                    name: this.algorithm,
                    iv: iv
                },
                key,
                dataBytes
            );

            // Combinar salt + iv + encrypted data
            const combined = new Uint8Array(salt.length + iv.length + encrypted.byteLength);
            combined.set(salt, 0);
            combined.set(iv, salt.length);
            combined.set(new Uint8Array(encrypted), salt.length + iv.length);

            return {
                encrypted: true,
                data: Array.from(combined) // Convertir a array para JSON.stringify
            };

        } catch (error) {
            console.error('Error encriptando datos:', error);
            throw new Error('No se pudieron cifrar los datos');
        }
    }

    // Descifrar datos
    async decrypt(encryptedData, password) {
        try {
            if (!encryptedData.encrypted) {
                // Datos no cifrados
                return encryptedData.data;
            }

            if (!password) {
                throw new Error('Se requiere contraseña para descifrar los datos');
            }

            const combined = new Uint8Array(encryptedData.data);
            
            // Extraer salt, iv y datos cifrados
            const salt = combined.slice(0, 16);
            const iv = combined.slice(16, 16 + this.ivLength);
            const encrypted = combined.slice(16 + this.ivLength);

            const key = await this.deriveKey(password, salt);

            const decrypted = await crypto.subtle.decrypt(
                {
                    name: this.algorithm,
                    iv: iv
                },
                key,
                encrypted
            );

            const decoder = new TextDecoder();
            return JSON.parse(decoder.decode(decrypted));

        } catch (error) {
            console.error('Error desencriptando datos:', error);
            throw new Error('No se pudieron descifrar los datos. Verifique la contraseña.');
        }
    }

    // Verificar si los datos están cifrados
    isEncrypted(data) {
        return data && typeof data === 'object' && data.encrypted === true;
    }

    // Generar hash de contraseña para verificación
    async hashPassword(password) {
        const encoder = new TextEncoder();
        const data = encoder.encode(password);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // Verificar contraseña
    async verifyPassword(password, hash) {
        const passwordHash = await this.hashPassword(password);
        return passwordHash === hash;
    }
}

// BackupManager - Gestión de backups cifrados
class BackupManager {
    constructor() {
        this.encryption = new EncryptionManager();
        this.googleDriveClientId = 'YOUR_GOOGLE_DRIVE_CLIENT_ID'; // Se debe configurar
        this.scope = 'https://www.googleapis.com/auth/drive.file';
    }

    // Exportar datos a archivo cifrado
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

            return JSON.stringify(backup, null, 2);
        } catch (error) {
            console.error('Error exportando datos:', error);
            throw error;
        }
    }

    // Importar datos desde archivo cifrado
    async importData(backupString, password = null) {
        try {
            const backup = JSON.parse(backupString);
            
            if (!backup.version || !backup.timestamp) {
                throw new Error('Formato de backup inválido');
            }

            const data = await this.encryption.decrypt(backup, password);
            
            return {
                data: data,
                metadata: {
                    version: backup.version,
                    timestamp: backup.timestamp,
                    deviceId: backup.deviceId,
                    encrypted: backup.encrypted
                }
            };
        } catch (error) {
            console.error('Error importando datos:', error);
            throw error;
        }
    }

    // Obtener ID único del dispositivo
    async getDeviceId() {
        let deviceId = localStorage.getItem('deviceId');
        if (!deviceId) {
            deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('deviceId', deviceId);
        }
        return deviceId;
    }

    // Subir a Google Drive
    async uploadToGoogleDrive(data, filename, password = null) {
        try {
            if (!gapi || !gapi.auth2) {
                throw new Error('Google Drive API no está inicializada');
            }

            const backupString = await this.exportData(data, password);
            const blob = new Blob([backupString], { type: 'application/json' });
            
            const fileMetadata = {
                name: filename,
                parents: ['appDataFolder'] // Carpeta específica de la app
            };

            const form = new FormData();
            form.append('metadata', new Blob([JSON.stringify(fileMetadata)], { type: 'application/json' }));
            form.append('file', blob);

            const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer ' + gapi.auth2.getAuthInstance().currentUser.get().getAuthResponse().access_token
                },
                body: form
            });

            if (!response.ok) {
                throw new Error('Error subiendo a Google Drive');
            }

            return await response.json();
        } catch (error) {
            console.error('Error subiendo a Google Drive:', error);
            throw error;
        }
    }

    // Listar backups en Google Drive
    async listGoogleDriveBackups() {
        try {
            if (!gapi || !gapi.auth2) {
                throw new Error('Google Drive API no está inicializada');
            }

            const response = await fetch('https://www.googleapis.com/drive/v3/files?q=appDataFolder+and+name+contains+%27finanzas_bizkaia_backup%27&orderBy=modifiedTime+desc', {
                headers: {
                    'Authorization': 'Bearer ' + gapi.auth2.getAuthInstance().currentUser.get().getAuthResponse().access_token
                }
            });

            if (!response.ok) {
                throw new Error('Error listando archivos de Google Drive');
            }

            const data = await response.json();
            return data.files || [];
        } catch (error) {
            console.error('Error listando backups:', error);
            throw error;
        }
    }

    // Descargar backup desde Google Drive
    async downloadFromGoogleDrive(fileId) {
        try {
            if (!gapi || !gapi.auth2) {
                throw new Error('Google Drive API no está inicializada');
            }

            const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
                headers: {
                    'Authorization': 'Bearer ' + gapi.auth2.getAuthInstance().currentUser.get().getAuthResponse().access_token
                }
            });

            if (!response.ok) {
                throw new Error('Error descargando desde Google Drive');
            }

            return await response.text();
        } catch (error) {
            console.error('Error descargando backup:', error);
            throw error;
        }
    }

    // Eliminar backup de Google Drive
    async deleteFromGoogleDrive(fileId) {
        try {
            if (!gapi || !gapi.auth2) {
                throw new Error('Google Drive API no está inicializada');
            }

            const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': 'Bearer ' + gapi.auth2.getAuthInstance().currentUser.get().getAuthResponse().access_token
                }
            });

            if (!response.ok) {
                throw new Error('Error eliminando de Google Drive');
            }

            return true;
        } catch (error) {
            console.error('Error eliminando backup:', error);
            throw error;
        }
    }

    // Generar nombre de archivo para backup
    generateBackupFilename() {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
        const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-'); // HH-MM-SS
        return `finanzas_bizkaia_backup_${dateStr}_${timeStr}.json`;
    }

    // Verificar integridad del backup
    async verifyBackup(backupString) {
        try {
            const backup = JSON.parse(backupString);
            
            // Verificar estructura básica
            if (!backup.version || !backup.timestamp || !backup.data) {
                return { valid: false, error: 'Estructura de backup inválida' };
            }

            // Verificar que sea un objeto válido
            if (typeof backup.data !== 'object') {
                return { valid: false, error: 'Datos de backup corruptos' };
            }

            return { valid: true };
        } catch (error) {
            return { valid: false, error: 'Error parsing backup: ' + error.message };
        }
    }

    // Comprimir backup (opcional, para archivos grandes)
    async compressBackup(data) {
        try {
            // Usar CompressionStream API si está disponible
            if ('CompressionStream' in window) {
                const stringData = JSON.stringify(data);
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
                
                return new Uint8Array(chunks.reduce((acc, chunk) => [...acc, ...chunk], []));
            }
            
            // Fallback: devolver datos sin comprimir
            return JSON.stringify(data);
        } catch (error) {
            console.error('Error comprimiendo backup:', error);
            return JSON.stringify(data);
        }
    }
}

// Exportar las clases
window.EncryptionManager = EncryptionManager;
window.BackupManager = BackupManager;

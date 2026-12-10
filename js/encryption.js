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

// Exportar la clase de cifrado
window.EncryptionManager = EncryptionManager;

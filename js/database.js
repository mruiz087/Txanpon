// Database.js - Gestión de IndexedDB para almacenamiento local
class DatabaseManager {
    constructor() {
        this.dbName = 'FinanzasBizkaiaDB';
        this.dbVersion = 2;
        this.db = null;
    }

    // Inicializar la base de datos
    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = (event) => {
                console.error('Error abriendo la base de datos:', event.target.error);
                reject(event.target.error);
            };

            request.onsuccess = (event) => {
                this.db = event.target.result;
                console.log('Base de datos inicializada correctamente');
                resolve(this.db);
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                // Crear almacenes de objetos
                if (!db.objectStoreNames.contains('transactions')) {
                    const transactionStore = db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
                    transactionStore.createIndex('date', 'date', { unique: false });
                    transactionStore.createIndex('type', 'type', { unique: false });
                    transactionStore.createIndex('category', 'category', { unique: false });
                }

                if (!db.objectStoreNames.contains('categories')) {
                    const categoriesStore = db.createObjectStore('categories', { keyPath: 'id', autoIncrement: true });
                    categoriesStore.createIndex('name', 'name', { unique: true });
                }

                if (!db.objectStoreNames.contains('accounts')) {
                    const accountsStore = db.createObjectStore('accounts', { keyPath: 'id', autoIncrement: true });
                    accountsStore.createIndex('name', 'name', { unique: true });
                }

                if (!db.objectStoreNames.contains('payroll')) {
                    const payrollStore = db.createObjectStore('payroll', { keyPath: 'id', autoIncrement: true });
                    payrollStore.createIndex('month', 'month', { unique: false });
                    payrollStore.createIndex('year', 'year', { unique: false });
                }

                if (!db.objectStoreNames.contains('rental')) {
                    const rentalStore = db.createObjectStore('rental', { keyPath: 'id', autoIncrement: true });
                    rentalStore.createIndex('month', 'month', { unique: false });
                    rentalStore.createIndex('year', 'year', { unique: false });
                }

                if (!db.objectStoreNames.contains('investments')) {
                    const investmentsStore = db.createObjectStore('investments', { keyPath: 'id', autoIncrement: true });
                    investmentsStore.createIndex('date', 'date', { unique: false });
                    investmentsStore.createIndex('type', 'type', { unique: false });
                }

                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings', { keyPath: 'key' });
                }

                if (!db.objectStoreNames.contains('backups')) {
                    const backupsStore = db.createObjectStore('backups', { keyPath: 'id', autoIncrement: true });
                    backupsStore.createIndex('date', 'date', { unique: false });
                }

                if (!db.objectStoreNames.contains('monthClosings')) {
                    const closingsStore = db.createObjectStore('monthClosings', { keyPath: 'id' });
                    closingsStore.createIndex('year', 'year', { unique: false });
                    closingsStore.createIndex('yearMonth', ['year', 'month'], { unique: true });
                }
            };
        });
    }

    // Operaciones genéricas
    async add(storeName, data) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.add(data);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async get(storeName, id) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.get(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getAll(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async update(storeName, data) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.put(data);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async delete(storeName, id) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.delete(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async clear(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.clear();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    /** Fecha local YYYY-MM-DD a partir de Date o string ISO/fecha. */
    toLocalDateStr(value) {
        if (value == null || value === '') return '';
        if (typeof value === 'string') {
            const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
            if (m) return m[1];
        }
        const d = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(d.getTime())) return '';
        const y = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${mo}-${day}`;
    }

    // Operaciones específicas para transacciones
    async getTransactionsByDateRange(startDate, endDate) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['transactions'], 'readonly');
            const store = transaction.objectStore('transactions');
            const index = store.index('date');
            const request = index.getAll();

            // Comparar por día local (YYYY-MM-DD) para incluir el último día del rango
            // (p. ej. 31-dic) sin problemas de UTC medianoche.
            const startStr = this.toLocalDateStr(startDate);
            const endStr = this.toLocalDateStr(endDate);

            request.onsuccess = () => {
                const transactions = request.result.filter(t => {
                    const txStr = this.toLocalDateStr(t.date);
                    if (!txStr) return false;
                    return txStr >= startStr && txStr <= endStr;
                });
                resolve(transactions);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async getTransactionsByCategory(categoryId) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['transactions'], 'readonly');
            const store = transaction.objectStore('transactions');
            const index = store.index('category');
            const request = index.getAll(categoryId);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getTransactionsByType(type) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['transactions'], 'readonly');
            const store = transaction.objectStore('transactions');
            const index = store.index('type');
            const request = index.getAll(type);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // Operaciones para categorías
    async getCategories() {
        return this.getAll('categories');
    }

    async addCategory(category) {
        return this.add('categories', category);
    }

    async updateCategory(category) {
        return this.update('categories', category);
    }

    async deleteCategory(id) {
        return this.delete('categories', id);
    }

    // Operaciones para cuentas
    async getAccounts() {
        return this.getAll('accounts');
    }

    async addAccount(account) {
        return this.add('accounts', account);
    }

    async updateAccount(account) {
        return this.update('accounts', account);
    }

    async deleteAccount(id) {
        return this.delete('accounts', id);
    }

    // Operaciones para nóminas
    async getPayrollByMonth(month, year) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['payroll'], 'readonly');
            const store = transaction.objectStore('payroll');
            const monthIndex = store.index('month');
            const yearIndex = store.index('year');
            
            const request = monthIndex.getAll(month);
            request.onsuccess = () => {
                const payrollData = request.result.filter(p => p.year === year);
                resolve(payrollData[0] || null);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async savePayroll(payrollData) {
        // Verificar si ya existe para ese mes/año
        const existing = await this.getPayrollByMonth(payrollData.month, payrollData.year);
        if (existing) {
            payrollData.id = existing.id;
            return this.update('payroll', payrollData);
        } else {
            return this.add('payroll', payrollData);
        }
    }

    async deletePayroll(month, year) {
        const existing = await this.getPayrollByMonth(month, year);
        if (!existing || existing.id == null) return false;
        await this.delete('payroll', existing.id);
        return true;
    }

    // Operaciones para alquileres
    async getRentalByMonth(month, year) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['rental'], 'readonly');
            const store = transaction.objectStore('rental');
            const monthIndex = store.index('month');
            
            const request = monthIndex.getAll(month);
            request.onsuccess = () => {
                const rentalData = request.result.filter(r => r.year === year);
                resolve(rentalData[0] || null);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async saveRental(rentalData) {
        const existing = await this.getRentalByMonth(rentalData.month, rentalData.year);
        if (existing) {
            rentalData.id = existing.id;
            return this.update('rental', rentalData);
        } else {
            return this.add('rental', rentalData);
        }
    }

    // Operaciones para configuración
    async getSetting(key) {
        return this.get('settings', key);
    }

    async setSetting(key, value) {
        return this.update('settings', { key, value });
    }

    // Exportar todos los datos
    async exportAllData() {
        const data = {
            transactions: await this.getAll('transactions'),
            categories: await this.getAll('categories'),
            accounts: await this.getAll('accounts'),
            payroll: await this.getAll('payroll'),
            rental: await this.getAll('rental'),
            investments: await this.getAll('investments'),
            settings: await this.getAll('settings'),
            monthClosings: await this.getAll('monthClosings'),
            exportDate: new Date().toISOString(),
            version: this.dbVersion
        };
        return data;
    }

    // Importar todos los datos de forma atómica (rollback automático si falla cualquier store)
    async importAllData(data) {
        if (!data || typeof data !== 'object') {
            throw new Error('Datos de importación inválidos');
        }

        const storeNames = [
            'transactions', 'categories', 'accounts',
            'payroll', 'rental', 'investments', 'settings', 'monthClosings'
        ].filter(name => this.db.objectStoreNames.contains(name));

        if (storeNames.length === 0) return;

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(storeNames, 'readwrite');
            let settled = false;

            const fail = (err) => {
                if (settled) return;
                settled = true;
                try {
                    transaction.abort();
                } catch (_) { /* la transacción ya finalizó */ }
                reject(err || new Error('Error atómico importando datos'));
            };

            transaction.oncomplete = () => {
                if (settled) return;
                settled = true;
                resolve();
            };
            transaction.onerror = () => fail(transaction.error);
            transaction.onabort = () => fail(transaction.error || new Error('Importación abortada'));

            try {
                for (const name of storeNames) {
                    const store = transaction.objectStore(name);
                    store.clear();

                    let items = data[name];
                    if (!Array.isArray(items)) continue;
                    if (name === 'settings') {
                        items = items.filter((item) => item && item.key !== 'encryptionPassword');
                    }
                    for (const item of items) {
                        if (item && typeof item === 'object') {
                            store.put(item);
                        }
                    }
                }
            } catch (err) {
                fail(err);
            }
        });
    }

    async clearAllData() {
        const names = Array.from(this.db.objectStoreNames);
        for (const name of names) {
            await this.clear(name);
        }
    }

    // Obtener estadísticas básicas
    async getStatistics(year) {
        const startDate = new Date(year, 0, 1);
        const endDate = new Date(year, 11, 31);
        const transactions = await this.getTransactionsByDateRange(startDate, endDate);

        const stats = {
            totalIncome: 0,
            totalExpenses: 0,
            transactionsByMonth: {},
            transactionsByCategory: {},
            taxDeductibleExpenses: 0
        };

        transactions.forEach(transaction => {
            const s = (transaction.date || '').toString().split('T')[0];
            const parsedM = parseInt(s.slice(5, 7), 10);
            const month = (!Number.isNaN(parsedM) && parsedM >= 1 && parsedM <= 12)
                ? parsedM - 1
                : new Date(transaction.date).getMonth();
            const amount = parseFloat(transaction.amount);

            if (!stats.transactionsByMonth[month]) {
                stats.transactionsByMonth[month] = { income: 0, expenses: 0 };
            }

            if (transaction.type === 'income') {
                stats.totalIncome += amount;
                stats.transactionsByMonth[month].income += amount;
            } else {
                stats.totalExpenses += amount;
                stats.transactionsByMonth[month].expenses += amount;
                
                if (transaction.fiscalImpact) {
                    stats.taxDeductibleExpenses += amount;
                }
            }

            // Agrupar por categoría
            const categoryKey = transaction.category || 'sin_categoria';
            if (!stats.transactionsByCategory[categoryKey]) {
                stats.transactionsByCategory[categoryKey] = 0;
            }
            stats.transactionsByCategory[categoryKey] += amount;
        });

        return stats;
    }
}

// Exportar la clase
window.DatabaseManager = DatabaseManager;

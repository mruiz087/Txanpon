// Categories.js - Taxonomía Txanpon (hoja de gastos) + CRUD
class CategoriesManager {
    constructor() {
        this.TAXONOMY_VERSION = 2;

        // Colores alineados a la hoja Excel del usuario
        this.defaultCategories = [
            {
                id: 'vivienda',
                name: 'Vivienda',
                icon: 'home',
                color: '#7c3a6b',
                custom: false,
                subcategories: [
                    { id: 'vivienda_cuota_seguro', name: 'Cuota + Seguro vida', icon: 'file-text' },
                    { id: 'vivienda_seguro_hogar', name: 'Seguro Hogar', icon: 'shield' },
                    { id: 'vivienda_amortizacion', name: 'Amortización', icon: 'trending-down' },
                    { id: 'vivienda_luz', name: 'Luz', icon: 'zap' },
                    { id: 'vivienda_gas', name: 'Gas', icon: 'flame' },
                    { id: 'vivienda_agua', name: 'Agua', icon: 'droplets' },
                    { id: 'vivienda_comunidad', name: 'Comunidad', icon: 'building' },
                    { id: 'vivienda_ibi', name: 'IBI', icon: 'file-check' },
                    { id: 'vivienda_compras', name: 'Compras casa', icon: 'shopping-bag' }
                ]
            },
            {
                id: 'coche',
                name: 'Coche',
                icon: 'car',
                color: '#b91c1c',
                custom: false,
                subcategories: [
                    { id: 'coche_seguro', name: 'Seguro Coche', icon: 'shield' },
                    { id: 'coche_itv', name: 'ITV', icon: 'clipboard-check' },
                    { id: 'coche_circulacion', name: 'Imp. Circulación', icon: 'file-text' },
                    { id: 'coche_peajes', name: 'Peajes', icon: 'milestone' },
                    { id: 'coche_gasolina', name: 'Gasolina', icon: 'fuel' },
                    { id: 'coche_garaje', name: 'Garaje', icon: 'warehouse' },
                    { id: 'coche_mantenimiento', name: 'Mantenimiento', icon: 'wrench' },
                    { id: 'coche_aparcamiento', name: 'Aparcamiento', icon: 'square-parking' },
                    { id: 'coche_viat', name: 'Cuota ViaT', icon: 'radio' },
                    { id: 'coche_limpieza', name: 'Limpieza', icon: 'sparkles' },
                    { id: 'coche_multas', name: 'Multas', icon: 'alert-triangle' },
                    { id: 'coche_compras', name: 'Compras coche', icon: 'shopping-cart' }
                ]
            },
            {
                id: 'vida',
                name: 'Vida',
                icon: 'heart',
                color: '#1d4ed8',
                custom: false,
                subcategories: [
                    { id: 'vida_servicios', name: 'Servicios', icon: 'briefcase' },
                    { id: 'vida_mascota', name: 'Mascota', icon: 'paw-print' },
                    { id: 'vida_fibra_movil', name: 'Fibra / Móvil', icon: 'wifi' },
                    { id: 'vida_supermercado', name: 'Supermercado', icon: 'shopping-bag' },
                    { id: 'vida_ropa', name: 'Ropa', icon: 'shirt' },
                    { id: 'vida_compras', name: 'Compras vida', icon: 'shopping-cart' }
                ]
            },
            {
                id: 'ocio',
                name: 'Ocio',
                icon: 'smile',
                color: '#15803d',
                custom: false,
                subcategories: [
                    { id: 'ocio_pintxopote', name: 'Pintxopote / Bares', icon: 'beer' },
                    { id: 'ocio_comidas', name: 'Comidas/Cenas', icon: 'utensils' },
                    { id: 'ocio_transporte', name: 'Transporte', icon: 'bus' },
                    { id: 'ocio_viajes', name: 'Viajes', icon: 'plane' },
                    { id: 'ocio_deporte', name: 'Deporte', icon: 'trophy' },
                    { id: 'ocio_eventos', name: 'Eventos', icon: 'ticket' },
                    { id: 'ocio_redflix', name: 'Redflix', icon: 'tv' },
                    { id: 'ocio_compras', name: 'Compras ocio', icon: 'shopping-bag' }
                ]
            },
            {
                id: 'opcionales',
                name: 'Opcionales',
                icon: 'star',
                color: '#a16207',
                custom: false,
                subcategories: [
                    { id: 'opcionales_suscripciones', name: 'Suscripciones', icon: 'credit-card' },
                    { id: 'opcionales_bodas', name: 'Bodas', icon: 'heart' },
                    { id: 'opcionales_alerta_banco', name: 'Alerta móvil Banco', icon: 'bell' },
                    { id: 'opcionales_regalos', name: 'Regalos', icon: 'gift' },
                    { id: 'opcionales_loterias', name: 'Loterías - Apuestas', icon: 'dices' }
                ]
            }
        ];

        this.incomeCategories = [
            {
                id: 'ingreso_nomina',
                name: 'Nómina',
                icon: 'briefcase',
                color: '#10b981',
                fiscalImpact: true,
                custom: false
            },
            {
                id: 'ingreso_alquiler',
                name: 'Alquiler',
                icon: 'home',
                color: '#3b82f6',
                fiscalImpact: true,
                custom: false
            },
            {
                id: 'ingreso_dividendos',
                name: 'Dividendos',
                icon: 'trending-up',
                color: '#059669',
                fiscalImpact: true,
                custom: false
            },
            {
                id: 'ingreso_intereses',
                name: 'Intereses',
                icon: 'percent',
                color: '#8b5cf6',
                fiscalImpact: true,
                custom: false
            },
            {
                id: 'ingreso_ganancias',
                name: 'Ganancias Patrimoniales',
                icon: 'bar-chart',
                color: '#f59e0b',
                fiscalImpact: true,
                custom: false
            },
            {
                id: 'ingreso_compensaciones',
                name: 'Compensaciones',
                icon: 'refresh-cw',
                color: '#06b6d4',
                fiscalImpact: true,
                custom: false
            },
            {
                id: 'ingreso_otros',
                name: 'Otros Ingresos',
                icon: 'plus-circle',
                color: '#6b7280',
                fiscalImpact: false,
                custom: false
            }
        ];
    }

    async initializeCategories(db) {
        try {
            const versionSetting = await db.getSetting('categoriesTaxonomyVersion');
            const currentVersion = versionSetting ? Number(versionSetting.value) : 0;
            const existingCategories = await db.getCategories();

            if (existingCategories.length === 0) {
                await this.seedDefaults(db);
                await db.setSetting('categoriesTaxonomyVersion', this.TAXONOMY_VERSION);
                return;
            }

            if (currentVersion < this.TAXONOMY_VERSION) {
                await this.migrateToTaxonomyV2(db, existingCategories);
                await db.setSetting('categoriesTaxonomyVersion', this.TAXONOMY_VERSION);
            }
        } catch (error) {
            console.error('Error inicializando categorías:', error);
            throw error;
        }
    }

    async seedDefaults(db) {
        for (const category of this.defaultCategories) {
            await db.addCategory({ type: 'expense', ...category });
        }
        for (const category of this.incomeCategories) {
            await db.addCategory({ type: 'income', ...category });
        }
    }

    async migrateToTaxonomyV2(db, existingCategories) {
        const customCategories = existingCategories.filter(cat => cat.custom === true);

        for (const cat of existingCategories) {
            if (!cat.custom) {
                await db.deleteCategory(cat.id);
            }
        }

        const remaining = await db.getCategories();
        const remainingIds = new Set(remaining.map(c => c.id));

        for (const category of this.defaultCategories) {
            if (!remainingIds.has(category.id)) {
                await db.addCategory({ type: 'expense', ...category });
            }
        }
        for (const category of this.incomeCategories) {
            if (!remainingIds.has(category.id)) {
                await db.addCategory({ type: 'income', ...category });
            }
        }

        // Conservar custom (ya estaban); no se tocan
        return customCategories;
    }

    async getExpenseCategories(db) {
        try {
            const allCategories = await db.getCategories();
            return allCategories.filter(cat => cat.type === 'expense');
        } catch (error) {
            console.error('Error obteniendo categorías de gastos:', error);
            return this.defaultCategories.map(c => ({ type: 'expense', ...c }));
        }
    }

    async getIncomeCategories(db) {
        try {
            const allCategories = await db.getCategories();
            return allCategories.filter(cat => cat.type === 'income');
        } catch (error) {
            console.error('Error obteniendo categorías de ingresos:', error);
            return this.incomeCategories.map(c => ({ type: 'income', ...c }));
        }
    }

    async getCategoryById(db, categoryId) {
        try {
            const allCategories = await db.getCategories();
            const direct = allCategories.find(cat => cat.id === categoryId);
            if (direct) return direct;

            for (const cat of allCategories) {
                if (cat.subcategories) {
                    const sub = cat.subcategories.find(s => s.id === categoryId);
                    if (sub) {
                        return {
                            ...sub,
                            color: cat.color,
                            type: cat.type,
                            isSubcategory: true,
                            parentId: cat.id,
                            custom: cat.custom
                        };
                    }
                }
            }
            return null;
        } catch (error) {
            console.error('Error obteniendo categoría:', error);
            return null;
        }
    }

    getSubcategories(category) {
        return category.subcategories || [];
    }

    async getAllCategoriesFlat(db) {
        try {
            const expenseCategories = await this.getExpenseCategories(db);
            const incomeCategories = await this.getIncomeCategories(db);
            const flatCategories = [];

            expenseCategories.forEach(category => {
                flatCategories.push({
                    id: category.id,
                    name: category.name,
                    icon: category.icon,
                    color: category.color,
                    type: 'expense',
                    isSubcategory: false,
                    custom: !!category.custom,
                    fiscalImpact: !!category.fiscalImpact,
                    subcategories: category.subcategories || []
                });

                if (category.subcategories) {
                    category.subcategories.forEach(sub => {
                        flatCategories.push({
                            id: sub.id,
                            name: sub.name,
                            icon: sub.icon,
                            color: category.color,
                            type: 'expense',
                            isSubcategory: true,
                            parentId: category.id,
                            custom: !!category.custom,
                            fiscalImpact: !!category.fiscalImpact
                        });
                    });
                }
            });

            incomeCategories.forEach(category => {
                flatCategories.push({
                    id: category.id,
                    name: category.name,
                    icon: category.icon,
                    color: category.color,
                    type: 'income',
                    isSubcategory: false,
                    custom: !!category.custom,
                    fiscalImpact: category.fiscalImpact || false,
                    subcategories: []
                });
            });

            return flatCategories;
        } catch (error) {
            console.error('Error obteniendo categorías aplanadas:', error);
            return [];
        }
    }

    /** Categorías de gasto con jerarquía (para tabla anual) */
    async getExpenseHierarchy(db) {
        const expenses = await this.getExpenseCategories(db);
        const order = ['vivienda', 'coche', 'vida', 'ocio', 'opcionales'];
        return expenses.slice().sort((a, b) => {
            const ia = order.indexOf(a.id);
            const ib = order.indexOf(b.id);
            if (ia === -1 && ib === -1) return a.name.localeCompare(b.name);
            if (ia === -1) return 1;
            if (ib === -1) return -1;
            return ia - ib;
        });
    }

    renderCategorySelector(categories, selectedValue = '', emptyText = 'Seleccionar...') {
        const options = [`<option value="">${emptyText}</option>`];
        categories.forEach(category => {
            if (!category.isSubcategory) {
                options.push(`<option value="${category.id}" ${category.id === selectedValue ? 'selected' : ''}>${category.name}</option>`);
            }
        });
        return options.join('');
    }

    renderSubcategorySelector(parentId, categories, selectedValue = '', emptyText = 'Seleccionar...') {
        const parentCategory = categories.find(cat => cat.id === parentId && !cat.isSubcategory);
        const subs = parentCategory?.subcategories || [];
        if (!subs.length) {
            return `<option value="">${emptyText}</option>`;
        }
        const options = [`<option value="">${emptyText}</option>`];
        subs.forEach(subcategory => {
            options.push(`<option value="${subcategory.id}" ${subcategory.id === selectedValue ? 'selected' : ''}>${subcategory.name}</option>`);
        });
        return options.join('');
    }

    getIconElement(iconName, className = 'w-4 h-4') {
        return `<i data-lucide="${iconName}" class="${className}"></i>`;
    }

    getCategoryColor(categoryId, categories) {
        const category = categories.find(cat => cat.id === categoryId);
        return category ? category.color : '#9ca3af';
    }

    getFiscalImpact(categoryId, categories) {
        const category = categories.find(cat => cat.id === categoryId);
        return category ? (category.fiscalImpact || false) : false;
    }

    async ensureUniqueCategoryId(db, name) {
        const base = this.generateStableId(name);
        const existing = await db.getCategories();
        const used = new Set(existing.map(c => c.id));
        if (!used.has(base)) return base;
        let idx = 2;
        while (used.has(`${base}_${idx}`)) idx++;
        return `${base}_${idx}`;
    }

    ensureUniqueSubcategoryId(name, prefix, existingIdsSet) {
        const base = this.generateStableId(name, prefix);
        if (!existingIdsSet.has(base)) {
            existingIdsSet.add(base);
            return base;
        }
        let idx = 2;
        while (existingIdsSet.has(`${base}_${idx}`)) idx++;
        const unique = `${base}_${idx}`;
        existingIdsSet.add(unique);
        return unique;
    }

    async addCustomCategory(db, categoryData) {
        const id = categoryData.id || await this.ensureUniqueCategoryId(db, categoryData.name);
        const newCategory = {
            type: categoryData.type,
            id,
            name: categoryData.name,
            icon: categoryData.icon || 'folder',
            color: categoryData.color || '#2563eb',
            subcategories: categoryData.subcategories || [],
            fiscalImpact: categoryData.type === 'income' ? !!categoryData.fiscalImpact : false,
            custom: true
        };
        await db.addCategory(newCategory);
        return newCategory;
    }

    async updateCategory(db, categoryId, updateData) {
        const existingCategory = await db.get('categories', categoryId);
        if (!existingCategory) {
            throw new Error('Categoría no encontrada');
        }
        const updatedCategory = { ...existingCategory, ...updateData };
        if (updatedCategory.type !== 'income') {
            updatedCategory.fiscalImpact = false;
        }
        await db.updateCategory(updatedCategory);
        return updatedCategory;
    }

    async deleteCategory(db, categoryId) {
        const category = await db.get('categories', categoryId);
        if (!category) {
            throw new Error('Categoría no encontrada');
        }
        await db.deleteCategory(categoryId);
        return true;
    }

    async getCategoriesByType(db, type) {
        try {
            const allCategories = await db.getCategories();
            return allCategories.filter(cat => cat.type === type);
        } catch (error) {
            console.error('Error obteniendo categorías por tipo:', error);
            return type === 'expense' ? this.defaultCategories : this.incomeCategories;
        }
    }

    /** ID estable (sin timestamp) para subpartidas nuevas */
    generateStableId(name, prefix = '') {
        const slug = String(name).toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9\s]/g, '')
            .trim()
            .replace(/\s+/g, '_')
            .slice(0, 40);
        const cleanSlug = slug || `cat_${Date.now()}`;
        return prefix ? `${prefix}_${cleanSlug}` : cleanSlug;
    }

    generateCategoryId(name) {
        return this.generateStableId(name) + '_' + Date.now();
    }

    validateCategoryData(categoryData) {
        const errors = [];

        if (!categoryData.name || categoryData.name.trim().length === 0) {
            errors.push('El nombre de la categoría es obligatorio');
        } else if (categoryData.name.trim().length < 2) {
            errors.push('El nombre de la categoría debe tener al menos 2 caracteres');
        } else if (categoryData.name.trim().length > 50) {
            errors.push('El nombre de la categoría no puede exceder 50 caracteres');
        }

        if (!categoryData.type || !['expense', 'income'].includes(categoryData.type)) {
            errors.push('El tipo de categoría debe ser gasto o ingreso');
        }

        if (!categoryData.icon || categoryData.icon.trim().length === 0) {
            errors.push('Debe seleccionar un icono para la categoría');
        }

        if (!categoryData.color || !/^#[0-9A-Fa-f]{6}$/.test(categoryData.color)) {
            errors.push('El color debe ser un código hexadecimal válido');
        }

        if (categoryData.type === 'expense' && categoryData.subcategories && Array.isArray(categoryData.subcategories)) {
            const subcategoryNames = new Set();
            categoryData.subcategories.forEach((sub, index) => {
                if (!sub.name || sub.name.trim().length === 0) {
                    errors.push(`La subcategoría ${index + 1} debe tener un nombre`);
                } else if (sub.name.trim().length < 2) {
                    errors.push(`La subcategoría "${sub.name}" debe tener al menos 2 caracteres`);
                } else if (sub.name.trim().length > 30) {
                    errors.push(`La subcategoría "${sub.name}" no puede exceder 30 caracteres`);
                } else if (subcategoryNames.has(sub.name.trim().toLowerCase())) {
                    errors.push(`La subcategoría "${sub.name}" está duplicada`);
                } else {
                    subcategoryNames.add(sub.name.trim().toLowerCase());
                }
            });
        }

        if (categoryData.type === 'income' && categoryData.fiscalImpact === undefined) {
            categoryData.fiscalImpact = false;
        }

        return errors;
    }

    async getCategoryStatistics(db, year, month = null) {
        try {
            const startDate = month ? new Date(year, month - 1, 1) : new Date(year, 0, 1);
            const endDate = month
                ? new Date(year, month, 0, 23, 59, 59, 999)
                : new Date(year, 11, 31, 23, 59, 59, 999);
            const transactions = await db.getTransactionsByDateRange(startDate, endDate);
            const categories = await db.getCategories();
            const stats = {};

            transactions.forEach(transaction => {
                const categoryId = transaction.category || 'sin_categoria';
                const amount = Math.abs(parseFloat(transaction.amount));
                const type = transaction.type;

                if (!stats[categoryId]) {
                    const category = categories.find(cat => cat.id === categoryId);
                    stats[categoryId] = {
                        name: category ? category.name : 'Sin categoría',
                        color: category ? category.color : '#9ca3af',
                        icon: category ? category.icon : 'folder',
                        income: 0,
                        expenses: 0,
                        transactions: 0,
                        taxDeductible: 0
                    };
                }

                if (type === 'income') {
                    stats[categoryId].income += amount;
                } else {
                    stats[categoryId].expenses += amount;
                    if (transaction.fiscalImpact) {
                        stats[categoryId].taxDeductible += amount;
                    }
                }
                stats[categoryId].transactions++;
            });

            return stats;
        } catch (error) {
            console.error('Error obteniendo estadísticas por categoría:', error);
            return {};
        }
    }

    async getMissingSystemCategories(db) {
        const existing = await db.getCategories();
        const byId = new Map(existing.map(c => [c.id, c]));
        const missingCategories = [];
        const missingSubcategories = [];

        this.defaultCategories.forEach(cat => {
            const existingCat = byId.get(cat.id);
            if (!existingCat) {
                missingCategories.push({ type: 'expense', category: cat });
                return;
            }
            const existingSubIds = new Set((existingCat.subcategories || []).map(s => s.id));
            (cat.subcategories || []).forEach(sub => {
                if (!existingSubIds.has(sub.id)) {
                    missingSubcategories.push({
                        parentId: cat.id,
                        parentName: existingCat.name || cat.name,
                        subcategory: sub
                    });
                }
            });
        });

        this.incomeCategories.forEach(cat => {
            if (!byId.has(cat.id)) {
                missingCategories.push({ type: 'income', category: cat });
            }
        });

        return {
            missingCategories,
            missingSubcategories,
            totalMissing: missingCategories.length + missingSubcategories.length
        };
    }

    async restoreMissingSystemCategories(db) {
        const { missingCategories, missingSubcategories } = await this.getMissingSystemCategories(db);
        let restoredCategories = 0;
        let restoredSubcategories = 0;

        for (const item of missingCategories) {
            const copy = JSON.parse(JSON.stringify(item.category));
            await db.addCategory({ type: item.type, ...copy });
            restoredCategories++;
        }

        const subsByParent = new Map();
        missingSubcategories.forEach(item => {
            if (!subsByParent.has(item.parentId)) subsByParent.set(item.parentId, []);
            subsByParent.get(item.parentId).push(item.subcategory);
        });

        for (const [parentId, subs] of subsByParent.entries()) {
            const parent = await db.get('categories', parentId);
            if (!parent) continue;
            const currentSubs = Array.isArray(parent.subcategories) ? [...parent.subcategories] : [];
            const existingIds = new Set(currentSubs.map(s => s.id));
            subs.forEach(sub => {
                if (!existingIds.has(sub.id)) {
                    currentSubs.push({ ...sub });
                    restoredSubcategories++;
                }
            });
            await this.updateCategory(db, parentId, { subcategories: currentSubs });
        }

        return {
            restoredCategories,
            restoredSubcategories,
            totalRestored: restoredCategories + restoredSubcategories
        };
    }
}

window.CategoriesManager = CategoriesManager;

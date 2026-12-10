// Rental.js - Gestión de alquileres (Bizkaia) con configuración anual heredable y destino Base del Ahorro
class RentalManager {
    constructor() {
        this.SETTING_KEY = 'rentalConfigByYear';
        this.currentYear = new Date().getFullYear();

        this.rentalConfig = {
            generalReduction: {
                viviendaHabitual: 0.70,
                vivienda_habitual: 0.70,
                otrasViviendas: 0.50,
                otras_viviendas: 0.50,
                localesComerciales: 0.50,
                local_comercial: 0.50
            },
            limits: {
                maxDeductibleIntereses: Infinity,
                maxDeductibleReparaciones: Infinity
            },
            deductibleExpenses: [
                'ibi', 'comunidad', 'seguro', 'reparaciones',
                'intereses_hipoteca', 'amortizacion', 'gestoria',
                'suministros', 'impuestos', 'otros'
            ]
        };
    }

    getDefaultYearConfig() {
        return {
            enabled: false,
            annualMortgageInterest: 0,
            bonificationPct: 70,
            annualRepairs: 0
        };
    }

    _normalizeYearConfig(cfg = {}) {
        const def = this.getDefaultYearConfig();
        const num = (v, fb = 0) => {
            const p = parseFloat(v);
            return Number.isFinite(p) ? p : fb;
        };

        // Migración compatible si existían campos mensuales legados
        const annualMortgageInterest = cfg.annualMortgageInterest != null
            ? num(cfg.annualMortgageInterest, def.annualMortgageInterest)
            : (cfg.monthlyMortgageInterest != null ? num(cfg.monthlyMortgageInterest, 0) * 12 : def.annualMortgageInterest);

        const annualRepairs = cfg.annualRepairs != null
            ? num(cfg.annualRepairs, def.annualRepairs)
            : (cfg.monthlyRepairs != null ? num(cfg.monthlyRepairs, 0) * 12 : def.annualRepairs);

        return {
            enabled: !!cfg.enabled,
            annualMortgageInterest: Math.max(0, annualMortgageInterest),
            bonificationPct: Math.min(100, Math.max(0, num(cfg.bonificationPct, def.bonificationPct))),
            annualRepairs: Math.max(0, annualRepairs)
        };
    }

    /**
     * Obtiene la configuración de alquiler de un año. Si no existe para ese año,
     * hereda automáticamente la del año anterior más reciente guardado.
     */
    async getYearConfigResolution(db, year) {
        const yNum = Number(year);
        const row = await db.getSetting(this.SETTING_KEY);
        const byYear = (row?.value && typeof row.value === 'object') ? row.value : {};

        if (byYear[String(yNum)]) {
            return {
                year: yNum,
                config: this._normalizeYearConfig(byYear[String(yNum)]),
                inheritedFromYear: null,
                isDefault: false
            };
        }

        const savedYears = Object.keys(byYear)
            .map((k) => Number(k))
            .filter((n) => Number.isFinite(n))
            .sort((a, b) => a - b);

        const priorYear = savedYears.filter((n) => n < yNum).pop();
        if (priorYear != null && byYear[String(priorYear)]) {
            return {
                year: yNum,
                config: this._normalizeYearConfig(byYear[String(priorYear)]),
                inheritedFromYear: priorYear,
                isDefault: false
            };
        }

        return {
            year: yNum,
            config: this.getDefaultYearConfig(),
            inheritedFromYear: null,
            isDefault: true
        };
    }

    async getYearConfig(db, year) {
        const res = await this.getYearConfigResolution(db, year);
        return res.config;
    }

    async saveYearConfig(db, year, config) {
        const yNum = Number(year);
        const row = await db.getSetting(this.SETTING_KEY);
        const byYear = (row?.value && typeof row.value === 'object') ? { ...row.value } : {};
        byYear[String(yNum)] = this._normalizeYearConfig(config);
        await db.setSetting(this.SETTING_KEY, byYear);
        return byYear[String(yNum)];
    }

    async resetYearConfig(db, year) {
        const yNum = Number(year);
        const row = await db.getSetting(this.SETTING_KEY);
        const byYear = (row?.value && typeof row.value === 'object') ? { ...row.value } : {};
        delete byYear[String(yNum)];
        await db.setSetting(this.SETTING_KEY, byYear);
        return this.getYearConfigResolution(db, yNum);
    }

    /**
     * Cálculo anual fiel a Google Sheets / Bizkaia:
     * Ingresos brutos anuales (de la categoría Alquiler) - Bonificación (% ingresos)
     * - Intereses anuales - Reparaciones anuales = Rendimiento fiscal (puede ser negativo).
     * Ese rendimiento va a la Base del Ahorro (Rendimiento de capital inmobiliario).
     */
    calculateAnnualSummaryFromConfig(cfg, grossAnnualFromSystem = 0) {
        const c = this._normalizeYearConfig(cfg);
        const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

        const grossAnnual = Math.max(0, Number(grossAnnualFromSystem) || 0);
        const bonificationAmount = grossAnnual * (c.bonificationPct / 100);
        const deductibleInterests = c.annualMortgageInterest;
        const deductibleRepairs = c.annualRepairs;
        const totalExpenses = deductibleInterests + deductibleRepairs;
        const rendimientoFiscal = grossAnnual - bonificationAmount - totalExpenses;
        const netoHoja = bonificationAmount + totalExpenses;
        const cashflowReal = grossAnnual - totalExpenses;

        return {
            enabled: c.enabled,
            bonificationPct: c.bonificationPct,
            grossAnnual: r2(grossAnnual),
            bonificationAmount: r2(bonificationAmount),
            deductibleInterests: r2(deductibleInterests),
            deductibleRepairs: r2(deductibleRepairs),
            totalExpenses: r2(totalExpenses),
            rendimientoFiscal: r2(rendimientoFiscal),
            netoHoja: r2(netoHoja),
            cashflowReal: r2(cashflowReal)
        };
    }

    // Calcular rendimiento neto de alquiler mensual
    async calculateMonthlyRental(rentalData, month, year) {
        try {
            const {
                grossIncome = 0,
                propertyType = 'vivienda_habitual',
                bonificationPct = null,
                deductibleExpenses = {},
                customData = {}
            } = rentalData;

            const bonifiablePart = this.calculateBonifiablePart(grossIncome, propertyType, bonificationPct);
            const expenses = this.calculateDeductibleExpenses(deductibleExpenses, month, year);
            const netIncome = this.calculateNetRental(grossIncome, bonifiablePart, expenses);

            return {
                month,
                year,
                propertyType,
                grossIncome,
                bonifiablePart,
                expenses,
                netIncome,
                profitability: this.calculateProfitability(grossIncome, netIncome.netRental),
                customData,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            console.error('Error calculando alquiler:', error);
            throw new Error('No se pudo calcular el alquiler: ' + error.message);
        }
    }

    calculateBonifiablePart(grossIncome, propertyType = 'vivienda_habitual', overridePct = null) {
        let reductionRate;
        if (overridePct != null && Number.isFinite(parseFloat(overridePct))) {
            reductionRate = Math.min(1, Math.max(0, parseFloat(overridePct) / 100));
        } else {
            switch (propertyType) {
                case 'vivienda_habitual':
                    reductionRate = this.rentalConfig.generalReduction.viviendaHabitual;
                    break;
                case 'local_comercial':
                    reductionRate = this.rentalConfig.generalReduction.localesComerciales;
                    break;
                default:
                    reductionRate = this.rentalConfig.generalReduction.otrasViviendas;
            }
        }

        const reductionAmount = grossIncome * reductionRate;
        const bonifiablePart = grossIncome - reductionAmount;

        return {
            gross: grossIncome,
            reductionRate,
            reductionAmount,
            bonifiablePart,
            effectiveRate: grossIncome > 0 ? (bonifiablePart / grossIncome) * 100 : 0
        };
    }

    calculateDeductibleExpenses(expenses, month, year) {
        const deductibleExpenses = {};
        let totalDeductible = 0;

        Object.entries(expenses || {}).forEach(([type, amount]) => {
            const val = parseFloat(amount) || 0;
            if (this.rentalConfig.deductibleExpenses.includes(type) && val > 0) {
                const deductibleAmount = this.calculateSpecificDeductibleExpense(type, val, month, year);
                deductibleExpenses[type] = {
                    gross: val,
                    deductible: deductibleAmount,
                    percentage: (deductibleAmount / val) * 100
                };
                totalDeductible += deductibleAmount;
            }
        });

        const totalGross = Object.values(expenses || {}).reduce((sum, val) => sum + (parseFloat(val) || 0), 0);
        return {
            expenses: deductibleExpenses,
            totalDeductible,
            effectiveRate: totalGross > 0 ? (totalDeductible / totalGross) * 100 : 0
        };
    }

    calculateSpecificDeductibleExpense(type, amount) {
        return Math.max(0, parseFloat(amount) || 0);
    }

    calculateNetRental(grossIncome, bonifiablePart, expenses) {
        const grossRental = grossIncome - bonifiablePart.reductionAmount;
        // En Bizkaia el rendimiento neto inmobiliario puede resultar negativo (-12 € en la hoja)
        const netRental = grossRental - expenses.totalDeductible;

        return {
            grossRental,
            netRental,
            totalExpenses: expenses.totalDeductible,
            netMargin: grossIncome > 0 ? (netRental / grossIncome) * 100 : 0,
            expenseRatio: grossIncome > 0 ? (expenses.totalDeductible / grossIncome) * 100 : 0
        };
    }

    calculateProfitability(grossIncome, netIncome) {
        return {
            bruta: 100,
            neta: grossIncome > 0 ? (netIncome / grossIncome) * 100 : 0,
            eficiencia: netIncome > 0 ? 100 : 0
        };
    }

    async saveMonthlyRental(db, rentalData) {
        const existing = await db.getRentalByMonth(rentalData.month, rentalData.year);
        if (existing) {
            rentalData.id = existing.id;
            await db.update('rental', rentalData);
        } else {
            await db.add('rental', rentalData);
        }
        return rentalData;
    }

    async getMonthlyRental(db, month, year) {
        try {
            return await db.getRentalByMonth(month, year);
        } catch {
            return null;
        }
    }

    async getRentalHistory(db, year) {
        try {
            const allRentals = await db.getAll('rental');
            return allRentals
                .filter(r => r.year === year)
                .sort((a, b) => a.month - b.month);
        } catch {
            return [];
        }
    }

    getPropertyTypeLabel(type) {
        const labels = {
            'vivienda_habitual': 'Vivienda Habitual',
            'vivienda_secundaria': 'Vivienda Secundaria',
            'otras_viviendas': 'Otras Viviendas',
            'local_comercial': 'Local Comercial'
        };
        return labels[type] || type;
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('es-ES', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    }
}

if (typeof window !== 'undefined') {
    window.RentalManager = RentalManager;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = RentalManager;
}


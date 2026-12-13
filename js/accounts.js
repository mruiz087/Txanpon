// Accounts.js - Gestión completa de cuentas bancarias y proyección de saldos
class AccountsManager {
    constructor() {
        this.currentYear = new Date().getFullYear();
        this.currentMonth = new Date().getMonth() + 1;
        
        // Configuración de proyecciones
        this.projectionConfig = this.getDefaultProjectionConfig();
    }

    getDefaultProjectionConfig() {
        return {
            monthsToProject: 12,
            includeSeasonality: true,
            seasonalFactors: {
                1: 1.2,
                2: 0.9,
                3: 1.0,
                4: 1.0,
                5: 1.1,
                6: 1.1,
                7: 1.2,
                8: 1.1,
                9: 1.0,
                10: 1.0,
                11: 1.1,
                12: 1.3
            }
        };
    }

    applyProjectionPreferences(prefs = {}) {
        const def = this.getDefaultProjectionConfig();
        const monthsNum = parseInt(prefs.months ?? prefs.monthsToProject, 10);
        const monthsToProject = [6, 12, 24].includes(monthsNum) ? monthsNum : def.monthsToProject;

        const seasonalFactors = { ...def.seasonalFactors };
        if (prefs.seasonalFactors && typeof prefs.seasonalFactors === 'object') {
            for (let m = 1; m <= 12; m++) {
                const v = parseFloat(prefs.seasonalFactors[m] ?? prefs.seasonalFactors[String(m)]);
                if (Number.isFinite(v) && v >= 0.1 && v <= 5) {
                    seasonalFactors[m] = Math.round(v * 100) / 100;
                }
            }
        }

        this.projectionConfig = {
            monthsToProject,
            includeSeasonality: prefs.includeSeasonality !== undefined ? !!prefs.includeSeasonality : def.includeSeasonality,
            seasonalFactors
        };
        return this.projectionConfig;
    }

    /**
     * Calcula los 12 coeficientes estacionales mensuales (1..12) a partir del histórico
     * de gastos variables (no recurrentes) de las cuentas incluidas.
     */
    async calculateHistoricalSeasonalFactors(db, { excludedAccountIds = [] } = {}) {
        const allAccounts = await this.getAccounts(db);
        const excludedSet = new Set((excludedAccountIds || []).map((id) => String(id)));
        const accounts = allAccounts.filter((acc) => !excludedSet.has(String(acc.id)));
        if (!accounts.length) {
            return { ok: false, reason: 'NO_ACCOUNTS' };
        }

        const includedIds = new Set(accounts.map((acc) => String(acc.id)));
        const todayStr = this.toLocalDateStr(new Date());
        const ymTotals = new Map();

        for (const acc of accounts) {
            const share = this.getOwnershipPercent(acc) / 100;
            const txs = await this.getAccountTransactions(db, acc.id);
            for (const t of txs) {
                if (!t || t.isClosingAdjustment) continue;
                if (t.isTransfer) {
                    const fromIncluded = t.fromAccountId != null && includedIds.has(String(t.fromAccountId));
                    const toIncluded = t.toAccountId != null && includedIds.has(String(t.toAccountId));
                    if (fromIncluded && toIncluded) continue;
                }
                const d = (t.date || '').toString().split('T')[0];
                if (!d || d > todayStr) continue;

                const parts = this._getLocalDateParts(t.date);
                const ym = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
                if (!ymTotals.has(ym)) {
                    ymTotals.set(ym, { year: parts.year, month: parts.month, varExpense: 0 });
                }
                const amt = parseFloat(t.amount) || 0;
                if (t.type === 'expense' && !t.recurring && amt > 0) {
                    ymTotals.get(ym).varExpense += amt * share;
                }
            }
        }

        const observedMonthsList = [...ymTotals.values()];
        const nonZeroMonths = observedMonthsList.filter((m) => m.varExpense > 0);
        if (observedMonthsList.length < 2 || nonZeroMonths.length < 2) {
            return { ok: false, reason: 'INSUFFICIENT_HISTORY', observedMonths: observedMonthsList.length };
        }

        const byCalMonth = new Map();
        for (const item of observedMonthsList) {
            if (!byCalMonth.has(item.month)) byCalMonth.set(item.month, []);
            byCalMonth.get(item.month).push(item.varExpense);
        }

        const monthAverages = {};
        const calMonthVals = [];
        for (const [m, vals] of byCalMonth.entries()) {
            const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
            monthAverages[m] = avg;
            calMonthVals.push(avg);
        }

        const overallAvg = calMonthVals.length > 0
            ? calMonthVals.reduce((s, v) => s + v, 0) / calMonthVals.length
            : 0;
        if (!(overallAvg > 0)) {
            return { ok: false, reason: 'INSUFFICIENT_HISTORY', observedMonths: observedMonthsList.length };
        }

        const factors = {};
        for (let m = 1; m <= 12; m++) {
            if (Object.prototype.hasOwnProperty.call(monthAverages, m)) {
                const raw = monthAverages[m] / overallAvg;
                const clamped = Math.max(0.3, Math.min(3.0, raw));
                factors[m] = Math.round(clamped * 100) / 100;
            } else {
                factors[m] = 1.0;
            }
        }

        return {
            ok: true,
            factors,
            observedMonths: observedMonthsList.length,
            observedCalendarMonths: byCalMonth.size
        };
    }

    /** Normaliza ids de cuenta (dataset/onclick pasan strings; IndexedDB usa number o string). */
    normalizeAccountId(accountId) {
        if (accountId == null || accountId === '') return accountId;
        if (typeof accountId === 'number') return accountId;
        const s = String(accountId);
        if (/^\d+$/.test(s)) return Number(s);
        return s;
    }

    async getAccount(db, accountId) {
        const id = this.normalizeAccountId(accountId);
        let account = await db.get('accounts', id);
        if (!account && String(id) !== String(accountId)) {
            account = await db.get('accounts', accountId);
        }
        return account || null;
    }

    // Crear nueva cuenta bancaria
    async createAccount(db, accountData) {
        try {
            const account = {
                name: accountData.name,
                type: accountData.type || 'corriente', // corriente, ahorro, inversion, tarjeta
                currency: accountData.currency || 'EUR',
                initialBalance: parseFloat(accountData.initialBalance) || 0,
                currentBalance: parseFloat(accountData.initialBalance) || 0,
                bank: accountData.bank || '',
                accountNumber: accountData.accountNumber || '',
                isActive: accountData.isActive !== false,
                description: accountData.description || '',
                color: accountData.color || this.generateAccountColor(),
                isJoint: !!accountData.isJoint,
                ownershipPercent: accountData.isJoint
                    ? Math.min(100, Math.max(1, parseFloat(accountData.ownershipPercent) || 50))
                    : 100,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            const newId = await db.addAccount(account);
            account.id = newId;
            return account;

        } catch (error) {
            console.error('Error creando cuenta:', error);
            throw new Error('No se pudo crear la cuenta: ' + error.message);
        }
    }

    // Actualizar cuenta
    async updateAccount(db, accountId, updateData) {
        try {
            const existingAccount = await this.getAccount(db, accountId);
            if (!existingAccount) {
                throw new Error('Cuenta no encontrada');
            }

            const updatedAccount = {
                ...existingAccount,
                ...updateData,
                id: existingAccount.id,
                updatedAt: new Date().toISOString()
            };

            await db.updateAccount(updatedAccount);
            return updatedAccount;

        } catch (error) {
            console.error('Error actualizando cuenta:', error);
            throw error;
        }
    }

    // Eliminar cuenta (solo si no tiene movimientos)
    async deleteAccount(db, accountId) {
        try {
            const id = this.normalizeAccountId(accountId);
            const transactions = await this.getAccountTransactions(db, id);
            if (transactions.length > 0) {
                throw new Error('HAS_TRANSACTIONS');
            }

            const account = await this.getAccount(db, id);
            if (!account) throw new Error('Cuenta no encontrada');

            await db.deleteAccount(account.id);
            return { deleted: true };

        } catch (error) {
            console.error('Error eliminando cuenta:', error);
            throw error;
        }
    }

    // Desactivar cuenta (conserva historial)
    async deactivateAccount(db, accountId) {
        return this.updateAccount(db, accountId, { isActive: false });
    }

    // Reactivar cuenta archivada
    async reactivateAccount(db, accountId) {
        return this.updateAccount(db, accountId, { isActive: true });
    }

    // Reasignar movimientos a otra cuenta y eliminar
    async reassignAndDelete(db, fromAccountId, toAccountId) {
        const transactions = await this.getAccountTransactions(db, fromAccountId);
        for (const tx of transactions) {
            await db.update('transactions', { ...tx, accountId: toAccountId });
        }
        await db.deleteAccount(fromAccountId);
        return { deleted: true, reassigned: transactions.length };
    }

    // Obtener todas las cuentas activas
    async getAccounts(db, { includeInactive = false } = {}) {
        try {
            const accounts = await db.getAccounts();
            if (includeInactive) return accounts;
            return accounts.filter(account => account.isActive !== false);
        } catch (error) {
            console.error('Error obteniendo cuentas:', error);
            return [];
        }
    }

    // Obtener transacciones de una cuenta
    async getAccountTransactions(db, accountId) {
        try {
            if (accountId == null || accountId === '') return [];
            const allTransactions = await db.getAll('transactions');
            const id = String(accountId);
            return allTransactions.filter(t => t.accountId != null && t.accountId !== '' && String(t.accountId) === id);
        } catch (error) {
            console.error('Error obteniendo transacciones de cuenta:', error);
            return [];
        }
    }

    // Calcular saldo de todas las cuentas hasta una fecha (por defecto: hoy).
    // Así las cuotas futuras de series recurrentes no entran en el saldo "actual".
    async calculateCurrentBalances(db, { asOfDate = null, includeInactive = false } = {}) {
        try {
            const accounts = await this.getAccounts(db, { includeInactive });
            const balances = {};
            const asOf = asOfDate
                ? (typeof asOfDate === 'string' ? asOfDate.split('T')[0] : this.toLocalDateStr(asOfDate))
                : this.toLocalDateStr(new Date());

            for (const account of accounts) {
                const transactions = await this.getAccountTransactions(db, account.id);
                let balance = parseFloat(account.initialBalance) || 0;
                let transactionCount = 0;

                transactions.forEach(transaction => {
                    const txDate = (transaction.date || '').split('T')[0];
                    if (!txDate || txDate > asOf) return;
                    transactionCount += 1;
                    const amount = parseFloat(transaction.amount) || 0;
                    if (transaction.type === 'income') {
                        balance += amount;
                    } else {
                        balance -= amount;
                    }
                });

                balances[account.id] = {
                    account,
                    currentBalance: balance,
                    transactionCount,
                    asOf
                };
            }

            return balances;

        } catch (error) {
            console.error('Error calculando saldos:', error);
            return {};
        }
    }

    // Proyectar saldos futuros (una cuenta)
    async projectFutureBalances(db, accountId, months = 12) {
        try {
            const account = await this.getAccount(db, accountId);
            if (!account) {
                throw new Error('Cuenta no encontrada');
            }

            const id = account.id;
            const currentBalances = await this.calculateCurrentBalances(db);
            const currentBalance = currentBalances[id]?.currentBalance
                ?? currentBalances[String(id)]?.currentBalance
                ?? account.initialBalance;

            const historicalTransactions = await this.getAccountTransactions(db, id);
            return this.buildProjectionSeries({
                label: account.name,
                account,
                currentBalance,
                historicalTransactions,
                months,
                includePayrollAndRental: true
            }, db);
        } catch (error) {
            console.error('Error proyectando saldos:', error);
            throw error;
        }
    }

    /**
     * Proyección del saldo total de las cuentas activas incluidas.
     */
    async projectTotalFutureBalances(db, months = null, options = {}) {
        try {
            const allAccounts = await this.getAccounts(db);
            if (allAccounts.length === 0) {
                throw new Error('No hay cuentas');
            }

            const excludedSet = new Set((options?.excludedAccountIds || []).map((id) => String(id)));
            const accounts = allAccounts.filter((acc) => !excludedSet.has(String(acc.id)));
            if (accounts.length === 0) {
                throw new Error('Selecciona al menos una cuenta para proyectar');
            }

            const horizon = Number.isFinite(parseInt(months, 10))
                ? parseInt(months, 10)
                : (this.projectionConfig.monthsToProject || 12);

            const currentBalances = await this.calculateCurrentBalances(db);
            let currentBalance = 0;
            const allTx = [];

            const includedIds = new Set(accounts.map((acc) => String(acc.id)));
            for (const account of accounts) {
                const bal = currentBalances[account.id]?.currentBalance
                    ?? currentBalances[String(account.id)]?.currentBalance
                    ?? (parseFloat(account.initialBalance) || 0);
                const share = this.getOwnershipPercent(account) / 100;
                currentBalance += bal * share;

                const txs = await this.getAccountTransactions(db, account.id);
                for (const t of txs) {
                    if (t.isClosingAdjustment) continue;
                    if (t.isTransfer) {
                        const fromIncluded = t.fromAccountId != null && includedIds.has(String(t.fromAccountId));
                        const toIncluded = t.toAccountId != null && includedIds.has(String(t.toAccountId));
                        if (fromIncluded && toIncluded) continue;
                    }
                    const amount = parseFloat(t.amount) || 0;
                    allTx.push({
                        ...t,
                        amount: amount * share
                    });
                }
            }

            const label = accounts.length === allAccounts.length
                ? 'Todas las cuentas'
                : `${accounts.length} de ${allAccounts.length} cuentas`;

            return this.buildProjectionSeries({
                label,
                account: null,
                accounts,
                currentBalance,
                historicalTransactions: allTx,
                months: horizon,
                includePayrollAndRental: true
            }, db);
        } catch (error) {
            console.error('Error proyectando saldos totales:', error);
            throw error;
        }
    }

    _analyzeProjectionHistory(transactions = [], todayStr = null) {
        const today = todayStr || this.toLocalDateStr(new Date());
        const cleanTx = (transactions || []).filter((t) => t && !t.isClosingAdjustment && (parseFloat(t.amount) || 0) > 0);
        const pastTx = cleanTx.filter((t) => {
            const d = (t.date || '').toString().split('T')[0];
            return d && d <= today;
        });
        const futureTx = cleanTx.filter((t) => {
            const d = (t.date || '').toString().split('T')[0];
            return d && d > today;
        });

        // Agrupar histórico por mes YYYY-MM (últimos 12 meses con actividad)
        const monthBuckets = new Map();
        const latestPayrollByMonth = new Set();
        const latestRentalByMonth = new Set();

        pastTx.forEach((t) => {
            const parts = this._getLocalDateParts(t.date);
            const ym = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
            if (!monthBuckets.has(ym)) {
                monthBuckets.set(ym, {
                    ym,
                    year: parts.year,
                    month: parts.month,
                    recIncome: 0,
                    varIncome: 0,
                    recExpense: 0,
                    varExpense: 0,
                    count: 0
                });
            }
            const b = monthBuckets.get(ym);
            const amt = parseFloat(t.amount) || 0;
            b.count += 1;
            if (t.type === 'income') {
                if (t.recurring) b.recIncome += amt;
                else b.varIncome += amt;
                if (t.category === 'ingreso_nomina' || t.category === 'nomina') {
                    latestPayrollByMonth.add(ym);
                }
                if (t.category === 'ingreso_alquiler' || t.category === 'alquiler') {
                    latestRentalByMonth.add(ym);
                }
            } else if (t.type === 'expense') {
                if (t.recurring) b.recExpense += amt;
                else b.varExpense += amt;
            }
        });

        const sortedBuckets = [...monthBuckets.values()]
            .sort((a, b) => a.ym.localeCompare(b.ym))
            .slice(-12);

        const bucketCount = sortedBuckets.length;
        const avgVarIncome = bucketCount > 0
            ? sortedBuckets.reduce((s, b) => s + b.varIncome, 0) / bucketCount
            : 0;
        const avgVarExpense = bucketCount > 0
            ? sortedBuckets.reduce((s, b) => s + b.varExpense, 0) / bucketCount
            : 0;
        const avgRecIncome = bucketCount > 0
            ? sortedBuckets.reduce((s, b) => s + b.recIncome, 0) / bucketCount
            : 0;
        const avgRecExpense = bucketCount > 0
            ? sortedBuckets.reduce((s, b) => s + b.recExpense, 0) / bucketCount
            : 0;

        // Indexar movimientos futuros ya planificados/recurrentes por YYYY-MM
        const futureByYm = new Map();
        futureTx.forEach((t) => {
            const parts = this._getLocalDateParts(t.date);
            const ym = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
            if (!futureByYm.has(ym)) {
                futureByYm.set(ym, {
                    recIncome: 0,
                    oneTimeIncome: 0,
                    recExpense: 0,
                    oneTimeExpense: 0,
                    hasPayrollTx: false,
                    hasRentalTx: false,
                    count: 0
                });
            }
            const f = futureByYm.get(ym);
            const amt = parseFloat(t.amount) || 0;
            f.count += 1;
            if (t.type === 'income') {
                if (t.recurring) f.recIncome += amt;
                else f.oneTimeIncome += amt;
                if (t.category === 'ingreso_nomina' || t.category === 'nomina') f.hasPayrollTx = true;
                if (t.category === 'ingreso_alquiler' || t.category === 'alquiler') f.hasRentalTx = true;
            } else if (t.type === 'expense') {
                if (t.recurring) f.recExpense += amt;
                else f.oneTimeExpense += amt;
            }
        });

        // Media mensual específica por mes del calendario si hay historial de ese mes
        const byCalMonth = new Map();
        sortedBuckets.forEach((b) => {
            if (!byCalMonth.has(b.month)) byCalMonth.set(b.month, []);
            byCalMonth.get(b.month).push(b);
        });

        return {
            sortedBuckets,
            bucketCount,
            byCalMonth,
            futureByYm,
            avgVarIncome,
            avgVarExpense,
            avgRecIncome,
            avgRecExpense,
            hasHistoricalPayrollTx: latestPayrollByMonth.size > 0,
            hasHistoricalRentalTx: latestRentalByMonth.size > 0
        };
    }

    async buildProjectionSeries({
        label,
        account = null,
        accounts = null,
        currentBalance,
        historicalTransactions,
        months = 12,
        includePayrollAndRental = true
    }, db) {
        const projections = [];
        let projectedBalance = currentBalance;
        const currentDate = new Date();
        const todayStr = this.toLocalDateStr(currentDate);
        const analysis = this._analyzeProjectionHistory(historicalTransactions, todayStr);

        // Última nómina conocida por si los meses futuros aún no tienen nómina calculada
        let fallbackPayrollNet = 0;
        if (includePayrollAndRental && typeof db?.getAll === 'function') {
            try {
                const payrolls = await db.getAll('payrolls');
                const validPayrolls = (payrolls || [])
                    .filter((p) => p && (p.calculatedAt || p.results?.previsionNeto != null))
                    .sort((a, b) => (b.year - a.year) || (b.month - a.month));
                if (validPayrolls.length > 0) {
                    const legacy = (window.app?.payrollManager || new PayrollManager()).toLegacyShape(validPayrolls[0]);
                    fallbackPayrollNet = Number(legacy?.neto?.final) || 0;
                }
            } catch {
                fallbackPayrollNet = 0;
            }
        }

        for (let i = 1; i <= months; i++) {
            const projectionDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + i, 1);
            const month = projectionDate.getMonth() + 1;
            const year = projectionDate.getFullYear();
            const ym = `${year}-${String(month).padStart(2, '0')}`;

            const future = analysis.futureByYm.get(ym);
            const calBuckets = analysis.byCalMonth.get(month) || [];

            // Ingresos estimados: recurrentes planificados + variable histórica + (nómina/alquiler si no está ya en movimientos)
            const recurringIncome = future && future.recIncome > 0
                ? future.recIncome
                : analysis.avgRecIncome;
            const variableIncome = (calBuckets.length > 0
                ? calBuckets.reduce((s, b) => s + b.varIncome, 0) / calBuckets.length
                : analysis.avgVarIncome) + (future?.oneTimeIncome || 0);

            let extraPayrollAndRental = 0;
            if (includePayrollAndRental) {
                const payrollInTx = (future?.hasPayrollTx) || analysis.hasHistoricalPayrollTx;
                if (!payrollInTx) {
                    const payroll = await db.getPayrollByMonth?.(month, year);
                    if (payroll) {
                        const legacy = (window.app?.payrollManager || new PayrollManager()).toLegacyShape(payroll);
                        extraPayrollAndRental += Number(legacy?.neto?.final) || 0;
                    } else if (fallbackPayrollNet > 0) {
                        extraPayrollAndRental += fallbackPayrollNet;
                    }
                }

                const rentalInTx = (future?.hasRentalTx) || analysis.hasHistoricalRentalTx;
                if (!rentalInTx) {
                    const rental = await db.getRentalByMonth?.(month, year);
                    if (rental && rental.netIncome?.netRental) {
                        extraPayrollAndRental += Number(rental.netIncome.netRental) || 0;
                    }
                }
            }

            const expectedIncome = recurringIncome + variableIncome + extraPayrollAndRental;

            // Gastos estimados: recurrentes (exactos futuros o media recurrente) + gastos variables con estacionalidad opcional
            const recurringExpenses = future && future.recExpense > 0
                ? future.recExpense
                : analysis.avgRecExpense;
            const baseVarExpenses = calBuckets.length > 0
                ? calBuckets.reduce((s, b) => s + b.varExpense, 0) / calBuckets.length
                : analysis.avgVarExpense;
            const seasonalFactor = this.projectionConfig.includeSeasonality
                ? (this.projectionConfig.seasonalFactors[month] || 1.0)
                : 1.0;

            const adjustedVariableExpenses = baseVarExpenses * seasonalFactor;
            const adjustedExpenses = recurringExpenses + adjustedVariableExpenses + (future?.oneTimeExpense || 0);

            projectedBalance = projectedBalance + expectedIncome - adjustedExpenses;

            projections.push({
                month,
                year,
                date: projectionDate.toISOString(),
                expectedIncome,
                expectedExpenses: adjustedExpenses,
                seasonalFactor,
                projectedBalance,
                confidence: this.calculateProjectionConfidence(historicalTransactions, month)
            });
        }

        return {
            label,
            account,
            accounts,
            currentBalance,
            monthsObserved: analysis.bucketCount,
            projections,
            summary: this.calculateProjectionSummary(projections, currentBalance)
        };
    }

    // Calcular ingresos mensuales esperados (compatibilidad con llamadas externas)
    async calculateExpectedMonthlyIncome(db, accountId, month, year, historicalTransactions, { includePayrollAndRental = true } = {}) {
        const analysis = this._analyzeProjectionHistory(historicalTransactions);
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        const future = analysis.futureByYm.get(ym);
        const calBuckets = analysis.byCalMonth.get(month) || [];
        const recIncome = future && future.recIncome > 0 ? future.recIncome : analysis.avgRecIncome;
        const varIncome = (calBuckets.length > 0
            ? calBuckets.reduce((s, b) => s + b.varIncome, 0) / calBuckets.length
            : analysis.avgVarIncome) + (future?.oneTimeIncome || 0);

        let averageIncome = recIncome + varIncome;

        if (includePayrollAndRental) {
            if (!future?.hasPayrollTx && !analysis.hasHistoricalPayrollTx) {
                const payroll = await db.getPayrollByMonth(month, year);
                if (payroll) {
                    const legacy = (window.app?.payrollManager || new PayrollManager()).toLegacyShape(payroll);
                    averageIncome += Number(legacy?.neto?.final) || 0;
                }
            }
            if (!future?.hasRentalTx && !analysis.hasHistoricalRentalTx) {
                const rental = await db.getRentalByMonth(month, year);
                if (rental && rental.netIncome?.netRental) {
                    averageIncome += rental.netIncome.netRental;
                }
            }
        }

        return averageIncome;
    }

    // Calcular gastos mensuales esperados (compatibilidad con llamadas externas)
    async calculateExpectedMonthlyExpenses(db, accountId, month, year, historicalTransactions) {
        const analysis = this._analyzeProjectionHistory(historicalTransactions);
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        const future = analysis.futureByYm.get(ym);
        const calBuckets = analysis.byCalMonth.get(month) || [];
        const recExpense = future && future.recExpense > 0 ? future.recExpense : analysis.avgRecExpense;
        const varExpense = (calBuckets.length > 0
            ? calBuckets.reduce((s, b) => s + b.varExpense, 0) / calBuckets.length
            : analysis.avgVarExpense) + (future?.oneTimeExpense || 0);
        return recExpense + varExpense;
    }

    _getLocalDateParts(dateValue) {
        const s = (dateValue || '').toString().split('T')[0];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (m) {
            return {
                year: parseInt(m[1], 10),
                month: parseInt(m[2], 10),
                day: parseInt(m[3], 10)
            };
        }
        const dt = new Date(dateValue);
        return {
            year: dt.getFullYear(),
            month: dt.getMonth() + 1,
            day: dt.getDate()
        };
    }

    _getLocalMonth1Based(dateValue) {
        return this._getLocalDateParts(dateValue).month;
    }

    // Calcular confianza de la proyección
    calculateProjectionConfidence(historicalTransactions, month) {
        const monthlyTransactions = (historicalTransactions || []).filter(t =>
            t && !t.isClosingAdjustment && this._getLocalMonth1Based(t.date) === month
        );

        if (monthlyTransactions.length === 0) {
            return 0.3;
        }
        if (monthlyTransactions.length < 3) {
            return 0.5;
        }
        if (monthlyTransactions.length >= 6) {
            return 0.8;
        }
        return 0.7;
    }

    // Calcular resumen de proyecciones
    calculateProjectionSummary(projections, startBalance = null) {
        if (!projections?.length) {
            return {
                finalBalance: startBalance ?? 0,
                averageBalance: startBalance ?? 0,
                minBalance: startBalance ?? 0,
                maxBalance: startBalance ?? 0,
                totalExpectedIncome: 0,
                totalExpectedExpenses: 0,
                avgMonthlyIncome: 0,
                avgMonthlyExpenses: 0,
                avgMonthlyNet: 0,
                netChange: 0,
                averageConfidence: 0
            };
        }
        const balances = projections.map(p => p.projectedBalance);
        const incomes = projections.map(p => p.expectedIncome);
        const expenses = projections.map(p => p.expectedExpenses);
        const totalExpectedIncome = incomes.reduce((sum, i) => sum + i, 0);
        const totalExpectedExpenses = expenses.reduce((sum, e) => sum + e, 0);
        const base = startBalance != null ? startBalance : balances[0];

        return {
            finalBalance: balances[balances.length - 1],
            averageBalance: balances.reduce((sum, b) => sum + b, 0) / balances.length,
            minBalance: Math.min(...balances),
            maxBalance: Math.max(...balances),
            totalExpectedIncome,
            totalExpectedExpenses,
            avgMonthlyIncome: totalExpectedIncome / projections.length,
            avgMonthlyExpenses: totalExpectedExpenses / projections.length,
            avgMonthlyNet: (totalExpectedIncome - totalExpectedExpenses) / projections.length,
            netChange: balances[balances.length - 1] - base,
            averageConfidence: projections.reduce((sum, p) => sum + p.confidence, 0) / projections.length
        };
    }

    // Analizar desviaciones entre previsión y realidad
    async analyzeVariance(db, accountId, month, year) {
        try {
            // Obtener saldo proyectado para el mes
            const projections = await this.projectFutureBalances(db, accountId, month);
            const projectedData = projections.projections.find(p => p.month === month && p.year === year);

            if (!projectedData) {
                return null;
            }

            // Obtener saldo real del mes
            const currentBalances = await this.calculateCurrentBalances(db);
            const realBalance = currentBalances[accountId]?.currentBalance || 0;

            // Obtener transacciones reales del mes
            const accountTransactions = await this.getAccountTransactions(db, accountId);
            const monthTransactions = accountTransactions.filter(t => {
                const { month: tMonth, year: tYear } = this._getLocalDateParts(t.date);
                return tMonth === month && tYear === year;
            });

            const realIncome = monthTransactions
                .filter(t => t.type === 'income')
                .reduce((sum, t) => sum + parseFloat(t.amount), 0);

            const realExpenses = monthTransactions
                .filter(t => t.type === 'expense')
                .reduce((sum, t) => sum + parseFloat(t.amount), 0);

            // Calcular desviaciones
            const balanceVariance = realBalance - projectedData.projectedBalance;
            const incomeVariance = realIncome - projectedData.expectedIncome;
            const expensesVariance = realExpenses - projectedData.expectedExpenses;

            const variance = {
                month,
                year,
                accountId,
                balance: {
                    projected: projectedData.projectedBalance,
                    real: realBalance,
                    variance: balanceVariance,
                    variancePercentage: projectedData.projectedBalance !== 0 ? 
                        (balanceVariance / Math.abs(projectedData.projectedBalance)) * 100 : 0
                },
                income: {
                    projected: projectedData.expectedIncome,
                    real: realIncome,
                    variance: incomeVariance,
                    variancePercentage: projectedData.expectedIncome !== 0 ? 
                        (incomeVariance / projectedData.expectedIncome) * 100 : 0
                },
                expenses: {
                    projected: projectedData.expectedExpenses,
                    real: realExpenses,
                    variance: expensesVariance,
                    variancePercentage: projectedData.expectedExpenses !== 0 ? 
                        (expensesVariance / projectedData.expectedExpenses) * 100 : 0
                },
                accuracy: this.calculateAccuracy(projectedData, realBalance, realIncome, realExpenses),
                recommendations: this.generateRecommendations(balanceVariance, incomeVariance, expensesVariance),
                timestamp: new Date().toISOString()
            };

            return variance;

        } catch (error) {
            console.error('Error analizando desviación:', error);
            return null;
        }
    }

    // Calcular precisión de la proyección
    calculateAccuracy(projectedData, realBalance, realIncome, realExpenses) {
        const balanceAccuracy = Math.max(0, 100 - Math.abs(
            (realBalance - projectedData.projectedBalance) / Math.abs(projectedData.projectedBalance) * 100
        ));
        
        const incomeAccuracy = projectedData.expectedIncome > 0 ? 
            Math.max(0, 100 - Math.abs((realIncome - projectedData.expectedIncome) / projectedData.expectedIncome * 100)) : 0;
        
        const expensesAccuracy = projectedData.expectedExpenses > 0 ? 
            Math.max(0, 100 - Math.abs((realExpenses - projectedData.expectedExpenses) / projectedData.expectedExpenses * 100)) : 0;

        return {
            balance: balanceAccuracy,
            income: incomeAccuracy,
            expenses: expensesAccuracy,
            overall: (balanceAccuracy + incomeAccuracy + expensesAccuracy) / 3
        };
    }

    // Generar recomendaciones basadas en desviaciones
    generateRecommendations(balanceVariance, incomeVariance, expensesVariance) {
        const recommendations = [];

        if (balanceVariance < -100) {
            recommendations.push('El saldo real es menor al proyectado. Revisa los gastos imprevistos.');
        }

        if (incomeVariance < -50) {
            recommendations.push('Los ingresos son menores a los esperados. Considera ajustar las proyecciones.');
        }

        if (expensesVariance > 100) {
            recommendations.push('Los gastos son mayores a los proyectados. Identifica categorías con desviación.');
        }

        if (balanceVariance > 100) {
            recommendations.push('¡Buenas noticias! El saldo es mayor al proyectado. Considera aumentar el ahorro.');
        }

        if (recommendations.length === 0) {
            recommendations.push('Las proyecciones son bastante precisas. Continúa con el presupuesto actual.');
        }

        return recommendations;
    }

    // Obtener histórico de desviaciones
    async getVarianceHistory(db, accountId, months = 12) {
        try {
            const variances = [];
            const currentDate = new Date();

            for (let i = 0; i < months; i++) {
                const date = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
                const month = date.getMonth() + 1;
                const year = date.getFullYear();

                const variance = await this.analyzeVariance(db, accountId, month, year);
                if (variance) {
                    variances.push(variance);
                }
            }

            return variances.reverse(); // Más reciente primero

        } catch (error) {
            console.error('Error obteniendo histórico de desviaciones:', error);
            return [];
        }
    }

    // Generar ID único para cuenta
    generateAccountId() {
        return 'account_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    // Generar color para cuenta
    generateAccountColor() {
        const colors = [
            '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
            '#ec4899', '#06b6d4', '#f97316', '#059669', '#6366f1'
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    // Validar datos de cuenta
    validateAccountData(data) {
        const errors = [];

        if (!data.name || data.name.trim().length === 0) {
            errors.push('El nombre de la cuenta es obligatorio');
        }

        if (!data.type || !['corriente', 'ahorro', 'inversion', 'tarjeta'].includes(data.type)) {
            errors.push('El tipo de cuenta debe ser: corriente, ahorro, inversión o tarjeta');
        }

        if (data.initialBalance && isNaN(parseFloat(data.initialBalance))) {
            errors.push('El saldo inicial debe ser un número válido');
        }

        if (data.accountNumber && !this.isValidAccountNumber(data.accountNumber)) {
            errors.push('El número de cuenta no es válido');
        }

        return errors;
    }

    // Validar número de cuenta (IBAN simplificado)
    isValidAccountNumber(accountNumber) {
        // Validación básica de IBAN
        const ibanPattern = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;
        return ibanPattern.test(accountNumber.replace(/\s/g, ''));
    }

    // Formatear moneda
    formatCurrency(amount) {
        return new Intl.NumberFormat('es-ES', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    }

    // Exportar cuentas a CSV
    exportAccountsToCSV(accounts) {
        const headers = [
            'Nombre', 'Tipo', 'Saldo Inicial', 'Saldo Actual', 
            'Banco', 'Número de Cuenta', 'Activa', 'Fecha Creación'
        ];
        
        const rows = accounts.map(account => [
            account.name,
            account.type,
            account.initialBalance.toFixed(2),
            account.currentBalance?.toFixed(2) || '0.00',
            account.bank || '',
            account.accountNumber || '',
            account.isActive ? 'Sí' : 'No',
            new Date(account.createdAt).toLocaleDateString('es-ES')
        ]);
        
        return this.createCSV(headers, rows);
    }

    // Crear CSV
    createCSV(headers, rows) {
        const escapeCell = (val) => {
            const s = String(val ?? '');
            if (/[",\r\n]/.test(s)) {
                return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
        };
        const csvContent = [
            headers.map(escapeCell).join(','),
            ...rows.map(row => row.map(escapeCell).join(','))
        ].join('\n');
        
        return csvContent;
    }

    monthClosingId(year, month) {
        return `${year}-${String(month).padStart(2, '0')}`;
    }

    toLocalDateStr(date) {
        const d = date instanceof Date ? date : new Date(date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    /** Saldo contable de una cuenta a una fecha (inclusive). Excluye ajustes de un closingId concreto si se indica. */
    async getBookBalanceAt(db, accountId, asOfDate, { excludeClosingId = null } = {}) {
        const account = await db.get('accounts', accountId);
        if (!account) return 0;

        const asOf = typeof asOfDate === 'string'
            ? asOfDate.split('T')[0]
            : this.toLocalDateStr(asOfDate);
        const transactions = await this.getAccountTransactions(db, accountId);
        let balance = parseFloat(account.initialBalance) || 0;

        transactions.forEach(t => {
            if (excludeClosingId && t.closingId === excludeClosingId) return;
            const txDate = (t.date || '').split('T')[0];
            if (!txDate || txDate > asOf) return;
            const amount = parseFloat(t.amount) || 0;
            if (t.type === 'income') {
                balance += amount;
            } else {
                balance -= amount;
            }
        });

        return balance;
    }

    /** % de aportación legacy (gastos antiguos sharedWithPartner). */
    async getPartnerSharePercent(db) {
        try {
            const setting = await db.get('settings', 'partnerSharePercent');
            const n = parseFloat(setting?.value);
            if (Number.isNaN(n) || n <= 0) return 50;
            return Math.min(100, Math.max(1, n));
        } catch {
            return 50;
        }
    }

    async isAccountCoherenceEnabled(db) {
        try {
            const setting = await db.get('settings', 'accountCoherenceEnabled');
            if (!setting || setting.value === undefined) return true;
            return setting.value !== false && setting.value !== 'false';
        } catch {
            return true;
        }
    }

    /**
     * Importe como en las celdas del año fiscal.
     * Prioridad: flag explícito sharedWithPartner → snapshot accountOwnershipPercent → cuenta conjunta.
     */
    getCellAmount(transaction, { partnerSharePercent = 50, account = null } = {}) {
        const amount = parseFloat(transaction.amount) || 0;
        if (transaction.type !== 'expense') return amount;

        // Si el usuario indicó explícitamente que NO es gasto en pareja
        if (transaction.sharedWithPartner === false) {
            return amount;
        }

        // Si es gasto en pareja explícito
        if (transaction.sharedWithPartner === true) {
            const explicitPct = parseFloat(transaction.partnerSharePercent ?? transaction.accountOwnershipPercent);
            if (!Number.isNaN(explicitPct) && explicitPct > 0 && explicitPct <= 100) {
                return amount * (explicitPct / 100);
            }
            return amount * (Math.min(100, Math.max(1, partnerSharePercent)) / 100);
        }

        // Compatibilidad con registros anteriores sin sharedWithPartner booleano
        if (transaction.accountOwnershipPercent != null && transaction.accountOwnershipPercent !== '') {
            const n = parseFloat(transaction.accountOwnershipPercent);
            if (!Number.isNaN(n) && n > 0) {
                return amount * (Math.min(100, Math.max(1, n)) / 100);
            }
        }

        if (account?.isJoint) {
            return amount * (this.getOwnershipPercent(account) / 100);
        }

        return amount;
    }

    /**
     * Saldo contable al estilo Excel:
     * cierre REAL del mes anterior + ingresos del mes − gastos del mes (importe de celda).
     * Los gastos usan el mismo criterio que Año Fiscal (% cuenta conjunta / snapshot).
     */
    async getExcelStyleBookBalance(db, accountId, year, month, { excludeClosingId = null } = {}) {
        const accounts = await this.getAccounts(db);
        const account = accounts.find(a => a.id === accountId);
        if (!account) {
            return {
                bookFull: 0,
                bookMine: 0,
                openingFull: 0,
                openingMine: 0,
                monthIncome: 0,
                monthExpense: 0,
                monthExpenseFull: 0,
                ownershipPercent: 100
            };
        }

        const ownershipPercent = this.getOwnershipPercent(account);
        const share = ownershipPercent / 100;
        const partnerPct = await this.getPartnerSharePercent(db); // legacy sharedWithPartner

        let prevYear = year;
        let prevMonth = month - 1;
        if (prevMonth < 1) {
            prevMonth = 12;
            prevYear -= 1;
        }

        const prevClosing = await this.getMonthClosing(db, prevYear, prevMonth);
        const dayBefore = new Date(year, month - 1, 0);
        const asOfStart = this.toLocalDateStr(dayBefore);

        let openingFull;
        let openingMine;
        if (prevClosing?.accounts) {
            const row = prevClosing.accounts.find(a => a.accountId === accountId);
            if (row != null) {
                if (row.actualBalanceFull != null) {
                    openingFull = parseFloat(row.actualBalanceFull) || 0;
                    openingMine = row.actualBalance != null
                        ? parseFloat(row.actualBalance) || 0
                        : openingFull * share;
                } else {
                    // Cierres antiguos: actualBalance era el total del banco
                    openingFull = parseFloat(row.actualBalance) || 0;
                    openingMine = openingFull * share;
                }
            } else {
                openingFull = await this.getBookBalanceAt(db, accountId, asOfStart);
                openingMine = openingFull * share;
            }
        } else {
            openingFull = await this.getBookBalanceAt(db, accountId, asOfStart);
            openingMine = openingFull * share;
        }

        const startStr = `${year}-${String(month).padStart(2, '0')}-01`;
        const endStr = this.toLocalDateStr(new Date(year, month, 0));
        const transactions = await this.getAccountTransactions(db, accountId);

        let monthIncome = 0;
        let monthExpense = 0;      // importe de celda (snapshot / conjunta / legacy)
        let monthExpenseFull = 0;  // importe banco (para ajuste)
        for (const t of transactions) {
            const txDate = (t.date || '').split('T')[0];
            if (!txDate || txDate < startStr || txDate > endStr) continue;
            // Igual que las celdas: no contar ajustes de cierre
            if (t.isClosingAdjustment) continue;
            if (excludeClosingId && t.closingId === excludeClosingId) continue;

            if (t.type === 'income') {
                monthIncome += parseFloat(t.amount) || 0;
            } else if (t.type === 'expense') {
                const full = parseFloat(t.amount) || 0;
                monthExpenseFull += full;
                monthExpense += this.getCellAmount(t, {
                    partnerSharePercent: partnerPct,
                    account
                });
            }
        }

        // Contable "mío": apertura mía + ingresos − gastos de celda
        const bookMine = openingMine + monthIncome - monthExpense;
        // Libro completo (banco): para crear el ajuste de cierre
        const bookFull = openingFull + monthIncome - monthExpenseFull;

        return {
            bookFull,
            bookMine,
            openingFull,
            openingMine,
            monthIncome,
            monthExpense,
            monthExpenseFull,
            ownershipPercent
        };
    }

    async getMonthClosing(db, year, month) {
        try {
            return await db.get('monthClosings', this.monthClosingId(year, month)) || null;
        } catch (error) {
            console.error('Error obteniendo cierre de mes:', error);
            return null;
        }
    }

    /** Saldos de apertura del mes: cierre real del mes anterior, o contable al día previo. */
    async getOpeningBalances(db, year, month) {
        const accounts = await this.getAccounts(db);
        let prevYear = year;
        let prevMonth = month - 1;
        if (prevMonth < 1) {
            prevMonth = 12;
            prevYear -= 1;
        }

        const prevClosing = await this.getMonthClosing(db, prevYear, prevMonth);
        const dayBefore = new Date(year, month - 1, 0);
        const asOf = this.toLocalDateStr(dayBefore);

        const opening = [];
        for (const acc of accounts) {
            let balance;
            if (prevClosing?.accounts) {
                const row = prevClosing.accounts.find(a => a.accountId === acc.id);
                if (row != null) {
                    // Preferir parte del usuario si existe; si el cierre es antiguo solo tenía total
                    balance = row.actualBalance != null
                        ? parseFloat(row.actualBalance)
                        : parseFloat(row.actualBalanceFull ?? 0) * (this.getOwnershipPercent(acc) / 100);
                } else {
                    const full = await this.getBookBalanceAt(db, acc.id, asOf);
                    balance = full * (this.getOwnershipPercent(acc) / 100);
                }
            } else {
                const full = await this.getBookBalanceAt(db, acc.id, asOf);
                balance = full * (this.getOwnershipPercent(acc) / 100);
            }
            opening.push({
                accountId: acc.id,
                accountName: acc.name,
                balance
            });
        }
        return opening;
    }

    /** % del saldo que pertenece al usuario (cuentas conjuntas). */
    getOwnershipPercent(account) {
        if (!account?.isJoint) return 100;
        const n = parseFloat(account.ownershipPercent);
        if (Number.isNaN(n) || n <= 0) return 50;
        return Math.min(100, Math.max(1, n));
    }

    /** Resumen global del mes (para modo sin coherencia de cuentas, donde los gastos/ingresos van sin cuenta) */
    async _getGlobalMonthSummary(db, accounts, year, month, { excludeClosingId = null } = {}) {
        let prevYear = year;
        let prevMonth = month - 1;
        if (prevMonth < 1) {
            prevMonth = 12;
            prevYear -= 1;
        }
        const prevClosing = await this.getMonthClosing(db, prevYear, prevMonth);
        const dayBefore = new Date(year, month - 1, 0);
        const asOfStart = this.toLocalDateStr(dayBefore);
        const allTx = await db.getAll('transactions');
        const partnerPct = await this.getPartnerSharePercent(db);
        const accById = new Map(accounts.map(a => [String(a.id), a]));

        let openingTotal = 0;
        if (prevClosing != null && Number.isFinite(parseFloat(prevClosing.totalActual))) {
            openingTotal = parseFloat(prevClosing.totalActual);
        } else {
            // Suma de saldos iniciales + movimientos previos al mes (incluidos los sin cuenta)
            openingTotal = accounts.reduce((s, acc) => {
                return s + (parseFloat(acc.initialBalance) || 0) * (this.getOwnershipPercent(acc) / 100);
            }, 0);
            for (const t of allTx) {
                if (t.isTransfer || t.isClosingAdjustment) continue;
                const txDate = (t.date || '').split('T')[0];
                if (!txDate || txDate > asOfStart) continue;
                if (t.type === 'income') {
                    openingTotal += parseFloat(t.amount) || 0;
                } else if (t.type === 'expense') {
                    const acc = t.accountId != null ? accById.get(String(t.accountId)) : null;
                    openingTotal -= this.getCellAmount(t, { partnerSharePercent: partnerPct, account: acc });
                }
            }
        }

        const startStr = `${year}-${String(month).padStart(2, '0')}-01`;
        const endStr = this.toLocalDateStr(new Date(year, month, 0));
        let monthIncome = 0;
        let monthExpense = 0;
        for (const t of allTx) {
            if (t.isTransfer || t.isClosingAdjustment) continue;
            if (excludeClosingId && t.closingId === excludeClosingId) continue;
            const txDate = (t.date || '').split('T')[0];
            if (!txDate || txDate < startStr || txDate > endStr) continue;
            if (t.type === 'income') {
                monthIncome += parseFloat(t.amount) || 0;
            } else if (t.type === 'expense') {
                const acc = t.accountId != null ? accById.get(String(t.accountId)) : null;
                monthExpense += this.getCellAmount(t, { partnerSharePercent: partnerPct, account: acc });
            }
        }

        const globalBook = openingTotal + monthIncome - monthExpense;
        return { openingTotal, monthIncome, monthExpense, globalBook };
    }

    /** Datos para el modal de cierre (saldos contables + cierre existente). */
    async prepareMonthClosingForm(db, year, month) {
        const accounts = await this.getAccounts(db);
        const existing = await this.getMonthClosing(db, year, month);
        const excludeClosingId = existing?.id || this.monthClosingId(year, month);
        const coherenceEnabled = await this.isAccountCoherenceEnabled(db);

        const rows = [];
        for (const acc of accounts) {
            const excel = await this.getExcelStyleBookBalance(db, acc.id, year, month, { excludeClosingId });
            const share = excel.ownershipPercent / 100;
            const bookFull = excel.bookFull;
            const bookBalance = excel.bookMine;
            const prev = existing?.accounts?.find(a => a.accountId === acc.id);
            const actualFull = prev != null
                ? parseFloat(prev.actualBalanceFull != null ? prev.actualBalanceFull : prev.actualBalance)
                : bookFull;
            const actualBalance = actualFull * share;
            rows.push({
                accountId: acc.id,
                accountName: acc.name,
                color: acc.color,
                isJoint: !!acc.isJoint,
                ownershipPercent: excel.ownershipPercent,
                bookBalanceFull: bookFull,
                bookBalance,
                openingFull: excel.openingFull,
                openingMine: excel.openingMine,
                monthIncome: excel.monthIncome,
                monthExpense: excel.monthExpense,
                actualBalanceFull: actualFull,
                actualBalance,
                deviation: actualBalance - bookBalance
            });
        }

        const openingBalances = existing?.openingBalances
            || await this.getOpeningBalances(db, year, month);

        const globalSummary = !coherenceEnabled
            ? await this._getGlobalMonthSummary(db, accounts, year, month, { excludeClosingId })
            : null;

        return { year, month, existing, rows, openingBalances, coherenceEnabled, globalSummary };
    }

    /**
     * Guarda el cierre de mes y crea/actualiza movimientos de ajuste para alinear saldos.
     * actualBalances: { [accountId]: number } = saldo TOTAL del banco (no la parte).
     */
    async saveMonthClosing(db, year, month, actualBalances) {
        const closingId = this.monthClosingId(year, month);
        const endOfMonth = new Date(year, month, 0);
        const asOf = this.toLocalDateStr(endOfMonth);
        const adjDescription = `Ajuste de cierre ${month}/${year}`;
        const coherenceEnabled = await this.isAccountCoherenceEnabled(db);

        // Localizar ajustes previos de este cierre (por closingId, descripción o fecha+categoría)
        const allTx = await db.getAll('transactions');
        const existingAdjByAccount = new Map();
        const orphanAdjIds = [];

        for (const t of allTx) {
            const isAdj = t.isClosingAdjustment || t.category === 'ajuste_cierre';
            if (!isAdj) continue;

            const byClosingId = t.closingId != null && String(t.closingId) === String(closingId);
            const byDesc = (t.description || '') === adjDescription
                || (t.description || '').startsWith(`Ajuste de cierre ${month}/${year}`);
            const byDate = (t.date || '').split('T')[0] === asOf && t.category === 'ajuste_cierre';

            if (!byClosingId && !byDesc && !byDate) continue;

            const key = String(t.accountId);
            if (!existingAdjByAccount.has(key)) {
                existingAdjByAccount.set(key, t);
            } else {
                orphanAdjIds.push(t.id);
            }
        }

        for (const id of orphanAdjIds) {
            await db.delete('transactions', id);
        }

        const openingBalances = await this.getOpeningBalances(db, year, month);
        const accounts = await this.getAccounts(db);

        const accountRows = [];
        let totalBook = 0;
        let totalActual = 0;
        const usedAdjIds = new Set();

        for (const acc of accounts) {
            const excel = await this.getExcelStyleBookBalance(db, acc.id, year, month, {
                excludeClosingId: closingId
            });
            const bookFull = excel.bookFull;
            const rawActual = actualBalances[acc.id] ?? actualBalances[String(acc.id)];
            const actualFull = parseFloat(rawActual);
            if (Number.isNaN(actualFull)) {
                throw new Error(`Saldo real inválido para ${acc.name}`);
            }
            const ownershipPercent = excel.ownershipPercent;
            const share = ownershipPercent / 100;
            const bookBalance = excel.bookMine;
            const actualBalance = actualFull * share;
            const deviation = actualBalance - bookBalance;
            const deviationFull = actualFull - bookFull;

            accountRows.push({
                accountId: acc.id,
                accountName: acc.name,
                isJoint: !!acc.isJoint,
                ownershipPercent,
                bookBalanceFull: bookFull,
                actualBalanceFull: actualFull,
                bookBalance,
                actualBalance,
                deviation,
                openingFull: excel.openingFull,
                monthIncome: excel.monthIncome,
                monthExpense: excel.monthExpense
            });
            totalBook += bookBalance;
            totalActual += actualBalance;

            const prevAdj = existingAdjByAccount.get(String(acc.id));

            // El ajuste alinea el libro completo con el banco completo
            if (Math.abs(deviationFull) >= 0.005) {
                const adjustmentFields = {
                    type: deviationFull > 0 ? 'income' : 'expense',
                    amount: Math.abs(deviationFull),
                    date: asOf,
                    accountId: acc.id,
                    category: 'ajuste_cierre',
                    description: adjDescription,
                    isClosingAdjustment: true,
                    closingId,
                    timestamp: new Date().toISOString()
                };

                if (prevAdj?.id != null) {
                    usedAdjIds.add(prevAdj.id);
                    await db.update('transactions', { ...prevAdj, ...adjustmentFields });
                } else {
                    await db.add('transactions', adjustmentFields);
                }
            } else if (prevAdj?.id != null) {
                await db.delete('transactions', prevAdj.id);
                usedAdjIds.add(prevAdj.id);
            }
        }

        // Eliminar ajustes de cuentas que ya no existen
        for (const [key, t] of existingAdjByAccount) {
            if (t?.id != null && !usedAdjIds.has(t.id) && !accounts.some(a => String(a.id) === key)) {
                await db.delete('transactions', t.id);
            }
        }

        let effectiveOpeningBalances = openingBalances;
        if (!coherenceEnabled) {
            const globalSummary = await this._getGlobalMonthSummary(db, accounts, year, month, { excludeClosingId: closingId });
            totalBook = globalSummary.globalBook;
            effectiveOpeningBalances = [{ accountId: '_global', accountName: 'Total global', balance: globalSummary.openingTotal }];
        }

        const closing = {
            id: closingId,
            year,
            month,
            coherenceEnabled,
            closedAt: new Date().toISOString(),
            accounts: accountRows,
            openingBalances: effectiveOpeningBalances,
            totalBook,
            totalActual,
            totalDeviation: totalActual - totalBook
        };

        await db.update('monthClosings', closing);
        return closing;
    }

    async deleteMonthClosing(db, year, month) {
        const closingId = this.monthClosingId(year, month);
        const existing = await this.getMonthClosing(db, year, month);
        if (!existing) return false;

        const asOf = this.toLocalDateStr(new Date(year, month, 0));
        const adjDescription = `Ajuste de cierre ${month}/${year}`;
        const allTx = await db.getAll('transactions');
        for (const t of allTx) {
            const isAdj = t.isClosingAdjustment || t.category === 'ajuste_cierre';
            if (!isAdj) continue;
            const byClosingId = t.closingId != null && String(t.closingId) === String(closingId);
            const byDesc = (t.description || '') === adjDescription;
            const byDate = (t.date || '').split('T')[0] === asOf && t.category === 'ajuste_cierre';
            if (byClosingId || byDesc || byDate) {
                await db.delete('transactions', t.id);
            }
        }
        await db.delete('monthClosings', closingId);
        return true;
    }
}

// Exportar la clase
window.AccountsManager = AccountsManager;

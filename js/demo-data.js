// demo-data.js - Generador y gestor de datos ficticios para validar Txanpon
class DemoDataManager {
    constructor() {
        this.SETTING_KEY = 'demoDataActive';
    }

    async isDemoActive(db) {
        try {
            const row = await db.getSetting(this.SETTING_KEY);
            return row?.value === true || row?.value === 'true';
        } catch {
            return false;
        }
    }

    async seedFictionalData(app) {
        const db = app.db;
        const year = 2026;

        console.log('Sembrando datos ficticios para el año fiscal 2026...');

        // 1. Limpiar almacenes de datos existentes
        await db.clear('transactions');
        await db.clear('payroll');
        await db.clear('rental');
        await db.clear('monthClosings');
        await db.clear('accounts');

        // 2. Crear Cuentas de demostración
        const accountsData = [
            {
                name: 'Cuenta Nómina BBVA',
                type: 'corriente',
                currency: 'EUR',
                initialBalance: 3200,
                currentBalance: 3200,
                isJoint: false,
                ownershipPercent: 100,
                bank: 'BBVA',
                accountNumber: 'ES91 0182 **** 1234',
                color: '#1e40af',
                isActive: true,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z'
            },
            {
                name: 'Cuenta Conjunta Kutxabank',
                type: 'corriente',
                currency: 'EUR',
                initialBalance: 1850,
                currentBalance: 1850,
                isJoint: true,
                ownershipPercent: 50,
                bank: 'Kutxabank',
                accountNumber: 'ES45 2095 **** 5678',
                color: '#0d9488',
                isActive: true,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z'
            },
            {
                name: 'Ahorro Remunerada Revolut',
                type: 'ahorro',
                currency: 'EUR',
                initialBalance: 10000,
                currentBalance: 10000,
                isJoint: false,
                ownershipPercent: 100,
                bank: 'Revolut Bank',
                accountNumber: 'LT12 3250 **** 9012',
                color: '#7c3aed',
                isActive: true,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z'
            }
        ];

        const createdAccounts = [];
        for (const acc of accountsData) {
            const id = await db.addAccount(acc);
            createdAccounts.push({ ...acc, id });
        }

        const accNomina = createdAccounts[0];
        const accConjunta = createdAccounts[1];
        const accRemunerada = createdAccounts[2];

        // 3. Crear 12 meses de nóminas para 2026 (calculadas con la lógica de la hoja)
        const payrollRecords = [];
        const payrollNets = [];

        for (let m = 1; m <= 12; m++) {
            const isExtra = (m === 7 || m === 12);
            let diasDietaCompleta = 0;
            let diasDietaMedia = 0;
            if (m === 1 || m === 6) diasDietaCompleta = 1;
            if (m === 3) diasDietaCompleta = 2;
            if (m === 10) diasDietaMedia = 2;

            const inputs = {
                sueldoBrutoAnual: 30000,
                irpfPct: 17,
                isExtra,
                teletrabajo: 20,
                ticketComida: 0,
                kilometraje: m === 3 || m === 9 ? 120 : 0,
                diasDietaCompleta,
                diasDietaMedia,
                diasDietaExtranjeraCompleta: 0,
                diasDietaExtranjeraMedia: 0
            };

            const calc = app.payrollManager.calculatePayrollMonth(inputs, year, null, m);
            const emptyRec = app.payrollManager.createMonthRecord(year, m, inputs);
            const fullRecord = app.payrollManager.applyCalculation(emptyRec, calc);

            await db.savePayroll(fullRecord);
            payrollRecords.push(fullRecord);
            payrollNets.push(fullRecord.results.previsionNeto);
        }

        // 4. Configuración de Alquiler para 2026 (Base del Ahorro Bizkaia, ingresos leídos de categoría Alquiler)
        const rentalConfig = {
            enabled: true,
            annualMortgageInterest: 1092,
            bonificationPct: 70,
            annualRepairs: 0
        };
        await app.rentalManager.saveYearConfig(db, year, rentalConfig);

        // 5. Configuración de Declaración Renta Bizkaia y Cuenta Remunerada para 2026
        const taxParams = {
            year,
            age: 32, // Menor de 36 años -> Deducción EPSV al 25%
            descendants: 0,
            descendantsUnder6: 0,
            ascendants: 0,
            deductionAlquilerViviendaHabitual: 4800, // Alquiler vivienda pagado
            deductionViviendaHabitual: 0,
            deductionDonativos: 150, // Cruz Roja
            deductionSindicatosColegios: 120, // Cuota sindical
            otrasDeduccionesCuota: 0,
            epsvExtraManual: 300,
            isWidow: false,
            disability: false,
            minoracionCuota: 1583,
            bonificacionTrabajoMode: 'auto',
            bonificacionTrabajoFija: 0,
            epsvDeductionPercentUnder36: 25,
            epsvDeductionPercentStandard: 20,
            cuentaRemunerada: {
                enabled: true,
                initialCapital: 10000,
                annualInterestPct: 3.0,
                withholdingPct: 19,
                reinvestNet: true,
                depositsByMonth: {
                    '6': 1500
                },
                interestPctByMonth: {
                    '10': 2.5,
                    '11': 2.5,
                    '12': 2.5
                },
                extraGrossByMonth: {
                    '6': 45.48
                }
            }
        };
        await app.taxEngine.saveYearParams(db, year, taxParams);

        // 6. Generar transacciones realistas para los 12 meses de 2026
        const txs = [];
        const fmtDate = (month, day) => {
            const mStr = String(month).padStart(2, '0');
            const dStr = String(day).padStart(2, '0');
            return `${year}-${mStr}-${dStr}`;
        };

        for (let m = 1; m <= 12; m++) {
            // Ingreso Nómina mensual
            const nominaNeto = payrollNets[m - 1] || (m === 7 || m === 12 ? 3400 : 1623.65);
            txs.push({
                type: 'income',
                amount: nominaNeto,
                date: fmtDate(m, 28),
                category: 'ingreso_nomina',
                accountId: accNomina.id,
                description: `Nómina ${this.getMonthName(m)} ${m === 7 || m === 12 ? '(con paga extra)' : ''}`.trim(),
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 28).toISOString()
            });

            // Ingreso Alquiler piso arrendado
            txs.push({
                type: 'income',
                amount: 300,
                date: fmtDate(m, 5),
                category: 'ingreso_alquiler',
                accountId: accNomina.id,
                description: `Alquiler mensual inquilino (${this.getMonthName(m)})`,
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 5).toISOString()
            });

            // --- GASTOS VIVIENDA (en pareja 50% desde Cuenta Conjunta) ---
            txs.push({
                type: 'expense',
                amount: 520,
                date: fmtDate(m, 1),
                category: 'vivienda',
                subcategory: 'vivienda_cuota_seguro',
                accountId: accConjunta.id,
                description: 'Cuota préstamo hipotecario + Seguro vida',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 50,
                timestamp: new Date(year, m - 1, 1).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 60,
                date: fmtDate(m, 3),
                category: 'vivienda',
                subcategory: 'vivienda_comunidad',
                accountId: accConjunta.id,
                description: 'Comunidad de propietarios',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 50,
                timestamp: new Date(year, m - 1, 3).toISOString()
            });

            const luzAmount = 55 + (m % 3) * 6 + ((m === 1 || m === 2 || m === 12) ? 18 : 0);
            txs.push({
                type: 'expense',
                amount: luzAmount,
                date: fmtDate(m, 12),
                category: 'vivienda',
                subcategory: 'vivienda_luz',
                accountId: accConjunta.id,
                description: 'Factura Iberdrola electricidad',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 50,
                timestamp: new Date(year, m - 1, 12).toISOString()
            });

            if (m === 1 || m === 2 || m === 3 || m === 11 || m === 12) {
                txs.push({
                    type: 'expense',
                    amount: 45 + (m % 2) * 10,
                    date: fmtDate(m, 18),
                    category: 'vivienda',
                    subcategory: 'vivienda_gas',
                    accountId: accConjunta.id,
                    description: 'Factura gas calefacción',
                    sharedWithPartner: true,
                    partnerSharePercent: 50,
                    accountOwnershipPercent: 50,
                    timestamp: new Date(year, m - 1, 18).toISOString()
                });
            }

            if (m % 2 === 0) {
                txs.push({
                    type: 'expense',
                    amount: 36.50,
                    date: fmtDate(m, 16),
                    category: 'vivienda',
                    subcategory: 'vivienda_agua',
                    accountId: accConjunta.id,
                    description: 'Consorcio de Aguas Bilbao Bizkaia',
                    sharedWithPartner: true,
                    partnerSharePercent: 50,
                    accountOwnershipPercent: 50,
                    timestamp: new Date(year, m - 1, 16).toISOString()
                });
            }

            if (m === 3) {
                txs.push({
                    type: 'expense',
                    amount: 180,
                    date: fmtDate(3, 15),
                    category: 'vivienda',
                    subcategory: 'vivienda_seguro_hogar',
                    accountId: accConjunta.id,
                    description: 'Seguro anual Hogar multirriesgo',
                    sharedWithPartner: true,
                    partnerSharePercent: 50,
                    accountOwnershipPercent: 50,
                    timestamp: new Date(year, 2, 15).toISOString()
                });
            }

            if (m === 6) {
                txs.push({
                    type: 'expense',
                    amount: 240,
                    date: fmtDate(6, 10),
                    category: 'vivienda',
                    subcategory: 'vivienda_ibi',
                    accountId: accConjunta.id,
                    description: 'Impuesto de Bienes Inmuebles (IBI)',
                    sharedWithPartner: true,
                    partnerSharePercent: 50,
                    accountOwnershipPercent: 50,
                    timestamp: new Date(year, 5, 10).toISOString()
                });
            }

            // --- GASTOS COCHE ---
            txs.push({
                type: 'expense',
                amount: 65 + (m % 3) * 5,
                date: fmtDate(m, 10),
                category: 'coche',
                subcategory: 'coche_gasolina',
                accountId: accNomina.id,
                description: 'Repostaje Repsol gasolina 95',
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 10).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 22 + (m % 4) * 2.5,
                date: fmtDate(m, 22),
                category: 'coche',
                subcategory: 'coche_peajes',
                accountId: accNomina.id,
                description: 'Peajes AP-8 / Supersur Interbiak',
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 22).toISOString()
            });

            if (m === 4) {
                txs.push({
                    type: 'expense',
                    amount: 320,
                    date: fmtDate(4, 20),
                    category: 'coche',
                    subcategory: 'coche_seguro',
                    accountId: accNomina.id,
                    description: 'Seguro anual Coche todo riesgo con franquicia',
                    sharedWithPartner: false,
                    partnerSharePercent: null,
                    accountOwnershipPercent: 100,
                    timestamp: new Date(year, 3, 20).toISOString()
                });
            }

            if (m === 9) {
                txs.push({
                    type: 'expense',
                    amount: 145,
                    date: fmtDate(9, 14),
                    category: 'coche',
                    subcategory: 'coche_mantenimiento',
                    accountId: accNomina.id,
                    description: 'Cambio de aceite, filtros y revisión',
                    sharedWithPartner: false,
                    partnerSharePercent: null,
                    accountOwnershipPercent: 100,
                    timestamp: new Date(year, 8, 14).toISOString()
                });
            }

            // --- GASTOS VIDA (Supermercado en pareja, fibra, etc.) ---
            txs.push({
                type: 'expense',
                amount: 140 + (m % 3) * 15,
                date: fmtDate(m, 7),
                category: 'vida',
                subcategory: 'vida_supermercado',
                accountId: accConjunta.id,
                description: 'Compra quincenal Eroski',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 50,
                timestamp: new Date(year, m - 1, 7).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 165 + (m % 2) * 12,
                date: fmtDate(m, 21),
                category: 'vida',
                subcategory: 'vida_supermercado',
                accountId: accConjunta.id,
                description: 'Compra Mercadona alimentación y limpieza',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 50,
                timestamp: new Date(year, m - 1, 21).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 45,
                date: fmtDate(m, 25),
                category: 'vida',
                subcategory: 'vida_fibra_movil',
                accountId: accNomina.id,
                description: 'O2 Fibra 500Mb + 2 líneas móvil',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 25).toISOString()
            });

            // --- GASTOS OCIO ---
            txs.push({
                type: 'expense',
                amount: 32 + (m % 3) * 4,
                date: fmtDate(m, 14),
                category: 'ocio',
                subcategory: 'ocio_pintxopote',
                accountId: accNomina.id,
                description: 'Pintxopote Casco Viejo / Pozas',
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 14).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 62,
                date: fmtDate(m, 20),
                category: 'ocio',
                subcategory: 'ocio_comidas',
                accountId: accConjunta.id,
                description: 'Cena fin de semana restaurante',
                sharedWithPartner: true,
                partnerSharePercent: 50,
                accountOwnershipPercent: 50,
                timestamp: new Date(year, m - 1, 20).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 14.99,
                date: fmtDate(m, 15),
                category: 'ocio',
                subcategory: 'ocio_redflix',
                accountId: accNomina.id,
                description: 'Suscripción streaming TV',
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 15).toISOString()
            });

            txs.push({
                type: 'expense',
                amount: 35,
                date: fmtDate(m, 2),
                category: 'ocio',
                subcategory: 'ocio_deporte',
                accountId: accNomina.id,
                description: 'Cuota mensual gimnasio / rocódromo',
                sharedWithPartner: false,
                partnerSharePercent: null,
                accountOwnershipPercent: 100,
                timestamp: new Date(year, m - 1, 2).toISOString()
            });

            if (m === 8) {
                txs.push({
                    type: 'expense',
                    amount: 450,
                    date: fmtDate(8, 12),
                    category: 'ocio',
                    subcategory: 'ocio_viajes',
                    accountId: accConjunta.id,
                    description: 'Alojamiento vacaciones de verano',
                    sharedWithPartner: true,
                    partnerSharePercent: 50,
                    accountOwnershipPercent: 50,
                    timestamp: new Date(year, 7, 12).toISOString()
                });
            }

            // --- OPCIONALES (con desgravación o impacto) ---
            if (m === 5) {
                txs.push({
                    type: 'expense',
                    amount: 150,
                    date: fmtDate(5, 14),
                    category: 'opcionales',
                    subcategory: 'opcionales_regalos',
                    accountId: accNomina.id,
                    description: 'Donación benéfica anual Cruz Roja Bizkaia (deducible)',
                    sharedWithPartner: false,
                    partnerSharePercent: null,
                    accountOwnershipPercent: 100,
                    timestamp: new Date(year, 4, 14).toISOString()
                });
            }

            if (m === 6) {
                txs.push({
                    type: 'expense',
                    amount: 120,
                    date: fmtDate(6, 18),
                    category: 'opcionales',
                    subcategory: 'opcionales_suscripciones',
                    accountId: accNomina.id,
                    description: 'Cuota sindicato / colegio profesional (deducible)',
                    sharedWithPartner: false,
                    partnerSharePercent: null,
                    accountOwnershipPercent: 100,
                    timestamp: new Date(year, 5, 18).toISOString()
                });
            }

            if (m === 11) {
                txs.push({
                    type: 'expense',
                    amount: 300,
                    date: fmtDate(11, 10),
                    category: 'opcionales',
                    subcategory: 'opcionales_suscripciones',
                    accountId: accNomina.id,
                    description: 'Aportación extra voluntaria plan EPSV Baskepensiones',
                    sharedWithPartner: false,
                    partnerSharePercent: null,
                    accountOwnershipPercent: 100,
                    timestamp: new Date(year, 10, 10).toISOString()
                });
            }

            if (m === 12) {
                txs.push({
                    type: 'expense',
                    amount: 160,
                    date: fmtDate(12, 23),
                    category: 'opcionales',
                    subcategory: 'opcionales_regalos',
                    accountId: accNomina.id,
                    description: 'Regalos Navidad y Olentzero',
                    sharedWithPartner: false,
                    partnerSharePercent: null,
                    accountOwnershipPercent: 100,
                    timestamp: new Date(year, 11, 23).toISOString()
                });
            }
        }

        // Insertar todas las transacciones en IndexedDB
        for (const t of txs) {
            await db.add('transactions', t);
        }

        // 7. Cierres de mes de ejemplo (Mes 1 y Mes 2)
        await app.accountsManager.saveMonthClosing(db, year, 1, {
            [accNomina.id]: 3780.20,
            [accConjunta.id]: 1920.00,
            [accRemunerada.id]: 10027.08
        });

        await app.accountsManager.saveMonthClosing(db, year, 2, {
            [accNomina.id]: 4210.50,
            [accConjunta.id]: 1985.50,
            [accRemunerada.id]: 10054.25
        });

        // 8. Activar configuraciones clave de la app
        await db.setSetting('showNominasTab', true);
        await db.setSetting('showDeclaracionTab', true);
        await db.setSetting('accountCoherenceEnabled', true);
        await db.setSetting('partnerSharePercent', 50);
        await db.setSetting('currentYear', String(year));
        await db.setSetting(this.SETTING_KEY, true);
        await db.setSetting('demoSeedDismissed', false);

        // 9. Recargar el estado en memoria de la app
        app.currentYear = year;
        await app.loadInitialData();
        await app.refreshCurrentView();

        this.updateBannerUI(true);
        console.log('Datos ficticios cargados correctamente.');
    }

    async clearFictionalData(app) {
        const db = app.db;
        console.log('Limpiando datos ficticios...');

        await db.clear('transactions');
        await db.clear('payroll');
        await db.clear('rental');
        await db.clear('monthClosings');
        await db.clear('accounts');

        // Crear una cuenta limpia por defecto
        const defaultAccount = {
            name: 'Cuenta Principal',
            type: 'corriente',
            currency: 'EUR',
            initialBalance: 0,
            currentBalance: 0,
            isActive: true,
            bank: '',
            accountNumber: '',
            color: '#3b82f6',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        const id = await db.addAccount(defaultAccount);

        await db.setSetting('showNominasTab', false);
        await db.setSetting('showDeclaracionTab', false);
        await db.setSetting(this.SETTING_KEY, false);
        await db.setSetting('demoSeedDismissed', true);

        await app.loadInitialData();
        await app.refreshCurrentView();

        this.updateBannerUI(false);
        console.log('Datos ficticios eliminados.');
    }

    updateBannerUI(isActive) {
        const banner = document.getElementById('demoDataBanner');
        if (!banner) return;
        banner.classList.toggle('hidden', !isActive);
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    getMonthName(monthNum) {
        const names = [
            'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
        ];
        return names[monthNum - 1] || `Mes ${monthNum}`;
    }
}

// Exportar globalmente
window.DemoDataManager = DemoDataManager;

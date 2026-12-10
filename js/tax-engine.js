// TaxEngine.js - Motor fiscal Bizkaia (Gure Gida SIAC 11331 + configuración anual heredable + Remunerada)
class TaxEngineBizkaia {
    constructor() {
        this.SETTING_KEY = 'taxParamsByYear';
        this.currentYear = new Date().getFullYear();
    }

    getDefaultYearParams(year = this.currentYear) {
        const yNum = Number(year);
        const is2026OrLater = Number.isFinite(yNum) ? yNum >= 2026 : true;

        // Escala Base General Art. 75 NF:
        // - 2025 (Gure Gida SIAC ID-11331 exacto): 17.720 / 35.440 / 53.160 / 75.910 / 105.130 / 140.130 / 204.270
        // - 2026+ (deflactada): 18.251,60 / 36.503,20 / 54.754,80 / 77.450 / 107.260 / 142.960 / 208.390
        const irpfBrackets = is2026OrLater
            ? [
                { min: 0, max: 18251.60, rate: 0.23 },
                { min: 18251.60, max: 36503.20, rate: 0.28 },
                { min: 36503.20, max: 54754.80, rate: 0.35 },
                { min: 54754.80, max: 77450.00, rate: 0.40 },
                { min: 77450.00, max: 107260.00, rate: 0.45 },
                { min: 107260.00, max: 142960.00, rate: 0.46 },
                { min: 142960.00, max: 208390.00, rate: 0.47 },
                { min: 208390.00, max: null, rate: 0.49 }
            ]
            : [
                { min: 0, max: 17720.00, rate: 0.23 },
                { min: 17720.00, max: 35440.00, rate: 0.28 },
                { min: 35440.00, max: 53160.00, rate: 0.35 },
                { min: 53160.00, max: 75910.00, rate: 0.40 },
                { min: 75910.00, max: 105130.00, rate: 0.45 },
                { min: 105130.00, max: 140130.00, rate: 0.46 },
                { min: 140130.00, max: 204270.00, rate: 0.47 },
                { min: 204270.00, max: null, rate: 0.49 }
            ];

        return {
            year: yNum,
            // Modalidad de declaración y reducción conjunta (Gure Gida 2025: 4.800 €)
            tributacionConjunta: false,
            reduccionTributacionConjunta: 4800.00,
            // Escalas configurables por año
            irpfBrackets,
            savingsBrackets: [
                { min: 0, max: 2500.00, rate: 0.20 },
                { min: 2500.00, max: 10000.00, rate: 0.21 },
                { min: 10000.00, max: 15000.00, rate: 0.22 },
                { min: 15000.00, max: 30000.00, rate: 0.23 },
                { min: 30000.00, max: null, rate: 0.25 }
            ],
            // Minoración de cuota general Art. 77 (1.583 € en 2025 / 1.615 € en 2026)
            minoracionCuota: is2026OrLater ? 1615.00 : 1583.00,
            // Bonificación rendimientos del trabajo (Art. 23 NF Bizkaia)
            bonificacionTrabajoMode: 'auto', // 'auto' | 'fixed'
            bonificacionTrabajoFija: 3000.00,
            bonificacionTrabajoMinRenta: 14800.00,
            bonificacionTrabajoMaxRenta: 23000.00,
            bonificacionTrabajoMaxImporte: 8000.00,
            bonificacionTrabajoBaseImporte: 3000.00,
            // Reducción por aportación a sistemas de previsión social (EPSV empresa + trabajador)
            epsvReductionEnabled: true,
            epsvReductionMax: 5000.00,
            // Porcentajes deducción EPSV
            epsvDeductionRateUnder36: 0.25,
            epsvDeductionRateStandard: 0.20,
            // Retención ahorro por defecto (%)
            retencionAhorroPct: 19.0,
            // Datos de trabajo manuales (modo sin nóminas / prioritario)
            manualWorkEnabled: false,
            manualBaseIRPF: 0,
            manualGastosSS: 0,
            manualRetencion: 0,
            manualEpsv: 0,
            epsvExtraManual: 0,
            // Situación personal y deducciones configurables (Gure Gida Bizkaia completo)
            personal: {
                age: 32,
                descendientes: 0,
                descendientesCustodia: '100', // '100' | 'compartida' (50%)
                descendientesMenores6: 0,
                ascendientes: 0,
                viudedadOption: 'No', // 'No' | 'Si'
                viudedad: false,
                discapacidadOption: 'No', // 'No' | '33_64' | '65_plus' | 'dep_2' | 'dependencia_severa'
                discapacidad: false,
                cuidadosOption: 'No', // 'No' | 'General' | 'Acreditado'
                paralizacionOption: 'No', // 'No' | 'mujer' | 'hombre'
                paralizacionDias: 365,
                paralizacionPartoMultiple: false,
                epsvAgeBracket: 'auto', // 'auto' | 'Menor de 36 años' | 'empleo_lt3' | 'empleo_3_5' | 'empleo_5_8' | 'empleo_gte8' | 'autonomo_general' | 'autonomo_especial' | 'individual' | 'General'
                alimentosImporte: 0,
                alimentosOption: 'No', // 'No' | 'Si'
                alimentosPct: 15,
                alquilerViviendaImporte: 0,
                alquilerViviendaOption: 'No', // 'No' | 'General' | 'Joven' | 'FamiliaNumerosa'
                alquilerViviendaPct: 20,
                viviendaHabitualImporte: 0,
                viviendaHabitualOption: 'No', // 'No' | 'General' | 'Joven_FN' | 'Joven_PrimerAnio'
                viviendaHabitualPct: 18,
                cuentaViviendaImporte: 0,
                cuentaViviendaOption: 'No', // 'No' | 'Si' | 'General' | 'Joven'
                cuentaViviendaPct: 18,
                rehabilitacionAlquiladaImporte: 0,
                rehabilitacionAlquiladaPct: 18,
                eficienciaEnergeticaImporte: 0,
                eficienciaEnergeticaOption: 'No', // 'No' | 'Si'
                eficienciaEnergeticaOtroInmueble: false,
                eficienciaEnergeticaPct: 15,
                vehiculoElectricoImporte: 0,
                vehiculoElectricoOption: 'No', // 'No' | 'coche' | 'coche_achatarrado' | 'moto' | 'moto_achatarrado'
                puntoRecargaImporte: 0,
                puntoRecargaOption: 'No', // 'No' | 'Si'
                donativosImporte: 0,
                donativosOption: 'No', // 'No' | 'Si' | 'Prioritaria'
                donativosPct: 30,
                cuotaSindicatos: 0,
                cuotaSindicatosPct: 20,
                partidosPoliticosImporte: 0,
                partidosPoliticosPct: 20,
                retencionesAtribuibles: 0,
                patrimonioProtegidoImporte: 0,
                actEconSocTransFiscal: 0,
                participacionTrabajadoresImporte: 0,
                participacionTrabajadoresOption: 'general', // 'general' | 'mujeres' | 'prestamo_general' | 'prestamo_mujeres'
                inversionEmpresasImporte: 0,
                inversionEmpresasOption: 'nueva_general', // 'nueva_general' | 'nueva_mujeres' | 'innovadora_general' | 'innovadora_mujeres'
                fondosInnovacionImporte: 0,
                dobleImposicionOption: 'No', // 'No' | 'art_92_1' | 'art_92_2'
                dobleImposicionInternacional: 0,
                socCivilesIS: 0,
                deduccionesExtraordinarias: 0,
                otrasDeducciones: 0
            },
            // Cuantías, porcentajes y límites legales parametrizables por ejercicio
            deductionRates: {
                // Descendientes Art. 79 & Alimentos Art. 80
                descendienteFirst: is2026OrLater ? 682 : 668,
                descendienteSecond: is2026OrLater ? 844 : 827,
                descendienteThird: is2026OrLater ? 1421 : 1393,
                descendienteFourth: is2026OrLater ? 1680 : 1647,
                descendienteFifthPlus: is2026OrLater ? 2195 : 2151,
                descendienteMenor6Extra: is2026OrLater ? 394 : 386,
                custodiaCompartidaFactor: 0.50,
                alimentosPct: 15,
                alimentosLimitDescPct: 30,
                // Ascendientes Art. 81 (321 € en 2025)
                ascendiente: is2026OrLater ? 327 : 321,
                // Edad Art. 83 y Viudedad Art. 83 quinquies
                over65Deduction: is2026OrLater ? 393 : 385,
                over75Deduction: is2026OrLater ? 714 : 700,
                edadThresholdIndividualLow: 20000,
                edadThresholdIndividualHigh: 30000,
                edadThresholdConjunta: 35000,
                viudedadDeduction: 200,
                // Discapacidad Art. 82 (tipos A-E)
                discapacidadDeduction: is2026OrLater ? 906 : 888,
                discapacidad65Deduction: is2026OrLater ? 1294 : 1268,
                discapacidadDep2Deduction: is2026OrLater ? 1552 : 1521,
                discapacidadSeveraDeduction: is2026OrLater ? 1935 : 1897,
                // Cuidados Art. 83 bis & Paralización/Reincorporación Art. 83 ter/quater
                cuidadosDeduction: 250,
                cuidadosProfesionalDeduction: 500,
                paralizacionMujerAnual: 1500,
                paralizacionHombreAnual: 200,
                paralizacionMultipleBonusPct: 50,
                // Patrimonio protegido Art. 85 (30%, máx 3.000 €)
                patrimonioProtegidoPct: 30,
                patrimonioProtegidoMax: 3000,
                // Vivienda y alquiler Art. 86, 87, 87 bis
                alquilerGeneralPct: 20,
                alquilerGeneralMax: 1600,
                alquilerEspecialPct: 35,
                alquilerEspecialMax: 2800,
                viviendaGeneralPct: 18,
                viviendaEspecialPct: 23,
                viviendaBaseMaxAnual: 8500,
                viviendaCreditoFiscalMax: 36000,
                cuentaViviendaGeneralPct: 18,
                cuentaViviendaJovenPct: 23,
                rehabilitacionAlquiladaPct: 18,
                rehabilitacionAlquiladaMax: 3000,
                // Eficiencia energética Art. 91 quater & Movilidad Art. 91 quinquies/sexies
                eficienciaEnergeticaPct: 15,
                eficienciaEnergeticaBaseMax: 20000,
                vehiculoElectricoPct: 5,
                vehiculoElectricoAchatarradoPct: 10,
                vehiculoElectricoCocheBaseMax: 40000,
                vehiculoElectricoMotoBaseMax: 10000,
                puntoRecargaPct: 15,
                puntoRecargaBaseMax: 5000,
                // EPSV preferentes Art. 91 bis & Autónomos Art. 91 ter
                epsvEmpleoLt3Pct: 10,
                epsvEmpleo3to5Pct: 15,
                epsvEmpleo5to8Pct: 20,
                epsvEmpleoGte8Pct: 25,
                epsvAutonomoGeneralPct: 10,
                epsvAutonomoEspecialPct: 15,
                // Donativos Art. 91, Sindicatos/Partidos Art. 93
                donativosGeneralPct: 30,
                donativosPrioritariaPct: 45,
                donativosMaxBiPct: 35,
                sindicatosPct: 20,
                partidosPoliticosPct: 20,
                // Participación Art. 89, PYMES Art. 90, Fondos europeos Art. 90 bis
                participacionGeneralPct: 10,
                participacionGeneralMax: 1200,
                participacionMujeresPct: 15,
                participacionMujeresMax: 1800,
                participacionPrestamoGeneralMax: 6000,
                participacionPrestamoMujeresMax: 9000,
                pymesNuevaGeneralPct: 25,
                pymesNuevaMujeresPct: 30,
                pymesInnovadoraGeneralPct: 35,
                pymesInnovadoraMujeresPct: 40,
                pymesMaxBlPct: 20,
                fondosInnovacionPct: 15,
                fondosInnovacionMax: 750
            },
            // Cuenta Remunerada (calcula intereses brutos y retención anual para Renta)
            remunerada: {
                enabled: false,
                initialCapital: 0,
                annualInterestPct: 3.0,
                withholdingPct: 19.0,
                reinvestNet: true,
                depositsByMonth: {},
                capitalByMonth: {},
                interestPctByMonth: {},
                extraGrossByMonth: {}
            }
        };
    }

    _cloneDeep(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    _normalizeBrackets(rawBrackets) {
        if (!Array.isArray(rawBrackets) || rawBrackets.length === 0) return null;
        const normalized = rawBrackets.map((b) => ({
            min: Number(b.min) || 0,
            max: (b.max == null || b.max === '' || !Number.isFinite(Number(b.max))) ? null : Number(b.max),
            rate: Number(b.rate) || 0
        }));
        let prevMin = 0;
        normalized.forEach((b, idx) => {
            b.min = prevMin;
            if (idx === normalized.length - 1) {
                if (b.max != null && b.max <= prevMin) b.max = null;
            } else {
                if (b.max == null || b.max <= prevMin) b.max = prevMin + 10000;
            }
            prevMin = b.max != null ? b.max : prevMin;
        });
        return normalized;
    }

    _mergeYearParams(base, override = {}) {
        const legacyPersonal = {};
        if (override.age !== undefined) legacyPersonal.age = override.age === null ? 0 : override.age;
        if (override.descendants !== undefined) legacyPersonal.descendientes = override.descendants;
        if (override.descendantsUnder6 !== undefined) legacyPersonal.descendientesMenores6 = override.descendantsUnder6;
        if (override.ascendants !== undefined) legacyPersonal.ascendientes = override.ascendants;
        if (override.isWidow !== undefined) legacyPersonal.viudedad = !!override.isWidow;
        if (override.disability !== undefined) legacyPersonal.discapacidad = !!override.disability;
        if (override.deductionAlquilerViviendaHabitual !== undefined) legacyPersonal.alquilerViviendaImporte = override.deductionAlquilerViviendaHabitual;
        if (override.deductionViviendaHabitual !== undefined) legacyPersonal.viviendaHabitualImporte = override.deductionViviendaHabitual;
        if (override.deductionDonativos !== undefined) legacyPersonal.donativosImporte = override.deductionDonativos;
        if (override.deductionSindicatosColegios !== undefined) legacyPersonal.cuotaSindicatos = override.deductionSindicatosColegios;
        if (override.otrasDeduccionesCuota !== undefined) legacyPersonal.otrasDeducciones = override.otrasDeduccionesCuota;

        const srcRem = {
            ...(override.remunerada || {}),
            ...(override.cuentaRemunerada || {})
        };
        const mergedRemunerada = {
            ...base.remunerada,
            ...srcRem,
            depositsByMonth: { ...(srcRem.depositsByMonth || {}) },
            capitalByMonth: { ...(srcRem.capitalByMonth || {}) },
            interestPctByMonth: { ...(srcRem.interestPctByMonth || {}) },
            extraGrossByMonth: { ...(srcRem.extraGrossByMonth || {}) }
        };

        const mergedPersonal = { ...base.personal, ...legacyPersonal, ...(override.personal || {}) };
        if (!override.personal?.viudedadOption && mergedPersonal.viudedad) {
            mergedPersonal.viudedadOption = 'Si';
        }
        if (!override.personal?.discapacidadOption && mergedPersonal.discapacidad) {
            mergedPersonal.discapacidadOption = typeof mergedPersonal.discapacidad === 'string' && mergedPersonal.discapacidad !== 'Si'
                ? mergedPersonal.discapacidad
                : '33_64';
        }
        if (!override.personal?.alquilerViviendaOption && (Number(mergedPersonal.alquilerViviendaImporte) || 0) > 0) {
            mergedPersonal.alquilerViviendaOption = 'General';
        }
        if (!override.personal?.viviendaHabitualOption && (Number(mergedPersonal.viviendaHabitualImporte) || 0) > 0) {
            mergedPersonal.viviendaHabitualOption = 'General';
        }
        if (!override.personal?.cuentaViviendaOption && (Number(mergedPersonal.cuentaViviendaImporte) || 0) > 0) {
            mergedPersonal.cuentaViviendaOption = 'Si';
        }
        if (!override.personal?.alimentosOption && (Number(mergedPersonal.alimentosImporte) || 0) > 0) {
            mergedPersonal.alimentosOption = 'Si';
        }
        if (!override.personal?.eficienciaEnergeticaOption && (Number(mergedPersonal.eficienciaEnergeticaImporte) || 0) > 0) {
            mergedPersonal.eficienciaEnergeticaOption = 'Si';
        }
        if (!override.personal?.donativosOption && (Number(mergedPersonal.donativosImporte) || 0) > 0) {
            mergedPersonal.donativosOption = 'Si';
        }
        if (!override.personal?.dobleImposicionOption && (Number(mergedPersonal.dobleImposicionInternacional) || 0) > 0) {
            mergedPersonal.dobleImposicionOption = 'art_92_1';
        }

        const merged = {
            ...base,
            ...override,
            personal: mergedPersonal,
            deductionRates: { ...base.deductionRates, ...(override.deductionRates || {}) },
            remunerada: mergedRemunerada,
            cuentaRemunerada: mergedRemunerada
        };
        if (override.epsvDeductionRateUnder36 == null && override.epsvDeductionPercentUnder36 != null) {
            merged.epsvDeductionRateUnder36 = Number(override.epsvDeductionPercentUnder36) / 100;
        }
        if (override.epsvDeductionRateStandard == null && override.epsvDeductionPercentStandard != null) {
            merged.epsvDeductionRateStandard = Number(override.epsvDeductionPercentStandard) / 100;
        }
        const normIrpf = this._normalizeBrackets(override.irpfBrackets);
        if (normIrpf) merged.irpfBrackets = normIrpf;
        const normSav = this._normalizeBrackets(override.savingsBrackets);
        if (normSav) merged.savingsBrackets = normSav;
        return merged;
    }

    /**
     * Obtiene los parámetros fiscales de un año. Si no existen guardados para ese año,
     * hereda automáticamente los del año anterior más reciente guardado.
     */
    async getYearParamsResolution(db, year) {
        const yNum = Number(year);
        const row = db ? await db.getSetting(this.SETTING_KEY) : null;
        const byYear = (row?.value && typeof row.value === 'object') ? row.value : {};

        if (byYear[String(yNum)]) {
            return {
                year: yNum,
                params: this._mergeYearParams(this.getDefaultYearParams(yNum), byYear[String(yNum)]),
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
                params: {
                    ...this._mergeYearParams(this.getDefaultYearParams(yNum), byYear[String(priorYear)]),
                    year: yNum
                },
                inheritedFromYear: priorYear,
                isDefault: false
            };
        }

        return {
            year: yNum,
            params: this.getDefaultYearParams(yNum),
            inheritedFromYear: null,
            isDefault: true
        };
    }

    async getYearParams(db, year) {
        const res = await this.getYearParamsResolution(db, year);
        return res.params;
    }

    async saveYearParams(db, year, params) {
        const yNum = Number(year);
        const row = await db.getSetting(this.SETTING_KEY);
        const byYear = (row?.value && typeof row.value === 'object') ? { ...row.value } : {};
        const clean = this._mergeYearParams(this.getDefaultYearParams(yNum), params || {});
        clean.year = yNum;
        byYear[String(yNum)] = clean;
        await db.setSetting(this.SETTING_KEY, byYear);
        return clean;
    }

    async resetYearParams(db, year) {
        const yNum = Number(year);
        const row = await db.getSetting(this.SETTING_KEY);
        const byYear = (row?.value && typeof row.value === 'object') ? { ...row.value } : {};
        delete byYear[String(yNum)];
        await db.setSetting(this.SETTING_KEY, byYear);
        return this.getYearParamsResolution(db, yNum);
    }

    /** Calcula la serie de 12 meses de Cuenta Remunerada con capital y TAE variables por mes */
    calculateRemuneradaAnnual(remuneradaCfg = {}) {
        const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
        const n = (v, fb = 0) => {
            const p = parseFloat(v);
            return Number.isFinite(p) ? p : fb;
        };
        const enabled = !!remuneradaCfg.enabled;
        const initialCapital = Math.max(0, n(remuneradaCfg.initialCapital, 0));
        const annualInterestPct = Math.max(0, n(remuneradaCfg.annualInterestPct, 3));
        const withholdingPct = Math.min(100, Math.max(0, n(remuneradaCfg.withholdingPct, 19)));
        const reinvestNet = remuneradaCfg.reinvestNet !== false;
        const depositsMap = remuneradaCfg.depositsByMonth || {};
        const capitalMap = remuneradaCfg.capitalByMonth || {};
        const interestMap = remuneradaCfg.interestPctByMonth || {};
        const extraMap = remuneradaCfg.extraGrossByMonth || {};

        let cap = initialCapital;
        let currentRatePct = annualInterestPct;
        let sumBruto = 0;
        let sumRet = 0;
        let sumDeposits = 0;
        const monthly = [];

        for (let m = 1; m <= 12; m++) {
            const key = String(m);
            const deposit = n(depositsMap[key], 0);
            const hasCapOverride = capitalMap[key] !== undefined && capitalMap[key] !== null && capitalMap[key] !== '';
            if (hasCapOverride) {
                cap = Math.max(0, n(capitalMap[key], cap) + deposit);
            } else {
                cap = Math.max(0, cap + deposit);
            }

            const hasRateOverride = interestMap[key] !== undefined && interestMap[key] !== null && interestMap[key] !== '';
            if (hasRateOverride) {
                currentRatePct = Math.max(0, n(interestMap[key], currentRatePct));
            }
            const ratePct = currentRatePct;

            const extra = n(extraMap[key], 0);
            const baseBruto = enabled ? (cap * (ratePct / 100)) / 12 : 0;
            const bruto = enabled ? (baseBruto + extra) : 0;
            const retencion = bruto * (withholdingPct / 100);
            const neto = bruto - retencion;

            monthly.push({
                month: m,
                capitalInicio: r2(cap),
                aportacion: r2(deposit),
                interesPct: Math.round(ratePct * 1000) / 1000,
                extraBruto: r2(extra),
                rendimientoBruto: r2(bruto),
                retencion: r2(retencion),
                rendimientoNeto: r2(neto)
            });

            sumBruto += bruto;
            sumRet += retencion;
            sumDeposits += deposit;
            if (reinvestNet && enabled) {
                cap += neto;
            }
        }

        return {
            enabled,
            initialCapital: r2(initialCapital),
            annualInterestPct,
            withholdingPct,
            reinvestNet,
            monthly,
            totalDeposits: r2(sumDeposits),
            totalBruto: r2(sumBruto),
            totalRetencion: r2(sumRet),
            totalNeto: r2(sumBruto - sumRet),
            finalCapital: r2(cap)
        };
    }

    calculateBonificacionTrabajo(rendimientoNetoPrevio, params) {
        if (rendimientoNetoPrevio <= 0) return 0;
        if (params.bonificacionTrabajoMode === 'fixed') {
            return Math.min(rendimientoNetoPrevio, Math.max(0, Number(params.bonificacionTrabajoFija) || 0));
        }
        const minR = Number(params.bonificacionTrabajoMinRenta) || 14800;
        const maxR = Number(params.bonificacionTrabajoMaxRenta) || 23000;
        const maxB = Number(params.bonificacionTrabajoMaxImporte) || 8000;
        const baseB = Number(params.bonificacionTrabajoBaseImporte) || 3000;

        let boni = baseB;
        if (rendimientoNetoPrevio <= minR) {
            boni = maxB;
        } else if (rendimientoNetoPrevio < maxR && maxR > minR) {
            boni = maxB - ((rendimientoNetoPrevio - minR) / (maxR - minR)) * (maxB - baseB);
        } else {
            boni = baseB;
        }
        return Math.min(rendimientoNetoPrevio, Math.max(0, boni));
    }

    _calculateScale(base, brackets) {
        if (base <= 0 || !Array.isArray(brackets)) {
            return { total: 0, breakdown: [] };
        }
        let remaining = base;
        let total = 0;
        const breakdown = [];

        for (const bracket of brackets) {
            if (remaining <= 0) break;
            const min = Number(bracket.min) || 0;
            const max = (bracket.max == null || !Number.isFinite(Number(bracket.max))) ? Infinity : Number(bracket.max);
            const width = max === Infinity ? Infinity : Math.max(0, max - min);
            const taxable = Math.min(remaining, width);
            const tax = taxable * (Number(bracket.rate) || 0);
            breakdown.push({
                min,
                max: max === Infinity ? null : max,
                rate: Number(bracket.rate) || 0,
                taxable: Math.round((taxable + Number.EPSILON) * 100) / 100,
                tax: Math.round((tax + Number.EPSILON) * 100) / 100
            });
            total += tax;
            remaining -= taxable;
        }

        return { total, breakdown };
    }

    calculateIRPF(baseGeneral, yearOrParams = this.currentYear) {
        const params = typeof yearOrParams === 'object'
            ? yearOrParams
            : this.getDefaultYearParams(yearOrParams);
        return this._calculateScale(Math.max(0, baseGeneral), params.irpfBrackets).total;
    }

    calculateSavingsIRPF(baseAhorro, yearOrParams = this.currentYear) {
        const params = typeof yearOrParams === 'object'
            ? yearOrParams
            : this.getDefaultYearParams(yearOrParams);
        return this._calculateScale(Math.max(0, baseAhorro), params.savingsBrackets).total;
    }

    calculateMarginalRate(base, yearOrParams = this.currentYear) {
        const params = typeof yearOrParams === 'object'
            ? yearOrParams
            : this.getDefaultYearParams(yearOrParams);
        const brackets = params.irpfBrackets || [];
        if (brackets.length === 0) return 0;
        for (const b of brackets) {
            const max = b.max == null ? Infinity : Number(b.max);
            if (base <= max) return (Number(b.rate) || 0) * 100;
        }
        return (Number(brackets[brackets.length - 1].rate) || 0) * 100;
    }

    _applyBaseImponibleTaper(fullAmount, baseImponibleTotal, dr = {}, isConjunta = false) {
        const amt = Math.max(0, Number(fullAmount) || 0);
        if (amt <= 0) return 0;
        const bi = Math.max(0, Number(baseImponibleTotal) || 0);
        if (isConjunta) {
            const maxConj = Number(dr.edadThresholdConjunta ?? 35000);
            return bi <= maxConj ? amt : 0;
        }
        const low = Number(dr.edadThresholdIndividualLow ?? 20000);
        const high = Number(dr.edadThresholdIndividualHigh ?? 30000);
        if (bi <= low) return amt;
        if (bi >= high || high <= low) return 0;
        return amt * ((high - bi) / (high - low));
    }

    calculateDeductions(incomeData, expensesData, params, baseContext = {}) {
        const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
        const p = params.personal || {};
        const dr = params.deductionRates || {};
        const isConjunta = !!params.tributacionConjunta;
        const age = Number(p.age) || 0;
        const epsvProfile = p.epsvAgeBracket || 'auto';
        const isUnder36 = epsvProfile === 'Menor de 36 años' || epsvProfile === 'autonomo_especial'
            ? true
            : (epsvProfile === 'General' ? false : (age > 0 && age < 36));

        // Art. 83 / 99.2.d: si la BI General es negativa, se considera 0 para límites de BI (BIG + BIA)
        const biGenForLimit = Math.max(0, Number(baseContext.baseImponibleGeneral ?? 0) || 0);
        const biAhoForLimit = Math.max(0, Number(baseContext.baseImponibleAhorro ?? 0) || 0);
        const biTotalForLimits = baseContext.baseImponibleTotal != null
            ? Math.max(0, Number(baseContext.baseImponibleTotal) || 0)
            : (biGenForLimit + biAhoForLimit);
        const blTotalForLimits = baseContext.baseLiquidableTotal != null
            ? Math.max(0, Number(baseContext.baseLiquidableTotal) || 0)
            : ((Math.max(0, Number(baseContext.baseLiquidableGeneral) || 0)) + (Math.max(0, Number(baseContext.baseLiquidableAhorro) || 0)));

        const warnings = {};
        const incompatibilities = [];

        const deductions = {
            epsv: 0,
            descendientes: 0,
            descendientesMenores6: 0,
            ascendientes: 0,
            edad: 0,
            viudedad: 0,
            discapacidad: 0,
            cuidados: 0,
            paralizacionLaboral: 0,
            alimentos: 0,
            viviendaHabitual: 0,
            alquilerVivienda: 0,
            cuentaVivienda: 0,
            rehabilitacionAlquilada: 0,
            eficienciaEnergetica: 0,
            vehiculoElectrico: 0,
            puntoRecarga: 0,
            donativos: 0,
            sindicatos: 0,
            partidosPoliticos: 0,
            patrimonioProtegido: 0,
            actEconSocTransFiscal: 0,
            participacionTrabajadores: 0,
            inversionEmpresas: 0,
            fondosInnovacion: 0,
            dobleImposicion: 0,
            socCivilesIS: 0,
            extraordinarias: 0,
            otras: 0
        };

        // 1. Aportación trabajador a sistemas de previsión social (EPSV empleo preferente Art. 91 bis / Autónomos Art. 91 ter)
        const rawEpsvWorker = Math.max(0, Number(incomeData.epsvTrabajador ?? incomeData.epsv) || 0)
            + Math.max(0, Number(incomeData.epsvExtra) || 0);
        // Base de deducción: aportaciones que hayan reducido la base imponible
        const maxReducible = baseContext.maxEpsvWorkerDeductible != null
            ? Math.max(0, Number(baseContext.maxEpsvWorkerDeductible) || 0)
            : rawEpsvWorker;
        const epsvWorker = Math.min(rawEpsvWorker, maxReducible);

        let epsvRate = 0;
        if (epsvProfile === 'individual') {
            epsvRate = 0;
            if (rawEpsvWorker > 0) {
                warnings.epsv = 'EPSV individual/personal no deduce en cuota (Art. 91 bis)';
            }
        } else if (epsvProfile === 'empleo_lt3') {
            epsvRate = (Number(dr.epsvEmpleoLt3Pct ?? 10) || 10) / 100;
        } else if (epsvProfile === 'empleo_3_5') {
            epsvRate = (Number(dr.epsvEmpleo3to5Pct ?? 15) || 15) / 100;
        } else if (epsvProfile === 'empleo_5_8') {
            epsvRate = (Number(dr.epsvEmpleo5to8Pct ?? 20) || 20) / 100;
        } else if (epsvProfile === 'empleo_gte8') {
            epsvRate = (Number(dr.epsvEmpleoGte8Pct ?? 25) || 25) / 100;
        } else if (epsvProfile === 'autonomo_general') {
            epsvRate = (Number(dr.epsvAutonomoGeneralPct ?? 10) || 10) / 100;
        } else if (epsvProfile === 'autonomo_especial') {
            epsvRate = (Number(dr.epsvAutonomoEspecialPct ?? 15) || 15) / 100;
        } else {
            epsvRate = isUnder36
                ? (Number(params.epsvDeductionRateUnder36) || 0.25)
                : (Number(params.epsvDeductionRateStandard) || 0.20);
        }

        if (epsvWorker > 0 && epsvRate > 0) {
            deductions.epsv = r2(epsvWorker * epsvRate);
        }
        if (rawEpsvWorker > maxReducible && epsvRate > 0) {
            warnings.epsv = `Base limitada a ${r2(maxReducible).toLocaleString('es-ES')} € que redujeron BI`;
        }

        // 2. Descendientes Art. 79 (con opción custodia compartida 50%) y menores 6 años
        const desc = Math.max(0, parseInt(p.descendientes, 10) || 0);
        const custodyFactor = (p.descendientesCustodia === 'compartida' || p.descendientesCustodia === '50')
            ? Math.min(1, Math.max(0, Number(dr.custodiaCompartidaFactor ?? 0.5) || 0.5))
            : 1;
        let descSumFull = 0;
        for (let i = 1; i <= desc; i++) {
            if (i === 1) descSumFull += Number(dr.descendienteFirst) || 0;
            else if (i === 2) descSumFull += Number(dr.descendienteSecond) || 0;
            else if (i === 3) descSumFull += Number(dr.descendienteThird) || 0;
            else if (i === 4) descSumFull += Number(dr.descendienteFourth) || 0;
            else descSumFull += Number(dr.descendienteFifthPlus) || 0;
        }
        deductions.descendientes = r2(descSumFull * custodyFactor);

        const descM6 = Math.min(desc, Math.max(0, parseInt(p.descendientesMenores6, 10) || 0));
        deductions.descendientesMenores6 = r2(descM6 * (Number(dr.descendienteMenor6Extra) || 0) * custodyFactor);

        // 3. Ascendientes Art. 81, Edad Art. 83 (individual <=20k/30k, conjunta <=35k), Viudedad Art. 83 quinquies
        const asc = Math.max(0, parseInt(p.ascendientes, 10) || 0);
        deductions.ascendientes = r2(asc * (Number(dr.ascendiente) || 0));

        if (age >= 75) {
            deductions.edad = r2(this._applyBaseImponibleTaper(Number(dr.over75Deduction) || 700, biTotalForLimits, dr, isConjunta));
            if (deductions.edad === 0 && biTotalForLimits > 0) {
                warnings.edad = isConjunta
                    ? `Supera límite conjunta (${Number(dr.edadThresholdConjunta ?? 35000).toLocaleString('es-ES')} € BI)`
                    : `Supera límite individual (${Number(dr.edadThresholdIndividualHigh ?? 30000).toLocaleString('es-ES')} € BI)`;
            }
        } else if (age >= 65) {
            deductions.edad = r2(this._applyBaseImponibleTaper(Number(dr.over65Deduction) || 385, biTotalForLimits, dr, isConjunta));
            if (deductions.edad === 0 && biTotalForLimits > 0) {
                warnings.edad = isConjunta
                    ? `Supera límite conjunta (${Number(dr.edadThresholdConjunta ?? 35000).toLocaleString('es-ES')} € BI)`
                    : `Supera límite individual (${Number(dr.edadThresholdIndividualHigh ?? 30000).toLocaleString('es-ES')} € BI)`;
            }
        }

        // Viudedad Art. 83 quinquies (límite 20k..30k siempre individual, e INCOMPATIBLE con deducción por edad)
        const viudedadOpt = p.viudedadOption || (p.viudedad ? 'Si' : 'No');
        if (viudedadOpt === 'Si') {
            const rawViud = r2(this._applyBaseImponibleTaper(Number(dr.viudedadDeduction) || 200, biTotalForLimits, dr, false));
            if (deductions.edad > 0) {
                deductions.viudedad = 0;
                warnings.viudedad = 'Incompatible con deducción por edad (Art. 83 quinquies)';
                incompatibilities.push({
                    field: 'viudedad',
                    reason: 'Viudedad (Art. 83 quinquies) es incompatible con la deducción por edad (+65 / +75 años).'
                });
            } else {
                deductions.viudedad = rawViud;
                if (rawViud === 0 && biTotalForLimits > (Number(dr.edadThresholdIndividualHigh ?? 30000))) {
                    warnings.viudedad = 'Supera límite de 30.000 € de Base Imponible';
                }
            }
        }

        // 4. Discapacidad / Dependencia Art. 82 (tipos A-E)
        const discOpt = p.discapacidadOption || (p.discapacidad ? '33_64' : 'No');
        if (discOpt === '33_64' || discOpt === 'Si') {
            deductions.discapacidad = r2(Number(dr.discapacidadDeduction) || 888);
        } else if (discOpt === '65_plus') {
            deductions.discapacidad = r2(Number(dr.discapacidad65Deduction) || 1268);
        } else if (discOpt === 'dep_2') {
            deductions.discapacidad = r2(Number(dr.discapacidadDep2Deduction) || 1521);
        } else if (discOpt === 'dependencia_severa') {
            deductions.discapacidad = r2(Number(dr.discapacidadSeveraDeduction) || 1897);
        }

        // 5. Cuidados y conciliación familiar Art. 83 bis
        const cuidOpt = p.cuidadosOption || 'No';
        if (cuidOpt === 'Acreditado') {
            deductions.cuidados = r2(Number(dr.cuidadosProfesionalDeduction) || 500);
        } else if (cuidOpt === 'General' || cuidOpt === 'Si') {
            deductions.cuidados = r2(Number(dr.cuidadosDeduction) || 250);
        }

        // 5b. Paralización laboral o reincorporación Art. 83 ter y 83 quater
        const paralOpt = p.paralizacionOption || 'No';
        if (paralOpt === 'mujer' || paralOpt === 'hombre') {
            const dias = Math.min(365, Math.max(0, Number(p.paralizacionDias ?? 365) || 0));
            const baseAnual = paralOpt === 'mujer'
                ? (Number(dr.paralizacionMujerAnual) || 1500)
                : (Number(dr.paralizacionHombreAnual) || 200);
            const multFactor = p.paralizacionPartoMultiple
                ? (1 + (Math.max(0, Number(dr.paralizacionMultipleBonusPct ?? 50)) / 100))
                : 1;
            deductions.paralizacionLaboral = r2(baseAnual * multFactor * (dias / 365));
        }

        // 6. Anualidades por alimentos Art. 80 (15%, tope 30% deducción por descendientes)
        const alimImp = Math.max(0, Number(p.alimentosImporte) || 0);
        if ((p.alimentosOption || 'No') === 'Si' && alimImp > 0) {
            const alimPct = Math.max(0, Number(dr.alimentosPct ?? p.alimentosPct ?? 15)) / 100;
            const rawAlim = alimImp * alimPct;
            const limDescPct = Math.max(0, Number(dr.alimentosLimitDescPct ?? 30)) / 100;
            const descDeductionRef = desc > 0
                ? deductions.descendientes
                : (Number(dr.descendienteFirst) || 668);
            const cap = descDeductionRef * limDescPct;
            deductions.alimentos = r2(Math.min(rawAlim, cap));
            if (rawAlim > cap) {
                warnings.alimentos = desc > 0
                    ? `Limitada al ${Math.round(limDescPct * 100)}% de deducción por descendientes (${r2(cap).toLocaleString('es-ES')} €)`
                    : `Sin descendientes a cargo: tope ${Math.round(limDescPct * 100)}% s/ 1er descendiente (${r2(cap).toLocaleString('es-ES')} €)`;
            }
        }

        // 7. Alquiler vivienda habitual Art. 86 (20% máx 1.600€ / 35% máx 2.800€)
        const alqImp = Math.max(0, Number(p.alquilerViviendaImporte || expensesData.alquilerViviendaHabitual) || 0);
        const alqOpt = p.alquilerViviendaOption || 'No';
        if (alqOpt !== 'No' && alqImp > 0) {
            let alqPct = (Number(dr.alquilerGeneralPct ?? p.alquilerViviendaPct ?? 20)) / 100;
            let alqMax = Number(dr.alquilerGeneralMax ?? 1600);
            if (alqOpt === 'Joven' || alqOpt === 'FamiliaNumerosa') {
                alqPct = (Number(dr.alquilerEspecialPct ?? 35)) / 100;
                alqMax = Number(dr.alquilerEspecialMax ?? 2800);
            }
            const rawAlq = alqImp * alqPct;
            deductions.alquilerVivienda = r2(Math.min(alqMax, rawAlq));
            if (rawAlq > alqMax) {
                warnings.alquilerVivienda = `Límite anual ${alqMax.toLocaleString('es-ES')} €`;
            }
        }

        // 8. Inversión en vivienda habitual Art. 87 / Cuenta vivienda / Rehabilitación Art. 87 bis
        const vivImp = Math.max(0, Number(p.viviendaHabitualImporte || expensesData.viviendaHabitual || expensesData.vivienda) || 0);
        const vivOpt = p.viviendaHabitualOption || 'No';
        const vivBaseMax = Number(dr.viviendaBaseMaxAnual ?? 8500);
        if (vivOpt !== 'No' && vivImp > 0) {
            const isEnhancedViv = vivOpt === 'Joven_FN' || vivOpt === 'Joven_PrimerAnio';
            const vivPct = isEnhancedViv
                ? ((Number(dr.viviendaEspecialPct ?? 23)) / 100)
                : ((Number(dr.viviendaGeneralPct ?? p.viviendaHabitualPct ?? 18)) / 100);
            const vivBase = vivOpt === 'Joven_PrimerAnio' ? vivImp : Math.min(vivBaseMax, vivImp);
            deductions.viviendaHabitual = r2(vivBase * vivPct);
            if (vivOpt !== 'Joven_PrimerAnio' && vivImp > vivBaseMax) {
                warnings.viviendaHabitual = `Base limitada a ${vivBaseMax.toLocaleString('es-ES')} € anuales (crédito fiscal ${Number(dr.viviendaCreditoFiscalMax ?? 36000).toLocaleString('es-ES')} €)`;
            }
        }

        const ctaVivImp = Math.max(0, Number(p.cuentaViviendaImporte) || 0);
        const ctaVivOpt = p.cuentaViviendaOption || 'No';
        if (ctaVivOpt !== 'No' && ctaVivImp > 0) {
            const ctaVivPct = ctaVivOpt === 'Joven'
                ? ((Number(dr.cuentaViviendaJovenPct ?? 23)) / 100)
                : ((Number(dr.cuentaViviendaGeneralPct ?? p.cuentaViviendaPct ?? 18)) / 100);
            const ctaBase = Math.min(vivBaseMax, ctaVivImp);
            deductions.cuentaVivienda = r2(ctaBase * ctaVivPct);
            if (ctaVivImp > vivBaseMax) {
                warnings.cuentaVivienda = `Base limitada a ${vivBaseMax.toLocaleString('es-ES')} € anuales`;
            }
        }

        const rehabImp = Math.max(0, Number(p.rehabilitacionAlquiladaImporte) || 0);
        if (rehabImp > 0) {
            const rehabPct = Math.max(0, Number(dr.rehabilitacionAlquiladaPct ?? p.rehabilitacionAlquiladaPct ?? 18)) / 100;
            const rehabMax = Number(dr.rehabilitacionAlquiladaMax ?? 3000);
            const rawRehab = rehabImp * rehabPct;
            deductions.rehabilitacionAlquilada = r2(Math.min(rehabMax, rawRehab));
            if (rawRehab > rehabMax) {
                warnings.rehabilitacionAlquilada = `Límite anual ${rehabMax.toLocaleString('es-ES')} €`;
            }
        }

        // 8b. Eficiencia energética Art. 91 quater (15% hasta 20.000€ base, INCOMPATIBLE con vivienda Art. 87 / 87 bis)
        const eficImp = Math.max(0, Number(p.eficienciaEnergeticaImporte) || 0);
        if ((p.eficienciaEnergeticaOption || 'No') === 'Si' && eficImp > 0) {
            const hasViviendaConflict = (deductions.viviendaHabitual > 0 || deductions.rehabilitacionAlquilada > 0)
                && !p.eficienciaEnergeticaOtroInmueble;
            if (hasViviendaConflict) {
                deductions.eficienciaEnergetica = 0;
                warnings.eficienciaEnergetica = 'Incompatible con deducción vivienda (Art. 87 / 87 bis)';
                incompatibilities.push({
                    field: 'eficienciaEnergetica',
                    reason: 'Eficiencia energética (Art. 91 quater) es incompatible con deducción por vivienda habitual o rehabilitación en el mismo inmueble.'
                });
            } else {
                const eficPct = Math.max(0, Number(dr.eficienciaEnergeticaPct ?? p.eficienciaEnergeticaPct ?? 15)) / 100;
                const eficBaseMax = Number(dr.eficienciaEnergeticaBaseMax ?? 20000);
                const eficBase = Math.min(eficBaseMax, eficImp);
                deductions.eficienciaEnergetica = r2(eficBase * eficPct);
                if (eficImp > eficBaseMax) {
                    warnings.eficienciaEnergetica = `Base limitada a ${eficBaseMax.toLocaleString('es-ES')} € anuales`;
                }
            }
        }

        // 8c. Vehículos eléctricos Art. 91 quinquies (5% / 10% con achatarramiento, máx 40.000€ coche / 10.000€ moto)
        const vehImp = Math.max(0, Number(p.vehiculoElectricoImporte) || 0);
        const vehOpt = p.vehiculoElectricoOption || 'No';
        if (vehOpt !== 'No' && vehImp > 0) {
            const isMoto = vehOpt === 'moto' || vehOpt === 'moto_achatarrado';
            const hasScrap = vehOpt === 'coche_achatarrado' || vehOpt === 'moto_achatarrado';
            const baseMax = isMoto
                ? Number(dr.vehiculoElectricoMotoBaseMax ?? 10000)
                : Number(dr.vehiculoElectricoCocheBaseMax ?? 40000);
            const pct = (hasScrap
                ? Number(dr.vehiculoElectricoAchatarradoPct ?? 10)
                : Number(dr.vehiculoElectricoPct ?? 5)) / 100;
            const vehBase = Math.min(baseMax, vehImp);
            deductions.vehiculoElectrico = r2(vehBase * pct);
            if (vehImp > baseMax) {
                warnings.vehiculoElectrico = `Base limitada a ${baseMax.toLocaleString('es-ES')} € (${isMoto ? 'moto' : 'coche'})`;
            }
        }

        // 8d. Puntos de recarga Art. 91 sexies (15% sobre base máxima 5.000€ = máx 750€)
        const recImp = Math.max(0, Number(p.puntoRecargaImporte) || 0);
        if ((p.puntoRecargaOption || 'No') === 'Si' && recImp > 0) {
            const recPct = Math.max(0, Number(dr.puntoRecargaPct ?? 15)) / 100;
            const recBaseMax = Number(dr.puntoRecargaBaseMax ?? 5000);
            const recBase = Math.min(recBaseMax, recImp);
            deductions.puntoRecarga = r2(recBase * recPct);
            if (recImp > recBaseMax) {
                warnings.puntoRecarga = `Base limitada a ${recBaseMax.toLocaleString('es-ES')} €`;
            }
        }

        // 9. Donativos Art. 91 y DA 20ª (30% general / 45% prioritarias, límite 35% Base Imponible Total)
        const donImp = Math.max(0, Number(p.donativosImporte || expensesData.donativos || expensesData.donaciones) || 0);
        const donOpt = p.donativosOption || 'No';
        if (donOpt !== 'No' && donImp > 0) {
            const donPct = donOpt === 'Prioritaria'
                ? (Number(dr.donativosPrioritariaPct ?? 45) / 100)
                : (Number(dr.donativosGeneralPct ?? p.donativosPct ?? 30) / 100);
            const rawDon = donImp * donPct;
            const donCapPct = Math.max(0, Number(dr.donativosMaxBiPct ?? 35)) / 100;
            const donCap = biTotalForLimits * donCapPct;
            deductions.donativos = r2(Math.min(rawDon, donCap));
            if (rawDon > donCap) {
                warnings.donativos = `Tope ${Math.round(donCapPct * 100)}% s/ Base Imponible (${r2(donCap).toLocaleString('es-ES')} €)`;
            }
        }

        const sinImp = Math.max(0, Number(p.cuotaSindicatos || expensesData.sindicatosColegios) || 0);
        const sinPct = Math.max(0, Number(dr.sindicatosPct ?? p.cuotaSindicatosPct ?? 20)) / 100;
        deductions.sindicatos = r2(sinImp * sinPct);

        const partImp = Math.max(0, Number(p.partidosPoliticosImporte) || 0);
        const partPct = Math.max(0, Number(dr.partidosPoliticosPct ?? p.partidosPoliticosPct ?? 20)) / 100;
        deductions.partidosPoliticos = r2(partImp * partPct);

        // Patrimonio protegido Art. 85: 30% límite anual máximo 3.000 €
        const patImp = Math.max(0, Number(p.patrimonioProtegidoImporte) || 0);
        if (patImp > 0) {
            const patPct = Math.max(0, Number(dr.patrimonioProtegidoPct ?? 30)) / 100;
            const patMax = Number(dr.patrimonioProtegidoMax ?? 3000);
            const rawPat = patImp * patPct;
            deductions.patrimonioProtegido = r2(Math.min(patMax, rawPat));
            if (rawPat > patMax) {
                warnings.patrimonioProtegido = `Límite anual ${patMax.toLocaleString('es-ES')} €`;
            }
        }

        deductions.actEconSocTransFiscal = r2(Math.max(0, Number(p.actEconSocTransFiscal) || 0));

        // Art. 89 Bizkaia: Participación de trabajadores en la empresa
        const partTrabImp = Math.max(0, Number(p.participacionTrabajadoresImporte) || 0);
        if (partTrabImp > 0) {
            const partOpt = p.participacionTrabajadoresOption || 'general';
            const isWomen = partOpt === 'mujeres' || partOpt === 'prestamo_mujeres';
            const isLoan = partOpt === 'prestamo_general' || partOpt === 'prestamo_mujeres';
            const pct = (isWomen
                ? Number(dr.participacionMujeresPct ?? 15)
                : Number(dr.participacionGeneralPct ?? 10)) / 100;
            const max = isLoan
                ? (isWomen ? Number(dr.participacionPrestamoMujeresMax ?? 9000) : Number(dr.participacionPrestamoGeneralMax ?? 6000))
                : (isWomen ? Number(dr.participacionMujeresMax ?? 1800) : Number(dr.participacionGeneralMax ?? 1200));
            const rawPartTrab = partTrabImp * pct;
            deductions.participacionTrabajadores = r2(Math.min(max, rawPartTrab));
            if (rawPartTrab > max) {
                warnings.participacionTrabajadores = `Límite anual ${max.toLocaleString('es-ES')} €`;
            }
        }

        // Art. 90 Bizkaia: Inversión en microempresas y PYMES (25%/30%/35%/40%, límite 20% Base Liquidable Total)
        const invEmpImp = Math.max(0, Number(p.inversionEmpresasImporte) || 0);
        if (invEmpImp > 0) {
            const invOpt = p.inversionEmpresasOption || 'nueva_general';
            let pct = Number(dr.pymesNuevaGeneralPct ?? 25) / 100;
            if (invOpt === 'nueva_mujeres') pct = Number(dr.pymesNuevaMujeresPct ?? 30) / 100;
            else if (invOpt === 'innovadora_general') pct = Number(dr.pymesInnovadoraGeneralPct ?? 35) / 100;
            else if (invOpt === 'innovadora_mujeres') pct = Number(dr.pymesInnovadoraMujeresPct ?? 40) / 100;
            const rawInv = invEmpImp * pct;
            const blCapPct = Math.max(0, Number(dr.pymesMaxBlPct ?? 20)) / 100;
            const blCap = blTotalForLimits * blCapPct;
            deductions.inversionEmpresas = r2(Math.min(rawInv, blCap));
            if (rawInv > blCap) {
                warnings.inversionEmpresas = `Tope ${Math.round(blCapPct * 100)}% s/ Base Liquidable (${r2(blCap).toLocaleString('es-ES')} €)`;
            }
        }

        // Art. 90 bis: Fondos europeos innovación (15%, máx 750 €)
        const fondosImp = Math.max(0, Number(p.fondosInnovacionImporte) || 0);
        if (fondosImp > 0) {
            const fPct = Math.max(0, Number(dr.fondosInnovacionPct ?? 15)) / 100;
            const fMax = Number(dr.fondosInnovacionMax ?? 750);
            const rawFondos = fondosImp * fPct;
            deductions.fondosInnovacion = r2(Math.min(fMax, rawFondos));
            if (rawFondos > fMax) {
                warnings.fondosInnovacion = `Límite anual ${fMax.toLocaleString('es-ES')} €`;
            }
        }

        // Art. 92: Doble imposición internacional (92.1 o 92.2 excluyentes entre sí)
        const ddiiAmt = Math.max(0, Number(p.dobleImposicionInternacional) || 0);
        const ddiiOpt = p.dobleImposicionOption || (ddiiAmt > 0 ? 'art_92_1' : 'No');
        if (ddiiOpt !== 'No' && ddiiAmt > 0) {
            deductions.dobleImposicion = r2(ddiiAmt);
        }

        deductions.socCivilesIS = r2(Math.max(0, Number(p.socCivilesIS) || 0));
        deductions.extraordinarias = r2(Math.max(0, Number(p.deduccionesExtraordinarias) || 0));
        deductions.otras = r2(Math.max(0, Number(p.otrasDeducciones || expensesData.otrasDeduccionesCuota) || 0));

        const blockTotals = {
            personalFamiliar: r2(
                deductions.descendientes + deductions.descendientesMenores6 + deductions.ascendientes
                + deductions.edad + deductions.viudedad + deductions.discapacidad
                + deductions.cuidados + deductions.paralizacionLaboral + deductions.alimentos
            ),
            viviendaEnergiaMovilidad: r2(
                deductions.alquilerVivienda + deductions.viviendaHabitual + deductions.cuentaVivienda
                + deductions.rehabilitacionAlquilada + deductions.eficienciaEnergetica
                + deductions.vehiculoElectrico + deductions.puntoRecarga
            ),
            epsv: r2(deductions.epsv),
            mecenazgoInversionTrabajo: r2(
                deductions.donativos + deductions.patrimonioProtegido + deductions.participacionTrabajadores
                + deductions.inversionEmpresas + deductions.fondosInnovacion + deductions.sindicatos
                + deductions.partidosPoliticos + deductions.actEconSocTransFiscal
            ),
            internacionalOtras: r2(
                deductions.dobleImposicion + deductions.socCivilesIS
                + deductions.extraordinarias + deductions.otras
            )
        };

        return {
            items: deductions,
            blockTotals,
            warnings,
            incompatibilities,
            isUnder36,
            epsvProfile,
            epsvEffectiveRatePct: r2(epsvRate * 100),
            total: r2(Object.values(deductions).reduce((s, v) => s + v, 0))
        };
    }

    /**
     * Declaración completa según mecánica Bizkaia (Gure Gida SIAC 11331).
     */
    async calculateTaxDeclaration(incomeData = {}, expensesData = {}, customParams = null, year = this.currentYear, db = null) {
        const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
        const params = customParams
            ? this._mergeYearParams(this.getDefaultYearParams(year), customParams)
            : (db ? await this.getYearParams(db, year) : this.getDefaultYearParams(year));

        // 1. BASE GENERAL (Trabajo personal + Otros generales + Reducciones EPSV y Conjunta)
        const baseIrpfNomina = Number(incomeData.nominaBaseIRPF ?? incomeData.nomina) || 0;
        const epsvEmpresa = Number(incomeData.epsvEmpresa ?? incomeData.epsv) || 0;
        const epsvTrabajador = Number(incomeData.epsvTrabajador ?? incomeData.epsv) || 0;
        const epsvAportacionExtra = Number(incomeData.epsvExtra) || 0;

        const ingresosTrabajo = baseIrpfNomina + epsvEmpresa;
        const gastosTrabajoSS = Number(expensesData.gastosTrabajoSS ?? expensesData.gastosDeducibles) || 0;
        const rendNetoPrevioTrabajo = Math.max(0, ingresosTrabajo - gastosTrabajoSS);
        const bonificacionTrabajo = this.calculateBonificacionTrabajo(rendNetoPrevioTrabajo, params);
        const rendimientoNetoTrabajo = Math.max(0, rendNetoPrevioTrabajo - bonificacionTrabajo);

        const otrosIngresosGeneral = (Number(incomeData.otrosIngresos) || 0)
            + (Number(incomeData.actividadesEconomicas) || 0)
            + (Number(incomeData.imputacionesRenta) || 0);

        const baseImponibleGeneral = Math.max(0, rendimientoNetoTrabajo + otrosIngresosGeneral);

        // Reducción aportación sistemas de previsión social (empresa + trabajador + extra)
        const totalAportacionPrevision = epsvEmpresa + epsvTrabajador + epsvAportacionExtra;
        const reduccionPrevision = params.epsvReductionEnabled !== false
            ? Math.min(baseImponibleGeneral, totalAportacionPrevision, Number(params.epsvReductionMax) || 5000)
            : 0;
        const workerPortionTotal = epsvTrabajador + epsvAportacionExtra;
        const maxEpsvWorkerDeductible = params.epsvReductionEnabled !== false
            ? Math.min(workerPortionTotal, Math.max(0, reduccionPrevision - Math.min(reduccionPrevision, epsvEmpresa)))
            : 0;

        // Reducción por tributación conjunta (4.800 € sobre remanente BI General)
        const tributacionConjunta = !!params.tributacionConjunta;
        const reduccionConjuntaConfig = Math.max(0, Number(params.reduccionTributacionConjunta ?? 4800) || 0);
        const reduccionConjunta = tributacionConjunta
            ? Math.min(Math.max(0, baseImponibleGeneral - reduccionPrevision), reduccionConjuntaConfig)
            : 0;

        const baseLiquidableGeneral = Math.max(0, baseImponibleGeneral - reduccionPrevision - reduccionConjunta);

        // 2. CUOTA ÍNTEGRA GENERAL + MINORACIÓN Art. 77
        const scaleGeneral = this._calculateScale(baseLiquidableGeneral, params.irpfBrackets);
        const cuotaIntegraGeneralPrevia = scaleGeneral.total;
        const minoracionCuota = Math.min(cuotaIntegraGeneralPrevia, Math.max(0, Number(params.minoracionCuota) || 0));
        const cuotaIntegraGeneral = Math.max(0, cuotaIntegraGeneralPrevia - minoracionCuota);
        const tipoMedioGeneral = baseLiquidableGeneral > 0 ? (cuotaIntegraGeneralPrevia / baseLiquidableGeneral) * 100 : 0;

        // 3. BASE DEL AHORRO (Capital mobiliario + Capital inmobiliario alquiler + Ganancias)
        const capitalMobiliario = (Number(incomeData.intereses) || 0)
            + (Number(incomeData.dividendos) || 0)
            + (Number(incomeData.compensaciones) || 0);
        const capitalInmobiliario = Number(incomeData.alquilerRendimientoNeto) || 0;
        const gananciasPatrimoniales = (Number(incomeData.gananciasPatrimoniales) || 0)
            - (Number(incomeData.perdidasPatrimoniales) || 0);

        const rendimientoCapitalAhorro = capitalMobiliario + capitalInmobiliario;
        const baseImponibleAhorro = Math.max(0, rendimientoCapitalAhorro + gananciasPatrimoniales);
        const baseLiquidableAhorro = baseImponibleAhorro;
        const scaleAhorro = this._calculateScale(baseLiquidableAhorro, params.savingsBrackets);
        const cuotaIntegraAhorro = scaleAhorro.total;

        // 4. CUOTA ÍNTEGRA TOTAL, DEDUCCIONES Y CUOTA LÍQUIDA
        const cuotaIntegraTotal = r2(r2(cuotaIntegraGeneral) + r2(cuotaIntegraAhorro));
        const dedCalc = this.calculateDeductions(
            { ...incomeData, epsvTrabajador },
            expensesData,
            params,
            {
                baseImponibleGeneral,
                baseImponibleAhorro,
                baseImponibleTotal: Math.max(0, baseImponibleGeneral) + Math.max(0, baseImponibleAhorro),
                baseLiquidableGeneral,
                baseLiquidableAhorro,
                baseLiquidableTotal: baseLiquidableGeneral + baseLiquidableAhorro,
                maxEpsvWorkerDeductible
            }
        );
        const deductionsApplied = Math.min(cuotaIntegraTotal, dedCalc.total);
        const cuotaLiquida = Math.max(0, r2(cuotaIntegraTotal - dedCalc.total));
        const insuficienciaCuota = dedCalc.total > cuotaIntegraTotal ? r2(dedCalc.total - cuotaIntegraTotal) : 0;

        // 5. RETENCIONES Y RESULTADO
        const retencionTrabajo = Number(incomeData.retencionTrabajo ?? incomeData.retenciones) || 0;
        const retencionCapitalMobiliario = Number(incomeData.retencionCapitalMobiliario) || 0;
        const retencionCapitalInmobiliario = Number(incomeData.retencionCapitalInmobiliario) || 0;
        const otrasRetenciones = (Number(incomeData.otrasRetenciones) || 0) + (Number(params.personal?.retencionesAtribuibles) || 0);
        const totalRetenciones = retencionTrabajo + retencionCapitalMobiliario + retencionCapitalInmobiliario + otrasRetenciones;

        const resultado = r2(cuotaLiquida - r2(totalRetenciones));
        const resultadoHoja = r2(r2(totalRetenciones) - cuotaLiquida);

        const tipoMarginal = this.calculateMarginalRate(baseLiquidableGeneral, params);
        const baseTotal = baseLiquidableGeneral + baseLiquidableAhorro;
        const tipoEfectivo = baseTotal > 0 ? (cuotaLiquida / baseTotal) * 100 : 0;

        return {
            year: Number(year),
            paramsUsed: params,
            tributacionConjunta,
            reduccionConjunta: r2(reduccionConjunta),
            // Base general detallada
            ingresosTrabajo: r2(ingresosTrabajo),
            baseIrpfNomina: r2(baseIrpfNomina),
            epsvEmpresa: r2(epsvEmpresa),
            epsvTrabajador: r2(epsvTrabajador),
            gastosTrabajoSS: r2(gastosTrabajoSS),
            bonificacionTrabajo: r2(bonificacionTrabajo),
            rendimientoNetoTrabajo: r2(rendNetoPrevioTrabajo > 0 ? rendimientoNetoTrabajo : 0),
            otrosIngresosGeneral: r2(otrosIngresosGeneral),
            baseGeneral: r2(baseImponibleGeneral),
            reduccionPrevision: r2(reduccionPrevision),
            baseLiquidableGeneral: r2(baseLiquidableGeneral),
            // Cuota general
            generalBracketsApplied: scaleGeneral.breakdown,
            cuotaIntegraGeneralPrevia: r2(cuotaIntegraGeneralPrevia),
            tipoMedioGeneral: r2(tipoMedioGeneral),
            minoracionCuota: r2(minoracionCuota),
            cuotaIntegraGeneral: r2(cuotaIntegraGeneral),
            // Base ahorro detallada
            capitalMobiliario: r2(capitalMobiliario),
            capitalInmobiliario: r2(capitalInmobiliario),
            gananciasPatrimoniales: r2(gananciasPatrimoniales),
            baseAhorro: r2(baseImponibleAhorro),
            baseLiquidableAhorro: r2(baseLiquidableAhorro),
            ahorroBracketsApplied: scaleAhorro.breakdown,
            cuotaIntegraAhorro: r2(cuotaIntegraAhorro),
            // Totales y deducciones
            cuotaIntegra: r2(cuotaIntegraTotal),
            deductions: dedCalc.items,
            deductionBlockTotals: dedCalc.blockTotals,
            deductionWarnings: dedCalc.warnings,
            incompatibilities: dedCalc.incompatibilities,
            epsvEffectiveRatePct: dedCalc.epsvEffectiveRatePct,
            isUnder36: dedCalc.isUnder36,
            totalDeductions: dedCalc.total,
            deductionsApplied: r2(deductionsApplied),
            insuficienciaCuota,
            cuotaLiquida: r2(cuotaLiquida),
            // Retenciones y resultado
            retencionTrabajo: r2(retencionTrabajo),
            retencionCapitalMobiliario: r2(retencionCapitalMobiliario),
            retencionCapitalInmobiliario: r2(retencionCapitalInmobiliario),
            retenciones: r2(totalRetenciones),
            totalRetenciones: r2(totalRetenciones),
            resultado,
            resultadoHoja,
            tipoMarginal: r2(tipoMarginal),
            tipoEfectivo: r2(tipoEfectivo),
            aPagar: resultado > 0 ? resultado : 0,
            aDevolver: resultado < 0 ? Math.abs(resultado) : 0
        };
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('es-ES', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    }
}

if (typeof window !== 'undefined') {
    window.TaxEngineBizkaia = TaxEngineBizkaia;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = TaxEngineBizkaia;
}

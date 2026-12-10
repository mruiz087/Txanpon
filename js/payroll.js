// payroll.js — Cálculo de nóminas (fórmula hoja personal / Apps Script)
class PayrollManager {
    constructor() {
        this.SETTING_CONFIG = 'payrollCalcConfig';
        this.config = this.getDefaultConfig();
    }

    getDefaultConfig() {
        return {
            limExenDietaNacionalCompleta: 53.34,
            limExenDietaNacionalMedia: 26.67,
            limExenDietaExtranjeraCompleta: 91.35,
            limExenDietaExtranjeraMedia: 48.08,
            limExenKilometraje: 0.29,
            precioKilometro: 0.41,
            porcentajeEPSV: 0.2 / 100,
            porcentajeFormacion: 0.1 / 100,
            porcentajeDesempleo: 1.55 / 100,
            /** 'epsv' iguala DCTO CONCEPTOS ESPECIE a la EPSV mensual; 'fixed' usa valorDescEsp */
            descEspecieMode: 'epsv',
            valorDescEsp: 7.2,
            /** Tarifas €/día dieta nacional (completa / media) por año */
            dietaTarifaPorAnio: {
                2025: { completa: 105.74, media: 52.87 },
                2026: {
                    completa: 108.81,
                    media: 54.40,
                    porMes: {
                        1: { completa: 105.74 },
                        2: { completa: 105.74 },
                        3: { completa: 105.74 },
                        4: { completa: 105.74 }
                    }
                }
            },
            /** MEI y contingencias comunes trabajador por año */
            cotizacionPorAnio: {
                2024: { mei: 0, contComunes: 4.82 / 100 },
                2025: { mei: 0.13 / 100, contComunes: 4.7 / 100 },
                2026: { mei: 0.15 / 100, contComunes: 4.7 / 100 }
            },
            /** Valores por defecto heredables por año (sueldo anual e IRPF %) */
            defaultsPorAnio: {
                2026: { sueldoBrutoAnual: 0, irpfPct: 17 }
            },
            defaultSueldoBrutoAnual: 0,
            defaultIrpfPct: 17
        };
    }

    async loadConfig(db) {
        const row = await db.getSetting(this.SETTING_CONFIG);
        const saved = row?.value;
        if (saved && typeof saved === 'object') {
            this.config = this._mergeConfig(this.getDefaultConfig(), saved);
        } else {
            this.config = this.getDefaultConfig();
        }
        return this.config;
    }

    async saveConfig(db, config) {
        this.config = this._mergeConfig(this.getDefaultConfig(), config || {});
        await db.setSetting(this.SETTING_CONFIG, this.config);
        return this.config;
    }

    _mergeConfig(base, override) {
        const mergedDieta = { ...base.dietaTarifaPorAnio, ...(override.dietaTarifaPorAnio || {}) };
        Object.keys(base.dietaTarifaPorAnio || {}).forEach((yr) => {
            const b = base.dietaTarifaPorAnio[yr];
            const o = override.dietaTarifaPorAnio?.[yr];
            if (b?.porMes && o && !o.porMes && o.completa === b.completa) {
                mergedDieta[yr] = { ...o, porMes: { ...b.porMes } };
            }
        });
        return {
            ...base,
            ...override,
            dietaTarifaPorAnio: mergedDieta,
            cotizacionPorAnio: { ...base.cotizacionPorAnio, ...(override.cotizacionPorAnio || {}) },
            defaultsPorAnio: { ...(base.defaultsPorAnio || {}), ...(override.defaultsPorAnio || {}) }
        };
    }

    _resolveYearMapEntry(map, year, fallback) {
        if (!map || typeof map !== 'object') return fallback;
        const yNum = Number(year);
        const exact = map[String(yNum)];
        if (exact) return exact;
        const years = Object.keys(map)
            .map((k) => Number(k))
            .filter((n) => Number.isFinite(n))
            .sort((a, b) => a - b);
        const prior = years.filter((n) => n < yNum).pop();
        if (prior != null && map[String(prior)]) return map[String(prior)];
        if (years.length && map[String(years[0])]) return map[String(years[0])];
        return fallback;
    }

    getRatesForYear(year) {
        const cot = this._resolveYearMapEntry(this.config.cotizacionPorAnio, year, {
            mei: 0.15 / 100,
            contComunes: 4.7 / 100
        });
        return {
            mei: cot.mei,
            contComunes: cot.contComunes,
            formacion: this.config.porcentajeFormacion,
            desempleo: this.config.porcentajeDesempleo,
            epsv: this.config.porcentajeEPSV
        };
    }

    getDietaTarifa(year, month = null) {
        const entry = this._resolveYearMapEntry(this.config.dietaTarifaPorAnio, year, {
            completa: 108.81,
            media: 54.40
        });
        const monthOv = month != null && entry?.porMes ? entry.porMes[String(month)] : null;
        return {
            completa: monthOv?.completa ?? entry?.completa ?? 108.81,
            media: monthOv?.media ?? entry?.media ?? 54.40
        };
    }

    getYearDefaults(year) {
        const entry = this._resolveYearMapEntry(this.config.defaultsPorAnio, year, null);
        return {
            sueldoBrutoAnual: entry?.sueldoBrutoAnual ?? this.config.defaultSueldoBrutoAnual ?? 0,
            irpfPct: entry?.irpfPct ?? this.config.defaultIrpfPct ?? 17
        };
    }

    emptyInputs(year) {
        const yd = this.getYearDefaults(year);
        return {
            sueldoBrutoAnual: yd.sueldoBrutoAnual || 0,
            teletrabajo: 0,
            upGourmet: 0,
            isExtra: false,
            irpfPct: yd.irpfPct ?? 17,
            dietaCompletaDias: 0,
            dietaMediaDias: 0,
            dietaExtrCompletaDias: 0,
            dietaExtrMediaDias: 0,
            kilometros: 0,
            atrasos: 0,
            plusNoCotizable: 0,
            otrosExentos: 0,
            otrasDeducciones: 0,
            ajusteDevengado: 0,
            numPagas: null,
            brutoMensualOverride: null,
            proPExtOverride: null,
            pagaExtraOverride: null,
            rateOverrides: {}
        };
    }

    _hasValue(v) {
        return v !== undefined && v !== null && v !== '' && Number.isFinite(parseFloat(v));
    }

    _resolveMonthlyContext(inputs = {}, year, configOverride = null, month = null) {
        const baseCfg = configOverride
            ? this._mergeConfig(this.config, configOverride)
            : this.config;
        const resolvedMonth = month ?? inputs.month ?? null;
        const baseTarifa = this.getDietaTarifa(year, resolvedMonth);
        const baseRates = this.getRatesForYear(year);
        const ov = (inputs.rateOverrides && typeof inputs.rateOverrides === 'object') ? inputs.rateOverrides : {};
        const n = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
        const opt = (v, fb) => (this._hasValue(v) ? parseFloat(v) : fb);

        const cfg = {
            ...baseCfg,
            limExenDietaNacionalCompleta: opt(ov.limExenDietaNacionalCompleta, baseCfg.limExenDietaNacionalCompleta),
            limExenDietaNacionalMedia: opt(ov.limExenDietaNacionalMedia, baseCfg.limExenDietaNacionalMedia),
            limExenDietaExtranjeraCompleta: opt(ov.limExenDietaExtranjeraCompleta, baseCfg.limExenDietaExtranjeraCompleta),
            limExenDietaExtranjeraMedia: opt(ov.limExenDietaExtranjeraMedia, baseCfg.limExenDietaExtranjeraMedia),
            limExenKilometraje: opt(ov.limExenKilometraje, baseCfg.limExenKilometraje),
            precioKilometro: opt(ov.precioKilometro, baseCfg.precioKilometro),
            descEspecieMode: ov.descEspecieMode || baseCfg.descEspecieMode,
            valorDescEsp: opt(ov.valorDescEsp, baseCfg.valorDescEsp)
        };

        const tarifa = {
            completa: opt(ov.dietaCompletaTarifa, baseTarifa.completa),
            media: opt(ov.dietaMediaTarifa, baseTarifa.media)
        };

        const rates = {
            mei: this._hasValue(ov.meiPct) ? parseFloat(ov.meiPct) / 100 : baseRates.mei,
            contComunes: this._hasValue(ov.contComunesPct) ? parseFloat(ov.contComunesPct) / 100 : baseRates.contComunes,
            formacion: this._hasValue(ov.formacionPct) ? parseFloat(ov.formacionPct) / 100 : baseRates.formacion,
            desempleo: this._hasValue(ov.desempleoPct) ? parseFloat(ov.desempleoPct) / 100 : baseRates.desempleo,
            epsv: this._hasValue(ov.epsvPct) ? parseFloat(ov.epsvPct) / 100 : baseRates.epsv
        };

        const sueldoBrutoAnual = n(inputs.sueldoBrutoAnual);
        const numPagas = Math.max(1, opt(inputs.numPagas, 14));
        const hasManualBruto = this._hasValue(inputs.brutoMensualOverride);
        const salarioBrutoMensual = hasManualBruto
            ? parseFloat(inputs.brutoMensualOverride)
            : (sueldoBrutoAnual / numPagas);

        const defaultProPExt = numPagas > 12 ? (salarioBrutoMensual * (numPagas - 12)) / 12 : 0;
        const hasManualProPExt = this._hasValue(inputs.proPExtOverride);
        const valorProPExt = hasManualProPExt ? parseFloat(inputs.proPExtOverride) : defaultProPExt;

        const isExtra = !!inputs.isExtra;
        const hasManualExtra = isExtra && this._hasValue(inputs.pagaExtraOverride);
        const pagaExtraBruta = isExtra
            ? (hasManualExtra ? parseFloat(inputs.pagaExtraOverride) : salarioBrutoMensual)
            : 0;

        return {
            cfg,
            tarifa,
            rates,
            sueldoBrutoAnual,
            numPagas,
            salarioBrutoMensual,
            hasManualBruto,
            valorProPExt,
            hasManualProPExt,
            pagaExtraBruta,
            hasManualExtra,
            isExtra,
            atrasos: n(inputs.atrasos),
            plusNoCotizable: n(inputs.plusNoCotizable),
            otrosExentos: n(inputs.otrosExentos),
            otrasDeducciones: n(inputs.otrasDeducciones),
            ajusteDevengado: n(inputs.ajusteDevengado)
        };
    }

    emptyResults() {
        return {
            previsionNeto: null,
            baseIRPF: null,
            mei: null,
            contComunes: null,
            formacion: null,
            desempleo: null,
            irpf: null,
            epsv: null,
            epsvExact: null,
            brutoMensual: null,
            pagaExtraBruta: null,
            proPExt: null,
            remuneracionTotal: null,
            totalDevengado: null,
            totalBaseSS: null,
            baseATDes: null,
            ticketComidaDed: null,
            dctoConceptosEspecie: null,
            totalDeducciones: null
        };
    }

    /**
     * Cálculo completo de un mes. Devuelve results + breakdown depurable.
     * @param {object} inputs
     * @param {number} year
     * @param {object} [configOverride]
     */
    calculatePayrollMonth(inputs, year, configOverride, month = null) {
        const ctx = this._resolveMonthlyContext(inputs, year, configOverride, month);
        const {
            cfg, tarifa, rates, sueldoBrutoAnual, numPagas,
            salarioBrutoMensual, hasManualBruto, valorProPExt, hasManualProPExt,
            pagaExtraBruta, hasManualExtra, isExtra, atrasos, plusNoCotizable, otrosExentos, otrasDeducciones,
            ajusteDevengado
        } = ctx;

        const breakdown = [];
        const push = (section, label, detail, opts = {}) => {
            breakdown.push({ section, label, detail, highlight: !!opts.highlight });
        };
        const n = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
        const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

        const teletrabajo = n(inputs.teletrabajo);
        const ticketComida = n(inputs.upGourmet ?? inputs.ticketComida);
        const pIRPF = n(inputs.irpfPct);
        const diasCompleta = n(inputs.dietaCompletaDias ?? inputs.diasDietaCompleta);
        const diasMedia = n(inputs.dietaMediaDias ?? inputs.diasDietaMedia);
        const diasExtrCompleta = n(inputs.dietaExtrCompletaDias ?? inputs.diasDietaExtranjeraCompleta);
        const diasExtrMedia = n(inputs.dietaExtrMediaDias ?? inputs.diasDietaExtranjeraMedia);
        const kilometraje = n(inputs.kilometros ?? inputs.kilometraje);

        const limC = cfg.limExenDietaNacionalCompleta;
        const limM = cfg.limExenDietaNacionalMedia;
        const limEC = cfg.limExenDietaExtranjeraCompleta;
        const limEM = cfg.limExenDietaExtranjeraMedia;
        const limKm = cfg.limExenKilometraje;
        const precioKm = cfg.precioKilometro;

        // Dietas nacionales: exención por día (53,34 € completa / 26,67 € media)
        const dietaNacionalCompleta = diasCompleta * tarifa.completa;
        const dietaNacionalMedia = diasMedia * tarifa.media;
        const exentoPorDiaCompleta = Math.min(tarifa.completa, limC);
        const exentoPorDiaMedia = Math.min(tarifa.media, limM);
        const gravadoPorDiaCompleta = Math.max(0, tarifa.completa - limC);
        const gravadoPorDiaMedia = Math.max(0, tarifa.media - limM);
        const extraDietaCompleta = diasCompleta * exentoPorDiaCompleta;
        const extraDietaMedia = diasMedia * exentoPorDiaMedia;
        const dietaNacionalCompletaReal = diasCompleta * gravadoPorDiaCompleta;
        const dietaNacionalMediaReal = diasMedia * gravadoPorDiaMedia;

        // Dietas extranjeras: exención por día (91,35 € completa / 48,08 € media)
        const dietaExtrCompleta = diasExtrCompleta * tarifa.completa;
        const dietaExtrMedia = diasExtrMedia * tarifa.media;
        const exentoPorDiaExtrCompleta = Math.min(tarifa.completa, limEC);
        const exentoPorDiaExtrMedia = Math.min(tarifa.media, limEM);
        const gravadoPorDiaExtrCompleta = Math.max(0, tarifa.completa - limEC);
        const gravadoPorDiaExtrMedia = Math.max(0, tarifa.media - limEM);
        const extraDietaExtrCompleta = diasExtrCompleta * exentoPorDiaExtrCompleta;
        const extraDietaExtrMedia = diasExtrMedia * exentoPorDiaExtrMedia;
        const dietaExtrCompletaReal = diasExtrCompleta * gravadoPorDiaExtrCompleta;
        const dietaExtrMediaReal = diasExtrMedia * gravadoPorDiaExtrMedia;

        const dietasGravadasTotal = dietaNacionalCompletaReal + dietaNacionalMediaReal
            + dietaExtrCompletaReal + dietaExtrMediaReal;
        const dietasExentasTotal = extraDietaCompleta + extraDietaMedia
            + extraDietaExtrCompleta + extraDietaExtrMedia;
        const dietasDevengadasTotal = dietaNacionalCompleta + dietaNacionalMedia
            + dietaExtrCompleta + dietaExtrMedia;

        const difPreciokilometro = Math.max(0, precioKm - limKm);
        const kilometrajeReal = difPreciokilometro * kilometraje;
        const extraKilometraje = Math.min(precioKm, limKm) * kilometraje;
        const kilometrajeDevengadoTotal = precioKm * kilometraje;

        const totalSalario = salarioBrutoMensual + atrasos + plusNoCotizable + teletrabajo + dietasGravadasTotal + kilometrajeReal;
        const baseIRPFMes = totalSalario + ajusteDevengado;
        const baseIRPFExtra = pagaExtraBruta;
        const baseIRPF = baseIRPFMes + baseIRPFExtra;

        const totalCalcEPSV = salarioBrutoMensual + atrasos + ticketComida + valorProPExt
            + dietasGravadasTotal + kilometrajeReal;
        const epsvEmpresa = totalCalcEPSV * rates.epsv;

        // Dcto conceptos especie en la hoja = EPSV (o fijo si descEspecieMode === 'fixed')
        const valorDescEsp = cfg.descEspecieMode === 'fixed' ? n(cfg.valorDescEsp) : epsvEmpresa;

        const totalDevengado = salarioBrutoMensual + atrasos + plusNoCotizable + teletrabajo + epsvEmpresa + ticketComida
            + dietasDevengadasTotal + kilometrajeDevengadoTotal + pagaExtraBruta + ajusteDevengado;
        const remuneracionTotal = salarioBrutoMensual + atrasos + plusNoCotizable + epsvEmpresa + ticketComida
            + dietasGravadasTotal + kilometrajeReal + pagaExtraBruta + ajusteDevengado;
        const totalBaseSS = (remuneracionTotal - pagaExtraBruta - plusNoCotizable) + valorProPExt;
        const baseATDes = totalBaseSS;

        const porcentajeIRPF = pIRPF / 100;
        const deduccionMEI = totalBaseSS * rates.mei;
        const deduccionContComunes = totalBaseSS * rates.contComunes;
        const deduccionFormacion = baseATDes * rates.formacion;
        const deduccionDesempleo = baseATDes * rates.desempleo;
        const deduccionIRPF = baseIRPFMes * porcentajeIRPF;
        const deduccionIRPFExtra = baseIRPFExtra * porcentajeIRPF;
        const irpfTotal = deduccionIRPF + deduccionIRPFExtra;

        const totalDeducciones = deduccionMEI + deduccionContComunes + deduccionFormacion
            + deduccionDesempleo + irpfTotal + epsvEmpresa + ticketComida + valorDescEsp + otrasDeducciones;

        const sueldoNeto = totalDevengado - totalDeducciones + otrosExentos;
        const sueldoNetoExtra = pagaExtraBruta - deduccionIRPFExtra;
        const sueldoNetoMes = isExtra ? (sueldoNeto - sueldoNetoExtra) : sueldoNeto;

        // ——— Desglose por secciones ———
        push('tarifas', 'Año', `${year}`);
        push('tarifas', 'Tarifa dieta completa', `${tarifa.completa.toFixed(2)} €/día (exención nac. ${limC.toFixed(2)} · extr. ${limEC.toFixed(2)} €/día)`);
        push('tarifas', 'Tarifa dieta media', `${tarifa.media.toFixed(2)} €/día (exención nac. ${limM.toFixed(2)} · extr. ${limEM.toFixed(2)} €/día)`);
        push('tarifas', 'Kilometraje', `cobrado ${precioKm.toFixed(2)} €/km · exento ${limKm.toFixed(2)} €/km`);
        push('tarifas', 'Cotizaciones',
            `MEI ${(rates.mei * 100).toFixed(2)} % · Cont. comunes ${(rates.contComunes * 100).toFixed(2)} % · Formación ${(rates.formacion * 100).toFixed(2)} % · Desempleo ${(rates.desempleo * 100).toFixed(2)} % · EPSV ${(rates.epsv * 100).toFixed(2)} %`);
        push('tarifas', 'IRPF aplicado', `${pIRPF} %`);

        push('dietas', 'Dieta nacional completa',
            `${diasCompleta} día(s) × ${tarifa.completa.toFixed(2)} = ${dietaNacionalCompleta.toFixed(2)} € cobrados`);
        push('dietas', '  Exento nac. completa',
            `${diasCompleta} × ${exentoPorDiaCompleta.toFixed(2)} = ${extraDietaCompleta.toFixed(2)} €`);
        push('dietas', '  Gravado nac. completa',
            `${diasCompleta} × ${gravadoPorDiaCompleta.toFixed(2)} = ${dietaNacionalCompletaReal.toFixed(2)} €`);
        push('dietas', 'Dieta nacional media',
            `${diasMedia} día(s) × ${tarifa.media.toFixed(2)} = ${dietaNacionalMedia.toFixed(2)} € cobrados`);
        push('dietas', '  Exento nac. media',
            `${diasMedia} × ${exentoPorDiaMedia.toFixed(2)} = ${extraDietaMedia.toFixed(2)} €`);
        push('dietas', '  Gravado nac. media',
            `${diasMedia} × ${gravadoPorDiaMedia.toFixed(2)} = ${dietaNacionalMediaReal.toFixed(2)} €`);
        push('dietas', 'Dieta extranjera completa',
            `${diasExtrCompleta} día(s) × ${tarifa.completa.toFixed(2)} = ${dietaExtrCompleta.toFixed(2)} € cobrados`);
        push('dietas', '  Exento extr. completa',
            `${diasExtrCompleta} × ${exentoPorDiaExtrCompleta.toFixed(2)} = ${extraDietaExtrCompleta.toFixed(2)} €`);
        push('dietas', '  Gravado extr. completa',
            `${diasExtrCompleta} × ${gravadoPorDiaExtrCompleta.toFixed(2)} = ${dietaExtrCompletaReal.toFixed(2)} €`);
        push('dietas', 'Dieta extranjera media',
            `${diasExtrMedia} día(s) × ${tarifa.media.toFixed(2)} = ${dietaExtrMedia.toFixed(2)} € cobrados`);
        push('dietas', '  Exento extr. media',
            `${diasExtrMedia} × ${exentoPorDiaExtrMedia.toFixed(2)} = ${extraDietaExtrMedia.toFixed(2)} €`);
        push('dietas', '  Gravado extr. media',
            `${diasExtrMedia} × ${gravadoPorDiaExtrMedia.toFixed(2)} = ${dietaExtrMediaReal.toFixed(2)} €`);

        push('km', 'Kilómetros', `${kilometraje} km`);
        push('km', 'Gravado',
            `(${precioKm.toFixed(2)} − ${limKm.toFixed(2)}) × ${kilometraje} = ${kilometrajeReal.toFixed(2)} €`);
        push('km', 'Exento',
            `${limKm.toFixed(2)} × ${kilometraje} = ${extraKilometraje.toFixed(2)} €`);

        push('devengos', hasManualBruto ? 'Bruto mensual (manual)' : 'Bruto mensual',
            hasManualBruto ? `${salarioBrutoMensual.toFixed(2)} €` : `${sueldoBrutoAnual.toFixed(2)} / ${numPagas} = ${salarioBrutoMensual.toFixed(2)} €`);
        if (atrasos !== 0) {
            push('devengos', 'Atrasos / plus cotizable', `${atrasos.toFixed(2)} €`);
        }
        if (plusNoCotizable !== 0) {
            push('devengos', 'Plus solo IRPF (no cotiza)', `${plusNoCotizable.toFixed(2)} €`);
        }
        push('devengos', 'Teletrabajo', `${teletrabajo.toFixed(2)} €`);
        push('devengos', 'UP Gourmet / ticket', `${ticketComida.toFixed(2)} €`);
        push('devengos', hasManualProPExt ? 'ProPEx (manual)' : 'ProPEx (prorrata extra)',
            `${valorProPExt.toFixed(2)} €`);
        push('devengos', 'Base EPSV',
            `bruto${atrasos ? ' + atrasos' : ''} + ticket + ProPEx + dietas/km gravados = ${totalCalcEPSV.toFixed(2)} €`);
        push('devengos', 'EPSV empresa',
            `${totalCalcEPSV.toFixed(2)} × ${(rates.epsv * 100).toFixed(2)} % = ${epsvEmpresa.toFixed(2)} €`);
        if (isExtra) {
            push('devengos', hasManualExtra ? 'Paga extra (bruto manual)' : 'Paga extra (bruto)', `${pagaExtraBruta.toFixed(2)} €`);
        }
        if (ajusteDevengado !== 0) {
            push('devengos', 'Ajuste nómina', `${ajusteDevengado >= 0 ? '+' : ''}${ajusteDevengado.toFixed(2)} €`);
        }
        push('devengos', 'Total devengado',
            `bruto${atrasos ? ' + atrasos' : ''}${plusNoCotizable ? ' + plus IRPF' : ''}${isExtra ? ' + extra' : ''} + tele + EPSV + ticket${dietasDevengadasTotal ? ' + dietas' : ''}${kilometrajeDevengadoTotal ? ' + km' : ''}${ajusteDevengado !== 0 ? ` ${ajusteDevengado >= 0 ? '+' : '−'} ${Math.abs(ajusteDevengado).toFixed(2)} ajuste` : ''} = ${totalDevengado.toFixed(2)} €`);

        push('bases', 'Remuneración total', `${remuneracionTotal.toFixed(2)} €`);
        push('bases', 'Base SS',
            `devengado cotizable − teletrabajo + ProPEx = ${totalBaseSS.toFixed(2)} €`);
        push('bases', 'Base A.T. y Des.', `${baseATDes.toFixed(2)} €`);
        push('bases', 'Base IRPF (mes)',
            `bruto${atrasos ? ' + atrasos' : ''}${plusNoCotizable ? ' + plus IRPF' : ''} + tele + dietas/km gravados${ajusteDevengado !== 0 ? ` ${ajusteDevengado >= 0 ? '+' : '−'} ${Math.abs(ajusteDevengado).toFixed(2)} ajuste` : ''} = ${baseIRPFMes.toFixed(2)} €`);
        if (isExtra) {
            push('bases', 'Base IRPF (extra)',
                `paga extra = ${baseIRPFExtra.toFixed(2)} €`);
        }
        push('bases', 'Base IRPF total',
            `${baseIRPF.toFixed(2)} € (= IRPF ÷ ${pIRPF} %)`);

        push('deducciones', 'MEI',
            `${totalBaseSS.toFixed(2)} × ${(rates.mei * 100).toFixed(2)} % = ${deduccionMEI.toFixed(2)} €`);
        push('deducciones', 'Cont. comunes',
            `${totalBaseSS.toFixed(2)} × ${(rates.contComunes * 100).toFixed(2)} % = ${deduccionContComunes.toFixed(2)} €`);
        push('deducciones', 'Formación',
            `${baseATDes.toFixed(2)} × ${(rates.formacion * 100).toFixed(2)} % = ${deduccionFormacion.toFixed(2)} €`);
        push('deducciones', 'Desempleo',
            `${baseATDes.toFixed(2)} × ${(rates.desempleo * 100).toFixed(2)} % = ${deduccionDesempleo.toFixed(2)} €`);
        push('deducciones', 'IRPF (mes)',
            `${baseIRPFMes.toFixed(2)} × ${pIRPF} % = ${deduccionIRPF.toFixed(2)} €`);
        if (isExtra) {
            push('deducciones', 'IRPF (extra)',
                `${baseIRPFExtra.toFixed(2)} × ${pIRPF} % = ${deduccionIRPFExtra.toFixed(2)} €`);
        }
        push('deducciones', 'IRPF total', `${irpfTotal.toFixed(2)} €`);
        push('deducciones', 'EPSV (deducción)', `${epsvEmpresa.toFixed(2)} €`);
        push('deducciones', 'Ticket comida', `${ticketComida.toFixed(2)} €`);
        push('deducciones', cfg.descEspecieMode === 'fixed' ? 'Dcto. conceptos especie (fijo)' : 'Dcto. conceptos especie (= EPSV)', `${valorDescEsp.toFixed(2)} €`);
        if (otrasDeducciones !== 0) {
            push('deducciones', 'Otras deducciones / anticipos', `${otrasDeducciones.toFixed(2)} €`);
        }
        push('deducciones', 'Total deducciones',
            `${totalDeducciones.toFixed(2)} €`);

        if (otrosExentos !== 0) {
            push('neto', 'Otros abonos exentos', `+${otrosExentos.toFixed(2)} €`);
        }
        push('neto', 'Neto mes ordinario',
            `${sueldoNetoMes.toFixed(2)} €`);
        if (isExtra) {
            push('neto', 'Neto paga extra',
                `extra − IRPF extra = ${sueldoNetoExtra.toFixed(2)} €`);
        }
        push('neto', 'Neto total', `devengado − deducciones + dietas/km exentos${otrosExentos ? ' + otros exentos' : ''} = ${sueldoNeto.toFixed(2)} €`, { highlight: true });

        return {
            results: {
                previsionNeto: round2(sueldoNeto),
                baseIRPF: round2(baseIRPF),
                mei: round2(deduccionMEI),
                contComunes: round2(deduccionContComunes),
                formacion: round2(deduccionFormacion),
                desempleo: round2(deduccionDesempleo),
                irpf: round2(irpfTotal),
                epsv: round2(epsvEmpresa),
                epsvExact: epsvEmpresa,
                brutoMensual: round2(salarioBrutoMensual),
                pagaExtraBruta: round2(pagaExtraBruta),
                proPExt: round2(valorProPExt),
                remuneracionTotal: round2(remuneracionTotal),
                totalDevengado: round2(totalDevengado),
                totalBaseSS: round2(totalBaseSS),
                baseATDes: round2(baseATDes),
                ticketComidaDed: round2(ticketComida),
                dctoConceptosEspecie: round2(valorDescEsp),
                totalDeducciones: round2(totalDeducciones)
            },
            breakdown,
            intermediate: {
                dietaNacionalCompleta: round2(dietaNacionalCompleta),
                dietaNacionalMedia: round2(dietaNacionalMedia),
                dietaExtrCompleta: round2(dietaExtrCompleta),
                dietaExtrMedia: round2(dietaExtrMedia),
                dietasDevengadasTotal: round2(dietasDevengadasTotal),
                kilometrajeTotal: round2(kilometrajeDevengadoTotal),
                dietaNacionalCompletaReal: round2(dietaNacionalCompletaReal),
                dietaNacionalMediaReal: round2(dietaNacionalMediaReal),
                dietaExtrCompletaReal: round2(dietaExtrCompletaReal),
                dietaExtrMediaReal: round2(dietaExtrMediaReal),
                dietasGravadasTotal: round2(dietasGravadasTotal),
                kilometrajeReal: round2(kilometrajeReal),
                valorProPExt: round2(valorProPExt),
                extraDietaCompleta: round2(extraDietaCompleta),
                extraDietaMedia: round2(extraDietaMedia),
                extraDietaExtrCompleta: round2(extraDietaExtrCompleta),
                extraDietaExtrMedia: round2(extraDietaExtrMedia),
                extraKilometraje: round2(extraKilometraje),
                baseIRPFMes: round2(baseIRPFMes),
                baseIRPFExtra: round2(baseIRPFExtra)
            }
        };
    }

    /** Aplica resultados calculados respetando overrides manuales */
    applyCalculation(record, calc) {
        const overrides = record.manualOverrides || {};
        const results = { ...calc.results };
        Object.keys(overrides).forEach((key) => {
            if (overrides[key] && record.results && record.results[key] != null) {
                results[key] = record.results[key];
            }
        });
        return {
            ...record,
            results,
            breakdown: calc.breakdown,
            intermediate: calc.intermediate,
            calculatedAt: new Date().toISOString()
        };
    }

    /**
     * Recalcula totalDevengado, totalDeducciones y previsionNeto usando los valores
     * del desglose editable (baseIRPF, mei, contComunes, formacion, desempleo, irpf, epsv).
     */
    recalculateFromBreakdown(inputs = {}, currentResults = {}, manualOverrides = {}, year, configOverride = null, month = null) {
        const baseCalc = this.calculatePayrollMonth(inputs, year, configOverride, month);
        const ctx = this._resolveMonthlyContext(inputs, year, configOverride, month);
        const {
            cfg, rates, numPagas, salarioBrutoMensual, valorProPExt, hasManualProPExt, pagaExtraBruta, hasManualExtra,
            isExtra, atrasos, plusNoCotizable, otrosExentos, otrasDeducciones, ajusteDevengado
        } = ctx;
        const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
        const numOr = (v, fb) => {
            if (v == null || v === '') return fb;
            const parsed = parseFloat(v);
            return Number.isFinite(parsed) ? parsed : fb;
        };

        const ov = manualOverrides || {};
        const pIRPF = numOr(inputs.irpfPct, 0);

        const brutoMensual = ov.brutoMensual
            ? numOr(currentResults.brutoMensual, salarioBrutoMensual)
            : salarioBrutoMensual;
        const autoProPExtFromBruto = (ov.brutoMensual && !hasManualProPExt)
            ? (numPagas > 12 ? (brutoMensual * (numPagas - 12)) / 12 : 0)
            : valorProPExt;
        const proPExt = ov.proPExt
            ? numOr(currentResults.proPExt, autoProPExtFromBruto)
            : autoProPExtFromBruto;
        const autoExtraFromBruto = (isExtra && ov.brutoMensual && !hasManualExtra)
            ? brutoMensual
            : pagaExtraBruta;
        const effectivePagaExtra = ov.pagaExtraBruta
            ? numOr(currentResults.pagaExtraBruta, autoExtraFromBruto)
            : autoExtraFromBruto;

        const teletrabajo = numOr(inputs.teletrabajo, 0);
        const ticketComidaDev = numOr(inputs.upGourmet ?? inputs.ticketComida, 0);

        const inter = baseCalc.intermediate || {};
        const dietasGravadas = (inter.dietaNacionalCompletaReal || 0)
            + (inter.dietaNacionalMediaReal || 0)
            + (inter.dietaExtrCompletaReal || 0)
            + (inter.dietaExtrMediaReal || 0);
        const dietasExentas = (inter.extraDietaCompleta || 0)
            + (inter.extraDietaMedia || 0)
            + (inter.extraDietaExtrCompleta || 0)
            + (inter.extraDietaExtrMedia || 0);
        const kmGravado = inter.kilometrajeReal || 0;
        const kmExento = inter.extraKilometraje || 0;

        const autoCalcEPSV = brutoMensual + atrasos + ticketComidaDev + proPExt + dietasGravadas + kmGravado;
        const autoEpsv = (ov.brutoMensual || ov.proPExt)
            ? (autoCalcEPSV * rates.epsv)
            : numOr(baseCalc.results?.epsvExact, autoCalcEPSV * rates.epsv);
        const epsv = ov.epsv
            ? numOr(currentResults.epsv, round2(autoEpsv))
            : autoEpsv;

        const ticketComidaDed = ov.ticketComidaDed
            ? numOr(currentResults.ticketComidaDed, ticketComidaDev)
            : ticketComidaDev;
        const autoValorDescEsp = cfg.descEspecieMode === 'fixed' ? numOr(cfg.valorDescEsp, 0) : epsv;
        const valorDescEsp = ov.dctoConceptosEspecie
            ? numOr(currentResults.dctoConceptosEspecie, round2(autoValorDescEsp))
            : autoValorDescEsp;

        const autoBaseIRPF = brutoMensual + atrasos + plusNoCotizable + teletrabajo
            + dietasGravadas + kmGravado + effectivePagaExtra + ajusteDevengado;
        const baseIRPF = ov.baseIRPF
            ? numOr(currentResults.baseIRPF, round2(autoBaseIRPF))
            : autoBaseIRPF;

        const totalDevengadoMensualSS = brutoMensual + atrasos + teletrabajo + epsv + ticketComidaDev
            + dietasGravadas + kmGravado + ajusteDevengado;
        const totalDevengadoMensual = totalDevengadoMensualSS + plusNoCotizable;
        const totalDevengado = totalDevengadoMensual + effectivePagaExtra;
        const remuneracionTotal = totalDevengado - teletrabajo;

        const autoBaseSS = (totalDevengadoMensualSS - teletrabajo) + proPExt;
        const totalBaseSS = ov.totalBaseSS
            ? numOr(currentResults.totalBaseSS, round2(autoBaseSS))
            : autoBaseSS;
        const baseATDes = ov.baseATDes
            ? numOr(currentResults.baseATDes, round2(totalBaseSS))
            : totalBaseSS;

        const mei = ov.mei
            ? numOr(currentResults.mei, round2(totalBaseSS * rates.mei))
            : round2(totalBaseSS * rates.mei);
        const contComunes = ov.contComunes
            ? numOr(currentResults.contComunes, round2(totalBaseSS * rates.contComunes))
            : round2(totalBaseSS * rates.contComunes);
        const formacion = ov.formacion
            ? numOr(currentResults.formacion, round2(baseATDes * rates.formacion))
            : round2(baseATDes * rates.formacion);
        const desempleo = ov.desempleo
            ? numOr(currentResults.desempleo, round2(baseATDes * rates.desempleo))
            : round2(baseATDes * rates.desempleo);
        const irpf = ov.irpf
            ? numOr(currentResults.irpf, round2(baseIRPF * (pIRPF / 100)))
            : round2(baseIRPF * (pIRPF / 100));

        const totalDeducciones = mei + contComunes + formacion + desempleo
            + irpf + epsv + ticketComidaDed + valorDescEsp + otrasDeducciones;
        const autoSueldoNeto = totalDevengado - totalDeducciones + dietasExentas + kmExento + otrosExentos;
        const sueldoNeto = ov.previsionNeto
            ? numOr(currentResults.previsionNeto, round2(autoSueldoNeto))
            : autoSueldoNeto;

        const tag = (k) => (ov[k] ? ' (editado)' : '');
        const breakdown = (baseCalc.breakdown || [])
            .filter((item) => !['bases', 'deducciones', 'neto'].includes(item.section))
            .map((item) => {
                if (item.section === 'devengos' && item.label.startsWith('Bruto mensual') && ov.brutoMensual) {
                    return { ...item, label: `Bruto mensual${tag('brutoMensual')}`, detail: `${brutoMensual.toFixed(2)} €` };
                }
                if (item.section === 'devengos' && item.label.startsWith('ProPEx') && ov.proPExt) {
                    return { ...item, label: `ProPEx${tag('proPExt')}`, detail: `${proPExt.toFixed(2)} €` };
                }
                if (item.section === 'devengos' && item.label.startsWith('Paga extra') && ov.pagaExtraBruta) {
                    return { ...item, label: `Paga extra${tag('pagaExtraBruta')}`, detail: `${effectivePagaExtra.toFixed(2)} €` };
                }
                if (item.section === 'devengos' && item.label === 'EPSV empresa' && ov.epsv) {
                    return { ...item, label: `EPSV empresa${tag('epsv')}`, detail: `${epsv.toFixed(2)} €` };
                }
                if (item.section === 'devengos' && item.label === 'Total devengado') {
                    return {
                        ...item,
                        detail: `bruto${atrasos ? ' + atrasos' : ''}${plusNoCotizable ? ' + plus IRPF' : ''}${(isExtra || effectivePagaExtra) ? ' + extra' : ''} + tele + EPSV + ticket + dietas/km gravados${ajusteDevengado !== 0 ? ` ${ajusteDevengado >= 0 ? '+' : '−'} ${Math.abs(ajusteDevengado).toFixed(2)} ajuste` : ''} = ${totalDevengado.toFixed(2)} €`
                    };
                }
                return item;
            });
        const push = (section, label, detail, highlight = false) => {
            breakdown.push({ section, label, detail, highlight });
        };

        push('bases', 'Remuneración total', `${remuneracionTotal.toFixed(2)} €`);
        push('bases', `Base SS${tag('totalBaseSS')}`, `${totalBaseSS.toFixed(2)} €`);
        push('bases', `Base A.T. y Des.${tag('baseATDes')}`, `${baseATDes.toFixed(2)} €`);
        push('bases', `Base IRPF total${tag('baseIRPF')}`, `${baseIRPF.toFixed(2)} €`);
        push('deducciones', `MEI${(!ov.mei && ov.totalBaseSS) ? ' (recalculado desde Base SS)' : tag('mei')}`, `${mei.toFixed(2)} €`);
        push('deducciones', `Cont. comunes${(!ov.contComunes && ov.totalBaseSS) ? ' (recalculado desde Base SS)' : tag('contComunes')}`, `${contComunes.toFixed(2)} €`);
        push('deducciones', `Formación${(!ov.formacion && (ov.baseATDes || ov.totalBaseSS)) ? ' (recalculado desde Base A.T.)' : tag('formacion')}`, `${formacion.toFixed(2)} €`);
        push('deducciones', `Desempleo${(!ov.desempleo && (ov.baseATDes || ov.totalBaseSS)) ? ' (recalculado desde Base A.T.)' : tag('desempleo')}`, `${desempleo.toFixed(2)} €`);
        push('deducciones', `IRPF total${(!ov.irpf && ov.baseIRPF) ? ' (recalculado desde Base IRPF)' : tag('irpf')}`, `${irpf.toFixed(2)} €`);
        push('deducciones', `EPSV (deducción)${tag('epsv')}`, `${epsv.toFixed(2)} €`);
        push('deducciones', `Ticket comida${tag('ticketComidaDed')}`, `${ticketComidaDed.toFixed(2)} €`);
        push('deducciones', `${cfg.descEspecieMode === 'fixed' ? 'Dcto. conceptos especie (fijo)' : 'Dcto. conceptos especie (= EPSV)'}${tag('dctoConceptosEspecie')}`, `${valorDescEsp.toFixed(2)} €`);
        if (otrasDeducciones !== 0) {
            push('deducciones', 'Otras deducciones / anticipos', `${otrasDeducciones.toFixed(2)} €`);
        }
        push('deducciones', 'Total deducciones', `${totalDeducciones.toFixed(2)} €`);
        if (otrosExentos !== 0) {
            push('neto', 'Otros abonos exentos', `+${otrosExentos.toFixed(2)} €`);
        }
        push('neto', `Neto total${ov.previsionNeto ? ' (manual)' : ' (recalculado)'}`,
            `${totalDevengado.toFixed(2)} − ${totalDeducciones.toFixed(2)}${(dietasExentas + kmExento + otrosExentos) > 0 ? ` + ${(dietasExentas + kmExento + otrosExentos).toFixed(2)} exentos` : ''} = ${sueldoNeto.toFixed(2)} €`,
            true
        );

        return {
            results: {
                previsionNeto: round2(sueldoNeto),
                baseIRPF: round2(baseIRPF),
                mei: round2(mei),
                contComunes: round2(contComunes),
                formacion: round2(formacion),
                desempleo: round2(desempleo),
                irpf: round2(irpf),
                epsv: round2(epsv),
                epsvExact: epsv,
                brutoMensual: round2(brutoMensual),
                pagaExtraBruta: round2(effectivePagaExtra),
                proPExt: round2(proPExt),
                remuneracionTotal: round2(remuneracionTotal),
                totalDevengado: round2(totalDevengado),
                totalBaseSS: round2(totalBaseSS),
                baseATDes: round2(baseATDes),
                ticketComidaDed: round2(ticketComidaDed),
                dctoConceptosEspecie: round2(valorDescEsp),
                totalDeducciones: round2(totalDeducciones)
            },
            breakdown,
            intermediate: baseCalc.intermediate
        };
    }

    createMonthRecord(year, month, inputs = null) {
        return {
            year,
            month,
            inputs: inputs || this.emptyInputs(year),
            results: this.emptyResults(),
            manualOverrides: {},
            breakdown: [],
            linkedTransactionId: null,
            calculatedAt: null
        };
    }

    async getMonthlyPayroll(db, month, year) {
        return db.getPayrollByMonth(month, year);
    }

    async getAllPayrolls(db) {
        const all = await db.getAll('payroll');
        return (all || []).sort((a, b) => (a.year * 12 + a.month) - (b.year * 12 + b.month));
    }

    async getPayrollHistory(db, year) {
        const all = await db.getAll('payroll');
        return all
            .filter((p) => p.year === year)
            .sort((a, b) => a.month - b.month);
    }

    async saveMonthlyPayroll(db, payrollData) {
        return db.savePayroll(payrollData);
    }

    async deleteMonthlyPayroll(db, month, year) {
        return db.deletePayroll(month, year);
    }

    extractInputs(record, fallbackYear) {
        if (!record) return this.emptyInputs(fallbackYear);
        if (record.inputs && typeof record.inputs === 'object') {
            const raw = record.inputs;
            const merged = {
                ...this.emptyInputs(record.year ?? fallbackYear),
                ...raw
            };
            if (raw.dietaCompletaDias == null && raw.diasDietaCompleta != null) merged.dietaCompletaDias = raw.diasDietaCompleta;
            if (raw.dietaMediaDias == null && raw.diasDietaMedia != null) merged.dietaMediaDias = raw.diasDietaMedia;
            if (raw.dietaExtrCompletaDias == null && raw.diasDietaExtranjeraCompleta != null) merged.dietaExtrCompletaDias = raw.diasDietaExtranjeraCompleta;
            if (raw.dietaExtrMediaDias == null && raw.diasDietaExtranjeraMedia != null) merged.dietaExtrMediaDias = raw.diasDietaExtranjeraMedia;
            if (raw.kilometros == null && raw.kilometraje != null) merged.kilometros = raw.kilometraje;
            if (raw.upGourmet == null && raw.ticketComida != null) merged.upGourmet = raw.ticketComida;
            merged.rateOverrides = { ...(raw.rateOverrides || {}) };
            return merged;
        }
        return {
            ...this.emptyInputs(record.year ?? fallbackYear),
            sueldoBrutoAnual: record.gross?.annual || 0
        };
    }

    /** Limpia ajustes puntuales de un solo mes al heredar datos al mes siguiente */
    inheritInputsForNextMonth(prevRecord, targetYear) {
        const base = this.extractInputs(prevRecord, targetYear);
        return {
            ...base,
            atrasos: 0,
            plusNoCotizable: 0,
            otrosExentos: 0,
            otrasDeducciones: 0,
            ajusteDevengado: 0,
            brutoMensualOverride: null,
            proPExtOverride: null,
            pagaExtraOverride: null,
            rateOverrides: {}
        };
    }

    findPreviousPayroll(allPayrolls, year, month) {
        const targetIndex = Number(year) * 12 + Number(month);
        let best = null;
        let bestIndex = -Infinity;
        for (const p of (allPayrolls || [])) {
            const idx = Number(p.year) * 12 + Number(p.month);
            if (!Number.isFinite(idx) || idx >= targetIndex) continue;
            if (idx > bestIndex) {
                best = p;
                bestIndex = idx;
            }
        }
        return best;
    }

    /**
     * Forma legacy para proyección de cuentas / declaración:
     * { gross.monthly, neto.final, irpf.retencion, epsv.contribution, cotizaciones.total }
     */
    toLegacyShape(record) {
        if (!record) return null;
        // Legacy shape antiguo
        if (record.gross && record.neto) return record;

        const r = record.results || {};
        const cot = (r.mei || 0) + (r.contComunes || 0) + (r.formacion || 0) + (r.desempleo || 0);
        const bruto = r.brutoMensual != null
            ? r.brutoMensual
            : (record.inputs?.sueldoBrutoAnual || 0) / 14;

        return {
            ...record,
            month: record.month,
            year: record.year,
            gross: {
                annual: record.inputs?.sueldoBrutoAnual || 0,
                monthly: bruto,
                numPayments: 14
            },
            cotizaciones: {
                contingenciasComunes: r.contComunes || 0,
                desempleo: r.desempleo || 0,
                formacion: r.formacion || 0,
                mei: r.mei || 0,
                total: cot
            },
            irpf: {
                retencion: r.irpf || 0,
                base: r.baseIRPF || 0
            },
            epsv: {
                contribution: r.epsv || 0
            },
            neto: {
                final: r.previsionNeto != null ? r.previsionNeto : 0
            }
        };
    }

    async getPayrollHistoryLegacy(db, year) {
        const list = await this.getPayrollHistory(db, year);
        return list.map((p) => this.toLegacyShape(p)).filter(Boolean);
    }
}

if (typeof window !== 'undefined') {
    window.PayrollManager = PayrollManager;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PayrollManager;
}

// tolls.js — Tarifas peaje Interbiak AP8–AP1 (ligeros)
class TollsManager {
    constructor() {
        this.SETTING_TARIFFS = 'tollTariffs';
        this.SETTING_FAVORITES = 'tollFavorites';
        this.SETTING_CUSTOM_ROUTES = 'tollCustomRoutes';
        /** @type {{ years: Record<string, { stations: string[], prices: Record<string, number>, source?: string, importedAt?: string }> }} */
        this.tariffs = { years: {} };
        /** @type {{ from: string, to: string }[]} */
        this.favorites = [];
        /** @type {{ id: string, from: string, to: string, price: number|null, updatedAt?: string }[]} */
        this.customRoutes = [];
    }

    routeKey(from, to) {
        return `${from}|${to}`;
    }

    _normalizeStationText(val) {
        return String(val || '').trim();
    }

    _normalizeCustomRoute(item) {
        if (!item || typeof item !== 'object') return null;
        const from = this._normalizeStationText(item.from);
        const to = this._normalizeStationText(item.to);
        if (!from || !to) return null;
        const rawPrice = item.price !== '' && item.price != null ? parseFloat(item.price) : null;
        const price = Number.isFinite(rawPrice) && rawPrice >= 0 ? Math.round(rawPrice * 100) / 100 : null;
        return {
            id: item.id ? String(item.id) : `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            from,
            to,
            price,
            updatedAt: item.updatedAt || new Date().toISOString()
        };
    }

    async load(db) {
        const rawRow = await db.getSetting(this.SETTING_TARIFFS);
        const raw = rawRow?.value ?? null;
        if (raw && typeof raw === 'object' && raw.years) {
            this.tariffs = raw;
        } else if (raw && raw.year && raw.prices) {
            this.tariffs = {
                years: {
                    [String(raw.year)]: {
                        stations: raw.stations || [],
                        prices: raw.prices || {},
                        source: raw.source,
                        importedAt: raw.importedAt
                    }
                }
            };
        } else {
            this.tariffs = { years: {} };
        }
        const favsRow = await db.getSetting(this.SETTING_FAVORITES);
        const favs = favsRow?.value;
        this.favorites = Array.isArray(favs) ? favs : [];

        const customRow = await db.getSetting(this.SETTING_CUSTOM_ROUTES);
        const customRaw = customRow?.value;
        this.customRoutes = Array.isArray(customRaw)
            ? customRaw.map((r) => this._normalizeCustomRoute(r)).filter(Boolean)
            : [];
    }

    async saveTariffs(db) {
        await db.setSetting(this.SETTING_TARIFFS, this.tariffs);
    }

    async saveFavorites(db) {
        await db.setSetting(this.SETTING_FAVORITES, this.favorites);
    }

    async saveCustomRoutes(db) {
        await db.setSetting(this.SETTING_CUSTOM_ROUTES, this.customRoutes);
    }

    getCustomRoutes() {
        return [...this.customRoutes];
    }

    findCustomRouteById(id) {
        if (!id) return null;
        return this.customRoutes.find((r) => String(r.id) === String(id)) || null;
    }

    findCustomRoute(from, to) {
        const f = this._normalizeStationText(from).toLowerCase();
        const t = this._normalizeStationText(to).toLowerCase();
        if (!f || !t) return null;
        return this.customRoutes.find((r) => r.from.toLowerCase() === f && r.to.toLowerCase() === t) || null;
    }

    async upsertCustomRoute(db, { id = null, from, to, price = null } = {}) {
        const cleanFrom = this._normalizeStationText(from);
        const cleanTo = this._normalizeStationText(to);
        if (!cleanFrom || !cleanTo) {
            throw new Error('Indica origen y destino');
        }
        const numPrice = price !== '' && price != null ? parseFloat(price) : null;
        const cleanPrice = Number.isFinite(numPrice) && numPrice >= 0 ? Math.round(numPrice * 100) / 100 : null;
        const now = new Date().toISOString();

        let existing = id ? this.findCustomRouteById(id) : null;
        if (!existing) existing = this.findCustomRoute(cleanFrom, cleanTo);

        if (existing) {
            existing.from = cleanFrom;
            existing.to = cleanTo;
            existing.price = cleanPrice;
            existing.updatedAt = now;
            await this.saveCustomRoutes(db);
            return { route: { ...existing }, action: 'updated' };
        }

        const created = this._normalizeCustomRoute({
            id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            from: cleanFrom,
            to: cleanTo,
            price: cleanPrice,
            updatedAt: now
        });
        this.customRoutes.push(created);
        await this.saveCustomRoutes(db);
        return { route: { ...created }, action: 'created' };
    }

    async updateCustomRoutePrice(db, id, price) {
        const target = this.findCustomRouteById(id);
        if (!target) return null;
        const numPrice = price !== '' && price != null ? parseFloat(price) : null;
        const cleanPrice = Number.isFinite(numPrice) && numPrice >= 0 ? Math.round(numPrice * 100) / 100 : null;
        target.price = cleanPrice;
        target.updatedAt = new Date().toISOString();
        await this.saveCustomRoutes(db);
        return { ...target };
    }

    async deleteCustomRoute(db, id) {
        const before = this.customRoutes.length;
        this.customRoutes = this.customRoutes.filter((r) => String(r.id) !== String(id));
        if (this.customRoutes.length !== before) {
            await this.saveCustomRoutes(db);
            return true;
        }
        return false;
    }

    getYearData(year) {
        return this.tariffs.years[String(year)] || null;
    }

    hasTariffs(year) {
        const data = this.getYearData(year);
        return !!(data && data.prices && Object.keys(data.prices).length);
    }

    getImportedYears() {
        return Object.keys(this.tariffs?.years || {})
            .map((y) => parseInt(y, 10))
            .filter((y) => Number.isFinite(y) && this.hasTariffs(y))
            .sort((a, b) => b - a);
    }

    hasAnyTariffsOtherThan(year) {
        const target = Number(year);
        return this.getImportedYears().some((y) => y !== target);
    }

    getStations(year) {
        const data = this.getYearData(year);
        if (!data) return [];
        if (data.stations?.length) return [...data.stations].sort((a, b) => a.localeCompare(b, 'es'));
        const set = new Set();
        Object.keys(data.prices || {}).forEach((k) => {
            const [a, b] = k.split('|');
            if (a) set.add(a);
            if (b) set.add(b);
        });
        return [...set].sort((a, b) => a.localeCompare(b, 'es'));
    }

    getPrice(year, from, to) {
        if (!from || !to || from === to) return null;
        const data = this.getYearData(year);
        if (!data?.prices) return null;
        const direct = data.prices[this.routeKey(from, to)];
        if (typeof direct === 'number') return direct;
        const reverse = data.prices[this.routeKey(to, from)];
        if (typeof reverse === 'number') return reverse;
        return null;
    }

    setYearTariffs(year, payload) {
        this.tariffs.years[String(year)] = {
            stations: payload.stations || [],
            prices: payload.prices || {},
            source: payload.source || 'import',
            importedAt: new Date().toISOString()
        };
    }

    clearYear(year) {
        delete this.tariffs.years[String(year)];
    }

    countRoutes(year) {
        const data = this.getYearData(year);
        return data?.prices ? Object.keys(data.prices).length : 0;
    }

    isFavorite(from, to) {
        return this.favorites.some((f) => f.from === from && f.to === to);
    }

    async toggleFavorite(db, from, to) {
        if (!from || !to || from === to) return false;
        const idx = this.favorites.findIndex((f) => f.from === from && f.to === to);
        if (idx >= 0) {
            this.favorites.splice(idx, 1);
        } else {
            this.favorites.push({ from, to });
        }
        await this.saveFavorites(db);
        return idx < 0;
    }

    parseJsonImport(text, fallbackYear) {
        const data = JSON.parse(text);
        if (data.years && typeof data.years === 'object') {
            return { multi: true, data };
        }
        const year = data.year || fallbackYear;
        if (!data.prices || typeof data.prices !== 'object') {
            throw new Error('JSON inválido: falta "prices"');
        }
        const prices = {};
        Object.entries(data.prices).forEach(([k, v]) => {
            const num = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
            if (Number.isFinite(num) && k.includes('|')) prices[k] = Math.round(num * 100) / 100;
        });
        if (!Object.keys(prices).length) throw new Error('No hay precios válidos en el JSON');
        const stations = Array.isArray(data.stations) && data.stations.length
            ? data.stations
            : this._stationsFromPrices(prices);
        return {
            multi: false,
            year,
            payload: { stations, prices, source: 'json' }
        };
    }

    _stationsFromPrices(prices) {
        const set = new Set();
        Object.keys(prices).forEach((k) => {
            const [a, b] = k.split('|');
            if (a) set.add(a);
            if (b) set.add(b);
        });
        return [...set];
    }

    _parseEuro(str) {
        const n = parseFloat(String(str).replace(',', '.'));
        return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
    }

    async extractPdfItems(arrayBuffer) {
        if (typeof pdfjsLib === 'undefined') {
            throw new Error('pdf.js no está cargado');
        }
        if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
        }
        let pdf;
        try {
            pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        } catch (err) {
            console.warn('pdf.js worker falló, reintentando en hilo principal:', err);
            pdf = await pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true }).promise;
        }
        const items = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            content.items.forEach((item) => {
                const str = (item.str || '').trim();
                if (!str) return;
                items.push({
                    str,
                    x: item.transform[4],
                    y: item.transform[5],
                    page: i
                });
            });
        }
        return { items, numPages: pdf.numPages };
    }

    /**
     * Parser de la matriz Interbiak AP8-AP1:
     * columnas = SALIDAS (cabecera), filas = ENTRADAS, valores = Arinak-Ligeros.
     */
    parseInterbiakMatrix(items, fallbackYear) {
        const yearItem = items.find((i) => /01\/01\/(20\d{2})|01-01-(20\d{2})|(20\d{2})\/01\/01/.test(i.str));
        let detectedYear = fallbackYear;
        if (yearItem) {
            const m = yearItem.str.match(/(20\d{2})/);
            if (m) detectedYear = parseInt(m[1], 10);
        }

        const page1 = items.filter((i) => i.page === 1);
        if (!page1.some((i) => /Arinak-Ligeros/i.test(i.str))) {
            throw new Error('No se encontró la fila Arinak-Ligeros en el PDF. ¿Es el PDF AP8-AP1 de Interbiak?');
        }

        // Columnas (salidas): bandas superiores con nombres de estación
        const skipCol = /Mendebaldeko|Sarrerak|Vitoria|Donostia\)|^\(|IRTEERAK|SALIDAS|cuant|bidesaria|pejaes|BEZ|iva|incluido|euro/i;
        const colRaw = page1
            .filter((i) => i.y >= 745 && i.y <= 775 && i.x > 155 && !skipCol.test(i.str))
            .sort((a, b) => a.x - b.x);

        const columns = [];
        for (const c of colRaw) {
            if (columns.length && Math.abs(columns[columns.length - 1].x - c.x) < 8) continue;
            columns.push({ name: this._normalizeStation(c.str), x: c.x });
        }

        if (columns.length < 8) {
            throw new Error('No se pudieron leer las columnas (salidas) del PDF.');
        }

        // Filas (entradas): etiquetas a la izquierda
        const skipRow = /Arinak|Astun|Pesad|Ligeros|SARRERAK|ENTRADAS|Mendeb|bidesaria|cuant|pejaes|BEZ|iva|^\(/i;
        const rowRaw = page1
            .filter((i) => i.x < 110 && i.y > 390 && i.y < 745 && !skipRow.test(i.str))
            .sort((a, b) => b.y - a.y);

        const rows = [];
        for (const r of rowRaw) {
            if (rows.length && Math.abs(rows[rows.length - 1].y - r.y) < 8) continue;
            rows.push({ name: this._normalizeStation(r.str), y: r.y });
        }

        const ligeros = page1
            .filter((i) => /^Arinak-Ligeros$/i.test(i.str) && i.y > 390 && i.y < 750)
            .sort((a, b) => b.y - a.y);

        if (ligeros.length < 5 || rows.length < 5) {
            throw new Error('Matriz incompleta: faltan filas de ligeros o estaciones.');
        }

        // Emparejar por orden vertical (misma cantidad o min)
        const n = Math.min(ligeros.length, rows.length);
        const prices = {};
        const stations = new Set();

        for (let i = 0; i < n; i++) {
            const from = rows[i].name;
            if (!from) continue;
            stations.add(from);
            const y = ligeros[i].y;
            const nums = page1
                .filter((it) => Math.abs(it.y - y) < 2.8 && /^\d{1,3}[,.]\d{2}$/.test(it.str))
                .sort((a, b) => a.x - b.x);

            for (const num of nums) {
                let best = null;
                let bestDist = Infinity;
                for (const col of columns) {
                    const d = Math.abs(col.x - num.x);
                    if (d < bestDist) {
                        bestDist = d;
                        best = col;
                    }
                }
                if (!best || bestDist > 20) continue;
                const to = best.name;
                const amount = this._parseEuro(num.str);
                if (amount == null || from === to) continue;
                // Incluir 0.00 (trayecto sin peaje) para que el par exista
                prices[this.routeKey(from, to)] = amount;
                stations.add(to);
            }
        }

        const routeCount = Object.keys(prices).length;
        if (routeCount < 20) {
            throw new Error(
                `Solo se extrajeron ${routeCount} trayectos. Comprueba que el PDF sea «Bidesariak AP8-AP1» oficial.`
            );
        }

        return {
            year: detectedYear || fallbackYear,
            payload: {
                stations: [...stations].sort((a, b) => a.localeCompare(b, 'es')),
                prices,
                source: 'pdf'
            }
        };
    }

    /** Fallback textual si la matriz por coordenadas falla en otra plantilla */
    parseInterbiakPdfText(text, year) {
        const normalized = text.replace(/\u00a0/g, ' ').replace(/\r/g, '');
        const yearMatch = normalized.match(/01\/01\/(20\d{2})/) || normalized.match(/\b(20\d{2})\b/);
        const detectedYear = yearMatch ? parseInt(yearMatch[1], 10) : year;

        const prices = {};
        const stationsFound = new Set();
        const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

        for (const line of lines) {
            if (!/Arinak-Ligeros|Ligeros/i.test(line) || /Astun|Pesad/i.test(line)) continue;
            const amounts = [...line.matchAll(/(\d{1,3})[,.](\d{2})/g)].map((m) =>
                parseFloat(`${m[1]}.${m[2]}`)
            );
            if (amounts.length < 3) continue;
            // Sin columnas fiables en texto plano: no inventar pares
        }

        if (Object.keys(prices).length < 5) {
            throw new Error(
                'No se pudo leer la matriz del PDF. Usa el PDF oficial AP8-AP1 o importa un JSON { year, prices }.'
            );
        }

        return {
            year: detectedYear || year,
            payload: {
                stations: [...stationsFound].sort((a, b) => a.localeCompare(b, 'es')),
                prices,
                source: 'pdf-text'
            }
        };
    }

    _normalizeStation(name) {
        if (!name) return '';
        let s = name.replace(/\s+/g, ' ').trim();
        s = s.replace(/^\d+[\.)]\s*/, '');
        const map = {
            'accesos oeste': 'Accesos Oeste',
            'acceso oeste': 'Accesos Oeste',
            'eibar e.': 'Eibar E.',
            'eibar e': 'Eibar E.',
            eibar: 'Eibar E.',
            'arrasate-mondragon': 'Arrasate-Mondragón',
            'arrasate-mondragón': 'Arrasate-Mondragón',
            mondragon: 'Arrasate-Mondragón',
            'etxabarri-ibiña': 'Etxabarri-Ibiña',
            'etxabarri-ibina': 'Etxabarri-Ibiña',
            'zestoa-zumaia': 'Zestoa-Zumaia',
            'zarautz m/o.': 'Zarautz M/O.',
            'zarautz m/o': 'Zarautz M/O.',
            'zarautz bar': 'Zarautz Bar',
            'bergara i/n': 'Bergara I/N',
            'bergara h/s': 'Bergara H/S',
            'amorebieta-etxano': 'Amorebieta-Etxano',
            abadiño: 'Abadiño',
            abadino: 'Abadiño'
        };
        const key = s.toLowerCase();
        if (map[key]) return map[key];
        return s;
    }

    async importFile(db, file, year) {
        const buf = await file.arrayBuffer();
        const name = (file.name || '').toLowerCase();
        let result;

        if (name.endsWith('.json') || file.type === 'application/json') {
            const text = new TextDecoder().decode(buf);
            const parsed = this.parseJsonImport(text, year);
            if (parsed.multi) {
                this.tariffs = parsed.data;
                await this.saveTariffs(db);
                return { multi: true, years: Object.keys(parsed.data.years || {}) };
            }
            result = parsed;
        } else {
            const { items } = await this.extractPdfItems(buf);
            try {
                result = this.parseInterbiakMatrix(items, year);
            } catch (matrixErr) {
                console.warn('Matrix parse failed, trying text fallback:', matrixErr);
                // Reconstruir texto por líneas para el fallback
                const byY = new Map();
                items.forEach((it) => {
                    const y = Math.round(it.y);
                    if (!byY.has(y)) byY.set(y, []);
                    byY.get(y).push(it);
                });
                const text = [...byY.keys()]
                    .sort((a, b) => b - a)
                    .map((y) => byY.get(y).sort((a, b) => a.x - b.x).map((s) => s.str).join(' '))
                    .join('\n');
                try {
                    result = this.parseInterbiakPdfText(text, year);
                } catch (textErr) {
                    throw matrixErr;
                }
            }
        }

        this.setYearTariffs(result.year, result.payload);
        await this.saveTariffs(db);
        return {
            multi: false,
            year: result.year,
            routes: Object.keys(result.payload.prices).length,
            stations: result.payload.stations.length,
            source: result.payload.source
        };
    }
}

window.TollsManager = TollsManager;

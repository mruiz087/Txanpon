// App.js - Lógica principal de la aplicación
class FinanzasApp {
    constructor() {
        try {
            console.log('Constructor FinanzasApp: Inicializando componentes...');
            
            this.db = null;
            
            console.log('Constructor FinanzasApp: Creando CategoriesManager...');
            this.categoriesManager = new CategoriesManager();
            
            console.log('Constructor FinanzasApp: Creando TaxEngineBizkaia...');
            this.taxEngine = new TaxEngineBizkaia();
            
            console.log('Constructor FinanzasApp: Creando BackupManager...');
            this.backupManager = new BackupManager();

            console.log('Constructor FinanzasApp: Creando AccountsManager...');
            this.accountsManager = new AccountsManager();

            console.log('Constructor FinanzasApp: Creando PayrollManager...');
            this.payrollManager = new PayrollManager();

            console.log('Constructor FinanzasApp: Creando RentalManager...');
            this.rentalManager = new RentalManager();
            
            this.currentView = 'registro';
            this.currentYear = new Date().getFullYear();
            this.currentMonth = new Date().getMonth() + 1;
            this.mesViewScope = 'full'; // 'full' | 'toToday'
            this.statsMode = 'month'; // 'month' | 'year'
            this.statsDrillGroupId = null;
            this.nominasMonth = new Date().getMonth() + 1;
            this.nominasMode = 'month'; // 'month' | 'sheet'
            this.nominasSheetShowParams = false;
            this.nominasSheetCollapsed = { cuantias: true, devengos: true, datos: true, deducciones: true, neto: true };
            this.tollsManager = typeof TollsManager !== 'undefined' ? new TollsManager() : null;
            this.demoManager = typeof DemoDataManager !== 'undefined' ? new DemoDataManager() : null;
            this._statsMonthCatsChart = null;
            this._statsYearTrendChart = null;
            this._statsYearTopChart = null;
            this.transferJointFunding = 'mine'; // 'mine' | 'shared'
            this.lastUsedAccountId = null;
            this.selectedProjectionAccountId = null;
            this._categoryListenersBound = false;
            this.editingTransactionId = null;
            this.collapsedAnnualGroups = new Set();
            this.anioSearchQuery = '';
            this.nominasSheetSearchQuery = '';
            this.expandedAccountIds = new Set();
            this.accountsFilter = 'active';
            this._warnedMissingTollYears = new Set();
            this._annualCellContext = null;
            this.returnToViewAfterMovement = null;
            this.activeCategoryTab = 'expenses';
            this.categorySearchQuery = '';
            this.recentTxFilter = 'all';
            this.recentTxSearchQuery = '';
            this.recentTxShowAll = false;
            this.historialFilters = {
                search: '',
                type: 'all',
                accountId: '',
                category: '',
                subcategory: '',
                dateFrom: '',
                dateTo: '',
                amountMin: '',
                amountMax: '',
                recurringOnly: false,
                sort: 'date_desc'
            };
            this.historialSelectedIds = new Set();
            this.historialPageLimit = 80;
            this.recurrentesFilter = 'active';
            this._recurrentesEditingId = null;
            this._simBaseline = null;
            this._accountBalancesCache = {};
            this._lastDeclarationSummary = null;
            this.activeMobileSummaryTab = 'anio';
            this._subRowCounter = 0;
            this._reassignContext = null;
            this._expenseCategoriesCache = [];
            this._incomeCategoriesCache = [];
            this.autoBackupIntervalId = null;
            this._sessionEncryptionPassword = '';
            this._undoStack = [];
            this.driveSync = typeof DriveSyncManager !== 'undefined' ? new DriveSyncManager() : null;
            
            // Estado de la aplicación
            this.state = {
                transactions: [],
                categories: [],
                accounts: [],
                settings: []
            };
            this._knownPayrollYears = [];
            
            console.log('Constructor FinanzasApp: Todos los componentes inicializados correctamente');
        } catch (error) {
            console.error('Error en constructor FinanzasApp:', error);
            console.error('Stack trace:', error.stack);
            throw error;
        }
    }

    // Inicializar aplicación
    async init() {
        try {
            console.log('Iniciando aplicación...');

            // Ocultar pantalla de carga
            setTimeout(() => {
                const loadingScreen = document.getElementById('loadingScreen');
                if (loadingScreen) {
                    loadingScreen.style.display = 'none';
                }
            }, 1000);

            console.log('Paso 1: Inicializando base de datos...');
            // Inicializar base de datos
            this.db = new DatabaseManager();
            await this.db.init();
            console.log('Base de datos inicializada');

            console.log('Paso 2: Inicializando categorías...');
            // Inicializar categorías
            await this.categoriesManager.initializeCategories(this.db);
            console.log('Categorías inicializadas');

            console.log('Paso 3: Cargando datos iniciales...');
            // Cargar datos iniciales
            await this.loadInitialData();
            console.log('Datos iniciales cargados');

            if (this.driveSync) {
                this.driveSync.attach(this);
                this.driveSync.updateStatusUI();
                if (this.driveSync.isEnabled()) {
                    try {
                        await this.driveSync.pullIfNewer();
                    } catch (syncErr) {
                        console.warn('Sync Drive al iniciar:', syncErr);
                    }
                    this.driveSync.updateStatusUI();
                }
            }

            console.log('Paso 4: Configurando event listeners...');
            this.setupEventListeners();
            this.setupCategoryEventListeners();
            this.setupFixedTopBar();
            console.log('Event listeners configurados');

            console.log('Paso 5: Inicializando Lucide icons...');
            // Inicializar Lucide icons
            if (typeof lucide !== 'undefined') {
                lucide.createIcons();
                console.log('Lucide icons inicializados');
            } else {
                console.warn('Lucide no está definido');
            }

            console.log('Paso 6: Cargando vista inicial...');
            const startupView = this.resolveEffectiveStartupView();
            await this.showView(startupView);
            console.log('Vista inicial cargada:', startupView);

            console.log('Aplicación inicializada correctamente');
        } catch (error) {
            console.error('Error inicializando aplicación:', error);
            console.error('Stack trace:', error.stack);
            this.showToast('Error al inicializar la aplicación: ' + error.message, 'error');
        }
    }

    // Cargar datos iniciales
    async loadInitialData() {
        try {
            this.state.transactions = await this.db.getAll('transactions');
            this.state.categories = await this.db.getCategories();
            this.state.accounts = await this.accountsManager.getAccounts(this.db);
            const rawSettings = await this.db.getAll('settings');
            if (rawSettings.some((s) => s.key === 'encryptionPassword')) {
                await this.db.delete('settings', 'encryptionPassword').catch(() => {});
            }
            this.state.settings = rawSettings.filter((s) => s.key !== 'encryptionPassword');

            if (this.tollsManager) {
                await this.tollsManager.load(this.db);
            }
            if (this.payrollManager) {
                await this.payrollManager.loadConfig(this.db);
            }

            // Cargar configuración por defecto
            if (this.state.settings.length === 0) {
                await this.loadDefaultSettings();
            }

            // Si no hay cuentas, crear una por defecto
            if (this.state.accounts.length === 0) {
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
                const newId = await this.db.addAccount(defaultAccount);
                this.state.accounts = [{ ...defaultAccount, id: newId }];
            }

            // Si la base de datos no tiene movimientos aún, sembrar datos demo solo si no se descartaron previamente
            const demoDismissed = this.isSettingTruthy('demoSeedDismissed');
            if (this.state.transactions.length === 0 && this.demoManager && !this._demoSeedAttempted && !demoDismissed) {
                this._demoSeedAttempted = true;
                try {
                    await this.demoManager.seedFictionalData(this);
                    return;
                } catch (demoErr) {
                    console.error('Error sembrando datos demo:', demoErr);
                }
            }

            // Restaurar año fiscal activo desde settings
            const savedYearRaw = this.getSettingValue('currentYear');
            const savedYear = parseInt(savedYearRaw, 10);
            if (Number.isFinite(savedYear) && savedYear >= 1900 && savedYear <= 2100) {
                this.currentYear = savedYear;
            }
            if (this.accountsManager) this.accountsManager.currentYear = this.currentYear;
            if (this.taxEngine) this.taxEngine.currentYear = this.currentYear;
            if (this.rentalManager) this.rentalManager.currentYear = this.currentYear;

            // Cachear años con nóminas guardadas para poblar el selector de años
            try {
                const payrollRows = await this.db.getAll('payroll');
                this._knownPayrollYears = [...new Set(
                    (payrollRows || []).map((p) => parseInt(p?.year, 10)).filter((y) => Number.isFinite(y))
                )];
            } catch (_) {
                this._knownPayrollYears = [];
            }

            // Actualizar selects de categorías y cuentas
            await this.updateCategorySelectors();
            await this.updateAccountSelectors({ forceDefaultForType: 'gasto' });

            // Sync year selector with app year
            this.populateYearSelector();
            this.syncProjectionPreferencesToManager();
            this.updateFeatureNavVisibility();
            this.renderQuickTemplatesBar();
            window.mathInput?.setEnabled(this.isSettingTruthy('mathExpressionsEnabled'));
            this.updateRegistroMathHint();

            const isDemo = await this.demoManager?.isDemoActive(this.db);
            this.demoManager?.updateBannerUI(isDemo);

            // Aplicar tema desde settings / localStorage
            const darkSetting = this.getSettingValue('darkMode');
            const preferDark = darkSetting === true || darkSetting === 'true' || localStorage.getItem('theme') === 'dark';
            if (window.ui) {
                window.ui.applyTheme(preferDark ? 'dark' : 'light');
            } else {
                document.documentElement.classList.toggle('dark', preferDark);
            }
        } catch (error) {
            console.error('Error cargando datos iniciales:', error);
            this.populateYearSelector();
        }
    }

    // Cargar configuración por defecto
    async loadDefaultSettings() {
        const defaultSettings = [
            { key: 'currency', value: 'EUR' },
            { key: 'dateFormat', value: 'DD/MM/YYYY' },
            { key: 'autoBackup', value: false },
            { key: 'accountCoherenceEnabled', value: true },
            { key: 'darkMode', value: false },
            { key: 'showNominasTab', value: false },
            { key: 'showDeclaracionTab', value: false },
            { key: 'mathExpressionsEnabled', value: false },
            { key: 'payrollEpsvMode', value: 'mixed' },
            { key: 'currentYear', value: this.currentYear.toString() }
        ];

        for (const setting of defaultSettings) {
            await this.db.setSetting(setting.key, setting.value);
        }

        this.state.settings = defaultSettings;
    }

    // Configurar event listeners
    /** Compatibilidad: layout fijo gestionado por CSS App Shell */
    setupFixedTopBar() {
        // Sin cálculo dinámico de spacer para evitar saltos de layout
    }

    openMobileMoreSheet() {
        const sheet = document.getElementById('mobileMoreSheet');
        if (!sheet) return;
        this.updateFeatureNavVisibility();
        sheet.classList.remove('hidden');
        this.refreshMobileMoreSummaryPreviews();
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    closeMobileMoreSheet() {
        document.getElementById('mobileMoreSheet')?.classList.add('hidden');
    }

    async toggleThemeFromUI() {
        const isDark = window.ui
            ? window.ui.toggleTheme() === 'dark'
            : (() => {
                const next = !document.documentElement.classList.contains('dark');
                document.documentElement.classList.toggle('dark', next);
                localStorage.setItem('theme', next ? 'dark' : 'light');
                return next;
            })();

        const darkToggle = document.getElementById('darkMode');
        if (darkToggle) darkToggle.checked = isDark;

        if (this.db) {
            await this.db.setSetting('darkMode', isDark);
            const idx = this.state.settings.findIndex(s => s.key === 'darkMode');
            if (idx >= 0) this.state.settings[idx].value = isDark;
            else this.state.settings.push({ key: 'darkMode', value: isDark });
        }

        if (this.currentView === 'estadisticas') {
            await this.loadEstadisticasView();
        } else if (this.currentView === 'cuentas') {
            await this.loadProjectionData();
        }
    }

    setupEventListeners() {
        // Navegación (sidebar + bottom bar + mobile sheet)
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const view = e.currentTarget.dataset.view;
                this.closeMobileMoreSheet();
                this.showView(view);
            });
        });

        // Mobile "Más" bottom sheet & read-only summaries
        document.getElementById('mobileMoreBtn')?.addEventListener('click', () => this.openMobileMoreSheet());
        document.getElementById('mobileMoreBackdrop')?.addEventListener('click', () => this.closeMobileMoreSheet());
        document.getElementById('mobileMoreCloseBtn')?.addEventListener('click', () => this.closeMobileMoreSheet());
        document.querySelectorAll('.mobile-summary-trigger').forEach((btn) => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.mobileSummary;
                if (tab) this.openMobileSummary(tab);
            });
        });
        document.getElementById('mobileSummaryCloseBtn')?.addEventListener('click', () => this.closeMobileSummary());
        document.getElementById('mobileSummaryBackdrop')?.addEventListener('click', () => this.closeMobileSummary());
        document.getElementById('mobileSummaryTabs')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-summary-tab]');
            if (!btn || btn.classList.contains('hidden')) return;
            const tab = btn.dataset.summaryTab;
            if (tab) this.renderMobileSummaryContent(tab);
        });
        document.getElementById('mobileSyncBtn')?.addEventListener('click', () => {
            this.closeMobileMoreSheet();
            this.syncWithGoogleDrive();
        });
        document.getElementById('mobileRecurrentesBtn')?.addEventListener('click', () => {
            this.closeMobileMoreSheet();
            this.openRecurrentesModal();
        });
        document.getElementById('mobileSettingsBtn')?.addEventListener('click', () => {
            this.closeMobileMoreSheet();
            this.showSettingsModal();
        });

        // Tema rápido en sidebar y menú Más móvil
        document.getElementById('sidebarThemeBtn')?.addEventListener('click', () => this.toggleThemeFromUI());
        document.getElementById('mobileThemeBtn')?.addEventListener('click', () => {
            this.toggleThemeFromUI();
        });

        // Selector de año y gestor de ejercicios
        document.getElementById('yearSelector')?.addEventListener('change', (e) => {
            const parsed = parseInt(e.target.value, 10);
            if (!Number.isFinite(parsed)) return;
            this.setCurrentYear(parsed, { refresh: true });
        });
        document.getElementById('manageYearsBtn')?.addEventListener('click', () => {
            this.showFiscalYearModal();
        });
        document.getElementById('closeFiscalYearModal')?.addEventListener('click', () => {
            this.hideFiscalYearModal();
        });
        document.getElementById('fiscalYearModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'fiscalYearModal') this.hideFiscalYearModal();
        });
        document.getElementById('addFiscalYearBtn')?.addEventListener('click', () => {
            this.addFiscalYearFromModal();
        });
        document.getElementById('showArchivedYearsToggle')?.addEventListener('change', () => {
            this.renderFiscalYearModalList();
        });
        document.getElementById('cloneFiscalYearBtn')?.addEventListener('click', () => {
            this.handleCloneFiscalYear();
        });

        // Plantillas rápidas en Registro
        this.bindQuickTemplateEvents();

        // Formulario unificado
        document.getElementById('movimientoForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.addMovement();
        });

        document.getElementById('cancelEditMovementBtn')?.addEventListener('click', () => {
            const currentTipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value || 'gasto';
            this.returnToViewAfterMovement = null;
            this.resetMovementForm({ keepTipo: currentTipo });
        });

        // Selector de tipo de movimiento
        document.querySelectorAll('input[name="tipoMovimiento"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.toggleMovementFields(e.target.value);
            });
        });

        // Categorías dinámicas y pickers visuales de Registro
        document.getElementById('movimientoCategoria')?.addEventListener('change', async (e) => {
            await this.updateSubcategorySelector('movimientoSubcategoria', e.target.value, 'expense');
            this.syncRegistroPickerSelection();
            this.syncPeajePanelVisibility();
        });
        document.getElementById('movimientoSubcategoria')?.addEventListener('change', () => {
            this.syncRegistroPickerSelection();
            this.syncPeajePanelVisibility();
        });
        document.getElementById('movimientoTipoIngreso')?.addEventListener('change', () => {
            this.syncRegistroPickerSelection();
        });
        document.getElementById('registroCatSearch')?.addEventListener('input', () => {
            this.renderRegistroPartidaPicker();
        });

        // Gasto en pareja y selector de cuenta
        document.getElementById('movimientoGastoPareja')?.addEventListener('change', (e) => {
            const wrap = document.getElementById('movimientoParejaPctWrap');
            wrap?.classList.toggle('hidden', !e.target.checked);
            if (e.target.checked) {
                const pctInput = document.getElementById('movimientoParejaPct');
                if (pctInput && !pctInput.value) {
                    pctInput.value = this.getPartnerSharePercent();
                }
            }
        });
        document.getElementById('movimientoCuenta')?.addEventListener('change', () => {
            this.syncGastoParejaWithAccount();
            this.updateMovementBalancePreview();
        });

        // Restaurar año en Declaración Renta
        document.getElementById('rentaResetYearBtn')?.addEventListener('click', async () => {
            const ok = await this.showConfirm({
                title: `Restaurar año ${this.currentYear}`,
                message: `¿Restaurar los parámetros de IRPF y Alquiler del año ${this.currentYear} a los valores por defecto / heredados?`,
                confirmLabel: 'Restaurar'
            });
            if (!ok) return;
            await this.taxEngine.resetYearParams(this.db, this.currentYear);
            await this.rentalManager.resetYearConfig(this.db, this.currentYear);
            await this.loadDeclaracionView();
            this.showToast(`Parámetros de ${this.currentYear} restaurados`, 'info');
        });

        // Filtros de movimientos recientes en Registro
        document.getElementById('recentTxSearch')?.addEventListener('input', (e) => {
            this.recentTxSearchQuery = e.target.value.trim().toLowerCase();
            this.loadRecentTransactions();
        });
        document.getElementById('recentTxTypeFilter')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-tx-filter]');
            if (!btn) return;
            const filter = btn.dataset.txFilter;
            if (!filter || filter === this.recentTxFilter) return;
            this.recentTxFilter = filter;
            document.querySelectorAll('#recentTxTypeFilter .recent-filter-btn').forEach(b => {
                const active = b.dataset.txFilter === filter;
                b.className = active
                    ? 'recent-filter-btn flex-1 sm-flex-none min-w-0 truncate px-2 sm:px-2.5 py-1 text-xs font-semibold rounded-lg transition-all text-center bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10'
                    : 'recent-filter-btn flex-1 sm-flex-none min-w-0 truncate px-2 sm:px-2.5 py-1 text-xs font-medium rounded-lg transition-all text-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100';
            });
            this.loadRecentTransactions();
        });
        document.getElementById('recentTxToggleAllBtn')?.addEventListener('click', () => {
            this.recentTxShowAll = !this.recentTxShowAll;
            this.loadRecentTransactions();
        });

        // Hint de transferencia (complemento conjunta), saldo resultante y sync precio peaje custom
        const refreshMovementHints = () => {
            this.updateTransferHint();
            this.updateMovementBalancePreview();
        };
        document.getElementById('movimientoImporte')?.addEventListener('input', () => {
            refreshMovementHints();
            this.onCustomPeajeAmountInput();
        });
        document.getElementById('movimientoCuentaOrigen')?.addEventListener('change', refreshMovementHints);
        document.getElementById('movimientoCuentaDestino')?.addEventListener('change', () => {
            this.updateTransferJointFundingVisibility();
            refreshMovementHints();
        });
        document.getElementById('transferJointFunding')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-joint-funding]');
            if (!btn) return;
            const mode = btn.dataset.jointFunding;
            if (mode !== 'mine' && mode !== 'shared') return;
            this.transferJointFunding = mode;
            this.updateTransferJointFundingUI();
            refreshMovementHints();
        });

        // Recurrencia
        const recurToggle = document.getElementById('movimientoRecurrente');
        if (recurToggle) {
            recurToggle.addEventListener('change', () => this.toggleRecurrenceFields());
        }
        document.getElementById('movimientoFrecuencia')?.addEventListener('change', () => this.updateRecurrenceHint());
        document.getElementById('movimientoRecurrencias')?.addEventListener('input', () => this.updateRecurrenceHint());

        document.getElementById('movimientoFecha')?.addEventListener('change', () => {
            if (this.isPeajeCategorySelected()) this.refreshPeajeUI();
        });

        // Configuración
        document.getElementById('settingsBtn')?.addEventListener('click', () => {
            this.showSettingsModal();
        });

        document.getElementById('closeSettings')?.addEventListener('click', () => {
            this.hideSettingsModal();
        });

        // Eventos del modal de Cuenta
        this.bindProjectionConfigEvents();
        const addAccountBtn = document.getElementById('addAccountBtn');
        if (addAccountBtn) {
            addAccountBtn.addEventListener('click', () => {
                this.showAccountModal();
            });
        }
        const closeAccountModal = document.getElementById('closeAccountModal');
        if (closeAccountModal) {
            closeAccountModal.addEventListener('click', () => {
                this.hideAccountModal();
            });
        }
        const cancelAccountBtn = document.getElementById('cancelAccountBtn');
        if (cancelAccountBtn) {
            cancelAccountBtn.addEventListener('click', () => {
                this.hideAccountModal();
            });
        }
        const accountForm = document.getElementById('accountForm');
        if (accountForm) {
            accountForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleAccountSubmit(e);
            });
        }

        // Manejar clicks en las opciones de color de cuenta
        document.querySelectorAll('.account-color-option').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.account-color-option').forEach(b => b.classList.remove('ring-2', 'ring-offset-2', 'ring-blue-500'));
                btn.classList.add('ring-2', 'ring-offset-2', 'ring-blue-500');
                document.getElementById('accountColor').value = btn.dataset.color;
            });
        });

        // Backup
        document.getElementById('exportData').addEventListener('click', () => {
            this.exportData();
        });

        document.getElementById('importData').addEventListener('click', () => {
            this.importData();
        });

        document.getElementById('deleteAllData')?.addEventListener('click', () => {
            this.deleteAllData();
        });

        // Gestión de datos ficticios (Demo)
        const handleClearDemo = async () => {
            const ok = await this.showConfirm({
                title: 'Borrar datos ficticios',
                message: 'Se eliminarán los movimientos, nóminas y cuentas de prueba para dejar la app limpia.\n\n¿Quieres continuar?',
                confirmLabel: 'Borrar datos demo',
                danger: true
            });
            if (ok) {
                await this.demoManager?.clearFictionalData(this);
                this.showToast('Datos de prueba eliminados', 'info');
                this.hideSettingsModal();
            }
        };

        const handleLoadDemo = async () => {
            await this.demoManager?.seedFictionalData(this);
            this.showToast('Datos ficticios cargados para el ejercicio 2026', 'success');
            this.hideSettingsModal();
        };

        document.getElementById('demoBannerClearBtn')?.addEventListener('click', handleClearDemo);
        document.getElementById('clearDemoDataBtn')?.addEventListener('click', handleClearDemo);
        document.getElementById('demoBannerReloadBtn')?.addEventListener('click', handleLoadDemo);
        document.getElementById('loadDemoDataBtn')?.addEventListener('click', handleLoadDemo);

        // Estadísticas
        document.querySelectorAll('.stats-mode-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.statsMode;
                if (!mode || mode === this.statsMode) return;
                this.statsMode = mode;
                this.statsDrillGroupId = null;
                this.loadEstadisticasView();
            });
        });
        document.getElementById('statsPrevMonthBtn')?.addEventListener('click', () => this.changeStatsPeriod(-1));
        document.getElementById('statsNextMonthBtn')?.addEventListener('click', () => this.changeStatsPeriod(1));

        // Peaje Interbiak y peajes manuales (Registro) — visible solo con Coche + Peajes
        document.getElementById('peajeOrigen')?.addEventListener('change', () => this.onPeajeRouteChange());
        document.getElementById('peajeDestino')?.addEventListener('change', () => this.onPeajeRouteChange());
        document.getElementById('peajeSwapBtn')?.addEventListener('click', () => this.swapPeajeRoute());
        document.getElementById('peajeFavBtn')?.addEventListener('click', () => this.togglePeajeFavorite());
        document.getElementById('peajeCustomOrigen')?.addEventListener('input', () => this.onPeajeCustomRouteChange());
        document.getElementById('peajeCustomDestino')?.addEventListener('input', () => this.onPeajeCustomRouteChange());
        document.getElementById('peajeCustomPrecio')?.addEventListener('input', () => this.onCustomPeajePriceFieldInput());
        document.getElementById('peajeCustomPrecio')?.addEventListener('change', () => this.onCustomPeajePriceFieldInput());
        document.getElementById('peajeCustomSwapBtn')?.addEventListener('click', () => this.swapPeajeCustomRoute());
        document.getElementById('peajeCustomSaveBtn')?.addEventListener('click', () => this.savePeajeCustomRoute());
        document.getElementById('peajeCustomUpdatePriceBtn')?.addEventListener('click', () => this.updatePeajeCustomRoutePrice());

        // Peajes Interbiak únicamente en Configuración
        document.getElementById('tollImportBtn')?.addEventListener('click', () => {
            document.getElementById('tollTariffFile')?.click();
        });
        document.getElementById('tollTariffFile')?.addEventListener('change', (e) => this.handleTollImport(e));
        document.getElementById('tollClearBtn')?.addEventListener('click', () => this.clearTollTariffs());
        document.getElementById('tollTariffYear')?.addEventListener('change', () => this.updateTollSettingsUI());
        document.getElementById('peajeMissingYearGoSettingsBtn')?.addEventListener('click', () => {
            const btn = document.getElementById('peajeMissingYearGoSettingsBtn');
            const targetYear = parseInt(btn?.dataset?.tollYear, 10) || this.currentYear;
            this.openTollSettingsForYear(targetYear);
        });

        // Guía de primeros pasos y filtro de cuentas
        document.getElementById('dismissFirstUseGuideBtn')?.addEventListener('click', () => this.dismissFirstUseGuide());
        document.getElementById('accountsStatusFilter')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-accounts-filter]');
            if (!btn) return;
            this.setAccountsFilter(btn.dataset.accountsFilter);
        });

        // Nóminas
        document.getElementById('nominasConfigSaveBtn')?.addEventListener('click', () => this.saveNominasConfigFromUI());
        document.getElementById('nominasConfigResetBtn')?.addEventListener('click', () => this.resetNominasConfig());
        document.getElementById('nominasPrevMonthBtn')?.addEventListener('click', () => this.changeNominasMonth(-1));
        document.getElementById('nominasNextMonthBtn')?.addEventListener('click', () => this.changeNominasMonth(1));
        document.getElementById('nominasModeMonthBtn')?.addEventListener('click', () => this.setNominasMode('month'));
        document.getElementById('nominasModeSheetBtn')?.addEventListener('click', () => this.setNominasMode('sheet'));
        document.getElementById('nominasPropagateBtn')?.addEventListener('click', () => this.propagateNominasToYearEnd());
        document.getElementById('nominasRecalcAllBtn')?.addEventListener('click', () => this.recalculateAllNominasMonths());
        document.getElementById('nominasMonthSelect')?.addEventListener('change', async (e) => {
            await this.flushPendingNominasSave();
            this.nominasMonth = parseInt(e.target.value, 10);
            this.renderNominasConfigFields();
            await this.ensureNominasYearCache();
            this.renderNominasActiveView();
        });
        document.getElementById('nominasBreakdownClose')?.addEventListener('click', () => {
            document.getElementById('nominasBreakdownModal')?.classList.add('hidden');
        });
        document.getElementById('nominasBreakdownModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'nominasBreakdownModal') {
                e.currentTarget.classList.add('hidden');
            }
        });
        document.getElementById('nominasView')?.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button, summary, a')) {
                this._nominasPointerDown = true;
            }
        });
        const releaseNominasPointer = () => {
            if (!this._nominasPointerDown) return;
            this._nominasPointerDown = false;
            if (this._nominasPendingRerender) {
                const mode = this._nominasPendingRerender;
                this._nominasPendingRerender = null;
                setTimeout(() => {
                    if (mode === 'month' && this.nominasMode === 'month') this.renderNominasMonthForm();
                    else if (mode === 'sheet' && this.nominasMode === 'sheet') this.renderNominasSheet();
                }, 0);
            }
        };
        document.addEventListener('pointerup', releaseNominasPointer);
        document.addEventListener('pointercancel', releaseNominasPointer);

        // Sync Google Drive
        const syncBtn = document.getElementById('syncBtn');
        if (syncBtn) {
            syncBtn.title = 'Sincronizar con Google Drive';
            syncBtn.addEventListener('click', () => this.syncWithGoogleDrive());
        }

        document.getElementById('driveConnectBtn')?.addEventListener('click', async () => {
            try {
                if (!this.driveSync?.isConfigured()) {
                    this.showToast('Configura GOOGLE_CLIENT_ID en js/google-config.js (ver README)', 'warning');
                    return;
                }
                await this.driveSync.connect();
                this.driveSync.updateStatusUI();
                this.showToast('Google Drive conectado', 'success');
                await this.driveSync.pullIfNewer({ force: true });
            } catch (err) {
                console.error(err);
                this.showToast(err.message || 'No se pudo conectar con Drive', 'error');
            }
        });
        document.getElementById('driveDisconnectBtn')?.addEventListener('click', () => {
            this.driveSync?.disconnect();
            this.driveSync?.updateStatusUI();
            this.showToast('Google Drive desconectado', 'info');
        });
        document.getElementById('driveSyncNowBtn')?.addEventListener('click', () => this.syncWithGoogleDrive());

        // Defaults registro
        this.resetMovementForm({ keepTipo: 'gasto' });

        // Auto-backup
        this.setupAutoBackup();

        // Navegación mes
        document.getElementById('prevMonthBtn')?.addEventListener('click', () => this.changeMonth(-1));
        document.getElementById('nextMonthBtn')?.addEventListener('click', () => this.changeMonth(1));
        document.getElementById('closeMonthBtn')?.addEventListener('click', () => this.openMonthClosingModal());
        document.getElementById('exportMesCsvBtn')?.addEventListener('click', () => this.exportMesCSV());
        document.getElementById('exportAnioCsvBtn')?.addEventListener('click', () => this.exportAnioCSV());
        document.getElementById('anioSearchInput')?.addEventListener('input', (e) => {
            this.anioSearchQuery = e.target.value || '';
            this.applyAnnualTableFilter();
        });
        document.getElementById('anioExpandAllBtn')?.addEventListener('click', () => this.expandAllAnnualGroups());
        document.getElementById('anioCollapseAllBtn')?.addEventListener('click', () => this.collapseAllAnnualGroups());
        document.getElementById('exportCuentasCsvBtn')?.addEventListener('click', () => this.exportCuentasCSV());
        document.getElementById('mesScopeToggle')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-mes-scope]');
            if (!btn || btn.disabled) return;
            const scope = btn.dataset.mesScope;
            if (scope !== 'full' && scope !== 'toToday') return;
            if (scope === this.mesViewScope) return;
            this.mesViewScope = scope;
            this.updateMesScopeToggleUI();
            this.loadMesView();
        });
        document.getElementById('cuentasGoCloseMonthBtn')?.addEventListener('click', async () => {
            await this.showView('mes');
            await this.openMonthClosingModal();
        });
        document.getElementById('monthClosingCloseBtn')?.addEventListener('click', () => this.hideMonthClosingModal());
        document.getElementById('monthClosingCancelBtn')?.addEventListener('click', () => this.hideMonthClosingModal());
        document.getElementById('monthClosingSaveBtn')?.addEventListener('click', () => this.saveMonthClosingFromModal());
        document.getElementById('monthClosingModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'monthClosingModal') this.hideMonthClosingModal();
        });
        document.getElementById('accountIsJoint')?.addEventListener('change', () => this.toggleJointAccountFields());

        // Fase 5: Historial Global, Gestor Recurrentes y Simulador Renta/Nómina
        this.bindFase5Events();

        // Redirigir vistas solo de escritorio si se pasa a móvil
        const mobileMq = window.matchMedia('(max-width: 767px)');
        const onViewportChange = () => {
            this.updateFeatureNavVisibility();
            if (mobileMq.matches && ['anio', 'nominas', 'declaracion'].includes(this.currentView)) {
                this.showView(this.currentView === 'anio' ? 'mes' : 'registro');
            }
        };
        if (mobileMq.addEventListener) mobileMq.addEventListener('change', onViewportChange);
        else if (mobileMq.addListener) mobileMq.addListener(onViewportChange);
    }

    // Mostrar vista (sin saltos de layout)
    async showView(viewName) {
        const isMobileViewport = window.matchMedia('(max-width: 767px)').matches;
        // Año fiscal, Nóminas y Declaración solo disponibles en escritorio
        if (viewName === 'anio' && isMobileViewport) {
            this.showToast('La vista Año Fiscal está disponible en escritorio', 'info');
            viewName = 'mes';
        }
        if ((viewName === 'nominas' || viewName === 'declaracion') && isMobileViewport) {
            this.showToast(`La vista ${viewName === 'nominas' ? 'Nóminas' : 'Declaración'} solo está disponible en escritorio`, 'info');
            viewName = 'registro';
        }

        if (viewName === 'nominas' && !this.isFeatureTabEnabled('nominas')) {
            this.showToast('Activa Nóminas en Configuración para ver esta pestaña', 'info');
            viewName = 'registro';
        }
        if (viewName === 'declaracion' && !this.isFeatureTabEnabled('declaracion')) {
            this.showToast('Activa Declaración en Configuración para ver esta pestaña', 'info');
            viewName = 'registro';
        }

        if (this.currentView === 'estadisticas' && viewName !== 'estadisticas') {
            this.destroyStatsCharts();
        }

        this.closeMobileMoreSheet();

        // Actualizar título contextual en cabecera
        const viewTitles = {
            registro: 'Registro rápido',
            mes: 'Vista mensual',
            historial: 'Historial y búsqueda',
            anio: 'Año fiscal',
            cuentas: 'Cuentas y patrimonio',
            estadisticas: 'Estadísticas',
            categorias: 'Categorías y partidas',
            nominas: 'Nóminas',
            declaracion: 'Declaración Renta'
        };
        const titleEl = document.getElementById('activeViewTitle');
        if (titleEl) {
            titleEl.textContent = viewTitles[viewName] || 'Txanpon';
        }

        // Ocultar todas las vistas y mostrar la seleccionada (transición ligera)
        document.querySelectorAll('.view-content').forEach(view => {
            view.classList.add('hidden');
            view.classList.remove('view-enter', 'fade-in');
        });

        const selectedView = document.getElementById(`${viewName}View`);
        if (selectedView) {
            selectedView.classList.remove('hidden');
            void selectedView.offsetWidth;
            selectedView.classList.add('view-enter');
        }

        const viewsContainer = document.getElementById('viewsContainer');
        if (viewsContainer) {
            const isWideView = viewName === 'anio';
            viewsContainer.classList.toggle('max-w-7xl', !isWideView);
            viewsContainer.classList.toggle('max-w-[1680px]', isWideView);
        }

        const viewport = document.getElementById('mainScrollViewport');
        if (viewport) viewport.scrollTop = 0;

        // Actualizar navegación activa (Sidebar desktop, Bottom bar móvil, Sheet "Más")
        const sidebarActive = ['bg-blue-50', 'text-blue-600', 'dark:bg-blue-950/60', 'dark:text-blue-400'];
        const sidebarInactive = ['text-slate-600', 'dark:text-slate-400', 'hover:bg-slate-100', 'dark:hover:bg-slate-800/70', 'hover:text-slate-900', 'dark:hover:text-slate-100'];
        const mobileActive = ['text-blue-600', 'dark:text-blue-400'];
        const mobileInactive = ['text-slate-500', 'dark:text-slate-400'];
        const sheetActive = ['bg-blue-50', 'text-blue-600', 'dark:bg-blue-950/60', 'dark:text-blue-400'];
        const sheetInactive = ['text-slate-700', 'dark:text-slate-200'];

        document.querySelectorAll('#mainNav .nav-btn').forEach(btn => {
            const isActive = btn.dataset.view === viewName;
            btn.classList.remove(...sidebarActive, ...sidebarInactive);
            btn.classList.add(...(isActive ? sidebarActive : sidebarInactive));
        });

        document.querySelectorAll('#mainNavMobile .nav-btn').forEach(btn => {
            const isActive = btn.dataset.view === viewName;
            btn.classList.remove(...mobileActive, ...mobileInactive);
            btn.classList.add(...(isActive ? mobileActive : mobileInactive));
        });

        document.querySelectorAll('#mobileMoreSheet .nav-btn').forEach(btn => {
            const isActive = btn.dataset.view === viewName;
            btn.classList.remove(...sheetActive, ...sheetInactive);
            btn.classList.add(...(isActive ? sheetActive : sheetInactive));
        });

        const moreBtn = document.getElementById('mobileMoreBtn');
        if (moreBtn) {
            const isMoreView = viewName === 'categorias' || viewName === 'historial';
            moreBtn.classList.remove(...mobileActive, ...mobileInactive);
            moreBtn.classList.add(...(isMoreView ? mobileActive : mobileInactive));
        }

        this.currentView = viewName;

        // Cargar datos específicos de la vista
        await this.loadViewData(viewName);

        // Re-inicializar iconos de forma síncrona (sin salto diferido)
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // Cargar datos específicos de la vista
    async loadViewData(viewName) {
        switch (viewName) {
            case 'registro':
                await this.loadRegistroView();
                break;
            case 'mes':
                await this.loadMesView();
                break;
            case 'historial':
                await this.loadHistorialView();
                break;
            case 'estadisticas':
                await this.loadEstadisticasView();
                break;
            case 'nominas':
                await this.loadNominasView();
                break;
            case 'anio':
                await this.loadAnioView();
                break;
            case 'cuentas':
                await this.loadCuentasView();
                break;
            case 'categorias':
                await this.loadCategoriasView();
                break;
            case 'declaracion':
                await this.loadDeclaracionView();
                break;
        }
    }

    // Cargar vista de registro
    async loadRegistroView() {
        this.renderQuickTemplatesBar();
        if (!this._expenseCategoriesCache?.length || !this._incomeCategoriesCache?.length) {
            await this.updateCategorySelectors();
        } else {
            this.renderRegistroGroupPicker();
            this.renderRegistroPartidaPicker();
            this.renderRegistroIncomePicker();
            this.syncRegistroPickerSelection();
        }
        await this.loadRecentTransactions();
        this.syncPeajePanelVisibility();
        this.updateRegistroMathHint();
        this.renderFirstUseGuide();
    }

    async dismissFirstUseGuide() {
        await this.setSettingValue('firstUseGuideDismissed', true);
        document.getElementById('firstUseGuideCard')?.classList.add('hidden');
        this.notifyDriveDataChanged();
    }

    renderFirstUseGuide() {
        const card = document.getElementById('firstUseGuideCard');
        const stepsBox = document.getElementById('firstUseGuideSteps');
        if (!card || !stepsBox) return;

        const isDismissed = this.isSettingTruthy('firstUseGuideDismissed');
        const isDemo = this.isSettingTruthy('demoDataActive');
        const realTxCount = (this.state?.transactions || []).filter((t) => t && !t.isClosingAdjustment).length;

        if (isDismissed || isDemo || realTxCount > 0) {
            card.classList.add('hidden');
            return;
        }

        const accounts = this.state?.accounts || [];
        const hasConfiguredAccount = accounts.length > 1 || accounts.some((acc) => {
            const name = (acc?.name || '').trim();
            const bank = (acc?.bank || '').trim();
            const initial = Number(acc?.initialBalance) || 0;
            return (name && name !== 'Cuenta Principal') || bank.length > 0 || initial !== 0 || !!acc?.isJoint;
        });
        const hasReviewedCategories = this.isSettingTruthy('onboardingReviewedCategories');
        const hasEnabledModules = this.isFeatureTabEnabled('nominas') || this.isFeatureTabEnabled('declaracion');

        const steps = [
            {
                num: '1',
                title: 'Configura tu cuenta principal',
                desc: 'Ajusta el nombre, banco y saldo inicial en Cuentas.',
                done: hasConfiguredAccount,
                actionLabel: hasConfiguredAccount ? 'Ver cuentas' : 'Ir a Cuentas',
                onClickKey: 'accounts'
            },
            {
                num: '2',
                title: 'Revisa tus categorías',
                desc: 'Comprueba o adapta grupos y subcategorías a tu gusto.',
                done: hasReviewedCategories,
                actionLabel: hasReviewedCategories ? 'Ver categorías' : 'Revisar categorías',
                onClickKey: 'categories'
            },
            {
                num: '3',
                title: 'Activa Nóminas o Renta',
                desc: 'Opcional si quieres calcular nóminas y declaración de Bizkaia.',
                done: hasEnabledModules,
                actionLabel: hasEnabledModules ? 'Configurar' : 'Activar módulos',
                onClickKey: 'modules'
            }
        ];

        stepsBox.innerHTML = steps.map((step) => `
            <div class="rounded-xl border ${step.done ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20' : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'} p-3.5 flex flex-col justify-between gap-3">
                <div class="space-y-1">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-[11px] font-mono tabular-nums font-semibold ${step.done ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}">
                            Paso ${step.num}${step.done ? ' · Listo' : ''}
                        </span>
                        ${step.done ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"></i>' : ''}
                    </div>
                    <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">${this.escapeHtml(step.title)}</h3>
                    <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">${this.escapeHtml(step.desc)}</p>
                </div>
                <div>
                    <button type="button" data-guide-action="${step.onClickKey}" class="w-full sm:w-auto px-3 py-1.5 text-xs font-medium rounded-lg border ${step.done ? 'border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'} transition-colors mobile-wrap sm-nowrap">
                        ${this.escapeHtml(step.actionLabel)}
                    </button>
                </div>
            </div>
        `).join('');

        stepsBox.querySelectorAll('[data-guide-action]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const action = btn.dataset.guideAction;
                if (action === 'accounts') {
                    await this.showView('cuentas');
                } else if (action === 'categories') {
                    await this.setSettingValue('onboardingReviewedCategories', true);
                    await this.showView('categorias');
                } else if (action === 'modules') {
                    await this.showSettingsModal({ tab: 'fiscal' });
                }
            });
        });

        card.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    updateRegistroMathHint() {
        const hint = document.getElementById('movimientoMathHint');
        if (!hint) return;
        const enabled = this.isSettingTruthy('mathExpressionsEnabled');
        hint.classList.toggle('hidden', !enabled);
    }

    // Cargar vista mensual
    async loadMesView() {
        this.syncMesViewScopeForMonth();
        this.updateMesScopeToggleUI();
        const stats = await this.calculateMonthlyStats(this.currentYear, this.currentMonth);
        this.displayMonthlyStats(stats);
        await this.loadMonthlyTransactions();
        await this.loadMonthlyCategories();
    }

    /** Comparador: fecha contable DESC, luego timestamp/id DESC */
    compareTransactionsChronoDesc(a, b) {
        const da = (a.date || '').toString().split('T')[0];
        const db = (b.date || '').toString().split('T')[0];
        if (da !== db) return db.localeCompare(da);
        const tsa = a.timestamp ? Date.parse(a.timestamp) : NaN;
        const tsb = b.timestamp ? Date.parse(b.timestamp) : NaN;
        const na = Number.isFinite(tsa) ? tsa : (typeof a.id === 'number' ? a.id : parseInt(a.id, 10) || 0);
        const nb = Number.isFinite(tsb) ? tsb : (typeof b.id === 'number' ? b.id : parseInt(b.id, 10) || 0);
        if (na !== nb) return nb - na;
        return (typeof b.id === 'number' ? b.id : 0) - (typeof a.id === 'number' ? a.id : 0);
    }

    async changeStatsPeriod(delta) {
        this.statsDrillGroupId = null;
        let nextYear = this.currentYear;
        if (this.statsMode === 'year') {
            nextYear += delta;
        } else {
            this.currentMonth += delta;
            if (this.currentMonth < 1) {
                this.currentMonth = 12;
                nextYear -= 1;
            } else if (this.currentMonth > 12) {
                this.currentMonth = 1;
                nextYear += 1;
            }
        }
        if (nextYear !== this.currentYear) {
            await this.setCurrentYear(nextYear, { refresh: false });
        }
        await this.loadEstadisticasView();
    }

    updateStatsModeToggleUI() {
        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];
        document.querySelectorAll('.stats-mode-btn').forEach((btn) => {
            const active = btn.dataset.statsMode === this.statsMode;
            btn.classList.remove(...activeCls, ...inactiveCls, 'bg-primary', 'text-white', 'shadow-sm', 'dark:text-slate-300');
            btn.classList.add(...(active ? activeCls : inactiveCls));
        });
        const monthNav = document.getElementById('statsMonthNav');
        if (monthNav) monthNav.classList.remove('hidden');
    }

    destroyStatsCharts() {
        ['_statsMonthCatsChart', '_statsYearTrendChart', '_statsYearTopChart'].forEach((key) => {
            if (this[key]) {
                this[key].destroy();
                this[key] = null;
            }
        });
    }

    setStatsDrillGroup(groupId) {
        this.statsDrillGroupId = groupId == null ? null : groupId;
        if (this.statsMode === 'month') this.renderStatsMonth();
        else this.renderStatsYear();
        setTimeout(() => lucide.createIcons(), 30);
    }

    resolveExpenseGroup(t, hierarchy) {
        return hierarchy.find((g) =>
            String(g.id) === String(t.category)
            || g.subcategories?.some((s) => String(s.id) === String(t.subcategory))
        ) || null;
    }

    /** Agrega gastos por grupo o, si drillGroupId, por subcategoría de ese grupo */
    aggregateExpenseSlices(transactions, hierarchy, drillGroupId = null) {
        const byKey = new Map();
        let total = 0;
        const drillGroup = drillGroupId != null
            ? hierarchy.find((g) => String(g.id) === String(drillGroupId))
            : null;

        transactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer || t.type !== 'expense') return;
            const amount = this.getUserShareAmount(t);
            if (!(amount > 0)) return;
            const group = this.resolveExpenseGroup(t, hierarchy);

            if (drillGroupId != null) {
                const inGroup = group && String(group.id) === String(drillGroupId);
                if (!inGroup) return;
                total += amount;
                const sub = group.subcategories?.find((s) => String(s.id) === String(t.subcategory));
                const key = sub?.id || (t.subcategory ? String(t.subcategory) : '_sin_partida');
                const name = sub?.name || (t.subcategory ? String(t.subcategory) : 'Sin partida');
                const baseColor = group.color || '#64748b';
                if (!byKey.has(key)) byKey.set(key, { id: key, name, color: baseColor, amount: 0, drillable: false });
                byKey.get(key).amount += amount;
            } else {
                total += amount;
                const name = group?.name || t.category || 'Otros';
                const color = group?.color || '#64748b';
                const key = group?.id != null ? group.id : `name:${name}`;
                const hasSubs = !!(group?.subcategories?.length);
                if (!byKey.has(key)) byKey.set(key, { id: key, name, color, amount: 0, drillable: hasSubs });
                byKey.get(key).amount += amount;
            }
        });

        const slices = [...byKey.values()].filter((g) => g.amount > 0).sort((a, b) => b.amount - a.amount);
        if (drillGroupId != null && slices.length > 1) {
            slices.forEach((s, i) => {
                s.color = this._statsSliceTint(s.color, i, slices.length);
            });
        }
        return { slices, total, drillGroup };
    }

    _statsSliceTint(hex, index, total) {
        const raw = String(hex || '#64748b').replace('#', '');
        if (raw.length !== 6) return hex;
        const r = parseInt(raw.slice(0, 2), 16);
        const g = parseInt(raw.slice(2, 4), 16);
        const b = parseInt(raw.slice(4, 6), 16);
        const t = total <= 1 ? 0 : index / (total - 1);
        const mix = 0.25 + t * 0.55;
        const nr = Math.round(r + (255 - r) * (1 - mix) * 0.35);
        const ng = Math.round(g + (255 - g) * (1 - mix) * 0.35);
        const nb = Math.round(b + (255 - b) * (1 - mix) * 0.35);
        const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
        return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
    }

    renderStatsDrillNav(containerId, drillGroup) {
        const nav = document.getElementById(containerId);
        if (!nav) return;
        if (!drillGroup) {
            nav.classList.add('hidden');
            nav.innerHTML = '';
            return;
        }
        nav.classList.remove('hidden');
        nav.innerHTML = `
            <div class="flex flex-wrap items-center gap-1 min-w-0">
                <button type="button" class="stats-drill-back inline-flex items-center gap-1.5 text-sm text-primary dark:text-blue-400 hover:underline shrink-0">
                    <i data-lucide="chevron-left" class="w-4 h-4"></i>
                    Todas las categorías
                </button>
                <span class="text-sm text-gray-500 dark:text-gray-400 mx-1">/</span>
                <span class="text-sm font-medium dark:text-gray-200 wrap-anywhere">${this.escapeHtml(drillGroup.name)}</span>
            </div>`;
        nav.querySelector('.stats-drill-back')?.addEventListener('click', () => this.setStatsDrillGroup(null));
    }

    renderStatsCatsList(listEl, slices, totalExpenses, { drillableLevel, budgetMode = 'month' } = {}) {
        if (!listEl) return;
        if (!slices.length) {
            listEl.innerHTML = '<p class="text-sm text-slate-500 dark:text-slate-400 text-center py-4">Sin gastos en este periodo</p>';
            return;
        }
        listEl.innerHTML = slices.map((g) => {
            const pct = totalExpenses > 0 ? Math.round((g.amount / totalExpenses) * 100) : 0;
            const canDrill = drillableLevel && g.drillable;
            const chevron = canDrill
                ? '<i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 flex-shrink-0"></i>'
                : '';
            const limit = this.getCategoryBudgetLimit(g.id, budgetMode);
            const bp = limit > 0 ? this.evaluateBudgetProgress(g.amount, limit, g.color) : null;
            const budgetBlock = bp ? `
                <div class="mt-1.5 w-full space-y-1">
                    <div class="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div class="h-1.5 rounded-full" style="width:${bp.barWidth}%;background:${bp.barColor}"></div>
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono tabular-nums ${bp.textClass}">
                        <span class="inline-flex items-center gap-1 min-w-0 font-sans wrap-anywhere">
                            ${bp.icon ? `<i data-lucide="${bp.icon}" class="w-3 h-3 shrink-0"></i>` : ''}
                            <span>${bp.statusText}</span>
                        </span>
                        <span class="shrink-0">${this.formatCurrency(g.amount)} / ${this.formatCurrency(bp.limit)}</span>
                    </div>
                </div>` : '';

            const btnClass = canDrill
                ? 'w-full flex flex-col text-sm py-2.5 border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-2 -mx-2 cursor-pointer text-left transition-colors'
                : 'flex flex-col text-sm py-2.5 border-b border-slate-100 dark:border-slate-800';
            const inner = `
                <div class="w-full flex justify-between items-center gap-2 min-w-0">
                    <span class="flex items-center gap-2 min-w-0 flex-1">
                        <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${g.color}"></span>
                        <span class="truncate text-slate-800 dark:text-slate-200">${this.escapeHtml(g.name)}</span>
                    </span>
                    <span class="flex items-center gap-2 flex-shrink-0">
                        <span class="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">${this.formatCurrency(g.amount)} <span class="text-xs text-slate-500 dark:text-slate-400">${pct}%</span></span>
                        ${chevron}
                    </span>
                </div>
                ${budgetBlock}`;
            if (canDrill) {
                return `<button type="button" class="stats-drill-item ${btnClass}" data-group-id="${this.escapeHtml(String(g.id))}">${inner}</button>`;
            }
            return `<div class="${btnClass}">${inner}</div>`;
        }).join('');

        listEl.querySelectorAll('.stats-drill-item').forEach((btn) => {
            btn.addEventListener('click', () => this.setStatsDrillGroup(btn.dataset.groupId));
        });
    }

    async loadEstadisticasView() {
        this.updateStatsModeToggleUI();
        const label = document.getElementById('statsPeriodLabel');
        const monthPanel = document.getElementById('statsMonthPanel');
        const yearPanel = document.getElementById('statsYearPanel');

        if (this.statsMode === 'month') {
            monthPanel?.classList.remove('hidden');
            yearPanel?.classList.add('hidden');
            const d = new Date(this.currentYear, this.currentMonth - 1, 1);
            if (label) {
                label.textContent = d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
            }
            await this.renderStatsMonth();
        } else {
            monthPanel?.classList.add('hidden');
            yearPanel?.classList.remove('hidden');
            if (label) label.textContent = String(this.currentYear);
            await this.renderStatsYear();
        }
        setTimeout(() => lucide.createIcons(), 50);
    }

    _formatStatsDeltaMeta(current, previous, prevLabel, fallbackText = '—') {
        const cur = Number(current) || 0;
        const prev = Number(previous) || 0;
        if (Math.abs(prev) >= 0.01) {
            const pct = ((cur - prev) / Math.abs(prev)) * 100;
            const sign = pct > 0 ? '+' : '';
            return `${sign}${pct.toFixed(1).replace('.', ',')}% vs ${prevLabel}`;
        }
        return fallbackText;
    }

    async renderStatsMonth() {
        const year = this.currentYear;
        const month = this.currentMonth;
        const start = new Date(year, month - 1, 1);
        const end = new Date(year, month, 0, 23, 59, 59);
        const prevYear = month === 1 ? year - 1 : year;
        const prevMonth = month === 1 ? 12 : month - 1;
        const prevStart = new Date(prevYear, prevMonth - 1, 1);
        const prevEnd = new Date(prevYear, prevMonth, 0, 23, 59, 59);

        const [transactions, prevTransactions, hierarchy, incomeCats] = await Promise.all([
            this.db.getTransactionsByDateRange(start, end),
            this.db.getTransactionsByDateRange(prevStart, prevEnd),
            this.categoriesManager.getExpenseHierarchy(this.db),
            this.categoriesManager.getIncomeCategories(this.db)
        ]);

        let income = 0;
        let expenses = 0;
        let movementCount = 0;
        const expenseItems = [];
        const incomeByCategory = new Map();

        transactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer) return;
            const amount = this.getUserShareAmount(t);
            if (!(amount > 0)) return;
            movementCount += 1;
            if (t.type === 'income') {
                income += amount;
                const catKey = t.category || 'ingreso_otros';
                incomeByCategory.set(catKey, (incomeByCategory.get(catKey) || 0) + amount);
            } else if (t.type === 'expense') {
                expenses += amount;
                expenseItems.push({ t, amount });
            }
        });

        let prevIncome = 0;
        let prevExpenses = 0;
        prevTransactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer) return;
            const amount = this.getUserShareAmount(t);
            if (!(amount > 0)) return;
            if (t.type === 'income') prevIncome += amount;
            else if (t.type === 'expense') prevExpenses += amount;
        });

        const balance = income - expenses;
        const prevBalance = prevIncome - prevExpenses;
        const daysInMonth = new Date(year, month, 0).getDate();
        const dailyExpenseAvg = expenses / Math.max(1, daysInMonth);
        const savingsRate = income > 0 ? (balance / income) * 100 : null;

        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = this.formatCurrency(val);
        };
        const setText = (id, txt) => {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };

        set('statsIngresos', income);
        set('statsGastos', expenses);
        set('statsBalance', balance);
        const balEl = document.getElementById('statsBalance');
        if (balEl) {
            balEl.className = `text-base sm:text-xl font-mono tabular-nums font-bold mt-1 truncate ${
                balance >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400'
            }`;
        }

        setText('statsIngresosMeta', this._formatStatsDeltaMeta(income, prevIncome, 'mes ant.', `${incomeByCategory.size} fuente(s)`));
        setText('statsGastosMeta', this._formatStatsDeltaMeta(expenses, prevExpenses, 'mes ant.', `Media ${this.formatCurrency(dailyExpenseAvg)}/día`));
        setText('statsBalanceMeta', this._formatStatsDeltaMeta(balance, prevBalance, 'mes ant.', `${movementCount} movimientos`));

        const savingsEl = document.getElementById('statsSavingsRate');
        if (savingsEl) {
            savingsEl.textContent = savingsRate != null ? `${savingsRate.toFixed(1).replace('.', ',')}%` : '—';
            savingsEl.className = `text-base sm:text-xl font-mono tabular-nums font-bold mt-1 truncate ${
                savingsRate == null
                    ? 'text-slate-500 dark:text-slate-400'
                    : (savingsRate >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')
            }`;
        }
        setText('statsSavingsMeta', income > 0 ? `Media gasto: ${this.formatCurrency(dailyExpenseAvg)}/día` : 'Sin ingresos en el mes');

        // Mayores gastos del mes (Top 5)
        const topExpEl = document.getElementById('statsMonthTopExpenses');
        if (topExpEl) {
            const top5 = expenseItems.sort((a, b) => b.amount - a.amount).slice(0, 5);
            if (!top5.length) {
                topExpEl.innerHTML = '<p class="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">Sin gastos registrados en este mes</p>';
            } else {
                topExpEl.innerHTML = top5.map(({ t, amount }) => {
                    const group = this.resolveExpenseGroup(t, hierarchy);
                    const sub = group?.subcategories?.find((s) => String(s.id) === String(t.subcategory));
                    const title = t.description || t.observations || sub?.name || group?.name || 'Gasto';
                    const catLabel = sub?.name && group?.name ? `${group.name} · ${sub.name}` : (group?.name || sub?.name || '');
                    const dParts = this.getLocalDateParts(t.date);
                    const dateLabel = Number.isFinite(dParts.year)
                        ? new Date(dParts.year, dParts.monthIndex, dParts.day).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })
                        : '';
                    const color = group?.color || '#64748b';
                    return `
                        <div class="py-2.5 flex items-center justify-between gap-3">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${color}"></span>
                                <div class="min-w-0">
                                    <p class="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">${this.escapeHtml(title)}</p>
                                    <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${this.escapeHtml([dateLabel, catLabel].filter(Boolean).join(' · '))}</p>
                                </div>
                            </div>
                            <span class="text-sm font-mono tabular-nums font-semibold text-red-600 dark:text-red-400 shrink-0">${this.formatCurrency(amount)}</span>
                        </div>`;
                }).join('');
            }
        }

        // Ingresos por categoría y resumen de presupuestos
        const incBudEl = document.getElementById('statsMonthIncomeAndBudgets');
        if (incBudEl) {
            const incMap = new Map((incomeCats || []).map((c) => [String(c.id), c]));
            const incRows = [...incomeByCategory.entries()]
                .map(([catId, amt]) => ({
                    catId,
                    name: incMap.get(String(catId))?.name || this.getIncomeCategoryLabel?.(catId) || catId,
                    color: incMap.get(String(catId))?.color || '#10b981',
                    amount: amt
                }))
                .sort((a, b) => b.amount - a.amount);

            const incHtml = incRows.length
                ? incRows.map((r) => {
                    const pct = income > 0 ? Math.round((r.amount / income) * 100) : 0;
                    return `
                        <div class="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                            <span class="flex items-center gap-2 min-w-0">
                                <span class="w-2 h-2 rounded-full shrink-0" style="background:${r.color}"></span>
                                <span class="truncate text-slate-700 dark:text-slate-300">${this.escapeHtml(r.name)}</span>
                            </span>
                            <span class="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400 shrink-0">${this.formatCurrency(r.amount)} <span class="text-slate-400">${pct}%</span></span>
                        </div>`;
                }).join('')
                : '<p class="text-xs text-slate-500 dark:text-slate-400">Sin ingresos registrados este mes.</p>';

            const allGroupSlices = this.aggregateExpenseSlices(transactions, hierarchy, null).slices;
            const spentByGroup = new Map(allGroupSlices.map((s) => [String(s.id), s.amount]));
            let totalBudget = 0;
            let totalBudgetSpent = 0;
            let overCount = 0;
            let budgetCount = 0;
            hierarchy.forEach((g) => {
                const limit = this.getCategoryBudgetLimit(g.id, 'month');
                if (limit > 0) {
                    const spent = spentByGroup.get(String(g.id)) || 0;
                    totalBudget += limit;
                    totalBudgetSpent += spent;
                    budgetCount += 1;
                    if (spent > limit) overCount += 1;
                }
            });

            const budgetHtml = budgetCount > 0
                ? (() => {
                    const pctUsed = totalBudget > 0 ? Math.min(100, (totalBudgetSpent / totalBudget) * 100) : 0;
                    const overGlobal = totalBudgetSpent > totalBudget;
                    const statusTxt = overCount === 0
                        ? `Los ${budgetCount} presupuestos están dentro del límite`
                        : `${overCount} de ${budgetCount} presupuestos superados`;
                    return `
                        <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            <div class="flex flex-wrap items-center justify-between gap-1 text-xs">
                                <span class="font-medium text-slate-700 dark:text-slate-300">Control de presupuestos</span>
                                <span class="font-mono tabular-nums shrink-0 ${overGlobal ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-slate-600 dark:text-slate-300'}">${this.formatCurrency(totalBudgetSpent)} / ${this.formatCurrency(totalBudget)}</span>
                            </div>
                            <div class="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div class="h-2 rounded-full ${overGlobal ? 'bg-red-500' : 'bg-emerald-500'}" style="width:${pctUsed.toFixed(1)}%"></div>
                            </div>
                            <p class="text-[11px] wrap-anywhere ${overCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}">${statusTxt}</p>
                        </div>`;
                })()
                : '<p class="text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">Configura presupuestos mensuales en Categorías para ver su seguimiento aquí.</p>';

            incBudEl.innerHTML = `<div class="space-y-1">${incHtml}</div>${budgetHtml}`;
        }

        const { slices, total, drillGroup } = this.aggregateExpenseSlices(
            transactions, hierarchy, this.statsDrillGroupId
        );
        const drillableLevel = !drillGroup;

        this.renderStatsDrillNav('statsDrillNav', drillGroup);
        const chartTitle = document.getElementById('statsMonthChartTitle');
        const listTitle = document.getElementById('statsMonthListTitle');
        const hint = document.getElementById('statsMonthDrillHint');
        if (chartTitle) {
            chartTitle.textContent = drillGroup
                ? `Subcategorías · ${drillGroup.name}`
                : 'Gastos por categoría';
        }
        if (listTitle) {
            listTitle.textContent = drillGroup ? 'Detalle por subcategoría' : 'Detalle por grupo';
        }
        if (hint) {
            hint.classList.toggle('hidden', !!drillGroup || slices.length === 0);
        }

        this.renderStatsCatsList(
            document.getElementById('statsMonthCatsList'),
            slices,
            total || expenses,
            { drillableLevel, budgetMode: 'month' }
        );

        const chartEmpty = document.getElementById('statsMonthChartEmpty');
        const chartWrap = document.getElementById('statsMonthChartWrap');
        const hasSlices = slices.length > 0;
        chartEmpty?.classList.toggle('hidden', hasSlices);
        chartWrap?.classList.toggle('hidden', !hasSlices);

        const canvas = document.getElementById('statsMonthCatsChart');
        if (this._statsMonthCatsChart) {
            this._statsMonthCatsChart.destroy();
            this._statsMonthCatsChart = null;
        }
        if (!hasSlices || !canvas || typeof Chart === 'undefined') {
            this._statsMonthSlices = slices;
            return;
        }
        const isDark = document.documentElement.classList.contains('dark');
        const self = this;
        this._statsMonthCatsChart = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: slices.map((g) => g.name),
                datasets: [{
                    data: slices.map((g) => Math.round(g.amount * 100) / 100),
                    backgroundColor: slices.map((g) => g.color),
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                onClick(evt, elements) {
                    if (!drillableLevel || !elements?.length) return;
                    const idx = elements[0].index;
                    const slice = slices[idx];
                    if (slice?.drillable) self.setStatsDrillGroup(slice.id);
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: isDark ? '#cbd5e1' : '#334155', boxWidth: 12, font: { size: 11 } }
                    }
                }
            }
        });
        this._statsMonthSlices = slices;
    }

    async renderStatsYear() {
        const year = this.currentYear;
        const start = new Date(year, 0, 1);
        const end = new Date(year, 11, 31, 23, 59, 59);
        const prevStart = new Date(year - 1, 0, 1);
        const prevEnd = new Date(year - 1, 11, 31, 23, 59, 59);
        const [transactions, prevTransactions, hierarchy] = await Promise.all([
            this.db.getTransactionsByDateRange(start, end),
            this.db.getTransactionsByDateRange(prevStart, prevEnd),
            this.categoriesManager.getExpenseHierarchy(this.db)
        ]);
        const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        const incomeByMonth = Array(12).fill(0);
        const expenseByMonth = Array(12).fill(0);
        let income = 0;
        let expenses = 0;
        let movementCount = 0;

        transactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer) return;
            const amount = this.getUserShareAmount(t);
            if (!(amount > 0)) return;
            movementCount += 1;
            const mi = this.getLocalMonthIndex(t.date);
            if (t.type === 'income') {
                income += amount;
                incomeByMonth[mi] += amount;
            } else if (t.type === 'expense') {
                expenses += amount;
                expenseByMonth[mi] += amount;
            }
        });

        let prevIncome = 0;
        let prevExpenses = 0;
        prevTransactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer) return;
            const amount = this.getUserShareAmount(t);
            if (!(amount > 0)) return;
            if (t.type === 'income') prevIncome += amount;
            else if (t.type === 'expense') prevExpenses += amount;
        });

        const balance = income - expenses;
        const prevBalance = prevIncome - prevExpenses;
        const balanceByMonth = incomeByMonth.map((v, idx) => Math.round((v - expenseByMonth[idx]) * 100) / 100);
        const activeMonths = incomeByMonth.filter((v, idx) => v > 0 || expenseByMonth[idx] > 0).length || 1;
        const savingsRate = income > 0 ? (balance / income) * 100 : null;

        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = this.formatCurrency(val);
        };
        const setText = (id, txt) => {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };

        set('statsIngresos', income);
        set('statsGastos', expenses);
        set('statsBalance', balance);
        const balEl = document.getElementById('statsBalance');
        if (balEl) {
            balEl.className = `text-base sm:text-xl font-mono tabular-nums font-bold mt-1 truncate ${
                balance >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400'
            }`;
        }
        setText('statsIngresosMeta', this._formatStatsDeltaMeta(income, prevIncome, String(year - 1), `Media ${this.formatCurrency(income / activeMonths)}/mes`));
        setText('statsGastosMeta', this._formatStatsDeltaMeta(expenses, prevExpenses, String(year - 1), `Media ${this.formatCurrency(expenses / activeMonths)}/mes`));
        setText('statsBalanceMeta', this._formatStatsDeltaMeta(balance, prevBalance, String(year - 1), `${movementCount} movimientos`));

        const savingsEl = document.getElementById('statsSavingsRate');
        if (savingsEl) {
            savingsEl.textContent = savingsRate != null ? `${savingsRate.toFixed(1).replace('.', ',')}%` : '—';
            savingsEl.className = `text-base sm:text-xl font-mono tabular-nums font-bold mt-1 truncate ${
                savingsRate == null
                    ? 'text-slate-500 dark:text-slate-400'
                    : (savingsRate >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')
            }`;
        }
        setText('statsSavingsMeta', `Ahorro medio: ${this.formatCurrency(balance / activeMonths)}/mes`);

        // Highlights del año
        const highlightsEl = document.getElementById('statsYearHighlights');
        if (highlightsEl) {
            let bestIdx = -1;
            let bestBal = -Infinity;
            let maxExpIdx = -1;
            let maxExp = -Infinity;
            for (let i = 0; i < 12; i++) {
                if (incomeByMonth[i] > 0 || expenseByMonth[i] > 0) {
                    const b = incomeByMonth[i] - expenseByMonth[i];
                    if (b > bestBal) { bestBal = b; bestIdx = i; }
                    if (expenseByMonth[i] > maxExp) { maxExp = expenseByMonth[i]; maxExpIdx = i; }
                }
            }
            const card = (title, value, sub, tone = 'text-slate-900 dark:text-slate-100') => `
                <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4 min-w-0">
                    <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">${title}</p>
                    <p class="text-sm sm:text-base font-mono tabular-nums font-semibold mt-0.5 wrap-anywhere ${tone}">${value}</p>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 wrap-anywhere">${sub}</p>
                </div>`;
            highlightsEl.innerHTML = [
                card('Mejor mes ahorro', bestIdx >= 0 ? this.formatCurrency(bestBal) : '—', bestIdx >= 0 ? `${monthNames[bestIdx]} · balance más favorable` : 'Sin actividad', bestBal >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'),
                card('Mes mayor gasto', maxExpIdx >= 0 ? this.formatCurrency(maxExp) : '—', maxExpIdx >= 0 ? `${monthNames[maxExpIdx]} · pico mensual` : 'Sin gastos', 'text-red-600 dark:text-red-400'),
                card('Media ingresos/mes', this.formatCurrency(income / activeMonths), `En ${activeMonths} mes(es) activos`, 'text-slate-900 dark:text-slate-100'),
                card('Media gastos/mes', this.formatCurrency(expenses / activeMonths), `En ${activeMonths} mes(es) activos`, 'text-slate-900 dark:text-slate-100')
            ].join('');
        }
        setText('statsYearTrendMeta', `Balance medio: ${this.formatCurrency(balance / activeMonths)}/mes`);

        const isDark = document.documentElement.classList.contains('dark');
        const tickColor = isDark ? '#94a3b8' : '#64748b';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(15, 23, 42, 0.06)';

        const trendCanvas = document.getElementById('statsYearTrendChart');
        if (trendCanvas && typeof Chart !== 'undefined') {
            if (this._statsYearTrendChart) {
                this._statsYearTrendChart.destroy();
                this._statsYearTrendChart = null;
            }
            this._statsYearTrendChart = new Chart(trendCanvas, {
                type: 'bar',
                data: {
                    labels: monthNames,
                    datasets: [
                        {
                            label: 'Ingresos',
                            data: incomeByMonth.map((v) => Math.round(v * 100) / 100),
                            backgroundColor: 'rgba(16, 185, 129, 0.75)',
                            borderRadius: 4,
                            order: 2
                        },
                        {
                            label: 'Gastos',
                            data: expenseByMonth.map((v) => Math.round(v * 100) / 100),
                            backgroundColor: 'rgba(239, 68, 68, 0.75)',
                            borderRadius: 4,
                            order: 2
                        },
                        {
                            type: 'line',
                            label: 'Balance neto',
                            data: balanceByMonth,
                            borderColor: '#3b82f6',
                            backgroundColor: 'rgba(59, 130, 246, 0.15)',
                            borderWidth: 2,
                            tension: 0.3,
                            pointRadius: 3,
                            order: 1
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: { ticks: { color: tickColor }, grid: { display: false } },
                        y: { ticks: { color: tickColor }, grid: { color: gridColor } }
                    },
                    plugins: {
                        legend: { labels: { color: isDark ? '#cbd5e1' : '#334155' } }
                    }
                }
            });
        }

        const { slices, total, drillGroup } = this.aggregateExpenseSlices(
            transactions, hierarchy, this.statsDrillGroupId
        );
        const drillableLevel = !drillGroup;
        const top = slices.slice(0, drillGroup ? 20 : 8);

        this.renderStatsDrillNav('statsYearDrillNav', drillGroup);

        const topTitle = document.getElementById('statsYearTopTitle');
        const listTitle = document.getElementById('statsYearListTitle');
        const hint = document.getElementById('statsYearDrillHint');
        if (topTitle) {
            topTitle.textContent = drillGroup
                ? `Subcategorías · ${drillGroup.name}`
                : 'Top categorías del año';
        }
        if (listTitle) {
            listTitle.textContent = drillGroup ? 'Detalle por subcategoría' : 'Detalle por grupo';
        }
        if (hint) hint.classList.toggle('hidden', !!drillGroup || slices.length === 0);

        this.renderStatsCatsList(
            document.getElementById('statsYearCatsList'),
            slices,
            total || expenses,
            { drillableLevel, budgetMode: 'year' }
        );

        const yearEmpty = document.getElementById('statsYearChartEmpty');
        const yearWrap = document.getElementById('statsYearChartWrap');
        const hasYearSlices = top.length > 0;
        yearEmpty?.classList.toggle('hidden', hasYearSlices);
        yearWrap?.classList.toggle('hidden', !hasYearSlices);

        const topCanvas = document.getElementById('statsYearTopChart');
        if (this._statsYearTopChart) {
            this._statsYearTopChart.destroy();
            this._statsYearTopChart = null;
        }
        if (!hasYearSlices || !topCanvas || typeof Chart === 'undefined') return;

        const self = this;
        this._statsYearTopChart = new Chart(topCanvas, {
            type: 'bar',
            data: {
                labels: top.map((g) => g.name),
                datasets: [{
                    label: 'Gastos',
                    data: top.map((g) => Math.round(g.amount * 100) / 100),
                    backgroundColor: top.map((g) => g.color),
                    borderRadius: 4
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                onClick(evt, elements) {
                    if (!drillableLevel || !elements?.length) return;
                    const idx = elements[0].index;
                    const slice = top[idx];
                    if (slice?.drillable) self.setStatsDrillGroup(slice.id);
                },
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { color: tickColor }, grid: { color: gridColor } },
                    y: { ticks: { color: tickColor }, grid: { display: false } }
                }
            }
        });
    }

    // —— Peajes (Interbiak cuando hay tarifas cargadas; trayectos manuales guardables en caso contrario) ——
    tollYearFromDate(dateStr) {
        if (dateStr && /^\d{4}/.test(dateStr)) return parseInt(dateStr.slice(0, 4), 10);
        return this.currentYear;
    }

    isPeajeCategorySelected() {
        const cat = document.getElementById('movimientoCategoria')?.value;
        const sub = document.getElementById('movimientoSubcategoria')?.value;
        if (sub === 'coche_peajes') return true;
        const subText = document.getElementById('movimientoSubcategoria')?.selectedOptions?.[0]?.text || '';
        const catText = document.getElementById('movimientoCategoria')?.selectedOptions?.[0]?.text || '';
        return /coche/i.test(cat || catText) && /peaje/i.test(subText);
    }

    syncPeajePanelVisibility() {
        const panel = document.getElementById('peajePanel');
        if (!panel) return;
        const show = this.isPeajeCategorySelected();
        panel.classList.toggle('hidden', !show);
        if (show) {
            this.refreshPeajeUI();
            setTimeout(() => lucide.createIcons(), 50);
        }
    }

    refreshPeajeUI() {
        const panel = document.getElementById('peajePanel');
        if (!panel || panel.classList.contains('hidden')) return;

        const date = document.getElementById('movimientoFecha')?.value;
        const year = this.tollYearFromDate(date);
        const has = !!this.tollsManager?.hasTariffs(year);

        const interbiakMode = document.getElementById('peajeInterbiakMode');
        const customMode = document.getElementById('peajeCustomMode');
        interbiakMode?.classList.toggle('hidden', !has);
        customMode?.classList.toggle('hidden', has);

        if (has) {
            const yearMeta = document.getElementById('peajeInterbiakYearMeta');
            if (yearMeta) yearMeta.textContent = `Tarifas ${year}`;
            const stations = this.tollsManager.getStations(year);
            const fillSelect = (id) => {
                const el = document.getElementById(id);
                if (!el) return;
                const cur = el.value;
                el.innerHTML = `<option value="">${id === 'peajeOrigen' ? 'Origen...' : 'Destino...'}</option>`
                    + stations.map((s) => `<option value="${this.escapeHtml(s)}" ${s === cur ? 'selected' : ''}>${this.escapeHtml(s)}</option>`).join('');
                el.disabled = false;
            };
            fillSelect('peajeOrigen');
            fillSelect('peajeDestino');
            this.renderPeajeFavorites(year);
            this.onPeajeRouteChange();
        } else {
            const amountEl = document.getElementById('movimientoImporte');
            const precioEl = document.getElementById('peajeCustomPrecio');
            if (precioEl && amountEl && amountEl.value && !precioEl.value) {
                precioEl.value = amountEl.value;
            }
            const missingNotice = document.getElementById('peajeMissingYearNotice');
            const missingText = document.getElementById('peajeMissingYearText');
            const missingBtn = document.getElementById('peajeMissingYearGoSettingsBtn');
            const otherYears = this.tollsManager?.getImportedYears().filter((y) => y !== year) || [];
            if (missingNotice) {
                if (otherYears.length > 0) {
                    const span = missingText?.querySelector('span');
                    if (span) {
                        span.textContent = `Sin tarifas Interbiak para ${year} (tienes ${otherYears[0]}). Se usa el modo manual.`;
                    }
                    if (missingBtn) missingBtn.dataset.tollYear = String(year);
                    missingNotice.classList.remove('hidden');
                } else {
                    missingNotice.classList.add('hidden');
                }
            }
            this.renderPeajeCustomRoutes();
            this.syncCustomPeajeUpdateButton();
        }
    }

    async openTollSettingsForYear(year = null) {
        const parsed = parseInt(year, 10);
        const targetYear = Number.isFinite(parsed) ? parsed : this.currentYear;
        await this.showSettingsModal({ tab: 'peajes', tollYear: targetYear });
    }

    renderPeajeFavorites(year) {
        const box = document.getElementById('peajeFavorites');
        if (!box || !this.tollsManager) return;
        const favs = this.tollsManager.favorites || [];
        if (!favs.length) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = favs.map((f) => {
            const price = this.tollsManager.getPrice(year, f.from, f.to);
            const priceLabel = price != null ? ` · ${price.toFixed(2)}€` : '';
            return `<button type="button" class="peaje-fav-chip max-w-full min-w-0 inline-flex items-center text-xs px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors text-left" data-from="${this.escapeHtml(f.from)}" data-to="${this.escapeHtml(f.to)}"><span class="truncate">${this.escapeHtml(f.from)} → ${this.escapeHtml(f.to)}${priceLabel}</span></button>`;
        }).join('');
        box.querySelectorAll('.peaje-fav-chip').forEach((chip) => {
            chip.addEventListener('click', () => {
                const fromEl = document.getElementById('peajeOrigen');
                const toEl = document.getElementById('peajeDestino');
                if (fromEl) fromEl.value = chip.dataset.from;
                if (toEl) toEl.value = chip.dataset.to;
                this.onPeajeRouteChange();
            });
        });
    }

    onPeajeRouteChange() {
        if (!this.isPeajeCategorySelected()) return;
        const from = document.getElementById('peajeOrigen')?.value;
        const to = document.getElementById('peajeDestino')?.value;
        const date = document.getElementById('movimientoFecha')?.value;
        const year = this.tollYearFromDate(date);
        if (!this.tollsManager?.hasTariffs(year)) return;
        const priceHint = document.getElementById('peajePriceHint');
        const descEl = document.getElementById('movimientoObservaciones');
        const amountEl = document.getElementById('movimientoImporte');

        if (from && to && from !== to) {
            if (descEl) descEl.value = `Peaje ${from} → ${to}`;
            const price = this.tollsManager?.getPrice(year, from, to);
            if (price != null && amountEl) {
                amountEl.value = price.toFixed(2);
                this.updateMovementBalancePreview();
                if (priceHint) {
                    priceHint.textContent = price === 0
                        ? `Sin peaje (0,00 €) en ${year}`
                        : `Tarifa ligeros ${year}: ${price.toFixed(2)} €`;
                }
            } else if (priceHint) {
                priceHint.textContent = 'Sin tarifa para este trayecto — indica importe';
            }
        } else if (priceHint) {
            priceHint.textContent = '';
        }

        const favBtn = document.getElementById('peajeFavBtn');
        if (favBtn && this.tollsManager && from && to) {
            const isFav = this.tollsManager.isFavorite(from, to);
            favBtn.innerHTML = `<i data-lucide="star" class="w-3.5 h-3.5 inline mr-1"></i>${isFav ? 'Quitar favorito' : 'Favorito'}`;
            setTimeout(() => lucide.createIcons(), 30);
        }
    }

    swapPeajeRoute() {
        const fromEl = document.getElementById('peajeOrigen');
        const toEl = document.getElementById('peajeDestino');
        if (!fromEl || !toEl) return;
        const a = fromEl.value;
        fromEl.value = toEl.value;
        toEl.value = a;
        this.onPeajeRouteChange();
    }

    async togglePeajeFavorite() {
        if (!this.tollsManager) return;
        const from = document.getElementById('peajeOrigen')?.value;
        const to = document.getElementById('peajeDestino')?.value;
        if (!from || !to || from === to) {
            this.showToast('Elige origen y destino', 'warning');
            return;
        }
        const added = await this.tollsManager.toggleFavorite(this.db, from, to);
        this.showToast(added ? 'Trayecto guardado en favoritos' : 'Favorito eliminado', 'success');
        this.refreshPeajeUI();
    }

    // —— Peajes manuales guardables (cuando no hay tarifas Interbiak) ——
    getMatchedCustomTollRoute() {
        if (!this.tollsManager) return null;
        if (this._selectedCustomTollRouteId) {
            const byId = this.tollsManager.findCustomRouteById(this._selectedCustomTollRouteId);
            if (byId) {
                const from = document.getElementById('peajeCustomOrigen')?.value.trim() || '';
                const to = document.getElementById('peajeCustomDestino')?.value.trim() || '';
                if (!from && !to) return byId;
                if (byId.from.toLowerCase() === from.toLowerCase() && byId.to.toLowerCase() === to.toLowerCase()) {
                    return byId;
                }
            }
        }
        const from = document.getElementById('peajeCustomOrigen')?.value.trim() || '';
        const to = document.getElementById('peajeCustomDestino')?.value.trim() || '';
        if (!from || !to) return null;
        return this.tollsManager.findCustomRoute(from, to);
    }

    renderPeajeCustomRoutes() {
        const listEl = document.getElementById('peajeCustomSavedList');
        if (!listEl || !this.tollsManager) return;
        const routes = this.tollsManager.getCustomRoutes();
        if (!routes.length) {
            listEl.innerHTML = '<p class="text-[11px] text-amber-800/75 dark:text-amber-300/75">Sin trayectos guardados todavía. Escribe origen, destino y precio para guardarlo.</p>';
            return;
        }
        listEl.innerHTML = routes.map((r) => {
            const selected = String(this._selectedCustomTollRouteId || '') === String(r.id);
            const priceText = r.price != null ? ` · ${Number(r.price).toFixed(2)}€` : '';
            const cls = selected
                ? 'border-amber-600 bg-amber-100 dark:bg-amber-900/50 text-amber-950 dark:text-amber-50'
                : 'border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 hover:bg-amber-50 dark:hover:bg-amber-950/30';
            return `
                <div class="inline-flex items-stretch max-w-full rounded-lg border ${cls} text-xs overflow-hidden">
                    <button type="button" class="peaje-custom-route-btn min-w-0 px-2.5 py-1 font-medium text-left wrap-anywhere" data-route-id="${this.escapeHtml(r.id)}">${this.escapeHtml(r.from)} → ${this.escapeHtml(r.to)}${priceText}</button>
                    <button type="button" class="peaje-custom-del-btn px-2 py-1 text-amber-700/70 dark:text-amber-300/70 hover:text-red-600 dark:hover:text-red-400 border-l border-amber-200 dark:border-amber-800 shrink-0" data-route-id="${this.escapeHtml(r.id)}" title="Eliminar trayecto guardado" aria-label="Eliminar trayecto">&times;</button>
                </div>`;
        }).join('');

        listEl.querySelectorAll('.peaje-custom-route-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.selectPeajeCustomRoute(btn.dataset.routeId));
        });
        listEl.querySelectorAll('.peaje-custom-del-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.deletePeajeCustomRoute(btn.dataset.routeId);
            });
        });
    }

    selectPeajeCustomRoute(routeId) {
        const route = this.tollsManager?.findCustomRouteById(routeId);
        if (!route) return;
        this._selectedCustomTollRouteId = route.id;

        const fromEl = document.getElementById('peajeCustomOrigen');
        const toEl = document.getElementById('peajeCustomDestino');
        const precioEl = document.getElementById('peajeCustomPrecio');
        const amountEl = document.getElementById('movimientoImporte');
        const descEl = document.getElementById('movimientoObservaciones');

        if (fromEl) fromEl.value = route.from;
        if (toEl) toEl.value = route.to;
        if (route.price != null) {
            const formatted = Number(route.price).toFixed(2);
            if (precioEl) precioEl.value = formatted;
            if (amountEl) amountEl.value = formatted;
        } else if (precioEl) {
            precioEl.value = amountEl?.value || '';
        }
        if (descEl) descEl.value = `Peaje ${route.from} → ${route.to}`;

        this.renderPeajeCustomRoutes();
        this.syncCustomPeajeUpdateButton();
        this.updateMovementBalancePreview();
    }

    onPeajeCustomRouteChange() {
        const from = document.getElementById('peajeCustomOrigen')?.value.trim() || '';
        const to = document.getElementById('peajeCustomDestino')?.value.trim() || '';
        const descEl = document.getElementById('movimientoObservaciones');
        if (from && to && descEl) {
            descEl.value = `Peaje ${from} → ${to}`;
        }
        const matched = this.tollsManager?.findCustomRoute(from, to);
        this._selectedCustomTollRouteId = matched ? matched.id : null;
        if (matched && matched.price != null) {
            const precioEl = document.getElementById('peajeCustomPrecio');
            const amountEl = document.getElementById('movimientoImporte');
            const val = Number(matched.price).toFixed(2);
            if (precioEl && !precioEl.value) precioEl.value = val;
            if (amountEl && !amountEl.value) amountEl.value = val;
        }
        this.renderPeajeCustomRoutes();
        this.syncCustomPeajeUpdateButton();
        this.updateMovementBalancePreview();
    }

    onCustomPeajePriceFieldInput() {
        const precioEl = document.getElementById('peajeCustomPrecio');
        const amountEl = document.getElementById('movimientoImporte');
        if (precioEl && amountEl && precioEl.value !== amountEl.value) {
            amountEl.value = precioEl.value;
            this.updateMovementBalancePreview();
        }
        this.syncCustomPeajeUpdateButton();
    }

    onCustomPeajeAmountInput() {
        const customMode = document.getElementById('peajeCustomMode');
        if (!this.isPeajeCategorySelected() || !customMode || customMode.classList.contains('hidden')) return;
        const amountEl = document.getElementById('movimientoImporte');
        const precioEl = document.getElementById('peajeCustomPrecio');
        if (precioEl && amountEl && precioEl.value !== amountEl.value) {
            precioEl.value = amountEl.value;
        }
        this.syncCustomPeajeUpdateButton();
    }

    syncCustomPeajeUpdateButton() {
        const btn = document.getElementById('peajeCustomUpdatePriceBtn');
        const hint = document.getElementById('peajeCustomHint');
        if (!btn) return;
        const matched = this.getMatchedCustomTollRoute();
        const rawPrice = document.getElementById('peajeCustomPrecio')?.value ?? document.getElementById('movimientoImporte')?.value;
        const currentPrice = rawPrice !== '' && rawPrice != null ? parseFloat(rawPrice) : NaN;
        const validPrice = Number.isFinite(currentPrice) && currentPrice >= 0;

        const differs = !!(matched && validPrice && (
            matched.price == null || Math.abs(Number(matched.price) - currentPrice) > 0.005
        ));
        btn.classList.toggle('hidden', !differs);

        if (hint) {
            if (matched) {
                hint.textContent = differs && matched.price != null
                    ? `Guardado: ${Number(matched.price).toFixed(2)} €`
                    : (matched.price != null ? `Precio guardado: ${Number(matched.price).toFixed(2)} €` : 'Trayecto guardado');
            } else {
                hint.textContent = '';
            }
        }
    }

    swapPeajeCustomRoute() {
        const fromEl = document.getElementById('peajeCustomOrigen');
        const toEl = document.getElementById('peajeCustomDestino');
        if (!fromEl || !toEl) return;
        const a = fromEl.value;
        fromEl.value = toEl.value;
        toEl.value = a;
        this.onPeajeCustomRouteChange();
    }

    async savePeajeCustomRoute() {
        if (!this.tollsManager) return;
        const from = document.getElementById('peajeCustomOrigen')?.value.trim() || '';
        const to = document.getElementById('peajeCustomDestino')?.value.trim() || '';
        const rawPrice = document.getElementById('peajeCustomPrecio')?.value || document.getElementById('movimientoImporte')?.value;
        const price = rawPrice !== '' && rawPrice != null ? parseFloat(rawPrice) : null;

        if (!from || !to) {
            this.showToast('Indica origen y destino para guardar el trayecto', 'warning');
            return;
        }
        if (from.toLowerCase() === to.toLowerCase()) {
            this.showToast('Origen y destino deben ser distintos', 'warning');
            return;
        }
        if (price != null && (!Number.isFinite(price) || price < 0)) {
            this.showToast('Indica un precio válido', 'warning');
            return;
        }

        const res = await this.tollsManager.upsertCustomRoute(this.db, { from, to, price });
        const saved = res?.route || res;
        if (!saved?.id) return;
        this._selectedCustomTollRouteId = saved.id;
        const descEl = document.getElementById('movimientoObservaciones');
        if (descEl && !descEl.value.trim()) descEl.value = `Peaje ${saved.from} → ${saved.to}`;
        this.renderPeajeCustomRoutes();
        this.syncCustomPeajeUpdateButton();
        this.notifyDriveDataChanged();
        this.showToast(
            res?.action === 'updated' ? 'Trayecto actualizado en peajes' : 'Trayecto guardado en peajes',
            'success'
        );
        setTimeout(() => lucide.createIcons(), 30);
    }

    async updatePeajeCustomRoutePrice() {
        if (!this.tollsManager) return;
        const matched = this.getMatchedCustomTollRoute();
        if (!matched) return;
        const rawPrice = document.getElementById('peajeCustomPrecio')?.value ?? document.getElementById('movimientoImporte')?.value;
        const price = parseFloat(rawPrice);
        if (!Number.isFinite(price) || price < 0) {
            this.showToast('Indica un precio válido para actualizar', 'warning');
            return;
        }
        await this.tollsManager.updateCustomRoutePrice(this.db, matched.id, price);
        this.renderPeajeCustomRoutes();
        this.syncCustomPeajeUpdateButton();
        this.notifyDriveDataChanged();
        this.showToast(`Precio actualizado a ${price.toFixed(2)} €`, 'success');
    }

    async deletePeajeCustomRoute(routeId) {
        if (!this.tollsManager) return;
        await this.tollsManager.deleteCustomRoute(this.db, routeId);
        if (String(this._selectedCustomTollRouteId || '') === String(routeId)) {
            this._selectedCustomTollRouteId = null;
        }
        this.renderPeajeCustomRoutes();
        this.syncCustomPeajeUpdateButton();
        this.notifyDriveDataChanged();
        this.showToast('Trayecto guardado eliminado', 'info');
    }

    updateTollSettingsUI() {
        const yearInput = document.getElementById('tollTariffYear');
        const status = document.getElementById('tollTariffStatus');
        if (!yearInput) return;
        if (!yearInput.value) yearInput.value = String(this.currentYear);
        const year = parseInt(yearInput.value, 10) || this.currentYear;
        if (!status || !this.tollsManager) return;
        if (this.tollsManager.hasTariffs(year)) {
            const n = this.tollsManager.countRoutes(year);
            const data = this.tollsManager.getYearData(year);
            status.textContent = `${year}: ${n} trayectos · ${data?.stations?.length || 0} estaciones (${data?.source || 'import'})`;
            status.className = 'text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400';
        } else {
            status.textContent = `${year}: sin tarifas Interbiak importadas`;
            status.className = 'text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400';
        }
    }

    async handleTollImport(e) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !this.tollsManager) return;
        const year = parseInt(document.getElementById('tollTariffYear')?.value, 10) || this.currentYear;
        try {
            this.showToast('Importando tarifas Interbiak…', 'info');
            const result = await this.tollsManager.importFile(this.db, file, year);
            if (result.multi) {
                this.showToast(`Tarifas Interbiak importadas: años ${result.years.join(', ')}`, 'success');
            } else {
                this.showToast(`${result.year}: ${result.routes} trayectos (${result.source})`, 'success');
                const yearInput = document.getElementById('tollTariffYear');
                if (yearInput) yearInput.value = String(result.year);
            }
            this.state.settings = await this.db.getAll('settings');
            this.updateTollSettingsUI();
            this.refreshPeajeUI();
            this.notifyDriveDataChanged();
        } catch (err) {
            console.error(err);
            this.showToast(err.message || 'Error al importar tarifas', 'error');
        }
    }

    async clearTollTariffs() {
        if (!this.tollsManager) return;
        const year = parseInt(document.getElementById('tollTariffYear')?.value, 10) || this.currentYear;
        const ok = await this.showConfirm({
            title: 'Borrar tarifas Interbiak',
            message: `¿Eliminar las tarifas de peaje Interbiak del año ${year}?`,
            confirmLabel: 'Borrar',
            danger: true
        });
        if (!ok) return;
        this.tollsManager.clearYear(year);
        await this.tollsManager.saveTariffs(this.db);
        this.updateTollSettingsUI();
        this.refreshPeajeUI();
        this.showToast(`Tarifas ${year} eliminadas`, 'success');
        this.notifyDriveDataChanged();
    }

    isCurrentCalendarMonth() {
        const now = new Date();
        return this.currentYear === now.getFullYear() && this.currentMonth === now.getMonth() + 1;
    }

    syncMesViewScopeForMonth() {
        if (this.mesViewScope === 'toToday' && !this.isCurrentCalendarMonth()) {
            this.mesViewScope = 'full';
        }
    }

    getMesDateRange() {
        const start = new Date(this.currentYear, this.currentMonth - 1, 1);
        let end = new Date(this.currentYear, this.currentMonth, 0, 23, 59, 59);
        const untilToday = this.mesViewScope === 'toToday' && this.isCurrentCalendarMonth();
        if (untilToday) {
            const now = new Date();
            end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
        }
        return { start, end, untilToday };
    }

    updateMesScopeToggleUI() {
        const canUseToday = this.isCurrentCalendarMonth();
        document.querySelectorAll('.mes-scope-btn').forEach((btn) => {
            const scope = btn.dataset.mesScope;
            const active = scope === this.mesViewScope;
            btn.disabled = scope === 'toToday' && !canUseToday;
            btn.className = 'mes-scope-btn flex-1 sm-flex-none min-w-0 truncate px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-all ' + (
                active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10 font-semibold'
                    : btn.disabled
                        ? 'text-slate-400 dark:text-slate-500 opacity-40 cursor-not-allowed font-medium'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
            );
            if (scope === 'toToday') {
                btn.title = canUseToday
                    ? 'Solo movimientos hasta hoy'
                    : 'Disponible solo en el mes actual';
            } else {
                btn.title = 'Todos los movimientos del mes';
            }
        });

        const hint = document.getElementById('mesScopeHint');
        if (hint) {
            if (this.mesViewScope === 'toToday' && canUseToday) {
                const today = new Date();
                hint.textContent = `Del 1 al ${today.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;
            } else if (!canUseToday) {
                hint.textContent = '«Hasta hoy» solo aplica al mes en curso';
            } else {
                hint.textContent = '';
            }
        }
    }

    // ——— Nóminas ———
    async loadNominasView() {
        await this.flushPendingNominasSave();
        if (!this.nominasMonth) this.nominasMonth = this.currentMonth;
        await this.payrollManager.loadConfig(this.db);
        this.renderNominasConfigFields();
        await this.fillNominasAccountSelect();
        await this.fillNominasCategorySelect();
        await this.ensureNominasYearCache();
        this.populateNominasMonthSelect();
        this.applyNominasModeUI();
        this.renderNominasActiveView();
        setTimeout(() => lucide.createIcons(), 50);
    }

    applyNominasModeUI() {
        const isSheet = this.nominasMode === 'sheet';
        const container = document.getElementById('nominasContainer');
        if (container) {
            container.classList.toggle('max-w-3xl', !isSheet);
            container.classList.toggle('max-w-full', isSheet);
        }
        const viewsContainer = document.getElementById('viewsContainer');
        if (viewsContainer && this.currentView === 'nominas') {
            viewsContainer.classList.remove('max-w-[1680px]');
            viewsContainer.classList.add('max-w-7xl');
        }
        document.getElementById('nominasMonthlyPanel')?.classList.toggle('hidden', isSheet);
        document.getElementById('nominasSheetPanel')?.classList.toggle('hidden', !isSheet);

        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];
        const mBtn = document.getElementById('nominasModeMonthBtn');
        const sBtn = document.getElementById('nominasModeSheetBtn');
        if (mBtn && sBtn) {
            mBtn.classList.remove(...activeCls, ...inactiveCls);
            mBtn.classList.add(...(isSheet ? inactiveCls : activeCls));
            sBtn.classList.remove(...activeCls, ...inactiveCls);
            sBtn.classList.add(...(isSheet ? activeCls : inactiveCls));
        }
    }

    async setNominasMode(mode) {
        if (mode !== 'month' && mode !== 'sheet') return;
        await this.flushPendingNominasSave();
        this.nominasMode = mode;
        this.applyNominasModeUI();
        this.renderNominasActiveView();
        setTimeout(() => lucide.createIcons(), 30);
    }

    renderNominasActiveView(opts = {}) {
        if (this.nominasMode === 'sheet') {
            this.renderNominasSheet(opts);
        } else {
            this.renderNominasMonthForm(opts);
        }
    }

    populateNominasMonthSelect() {
        const sel = document.getElementById('nominasMonthSelect');
        if (!sel) return;
        const names = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        sel.innerHTML = names.map((n, i) =>
            `<option value="${i + 1}" ${this.nominasMonth === i + 1 ? 'selected' : ''}>${n} ${this.currentYear}</option>`
        ).join('');
    }

    async changeNominasMonth(delta) {
        await this.flushPendingNominasSave();
        let m = (this.nominasMonth || this.currentMonth) + delta;
        let y = this.currentYear;
        if (m < 1) {
            m = 12;
            y -= 1;
        } else if (m > 12) {
            m = 1;
            y += 1;
        }
        if (y !== this.currentYear) {
            await this.setCurrentYear(y, { refresh: false });
        }
        this.nominasMonth = m;
        await this.loadNominasView();
    }

    async ensureNominasYearCache() {
        const year = this.currentYear;
        const allPayrolls = await this.payrollManager.getAllPayrolls(this.db);
        const yearHistory = allPayrolls.filter((p) => p.year === year);
        this.nominasCache = {};
        for (let m = 1; m <= 12; m++) {
            const existing = yearHistory.find((p) => p.month === m);
            if (existing) {
                const normalized = this._normalizePayrollRecord(existing);
                normalized._inheritedFrom = null;
                this.nominasCache[m] = normalized;
                continue;
            }
            const prev = this.payrollManager.findPreviousPayroll(allPayrolls, year, m);
            if (prev) {
                const inheritedInputs = this.payrollManager.inheritInputsForNextMonth(prev, year);
                const rec = this.payrollManager.createMonthRecord(year, m, inheritedInputs);
                rec._inheritedFrom = { year: prev.year, month: prev.month };
                this.nominasCache[m] = rec;
            } else {
                const rec = this.payrollManager.createMonthRecord(year, m);
                rec._inheritedFrom = null;
                this.nominasCache[m] = rec;
            }
        }
    }

    _refreshUncomputedInheritedMonths() {
        if (!this.nominasCache) return;
        for (let m = 2; m <= 12; m++) {
            const cur = this.nominasCache[m];
            if (!cur || cur.id != null || cur.calculatedAt || cur._dirty) continue;
            let prevSaved = null;
            for (let k = m - 1; k >= 1; k--) {
                const c = this.nominasCache[k];
                if (c && (c.id != null || c.calculatedAt)) {
                    prevSaved = c;
                    break;
                }
            }
            if (prevSaved) {
                cur.inputs = this.payrollManager.inheritInputsForNextMonth(prevSaved, this.currentYear);
                cur._inheritedFrom = { year: this.currentYear, month: prevSaved.month };
            }
        }
    }

    _normalizePayrollRecord(rec) {
        if (rec.inputs && rec.results) {
            return {
                ...rec,
                inputs: this.payrollManager.extractInputs(rec, rec.year),
                results: { ...this.payrollManager.emptyResults(), ...rec.results }
            };
        }
        return this.payrollManager.createMonthRecord(rec.year, rec.month, {
            sueldoBrutoAnual: rec.gross?.annual || 0,
            teletrabajo: 0,
            upGourmet: 0,
            isExtra: false,
            irpfPct: 18,
            dietaCompletaDias: 0,
            dietaMediaDias: 0,
            dietaExtrCompletaDias: 0,
            dietaExtrMediaDias: 0,
            kilometros: 0
        });
    }

    async fillNominasAccountSelect() {
        const sel = document.getElementById('nominasIncomeAccount');
        if (!sel) return;
        const accounts = this.state.accounts || [];
        const prev = sel.value;
        sel.innerHTML = accounts.map((a) =>
            `<option value="${a.id}">${this.escapeHtml(a.name)}</option>`
        ).join('') || '<option value="">Sin cuentas</option>';
        if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    }

    async fillNominasCategorySelect(preferredCategoryId = null) {
        const sel = document.getElementById('nominasIncomeCategory');
        if (!sel) return;
        const cats = await this.categoriesManager.getIncomeCategories(this.db);
        const prev = sel.value;
        sel.innerHTML = cats.map((c) =>
            `<option value="${this.escapeHtml(c.id)}">${this.escapeHtml(c.name)}</option>`
        ).join('') || '<option value="">Sin categorías</option>';

        const hasOpt = (id) => id && [...sel.options].some((o) => o.value === id);
        if (hasOpt(preferredCategoryId)) {
            sel.value = preferredCategoryId;
        } else if (hasOpt(prev)) {
            sel.value = prev;
        } else if (hasOpt('ingreso_nomina')) {
            sel.value = 'ingreso_nomina';
        } else {
            const nominaMatch = cats.find((c) =>
                String(c.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes('nomina')
            );
            if (nominaMatch && hasOpt(nominaMatch.id)) {
                sel.value = nominaMatch.id;
            }
        }
    }

    renderNominasConfigFields() {
        const box = document.getElementById('nominasConfigFields');
        if (!box) return;
        const cfg = this.payrollManager.config;
        const year = this.currentYear;
        const month = this.nominasMonth || this.currentMonth;
        const dieta = this.payrollManager.getDietaTarifa(year, month);
        const cot = this.payrollManager.getRatesForYear(year);

        const fieldHtml = ([key, label, val]) => `
            <div>
                <label class="block text-xs text-gray-500 dark:text-gray-400 mb-0.5" for="ncfg_${key}">${label}</label>
                <input type="number" step="any" id="ncfg_${key}" data-ncfg="${key}" value="${val}"
                    class="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 rounded-md text-sm">
            </div>`;

        const porcentajes = [
            ['porcentajeEPSV', 'EPSV empresa (%)', (cfg.porcentajeEPSV * 100)],
            ['porcentajeFormacion', 'Formación (%)', (cfg.porcentajeFormacion * 100)],
            ['porcentajeDesempleo', 'Desempleo (%)', (cfg.porcentajeDesempleo * 100)],
            ['meiYear', `MEI ${year} (%)`, cot.mei * 100],
            ['contComunesYear', `Cont. comunes ${year} (%)`, cot.contComunes * 100],
            ['defaultIrpfPct', 'IRPF % por defecto', cfg.defaultIrpfPct || 18]
        ];
        const otras = [
            ['limExenDietaNacionalCompleta', 'Exención dieta nac. completa (€/día)', cfg.limExenDietaNacionalCompleta],
            ['limExenDietaNacionalMedia', 'Exención dieta nac. media (€/día)', cfg.limExenDietaNacionalMedia],
            ['limExenDietaExtranjeraCompleta', 'Exención dieta extr. completa (€/día)', cfg.limExenDietaExtranjeraCompleta],
            ['limExenDietaExtranjeraMedia', 'Exención dieta extr. media (€/día)', cfg.limExenDietaExtranjeraMedia],
            ['dietaCompletaYear', `Tarifa dieta completa ${year} (€/día)`, dieta.completa],
            ['dietaMediaYear', `Tarifa dieta media ${year} (€/día)`, dieta.media],
            ['limExenKilometraje', 'Exención km (€/km)', cfg.limExenKilometraje],
            ['precioKilometro', 'Precio km cobrado (€/km)', cfg.precioKilometro],
            ['valorDescEsp', 'Descuento especial fijo (€)', cfg.valorDescEsp],
            ['defaultSueldoBrutoAnual', 'Sueldo bruto anual por defecto', cfg.defaultSueldoBrutoAnual || 0]
        ];

        box.className = 'space-y-4';
        box.innerHTML = `
            <div>
                <h4 class="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">Porcentajes</h4>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${porcentajes.map(fieldHtml).join('')}</div>
            </div>
            <div>
                <h4 class="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">Otras variables</h4>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${otras.map(fieldHtml).join('')}</div>
            </div>`;
    }

    readNominasConfigFromUI() {
        const num = (key) => {
            const el = document.getElementById(`ncfg_${key}`);
            return el ? parseFloat(el.value) || 0 : 0;
        };
        const year = String(this.currentYear);
        const month = String(this.nominasMonth || this.currentMonth);
        const cfg = { ...this.payrollManager.config };
        cfg.limExenDietaNacionalCompleta = num('limExenDietaNacionalCompleta');
        cfg.limExenDietaNacionalMedia = num('limExenDietaNacionalMedia');
        cfg.limExenDietaExtranjeraCompleta = num('limExenDietaExtranjeraCompleta');
        cfg.limExenDietaExtranjeraMedia = num('limExenDietaExtranjeraMedia');
        cfg.limExenKilometraje = num('limExenKilometraje');
        cfg.precioKilometro = num('precioKilometro');
        cfg.porcentajeEPSV = num('porcentajeEPSV') / 100;
        cfg.porcentajeFormacion = num('porcentajeFormacion') / 100;
        cfg.porcentajeDesempleo = num('porcentajeDesempleo') / 100;
        cfg.valorDescEsp = num('valorDescEsp');
        cfg.defaultSueldoBrutoAnual = num('defaultSueldoBrutoAnual');
        cfg.defaultIrpfPct = num('defaultIrpfPct');
        const prevYearDieta = cfg.dietaTarifaPorAnio?.[year] || {};
        const nextCompleta = num('dietaCompletaYear');
        const nextMedia = num('dietaMediaYear');
        const hasMonthOverride = Boolean(prevYearDieta?.porMes?.[month]);
        if (hasMonthOverride) {
            cfg.dietaTarifaPorAnio = {
                ...cfg.dietaTarifaPorAnio,
                [year]: {
                    ...prevYearDieta,
                    media: nextMedia,
                    porMes: {
                        ...(prevYearDieta.porMes || {}),
                        [month]: { ...(prevYearDieta.porMes?.[month] || {}), completa: nextCompleta }
                    }
                }
            };
        } else {
            cfg.dietaTarifaPorAnio = {
                ...cfg.dietaTarifaPorAnio,
                [year]: {
                    ...prevYearDieta,
                    completa: nextCompleta,
                    media: nextMedia
                }
            };
        }
        cfg.cotizacionPorAnio = {
            ...cfg.cotizacionPorAnio,
            [year]: { mei: num('meiYear') / 100, contComunes: num('contComunesYear') / 100 }
        };
        return cfg;
    }

    async saveNominasConfigFromUI() {
        const cfg = this.readNominasConfigFromUI();
        await this.payrollManager.saveConfig(this.db, cfg);
        this.renderNominasActiveView();
        this.showToast('Constantes de nómina guardadas', 'success');
        this.notifyDriveDataChanged();
    }

    async resetNominasConfig() {
        const ok = await this.showConfirm({
            title: 'Restaurar constantes',
            message: '¿Volver a los valores por defecto del script (límites, MEI, dietas…)?',
            confirmLabel: 'Restaurar'
        });
        if (!ok) return;
        await this.payrollManager.saveConfig(this.db, this.payrollManager.getDefaultConfig());
        this.renderNominasConfigFields();
        this.renderNominasActiveView();
        this.showToast('Constantes restauradas', 'success');
    }

    _nominasFieldValue(v) {
        if (v == null || v === '' || Number.isNaN(v)) return '';
        return Number(v);
    }

    _resolvePayrollMonthDefaults(month) {
        const cfg = this.payrollManager.config;
        const rates = this.payrollManager.getRatesForYear(this.currentYear);
        const dieta = this.payrollManager.getDietaTarifa(this.currentYear, month);
        const roundPct = (x) => Math.round((x * 100 + Number.EPSILON) * 10000) / 10000;
        return {
            numPagas: 14,
            dietaCompletaTarifa: Number(dieta.completa),
            dietaMediaTarifa: Number(dieta.media),
            limExenDietaNacionalCompleta: Number(cfg.limExenDietaNacionalCompleta),
            limExenDietaNacionalMedia: Number(cfg.limExenDietaNacionalMedia),
            limExenDietaExtranjeraCompleta: Number(cfg.limExenDietaExtranjeraCompleta),
            limExenDietaExtranjeraMedia: Number(cfg.limExenDietaExtranjeraMedia),
            precioKilometro: Number(cfg.precioKilometro),
            limExenKilometraje: Number(cfg.limExenKilometraje),
            epsvPct: roundPct(rates.epsv),
            meiPct: roundPct(rates.mei),
            contComunesPct: roundPct(rates.contComunes),
            formacionPct: roundPct(rates.formacion),
            desempleoPct: roundPct(rates.desempleo),
            valorDescEsp: Number(cfg.valorDescEsp)
        };
    }

    _getPayrollDisplayData(month) {
        const rec = this.nominasCache?.[month];
        if (!rec) return null;
        const ov = rec.manualOverrides || {};
        const hasOv = Object.values(ov).some(Boolean);
        const liveCalc = hasOv
            ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, ov, this.currentYear, null, month)
            : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, month);

        const results = { ...(liveCalc.results || {}) };

        // Si es un registro guardado antiguo con valores en results que falten en el cálculo, preservarlos
        if (rec.results && typeof rec.results === 'object') {
            Object.keys(rec.results).forEach((k) => {
                if (results[k] == null && rec.results[k] != null && Number.isFinite(Number(rec.results[k]))) {
                    results[k] = Number(rec.results[k]);
                }
            });
        }

        const intermediate = liveCalc.intermediate || rec.intermediate || {};
        const breakdown = (liveCalc.breakdown && liveCalc.breakdown.length)
            ? liveCalc.breakdown
            : (rec.breakdown || []);

        return {
            rec,
            results,
            intermediate,
            breakdown,
            isSaved: Boolean(rec.calculatedAt),
            isInherited: Boolean(rec._inheritedFrom)
        };
    }

    renderNominasMonthForm(opts = {}) {
        const wrap = document.getElementById('nominasMonthForm');
        const month = this.nominasMonth || this.currentMonth;
        if (!wrap || !this.nominasCache?.[month]) return;
        const sameMonth = wrap.dataset.renderedMonth === String(month);
        const wasBaseOpen = opts.keepBaseOpen ?? (sameMonth && Boolean(document.getElementById('nominasSecBaseDetails')?.open));
        const wasCompOpen = opts.keepCompOpen ?? (sameMonth && Boolean(document.getElementById('nominasSecComplementosDetails')?.open));
        const wasDietasOpen = opts.keepDietasOpen ?? (sameMonth && Boolean(document.getElementById('nominasSecDietasDetails')?.open));
        const wasMonthCfgOpen = opts.keepMonthCfgOpen ?? (sameMonth && Boolean(document.getElementById('nominasMonthConfigDetails')?.open));
        const wasBreakdownOpen = opts.keepBreakdownOpen ?? (sameMonth && Boolean(document.getElementById('nominasBreakdownDetails')?.open));
        wrap.dataset.renderedMonth = String(month);

        const data = this._getPayrollDisplayData(month);
        const rec = data.rec;
        const inp = rec.inputs || {};
        const rateOv = (inp.rateOverrides && typeof inp.rateOverrides === 'object') ? inp.rateOverrides : {};
        const res = data.results || {};
        const inter = data.intermediate || {};
        const ov = rec.manualOverrides || {};
        const defs = this._resolvePayrollMonthDefaults(month);

        const linkedTx = rec.linkedTransactionId
            ? (this.state.transactions || []).find((t) => t.id === rec.linkedTransactionId)
            : null;
        const linked = !!linkedTx;

        const accSel = document.getElementById('nominasIncomeAccount');
        if (accSel && linkedTx?.accountId != null) {
            const accVal = String(linkedTx.accountId);
            if ([...accSel.options].some((o) => o.value === accVal)) accSel.value = accVal;
        }
        const catSel = document.getElementById('nominasIncomeCategory');
        if (catSel && linkedTx?.category) {
            if ([...catSel.options].some((o) => o.value === linkedTx.category)) catSel.value = linkedTx.category;
        }

        const cfg = this.payrollManager.config;
        const effectivePagas = inp.numPagas != null && inp.numPagas !== '' ? Number(inp.numPagas) : defs.numPagas;
        const autoBrutoMes = ((Number(inp.sueldoBrutoAnual) || 0) / Math.max(1, effectivePagas)).toFixed(2);
        const baseBrutoForDef = (inp.brutoMensualOverride != null && inp.brutoMensualOverride !== '' && Number.isFinite(parseFloat(inp.brutoMensualOverride)))
            ? parseFloat(inp.brutoMensualOverride)
            : ((Number(inp.sueldoBrutoAnual) || 0) / Math.max(1, effectivePagas));
        const autoProPExt = (effectivePagas > 12 ? (baseBrutoForDef * (effectivePagas - 12)) / 12 : 0).toFixed(2);

        const numField = (group, key, label, value, fOpts = {}) => {
            const hasDefault = fOpts.defaultVal != null;
            const isOverridden = group === 'results'
                ? Boolean(ov[key])
                : (group === 'rateOverrides'
                    ? (value != null && value !== '')
                    : (fOpts.nullable && value != null && value !== ''));

            let displayVal = value;
            if (hasDefault && (displayVal == null || displayVal === '')) {
                displayVal = fOpts.defaultVal;
            }

            const defaultAttr = hasDefault ? ` data-default="${this.escapeHtml(String(fOpts.defaultVal))}"` : '';
            const placeholderAttr = fOpts.placeholder != null ? ` placeholder="${this.escapeHtml(String(fOpts.placeholder))}"` : '';
            const nullableAttr = fOpts.nullable ? ' data-nullable="true"' : '';
            const ringClass = isOverridden ? 'ring-1 ring-amber-400 bg-amber-50/40 dark:bg-amber-950/20' : '';
            const clearBtn = isOverridden
                ? `<button type="button" class="nominas-clear-override-btn min-h-[28px] min-w-[28px] px-2 py-1 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1 text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors" data-clear-month="${month}" data-clear-group="${group}" data-clear-key="${key}" title="Restaurar valor automático">↺ Auto</button>`
                : '';

            return `
            <div class="${fOpts.full ? 'sm:col-span-2' : ''}">
                <div class="flex items-center justify-between gap-2 mb-1.5">
                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-300" for="nf_${group}_${key}">${label}${isOverridden ? ' <span class="text-amber-600 dark:text-amber-400">(propio)</span>' : ''}</label>
                    ${clearBtn}
                </div>
                <input type="number" step="any" id="nf_${group}_${key}" class="nominas-field w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 rounded-lg tabular-nums ${ringClass} ${fOpts.highlight ? 'text-lg font-semibold' : ''}"
                    data-month="${month}" data-group="${group}" data-key="${key}"${nullableAttr}${defaultAttr}${placeholderAttr} value="${this._nominasFieldValue(displayVal)}">
            </div>`;
        };

        const hasMonthAdjustments = Boolean(
            (Number(inp.otrosExentos) || 0) !== 0
            || (Number(inp.otrasDeducciones) || 0) !== 0
            || (Number(inp.ajusteDevengado) || 0) !== 0
            || (inp.numPagas != null && inp.numPagas !== '')
            || (inp.brutoMensualOverride != null && inp.brutoMensualOverride !== '')
            || (inp.proPExtOverride != null && inp.proPExtOverride !== '')
            || (inp.pagaExtraOverride != null && inp.pagaExtraOverride !== '')
            || Object.values(rateOv).some((v) => v != null && v !== '')
        );
        const manualResultCount = Object.values(ov).filter(Boolean).length;

        const monthNames = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        const statusPill = data.isSaved
            ? '<span class="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Guardada</span>'
            : (data.isInherited
                ? `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-300"><span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>Previsión · de ${monthNames[rec._inheritedFrom.month]}</span>`
                : '<span class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>Previsión sin guardar</span>');

        const fmtVal = (v) => (v != null && Number.isFinite(Number(v)) ? this.formatCurrency(Number(v)) : '0,00 €');

        const dietasGravadasTotal = (inter.dietaNacionalCompletaReal || 0)
            + (inter.dietaNacionalMediaReal || 0)
            + (inter.dietaExtrCompletaReal || 0)
            + (inter.dietaExtrMediaReal || 0);
        const dietasExentasTotal = (inter.extraDietaCompleta || 0)
            + (inter.extraDietaMedia || 0)
            + (inter.extraDietaExtrCompleta || 0)
            + (inter.extraDietaExtrMedia || 0);
        const kmGravado = inter.kilometrajeReal || 0;
        const kmExento = inter.extraKilometraje || 0;
        const totalExentosMes = dietasExentasTotal + kmExento + (Number(inp.otrosExentos) || 0);

        const kpiStrip = `
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2.5 border-t border-amber-200/70 dark:border-amber-800/40">
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-3 py-2">
                    <p class="text-xs text-slate-500 dark:text-slate-400">Total devengado</p>
                    <p class="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">${fmtVal(res.totalDevengado)}</p>
                </div>
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-3 py-2">
                    <p class="text-xs text-slate-500 dark:text-slate-400">Base SS</p>
                    <p class="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">${fmtVal(res.totalBaseSS)}</p>
                </div>
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-3 py-2">
                    <p class="text-xs text-slate-500 dark:text-slate-400">Base IRPF</p>
                    <p class="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">${fmtVal(res.baseIRPF)}</p>
                </div>
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-3 py-2">
                    <p class="text-xs text-slate-500 dark:text-slate-400">Total deducciones</p>
                    <p class="text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">${fmtVal(res.totalDeducciones)}</p>
                </div>
            </div>`;

        wrap.innerHTML = `
            <div class="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">${monthNames[month]} ${this.currentYear}</span>
                    ${statusPill}
                </div>
                ${numField('results', 'previsionNeto', 'Previsión nómina (Sueldo Neto)', res.previsionNeto, { full: true, highlight: true })}
                ${kpiStrip}
            </div>

            <!-- Bloque 1: Cuantías organizadas (todas colapsadas por defecto) -->
            <div class="space-y-3">
                <details id="nominasSecBaseDetails" class="rounded-xl border border-gray-200 dark:border-gray-700 group" ${wasBaseOpen ? 'open' : ''}>
                    <summary class="cursor-pointer text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 px-3.5 py-3 select-none flex items-center justify-between gap-2">
                        <span>1 · Salario base y retención</span>
                        <span class="text-xs font-normal text-slate-500 dark:text-slate-400 tabular-nums">${fmtVal(inp.sueldoBrutoAnual)}/año · ${Number(inp.irpfPct) || 0}% IRPF${inp.isExtra ? ' · Con extra' : ''}</span>
                    </summary>
                    <div class="px-3.5 pb-3.5 pt-2 border-t border-gray-100 dark:border-gray-800">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            ${numField('inputs', 'sueldoBrutoAnual', 'Sueldo bruto anual (€)', inp.sueldoBrutoAnual)}
                            ${numField('inputs', 'irpfPct', '% IRPF', inp.irpfPct)}
                            ${numField('inputs', 'numPagas', 'Nº de pagas anuales', inp.numPagas, { nullable: true, defaultVal: defs.numPagas })}
                        </div>
                        <div class="mt-2.5 flex items-center gap-3">
                            <label class="inline-flex items-center gap-2 cursor-pointer text-sm dark:text-gray-200">
                                <input type="checkbox" id="nf_inputs_isExtra" class="nominas-field w-4 h-4 accent-primary" data-month="${month}" data-group="inputs" data-key="isExtra" ${inp.isExtra ? 'checked' : ''}>
                                Paga extra este mes
                            </label>
                        </div>
                    </div>
                </details>

                <details id="nominasSecComplementosDetails" class="rounded-xl border border-gray-200 dark:border-gray-700 group" ${wasCompOpen ? 'open' : ''}>
                    <summary class="cursor-pointer text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 px-3.5 py-3 select-none flex items-center justify-between gap-2">
                        <span>2 · Complementos y variaciones del mes</span>
                        <span class="text-xs font-normal text-slate-500 dark:text-slate-400 tabular-nums">${fmtVal((Number(inp.teletrabajo) || 0) + (Number(inp.upGourmet) || 0) + (Number(inp.atrasos) || 0) + (Number(inp.plusNoCotizable) || 0))}</span>
                    </summary>
                    <div class="px-3.5 pb-3.5 pt-2 border-t border-gray-100 dark:border-gray-800">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            ${numField('inputs', 'teletrabajo', 'Teletrabajo (€)', inp.teletrabajo)}
                            ${numField('inputs', 'upGourmet', 'Ticket comida / UP Gourmet (€)', inp.upGourmet)}
                            ${numField('inputs', 'atrasos', 'Atrasos / Plus cotizable (€)', inp.atrasos)}
                            ${numField('inputs', 'plusNoCotizable', 'Plus solo IRPF / no cotiza (€)', inp.plusNoCotizable)}
                        </div>
                    </div>
                </details>

                <details id="nominasSecDietasDetails" class="rounded-xl border border-gray-200 dark:border-gray-700 group" ${wasDietasOpen ? 'open' : ''}>
                    <summary class="cursor-pointer text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 px-3.5 py-3 select-none flex items-center justify-between gap-2">
                        <span>3 · Dietas y kilometraje</span>
                        <span class="text-xs font-normal text-slate-500 dark:text-slate-400 tabular-nums">${(dietasGravadasTotal + dietasExentasTotal + kmGravado + kmExento) > 0 ? `Gravado: ${fmtVal(dietasGravadasTotal + kmGravado)} · Exento: ${fmtVal(dietasExentasTotal + kmExento)}` : '0,00 €'}</span>
                    </summary>
                    <div class="px-3.5 pb-3.5 pt-2 border-t border-gray-100 dark:border-gray-800">
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            ${numField('inputs', 'dietaCompletaDias', 'Dieta nac. completa (días)', inp.dietaCompletaDias)}
                            ${numField('inputs', 'dietaMediaDias', 'Dieta nac. media (días)', inp.dietaMediaDias)}
                            ${numField('inputs', 'dietaExtrCompletaDias', 'Dieta extr. completa (días)', inp.dietaExtrCompletaDias)}
                            ${numField('inputs', 'dietaExtrMediaDias', 'Dieta extr. media (días)', inp.dietaExtrMediaDias)}
                            ${numField('inputs', 'kilometros', 'Kilometraje (km)', inp.kilometros)}
                        </div>
                    </div>
                </details>
            </div>

            <!-- Bloque 2: Tarifas, límites y ajustes puntuales (siempre rellenos con valor activo) -->
            <details id="nominasMonthConfigDetails" class="rounded-xl border border-gray-200 dark:border-gray-700" ${wasMonthCfgOpen ? 'open' : ''}>
                <summary class="cursor-pointer text-sm font-semibold dark:text-gray-100 px-3.5 py-2.5 select-none flex items-center justify-between gap-2">
                    <span>Tarifas, límites de exención, % y ajustes del mes${hasMonthAdjustments ? ' <span class="text-xs font-medium text-amber-600 dark:text-amber-400">· personalizado</span>' : ''}</span>
                </summary>
                <div class="px-3.5 pb-3.5 pt-2 space-y-4 border-t border-gray-100 dark:border-gray-800">
                    <div>
                        <p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Ajustes puntuales del mes</p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            ${numField('inputs', 'brutoMensualOverride', 'Bruto mensual manual (€)', inp.brutoMensualOverride, { nullable: true, placeholder: `Auto: ${autoBrutoMes}` })}
                            ${numField('inputs', 'proPExtOverride', 'Prorrata paga extra manual (€)', inp.proPExtOverride, { nullable: true, placeholder: `Auto: ${autoProPExt}` })}
                            ${numField('inputs', 'pagaExtraOverride', 'Paga extra bruta manual (€)', inp.pagaExtraOverride, { nullable: true, placeholder: `Auto: ${inp.isExtra ? baseBrutoForDef.toFixed(2) : '0.00'}` })}
                            ${numField('inputs', 'otrosExentos', 'Otros abonos exentos (€)', inp.otrosExentos)}
                            ${numField('inputs', 'otrasDeducciones', 'Otras deducciones / anticipos (€)', inp.otrasDeducciones)}
                        </div>
                    </div>
                    <div>
                        <p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Tarifas, exenciones y cotizaciones activas este mes (edita para cambiar solo este mes)</p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            ${numField('rateOverrides', 'dietaCompletaTarifa', 'Tarifa dieta completa (€/d)', rateOv.dietaCompletaTarifa, { nullable: true, defaultVal: defs.dietaCompletaTarifa })}
                            ${numField('rateOverrides', 'limExenDietaNacionalCompleta', 'Lím. exenc. nac. comp. (€/d)', rateOv.limExenDietaNacionalCompleta, { nullable: true, defaultVal: defs.limExenDietaNacionalCompleta })}
                            ${numField('rateOverrides', 'limExenDietaExtranjeraCompleta', 'Lím. exenc. extr. comp. (€/d)', rateOv.limExenDietaExtranjeraCompleta, { nullable: true, defaultVal: defs.limExenDietaExtranjeraCompleta })}
                            ${numField('rateOverrides', 'dietaMediaTarifa', 'Tarifa dieta media (€/d)', rateOv.dietaMediaTarifa, { nullable: true, defaultVal: defs.dietaMediaTarifa })}
                            ${numField('rateOverrides', 'limExenDietaNacionalMedia', 'Lím. exenc. nac. med. (€/d)', rateOv.limExenDietaNacionalMedia, { nullable: true, defaultVal: defs.limExenDietaNacionalMedia })}
                            ${numField('rateOverrides', 'limExenDietaExtranjeraMedia', 'Lím. exenc. extr. med. (€/d)', rateOv.limExenDietaExtranjeraMedia, { nullable: true, defaultVal: defs.limExenDietaExtranjeraMedia })}
                            ${numField('rateOverrides', 'precioKilometro', 'Precio km (€/km)', rateOv.precioKilometro, { nullable: true, defaultVal: defs.precioKilometro })}
                            ${numField('rateOverrides', 'limExenKilometraje', 'Lím. exenc. km (€/km)', rateOv.limExenKilometraje, { nullable: true, defaultVal: defs.limExenKilometraje })}
                            ${numField('rateOverrides', 'epsvPct', '% EPSV empresa', rateOv.epsvPct, { nullable: true, defaultVal: defs.epsvPct })}
                            ${numField('rateOverrides', 'meiPct', '% MEI', rateOv.meiPct, { nullable: true, defaultVal: defs.meiPct })}
                            ${numField('rateOverrides', 'contComunesPct', '% Cont. comunes', rateOv.contComunesPct, { nullable: true, defaultVal: defs.contComunesPct })}
                            ${numField('rateOverrides', 'formacionPct', '% Formación', rateOv.formacionPct, { nullable: true, defaultVal: defs.formacionPct })}
                            ${numField('rateOverrides', 'desempleoPct', '% Desempleo', rateOv.desempleoPct, { nullable: true, defaultVal: defs.desempleoPct })}
                            ${numField('rateOverrides', 'valorDescEsp', 'Dcto. especie fijo (€)', rateOv.valorDescEsp, { nullable: true, defaultVal: defs.valorDescEsp })}
                            <div>
                                <label class="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" for="nf_rateOverrides_descEspecieMode">Modo dcto. especie</label>
                                <select id="nf_rateOverrides_descEspecieMode" class="nominas-field w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 rounded-lg ${rateOv.descEspecieMode ? 'ring-1 ring-amber-400' : ''}"
                                    data-month="${month}" data-group="rateOverrides" data-key="descEspecieMode" data-nullable="true">
                                    <option value="" ${!rateOv.descEspecieMode ? 'selected' : ''}>Global (${cfg.descEspecieMode === 'fixed' ? 'Fijo' : '= EPSV'})</option>
                                    <option value="epsv" ${rateOv.descEspecieMode === 'epsv' ? 'selected' : ''}>Igual a EPSV</option>
                                    <option value="fixed" ${rateOv.descEspecieMode === 'fixed' ? 'selected' : ''}>Importe fijo</option>
                                </select>
                            </div>
                        </div>
                    </div>
                    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-700/80">
                        <p class="text-xs text-slate-500 dark:text-slate-400">Tras ajustar tarifas o límites, pulsa «Calcular» (o edita directo en la Hoja anual).</p>
                        <button type="button" id="nominasClearMonthOverridesBtn" class="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-gray-700 whitespace-nowrap">
                            Restaurar tarifas del año
                        </button>
                    </div>
                </div>
            </details>

            <!-- Bloque 3: Desglose completo editable (Devengos · Bases · Deducciones) -->
            <details id="nominasBreakdownDetails" class="rounded-xl border border-gray-200 dark:border-gray-700" ${wasBreakdownOpen ? 'open' : ''}>
                <summary class="cursor-pointer text-sm font-semibold dark:text-gray-100 px-3.5 py-2.5 select-none flex items-center justify-between gap-2">
                    <span>Desglose de nómina (Devengos · Bases · Deducciones)${manualResultCount ? ` <span class="text-xs font-medium text-amber-600 dark:text-amber-400">· ${manualResultCount} manual(es)</span>` : ''}</span>
                </summary>
                <div class="px-3.5 pb-3.5 pt-2 space-y-4 border-t border-gray-100 dark:border-gray-800">
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Devengos</p>
                            <span class="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">Total devengado: ${fmtVal(res.totalDevengado)}</span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            ${numField('results', 'brutoMensual', 'Salario bruto mensual', res.brutoMensual)}
                            ${numField('results', 'pagaExtraBruta', 'Paga extra bruta', res.pagaExtraBruta)}
                            ${numField('results', 'epsv', 'EPSV empresa', res.epsv)}
                            ${numField('inputs', 'ajusteDevengado', 'Ajuste nómina (+/- €)', inp.ajusteDevengado)}
                        </div>
                    </div>
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Bases y datos</p>
                            <span class="text-xs tabular-nums text-slate-500 dark:text-slate-400">Remuneración total: ${fmtVal(res.remuneracionTotal)}</span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            ${numField('results', 'proPExt', 'Prorrata paga extra (ProPEx)', res.proPExt)}
                            ${numField('results', 'totalBaseSS', 'Base SS', res.totalBaseSS)}
                            ${numField('results', 'baseATDes', 'Base A.T. y Desempleo', res.baseATDes)}
                            ${numField('results', 'baseIRPF', 'Base IRPF', res.baseIRPF)}
                        </div>
                    </div>
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Deducciones</p>
                            <span class="text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">Total deducciones: ${fmtVal(res.totalDeducciones)}</span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            ${numField('results', 'ticketComidaDed', 'Ticket comida (dcto.)', res.ticketComidaDed)}
                            ${numField('results', 'dctoConceptosEspecie', 'Dcto. conceptos especie', res.dctoConceptosEspecie)}
                            ${numField('results', 'mei', 'MEI', res.mei)}
                            ${numField('results', 'contComunes', 'Cont. comunes', res.contComunes)}
                            ${numField('results', 'formacion', 'Formación', res.formacion)}
                            ${numField('results', 'desempleo', 'Desempleo', res.desempleo)}
                            ${numField('results', 'irpf', 'IRPF', res.irpf)}
                        </div>
                    </div>
                    ${totalExentosMes !== 0 ? `<p class="text-xs text-emerald-700 dark:text-emerald-400">+ Abonos exentos (dietas/km/otros): <strong>${fmtVal(totalExentosMes)}</strong></p>` : ''}
                    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-700/80">
                        <p class="text-xs text-slate-500 dark:text-slate-400">Si editas una base sin fijar sus cuotas, sus deducciones asociadas se recalculan automáticamente.</p>
                        <button type="button" id="nominasRecalcBreakdownBtn" class="px-3.5 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 mobile-wrap sm-nowrap text-center">
                            Recalcular con este desglose
                        </button>
                    </div>
                </div>
            </details>

            <div class="flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-1">
                <button type="button" id="nominasCalcBtn" class="flex-1 px-4 py-2.5 rounded-lg bg-primary text-white font-medium hover:bg-blue-700">
                    Calcular y guardar
                </button>
                <button type="button" id="nominasBreakBtn" class="flex-1 px-4 py-2.5 rounded-lg border border-gray-300 dark:border-gray-600 dark:text-gray-100 font-medium hover:bg-gray-50 dark:hover:bg-gray-700">
                    Ver detalle paso a paso
                </button>
                <button type="button" id="nominasIncomeBtn" class="flex-1 px-4 py-2.5 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-400 font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/30">
                    ${linked ? 'Actualizar ingreso' : 'Añadir ingreso'}
                </button>
                <button type="button" id="nominasResetBtn" class="px-4 py-2.5 rounded-lg border border-rose-300 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30" title="Reiniciar este mes como si nunca se hubiera calculado, cargando los datos del mes anterior">
                    Resetear nómina
                </button>
            </div>
            ${linked ? '<p class="text-xs text-emerald-600 dark:text-emerald-400">Ya hay un ingreso vinculado a este mes.</p>' : ''}
        `;

        wrap.querySelectorAll('.nominas-field').forEach((el) => {
            el.addEventListener('change', (e) => this.onNominasFieldChange(e));
        });
        wrap.querySelectorAll('.nominas-clear-override-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const m = parseInt(btn.dataset.clearMonth, 10);
                const grp = btn.dataset.clearGroup || 'results';
                const k = btn.dataset.clearKey;
                this.clearSinglePayrollOverride(m, k, { keepBreakdownOpen: grp === 'results', keepMonthCfgOpen: grp !== 'results' }, grp);
            });
        });
        document.getElementById('nominasClearMonthOverridesBtn')?.addEventListener('click', () => this.clearNominasMonthOverrides(month));
        document.getElementById('nominasCalcBtn')?.addEventListener('click', () => this.calculateNominasMonth(month));
        document.getElementById('nominasRecalcBreakdownBtn')?.addEventListener('click', () => this.recalculateNominasFromBreakdown(month));
        document.getElementById('nominasBreakBtn')?.addEventListener('click', () => this.showNominasBreakdown(month));
        document.getElementById('nominasIncomeBtn')?.addEventListener('click', () => this.addNominasAsIncome(month));
        document.getElementById('nominasResetBtn')?.addEventListener('click', () => this.resetNominasMonth(month));
        setTimeout(() => lucide.createIcons(), 30);
    }

    async clearSinglePayrollOverride(month, key, opts = {}, group = 'results') {
        const rec = this.nominasCache?.[month];
        if (!rec) return;
        if (group === 'rateOverrides') {
            if (rec.inputs?.rateOverrides) delete rec.inputs.rateOverrides[key];
        } else if (group === 'inputs') {
            rec.inputs[key] = (key === 'ajusteDevengado' || key === 'atrasos' || key === 'plusNoCotizable' || key === 'otrosExentos' || key === 'otrasDeducciones')
                ? 0
                : null;
        } else {
            if (!rec.manualOverrides) rec.manualOverrides = {};
            delete rec.manualOverrides[key];
            if (key !== 'previsionNeto') {
                delete rec.manualOverrides.previsionNeto;
            }
            if (key === 'totalBaseSS') {
                delete rec.manualOverrides.baseATDes;
            }
        }
        const ov = rec.manualOverrides || {};
        const hasManual = Object.values(ov).some(Boolean);
        const calc = hasManual
            ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, ov, this.currentYear, null, month)
            : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, month);
        rec.results = { ...calc.results };
        rec.breakdown = calc.breakdown;
        rec.intermediate = calc.intermediate;
        rec.calculatedAt = new Date().toISOString();
        rec._inheritedFrom = null;
        await this.persistNominasMonth(month);
        this.renderNominasActiveView(opts);
        this.showToast('Celda restaurada a fórmula automática', 'info');
    }

    onNominasFieldChange(e) {
        const el = e.target;
        const month = parseInt(el.dataset.month, 10);
        const group = el.dataset.group;
        const key = el.dataset.key;
        const isNullable = el.dataset.nullable === 'true';
        const defVal = el.dataset.default != null ? parseFloat(el.dataset.default) : null;
        const rec = this.nominasCache[month];
        if (!rec) return;

        if (el.type === 'checkbox') {
            rec.inputs[key] = el.checked;
        } else if (group === 'rateOverrides') {
            if (!rec.inputs.rateOverrides || typeof rec.inputs.rateOverrides !== 'object') {
                rec.inputs.rateOverrides = {};
            }
            const raw = el.value;
            if (el.tagName === 'SELECT') {
                if (raw === '') delete rec.inputs.rateOverrides[key];
                else rec.inputs.rateOverrides[key] = raw;
                el.classList.toggle('ring-1', raw !== '');
                el.classList.toggle('ring-amber-400', raw !== '');
            } else {
                const num = raw === '' ? null : parseFloat(raw);
                const isSameAsDefault = defVal != null && num != null && Math.abs(num - defVal) < 0.00001;
                if (num == null || Number.isNaN(num) || isSameAsDefault) {
                    delete rec.inputs.rateOverrides[key];
                    if (defVal != null) el.value = defVal;
                    el.classList.remove('ring-1', 'ring-amber-400');
                } else {
                    rec.inputs.rateOverrides[key] = num;
                    el.classList.add('ring-1', 'ring-amber-400');
                }
            }
        } else {
            const raw = el.value;
            const num = raw === '' ? null : parseFloat(raw);
            if (group === 'inputs') {
                if (isNullable) {
                    const isSameAsDefault = defVal != null && num != null && Math.abs(num - defVal) < 0.00001;
                    rec.inputs[key] = (num == null || Number.isNaN(num) || isSameAsDefault) ? null : num;
                    if (rec.inputs[key] == null && defVal != null) el.value = defVal;
                    const hasVal = rec.inputs[key] != null;
                    el.classList.toggle('ring-1', hasVal);
                    el.classList.toggle('ring-amber-400', hasVal);
                } else {
                    rec.inputs[key] = (num == null || Number.isNaN(num)) ? 0 : num;
                }
            } else {
                el.dataset.userEdited = 'true';
                if (num == null || Number.isNaN(num)) {
                    if (rec.manualOverrides) delete rec.manualOverrides[key];
                    rec.results[key] = null;
                } else {
                    rec.results[key] = num;
                    if (!rec.manualOverrides) rec.manualOverrides = {};
                    rec.manualOverrides[key] = true;
                }
            }
        }

        if (!rec.manualOverrides) rec.manualOverrides = {};
        if (!(group === 'results' && key === 'previsionNeto')) {
            delete rec.manualOverrides.previsionNeto;
        }
        if (group === 'results' && key === 'totalBaseSS') {
            delete rec.manualOverrides.baseATDes;
        }
        if (group === 'results' && (key === 'brutoMensual' || key === 'pagaExtraBruta')) {
            delete rec.manualOverrides.totalBaseSS;
            delete rec.manualOverrides.baseATDes;
        }
        if (group === 'inputs' && (key === 'ajusteDevengado' || key === 'sueldoBrutoAnual' || key === 'atrasos' || key === 'teletrabajo' || key === 'upGourmet')) {
            delete rec.manualOverrides.totalBaseSS;
            delete rec.manualOverrides.baseATDes;
        }

        const ov = rec.manualOverrides;
        const hasManual = Object.values(ov).some(Boolean);
        const calc = hasManual
            ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, ov, this.currentYear, null, month)
            : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, month);
        rec.results = { ...calc.results };
        rec.breakdown = calc.breakdown;
        rec.intermediate = calc.intermediate;
        rec.calculatedAt = new Date().toISOString();
        rec._inheritedFrom = null;
        rec._dirty = true;

        const focusEl = document.activeElement;
        const nextFocusId = (focusEl && focusEl !== el && focusEl.id && document.getElementById('nominasMonthForm')?.contains(focusEl))
            ? focusEl.id
            : null;

        this._refreshUncomputedInheritedMonths();
        if (this._nominasPointerDown) {
            // Actualiza resultados en DOM sin destruir botones mientras hay un click en curso
            Object.entries(rec.results || {}).forEach(([rk, rv]) => {
                const inpEl = document.getElementById(`nf_results_${rk}`);
                if (inpEl && inpEl !== el && rv != null && Number.isFinite(Number(rv))) {
                    inpEl.value = this._nominasFieldValue(rv);
                }
            });
            this._nominasPendingRerender = 'month';
        } else {
            this.renderNominasMonthForm();
            if (nextFocusId) {
                const target = document.getElementById(nextFocusId);
                if (target) {
                    target.focus();
                    if (target.type === 'number' && typeof target.select === 'function') target.select();
                }
            }
        }
        this._saveNominasMonthDebounced(month);
    }

    _saveNominasMonthDebounced(month) {
        clearTimeout(this._nominasSaveTimers?.[month]);
        if (!this._nominasSaveTimers) this._nominasSaveTimers = {};
        this._nominasSaveTimers[month] = setTimeout(() => this.persistNominasMonth(month), 400);
    }

    async flushPendingNominasSave(month = null) {
        if (!this._nominasSaveTimers) return;
        const months = month != null ? [month] : Object.keys(this._nominasSaveTimers).map(Number);
        for (const m of months) {
            if (this._nominasSaveTimers[m]) {
                clearTimeout(this._nominasSaveTimers[m]);
                delete this._nominasSaveTimers[m];
                await this.persistNominasMonth(m);
            }
        }
    }

    async persistNominasMonth(month) {
        const rec = this.nominasCache[month];
        if (!rec) return;
        rec.year = this.currentYear;
        rec.month = month;
        const { _inheritedFrom, _dirty, ...toSave } = rec;
        const savedId = await this.payrollManager.saveMonthlyPayroll(this.db, toSave);
        if (savedId != null && rec.id == null) rec.id = savedId;
        rec._inheritedFrom = null;
        rec._dirty = false;
        this.notifyDriveDataChanged();
    }

    async calculateNominasMonth(month, opts = {}) {
        const rec = this.nominasCache[month];
        if (!rec) return;
        if (this._nominasSaveTimers?.[month]) {
            clearTimeout(this._nominasSaveTimers[month]);
            delete this._nominasSaveTimers[month];
        }
        if (this.nominasMode === 'month') {
            this._syncNominasMonthFromDOM(month);
        }
        const calc = this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, month);
        rec.manualOverrides = {};
        rec.results = { ...calc.results };
        rec.breakdown = calc.breakdown;
        rec.intermediate = calc.intermediate;
        rec.calculatedAt = new Date().toISOString();
        rec._inheritedFrom = null;
        await this.persistNominasMonth(month);
        this._refreshUncomputedInheritedMonths();
        this.renderNominasActiveView(opts);
        if (!opts.silent) {
            this.showToast(`Nómina calculada: ${this.formatCurrency(rec.results.previsionNeto)}`, 'success');
        }
    }

    async recalculateNominasFromBreakdown(month) {
        const rec = this.nominasCache[month];
        if (!rec) return;
        if (this._nominasSaveTimers?.[month]) {
            clearTimeout(this._nominasSaveTimers[month]);
            delete this._nominasSaveTimers[month];
        }
        this._syncNominasMonthFromDOM(month);
        const ov = { ...(rec.manualOverrides || {}) };
        delete ov.previsionNeto;

        const calc = this.payrollManager.recalculateFromBreakdown(
            rec.inputs,
            rec.results,
            ov,
            this.currentYear,
            null,
            month
        );
        rec.manualOverrides = ov;
        rec.results = { ...calc.results };
        rec.breakdown = calc.breakdown;
        rec.intermediate = calc.intermediate;
        rec.calculatedAt = new Date().toISOString();
        rec._inheritedFrom = null;
        await this.persistNominasMonth(month);
        this._refreshUncomputedInheritedMonths();
        this.renderNominasActiveView({ keepBreakdownOpen: true });
        this.showToast(`Nómina recalculada con desglose: ${this.formatCurrency(rec.results.previsionNeto)}`, 'success');
    }

    async resetNominasMonth(month) {
        const rec = this.nominasCache?.[month];
        if (!rec) return;
        if (this._nominasSaveTimers?.[month]) {
            clearTimeout(this._nominasSaveTimers[month]);
            delete this._nominasSaveTimers[month];
        }

        const names = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        const monthLabel = `${names[month] || month} ${this.currentYear}`;
        const hasLinkedTx = Boolean(
            rec.linkedTransactionId &&
            (this.state.transactions || []).some((t) => t.id === rec.linkedTransactionId)
        );
        const hasSavedOrEdited = Boolean(rec.id != null || rec.calculatedAt || rec.linkedTransactionId || rec._dirty);

        if (hasSavedOrEdited) {
            const ok = await this.showConfirm({
                title: `Resetear nómina de ${monthLabel}`,
                message: hasLinkedTx
                    ? 'Se borrarán los datos y el cálculo de este mes para volver a proponer los del mes anterior. El ingreso vinculado se desvinculará sin eliminar el movimiento de tus cuentas.'
                    : 'Se borrarán los datos y el cálculo de este mes como si nunca se hubiera calculado, cargando los datos del mes anterior.',
                confirmLabel: 'Resetear',
                danger: true
            });
            if (!ok) return;
        }

        const deleted = await this.payrollManager.deleteMonthlyPayroll(this.db, month, this.currentYear);
        await this.ensureNominasYearCache();
        this.renderNominasActiveView();

        const refreshed = this.nominasCache?.[month];
        if (refreshed?._inheritedFrom) {
            this.showToast(`Nómina reiniciada con los datos de ${names[refreshed._inheritedFrom.month]} ${refreshed._inheritedFrom.year}`, 'info');
        } else {
            this.showToast(`Nómina de ${monthLabel} reiniciada`, 'info');
        }
        if (deleted) {
            this.notifyDriveDataChanged();
        }
    }

    async clearNominasMonthOverrides(month) {
        const rec = this.nominasCache?.[month];
        if (!rec) return;
        rec.inputs.numPagas = null;
        rec.inputs.brutoMensualOverride = null;
        rec.inputs.proPExtOverride = null;
        rec.inputs.pagaExtraOverride = null;
        rec.inputs.otrosExentos = 0;
        rec.inputs.otrasDeducciones = 0;
        rec.inputs.rateOverrides = {};
        rec._dirty = true;
        if (rec.id != null || rec.calculatedAt) {
            const hasOv = rec.manualOverrides && Object.values(rec.manualOverrides).some(Boolean);
            const calc = hasOv
                ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, rec.manualOverrides, this.currentYear, null, month)
                : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, month);
            rec.results = { ...calc.results };
            rec.breakdown = calc.breakdown;
            rec.intermediate = calc.intermediate;
            await this.persistNominasMonth(month);
        }
        this.renderNominasActiveView({ keepMonthCfgOpen: true });
        this.showToast('Tarifas y ajustes del mes restaurados a valores globales', 'info');
    }

    async propagateNominasToYearEnd() {
        await this.flushPendingNominasSave();
        const srcMonth = this.nominasMonth || this.currentMonth;
        if (srcMonth >= 12) {
            this.showToast('Diciembre ya es el último mes del año', 'info');
            return;
        }
        if (this.nominasMode === 'month') {
            this._syncNominasMonthFromDOM(srcMonth);
        }
        const srcRec = this.nominasCache?.[srcMonth];
        if (!srcRec) return;

        const names = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        const existingLater = [];
        for (let m = srcMonth + 1; m <= 12; m++) {
            const target = this.nominasCache?.[m];
            if (target?.calculatedAt || target?.id != null) existingLater.push(names[m]);
        }

        const ok = await this.showConfirm({
            title: `Propagar ${names[srcMonth]} → Diciembre`,
            message: existingLater.length
                ? `Se copiarán sueldo anual, % IRPF, teletrabajo, ticket comida, nº de pagas y tarifas/límites propios de ${names[srcMonth]} a los meses ${names[srcMonth + 1]}–Diciembre y se recalcularán (manteniendo atrasos, dietas, km y pagas extra de cada mes).`
                : `Se rellenarán y calcularán los meses de ${names[srcMonth + 1]} a Diciembre partiendo de los datos base de ${names[srcMonth]}.`,
            confirmLabel: 'Propagar y calcular'
        });
        if (!ok) return;

        const srcInp = srcRec.inputs || {};
        for (let m = srcMonth + 1; m <= 12; m++) {
            const rec = this.nominasCache[m];
            if (!rec) continue;
            rec.inputs = {
                ...rec.inputs,
                sueldoBrutoAnual: srcInp.sueldoBrutoAnual,
                irpfPct: srcInp.irpfPct,
                teletrabajo: srcInp.teletrabajo,
                upGourmet: srcInp.upGourmet,
                numPagas: srcInp.numPagas ?? null,
                rateOverrides: { ...(srcInp.rateOverrides || {}) }
            };
            const hasOv = rec.manualOverrides && Object.values(rec.manualOverrides).some(Boolean);
            const calc = hasOv
                ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, rec.manualOverrides, this.currentYear, null, m)
                : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, m);
            rec.results = { ...calc.results };
            rec.breakdown = calc.breakdown;
            rec.intermediate = calc.intermediate;
            rec.calculatedAt = new Date().toISOString();
            rec._inheritedFrom = null;
            await this.persistNominasMonth(m);
        }

        this.renderNominasActiveView();
        this.showToast(`Datos de ${names[srcMonth]} propagados y calculados hasta diciembre`, 'success');
    }

    async recalculateAllNominasMonths() {
        await this.flushPendingNominasSave();
        let count = 0;
        let totalNeto = 0;
        for (let m = 1; m <= 12; m++) {
            const rec = this.nominasCache?.[m];
            if (!rec) continue;
            if (this.nominasMode === 'month' && m === (this.nominasMonth || this.currentMonth)) {
                this._syncNominasMonthFromDOM(m);
            }
            const shouldCalc = Boolean(
                rec.calculatedAt
                || rec.id != null
                || (Number(rec.inputs?.sueldoBrutoAnual) || 0) > 0
                || (Number(rec.inputs?.brutoMensualOverride) || 0) > 0
            );
            if (!shouldCalc) continue;

            const ov = { ...(rec.manualOverrides || {}) };
            const hasOv = Object.values(ov).some(Boolean);
            if (hasOv) delete ov.previsionNeto;

            const calc = hasOv
                ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, ov, this.currentYear, null, m)
                : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, m);
            rec.manualOverrides = ov;
            rec.results = { ...calc.results };
            rec.breakdown = calc.breakdown;
            rec.intermediate = calc.intermediate;
            rec.calculatedAt = new Date().toISOString();
            rec._inheritedFrom = null;
            await this.persistNominasMonth(m);
            count += 1;
            totalNeto += Number(rec.results?.previsionNeto) || 0;
        }
        this.renderNominasActiveView();
        if (count === 0) {
            this.showToast('No hay meses con sueldo bruto anual configurado para calcular', 'warning');
        } else {
            this.showToast(`${count} meses recalculados y guardados · Neto anual: ${this.formatCurrency(totalNeto)}`, 'success');
        }
    }

    renderNominasSheet(opts = {}) {
        const wrap = document.getElementById('nominasSheetWrap');
        if (!wrap || !this.nominasCache) return;

        const prevScroll = opts.scrollLeft ?? document.getElementById('nominasSheetScroll')?.scrollLeft ?? 0;
        const shortMonths = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        if (!this.nominasSheetCollapsed) this.nominasSheetCollapsed = {};

        const displayDataByMonth = {};
        let savedMonthsCount = 0;
        for (let m = 1; m <= 12; m++) {
            displayDataByMonth[m] = this._getPayrollDisplayData(m);
            if (displayDataByMonth[m]?.isSaved) savedMonthsCount += 1;
        }

        const sumMonths = (fn) => {
            let total = 0;
            for (let m = 1; m <= 12; m++) {
                const v = fn(displayDataByMonth[m], m);
                if (v != null && Number.isFinite(Number(v))) total += Number(v);
            }
            return total;
        };

        const annualNeto = sumMonths((d) => d?.results?.previsionNeto);
        const annualDevengado = sumMonths((d) => d?.results?.totalDevengado);
        const annualBaseIRPF = sumMonths((d) => d?.results?.baseIRPF);
        const annualIRPF = sumMonths((d) => d?.results?.irpf);
        const annualDed = sumMonths((d) => d?.results?.totalDeducciones);

        const fmtEur = (v) => {
            const num = Number(v);
            if (v == null || v === '' || Number.isNaN(num)) return '0,00 €';
            return `${num.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
        };
        const fmtInputVal = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? '' : Number(v));

        const sections = [
            {
                id: 'cuantias',
                title: '1. Cuantías del mes',
                hint: 'Entradas mensuales editables',
                hidden: Boolean(this.nominasSheetCollapsed.cuantias),
                rows: [
                    { kind: 'input', key: 'sueldoBrutoAnual', label: 'Sueldo bruto anual (€)', total: 'none' },
                    { kind: 'input', key: 'numPagas', label: 'Nº de pagas anuales', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).numPagas, total: 'none' },
                    { kind: 'checkbox', key: 'isExtra', label: 'Paga extra este mes', total: 'none' },
                    { kind: 'input', key: 'irpfPct', label: 'Porcentaje IRPF (%)', total: 'none' },
                    { kind: 'input', key: 'teletrabajo', label: 'Teletrabajo (€)', total: 'sum' },
                    { kind: 'input', key: 'upGourmet', label: 'Ticket comida (€)', total: 'sum' },
                    { kind: 'input', key: 'atrasos', label: 'Atrasos / plus cotiz. (€)', total: 'sum' },
                    { kind: 'input', key: 'plusNoCotizable', label: 'Plus solo IRPF (€)', total: 'sum' },
                    { kind: 'input', key: 'dietaCompletaDias', label: 'Días dieta nacional comp.', total: 'sumNum' },
                    { kind: 'input', key: 'dietaMediaDias', label: 'Días dieta nacional med.', total: 'sumNum' },
                    { kind: 'input', key: 'dietaExtrCompletaDias', label: 'Días dieta extr. comp.', total: 'sumNum' },
                    { kind: 'input', key: 'dietaExtrMediaDias', label: 'Días dieta extr. med.', total: 'sumNum' },
                    { kind: 'input', key: 'kilometros', label: 'Kilómetros (km)', total: 'sumNum' },
                    { kind: 'input', key: 'otrosExentos', label: 'Otros abonos exentos (€)', total: 'sum' },
                    { kind: 'input', key: 'otrasDeducciones', label: 'Otras deducciones (€)', total: 'sum' }
                ]
            },
            {
                id: 'params',
                title: '2. Tarifas, límites y cotizaciones (%)',
                hint: 'Valores activos del mes',
                collapsible: true,
                hidden: !this.nominasSheetShowParams,
                rows: [
                    { kind: 'rateOverride', key: 'dietaCompletaTarifa', label: 'Dieta comp. (€/día)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).dietaCompletaTarifa, total: 'none' },
                    { kind: 'rateOverride', key: 'limExenDietaNacionalCompleta', label: 'Lím. dieta nacional comp. (€)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).limExenDietaNacionalCompleta, total: 'none' },
                    { kind: 'rateOverride', key: 'limExenDietaExtranjeraCompleta', label: 'Lím. dieta extr. comp. (€)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).limExenDietaExtranjeraCompleta, total: 'none' },
                    { kind: 'rateOverride', key: 'dietaMediaTarifa', label: 'Dieta media (€/día)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).dietaMediaTarifa, total: 'none' },
                    { kind: 'rateOverride', key: 'limExenDietaNacionalMedia', label: 'Lím. dieta nacional med. (€)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).limExenDietaNacionalMedia, total: 'none' },
                    { kind: 'rateOverride', key: 'limExenDietaExtranjeraMedia', label: 'Lím. dieta extr. med. (€)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).limExenDietaExtranjeraMedia, total: 'none' },
                    { kind: 'rateOverride', key: 'precioKilometro', label: 'Precio por km (€)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).precioKilometro, total: 'none' },
                    { kind: 'rateOverride', key: 'limExenKilometraje', label: 'Lím. precio km (€)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).limExenKilometraje, total: 'none' },
                    { kind: 'rateOverride', key: 'epsvPct', label: 'Porcentaje EPSV (%)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).epsvPct, total: 'none' },
                    { kind: 'rateOverride', key: 'meiPct', label: 'Porcentaje MEI (%)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).meiPct, total: 'none' },
                    { kind: 'rateOverride', key: 'contComunesPct', label: 'Porcentaje Cont. Comun. (%)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).contComunesPct, total: 'none' },
                    { kind: 'rateOverride', key: 'formacionPct', label: 'Porcentaje Formación (%)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).formacionPct, total: 'none' },
                    { kind: 'rateOverride', key: 'desempleoPct', label: 'Porcentaje Desempleo (%)', nullable: true, defaultFn: (m) => this._resolvePayrollMonthDefaults(m).desempleoPct, total: 'none' }
                ]
            },
            {
                id: 'devengos',
                title: '3. Devengos',
                hint: 'Suma directa hasta Total devengado',
                hidden: Boolean(this.nominasSheetCollapsed.devengos),
                rows: [
                    { kind: 'result', key: 'brutoMensual', label: 'Salario bruto mensual', total: 'sum' },
                    { kind: 'result', key: 'pagaExtraBruta', label: 'Paga extra bruta', total: 'sum' },
                    { kind: 'readonly', label: 'Atrasos / plus cotiz.', value: (d) => Number(d?.rec?.inputs?.atrasos || 0), total: 'sum' },
                    { kind: 'readonly', label: 'Plus solo IRPF', value: (d) => Number(d?.rec?.inputs?.plusNoCotizable || 0), total: 'sum' },
                    { kind: 'readonly', label: 'Dietas devengadas', value: (d) => Number(d?.intermediate?.dietasDevengadasTotal || 0), total: 'sum' },
                    { kind: 'readonly', label: 'Kilometraje devengado', value: (d) => Number(d?.intermediate?.kilometrajeTotal || 0), total: 'sum' },
                    { kind: 'readonly', label: 'Ticket comida', value: (d) => Number(d?.rec?.inputs?.upGourmet || 0), total: 'sum' },
                    { kind: 'readonly', label: 'Teletrabajo', value: (d) => Number(d?.rec?.inputs?.teletrabajo || 0), total: 'sum' },
                    { kind: 'result', key: 'epsv', label: 'EPSV', total: 'sum' },
                    { kind: 'input', key: 'ajusteDevengado', label: 'Ajuste nómina (+/- €)', total: 'sum', rowTitle: 'Suma o resta directa sobre Total devengado y Base IRPF' },
                    { kind: 'readonly', label: 'Total devengado', value: (d) => d?.results?.totalDevengado ?? 0, total: 'sum', isTotal: true, rowClass: 'bg-slate-100/90 dark:bg-slate-800/80 font-semibold border-t border-slate-300 dark:border-slate-700' }
                ]
            },
            {
                id: 'datos',
                title: '4. Bases y datos',
                hint: 'Se recalculan automáticamente',
                hidden: Boolean(this.nominasSheetCollapsed.datos),
                rows: [
                    { kind: 'readonly', label: 'Remuneración total', value: (d) => d?.results?.remuneracionTotal ?? 0, total: 'sum' },
                    { kind: 'result', key: 'proPExt', label: 'Pro. P.Ext', total: 'sum' },
                    { kind: 'result', key: 'totalBaseSS', label: 'Base SS', total: 'sum' },
                    { kind: 'result', key: 'baseATDes', label: 'Base A.T. y Des.', total: 'sum' },
                    { kind: 'result', key: 'baseIRPF', label: 'Base IRPF', total: 'sum' }
                ]
            },
            {
                id: 'deducciones',
                title: '5. Deducciones',
                hint: 'Cuotas e IRPF sobre bases',
                hidden: Boolean(this.nominasSheetCollapsed.deducciones),
                rows: [
                    { kind: 'readonly', label: 'EPSV', value: (d) => d?.results?.epsv ?? 0, total: 'sum' },
                    { kind: 'result', key: 'ticketComidaDed', label: 'Ticket comida', total: 'sum' },
                    { kind: 'result', key: 'dctoConceptosEspecie', label: 'Dcto. conceptos especie', total: 'sum' },
                    { kind: 'result', key: 'mei', label: 'MEI', total: 'sum' },
                    { kind: 'result', key: 'contComunes', label: 'Cont. comunes', total: 'sum' },
                    { kind: 'result', key: 'formacion', label: 'Formación', total: 'sum' },
                    { kind: 'result', key: 'desempleo', label: 'Desempleo', total: 'sum' },
                    { kind: 'result', key: 'irpf', label: 'IRPF', total: 'sum' },
                    { kind: 'readonly', label: 'Otras deducciones', value: (d) => Number(d?.rec?.inputs?.otrasDeducciones || 0), total: 'sum' },
                    { kind: 'readonly', label: 'Total deducciones', value: (d) => d?.results?.totalDeducciones ?? 0, total: 'sum', isTotal: true, rowClass: 'bg-rose-50/70 dark:bg-rose-950/25 font-semibold border-t border-rose-200/80 dark:border-rose-900/50' }
                ]
            },
            {
                id: 'neto',
                title: '6. Exentos y sueldo neto',
                hint: 'Devengado − Deducciones + Exentos',
                hidden: Boolean(this.nominasSheetCollapsed.neto),
                rows: [
                    {
                        kind: 'readonly',
                        label: 'Dietas y km exentos (+ otros)',
                        value: (d) => {
                            const inter = d?.intermediate || {};
                            return (inter.extraDietaCompleta || 0)
                                + (inter.extraDietaMedia || 0)
                                + (inter.extraDietaExtrCompleta || 0)
                                + (inter.extraDietaExtrMedia || 0)
                                + (inter.extraKilometraje || 0)
                                + Number(d?.rec?.inputs?.otrosExentos || 0);
                        },
                        total: 'sum'
                    },
                    { kind: 'result', key: 'previsionNeto', label: 'Sueldo neto', total: 'sum', isNet: true, rowClass: 'bg-emerald-50/90 dark:bg-emerald-950/40 font-bold border-t-2 border-emerald-300/80 dark:border-emerald-800' }
                ]
            }
        ];

        const renderRowCell = (row, m) => {
            const d = displayDataByMonth[m];
            const rec = d?.rec;
            const inp = rec?.inputs || {};
            const rateOv = inp.rateOverrides || {};
            const res = d?.results || {};
            const ov = rec?.manualOverrides || {};
            const isUnsavedPreview = !d?.isSaved;
            const activeColTint = m === this.nominasMonth ? 'bg-blue-50/30 dark:bg-blue-950/15' : '';
            const cellGridCls = 'border-b border-r border-slate-200/70 dark:border-slate-800/80';

            if (row.kind === 'checkbox') {
                return `
                    <td class="px-2 py-1.5 text-center ${cellGridCls} ${activeColTint}">
                        <input type="checkbox" class="nominas-sheet-cell w-4 h-4 accent-primary cursor-pointer rounded" data-month="${m}" data-group="inputs" data-key="${row.key}" ${inp[row.key] ? 'checked' : ''}>
                    </td>`;
            }

            if (row.kind === 'readonly') {
                const v = row.value(d, m);
                const text = fmtEur(v);
                const tone = row.isTotal
                    ? (isUnsavedPreview ? 'text-slate-700 dark:text-slate-200 font-semibold' : 'text-slate-900 dark:text-white font-semibold')
                    : (isUnsavedPreview ? 'text-slate-400 dark:text-slate-500' : 'text-slate-700 dark:text-slate-300');
                return `<td class="w-[96px] min-w-[92px] max-w-[104px] px-2 py-1.5 text-right font-mono tabular-nums text-xs whitespace-nowrap ${cellGridCls} ${activeColTint} ${tone}">${text}</td>`;
            }

            let val;
            let defVal = null;
            let isOverridden = false;
            let group = 'inputs';
            if (row.kind === 'input') {
                defVal = row.defaultFn ? row.defaultFn(m) : null;
                val = inp[row.key];
                isOverridden = Boolean(row.nullable && val != null && val !== '') || (row.key === 'ajusteDevengado' && Number(val || 0) !== 0);
                if ((val == null || val === '') && defVal != null) val = defVal;
            } else if (row.kind === 'rateOverride') {
                group = 'rateOverrides';
                defVal = row.defaultFn ? row.defaultFn(m) : null;
                val = rateOv[row.key];
                isOverridden = Boolean(val != null && val !== '');
                if ((val == null || val === '') && defVal != null) val = defVal;
            } else if (row.kind === 'result') {
                group = 'results';
                val = res[row.key];
                isOverridden = Boolean(ov[row.key]);
            }

            const tdBg = isOverridden
                ? 'bg-amber-50/90 dark:bg-amber-950/35'
                : (row.isNet
                    ? ''
                    : (activeColTint || (group === 'rateOverrides' ? 'bg-slate-50/40 dark:bg-slate-900/40' : '')));

            const inputTone = isOverridden
                ? 'text-amber-950 dark:text-amber-100 font-semibold focus:bg-amber-100/70 dark:focus:bg-amber-900/40 focus:ring-amber-500'
                : (row.isNet
                    ? 'text-emerald-900 dark:text-emerald-200 font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-emerald-600'
                    : (isUnsavedPreview && group === 'results'
                        ? 'text-slate-500 dark:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:ring-primary/70'
                        : 'text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-primary/70'));

            const clearAction = isOverridden && (row.kind === 'result' || row.kind === 'rateOverride' || (row.kind === 'input' && (row.nullable || row.key === 'ajusteDevengado')))
                ? `<button type="button" class="nominas-sheet-clear-ov shrink-0 min-w-[24px] min-h-[26px] inline-flex items-center justify-center text-xs font-semibold rounded text-amber-700 dark:text-amber-300 hover:bg-amber-200/70 dark:hover:bg-amber-800/60 transition-colors" data-month="${m}" data-group="${group}" data-key="${row.key}" title="Restaurar fórmula automática">↺</button>`
                : '';

            const defaultAttr = defVal != null ? ` data-default="${this.escapeHtml(String(defVal))}"` : '';

            return `
                <td class="w-[96px] min-w-[92px] max-w-[104px] p-0 ${cellGridCls} ${tdBg}">
                    <div class="flex items-center">
                        <input type="number" step="any"
                            class="nominas-sheet-cell w-full bg-transparent px-2 py-1.5 text-right text-xs font-mono tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:ring-1 focus:ring-inset transition-colors ${inputTone}"
                            data-month="${m}" data-group="${group}" data-key="${row.key}"${row.nullable ? ' data-nullable="true"' : ''}${defaultAttr}
                            value="${fmtInputVal(val)}">
                        ${clearAction}
                    </div>
                </td>`;
        };

        const renderRowTotal = (row) => {
            const totalTdCls = 'sticky right-0 z-10 w-[108px] min-w-[102px] max-w-[116px] px-2.5 py-1.5 text-right font-mono tabular-nums text-xs border-b border-l border-slate-200 dark:border-slate-700 whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.08)]';
            if (row.total === 'none') {
                return `<td class="${totalTdCls} bg-slate-50/95 dark:bg-slate-900/95 text-slate-400 dark:text-slate-600">—</td>`;
            }
            const val = sumMonths((d, m) => {
                if (!d) return 0;
                if (row.kind === 'input') return Number(d.rec?.inputs?.[row.key]) || 0;
                if (row.kind === 'result') return Number(d.results?.[row.key]) || 0;
                if (row.kind === 'readonly') return Number(row.value(d, m)) || 0;
                return 0;
            });
            const formatted = row.total === 'sumNum'
                ? val.toLocaleString('es-ES', { maximumFractionDigits: 2 })
                : fmtEur(val);
            const totalBg = row.isNet
                ? 'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200 font-bold'
                : (row.isTotal
                    ? 'bg-slate-100 dark:bg-slate-800/95 text-slate-900 dark:text-white font-semibold'
                    : 'bg-slate-50/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 font-semibold');
            return `<td class="${totalTdCls} ${totalBg}">${formatted}</td>`;
        };

        const bodyHtml = sections.map((sec) => {
            const isCollapsed = Boolean(sec.hidden);
            const sectionHeader = `
                <tr class="bg-slate-100/95 dark:bg-slate-800/95" data-nominas-sec-hdr="${sec.id}">
                    <td colspan="14" class="px-3 py-2 border-y border-slate-200 dark:border-slate-700">
                        <div class="sticky left-3 w-fit flex items-center gap-2">
                            <button type="button" ${sec.collapsible ? 'id="nominasSheetParamsInlineBtn"' : ''}
                                class="nominas-sheet-sec-toggle inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:text-primary dark:hover:text-blue-400 transition-colors"
                                data-sec-id="${sec.id}">
                                <span class="inline-block w-3 text-slate-500 text-xs">${isCollapsed ? '▸' : '▾'}</span>
                                <span>${this.escapeHtml(sec.title)}</span>
                                <span class="text-[11px] font-normal text-slate-500 dark:text-slate-400">· ${this.escapeHtml(sec.hint)}</span>
                            </button>
                        </div>
                    </td>
                </tr>`;
            const rowsHtml = sec.rows.map((row) => {
                const labelTone = (row.isNet || row.isTotal) ? 'font-semibold text-slate-900 dark:text-white' : 'font-medium text-slate-700 dark:text-slate-200';
                const stickyBg = row.isNet
                    ? 'bg-emerald-50 dark:bg-emerald-950'
                    : (row.isTotal ? 'bg-slate-100 dark:bg-slate-800' : 'bg-white dark:bg-slate-900');
                return `
                <tr class="${row.rowClass || 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors'}${isCollapsed ? ' hidden' : ''}" data-nominas-sec-row="${sec.id}" data-nominas-label="${this.escapeHtml(row.label.toLowerCase())}" title="${this.escapeHtml(row.rowTitle || row.label)}">
                    <td class="sticky left-0 z-10 w-[196px] min-w-[184px] max-w-[210px] px-3 py-1.5 text-xs ${labelTone} ${stickyBg} border-b border-r border-slate-200 dark:border-slate-700 whitespace-nowrap shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)] truncate" title="${this.escapeHtml(row.label)}">${this.escapeHtml(row.label)}</td>
                    ${shortMonths.map((_, idx) => renderRowCell(row, idx + 1)).join('')}
                    ${renderRowTotal(row)}
                </tr>`;
            }).join('');
            return sectionHeader + rowsHtml;
        }).join('');

        const actionsRowHtml = `
            <tr class="bg-slate-50/90 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-700" data-nominas-actions-row="true">
                <td class="sticky left-0 z-10 w-[196px] min-w-[184px] max-w-[210px] px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)]">Acciones mes</td>
                ${shortMonths.map((_, idx) => {
                    const m = idx + 1;
                    const rec = this.nominasCache[m];
                    const linkedTx = rec?.linkedTransactionId && (this.state.transactions || []).some((t) => t.id === rec.linkedTransactionId);
                    return `
                    <td class="w-[96px] min-w-[92px] max-w-[104px] px-1.5 py-1.5 text-center border-r border-slate-200/70 dark:border-slate-800/80">
                        <div class="inline-flex items-center justify-center gap-1">
                            <button type="button" class="nominas-sheet-calc-btn min-h-[28px] px-2 py-1 text-xs font-semibold rounded-md bg-primary text-white hover:bg-blue-700 transition-colors" data-month="${m}" title="Recalcular ${shortMonths[idx]}">Calc</button>
                            <button type="button" class="nominas-sheet-income-btn min-h-[28px] min-w-[28px] px-1.5 py-1 text-xs font-semibold rounded-md border transition-colors ${linkedTx ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}" data-month="${m}" title="${linkedTx ? 'Actualizar ingreso vinculado' : 'Añadir como ingreso'}">${linkedTx ? '✓' : '+'}</button>
                            <button type="button" class="nominas-sheet-reset-btn min-h-[28px] min-w-[28px] px-1.5 py-1 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors" data-month="${m}" title="Resetear mes">↺</button>
                        </div>
                    </td>`;
                }).join('')}
                <td class="sticky right-0 z-10 w-[108px] min-w-[102px] max-w-[116px] px-2.5 py-2 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700 shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.08)]"></td>
            </tr>`;

        const anyCollapsed = ['cuantias', 'devengos', 'datos', 'deducciones', 'neto'].some((k) => this.nominasSheetCollapsed[k]) || !this.nominasSheetShowParams;

        wrap.innerHTML = `
            <div class="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 bg-white dark:bg-slate-900">
                <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:divide-x sm:divide-slate-200 dark:sm:divide-slate-800">
                    <div class="sm:pr-3">
                        <span class="text-xs text-slate-500 dark:text-slate-400 block">Neto anual (12m)</span>
                        <span class="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">${fmtEur(annualNeto)}</span>
                    </div>
                    <div class="sm:px-3">
                        <span class="text-xs text-slate-500 dark:text-slate-400 block">Total devengado</span>
                        <span class="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">${fmtEur(annualDevengado)}</span>
                    </div>
                    <div class="sm:px-3">
                        <span class="text-xs text-slate-500 dark:text-slate-400 block">Base IRPF anual</span>
                        <span class="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">${fmtEur(annualBaseIRPF)}</span>
                    </div>
                    <div class="sm:px-3">
                        <span class="text-xs text-slate-500 dark:text-slate-400 block">IRPF retenido</span>
                        <span class="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">${fmtEur(annualIRPF)}</span>
                    </div>
                    <div class="sm:pl-3">
                        <span class="text-xs text-slate-500 dark:text-slate-400 block">Total deducciones</span>
                        <span class="text-sm font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400">${fmtEur(annualDed)}</span>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-xs">
                    <span class="text-slate-500 dark:text-slate-400 whitespace-nowrap text-xs">Guardados: <strong class="text-slate-800 dark:text-slate-200">${savedMonthsCount}/12</strong></span>
                    <input type="search" id="nominasSheetSearchInput" value="${this.escapeHtml(this.nominasSheetSearchQuery || '')}" placeholder="Filtrar concepto..." class="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 w-36 sm:w-44">
                    <button type="button" id="nominasSheetToggleParamsBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0 transition-colors">
                        ${this.nominasSheetShowParams ? 'Ocultar tarifas y %' : 'Mostrar tarifas y %'}
                    </button>
                    <button type="button" id="nominasSheetExpandAllBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0 transition-colors">
                        ${anyCollapsed ? 'Expandir todo' : 'Colapsar todo'}
                    </button>
                </div>
            </div>
            <div id="nominasSheetScroll" class="overflow-x-auto max-h-[75vh] overflow-y-auto">
                <table class="w-full border-collapse text-left">
                    <thead class="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                            <th class="sticky left-0 z-30 w-[196px] min-w-[184px] max-w-[210px] px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)] truncate">
                                Concepto · ${this.currentYear}
                            </th>
                            ${shortMonths.map((name, idx) => {
                                const m = idx + 1;
                                const isSel = m === this.nominasMonth;
                                const isCalc = Boolean(this.nominasCache[m]?.calculatedAt);
                                return `
                                <th class="w-[96px] min-w-[92px] max-w-[104px] px-1.5 py-2 text-center border-r border-slate-200/70 dark:border-slate-800 ${isSel ? 'bg-blue-50/80 dark:bg-blue-950/40' : ''}">
                                    <button type="button" class="nominas-sheet-month-hdr hover:underline inline-flex flex-col items-center leading-tight w-full py-0.5 rounded-md hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors" data-month="${m}" title="Abrir ${name} en vista mensual">
                                        <span class="text-xs font-semibold ${isSel ? 'text-primary dark:text-blue-400' : 'text-slate-800 dark:text-slate-100'}">${name}</span>
                                        <span class="text-[11px] font-medium ${isCalc ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}">${isCalc ? 'Guardado' : 'Prev.'}</span>
                                    </button>
                                </th>`;
                            }).join('')}
                            <th class="sticky right-0 z-30 w-[108px] min-w-[102px] max-w-[116px] px-2.5 py-2.5 text-right text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700 shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.08)]">
                                Total anual
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        ${bodyHtml}
                        <tr id="nominasSheetEmptyRow" class="hidden"><td colspan="14" class="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">Ningún concepto coincide con el filtro.</td></tr>
                        ${actionsRowHtml}
                    </tbody>
                </table>
            </div>
        `;

        const scrollEl = document.getElementById('nominasSheetScroll');
        if (scrollEl && prevScroll) scrollEl.scrollLeft = prevScroll;

        const sheetSearchInput = document.getElementById('nominasSheetSearchInput');
        sheetSearchInput?.addEventListener('input', (e) => {
            this.nominasSheetSearchQuery = e.target.value || '';
            this.applyNominasSheetFilter();
        });
        this.applyNominasSheetFilter();
        this.bindTableCrosshairHover(wrap.querySelector('table'));

        const toggleParams = () => {
            this.nominasSheetShowParams = !this.nominasSheetShowParams;
            this.renderNominasSheet();
        };
        document.getElementById('nominasSheetToggleParamsBtn')?.addEventListener('click', toggleParams);
        wrap.querySelectorAll('.nominas-sheet-sec-toggle').forEach((btn) => {
            btn.addEventListener('click', () => {
                const secId = btn.dataset.secId;
                const sc = document.getElementById('nominasSheetScroll')?.scrollLeft ?? 0;
                if (secId === 'params') {
                    this.nominasSheetShowParams = !this.nominasSheetShowParams;
                } else {
                    this.nominasSheetCollapsed[secId] = !this.nominasSheetCollapsed[secId];
                }
                this.renderNominasSheet({ scrollLeft: sc });
            });
        });
        document.getElementById('nominasSheetExpandAllBtn')?.addEventListener('click', () => {
            const sc = document.getElementById('nominasSheetScroll')?.scrollLeft ?? 0;
            if (anyCollapsed) {
                this.nominasSheetShowParams = true;
                this.nominasSheetCollapsed = {};
            } else {
                this.nominasSheetShowParams = false;
                this.nominasSheetCollapsed = { cuantias: true, devengos: true, datos: true, deducciones: true, neto: true };
            }
            this.renderNominasSheet({ scrollLeft: sc });
        });

        wrap.querySelectorAll('.nominas-sheet-cell').forEach((el) => {
            el.addEventListener('change', (e) => this.onNominasSheetCellChange(e));
            el.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const m = el.dataset.month;
                const colCells = [...wrap.querySelectorAll(`.nominas-sheet-cell[data-month="${m}"]`)];
                const idx = colCells.indexOf(el);
                const next = colCells[e.shiftKey ? idx - 1 : idx + 1];
                if (next) {
                    next.focus();
                    if (next.type === 'number' && typeof next.select === 'function') next.select();
                } else {
                    el.blur();
                }
            });
        });
        wrap.querySelectorAll('.nominas-sheet-clear-ov').forEach((btn) => {
            btn.addEventListener('click', () => {
                const m = parseInt(btn.dataset.month, 10);
                const grp = btn.dataset.group || 'results';
                const k = btn.dataset.key;
                const sc = document.getElementById('nominasSheetScroll')?.scrollLeft ?? 0;
                this.clearSinglePayrollOverride(m, k, { scrollLeft: sc }, grp);
            });
        });
        wrap.querySelectorAll('.nominas-sheet-calc-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const m = parseInt(btn.dataset.month, 10);
                const sc = document.getElementById('nominasSheetScroll')?.scrollLeft ?? 0;
                this.calculateNominasMonth(m, { scrollLeft: sc });
            });
        });
        wrap.querySelectorAll('.nominas-sheet-income-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.addNominasAsIncome(parseInt(btn.dataset.month, 10)));
        });
        wrap.querySelectorAll('.nominas-sheet-reset-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.resetNominasMonth(parseInt(btn.dataset.month, 10)));
        });
        wrap.querySelectorAll('.nominas-sheet-month-hdr').forEach((btn) => {
            btn.addEventListener('click', () => {
                const m = parseInt(btn.dataset.month, 10);
                this.nominasMonth = m;
                const sel = document.getElementById('nominasMonthSelect');
                if (sel) sel.value = String(m);
                this.setNominasMode('month');
            });
        });
    }

    async onNominasSheetCellChange(e) {
        const el = e.target;
        const month = parseInt(el.dataset.month, 10);
        const group = el.dataset.group;
        const key = el.dataset.key;
        const isNullable = el.dataset.nullable === 'true';
        const defVal = el.dataset.default != null ? parseFloat(el.dataset.default) : null;
        const rec = this.nominasCache?.[month];
        if (!rec) return;

        const scrollLeft = document.getElementById('nominasSheetScroll')?.scrollLeft ?? 0;
        const ov = { ...(rec.manualOverrides || {}) };

        if (el.type === 'checkbox') {
            rec.inputs[key] = el.checked;
        } else if (group === 'rateOverrides') {
            if (!rec.inputs.rateOverrides || typeof rec.inputs.rateOverrides !== 'object') {
                rec.inputs.rateOverrides = {};
            }
            const raw = el.value;
            const num = raw === '' ? null : parseFloat(raw);
            const isSameAsDefault = defVal != null && num != null && Math.abs(num - defVal) < 0.00001;
            if (num == null || Number.isNaN(num) || isSameAsDefault) {
                delete rec.inputs.rateOverrides[key];
            } else {
                rec.inputs.rateOverrides[key] = num;
            }
        } else if (group === 'inputs') {
            const raw = el.value;
            const num = raw === '' ? null : parseFloat(raw);
            if (isNullable) {
                const isSameAsDefault = defVal != null && num != null && Math.abs(num - defVal) < 0.00001;
                rec.inputs[key] = (num == null || Number.isNaN(num) || isSameAsDefault) ? null : num;
            } else {
                rec.inputs[key] = (num == null || Number.isNaN(num)) ? 0 : num;
            }
        } else if (group === 'results') {
            const raw = el.value;
            const num = raw === '' ? null : parseFloat(raw);
            if (num == null || Number.isNaN(num)) {
                delete ov[key];
                rec.results[key] = null;
            } else {
                rec.results[key] = num;
                ov[key] = true;
            }
            if (key !== 'previsionNeto') {
                delete ov.previsionNeto;
            }
            if (key === 'totalBaseSS') {
                delete ov.baseATDes;
            }
            if (key === 'brutoMensual' || key === 'pagaExtraBruta') {
                delete ov.totalBaseSS;
                delete ov.baseATDes;
            }
        }

        if (group !== 'results') {
            delete ov.previsionNeto;
            if (key === 'ajusteDevengado' || key === 'sueldoBrutoAnual' || key === 'atrasos' || key === 'teletrabajo' || key === 'upGourmet') {
                delete ov.totalBaseSS;
                delete ov.baseATDes;
            }
        }

        const hasManual = Object.values(ov).some(Boolean);
        const calc = hasManual
            ? this.payrollManager.recalculateFromBreakdown(rec.inputs, rec.results, ov, this.currentYear, null, month)
            : this.payrollManager.calculatePayrollMonth(rec.inputs, this.currentYear, null, month);

        rec.manualOverrides = ov;
        rec.results = { ...calc.results };
        rec.breakdown = calc.breakdown;
        rec.intermediate = calc.intermediate;
        rec.calculatedAt = new Date().toISOString();
        rec._inheritedFrom = null;

        const activeEl = document.activeElement;
        const focusMeta = (activeEl && activeEl !== el && activeEl.classList?.contains('nominas-sheet-cell'))
            ? {
                month: activeEl.dataset.month,
                group: activeEl.dataset.group,
                key: activeEl.dataset.key
            }
            : null;

        await this.persistNominasMonth(month);
        this._refreshUncomputedInheritedMonths();
        if (this._nominasPointerDown) {
            this._nominasPendingRerender = 'sheet';
        } else {
            this.renderNominasSheet({ scrollLeft });
            if (focusMeta) {
                const target = document.querySelector(`#nominasSheetWrap .nominas-sheet-cell[data-month="${focusMeta.month}"][data-group="${focusMeta.group}"][data-key="${focusMeta.key}"]`);
                if (target) {
                    target.focus();
                    if (target.type === 'number' && typeof target.select === 'function') target.select();
                }
            }
        }
    }

    _syncNominasMonthFromDOM(month) {
        const rec = this.nominasCache[month];
        if (!rec) return;
        document.querySelectorAll(`.nominas-field[data-month="${month}"]`).forEach((el) => {
            const group = el.dataset.group;
            const key = el.dataset.key;
            const isNullable = el.dataset.nullable === 'true';
            const defVal = el.dataset.default != null ? parseFloat(el.dataset.default) : null;
            if (el.type === 'checkbox') {
                rec.inputs[key] = el.checked;
            } else if (group === 'rateOverrides') {
                if (!rec.inputs.rateOverrides || typeof rec.inputs.rateOverrides !== 'object') {
                    rec.inputs.rateOverrides = {};
                }
                const raw = el.value;
                if (el.tagName === 'SELECT') {
                    if (raw === '') delete rec.inputs.rateOverrides[key];
                    else rec.inputs.rateOverrides[key] = raw;
                } else {
                    const n = parseFloat(raw);
                    const isSameAsDefault = defVal != null && Number.isFinite(n) && Math.abs(n - defVal) < 0.00001;
                    if (raw === '' || !Number.isFinite(n) || isSameAsDefault) delete rec.inputs.rateOverrides[key];
                    else rec.inputs.rateOverrides[key] = n;
                }
            } else if (group === 'inputs') {
                const n = parseFloat(el.value);
                if (isNullable) {
                    const isSameAsDefault = defVal != null && Number.isFinite(n) && Math.abs(n - defVal) < 0.00001;
                    rec.inputs[key] = (el.value === '' || !Number.isFinite(n) || isSameAsDefault) ? null : n;
                } else {
                    rec.inputs[key] = Number.isFinite(n) ? n : 0;
                }
            } else if (group === 'results') {
                const isExplicitOverride = Boolean(rec.manualOverrides?.[key] || el.dataset.userEdited === 'true');
                if (!isExplicitOverride) return;
                const raw = el.value;
                const n = raw === '' ? null : parseFloat(raw);
                if (n === null || !Number.isFinite(n)) {
                    if (rec.manualOverrides) delete rec.manualOverrides[key];
                    rec.results[key] = null;
                } else {
                    if (!rec.manualOverrides) rec.manualOverrides = {};
                    rec.manualOverrides[key] = true;
                    rec.results[key] = n;
                }
            }
        });
    }

    showNominasBreakdown(month) {
        const displayData = this._getPayrollDisplayData(month);
        const modal = document.getElementById('nominasBreakdownModal');
        const title = document.getElementById('nominasBreakdownTitle');
        const body = document.getElementById('nominasBreakdownBody');
        if (!modal || !body) return;
        const names = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        if (title) title.textContent = `Cálculo · ${names[month]} ${this.currentYear}${displayData?.isSaved ? '' : ' (previsión)'}`;

        const steps = displayData?.breakdown?.length
            ? displayData.breakdown
            : [{ section: 'neto', label: 'Sin cálculo', detail: 'Indica un sueldo bruto anual para ver el desglose.' }];

        const sectionTitles = {
            tarifas: 'Tarifas y cotizaciones',
            dietas: 'Dietas',
            km: 'Kilometraje',
            devengos: 'Devengos',
            bases: 'Bases',
            deducciones: 'Deducciones',
            neto: 'Neto'
        };
        const sectionOrder = ['tarifas', 'dietas', 'km', 'devengos', 'bases', 'deducciones', 'neto'];

        const bySection = {};
        steps.forEach((s) => {
            const key = s.section || 'otros';
            if (!bySection[key]) bySection[key] = [];
            bySection[key].push(s);
        });
        const orderedKeys = [
            ...sectionOrder.filter((k) => bySection[k]?.length),
            ...Object.keys(bySection).filter((k) => !sectionOrder.includes(k))
        ];

        body.innerHTML = orderedKeys.map((key) => {
            const items = bySection[key];
            const heading = sectionTitles[key] || key;
            const rows = items.map((s) => {
                const rowClass = s.highlight
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2 py-2'
                    : 'px-1 py-1.5 border-b border-gray-100 dark:border-gray-700/80 last:border-0';
                return `
                <div class="${rowClass}">
                    <p class="text-sm font-medium text-gray-900 dark:text-gray-100 ${s.highlight ? 'text-base' : ''}">${this.escapeHtml(s.label)}</p>
                    <p class="text-xs text-gray-600 dark:text-gray-400 mt-0.5 whitespace-pre-wrap">${this.escapeHtml(s.detail)}</p>
                </div>`;
            }).join('');
            return `
            <section class="mb-4 last:mb-0">
                <h4 class="text-xs font-semibold uppercase tracking-wide text-primary dark:text-blue-400 mb-2">${this.escapeHtml(heading)}</h4>
                <div class="space-y-0.5">${rows}</div>
            </section>`;
        }).join('');

        modal.classList.remove('hidden');
        setTimeout(() => lucide.createIcons(), 30);
    }

    async addNominasAsIncome(month) {
        const rec = this.nominasCache[month];
        if (!rec) return;
        if (this.nominasMode === 'month') {
            this._syncNominasMonthFromDOM(month);
        }
        let amount = parseFloat(rec.results?.previsionNeto);
        if (!Number.isFinite(amount) || amount === 0) {
            const live = this._getPayrollDisplayData(month);
            const liveNet = parseFloat(live?.results?.previsionNeto);
            if (Number.isFinite(liveNet) && liveNet !== 0) {
                rec.results = { ...live.results };
                rec.breakdown = live.breakdown;
                rec.intermediate = live.intermediate;
                rec.calculatedAt = rec.calculatedAt || new Date().toISOString();
                rec._inheritedFrom = null;
                amount = liveNet;
            }
        }
        if (!Number.isFinite(amount) || amount === 0) {
            this.showToast('Calcula o indica un importe de previsión neto primero', 'warning');
            return;
        }
        const accountId = Number(document.getElementById('nominasIncomeAccount')?.value);
        if (!accountId) {
            this.showToast('Selecciona una cuenta para el ingreso', 'warning');
            return;
        }
        const categoryId = document.getElementById('nominasIncomeCategory')?.value;
        if (!categoryId) {
            this.showToast('Selecciona una categoría de ingreso', 'warning');
            return;
        }

        const lastDay = new Date(this.currentYear, month, 0);
        const dateStr = `${this.currentYear}-${String(month).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
        const description = `Nómina ${month}/${this.currentYear}`;

        const payload = {
            type: 'income',
            amount,
            date: dateStr,
            category: categoryId,
            accountId,
            description,
            timestamp: new Date().toISOString(),
            fromPayroll: true,
            payrollYear: this.currentYear,
            payrollMonth: month
        };

        try {
            if (rec.linkedTransactionId) {
                const existing = this.state.transactions.find((t) => t.id === rec.linkedTransactionId);
                if (existing) {
                    await this.db.update('transactions', { ...existing, ...payload, id: existing.id });
                } else {
                    const id = await this.db.add('transactions', payload);
                    rec.linkedTransactionId = id;
                }
            } else {
                const id = await this.db.add('transactions', payload);
                rec.linkedTransactionId = id;
            }
            this.state.transactions = await this.db.getAll('transactions');
            await this.persistNominasMonth(month);
            this.renderNominasActiveView();
            this.showToast(`Ingreso de nómina: ${this.formatCurrency(amount)}`, 'success');
            this.notifyDriveDataChanged();
        } catch (err) {
            console.error(err);
            this.showToast('Error al crear el ingreso', 'error');
        }
    }

    // Cargar vista anual
    async loadAnioView() {
        const stats = await this.calculateAnnualStats(this.currentYear);
        this.displayAnnualStats(stats);
        this.displayAnnualTable(stats);
    }

    // Cargar vista de cuentas
    async loadCuentasView() {
        await this.loadAccountsData();
        await this.loadProjectionData();
        await this.loadVarianceData();
    }

    // Cargar vista de declaración (Bizkaia Norma Foral)
    async loadDeclaracionView() {
        try {
            const paramsRes = await this.taxEngine.getYearParamsResolution(this.db, this.currentYear);
            const rentalRes = await this.rentalManager.getYearConfigResolution(this.db, this.currentYear);
            const currentParams = paramsRes.params;
            const rentalConfig = rentalRes.config;
            const rentalGrossInfo = this.getAnnualRentalGrossFromCategories(this.currentYear);
            const alqEffectiveEnabled = (rentalRes.isDefault && rentalGrossInfo.total > 0)
                ? true
                : !!rentalConfig.enabled;

            const yLabel = document.getElementById('rentaYearLabel');
            if (yLabel) yLabel.textContent = this.currentYear;

            const badge = document.getElementById('rentaInheritanceBadge');
            if (badge) {
                badge.textContent = paramsRes.inheritedFromYear
                    ? `(Heredado de ${paramsRes.inheritedFromYear})`
                    : (!paramsRes.isDefault ? '(Guardado para este año)' : '(Valores por defecto)');
            }

            const tribSelect = document.getElementById('rentaTributacionSelect');
            if (tribSelect) {
                const conjAmt = Number(currentParams.reduccionTributacionConjunta ?? 4800);
                const conjOpt = tribSelect.querySelector('option[value="conjunta"]');
                if (conjOpt) {
                    conjOpt.textContent = `Conjunta (-${conjAmt.toLocaleString('es-ES')} €)`;
                }
                tribSelect.value = currentParams.tributacionConjunta ? 'conjunta' : 'individual';
            }

            // Módulo Alquiler (Base del Ahorro)
            const alqEnabled = document.getElementById('rentaAlquilerEnabled');
            if (alqEnabled) alqEnabled.checked = alqEffectiveEnabled;
            document.getElementById('rentaAlquilerFields')?.classList.toggle('hidden', !alqEffectiveEnabled);

            const alqInt = document.getElementById('rentaAlquilerInteresesAnuales');
            if (alqInt) alqInt.value = rentalConfig.annualMortgageInterest ?? '';
            const alqBoni = document.getElementById('rentaAlquilerBoniPct');
            if (alqBoni) alqBoni.value = rentalConfig.bonificationPct ?? 70;
            const alqRep = document.getElementById('rentaAlquilerReparacionesAnuales');
            if (alqRep) alqRep.value = rentalConfig.annualRepairs ?? '';

            // Módulo Cuenta Remunerada (Base del Ahorro)
            const remCfg = currentParams.remunerada || currentParams.cuentaRemunerada || {};
            const remEnabled = document.getElementById('rentaRemuneradaEnabled');
            if (remEnabled) remEnabled.checked = !!remCfg.enabled;
            document.getElementById('rentaRemuneradaFields')?.classList.toggle('hidden', !remCfg.enabled);

            const remCap = document.getElementById('rentaRemCapitalInicial');
            if (remCap) remCap.value = remCfg.initialCapital ?? 0;
            const remInt = document.getElementById('rentaRemInteresPct');
            if (remInt) {
                const baseRateStr = String(remCfg.annualInterestPct ?? 3);
                remInt.value = baseRateStr;
                remInt.dataset.prevVal = baseRateStr;
            }
            const remRet = document.getElementById('rentaRemRetencionPct');
            if (remRet) remRet.value = remCfg.withholdingPct ?? 19;
            const remRein = document.getElementById('rentaRemReinvest');
            if (remRein) remRein.checked = remCfg.reinvestNet !== false;

            const initialRemSummary = this.taxEngine.calculateRemuneradaAnnual(remCfg);
            this.renderRemuneradaMonthlyTable(initialRemSummary);

            // Situación personal y deducciones (lee personal.* o alias planos heredados)
            const pPers = currentParams.personal || {};
            const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v != null && v !== 0) ? v : ''; };
            const setSelect = (id, v, fallback) => { const el = document.getElementById(id); if (el) el.value = (v != null && v !== '') ? v : fallback; };
            const setCheck = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };

            // Datos manuales / Sin nóminas
            setCheck('rentaManualWorkEnabled', currentParams.manualWorkEnabled);
            setVal('rentaManualBaseIRPF', currentParams.manualBaseIRPF);
            setVal('rentaManualGastosSS', currentParams.manualGastosSS);
            setVal('rentaManualRetencion', currentParams.manualRetencion);
            setVal('rentaManualEpsv', currentParams.manualEpsv);

            // Situación personal y familiar
            setVal('rentaEdad', pPers.age ?? currentParams.age);
            setVal('rentaDescendientes', pPers.descendientes ?? currentParams.descendants);
            setSelect('rentaDescCustodiaSelect', pPers.descendientesCustodia || '100', '100');
            setVal('rentaDescMenores6', pPers.descendientesMenores6 ?? currentParams.descendantsUnder6);
            setVal('rentaAscendientes', pPers.ascendientes ?? currentParams.ascendants);

            const viudOpt = pPers.viudedadOption || ((pPers.viudedad ?? currentParams.isWidow) ? 'Si' : 'No');
            setSelect('rentaViudedadSelect', viudOpt, 'No');

            const rawDisc = pPers.discapacidadOption || (pPers.discapacidad ?? currentParams.disability);
            const discOpt = (rawDisc === true || rawDisc === 'Si') ? '33_64' : (rawDisc || 'No');
            setSelect('rentaDiscapacidadSelect', discOpt, 'No');

            const rawCuid = pPers.cuidadosOption || 'No';
            const cuidOpt = rawCuid === 'Si' ? 'General' : rawCuid;
            setSelect('rentaCuidadosSelect', cuidOpt, 'No');

            setSelect('rentaParalizacionOption', pPers.paralizacionOption || 'No', 'No');
            const parDiasEl = document.getElementById('rentaParalizacionDias');
            if (parDiasEl) parDiasEl.value = pPers.paralizacionDias != null ? pPers.paralizacionDias : 365;
            setCheck('rentaParalizacionMultiple', pPers.paralizacionPartoMultiple);

            setSelect('rentaMenor36Option', pPers.epsvAgeBracket || 'auto', 'auto');

            setVal('rentaAlquilerVivImporte', pPers.alquilerViviendaImporte ?? currentParams.deductionAlquilerViviendaHabitual);
            const rawAlqOpt = pPers.alquilerViviendaOption === 'Si'
                ? 'General'
                : (pPers.alquilerViviendaOption === 'FamiliaNumerosa' ? 'Joven' : (pPers.alquilerViviendaOption || 'No'));
            setSelect('rentaAlquilerViviendaOption', rawAlqOpt, 'No');

            setVal('rentaViviendaImporte', pPers.viviendaHabitualImporte ?? currentParams.deductionViviendaHabitual);
            setSelect('rentaViviendaOption', pPers.viviendaHabitualOption === 'Si' ? 'General' : (pPers.viviendaHabitualOption || 'No'), 'No');

            setVal('rentaCuentaViviendaImporte', pPers.cuentaViviendaImporte);
            setSelect('rentaCuentaViviendaOption', pPers.cuentaViviendaOption === 'Si' ? 'General' : (pPers.cuentaViviendaOption || 'No'), 'No');

            setVal('rentaAlimentosImporte', pPers.alimentosImporte);
            setSelect('rentaAlimentosOption', pPers.alimentosOption || 'No', 'No');

            setVal('rentaDonativosImporte', pPers.donativosImporte ?? currentParams.deductionDonativos);
            setSelect('rentaDonativosOption', pPers.donativosOption || 'No', 'No');

            setVal('rentaEficienciaImporte', pPers.eficienciaEnergeticaImporte);
            setSelect('rentaEficienciaOption', pPers.eficienciaEnergeticaOption || 'No', 'No');
            setCheck('rentaEficienciaOtroInmueble', pPers.eficienciaEnergeticaOtroInmueble);

            setVal('rentaVehiculoElectricoImporte', pPers.vehiculoElectricoImporte);
            setSelect('rentaVehiculoElectricoOption', pPers.vehiculoElectricoOption || 'No', 'No');

            setVal('rentaPuntoRecargaImporte', pPers.puntoRecargaImporte);
            setSelect('rentaPuntoRecargaOption', pPers.puntoRecargaOption || 'No', 'No');

            setVal('rentaSindicatosImporte', pPers.cuotaSindicatos ?? currentParams.deductionSindicatosColegios);
            setVal('rentaPartidosImporte', pPers.partidosPoliticosImporte);
            setVal('rentaRetencionesAtribuibles', pPers.retencionesAtribuibles);
            setVal('rentaRehabilitacionImporte', pPers.rehabilitacionAlquiladaImporte);
            setVal('rentaPatrimonioProtegidoImporte', pPers.patrimonioProtegidoImporte);
            setVal('rentaActEconSocTransFiscal', pPers.actEconSocTransFiscal);
            setVal('rentaParticipacionTrabajadoresImporte', pPers.participacionTrabajadoresImporte);
            setSelect('rentaParticipacionOption', pPers.participacionTrabajadoresOption || 'general', 'general');
            setVal('rentaInversionEmpresasImporte', pPers.inversionEmpresasImporte);
            setSelect('rentaInversionEmpresasOption', pPers.inversionEmpresasOption || 'nueva_general', 'nueva_general');
            setVal('rentaFondosInnovacionImporte', pPers.fondosInnovacionImporte);
            setVal('rentaDobleImposicionInternacional', pPers.dobleImposicionInternacional);
            setSelect(
                'rentaDobleImposicionOption',
                pPers.dobleImposicionOption || ((Number(pPers.dobleImposicionInternacional) || 0) > 0 ? 'art_92_1' : 'No'),
                'No'
            );
            setVal('rentaSocCivilesIS', pPers.socCivilesIS);
            setVal('rentaDeduccionesExtraordinarias', pPers.deduccionesExtraordinarias);
            setVal('rentaOtrasDeducciones', pPers.otrasDeducciones ?? currentParams.otrasDeduccionesCuota);
            setVal('rentaEpsvExtra', currentParams.epsvExtraManual);

            this._bindDeclaracionInputs();
            this.setDeclaracionTab(this.activeDeclaracionTab || 'resumen');
            this.filterDeclaracionDeductions(this.activeDeclaracionDedFilter || 'all');
            await this.calculateAndDisplayTaxDeclaration();
            this.bindHorizontalScrollIndicators(document.getElementById('declaracionView'));

        } catch (error) {
            console.error('Error cargando vista declaración:', error);
            this.showToast('Error al cargar la declaración fiscal', 'error');
        }
    }

    bindHorizontalScrollIndicators(rootEl = document) {
        if (!rootEl) return;
        const shells = rootEl.querySelectorAll('.table-scroll-shell');
        shells.forEach((shell) => {
            const scroller = shell.querySelector('.overflow-x-auto');
            if (!scroller) return;
            const update = () => {
                const maxScroll = scroller.scrollWidth - scroller.clientWidth;
                const hasOverflow = maxScroll > 2;
                shell.classList.toggle('can-scroll-left', hasOverflow && scroller.scrollLeft > 2);
                shell.classList.toggle('can-scroll-right', hasOverflow && (scroller.scrollLeft < maxScroll - 2));
            };
            if (!scroller.dataset.scrollCueBound) {
                scroller.dataset.scrollCueBound = '1';
                scroller.addEventListener('scroll', update, { passive: true });
                if (typeof ResizeObserver !== 'undefined') {
                    const ro = new ResizeObserver(update);
                    ro.observe(scroller);
                    if (scroller.firstElementChild) ro.observe(scroller.firstElementChild);
                }
            }
            update();
        });
        if (!this._scrollCueWindowResizeBound) {
            this._scrollCueWindowResizeBound = true;
            window.addEventListener('resize', () => this.refreshHorizontalScrollIndicators(document), { passive: true });
        }
    }

    refreshHorizontalScrollIndicators(rootEl = document) {
        if (!rootEl) return;
        rootEl.querySelectorAll('.table-scroll-shell').forEach((shell) => {
            const scroller = shell.querySelector('.overflow-x-auto');
            if (!scroller) return;
            const maxScroll = scroller.scrollWidth - scroller.clientWidth;
            const hasOverflow = maxScroll > 2;
            shell.classList.toggle('can-scroll-left', hasOverflow && scroller.scrollLeft > 2);
            shell.classList.toggle('can-scroll-right', hasOverflow && (scroller.scrollLeft < maxScroll - 2));
        });
    }

    setDeclaracionTab(tabName = 'resumen') {
        const valid = ['resumen', 'fuentes', 'deducciones', 'escalas'];
        const target = valid.includes(tabName) ? tabName : 'resumen';
        this.activeDeclaracionTab = target;
        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];
        document.querySelectorAll('#rentaSubTabs .renta-tab-btn').forEach((btn) => {
            const active = btn.dataset.rentaTab === target;
            btn.classList.remove(...activeCls, ...inactiveCls);
            btn.classList.add(...(active ? activeCls : inactiveCls));
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('#declaracionView .renta-tab-panel').forEach((panel) => {
            panel.classList.toggle('hidden', panel.dataset.rentaPanel !== target);
        });
        requestAnimationFrame(() => this.refreshHorizontalScrollIndicators(document.getElementById('declaracionView')));
    }

    filterDeclaracionDeductions(blockKey = 'all') {
        const target = blockKey || 'all';
        this.activeDeclaracionDedFilter = target;
        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];
        document.querySelectorAll('#rentaDedBlockFilter .renta-ded-filter-btn').forEach((btn) => {
            const active = btn.dataset.dedFilter === target;
            btn.classList.remove(...activeCls, ...inactiveCls, 'bg-blue-600', 'text-white', 'bg-slate-100', 'dark:bg-slate-800', 'dark:text-slate-300', 'hover:bg-slate-200', 'dark:hover:bg-slate-700');
            btn.classList.add(...(active ? activeCls : inactiveCls));
        });
        document.querySelectorAll('#rentaPersonalDetails [data-ded-block]').forEach((badgeEl) => {
            const card = badgeEl.closest('.border');
            if (!card) return;
            const match = target === 'all' || badgeEl.dataset.dedBlock === target;
            card.classList.toggle('hidden', !match);
        });
        requestAnimationFrame(() => this.refreshHorizontalScrollIndicators(document.getElementById('declaracionView')));
    }

    renderRemuneradaMonthlyTable(remSummary) {
        const tbody = document.getElementById('rentaRemTableBody');
        const tfoot = document.getElementById('rentaRemTableFoot');
        if (!tbody) return;

        const monthsShort = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        const rows = Array.isArray(remSummary?.monthly) ? remSummary.monthly : [];

        tbody.innerHTML = monthsShort.map((mName, idx) => {
            const mNum = idx + 1;
            const r = rows[idx] || {
                month: mNum,
                capitalInicio: 0,
                aportacion: 0,
                interesPct: remSummary?.annualInterestPct ?? 3,
                extraBruto: 0,
                rendimientoBruto: 0,
                retencion: 0,
                rendimientoNeto: 0
            };
            const rateStr = String(r.interesPct ?? 3);
            const aportStr = r.aportacion ? String(r.aportacion) : '0';
            const extraStr = r.extraBruto ? String(r.extraBruto) : '0';
            return `
                <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td class="py-1.5 px-2.5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">${mName}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap" data-rem-cell="cap-${mNum}">${this.formatCurrency(r.capitalInicio)}</td>
                    <td class="py-1 px-2 text-right">
                        <input type="number" step="0.01" data-month="${mNum}" class="renta-param-input renta-rem-deposit w-24 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg" value="${aportStr}">
                    </td>
                    <td class="py-1 px-2 text-right">
                        <input type="number" step="0.01" min="0" max="100" data-month="${mNum}" data-prev-val="${rateStr}" class="renta-param-input renta-rem-rate w-20 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg" value="${rateStr}">
                    </td>
                    <td class="py-1 px-2 text-right">
                        <input type="number" step="0.01" min="0" data-month="${mNum}" class="renta-param-input renta-rem-extra w-20 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg" value="${extraStr}">
                    </td>
                    <td class="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap" data-rem-cell="bruto-${mNum}">${this.formatCurrency(r.rendimientoBruto)}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 whitespace-nowrap" data-rem-cell="ret-${mNum}">${this.formatCurrency(r.retencion)}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap" data-rem-cell="neto-${mNum}">${this.formatCurrency(r.rendimientoNeto)}</td>
                </tr>
            `;
        }).join('');

        if (tfoot) {
            tfoot.innerHTML = this._buildRemuneradaFootHtml(remSummary);
        }
    }

    _buildRemuneradaFootHtml(remSummary) {
        const s = remSummary || {};
        const totalExtras = (s.monthly || []).reduce((acc, m) => acc + (m.extraBruto || 0), 0);
        return `
            <tr>
                <td class="py-2 px-2.5 text-slate-700 dark:text-slate-200 whitespace-nowrap">Total / Final</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap">${this.formatCurrency(s.finalCapital || 0)}</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">${this.formatCurrency(s.totalDeposits || 0)}</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">—</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">${this.formatCurrency(totalExtras)}</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">${this.formatCurrency(s.totalBruto || 0)}</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 whitespace-nowrap">${this.formatCurrency(s.totalRetencion || 0)}</td>
                <td class="py-2 px-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">${this.formatCurrency(s.totalNeto || 0)}</td>
            </tr>
        `;
    }

    updateRemuneradaMonthlyTableDisplay(remSummary) {
        const tbody = document.getElementById('rentaRemTableBody');
        if (!tbody) return;
        const rows = Array.isArray(remSummary?.monthly) ? remSummary.monthly : [];
        if (tbody.querySelectorAll('tr').length !== 12) {
            this.renderRemuneradaMonthlyTable(remSummary);
            return;
        }
        rows.forEach((r) => {
            const mNum = r.month;
            const capEl = tbody.querySelector(`[data-rem-cell="cap-${mNum}"]`);
            const brutoEl = tbody.querySelector(`[data-rem-cell="bruto-${mNum}"]`);
            const retEl = tbody.querySelector(`[data-rem-cell="ret-${mNum}"]`);
            const netoEl = tbody.querySelector(`[data-rem-cell="neto-${mNum}"]`);
            if (capEl) capEl.textContent = this.formatCurrency(r.capitalInicio);
            if (brutoEl) brutoEl.textContent = this.formatCurrency(r.rendimientoBruto);
            if (retEl) retEl.textContent = this.formatCurrency(r.retencion);
            if (netoEl) netoEl.textContent = this.formatCurrency(r.rendimientoNeto);
        });
        const tfoot = document.getElementById('rentaRemTableFoot');
        if (tfoot) {
            tfoot.innerHTML = this._buildRemuneradaFootHtml(remSummary);
        }
    }

    renderScaleBrackets(params) {
        const buildTable = (type, list) => {
            let prevMin = 0;
            return `
                <table class="w-full text-[11px] font-mono tabular-nums">
                    <thead>
                        <tr class="text-left text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <th class="py-1 pr-2">Desde (€)</th>
                            <th class="py-1 pr-2">Hasta (€)</th>
                            <th class="py-1 text-right pr-2">Tipo (%)</th>
                            <th class="py-1 w-6"></th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 dark:divide-slate-800/60">
                        ${list.map((b, idx) => {
                            const isLast = idx === list.length - 1;
                            const minVal = prevMin;
                            const maxVal = b.max !== undefined ? b.max : b.upTo;
                            prevMin = (maxVal != null && Number.isFinite(Number(maxVal))) ? Number(maxVal) : minVal;
                            const ratePct = (Number(b.rate) || 0) <= 1 ? (Number(b.rate) || 0) * 100 : (Number(b.rate) || 0);
                            return `
                                <tr>
                                    <td class="py-1 pr-2 text-slate-500 dark:text-slate-400 whitespace-nowrap" data-bracket-from="${type}-${idx}">${minVal.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</td>
                                    <td class="py-1 pr-2">
                                        <input type="number" step="0.01" min="0" data-bracket-type="${type}" data-bracket-idx="${idx}" data-bracket-field="max" class="renta-param-input bracket-input w-24 px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md" value="${maxVal != null ? maxVal : ''}" placeholder="${isLast ? 'En adelante' : 'Límite'}">
                                    </td>
                                    <td class="py-1 text-right pr-2">
                                        <input type="number" step="0.01" min="0" max="100" data-bracket-type="${type}" data-bracket-idx="${idx}" data-bracket-field="rate" class="renta-param-input bracket-input w-16 px-2 py-1 text-xs text-right border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md" value="${ratePct.toFixed(2)}">
                                    </td>
                                    <td class="py-1 text-right">
                                        ${list.length > 1 ? `<button type="button" class="bracket-delete-btn text-slate-400 hover:text-rose-500 px-1 py-0.5 rounded" data-bracket-type="${type}" data-bracket-idx="${idx}" title="Eliminar tramo">✕</button>` : ''}
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            `;
        };

        const genWrap = document.getElementById('rentaGeneralBracketsWrap');
        if (genWrap && params.irpfBrackets) {
            genWrap.innerHTML = buildTable('general', params.irpfBrackets);
        }
        const savWrap = document.getElementById('rentaSavingsBracketsWrap');
        if (savWrap && params.savingsBrackets) {
            savWrap.innerHTML = buildTable('savings', params.savingsBrackets);
        }
    }

    _bindDeclaracionInputs() {
        if (this._declaracionInputsBound) return;
        this._declaracionInputsBound = true;

        const container = document.getElementById('declaracionView');
        if (!container) return;

        const numOr = (el, fb = 0) => {
            if (!el || el.value === '') return fb;
            const n = parseFloat(el.value);
            return Number.isFinite(n) ? n : fb;
        };

        const onRentalChange = async () => {
            const enabled = !!document.getElementById('rentaAlquilerEnabled')?.checked;
            document.getElementById('rentaAlquilerFields')?.classList.toggle('hidden', !enabled);
            const cfg = {
                enabled,
                annualMortgageInterest: numOr(document.getElementById('rentaAlquilerInteresesAnuales'), 0),
                bonificationPct: numOr(document.getElementById('rentaAlquilerBoniPct'), 70),
                annualRepairs: numOr(document.getElementById('rentaAlquilerReparacionesAnuales'), 0)
            };
            await this.rentalManager.saveYearConfig(this.db, this.currentYear, cfg);
            await this.calculateAndDisplayTaxDeclaration();
        };

        const onParamChange = async () => {
            const remEnabled = !!document.getElementById('rentaRemuneradaEnabled')?.checked;
            document.getElementById('rentaRemuneradaFields')?.classList.toggle('hidden', !remEnabled);

            const baseRate = Math.max(0, numOr(document.getElementById('rentaRemInteresPct'), 3));
            const depositsByMonth = {};
            document.querySelectorAll('.renta-rem-deposit').forEach(inp => {
                const m = inp.dataset.month;
                const v = parseFloat(inp.value);
                if (Number.isFinite(v) && v !== 0) depositsByMonth[m] = v;
            });

            const rateValues = {};
            let anyRateDiffers = false;
            document.querySelectorAll('.renta-rem-rate').forEach(inp => {
                const m = inp.dataset.month;
                const v = parseFloat(inp.value);
                const rateVal = Number.isFinite(v) ? Math.max(0, v) : baseRate;
                rateValues[m] = rateVal;
                if (Math.abs(rateVal - baseRate) > 1e-6) anyRateDiffers = true;
            });
            const interestPctByMonth = anyRateDiffers ? rateValues : {};

            const extraMonths = {};
            document.querySelectorAll('.renta-rem-extra').forEach(inp => {
                const m = inp.dataset.month;
                const v = parseFloat(inp.value) || 0;
                if (v > 0) extraMonths[m] = v;
            });

            const existing = await this.taxEngine.getYearParams(this.db, this.currentYear);
            const ageRaw = parseInt(document.getElementById('rentaEdad')?.value, 10);
            const ageVal = Number.isFinite(ageRaw) ? ageRaw : 0;

            const remunerada = {
                ...(existing.remunerada || {}),
                enabled: remEnabled,
                initialCapital: numOr(document.getElementById('rentaRemCapitalInicial'), 0),
                annualInterestPct: baseRate,
                withholdingPct: numOr(document.getElementById('rentaRemRetencionPct'), 19),
                reinvestNet: !!document.getElementById('rentaRemReinvest')?.checked,
                depositsByMonth,
                capitalByMonth: {},
                interestPctByMonth,
                extraGrossByMonth: extraMonths
            };

            const viudOpt = document.getElementById('rentaViudedadSelect')?.value || 'No';
            const discOpt = document.getElementById('rentaDiscapacidadSelect')?.value || 'No';
            const alqOpt = document.getElementById('rentaAlquilerViviendaOption')?.value || 'No';
            const vivOpt = document.getElementById('rentaViviendaOption')?.value || 'No';
            const ctaVivOpt = document.getElementById('rentaCuentaViviendaOption')?.value || 'No';
            const alimOpt = document.getElementById('rentaAlimentosOption')?.value || 'No';
            const donOpt = document.getElementById('rentaDonativosOption')?.value || 'No';
            const eficOpt = document.getElementById('rentaEficienciaOption')?.value || 'No';
            const cuidOpt = document.getElementById('rentaCuidadosSelect')?.value || 'No';
            const epsvProfile = document.getElementById('rentaMenor36Option')?.value || 'auto';
            const paralDiasEl = document.getElementById('rentaParalizacionDias');
            const paralDiasRaw = paralDiasEl && paralDiasEl.value !== '' ? parseInt(paralDiasEl.value, 10) : 365;
            const paralDias = Number.isFinite(paralDiasRaw) ? Math.min(365, Math.max(0, paralDiasRaw)) : 365;

            const params = {
                ...existing,
                tributacionConjunta: document.getElementById('rentaTributacionSelect')?.value === 'conjunta',
                personal: {
                    ...(existing.personal || {}),
                    age: ageVal,
                    descendientes: parseInt(document.getElementById('rentaDescendientes')?.value, 10) || 0,
                    descendientesCustodia: document.getElementById('rentaDescCustodiaSelect')?.value || '100',
                    descendientesMenores6: parseInt(document.getElementById('rentaDescMenores6')?.value, 10) || 0,
                    ascendientes: parseInt(document.getElementById('rentaAscendientes')?.value, 10) || 0,
                    viudedadOption: viudOpt,
                    viudedad: viudOpt === 'Si',
                    discapacidadOption: discOpt,
                    discapacidad: discOpt !== 'No',
                    cuidadosOption: cuidOpt,
                    paralizacionOption: document.getElementById('rentaParalizacionOption')?.value || 'No',
                    paralizacionDias: paralDias,
                    paralizacionPartoMultiple: !!document.getElementById('rentaParalizacionMultiple')?.checked,
                    epsvAgeBracket: epsvProfile,
                    alquilerViviendaImporte: numOr(document.getElementById('rentaAlquilerVivImporte'), 0),
                    alquilerViviendaOption: alqOpt,
                    viviendaHabitualImporte: numOr(document.getElementById('rentaViviendaImporte'), 0),
                    viviendaHabitualOption: vivOpt,
                    cuentaViviendaImporte: numOr(document.getElementById('rentaCuentaViviendaImporte'), 0),
                    cuentaViviendaOption: ctaVivOpt,
                    alimentosImporte: numOr(document.getElementById('rentaAlimentosImporte'), 0),
                    alimentosOption: alimOpt,
                    donativosImporte: numOr(document.getElementById('rentaDonativosImporte'), 0),
                    donativosOption: donOpt,
                    eficienciaEnergeticaImporte: numOr(document.getElementById('rentaEficienciaImporte'), 0),
                    eficienciaEnergeticaOption: eficOpt,
                    eficienciaEnergeticaOtroInmueble: !!document.getElementById('rentaEficienciaOtroInmueble')?.checked,
                    vehiculoElectricoImporte: numOr(document.getElementById('rentaVehiculoElectricoImporte'), 0),
                    vehiculoElectricoOption: document.getElementById('rentaVehiculoElectricoOption')?.value || 'No',
                    puntoRecargaImporte: numOr(document.getElementById('rentaPuntoRecargaImporte'), 0),
                    puntoRecargaOption: document.getElementById('rentaPuntoRecargaOption')?.value || 'No',
                    cuotaSindicatos: numOr(document.getElementById('rentaSindicatosImporte'), 0),
                    partidosPoliticosImporte: numOr(document.getElementById('rentaPartidosImporte'), 0),
                    retencionesAtribuibles: numOr(document.getElementById('rentaRetencionesAtribuibles'), 0),
                    rehabilitacionAlquiladaImporte: numOr(document.getElementById('rentaRehabilitacionImporte'), 0),
                    patrimonioProtegidoImporte: numOr(document.getElementById('rentaPatrimonioProtegidoImporte'), 0),
                    actEconSocTransFiscal: numOr(document.getElementById('rentaActEconSocTransFiscal'), 0),
                    participacionTrabajadoresImporte: numOr(document.getElementById('rentaParticipacionTrabajadoresImporte'), 0),
                    participacionTrabajadoresOption: document.getElementById('rentaParticipacionOption')?.value || 'general',
                    inversionEmpresasImporte: numOr(document.getElementById('rentaInversionEmpresasImporte'), 0),
                    inversionEmpresasOption: document.getElementById('rentaInversionEmpresasOption')?.value || 'nueva_general',
                    fondosInnovacionImporte: numOr(document.getElementById('rentaFondosInnovacionImporte'), 0),
                    dobleImposicionInternacional: numOr(document.getElementById('rentaDobleImposicionInternacional'), 0),
                    dobleImposicionOption: document.getElementById('rentaDobleImposicionOption')?.value || 'No',
                    socCivilesIS: numOr(document.getElementById('rentaSocCivilesIS'), 0),
                    deduccionesExtraordinarias: numOr(document.getElementById('rentaDeduccionesExtraordinarias'), 0),
                    otrasDeducciones: numOr(document.getElementById('rentaOtrasDeducciones'), 0)
                },
                manualWorkEnabled: !!document.getElementById('rentaManualWorkEnabled')?.checked,
                manualBaseIRPF: numOr(document.getElementById('rentaManualBaseIRPF'), 0),
                manualGastosSS: numOr(document.getElementById('rentaManualGastosSS'), 0),
                manualRetencion: numOr(document.getElementById('rentaManualRetencion'), 0),
                manualEpsv: numOr(document.getElementById('rentaManualEpsv'), 0),
                epsvExtraManual: numOr(document.getElementById('rentaEpsvExtra'), 0),
                remunerada,
                cuentaRemunerada: remunerada
            };
            // Limpiar posibles claves planas legadas para evitar conflictos
            delete params.age;
            delete params.descendants;
            delete params.descendantsUnder6;
            delete params.ascendants;
            delete params.isWidow;
            delete params.disability;
            delete params.deductionAlquilerViviendaHabitual;
            delete params.deductionViviendaHabitual;
            delete params.deductionDonativos;
            delete params.deductionSindicatosColegios;
            delete params.otrasDeduccionesCuota;
            delete params.epsvDeductionPercentUnder36;
            delete params.epsvDeductionPercentStandard;

            await this.taxEngine.saveYearParams(this.db, this.currentYear, params);
            const badge = document.getElementById('rentaInheritanceBadge');
            if (badge) badge.textContent = `(Guardado para ${this.currentYear})`;
            await this.calculateAndDisplayTaxDeclaration();
        };

        const syncRatePropagation = (target) => {
            if (target.id === 'rentaRemInteresPct') {
                const prevBase = target.dataset.prevVal ?? '';
                const newBase = target.value;
                if (newBase !== '' && Number.isFinite(parseFloat(newBase))) {
                    container.querySelectorAll('.renta-rem-rate').forEach((inp) => {
                        if (inp.value === prevBase || inp.value === '') {
                            inp.value = newBase;
                            inp.dataset.prevVal = newBase;
                        }
                    });
                    target.dataset.prevVal = newBase;
                }
            } else if (target.classList.contains('renta-rem-rate')) {
                const editedMonth = Number(target.dataset.month);
                const prevVal = target.dataset.prevVal ?? '';
                const newVal = target.value;
                if (newVal !== '' && Number.isFinite(parseFloat(newVal))) {
                    container.querySelectorAll('.renta-rem-rate').forEach((inp) => {
                        const rm = Number(inp.dataset.month);
                        if (rm > editedMonth && inp.value === prevVal) {
                            inp.value = newVal;
                            inp.dataset.prevVal = newVal;
                        }
                    });
                    target.dataset.prevVal = newVal;
                }
            }
        };

        document.getElementById('openRentaAdjustModalBtn')?.addEventListener('click', () => {
            this.openRentaAdjustModal();
        });

        document.getElementById('rentaSubTabs')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-renta-tab]');
            if (!btn) return;
            this.setDeclaracionTab(btn.dataset.rentaTab);
        });

        document.getElementById('rentaDedBlockFilter')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-ded-filter]');
            if (!btn) return;
            this.filterDeclaracionDeductions(btn.dataset.dedFilter);
        });

        let rentalDebounce = null;
        let paramDebounce = null;

        const handleEvent = (e, isImmediateEvent) => {
            const target = e.target;
            if (!target) return;

            if (target.classList.contains('renta-rental-input')) {
                const isToggleOrSelect = target.type === 'checkbox' || target.tagName === 'SELECT';
                if (isImmediateEvent && !isToggleOrSelect) return;
                if (!isImmediateEvent && isToggleOrSelect) return;
                clearTimeout(rentalDebounce);
                rentalDebounce = setTimeout(onRentalChange, isToggleOrSelect ? 0 : 180);
                return;
            }

            if (target.classList.contains('renta-param-input')) {
                const isToggleOrSelect = target.type === 'checkbox' || target.tagName === 'SELECT';
                if (isImmediateEvent && !isToggleOrSelect) return;
                if (!isImmediateEvent && isToggleOrSelect) return;
                if (!isImmediateEvent) syncRatePropagation(target);
                clearTimeout(paramDebounce);
                paramDebounce = setTimeout(onParamChange, isToggleOrSelect ? 0 : 180);
            }
        };

        container.addEventListener('input', (e) => handleEvent(e, false));
        container.addEventListener('change', (e) => handleEvent(e, true));
    }

    _getRentaDeductionRateGroups() {
        return [
            {
                title: 'Familia, descendientes, edad y viudedad',
                fields: [
                    { key: 'descendienteFirst', label: '1.er descendiente (€)', step: '1' },
                    { key: 'descendienteSecond', label: '2.º descendiente (€)', step: '1' },
                    { key: 'descendienteThird', label: '3.er descendiente (€)', step: '1' },
                    { key: 'descendienteFourth', label: '4.º descendiente (€)', step: '1' },
                    { key: 'descendienteFifthPlus', label: '5.º y sucesivos (€)', step: '1' },
                    { key: 'descendienteMenor6Extra', label: 'Extra menor de 6 años (€)', step: '1' },
                    { key: 'custodiaCompartidaFactor', label: 'Factor custodia compartida', step: '0.05', max: 1 },
                    { key: 'ascendiente', label: 'Por ascendiente (€)', step: '1' },
                    { key: 'alimentosPct', label: 'Anualidades alimentos (%)', step: '0.5', max: 100 },
                    { key: 'alimentosLimitDescPct', label: 'Tope alimentos (% s/ desc.)', step: '1', max: 100 },
                    { key: 'over65Deduction', label: 'Edad ≥65 años (€)', step: '1' },
                    { key: 'over75Deduction', label: 'Edad ≥75 años (€)', step: '1' },
                    { key: 'edadThresholdIndividualLow', label: 'Umbral completo ind. (€)', step: '100' },
                    { key: 'edadThresholdIndividualHigh', label: 'Umbral máximo ind. (€)', step: '100' },
                    { key: 'edadThresholdConjunta', label: 'Umbral máx. conjunta (€)', step: '100' },
                    { key: 'viudedadDeduction', label: 'Por viudedad (€)', step: '1' }
                ]
            },
            {
                title: 'Discapacidad, cuidados y paralización laboral',
                fields: [
                    { key: 'discapacidadDeduction', label: 'Discapacidad 33%–64% (€)', step: '1' },
                    { key: 'discapacidad65Deduction', label: 'Discapacidad ≥65% / Gr. I (€)', step: '1' },
                    { key: 'discapacidadDep2Deduction', label: 'Gran inv. / Gr. II (€)', step: '1' },
                    { key: 'discapacidadSeveraDeduction', label: 'Dependencia Gr. III (€)', step: '1' },
                    { key: 'cuidadosDeduction', label: 'Cuidados hogar (€)', step: '1' },
                    { key: 'cuidadosProfesionalDeduction', label: 'Cuidados prof. (€)', step: '1' },
                    { key: 'paralizacionMujerAnual', label: 'Reincorp. mujer anual (€)', step: '1' },
                    { key: 'paralizacionHombreAnual', label: 'Paraliz. hombre anual (€)', step: '1' },
                    { key: 'paralizacionMultipleBonusPct', label: 'Plus parto múltiple (%)', step: '1', max: 200 },
                    { key: 'patrimonioProtegidoPct', label: 'Patrimonio protegido (%)', step: '0.5', max: 100 },
                    { key: 'patrimonioProtegidoMax', label: 'Tope patrimonio prot. (€)', step: '10' }
                ]
            },
            {
                title: 'Vivienda, eficiencia energética y movilidad eléctrica',
                fields: [
                    { key: 'alquilerGeneralPct', label: 'Alquiler general (%)', step: '0.5', max: 100 },
                    { key: 'alquilerGeneralMax', label: 'Tope alquiler general (€)', step: '10' },
                    { key: 'alquilerEspecialPct', label: 'Alquiler <36/FN/monop. (%)', step: '0.5', max: 100 },
                    { key: 'alquilerEspecialMax', label: 'Tope alquiler especial (€)', step: '10' },
                    { key: 'viviendaGeneralPct', label: 'Vivienda general (%)', step: '0.5', max: 100 },
                    { key: 'viviendaEspecialPct', label: 'Vivienda <36 / FN (%)', step: '0.5', max: 100 },
                    { key: 'viviendaBaseMaxAnual', label: 'Base máx. anual viv. (€)', step: '100' },
                    { key: 'viviendaCreditoFiscalMax', label: 'Crédito fiscal viv. (€)', step: '100' },
                    { key: 'cuentaViviendaGeneralPct', label: 'Cuenta vivienda gral. (%)', step: '0.5', max: 100 },
                    { key: 'cuentaViviendaJovenPct', label: 'Cuenta vivienda <36 (%)', step: '0.5', max: 100 },
                    { key: 'rehabilitacionAlquiladaPct', label: 'Rehabilitación alq. (%)', step: '0.5', max: 100 },
                    { key: 'rehabilitacionAlquiladaMax', label: 'Tope rehab. alquilada (€)', step: '10' },
                    { key: 'eficienciaEnergeticaPct', label: 'Eficiencia energética (%)', step: '0.5', max: 100 },
                    { key: 'eficienciaEnergeticaBaseMax', label: 'Base máx. eficiencia (€)', step: '100' },
                    { key: 'vehiculoElectricoPct', label: 'Vehículo eléctrico (%)', step: '0.5', max: 100 },
                    { key: 'vehiculoElectricoAchatarradoPct', label: 'Eléctrico + achatarr. (%)', step: '0.5', max: 100 },
                    { key: 'vehiculoElectricoCocheBaseMax', label: 'Base máx. coche (€)', step: '500' },
                    { key: 'vehiculoElectricoMotoBaseMax', label: 'Base máx. moto (€)', step: '100' },
                    { key: 'puntoRecargaPct', label: 'Punto de recarga (%)', step: '0.5', max: 100 },
                    { key: 'puntoRecargaBaseMax', label: 'Base máx. recarga (€)', step: '100' }
                ]
            },
            {
                title: 'Mecenazgo, participación laboral e inversión PYMES',
                fields: [
                    { key: 'donativosGeneralPct', label: 'Donativos general (%)', step: '0.5', max: 100 },
                    { key: 'donativosPrioritariaPct', label: 'Donativos prioritarios (%)', step: '0.5', max: 100 },
                    { key: 'donativosMaxBiPct', label: 'Tope donativos (% s/ BI)', step: '0.5', max: 100 },
                    { key: 'sindicatosPct', label: 'Sindicatos (%)', step: '0.5', max: 100 },
                    { key: 'partidosPoliticosPct', label: 'Partidos políticos (%)', step: '0.5', max: 100 },
                    { key: 'participacionGeneralPct', label: 'Partic. trab. general (%)', step: '0.5', max: 100 },
                    { key: 'participacionGeneralMax', label: 'Tope partic. gral. (€)', step: '50' },
                    { key: 'participacionMujeresPct', label: 'Partic. trab. mujeres (%)', step: '0.5', max: 100 },
                    { key: 'participacionMujeresMax', label: 'Tope partic. mujeres (€)', step: '50' },
                    { key: 'participacionPrestamoGeneralMax', label: 'Tope préstamo APV (€)', step: '100' },
                    { key: 'participacionPrestamoMujeresMax', label: 'Tope préstamo muj. (€)', step: '100' },
                    { key: 'pymesNuevaGeneralPct', label: 'PYMES nueva cr. (%)', step: '0.5', max: 100 },
                    { key: 'pymesNuevaMujeresPct', label: 'PYMES nueva muj. (%)', step: '0.5', max: 100 },
                    { key: 'pymesInnovadoraGeneralPct', label: 'PYMES innov. (%)', step: '0.5', max: 100 },
                    { key: 'pymesInnovadoraMujeresPct', label: 'PYMES innov. muj. (%)', step: '0.5', max: 100 },
                    { key: 'pymesMaxBlPct', label: 'Tope PYMES (% s/ BL)', step: '0.5', max: 100 },
                    { key: 'fondosInnovacionPct', label: 'Fondos innovación (%)', step: '0.5', max: 100 },
                    { key: 'fondosInnovacionMax', label: 'Tope fondos innov. (€)', step: '10' }
                ]
            }
        ];
    }

    _bindRentaAdjustModalEvents() {
        if (this._rentaAdjustModalBound) return;
        this._rentaAdjustModalBound = true;

        const modal = document.getElementById('rentaAdjustModal');
        if (!modal) return;

        document.getElementById('closeRentaAdjustModal')?.addEventListener('click', () => this.closeRentaAdjustModal());
        document.getElementById('rentaAdjustCancelBtn')?.addEventListener('click', () => this.closeRentaAdjustModal());
        document.getElementById('rentaAdjustSaveBtn')?.addEventListener('click', () => this.saveRentaAdjustModal());
        document.getElementById('rentaAdjustRestoreOfficialBtn')?.addEventListener('click', () => this.restoreOfficialRentaAdjustModal());

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                this.closeRentaAdjustModal();
                return;
            }
            const tabBtn = e.target.closest('.renta-adjust-tab-btn');
            if (tabBtn) {
                this.switchRentaAdjustTab(tabBtn.dataset.adjustTab);
                return;
            }
            const delBtn = e.target.closest('.bracket-delete-btn');
            if (delBtn) {
                this._syncDraftBracketsFromModal();
                const type = delBtn.dataset.bracketType;
                const delIdx = Number(delBtn.dataset.bracketIdx);
                const key = type === 'general' ? 'irpfBrackets' : 'savingsBrackets';
                const list = Array.isArray(this._rentaAdjustDraft?.[key]) ? this._rentaAdjustDraft[key] : [];
                if (list.length > 1) {
                    const next = list.filter((_, i) => i !== delIdx);
                    next[next.length - 1] = { ...next[next.length - 1], max: null };
                    this._rentaAdjustDraft[key] = this.taxEngine._normalizeBrackets(next) || next;
                    this.renderScaleBrackets(this._rentaAdjustDraft);
                }
            }
        });

        const addBracketRow = (type) => {
            if (!this._rentaAdjustDraft) return;
            this._syncDraftBracketsFromModal();
            const key = type === 'general' ? 'irpfBrackets' : 'savingsBrackets';
            const list = [...(this._rentaAdjustDraft[key] || [])];
            if (list.length === 0) {
                list.push({ min: 0, max: null, rate: 0.20 });
            } else {
                const last = { ...list[list.length - 1] };
                const step = type === 'general' ? 20000 : 10000;
                const newCut = last.max != null ? Number(last.max) + step : (Number(last.min) || 0) + step;
                list[list.length - 1] = { ...last, max: newCut };
                list.push({ min: newCut, max: null, rate: last.rate });
            }
            this._rentaAdjustDraft[key] = this.taxEngine._normalizeBrackets(list) || list;
            this.renderScaleBrackets(this._rentaAdjustDraft);
        };

        document.getElementById('rentaAddGeneralBracketBtn')?.addEventListener('click', () => addBracketRow('general'));
        document.getElementById('rentaAddSavingsBracketBtn')?.addEventListener('click', () => addBracketRow('savings'));

        modal.addEventListener('input', (e) => {
            if (!e.target?.classList?.contains('bracket-input')) return;
            const type = e.target.dataset.bracketType;
            const brackets = this._readBracketsFromModal(type);
            let prevMin = 0;
            brackets.forEach((b, idx) => {
                const fromEl = modal.querySelector(`[data-bracket-from="${type}-${idx}"]`);
                if (fromEl) {
                    fromEl.textContent = `${prevMin.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
                }
                prevMin = (b.max != null && Number.isFinite(b.max)) ? b.max : prevMin;
            });
        });
    }

    _readBracketsFromModal(type) {
        const modal = document.getElementById('rentaAdjustModal');
        if (!modal) return [];
        const map = new Map();
        modal.querySelectorAll(`.bracket-input[data-bracket-type="${type}"]`).forEach(inp => {
            const idx = Number(inp.dataset.bracketIdx);
            const field = inp.dataset.bracketField;
            if (!map.has(idx)) map.set(idx, { min: 0, max: null, rate: 0.23 });
            const entry = map.get(idx);
            if (field === 'max') {
                entry.max = inp.value === '' ? null : parseFloat(inp.value);
            } else if (field === 'rate') {
                entry.rate = (parseFloat(inp.value) || 0) / 100;
            }
        });
        const sorted = [...map.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
        let prevMin = 0;
        sorted.forEach((b) => {
            b.min = prevMin;
            prevMin = (b.max != null && Number.isFinite(b.max)) ? b.max : prevMin;
        });
        return sorted;
    }

    _syncDraftBracketsFromModal() {
        if (!this._rentaAdjustDraft) return;
        const gen = this._readBracketsFromModal('general');
        const sav = this._readBracketsFromModal('savings');
        if (gen.length) this._rentaAdjustDraft.irpfBrackets = gen;
        if (sav.length) this._rentaAdjustDraft.savingsBrackets = sav;
    }

    switchRentaAdjustTab(tab = 'general') {
        const modal = document.getElementById('rentaAdjustModal');
        if (!modal) return;
        modal.querySelectorAll('.renta-adjust-tab-btn').forEach(btn => {
            const active = btn.dataset.adjustTab === tab;
            btn.className = active
                ? 'renta-adjust-tab-btn px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10'
                : 'renta-adjust-tab-btn px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100';
        });
        document.getElementById('rentaAdjustPanelGeneral')?.classList.toggle('hidden', tab !== 'general');
        document.getElementById('rentaAdjustPanelScales')?.classList.toggle('hidden', tab !== 'scales');
        document.getElementById('rentaAdjustPanelDeductions')?.classList.toggle('hidden', tab !== 'deductions');
    }

    renderRentaAdjustModalFields(params) {
        const setNum = (id, v) => {
            const el = document.getElementById(id);
            if (el) el.value = v != null ? v : '';
        };
        const dr = params.deductionRates || {};
        setNum('adjMinoracionCuota', params.minoracionCuota ?? (Number(this.currentYear) >= 2026 ? 1615 : 1583));
        setNum('adjReduccionConjunta', params.reduccionTributacionConjunta ?? 4800);
        setNum('adjEpsvReductionMax', params.epsvReductionMax ?? 5000);

        const bonifModeEl = document.getElementById('adjBonifMode');
        if (bonifModeEl) bonifModeEl.value = params.bonificacionTrabajoMode || 'auto';
        setNum('adjBonifFija', params.bonificacionTrabajoFija ?? 3000);
        setNum('adjBonifMaxImporte', params.bonificacionTrabajoMaxImporte ?? 8000);
        setNum('adjBonifBaseImporte', params.bonificacionTrabajoBaseImporte ?? 3000);
        setNum('adjBonifMinRenta', params.bonificacionTrabajoMinRenta ?? 14800);
        setNum('adjBonifMaxRenta', params.bonificacionTrabajoMaxRenta ?? 23000);

        const r36 = params.epsvDeductionRateUnder36 != null ? params.epsvDeductionRateUnder36 * 100 : 25;
        const rStd = params.epsvDeductionRateStandard != null ? params.epsvDeductionRateStandard * 100 : 20;
        setNum('adjEpsvUnder36Pct', Math.round(r36 * 100) / 100);
        setNum('adjEpsvStandardPct', Math.round(rStd * 100) / 100);
        setNum('adjEpsvEmpLt3', dr.epsvEmpleoLt3Pct ?? 10);
        setNum('adjEpsvEmp3to5', dr.epsvEmpleo3to5Pct ?? 15);
        setNum('adjEpsvEmp5to8', dr.epsvEmpleo5to8Pct ?? 20);
        setNum('adjEpsvEmpGte8', dr.epsvEmpleoGte8Pct ?? 25);
        setNum('adjEpsvAutGen', dr.epsvAutonomoGeneralPct ?? 10);
        setNum('adjEpsvAutEsp', dr.epsvAutonomoEspecialPct ?? 15);

        this.renderScaleBrackets(params);

        const grid = document.getElementById('rentaAdjustDeductionRatesGrid');
        if (grid) {
            const groups = this._getRentaDeductionRateGroups();
            grid.innerHTML = groups.map(group => `
                <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 space-y-3">
                    <h4 class="text-xs font-semibold text-slate-800 dark:text-slate-200">${this.escapeHtml(group.title)}</h4>
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                        ${group.fields.map(f => {
                            const val = dr[f.key] ?? '';
                            const maxAttr = f.max != null ? `max="${f.max}"` : '';
                            return `
                                <div>
                                    <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 truncate" title="${this.escapeHtml(f.label)}">${this.escapeHtml(f.label)}</label>
                                    <input type="number" step="${f.step || '0.01'}" min="0" ${maxAttr} data-rate-key="${f.key}" value="${val}" class="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg">
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `).join('');
        }
    }

    async openRentaAdjustModal() {
        this._bindRentaAdjustModalEvents();
        const modal = document.getElementById('rentaAdjustModal');
        if (!modal) return;

        const res = await this.taxEngine.getYearParamsResolution(this.db, this.currentYear);
        this._rentaAdjustDraft = this.taxEngine._cloneDeep(res.params);

        const yEl = document.getElementById('rentaAdjustYearLabel');
        if (yEl) yEl.textContent = String(this.currentYear);
        const sEl = document.getElementById('rentaAdjustSourceLabel');
        if (sEl) {
            sEl.textContent = res.inheritedFromYear
                ? `Configuración heredada automáticamente de ${res.inheritedFromYear}. Al guardar se fija para ${this.currentYear} y años futuros.`
                : (!res.isDefault
                    ? `Configuración personalizada guardada para ${this.currentYear}. Los ejercicios futuros heredan estos valores.`
                    : `Valores oficiales por defecto para ${this.currentYear}. Modifica lo necesario y guarda para este ejercicio.`);
        }

        this.switchRentaAdjustTab('general');
        this.renderRentaAdjustModalFields(this._rentaAdjustDraft);
        modal.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    closeRentaAdjustModal() {
        document.getElementById('rentaAdjustModal')?.classList.add('hidden');
        this._rentaAdjustDraft = null;
    }

    restoreOfficialRentaAdjustModal() {
        const official = this.taxEngine.getDefaultYearParams(this.currentYear);
        const currentPersonal = this._rentaAdjustDraft?.personal;
        const currentRem = this._rentaAdjustDraft?.remunerada;
        this._rentaAdjustDraft = {
            ...official,
            personal: currentPersonal || official.personal,
            remunerada: currentRem || official.remunerada
        };
        this.renderRentaAdjustModalFields(this._rentaAdjustDraft);
        this.showToast(`Valores oficiales de ${this.currentYear} cargados. Pulsa Guardar ajustes para aplicar.`, 'info');
    }

    async saveRentaAdjustModal() {
        const modal = document.getElementById('rentaAdjustModal');
        if (!modal) return;
        const numOr = (id, fb = 0) => {
            const el = document.getElementById(id);
            if (!el || el.value === '') return fb;
            const n = parseFloat(el.value);
            return Number.isFinite(n) ? n : fb;
        };

        const existing = await this.taxEngine.getYearParams(this.db, this.currentYear);
        const nextDr = { ...(existing.deductionRates || {}) };

        modal.querySelectorAll('[data-rate-key]').forEach(inp => {
            const key = inp.dataset.rateKey;
            const v = parseFloat(inp.value);
            if (key && Number.isFinite(v) && v >= 0) {
                nextDr[key] = v;
            }
        });

        nextDr.epsvEmpleoLt3Pct = Math.max(0, numOr('adjEpsvEmpLt3', nextDr.epsvEmpleoLt3Pct ?? 10));
        nextDr.epsvEmpleo3to5Pct = Math.max(0, numOr('adjEpsvEmp3to5', nextDr.epsvEmpleo3to5Pct ?? 15));
        nextDr.epsvEmpleo5to8Pct = Math.max(0, numOr('adjEpsvEmp5to8', nextDr.epsvEmpleo5to8Pct ?? 20));
        nextDr.epsvEmpleoGte8Pct = Math.max(0, numOr('adjEpsvEmpGte8', nextDr.epsvEmpleoGte8Pct ?? 25));
        nextDr.epsvAutonomoGeneralPct = Math.max(0, numOr('adjEpsvAutGen', nextDr.epsvAutonomoGeneralPct ?? 10));
        nextDr.epsvAutonomoEspecialPct = Math.max(0, numOr('adjEpsvAutEsp', nextDr.epsvAutonomoEspecialPct ?? 15));

        const irpfBrackets = this._readBracketsFromModal('general');
        const savingsBrackets = this._readBracketsFromModal('savings');

        const nextParams = {
            ...existing,
            minoracionCuota: Math.max(0, numOr('adjMinoracionCuota', existing.minoracionCuota ?? 1583)),
            reduccionTributacionConjunta: Math.max(0, numOr('adjReduccionConjunta', existing.reduccionTributacionConjunta ?? 4800)),
            epsvReductionMax: Math.max(0, numOr('adjEpsvReductionMax', existing.epsvReductionMax ?? 5000)),
            bonificacionTrabajoMode: document.getElementById('adjBonifMode')?.value || 'auto',
            bonificacionTrabajoFija: Math.max(0, numOr('adjBonifFija', existing.bonificacionTrabajoFija ?? 3000)),
            bonificacionTrabajoMaxImporte: Math.max(0, numOr('adjBonifMaxImporte', existing.bonificacionTrabajoMaxImporte ?? 8000)),
            bonificacionTrabajoBaseImporte: Math.max(0, numOr('adjBonifBaseImporte', existing.bonificacionTrabajoBaseImporte ?? 3000)),
            bonificacionTrabajoMinRenta: Math.max(0, numOr('adjBonifMinRenta', existing.bonificacionTrabajoMinRenta ?? 14800)),
            bonificacionTrabajoMaxRenta: Math.max(0, numOr('adjBonifMaxRenta', existing.bonificacionTrabajoMaxRenta ?? 23000)),
            epsvDeductionRateUnder36: Math.max(0, numOr('adjEpsvUnder36Pct', 25)) / 100,
            epsvDeductionRateStandard: Math.max(0, numOr('adjEpsvStandardPct', 20)) / 100,
            deductionRates: nextDr,
            irpfBrackets: irpfBrackets.length ? irpfBrackets : existing.irpfBrackets,
            savingsBrackets: savingsBrackets.length ? savingsBrackets : existing.savingsBrackets
        };

        await this.taxEngine.saveYearParams(this.db, this.currentYear, nextParams);
        this.closeRentaAdjustModal();
        await this.loadDeclaracionView();
        this.showToast(`Ajustes fiscales de ${this.currentYear} guardados`, 'success');
        this.notifyDriveDataChanged();
    }

    // Cargar vista de categorías
    async loadCategoriasView() {
        try {
            const categories = await this.categoriesManager.getAllCategoriesFlat(this.db);
            this.displayCategoriesGrid(categories);
            const missing = await this.categoriesManager.getMissingSystemCategories(this.db);
            const restoreBtn = document.getElementById('restoreSystemCategoriesBtn');
            const restoreLabel = document.getElementById('restoreSystemCategoriesLabel');
            if (restoreBtn) {
                restoreBtn.classList.toggle('hidden', missing.totalMissing === 0);
            }
            if (restoreLabel && missing.totalMissing > 0) {
                restoreLabel.textContent = `Restaurar sistema (${missing.totalMissing})`;
            }
            if (!this.isSettingTruthy('onboardingReviewedCategories') && !this.isSettingTruthy('demoDataActive')) {
                const realTxCount = (this.state?.transactions || []).filter((t) => t && !t.isClosingAdjustment).length;
                if (realTxCount === 0) {
                    await this.setSettingValue('onboardingReviewedCategories', true);
                }
            }
        } catch (error) {
            console.error('Error cargando vista de categorías:', error);
        }
    }

    // Mostrar cuadrícula de categorías (Fintech + búsqueda + contador + reasignación)
    displayCategoriesGrid(categories) {
        const container = document.getElementById('categoriesGrid');
        const countEl = document.getElementById('categoriesCountLabel');
        if (!container) return;

        const expenseCategories = categories.filter(cat => cat.type === 'expense' && !cat.isSubcategory);
        const incomeCategories = categories.filter(cat => cat.type === 'income' && !cat.isSubcategory);
        const currentTab = this.activeCategoryTab || 'expenses';
        const baseCategories = currentTab === 'expenses' ? expenseCategories : incomeCategories;

        const query = (this.categorySearchQuery || '').trim().toLowerCase();
        const displayCategories = query
            ? baseCategories.filter(cat => {
                if ((cat.name || '').toLowerCase().includes(query)) return true;
                return (cat.subcategories || []).some(sub => (sub.name || '').toLowerCase().includes(query));
            })
            : baseCategories;

        if (countEl) {
            if (currentTab === 'expenses') {
                const totalSubs = displayCategories.reduce((sum, c) => sum + (c.subcategories?.length || 0), 0);
                countEl.textContent = `${displayCategories.length} ${displayCategories.length === 1 ? 'grupo' : 'grupos'} · ${totalSubs} partidas`;
            } else {
                countEl.textContent = `${displayCategories.length} ${displayCategories.length === 1 ? 'categoría de ingreso' : 'categorías de ingreso'}`;
            }
        }

        if (displayCategories.length === 0) {
            container.innerHTML = `<p class="text-sm text-slate-500 dark:text-slate-400 text-center col-span-full py-8">${
                query ? 'No hay categorías o partidas que coincidan con la búsqueda' : 'No hay categorías configuradas'
            }</p>`;
            return;
        }

        const budgets = this.getCategoryBudgets();
        let html = '';
        displayCategories.forEach(category => {
            const isCustom = !!category.custom;
            const usageCount = this.getCategoryUsageCount(category.id);
            const subs = category.subcategories || [];
            const catBudget = budgets[String(category.id)];
            const budgetLine = catBudget
                ? ` · Ppto ${this.formatCurrency(catBudget.amount)}/${catBudget.period === 'annual' ? 'año' : 'mes'}`
                : '';

            html += `
                <div class="bg-slate-50/70 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors min-w-0">
                    <div class="flex items-start justify-between gap-2 min-w-0">
                        <div class="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background-color: ${category.color}1f">
                                <i data-lucide="${category.icon}" class="w-5 h-5" style="color: ${category.color}"></i>
                            </div>
                            <div class="min-w-0 flex-1">
                                <h4 class="text-sm font-semibold text-slate-900 dark:text-slate-100 wrap-anywhere">${this.escapeHtml(category.name)}</h4>
                                <p class="text-xs text-slate-500 dark:text-slate-400 wrap-anywhere mt-0.5">
                                    ${isCustom ? 'Personalizada' : 'Sistema'} · ${usageCount} ${usageCount === 1 ? 'mov.' : 'movs.'}${budgetLine ? `<span class="font-mono tabular-nums text-slate-700 dark:text-slate-300">${budgetLine}</span>` : ''}
                                </p>
                            </div>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <button type="button" class="cat-edit-btn p-1.5 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors" data-cat-id="${this.escapeHtml(category.id)}" title="Editar">
                                <i data-lucide="pencil" class="w-4 h-4"></i>
                            </button>
                            <button type="button" class="cat-delete-btn p-1.5 text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors" data-cat-id="${this.escapeHtml(category.id)}" title="${usageCount > 0 ? 'Reasignar y eliminar' : 'Eliminar'}">
                                <i data-lucide="trash-2" class="w-4 h-4"></i>
                            </button>
                        </div>
                    </div>

                    ${category.type === 'expense' ? `
                        <div class="border-t border-slate-200/80 dark:border-slate-800 pt-3 min-w-0">
                            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">Partidas (${subs.length})</p>
                            ${subs.length ? `
                                <div class="flex flex-wrap gap-1.5">
                                    ${subs.map(sub => {
                                        const sb = budgets[String(sub.id)];
                                        const sbText = sb ? ` <span class="font-mono tabular-nums text-slate-400 dark:text-slate-500">· ${this.formatCurrency(sb.amount)}/${sb.period === 'annual' ? 'a' : 'm'}</span>` : '';
                                        return `<span class="text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-lg max-w-full wrap-anywhere">${this.escapeHtml(sub.name)}${sbText}</span>`;
                                    }).join('')}
                                </div>
                            ` : '<p class="text-xs text-slate-400 dark:text-slate-500 italic">Sin partidas definidas</p>'}
                        </div>
                    ` : ''}
                </div>
            `;
        });

        container.innerHTML = html;
        container.querySelectorAll('.cat-edit-btn').forEach(btn => {
            btn.addEventListener('click', () => this.editCategory(btn.dataset.catId));
        });
        container.querySelectorAll('.cat-delete-btn').forEach(btn => {
            btn.addEventListener('click', () => this.deleteCategory(btn.dataset.catId));
        });

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // Configurar event listeners de categorías (una sola vez)
    setupCategoryEventListeners() {
        if (this._categoryListenersBound) return;
        this._categoryListenersBound = true;

        const activeTabCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveTabCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];

        document.querySelectorAll('.category-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const nextTab = e.currentTarget.dataset.tab || 'expenses';
                this.activeCategoryTab = nextTab;
                document.querySelectorAll('.category-tab').forEach(t => {
                    const isActive = (t.dataset.tab || 'expenses') === nextTab;
                    t.classList.remove(...activeTabCls, ...inactiveTabCls);
                    t.classList.add(...(isActive ? activeTabCls : inactiveTabCls));
                });
                this.loadCategoriasView();
            });
        });

        document.getElementById('categoriesSearchInput')?.addEventListener('input', (e) => {
            this.categorySearchQuery = e.target.value;
            this.loadCategoriasView();
        });

        document.getElementById('addCategoryBtn')?.addEventListener('click', () => this.showCategoryModal());
        document.getElementById('restoreSystemCategoriesBtn')?.addEventListener('click', () => this.restoreMissingSystemCategories());
        document.getElementById('closeCategoryModal')?.addEventListener('click', () => this.hideCategoryModal());
        document.getElementById('cancelCategoryBtn')?.addEventListener('click', () => this.hideCategoryModal());
        document.getElementById('categoryForm')?.addEventListener('submit', (e) => this.handleCategorySubmit(e));
        document.getElementById('addSubcategoryBtn')?.addEventListener('click', () => {
            this.addSubcategoryField(null, 0);
            const inputs = document.querySelectorAll('#subcategoriesContainer input[type="text"]');
            inputs[inputs.length - 1]?.focus();
        });

        document.getElementById('categoryType')?.addEventListener('change', (e) => {
            const isExpense = e.target.value === 'expense';
            document.getElementById('subcategoriesSection')?.classList.toggle('hidden', !isExpense);
            document.getElementById('categoryBudgetSection')?.classList.toggle('hidden', !isExpense);
        });

        const categoryModal = document.getElementById('categoryModal');
        categoryModal?.addEventListener('click', (e) => {
            if (e.target === categoryModal || e.target === categoryModal.firstElementChild) {
                this.hideCategoryModal();
            }
        });

        categoryModal?.querySelectorAll('.icon-option').forEach(btn => {
            btn.addEventListener('click', () => {
                categoryModal.querySelectorAll('.icon-option').forEach(b => b.classList.remove(
                    'bg-blue-100', 'border-blue-500', 'dark:bg-blue-900/50', 'dark:border-blue-400'
                ));
                btn.classList.add('bg-blue-100', 'border-blue-500', 'dark:bg-blue-900/50', 'dark:border-blue-400');
                document.getElementById('categoryIcon').value = btn.dataset.icon;
            });
        });

        categoryModal?.querySelectorAll('.color-option').forEach(btn => {
            btn.addEventListener('click', () => {
                categoryModal.querySelectorAll('.color-option').forEach(b => b.classList.remove('ring-2', 'ring-offset-2', 'ring-blue-500'));
                btn.classList.add('ring-2', 'ring-offset-2', 'ring-blue-500');
                document.getElementById('categoryColor').value = btn.dataset.color;
            });
        });

        // Modal de reasignación al eliminar categoría en uso
        document.getElementById('reassignCloseBtn')?.addEventListener('click', () => this.hideCategoryReassignModal());
        document.getElementById('reassignCancelBtn')?.addEventListener('click', () => this.hideCategoryReassignModal());
        document.getElementById('reassignTargetCategory')?.addEventListener('change', () => this.updateReassignSubcategories());
        document.getElementById('reassignConfirmBtn')?.addEventListener('click', () => this.confirmCategoryReassign());
        const reassignModal = document.getElementById('reassignCategoryModal');
        reassignModal?.addEventListener('click', (e) => {
            if (e.target === reassignModal || e.target === reassignModal.firstElementChild) {
                this.hideCategoryReassignModal();
            }
        });
    }

    // Mostrar modal de categoría
    showCategoryModal(category = null) {
        const modal = document.getElementById('categoryModal');
        const form = document.getElementById('categoryForm');
        const title = modal.querySelector('h3');
        const subcategoriesContainer = document.getElementById('subcategoriesContainer');
        const subcategoriesSection = document.getElementById('subcategoriesSection');

        form.reset();
        modal.querySelectorAll('.icon-option, .color-option').forEach(btn => {
            btn.classList.remove(
                'bg-blue-100', 'border-blue-500', 'dark:bg-blue-900/50', 'dark:border-blue-400',
                'ring-2', 'ring-offset-2', 'ring-blue-500'
            );
        });

        const budgetSection = document.getElementById('categoryBudgetSection');
        const budgetAmountInput = document.getElementById('categoryBudgetAmount');
        const budgetPeriodSelect = document.getElementById('categoryBudgetPeriod');
        const budgets = this.getCategoryBudgets();

        subcategoriesContainer.innerHTML = '';

        if (category) {
            title.textContent = category.custom ? 'Editar Categoría' : 'Editar grupo / partidas';
            document.getElementById('categoryType').value = category.type;
            document.getElementById('categoryType').disabled = !category.custom;
            document.getElementById('categoryName').value = category.name;
            document.getElementById('categoryIcon').value = category.icon;
            document.getElementById('categoryColor').value = category.color;

            const iconBtn = modal.querySelector(`.icon-option[data-icon="${category.icon}"]`);
            if (iconBtn) iconBtn.classList.add('bg-blue-100', 'border-blue-500', 'dark:bg-blue-900/50', 'dark:border-blue-400');

            const colorBtn = modal.querySelector(`.color-option[data-color="${category.color}"]`);
            if (colorBtn) colorBtn.classList.add('ring-2', 'ring-offset-2', 'ring-blue-500');

            const isExpense = category.type === 'expense';
            subcategoriesSection?.classList.toggle('hidden', !isExpense);
            budgetSection?.classList.toggle('hidden', !isExpense);
            const catBudget = isExpense ? budgets[String(category.id)] : null;
            if (budgetAmountInput) budgetAmountInput.value = catBudget ? String(catBudget.amount) : '';
            if (budgetPeriodSelect) budgetPeriodSelect.value = catBudget?.period || 'monthly';

            if (isExpense && category.subcategories?.length) {
                category.subcategories.forEach(sub => {
                    const usageCount = this.getSubcategoryUsageCount(category.id, sub.id);
                    this.addSubcategoryField(sub, usageCount, budgets[String(sub.id)] || null);
                });
            }

            form.dataset.editId = category.id;
            form.dataset.isCustom = category.custom ? '1' : '0';
        } else {
            title.textContent = 'Nueva Categoría';
            delete form.dataset.editId;
            delete form.dataset.isCustom;
            document.getElementById('categoryType').disabled = false;

            const currentTab = this.activeCategoryTab || 'expenses';
            const categoryType = currentTab === 'expenses' ? 'expense' : 'income';
            document.getElementById('categoryType').value = categoryType;
            const isExpense = categoryType === 'expense';
            subcategoriesSection?.classList.toggle('hidden', !isExpense);
            budgetSection?.classList.toggle('hidden', !isExpense);
            if (budgetAmountInput) budgetAmountInput.value = '';
            if (budgetPeriodSelect) budgetPeriodSelect.value = 'monthly';

            modal.querySelector('.icon-option')?.click();
            modal.querySelector('.color-option')?.click();
        }

        modal.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // Ocultar modal de categoría
    hideCategoryModal() {
        document.getElementById('categoryModal').classList.add('hidden');
        const form = document.getElementById('categoryForm');
        delete form.dataset.editId;
        delete form.dataset.isCustom;
        const typeEl = document.getElementById('categoryType');
        if (typeEl) typeEl.disabled = false;
    }

    // Mostrar modal de cuenta
    showAccountModal(account = null) {
        const modal = document.getElementById('accountModal');
        const form = document.getElementById('accountForm');
        const title = document.getElementById('accountModalTitle');
        
        form.reset();
        document.querySelectorAll('.account-color-option').forEach(btn => {
            btn.classList.remove('ring-2', 'ring-offset-2', 'ring-blue-500');
        });
        
        if (account) {
            title.textContent = 'Editar Cuenta';
            document.getElementById('accountName').value = account.name;
            document.getElementById('accountType').value = account.type;
            document.getElementById('accountBalance').value = account.initialBalance;
            document.getElementById('accountBank').value = account.bank || '';
            document.getElementById('accountNumber').value = account.accountNumber || '';
            document.getElementById('accountColor').value = account.color || '#3b82f6';
            document.getElementById('accountDescription').value = account.description || '';
            const joint = document.getElementById('accountIsJoint');
            const ownPct = document.getElementById('accountOwnershipPercent');
            if (joint) joint.checked = !!account.isJoint;
            if (ownPct) ownPct.value = String(account.ownershipPercent ?? 50);
            this.toggleJointAccountFields();
            
            // Seleccionar color
            const colorBtn = document.querySelector(`.account-color-option[data-color="${account.color}"]`);
            if (colorBtn) colorBtn.classList.add('ring-2', 'ring-offset-2', 'ring-blue-500');
            
            form.dataset.editId = account.id;
        } else {
            title.textContent = 'Nueva Cuenta';
            delete form.dataset.editId;
            const joint = document.getElementById('accountIsJoint');
            const ownPct = document.getElementById('accountOwnershipPercent');
            if (joint) joint.checked = false;
            if (ownPct) ownPct.value = '50';
            this.toggleJointAccountFields();
            document.querySelector('.account-color-option').click();
        }
        
        modal.classList.remove('hidden');
    }

    // Ocultar modal de cuenta
    hideAccountModal() {
        document.getElementById('accountModal').classList.add('hidden');
        delete document.getElementById('accountForm').dataset.editId;
    }

    // Guardar cuenta
    async handleAccountSubmit(e) {
        try {
            const editId = e.target.dataset.editId;
            const accountData = {
                name: document.getElementById('accountName').value.trim(),
                type: document.getElementById('accountType').value,
                initialBalance: parseFloat(document.getElementById('accountBalance').value) || 0,
                bank: document.getElementById('accountBank').value.trim(),
                accountNumber: document.getElementById('accountNumber').value.trim(),
                color: document.getElementById('accountColor').value,
                description: document.getElementById('accountDescription').value.trim(),
                isJoint: !!document.getElementById('accountIsJoint')?.checked,
                ownershipPercent: parseFloat(document.getElementById('accountOwnershipPercent')?.value) || 50
            };

            const errors = this.accountsManager.validateAccountData(accountData);
            if (errors.length > 0) {
                this.showToast(errors.join(', '), 'error');
                return;
            }

            if (editId) {
                if (!accountData.isJoint) accountData.ownershipPercent = 100;
                await this.accountsManager.updateAccount(this.db, editId, accountData);
                this.showToast('Cuenta actualizada correctamente', 'success');
            } else {
                await this.accountsManager.createAccount(this.db, accountData);
                this.showToast('Cuenta creada correctamente', 'success');
            }

            this.hideAccountModal();
            this.state.accounts = await this.accountsManager.getAccounts(this.db);
            await this.updateAccountSelectors();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
        } catch (error) {
            console.error('Error al guardar cuenta:', error);
            this.showToast('Error al guardar cuenta: ' + error.message, 'error');
        }
    }

    // Editar cuenta
    async editAccount(accountId) {
        try {
            const account = await this.accountsManager.getAccount(this.db, accountId);
            if (account) {
                this.showAccountModal(account);
            } else {
                this.showToast('Cuenta no encontrada', 'error');
            }
        } catch (error) {
            console.error('Error cargando cuenta para editar:', error);
            this.showToast('Error al editar cuenta', 'error');
        }
    }

    // Confirmación in-app (sustituye confirm del navegador)
    showConfirm({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', danger = false } = {}) {
        return new Promise((resolve) => {
            const modal = document.getElementById('confirmModal');
            const titleEl = document.getElementById('confirmTitle');
            const msgEl = document.getElementById('confirmMessage');
            const okBtn = document.getElementById('confirmOkBtn');
            const cancelBtn = document.getElementById('confirmCancelBtn');
            if (!modal || !okBtn || !cancelBtn) {
                resolve(false);
                return;
            }

            titleEl.textContent = title;
            msgEl.textContent = message;
            okBtn.textContent = confirmLabel;
            okBtn.className = danger
                ? 'flex-1 bg-red-600 text-white py-2.5 px-4 rounded-lg hover:bg-red-700 transition-colors'
                : 'flex-1 bg-primary text-white py-2.5 px-4 rounded-lg hover:bg-blue-700 transition-colors';

            const cleanup = (result) => {
                modal.classList.add('hidden');
                okBtn.removeEventListener('click', onOk);
                cancelBtn.removeEventListener('click', onCancel);
                modal.removeEventListener('click', onBackdrop);
                resolve(result);
            };
            const onOk = () => cleanup(true);
            const onCancel = () => cleanup(false);
            const onBackdrop = (e) => { if (e.target === modal) cleanup(false); };

            okBtn.addEventListener('click', onOk);
            cancelBtn.addEventListener('click', onCancel);
            modal.addEventListener('click', onBackdrop);
            modal.classList.remove('hidden');
        });
    }

    // Eliminar cuenta
    async deleteAccount(accountId) {
        try {
            const activeAccounts = await this.accountsManager.getAccounts(this.db);
            if (activeAccounts.length <= 1) {
                this.showToast('Debe haber al menos una cuenta activa', 'warning');
                return;
            }

            const txs = await this.accountsManager.getAccountTransactions(
                this.db,
                this.accountsManager.normalizeAccountId(accountId)
            );
            if (txs.length > 0) {
                const ok = await this.showConfirm({
                    title: 'Desactivar cuenta',
                    message: `Esta cuenta tiene ${txs.length} movimiento(s).\n\nSe desactivará (se oculta y conserva el historial).`,
                    confirmLabel: 'Desactivar',
                    danger: true
                });
                if (!ok) return;

                await this.accountsManager.deactivateAccount(this.db, accountId);
                this.showToast('Cuenta desactivada', 'success');
            } else {
                const ok = await this.showConfirm({
                    title: 'Eliminar cuenta',
                    message: '¿Eliminar esta cuenta? Esta acción no se puede deshacer.',
                    confirmLabel: 'Eliminar',
                    danger: true
                });
                if (!ok) return;
                await this.accountsManager.deleteAccount(this.db, accountId);
                this.showToast('Cuenta eliminada', 'success');
            }

            this.state.accounts = await this.accountsManager.getAccounts(this.db);
            await this.updateAccountSelectors();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
        } catch (error) {
            console.error('Error al eliminar cuenta:', error);
            this.showToast('Error al eliminar cuenta: ' + error.message, 'error');
        }
    }

    async reactivateAccount(accountId) {
        try {
            await this.accountsManager.reactivateAccount(this.db, accountId);
            this.state.accounts = await this.accountsManager.getAccounts(this.db);
            const allAccounts = await this.accountsManager.getAccounts(this.db, { includeInactive: true });
            if (!allAccounts.some((a) => a.isActive === false)) {
                this.accountsFilter = 'active';
            }
            await this.updateAccountSelectors();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
            this.showToast('Cuenta reactivada correctamente', 'success');
        } catch (error) {
            console.error('Error al reactivar cuenta:', error);
            this.showToast('Error al reactivar cuenta: ' + error.message, 'error');
        }
    }

    async setAccountsFilter(filter = 'active') {
        this.accountsFilter = filter === 'archived' ? 'archived' : 'active';
        await this.loadAccountsData();
    }

    isAccountCoherenceEnabledSync() {
        const settingRow = (this.state?.settings || []).find(s => s.key === 'accountCoherenceEnabled');
        return settingRow ? (settingRow.value === true || settingRow.value === 'true') : true;
    }

    hasJointAccountSync() {
        return (this.state?.accounts || []).some(a => a && a.isActive !== false && !!a.isJoint);
    }

    shouldHideGastoParejaOptionSync() {
        return this.isAccountCoherenceEnabledSync() && this.hasJointAccountSync();
    }

    syncGastoParejaVisibility() {
        const wrap = document.getElementById('movimientoGastoParejaWrap');
        if (!wrap) return;
        const hide = this.shouldHideGastoParejaOptionSync();
        wrap.classList.toggle('hidden', hide);
        if (hide) {
            const select = document.getElementById('movimientoCuenta');
            const accountId = select?.value;
            const account = accountId ? (this.state.accounts || []).find(a => String(a.id) === String(accountId)) : null;
            const gastoPareja = document.getElementById('movimientoGastoPareja');
            const pctWrap = document.getElementById('movimientoParejaPctWrap');
            const pctInput = document.getElementById('movimientoParejaPct');
            const isJoint = !!account?.isJoint;
            if (gastoPareja) gastoPareja.checked = isJoint;
            if (pctWrap) pctWrap.classList.toggle('hidden', !isJoint);
            if (pctInput && isJoint) {
                pctInput.value = this.getAccountOwnershipPercent(account);
            }
        }
    }

    // Actualizar selectores de cuentas
    async updateAccountSelectors(options = {}) {
        try {
            const { forceDefaultForType = null } = options || {};
            const balances = await this.accountsManager.calculateCurrentBalances(this.db);
            this._accountBalancesCache = balances || {};
            const accounts = await this.accountsManager.getAccounts(this.db);
            this.state.accounts = accounts;
            const coherenceEnabled = await this.accountsManager.isAccountCoherenceEnabled(this.db);
            const rules = this.getDefaultAccountRules();
            const hasAccount = (id) => id != null && id !== '' && accounts.some(a => String(a.id) === String(id));
            const activeType = forceDefaultForType
                || document.querySelector('input[name="tipoMovimiento"]:checked')?.value
                || 'gasto';

            const hintText = coherenceEnabled ? 'Seleccionar cuenta...' : 'Sin cuenta específica (opcional)...';
            const defaultOption = `<option value="">${hintText}</option>`;
            const optionsHtml = defaultOption +
                accounts.map(acc => {
                    const bal = balances[acc.id]?.currentBalance ?? acc.initialBalance;
                    const joint = acc.isJoint ? ' (conjunta)' : '';
                    return `<option value="${acc.id}">${this.escapeHtml(acc.name)}${joint} (${this.formatCurrency(bal)})</option>`;
                }).join('');

            const select = document.getElementById('movimientoCuenta');
            const hintEl = document.getElementById('movimientoCuentaHint');
            if (hintEl) {
                hintEl.textContent = coherenceEnabled
                    ? 'Coherencia activa: asocia una cuenta para conciliar el saldo real.'
                    : 'Coherencia desactivada: puedes registrar gastos sin cuenta; el cierre usará el saldo global contable.';
            }

            if (select) {
                const currentVal = select.value;
                select.innerHTML = optionsHtml;
                const typeRuleId = activeType === 'ingreso' ? rules.incomeAccountId : rules.expenseAccountId;
                const preferredFromRule = hasAccount(typeRuleId) ? String(typeRuleId) : '';
                const preferredLast = hasAccount(this.lastUsedAccountId) ? String(this.lastUsedAccountId) : '';
                const fallbackAcc = coherenceEnabled && accounts[0] ? String(accounts[0].id) : '';

                if (forceDefaultForType && this.editingTransactionId == null && activeType !== 'transferencia') {
                    select.value = preferredFromRule || preferredLast || fallbackAcc;
                } else if (currentVal && hasAccount(currentVal)) {
                    select.value = currentVal;
                } else {
                    select.value = preferredFromRule || preferredLast || fallbackAcc;
                }
                this.syncGastoParejaWithAccount();
            }

            this.syncGastoParejaVisibility();

            const origen = document.getElementById('movimientoCuentaOrigen');
            const destino = document.getElementById('movimientoCuentaDestino');
            if (origen) {
                const prevOrigen = origen.value;
                origen.innerHTML = optionsHtml.replace(hintText, 'Origen...');
                if (forceDefaultForType === 'transferencia' && this.editingTransactionId == null) {
                    if (hasAccount(rules.transferOriginId)) {
                        origen.value = String(rules.transferOriginId);
                    } else if (hasAccount(this.lastUsedAccountId)) {
                        origen.value = String(this.lastUsedAccountId);
                    } else if (accounts[0]) {
                        origen.value = String(accounts[0].id);
                    }
                } else if (hasAccount(prevOrigen)) {
                    origen.value = prevOrigen;
                } else if (hasAccount(rules.transferOriginId)) {
                    origen.value = String(rules.transferOriginId);
                } else if (hasAccount(this.lastUsedAccountId)) {
                    origen.value = String(this.lastUsedAccountId);
                } else if (accounts[0]) {
                    origen.value = String(accounts[0].id);
                }
            }
            if (destino) {
                const prevDestino = destino.value;
                destino.innerHTML = optionsHtml.replace(hintText, 'Destino...');
                const joint = accounts.find(a => a.isJoint);
                const fallback = accounts.find(a => String(a.id) !== String(origen?.value)) || accounts[1] || accounts[0];
                const defaultDest = (hasAccount(rules.transferDestId) && String(rules.transferDestId) !== String(origen?.value))
                    ? String(rules.transferDestId)
                    : (joint && String(joint.id) !== String(origen?.value)
                        ? String(joint.id)
                        : (fallback ? String(fallback.id) : ''));

                if (forceDefaultForType === 'transferencia' && this.editingTransactionId == null) {
                    destino.value = defaultDest;
                } else if (hasAccount(prevDestino) && String(prevDestino) !== String(origen?.value)) {
                    destino.value = prevDestino;
                } else {
                    destino.value = defaultDest;
                }
            }

            this.updateTransferHint();
            this.updateMovementBalancePreview();
        } catch (error) {
            console.error('Error actualizando selector de cuentas:', error);
        }
    }

    syncGastoParejaWithAccount() {
        this.syncGastoParejaVisibility();
        if (this.editingTransactionId != null && !this.shouldHideGastoParejaOptionSync()) return;
        const select = document.getElementById('movimientoCuenta');
        const accountId = select?.value;
        const account = accountId ? (this.state.accounts || []).find(a => String(a.id) === String(accountId)) : null;
        const gastoPareja = document.getElementById('movimientoGastoPareja');
        const wrap = document.getElementById('movimientoParejaPctWrap');
        const pctInput = document.getElementById('movimientoParejaPct');
        if (account?.isJoint) {
            if (gastoPareja) gastoPareja.checked = true;
            if (wrap) wrap.classList.remove('hidden');
            if (pctInput) {
                pctInput.value = account.ownershipPercent || this.getPartnerSharePercent();
            }
        } else if (this.shouldHideGastoParejaOptionSync()) {
            if (gastoPareja) gastoPareja.checked = false;
            if (wrap) wrap.classList.add('hidden');
        }
    }

    // Manejar envío de formulario de categoría
    async handleCategorySubmit(e) {
        e.preventDefault();

        try {
            const form = e.target;
            const editId = form.dataset.editId || null;
            const type = document.getElementById('categoryType').value;
            const name = document.getElementById('categoryName').value.trim();

            const duplicate = (this.state.categories || []).some(c =>
                c.type === type
                && c.id !== editId
                && (c.name || '').trim().toLowerCase() === name.toLowerCase()
            );
            if (duplicate) {
                this.showToast(`Ya existe una categoría de ${type === 'expense' ? 'gasto' : 'ingreso'} llamada "${name}"`, 'warning');
                return;
            }

            const formData = {
                type,
                name,
                icon: document.getElementById('categoryIcon').value,
                color: document.getElementById('categoryColor').value
            };

            let subBudgetUpdates = [];
            if (formData.type === 'expense') {
                const subRes = this.getSubcategoriesWithBudgetsFromForm();
                formData.subcategories = subRes.subcategories;
                subBudgetUpdates = subRes.budgetUpdates;
            }

            const errors = this.categoriesManager.validateCategoryData(formData);
            if (errors.length > 0) {
                this.showToast(errors.join(', '), 'error');
                return;
            }

            let savedCategory = null;
            if (editId) {
                document.getElementById('categoryType').disabled = false;
                savedCategory = await this.categoriesManager.updateCategory(this.db, editId, formData);
                this.showToast('Categoría actualizada correctamente', 'success');
            } else {
                savedCategory = await this.categoriesManager.addCustomCategory(this.db, formData);
                this.showToast('Categoría creada correctamente', 'success');
            }

            if (formData.type === 'expense' && savedCategory?.id) {
                const budgets = this.getCategoryBudgets();
                const groupAmt = parseFloat(document.getElementById('categoryBudgetAmount')?.value);
                const groupPeriod = document.getElementById('categoryBudgetPeriod')?.value === 'annual' ? 'annual' : 'monthly';
                if (Number.isFinite(groupAmt) && groupAmt > 0) {
                    budgets[String(savedCategory.id)] = { amount: Math.round(groupAmt * 100) / 100, period: groupPeriod };
                } else {
                    delete budgets[String(savedCategory.id)];
                }

                subBudgetUpdates.forEach(({ id, amount, period }) => {
                    if (Number.isFinite(amount) && amount > 0) {
                        budgets[String(id)] = { amount: Math.round(amount * 100) / 100, period: period === 'annual' ? 'annual' : 'monthly' };
                    } else {
                        delete budgets[String(id)];
                    }
                });
                await this.saveCategoryBudgets(budgets);
            }

            this.hideCategoryModal();
            await this.refreshAllCategoryData();
            this.notifyDriveDataChanged();

        } catch (error) {
            console.error('Error guardando categoría:', error);
            this.showToast(error.message || 'Error al guardar categoría', 'error');
        }
    }

    // Editar categoría
    async editCategory(categoryId) {
        try {
            const category = await this.categoriesManager.getCategoryById(this.db, categoryId);
            if (category) {
                this.showCategoryModal(category);
            }
        } catch (error) {
            console.error('Error editando categoría:', error);
            this.showToast('Error al editar categoría', 'error');
        }
    }

    // Eliminar categoría (con modal de reasignación si está en uso)
    async deleteCategory(categoryId) {
        try {
            const category = await this.categoriesManager.getCategoryById(this.db, categoryId);
            if (!category) {
                this.showToast('Categoría no encontrada', 'error');
                return;
            }

            const usageCount = this.getCategoryUsageCount(categoryId);
            if (usageCount > 0) {
                const sameTypeTargets = (this.state.categories || []).filter(c =>
                    c.type === category.type && c.id !== categoryId && !c.isSubcategory
                );
                if (sameTypeTargets.length === 0) {
                    this.showToast('Crea otra categoría del mismo tipo antes de eliminar esta', 'warning');
                    return;
                }
                this.openCategoryReassignModal(category, usageCount, sameTypeTargets);
                return;
            }

            const ok = await this.showConfirm({
                title: 'Eliminar categoría',
                message: `¿Eliminar «${category.name}»? Esta acción no se puede deshacer.`,
                confirmLabel: 'Eliminar',
                danger: true
            });
            if (!ok) return;

            await this.categoriesManager.deleteCategory(this.db, categoryId);
            await this.cleanupCategoryBudgets([categoryId, ...(category.subcategories || []).map(s => s.id)]);
            this.showToast('Categoría eliminada', 'success');
            await this.refreshAllCategoryData();
            this.notifyDriveDataChanged();

        } catch (error) {
            console.error('Error eliminando categoría:', error);
            this.showToast('Error al eliminar categoría: ' + error.message, 'error');
        }
    }

    async restoreMissingSystemCategories() {
        try {
            const missing = await this.categoriesManager.getMissingSystemCategories(this.db);
            if (missing.totalMissing === 0) {
                this.showToast('Todas las categorías del sistema ya están disponibles', 'info');
                return;
            }
            const names = [
                ...missing.missingCategories.map(item => `${item.category.name} (${item.type === 'income' ? 'Ingreso' : 'Gasto'})`),
                ...missing.missingSubcategories.map(item => `${item.parentName} › ${item.subcategory.name}`)
            ];
            const ok = await this.showConfirm({
                title: 'Restaurar categorías del sistema',
                message: `Se recuperarán las siguientes categorías eliminadas sin afectar a tus categorías personalizadas:\n\n• ${names.join('\n• ')}`,
                confirmLabel: 'Restaurar'
            });
            if (!ok) return;

            const result = await this.categoriesManager.restoreMissingSystemCategories(this.db);
            await this.refreshAllCategoryData();
            this.notifyDriveDataChanged();
            this.showToast(`Restauradas ${result.totalRestored} ${result.totalRestored === 1 ? 'categoría del sistema' : 'categorías del sistema'}`, 'success');
        } catch (error) {
            console.error('Error restaurando categorías del sistema:', error);
            this.showToast('No se pudieron restaurar las categorías del sistema', 'error');
        }
    }

    openCategoryReassignModal(category, usageCount, targetCategories) {
        const modal = document.getElementById('reassignCategoryModal');
        const titleEl = document.getElementById('reassignCategoryTitle');
        const descEl = document.getElementById('reassignCategoryDesc');
        const targetCatSelect = document.getElementById('reassignTargetCategory');
        if (!modal || !targetCatSelect) return;

        this._reassignContext = { category, targetCategories };
        if (titleEl) titleEl.textContent = `Eliminar «${category.name}»`;
        if (descEl) {
            descEl.textContent = `Hay ${usageCount} ${usageCount === 1 ? 'movimiento' : 'movimientos'} asociados. Elige a qué categoría moverlos antes de eliminar.`;
        }

        targetCatSelect.innerHTML = targetCategories.map(c =>
            `<option value="${this.escapeHtml(c.id)}">${this.escapeHtml(c.name)}</option>`
        ).join('');
        this.updateReassignSubcategories();

        modal.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    updateReassignSubcategories() {
        const ctx = this._reassignContext;
        const targetCatId = document.getElementById('reassignTargetCategory')?.value;
        const subWrap = document.getElementById('reassignTargetSubcategoryWrap');
        const subSelect = document.getElementById('reassignTargetSubcategory');
        if (!ctx || !subWrap || !subSelect) return;

        const targetCat = ctx.targetCategories.find(c => c.id === targetCatId);
        if (ctx.category.type === 'expense' && targetCat) {
            const subs = targetCat.subcategories || [];
            subSelect.innerHTML = subs.length
                ? subs.map(s => `<option value="${this.escapeHtml(s.id)}">${this.escapeHtml(s.name)}</option>`).join('')
                : '<option value="">(Sin partida)</option>';
            subWrap.classList.remove('hidden');
        } else {
            subSelect.innerHTML = '';
            subWrap.classList.add('hidden');
        }
    }

    hideCategoryReassignModal() {
        document.getElementById('reassignCategoryModal')?.classList.add('hidden');
        this._reassignContext = null;
    }

    async confirmCategoryReassign() {
        const ctx = this._reassignContext;
        if (!ctx) return;
        const targetCatId = document.getElementById('reassignTargetCategory')?.value;
        const targetSubId = document.getElementById('reassignTargetSubcategory')?.value || null;
        if (!targetCatId) {
            this.showToast('Selecciona una categoría destino', 'warning');
            return;
        }

        try {
            const sourceId = ctx.category.id;
            const sourceSubIds = new Set((ctx.category.subcategories || []).map(s => s.id));
            let moved = 0;

            for (let i = 0; i < this.state.transactions.length; i++) {
                const t = this.state.transactions[i];
                if (t.isTransfer || t.isClosingAdjustment) continue;
                const matches = t.category === sourceId || t.subcategory === sourceId || sourceSubIds.has(t.subcategory);
                if (!matches) continue;

                const updated = {
                    ...t,
                    category: targetCatId,
                    subcategory: ctx.category.type === 'expense' ? targetSubId : undefined
                };
                if (ctx.category.type !== 'expense') delete updated.subcategory;
                await this.db.update('transactions', updated);
                this.state.transactions[i] = updated;
                moved++;
            }

            await this.categoriesManager.deleteCategory(this.db, sourceId);
            await this.cleanupCategoryBudgets([sourceId, ...sourceSubIds]);
            this.hideCategoryReassignModal();
            await this.refreshAllCategoryData();
            this.notifyDriveDataChanged();
            this.showToast(`${moved} ${moved === 1 ? 'movimiento movido' : 'movimientos movidos'} y categoría eliminada`, 'success');
        } catch (error) {
            console.error('Error reasignando categoría:', error);
            this.showToast('Error al reasignar: ' + error.message, 'error');
        }
    }

    // Obtener estadísticas de uso de categoría
    getCategoryUsageStats(categoryId) {
        const categoryTransactions = this.state.transactions.filter(t => t.category === categoryId);

        const stats = {
            totalTransactions: categoryTransactions.length,
            totalAmount: 0,
            incomeCount: 0,
            expenseCount: 0,
            recentTransactions: [],
            monthlyUsage: {}
        };

        categoryTransactions.forEach(transaction => {
            const amount = parseFloat(transaction.amount);
            stats.totalAmount += Math.abs(amount);

            if (transaction.type === 'income') {
                stats.incomeCount++;
            } else {
                stats.expenseCount++;
            }

            const { year: txYear, monthIndex: txMonth, day: txDay } = this.getLocalDateParts(transaction.date);
            const localTxDate = Number.isFinite(txYear) ? new Date(txYear, txMonth, txDay) : new Date(transaction.date);
            const month = localTxDate.toLocaleDateString('es-ES', { year: 'numeric', month: 'short' });
            stats.monthlyUsage[month] = (stats.monthlyUsage[month] || 0) + 1;

            if (stats.recentTransactions.length < 5) {
                stats.recentTransactions.push(transaction);
            }
        });

        return stats;
    }

    // Construir mensaje de confirmación de eliminación
    buildDeleteConfirmationMessage(category, usageStats) {
        let message = `⚠️ ADVERTENCIA: La categoría "${category.name}" está siendo utilizada.\n\n`;
        message += `Estadísticas de uso:\n`;
        message += `• Total de transacciones: ${usageStats.totalTransactions}\n`;
        message += `• Importe total: ${this.formatCurrency(usageStats.totalAmount)}\n`;
        message += `• Ingresos: ${usageStats.incomeCount}\n`;
        message += `• Gastos: ${usageStats.expenseCount}\n`;

        if (usageStats.recentTransactions.length > 0) {
            message += `\nTransacciones recientes:\n`;
            usageStats.recentTransactions.slice(0, 3).forEach((t, index) => {
                const date = this.formatDate(t.date);
                const type = t.type === 'income' ? 'Ingreso' : 'Gasto';
                message += `${index + 1}. ${date} - ${type}: ${this.formatCurrency(Math.abs(t.amount))}\n`;
            });
        }

        message += `\n¿Estás seguro de que quieres eliminar esta categoría? `;
        message += `Las transacciones existentes perderán la referencia a esta categoría y se mostrarán como "Sin categoría". `;
        message += `Esta acción no se puede deshacer.`;

        return message;
    }

    getCategoryUsageCount(categoryId) {
        const cat = this.state.categories.find(c => c.id === categoryId);
        const subIds = (cat?.subcategories || []).map(s => s.id);
        return this.state.transactions.filter(t =>
            t.category === categoryId
            || t.subcategory === categoryId
            || subIds.includes(t.subcategory)
        ).length;
    }

    getSubcategoryUsageCount(categoryId, subcategoryId) {
        if (!subcategoryId || String(subcategoryId).startsWith('new_')) return 0;
        return this.state.transactions.filter(t =>
            t.type === 'expense'
            && (!categoryId || t.category === categoryId)
            && t.subcategory === subcategoryId
        ).length;
    }

    // Verificar si categoría está en uso (grupo o cualquiera de sus partidas)
    isCategoryInUse(categoryId) {
        return this.getCategoryUsageCount(categoryId) > 0;
    }

    // Refrescar todos los datos relacionados con categorías
    async refreshAllCategoryData() {
        try {
            this.state.categories = await this.db.getCategories();

            if (this.currentView === 'categorias') {
                await this.loadCategoriasView();
            }

            await this.updateCategorySelectors();
            await this.fillNominasCategorySelect();

            const movimientoCategoriaSelect = document.getElementById('movimientoCategoria');
            if (movimientoCategoriaSelect && movimientoCategoriaSelect.value) {
                await this.updateSubcategorySelector('movimientoSubcategoria', movimientoCategoriaSelect.value, 'expense');
            } else {
                this.renderRegistroPartidaPicker();
            }

            await this.refreshCurrentView();

        } catch (error) {
            console.error('Error refrescando datos de categorías:', error);
        }
    }

    // Añadir campo de subcategoría (con presupuesto opcional)
    addSubcategoryField(subcategory = null, usageCount = 0, budgetEntry = null) {
        const container = document.getElementById('subcategoriesContainer');
        if (!container) return;
        const subcategoryId = subcategory ? subcategory.id : `new_${Date.now()}_${++this._subRowCounter}`;

        const row = document.createElement('div');
        row.className = 'flex flex-wrap sm:flex-nowrap items-center gap-2';
        row.dataset.subcategoryId = subcategoryId;

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'flex-1 min-w-[140px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500';
        input.placeholder = 'Nombre de partida';
        input.value = subcategory ? subcategory.name : '';

        row.appendChild(input);

        const budgetInput = document.createElement('input');
        budgetInput.type = 'number';
        budgetInput.min = '0';
        budgetInput.step = '0.01';
        budgetInput.dataset.subBudgetAmount = '1';
        budgetInput.className = 'w-24 px-2.5 py-2 text-xs font-mono tabular-nums text-right border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shrink-0';
        budgetInput.placeholder = 'Ppto €';
        budgetInput.title = 'Presupuesto opcional en €';
        budgetInput.value = budgetEntry?.amount > 0 ? String(budgetEntry.amount) : '';
        row.appendChild(budgetInput);

        const periodSelect = document.createElement('select');
        periodSelect.dataset.subBudgetPeriod = '1';
        periodSelect.className = 'px-2 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shrink-0';
        periodSelect.title = 'Periodo del presupuesto';
        periodSelect.innerHTML = '<option value="monthly">Mes</option><option value="annual">Año</option>';
        periodSelect.value = budgetEntry?.period === 'annual' ? 'annual' : 'monthly';
        row.appendChild(periodSelect);

        if (usageCount > 0) {
            const countBadge = document.createElement('span');
            countBadge.className = 'text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0 px-1';
            countBadge.textContent = `${usageCount} mov.`;
            countBadge.title = 'Movimientos asociados a esta partida';
            row.appendChild(countBadge);
        }

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors shrink-0';
        delBtn.title = 'Eliminar partida';
        delBtn.innerHTML = '<i data-lucide="x" class="w-4 h-4"></i>';
        delBtn.addEventListener('click', () => this.removeSubcategoryField(subcategoryId));
        row.appendChild(delBtn);

        container.appendChild(row);
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // Eliminar campo de subcategoría (con confirmación si tiene movimientos)
    async removeSubcategoryField(subcategoryId) {
        const container = document.getElementById('subcategoriesContainer');
        const field = container?.querySelector(`[data-subcategory-id="${CSS.escape(String(subcategoryId))}"]`);
        if (!field) return;

        const editId = document.getElementById('categoryForm')?.dataset.editId;
        const usageCount = this.getSubcategoryUsageCount(editId, subcategoryId);
        if (usageCount > 0) {
            const name = field.querySelector('input')?.value.trim() || subcategoryId;
            const ok = await this.showConfirm({
                title: 'Partida con movimientos',
                message: `La partida «${name}» tiene ${usageCount} ${usageCount === 1 ? 'movimiento' : 'movimientos'}.\n\nSi la quitas, esos movimientos conservarán su grupo y aparecerán como «Sin partida» en las tablas.`,
                confirmLabel: 'Quitar partida',
                danger: true
            });
            if (!ok) return;
        }
        field.remove();
    }

    getSubcategoriesWithBudgetsFromForm() {
        const container = document.getElementById('subcategoriesContainer');
        const rows = container.querySelectorAll('[data-subcategory-id]');
        const subcategories = [];
        const budgetUpdates = [];
        const parentPrefix = document.getElementById('categoryForm')?.dataset.editId || 'custom';
        const usedIds = new Set();

        rows.forEach(row => {
            const input = row.querySelector('input[type="text"]');
            const name = input?.value.trim();
            if (!name) return;

            const existingId = row.dataset.subcategoryId;
            const isNew = !existingId || existingId.startsWith('new_');
            const id = isNew
                ? this.categoriesManager.ensureUniqueSubcategoryId(name, parentPrefix, usedIds)
                : existingId;
            usedIds.add(id);

            subcategories.push({
                id,
                name,
                icon: 'tag'
            });

            const amount = parseFloat(row.querySelector('[data-sub-budget-amount]')?.value);
            const period = row.querySelector('[data-sub-budget-period]')?.value === 'annual' ? 'annual' : 'monthly';
            budgetUpdates.push({ id, amount, period });
        });

        return { subcategories, budgetUpdates };
    }

    // Obtener subcategorías del formulario (conserva IDs existentes y evita colisiones)
    getSubcategoriesFromForm() {
        return this.getSubcategoriesWithBudgetsFromForm().subcategories;
    }

    cancelEditMovement() {
        this.editingTransactionId = null;
        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value || 'gasto';
        this.toggleMovementFields(tipo);
    }

    resetMovementForm({ keepTipo = 'gasto' } = {}) {
        const form = document.getElementById('movimientoForm');
        if (!form) return;

        this.editingTransactionId = null;

        const amount = document.getElementById('movimientoImporte');
        const obs = document.getElementById('movimientoObservaciones');
        const cat = document.getElementById('movimientoCategoria');
        const sub = document.getElementById('movimientoSubcategoria');
        const catSearch = document.getElementById('registroCatSearch');
        const recur = document.getElementById('movimientoRecurrente');
        const freq = document.getElementById('movimientoFrecuencia');
        const count = document.getElementById('movimientoRecurrencias');

        if (amount) amount.value = '';
        if (obs) obs.value = '';
        if (cat) cat.value = '';
        if (sub) sub.innerHTML = '<option value="">Seleccionar...</option>';
        if (catSearch) catSearch.value = '';
        if (recur) recur.checked = false;
        if (freq) freq.value = 'monthly';
        if (count) count.value = '12';
        this.toggleRecurrenceFields();

        const peajeCustomOrigen = document.getElementById('peajeCustomOrigen');
        const peajeCustomDestino = document.getElementById('peajeCustomDestino');
        const peajeCustomPrecio = document.getElementById('peajeCustomPrecio');
        if (peajeCustomOrigen) peajeCustomOrigen.value = '';
        if (peajeCustomDestino) peajeCustomDestino.value = '';
        if (peajeCustomPrecio) peajeCustomPrecio.value = '';
        this._selectedCustomTollRouteId = null;

        const gastoPareja = document.getElementById('movimientoGastoPareja');
        const parejaPct = document.getElementById('movimientoParejaPct');
        const parejaWrap = document.getElementById('movimientoParejaPctWrap');
        if (gastoPareja) gastoPareja.checked = false;
        if (parejaPct) parejaPct.value = this.getPartnerSharePercent();
        if (parejaWrap) parejaWrap.classList.add('hidden');

        const today = this.db.toLocalDateStr(new Date());
        const fecha = document.getElementById('movimientoFecha');
        if (fecha) fecha.value = today;

        const radio = document.querySelector(`input[name="tipoMovimiento"][value="${keepTipo}"]`);
        if (radio) {
            radio.checked = true;
            this.toggleMovementFields(keepTipo, { skipAccountSync: true });
        }

        this.renderRegistroGroupPicker();
        this.renderRegistroPartidaPicker();
        this.renderRegistroIncomePicker();
        this.updateAccountSelectors({ forceDefaultForType: keepTipo });
        this.syncGastoParejaVisibility();
        amount?.focus();
    }

    toggleRecurrenceFields() {
        const recur = document.getElementById('movimientoRecurrente');
        const fields = document.getElementById('recurrenceFields');
        if (!fields) return;
        const on = !!recur?.checked;
        fields.classList.toggle('hidden', !on);
        if (on) this.updateRecurrenceHint();
    }

    updateRecurrenceHint() {
        const hint = document.getElementById('recurrenceHint');
        if (!hint) return;
        const freq = document.getElementById('movimientoFrecuencia')?.value || 'monthly';
        const count = Math.max(2, parseInt(document.getElementById('movimientoRecurrencias')?.value, 10) || 2);
        const labels = {
            weekly: 'semanales',
            monthly: 'mensuales',
            quarterly: 'trimestrales',
            yearly: 'anuales'
        };
        hint.textContent = `Se crearán ${count} movimientos ${labels[freq] || ''} a partir de la fecha.`;
    }

    generateRecurrenceId() {
        return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }

    addRecurrencePeriod(dateStr, frequency, steps) {
        const parts = this.getLocalDateParts(dateStr);
        const d = Number.isFinite(parts.year)
            ? new Date(parts.year, parts.monthIndex, parts.day)
            : new Date(dateStr);
        switch (frequency) {
            case 'weekly':
                d.setDate(d.getDate() + 7 * steps);
                break;
            case 'quarterly':
                d.setMonth(d.getMonth() + 3 * steps);
                break;
            case 'yearly':
                d.setFullYear(d.getFullYear() + steps);
                break;
            case 'monthly':
            default:
                d.setMonth(d.getMonth() + steps);
                break;
        }
        return this.db.toLocalDateStr(d);
    }

    getRecurrenceConfig(recurring) {
        if (!recurring) {
            return { recurring: false, recurrenceFrequency: null, recurrenceCount: null };
        }
        const frequency = document.getElementById('movimientoFrecuencia')?.value || 'monthly';
        let count = parseInt(document.getElementById('movimientoRecurrencias')?.value, 10);
        if (!count || count < 2) count = 2;
        if (count > 120) count = 120;
        return { recurring: true, recurrenceFrequency: frequency, recurrenceCount: count };
    }

    // Cambiar campos según tipo de movimiento
    toggleMovementFields(type, options = {}) {
        const { skipAccountSync = false } = options || {};
        const camposGasto = document.getElementById('camposGasto');
        const camposIngreso = document.getElementById('camposIngreso');
        const camposTransfer = document.getElementById('camposTransferencia');
        const camposCuentaSimple = document.getElementById('camposCuentaSimple');
        const submitBtn = document.getElementById('movimientoSubmitBtn');
        const radioLabels = document.querySelectorAll('input[name="tipoMovimiento"]');
        const importeLabel = document.getElementById('movimientoImporteLabel');
        const hint = document.getElementById('transferAmountHint');
        const editingBanner = document.getElementById('editingBanner');
        const editingBannerLabel = document.getElementById('editingBannerLabel');
        const editing = !!this.editingTransactionId;

        if (editingBanner) {
            editingBanner.classList.toggle('hidden', !editing);
            if (editingBannerLabel && editing) {
                editingBannerLabel.textContent = type === 'transferencia'
                    ? 'Editando transferencia existente'
                    : 'Editando movimiento existente';
            }
        }

        const activeSegCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveSegCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];

        radioLabels.forEach(radio => {
            const label = radio.closest('label');
            if (!label) return;
            label.classList.remove(...activeSegCls, ...inactiveSegCls, 'border-blue-500', 'bg-blue-50', 'dark:bg-blue-900/30', 'border-gray-200', 'dark:border-gray-600');
            label.classList.add(...(radio.checked ? activeSegCls : inactiveSegCls));
        });

        const isTransfer = type === 'transferencia';
        camposGasto?.classList.toggle('hidden', type !== 'gasto');
        camposIngreso?.classList.toggle('hidden', type !== 'ingreso');
        camposTransfer?.classList.toggle('hidden', !isTransfer);
        camposCuentaSimple?.classList.toggle('hidden', isTransfer);

        if (importeLabel) {
            importeLabel.textContent = isTransfer ? 'Tu importe (€)' : 'Importe (€)';
        }
        if (!isTransfer && hint) {
            hint.classList.add('hidden');
            hint.textContent = '';
        }
        if (!isTransfer) {
            document.getElementById('transferJointFundingWrap')?.classList.add('hidden');
        }

        if (type === 'gasto') {
            submitBtn.className = 'w-full bg-red-600 text-white py-3 px-4 rounded-xl hover:bg-red-700 transition-colors text-base font-semibold mobile-wrap sm-nowrap';
            submitBtn.textContent = editing ? 'Guardar cambios' : 'Añadir Gasto';
            this.syncPeajePanelVisibility();
        } else if (type === 'ingreso') {
            submitBtn.className = 'w-full bg-emerald-600 text-white py-3 px-4 rounded-xl hover:bg-emerald-700 transition-colors text-base font-semibold mobile-wrap sm-nowrap';
            submitBtn.textContent = editing ? 'Guardar cambios' : 'Añadir Ingreso';
        } else {
            submitBtn.className = 'w-full bg-blue-600 text-white py-3 px-4 rounded-xl hover:bg-blue-700 transition-colors text-base font-semibold mobile-wrap sm-nowrap';
            submitBtn.textContent = editing ? 'Guardar cambios' : 'Transferir';
            this.updateTransferHint();
        }

        if (!editing && !skipAccountSync && !this._applyingQuickTemplate) {
            this.updateAccountSelectors({ forceDefaultForType: type });
        }

        this.syncRegistroPickerSelection();
        this.updateMovementBalancePreview();
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    generateTransferId() {
        return `tr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }

    /**
     * Importe del formulario = lo que tú mueves.
     * Destino conjunta + «Con pareja» → entra importe/(tu%).
     * Destino conjunta + «Solo mío» → entra el importe tal cual.
     * Origen conjunta → sale importe/(tu%).
     */
    computeTransferAmounts(fromAcc, toAcc, userAmount, options = {}) {
        const amount = parseFloat(userAmount) || 0;
        const toJoint = !!toAcc?.isJoint;
        const fromJoint = !!fromAcc?.isJoint;
        const toOwn = this.getAccountOwnershipPercent(toAcc) / 100;
        const fromOwn = this.getAccountOwnershipPercent(fromAcc) / 100;
        const jointFunding = options.jointFunding
            || this.transferJointFunding
            || 'mine';

        if (toJoint && toOwn > 0 && toOwn < 1) {
            if (jointFunding === 'shared') {
                const inAmount = amount / toOwn;
                return {
                    outAmount: amount,
                    inAmount,
                    partnerTopUp: inAmount - amount,
                    userAmount: amount,
                    ownershipPercent: this.getAccountOwnershipPercent(toAcc),
                    mode: 'to_joint',
                    jointFunding: 'shared'
                };
            }
            return {
                outAmount: amount,
                inAmount: amount,
                partnerTopUp: 0,
                userAmount: amount,
                ownershipPercent: this.getAccountOwnershipPercent(toAcc),
                mode: 'to_joint_mine',
                jointFunding: 'mine'
            };
        }

        if (fromJoint && !toJoint && fromOwn > 0 && fromOwn < 1) {
            const outAmount = amount / fromOwn;
            return {
                outAmount,
                inAmount: amount,
                partnerTopUp: outAmount - amount,
                userAmount: amount,
                ownershipPercent: this.getAccountOwnershipPercent(fromAcc),
                mode: 'from_joint'
            };
        }

        return {
            outAmount: amount,
            inAmount: amount,
            partnerTopUp: 0,
            userAmount: amount,
            ownershipPercent: 100,
            mode: 'plain'
        };
    }

    updateTransferJointFundingVisibility() {
        const wrap = document.getElementById('transferJointFundingWrap');
        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value;
        if (!wrap) return;

        if (tipo !== 'transferencia') {
            wrap.classList.add('hidden');
            return;
        }

        const toId = document.getElementById('movimientoCuentaDestino')?.value;
        const toAcc = this.state.accounts.find(a => String(a.id) === String(toId));
        const show = !!toAcc?.isJoint && this.getAccountOwnershipPercent(toAcc) < 100;
        wrap.classList.toggle('hidden', !show);
        if (show) this.updateTransferJointFundingUI();
    }

    updateTransferJointFundingUI() {
        document.querySelectorAll('.joint-funding-btn').forEach((btn) => {
            const active = btn.dataset.jointFunding === this.transferJointFunding;
            btn.className = 'joint-funding-btn flex-1 sm-flex-none min-w-0 truncate px-2.5 sm:px-3 py-1.5 text-xs rounded-lg transition-all ' + (
                active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
            );
        });
    }

    updateTransferHint() {
        const hint = document.getElementById('transferAmountHint');
        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value;
        if (!hint || tipo !== 'transferencia') {
            if (hint) {
                hint.classList.add('hidden');
                hint.textContent = '';
            }
            return;
        }

        this.updateTransferJointFundingVisibility();

        const amount = parseFloat(document.getElementById('movimientoImporte')?.value);
        const fromId = document.getElementById('movimientoCuentaOrigen')?.value;
        const toId = document.getElementById('movimientoCuentaDestino')?.value;
        if (!amount || amount <= 0 || !fromId || !toId || fromId === toId) {
            hint.classList.add('hidden');
            hint.textContent = '';
            return;
        }

        const fromAcc = this.state.accounts.find(a => String(a.id) === String(fromId));
        const toAcc = this.state.accounts.find(a => String(a.id) === String(toId));
        const calc = this.computeTransferAmounts(fromAcc, toAcc, amount);

        if (calc.mode === 'to_joint') {
            hint.textContent = `Entran ${this.formatCurrency(calc.inAmount)} en ${toAcc?.name || 'destino'} (tu ${calc.ownershipPercent}% = ${this.formatCurrency(calc.userAmount)}; complemento pareja ${this.formatCurrency(calc.partnerTopUp)})`;
            hint.classList.remove('hidden');
        } else if (calc.mode === 'to_joint_mine') {
            hint.textContent = `Entran ${this.formatCurrency(calc.inAmount)} en ${toAcc?.name || 'destino'} (solo tu aporte, sin complemento)`;
            hint.classList.remove('hidden');
        } else if (calc.mode === 'from_joint') {
            hint.textContent = `Salen ${this.formatCurrency(calc.outAmount)} de ${fromAcc?.name || 'origen'} (tu ${calc.ownershipPercent}% = ${this.formatCurrency(calc.userAmount)})`;
            hint.classList.remove('hidden');
        } else {
            hint.textContent = `Transferencia 1:1 de ${this.formatCurrency(calc.userAmount)}`;
            hint.classList.remove('hidden');
        }
        this.updateMovementBalancePreview();
    }

    _getCachedAccountBalance(accountId) {
        if (!accountId) return null;
        const cache = this._accountBalancesCache || {};
        const entry = cache[accountId] ?? cache[String(accountId)];
        if (entry && Number.isFinite(Number(entry.currentBalance))) {
            return Number(entry.currentBalance);
        }
        const acc = (this.state.accounts || []).find(a => String(a.id) === String(accountId));
        return acc ? (parseFloat(acc.initialBalance) || 0) : null;
    }

    updateMovementBalancePreview() {
        const simpleEl = document.getElementById('movimientoSaldoResultante');
        const transferEl = document.getElementById('movimientoSaldoResultanteTransfer');
        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value || 'gasto';
        const rawAmount = parseFloat(document.getElementById('movimientoImporte')?.value);
        const hasAmount = Number.isFinite(rawAmount) && rawAmount > 0;

        if (tipo === 'transferencia') {
            if (simpleEl) {
                simpleEl.classList.add('hidden');
                simpleEl.textContent = '';
            }
            if (!transferEl) return;
            const fromId = document.getElementById('movimientoCuentaOrigen')?.value;
            const toId = document.getElementById('movimientoCuentaDestino')?.value;
            const fromAcc = (this.state.accounts || []).find(a => String(a.id) === String(fromId));
            const toAcc = (this.state.accounts || []).find(a => String(a.id) === String(toId));
            if (!fromAcc || !toAcc || String(fromId) === String(toId)) {
                transferEl.classList.add('hidden');
                transferEl.innerHTML = '';
                return;
            }
            const balFrom = this._getCachedAccountBalance(fromId) ?? 0;
            const balTo = this._getCachedAccountBalance(toId) ?? 0;
            if (!hasAmount) {
                transferEl.innerHTML = `
                    <div class="flex justify-between"><span>Origen (${this.escapeHtml(fromAcc.name)}):</span><span>${this.formatCurrency(balFrom)}</span></div>
                    <div class="flex justify-between"><span>Destino (${this.escapeHtml(toAcc.name)}):</span><span>${this.formatCurrency(balTo)}</span></div>
                `;
                transferEl.classList.remove('hidden');
                return;
            }
            const calc = this.computeTransferAmounts(fromAcc, toAcc, rawAmount);
            const nextFrom = balFrom - calc.outAmount;
            const nextTo = balTo + calc.inAmount;
            const fromCls = nextFrom < 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-900 dark:text-white font-semibold';
            const toCls = 'text-emerald-600 dark:text-emerald-400 font-semibold';
            transferEl.innerHTML = `
                <div class="flex justify-between gap-2"><span>${this.escapeHtml(fromAcc.name)} (origen):</span><span>${this.formatCurrency(balFrom)} → <span class="${fromCls}">${this.formatCurrency(nextFrom)}</span></span></div>
                <div class="flex justify-between gap-2"><span>${this.escapeHtml(toAcc.name)} (destino):</span><span>${this.formatCurrency(balTo)} → <span class="${toCls}">${this.formatCurrency(nextTo)}</span></span></div>
            `;
            transferEl.classList.remove('hidden');
            return;
        }

        if (transferEl) {
            transferEl.classList.add('hidden');
            transferEl.innerHTML = '';
        }
        if (!simpleEl) return;

        const accId = document.getElementById('movimientoCuenta')?.value;
        if (!accId) {
            simpleEl.classList.add('hidden');
            simpleEl.textContent = '';
            return;
        }
        const baseBal = this._getCachedAccountBalance(accId);
        if (baseBal == null) {
            simpleEl.classList.add('hidden');
            return;
        }
        let currentBal = baseBal;
        // Si editamos un movimiento existente ya incluido en el saldo de esta misma cuenta, revertir su efecto previo
        if (this.editingTransactionId != null) {
            const oldTx = (this.state.transactions || []).find(t => t.id === this.editingTransactionId);
            const today = this.accountsManager?.toLocalDateStr(new Date()) || '';
            const oldDate = (oldTx?.date || '').toString().split('T')[0];
            if (oldTx && String(oldTx.accountId) === String(accId) && (!today || !oldDate || oldDate <= today)) {
                const oldAmt = parseFloat(oldTx.amount) || 0;
                currentBal += (oldTx.type === 'income' ? -oldAmt : oldAmt);
            }
        }
        if (!hasAmount) {
            simpleEl.className = 'text-[11px] font-mono tabular-nums mt-1.5 text-slate-500 dark:text-slate-400';
            simpleEl.textContent = `Saldo actual: ${this.formatCurrency(currentBal)}`;
            simpleEl.classList.remove('hidden');
            return;
        }
        const delta = tipo === 'ingreso' ? rawAmount : -rawAmount;
        const afterBal = currentBal + delta;
        const afterTone = afterBal < 0
            ? 'text-rose-600 dark:text-rose-400 font-semibold'
            : (tipo === 'ingreso' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-900 dark:text-slate-100 font-semibold');
        simpleEl.className = 'text-[11px] font-mono tabular-nums mt-1.5 text-slate-600 dark:text-slate-300';
        simpleEl.innerHTML = `Saldo resultante: ${this.formatCurrency(currentBal)} → <span class="${afterTone}">${this.formatCurrency(afterBal)}</span>`;
        simpleEl.classList.remove('hidden');
    }

    async afterMovementSaved(tipo) {
        const returnView = this.returnToViewAfterMovement;
        this.returnToViewAfterMovement = null;
        if (returnView) {
            await this.showView(returnView);
        } else {
            await this.refreshCurrentView();
        }
        this.notifyDriveDataChanged();
        return returnView;
    }

    notifyDriveDataChanged() {
        try {
            this.driveSync?.notifyDataChanged();
        } catch (err) {
            console.warn('Drive notify:', err);
        }
    }

    // Añadir o actualizar movimiento
    async addMovement() {
        try {
            const tipoRadio = document.querySelector('input[name="tipoMovimiento"]:checked');
            if (!tipoRadio) {
                this.showToast('Selecciona gasto, ingreso o transferencia', 'error');
                return;
            }
            const tipo = tipoRadio.value;
            const amount = parseFloat(document.getElementById('movimientoImporte').value);
            const date = document.getElementById('movimientoFecha').value;
            const recurringChecked = document.getElementById('movimientoRecurrente').checked;
            const recurCfg = this.getRecurrenceConfig(recurringChecked);

            if (!date) {
                this.showToast('Indica la fecha', 'error');
                return;
            }
            if (!amount || amount <= 0 || Number.isNaN(amount)) {
                this.showToast('Introduce un importe válido', 'error');
                return;
            }
            if (recurringChecked && (!recurCfg.recurrenceCount || recurCfg.recurrenceCount < 2)) {
                this.showToast('Indica al menos 2 repeticiones', 'error');
                return;
            }

            if (tipo === 'transferencia') {
                await this.saveTransferMovement({ amount, date, recurCfg });
                return;
            }

            const rawAccountId = document.getElementById('movimientoCuenta')?.value;
            const coherenceEnabled = await this.accountsManager.isAccountCoherenceEnabled(this.db);
            if (coherenceEnabled && !rawAccountId) {
                this.showToast('Selecciona una cuenta', 'error');
                return;
            }
            const accountId = rawAccountId ? this.accountsManager.normalizeAccountId(rawAccountId) : null;

            let base;

            if (tipo === 'gasto') {
                const category = document.getElementById('movimientoCategoria').value;
                const subcategory = document.getElementById('movimientoSubcategoria').value;
                if (!category) {
                    this.showToast('Selecciona un grupo', 'error');
                    return;
                }
                if (!subcategory) {
                    this.showToast('Selecciona una partida', 'error');
                    return;
                }

                const hideGastoPareja = this.shouldHideGastoParejaOptionSync();
                const selectedAcc = accountId != null
                    ? (this.state.accounts || []).find(a => String(a.id) === String(accountId))
                    : null;
                let isShared = false;
                let partnerSharePercent = null;
                let accountOwnerPct = 100;

                if (hideGastoPareja) {
                    if (selectedAcc?.isJoint) {
                        accountOwnerPct = this.getAccountOwnershipPercent(selectedAcc);
                        isShared = true;
                        partnerSharePercent = accountOwnerPct;
                    } else {
                        accountOwnerPct = 100;
                        isShared = false;
                        partnerSharePercent = null;
                    }
                } else {
                    const gastoParejaCheckbox = document.getElementById('movimientoGastoPareja');
                    isShared = !!gastoParejaCheckbox?.checked;
                    const partnerPctInput = document.getElementById('movimientoParejaPct');
                    partnerSharePercent = isShared
                        ? (parseFloat(partnerPctInput?.value) || this.getPartnerSharePercent())
                        : null;
                    accountOwnerPct = accountId != null
                        ? this.getOwnershipPercentForAccountId(accountId)
                        : (isShared ? partnerSharePercent : 100);
                }

                const noteText = (document.getElementById('movimientoObservaciones')?.value || '').trim();
                base = {
                    type: 'expense',
                    amount,
                    date,
                    category,
                    subcategory,
                    accountId,
                    description: noteText,
                    accountOwnershipPercent: accountOwnerPct,
                    sharedWithPartner: isShared,
                    partnerSharePercent: partnerSharePercent,
                    timestamp: new Date().toISOString()
                };
            } else {
                const category = document.getElementById('movimientoTipoIngreso').value;
                if (!category) {
                    this.showToast('Selecciona el tipo de ingreso', 'error');
                    return;
                }
                const noteText = (document.getElementById('movimientoObservaciones')?.value || '').trim();
                base = {
                    type: 'income',
                    amount,
                    date,
                    category,
                    accountId,
                    description: noteText,
                    timestamp: new Date().toISOString()
                };
            }

            Object.assign(base, {
                recurring: recurCfg.recurring,
                recurrenceFrequency: recurCfg.recurrenceFrequency,
                recurrenceCount: recurCfg.recurrenceCount
            });

            if (this.editingTransactionId != null) {
                const existing = this.state.transactions.find(t => t.id === this.editingTransactionId);
                if (existing?.isTransfer) {
                    this.showToast('Edita la transferencia desde su fila (tipo Transferencia)', 'warning');
                    return;
                }
                const movement = {
                    ...base,
                    id: this.editingTransactionId,
                    timestamp: existing?.timestamp || base.timestamp,
                    recurrenceId: existing?.recurrenceId || null,
                    recurrenceIndex: existing?.recurrenceIndex ?? 0
                };

                if (recurCfg.recurring && !existing?.recurrenceId) {
                    const seriesId = this.generateRecurrenceId();
                    movement.recurrenceId = seriesId;
                    movement.recurrenceIndex = 0;
                    await this.db.update('transactions', movement);
                    const idx = this.state.transactions.findIndex(t => t.id === this.editingTransactionId);
                    if (idx >= 0) this.state.transactions[idx] = movement;

                    const created = await this.createRecurrenceSeries(base, seriesId, 1, recurCfg.recurrenceCount);
                    this.lastUsedAccountId = accountId;
                    this.resetMovementForm({ keepTipo: tipo });
                    await this.afterMovementSaved(tipo);
                    this.showToast(`Actualizado y creados ${created + 1} movimientos recurrentes`, 'success');
                    return;
                }

                await this.db.update('transactions', movement);
                const idx = this.state.transactions.findIndex(t => t.id === this.editingTransactionId);
                if (idx >= 0) this.state.transactions[idx] = movement;
                this.lastUsedAccountId = accountId;
                this.resetMovementForm({ keepTipo: tipo });
                await this.afterMovementSaved(tipo);
                this.showToast(`${tipo === 'gasto' ? 'Gasto' : 'Ingreso'} actualizado`, 'success');
                return;
            }

            if (recurCfg.recurring) {
                const seriesId = this.generateRecurrenceId();
                const created = await this.createRecurrenceSeries(base, seriesId, 0, recurCfg.recurrenceCount);
                this.lastUsedAccountId = accountId;
                this.resetMovementForm({ keepTipo: tipo });
                await this.afterMovementSaved(tipo);
                this.showToast(`${created} movimientos ${tipo === 'gasto' ? 'de gasto' : 'de ingreso'} recurrentes creados`, 'success');
                return;
            }

            const newId = await this.db.add('transactions', base);
            base.id = newId;
            this.state.transactions.push(base);
            this.lastUsedAccountId = accountId;

            this.resetMovementForm({ keepTipo: tipo });
            await this.afterMovementSaved(tipo);
            this.showToast(`${tipo === 'gasto' ? 'Gasto' : 'Ingreso'} añadido`, 'success');

        } catch (error) {
            console.error('Error añadiendo movimiento:', error);
            this.showToast('Error al guardar movimiento', 'error');
        }
    }

    async saveTransferMovement({ amount, date, recurCfg }) {
        const fromId = this.accountsManager.normalizeAccountId(
            document.getElementById('movimientoCuentaOrigen')?.value
        );
        const toId = this.accountsManager.normalizeAccountId(
            document.getElementById('movimientoCuentaDestino')?.value
        );
        const note = (document.getElementById('movimientoObservaciones')?.value || '').trim();

        if (!fromId || !toId) {
            this.showToast('Selecciona cuenta origen y destino', 'error');
            return;
        }
        if (String(fromId) === String(toId)) {
            this.showToast('Origen y destino deben ser distintas', 'error');
            return;
        }

        // Editar: borrar el par anterior y recrear solo esa ocurrencia
        if (this.editingTransactionId != null) {
            const existing = this.state.transactions.find(t => t.id === this.editingTransactionId);
            const prevRecurrenceId = existing?.recurrenceId || null;
            const prevRecurrenceIndex = existing?.recurrenceIndex ?? 0;
            if (existing?.transferId) {
                await this.deleteTransferPair(existing.transferId);
            } else if (existing) {
                await this.db.delete('transactions', existing.id);
                this.state.transactions = this.state.transactions.filter(t => t.id !== existing.id);
            }
            this.editingTransactionId = null;

            const calc = await this.createTransferPair({
                fromId,
                toId,
                userAmount: amount,
                date,
                description: note,
                transferId: this.generateTransferId(),
                recurring: !!prevRecurrenceId || recurCfg.recurring,
                recurrenceFrequency: existing?.recurrenceFrequency || recurCfg.recurrenceFrequency,
                recurrenceCount: existing?.recurrenceCount || recurCfg.recurrenceCount,
                recurrenceId: prevRecurrenceId,
                recurrenceIndex: prevRecurrenceIndex
            });

            this.lastUsedAccountId = fromId;
            this.resetMovementForm({ keepTipo: 'transferencia' });
            await this.afterMovementSaved('transferencia');
            this.showToast(
                calc.partnerTopUp > 0.005
                    ? `Transferencia actualizada: salen ${this.formatCurrency(calc.outAmount)}, entran ${this.formatCurrency(calc.inAmount)}`
                    : 'Transferencia actualizada',
                'success'
            );
            return;
        }

        const payload = {
            fromId,
            toId,
            userAmount: amount,
            date,
            description: note,
            recurring: recurCfg.recurring,
            recurrenceFrequency: recurCfg.recurrenceFrequency,
            recurrenceCount: recurCfg.recurrenceCount
        };

        let createdPairs = 0;
        let lastCalc = null;

        if (recurCfg.recurring) {
            const seriesId = this.generateRecurrenceId();
            for (let i = 0; i < recurCfg.recurrenceCount; i++) {
                lastCalc = await this.createTransferPair({
                    ...payload,
                    date: this.addRecurrencePeriod(date, recurCfg.recurrenceFrequency || 'monthly', i),
                    transferId: this.generateTransferId(),
                    recurrenceId: seriesId,
                    recurrenceIndex: i
                });
                createdPairs++;
            }
        } else {
            lastCalc = await this.createTransferPair({
                ...payload,
                transferId: this.generateTransferId()
            });
            createdPairs = 1;
        }

        this.lastUsedAccountId = fromId;
        this.resetMovementForm({ keepTipo: 'transferencia' });
        await this.afterMovementSaved('transferencia');

        if (lastCalc?.partnerTopUp > 0.005) {
            this.showToast(
                createdPairs > 1
                    ? `${createdPairs} transferencias creadas (con complemento a conjunta)`
                    : `Transferencia: salen ${this.formatCurrency(lastCalc.outAmount)}, entran ${this.formatCurrency(lastCalc.inAmount)}`,
                'success'
            );
        } else {
            this.showToast(
                createdPairs > 1 ? `${createdPairs} transferencias creadas` : 'Transferencia registrada',
                'success'
            );
        }
    }

    async createTransferPair({
        fromId,
        toId,
        userAmount,
        date,
        description = '',
        transferId,
        recurring = false,
        recurrenceFrequency = null,
        recurrenceCount = null,
        recurrenceId = null,
        recurrenceIndex = 0,
        jointFunding = null
    }) {
        const fromAcc = await this.accountsManager.getAccount(this.db, fromId)
            || this.state.accounts.find(a => String(a.id) === String(fromId));
        const toAcc = await this.accountsManager.getAccount(this.db, toId)
            || this.state.accounts.find(a => String(a.id) === String(toId));
        const calc = this.computeTransferAmounts(fromAcc, toAcc, userAmount, { jointFunding });

        const fromName = fromAcc?.name || 'Origen';
        const toName = toAcc?.name || 'Destino';
        const label = description || `${fromName} → ${toName}`;

        const common = {
            isTransfer: true,
            transferId,
            fromAccountId: fromId,
            toAccountId: toId,
            userAmount: calc.userAmount,
            partnerTopUp: calc.partnerTopUp,
            ownershipPercent: calc.ownershipPercent,
            transferMode: calc.mode,
            jointFunding: calc.jointFunding || null,
            category: 'transferencia',
            description: label,
            date,
            recurring: !!recurring,
            recurrenceFrequency,
            recurrenceCount,
            recurrenceId,
            recurrenceIndex,
            timestamp: new Date().toISOString()
        };

        const outTx = {
            ...common,
            type: 'expense',
            amount: Math.round(calc.outAmount * 100) / 100,
            accountId: fromId,
            transferRole: 'out'
        };
        const inTx = {
            ...common,
            type: 'income',
            amount: Math.round(calc.inAmount * 100) / 100,
            accountId: toId,
            transferRole: 'in'
        };

        const outId = await this.db.add('transactions', outTx);
        outTx.id = outId;
        this.state.transactions.push(outTx);

        const inId = await this.db.add('transactions', inTx);
        inTx.id = inId;
        this.state.transactions.push(inTx);

        return calc;
    }

    async deleteTransferPair(transferId) {
        const legs = this.state.transactions.filter(t => t.transferId === transferId);
        for (const t of legs) {
            await this.db.delete('transactions', t.id);
        }
        this.state.transactions = this.state.transactions.filter(t => t.transferId !== transferId);
    }

    /** Crea movimientos de una serie desde startIndex hasta count-1. Devuelve cuántos se crearon. */
    async createRecurrenceSeries(base, seriesId, startIndex, count) {
        let created = 0;
        for (let i = startIndex; i < count; i++) {
            const movement = {
                ...base,
                date: this.addRecurrencePeriod(base.date, base.recurrenceFrequency || 'monthly', i),
                recurring: true,
                recurrenceFrequency: base.recurrenceFrequency,
                recurrenceCount: count,
                recurrenceId: seriesId,
                recurrenceIndex: i,
                timestamp: new Date().toISOString()
            };
            const newId = await this.db.add('transactions', movement);
            movement.id = newId;
            this.state.transactions.push(movement);
            created++;
        }
        return created;
    }

    async editTransaction(id) {
        const transaction = this.state.transactions.find(t => t.id === id);
        if (!transaction) {
            this.showToast('Movimiento no encontrado', 'error');
            return;
        }

        await this.showView('registro');
        this.editingTransactionId = id;
        await this.updateCategorySelectors();
        await this.updateAccountSelectors();

        if (transaction.isTransfer) {
            const radio = document.querySelector('input[name="tipoMovimiento"][value="transferencia"]');
            if (radio) {
                radio.checked = true;
                this.toggleMovementFields('transferencia');
            }
            document.getElementById('movimientoImporte').value = transaction.userAmount ?? transaction.amount;
            document.getElementById('movimientoFecha').value = (transaction.date || '').split('T')[0];
            const origen = document.getElementById('movimientoCuentaOrigen');
            const destino = document.getElementById('movimientoCuentaDestino');
            if (origen) origen.value = transaction.fromAccountId ?? (transaction.transferRole === 'out' ? transaction.accountId : '');
            if (destino) destino.value = transaction.toAccountId ?? (transaction.transferRole === 'in' ? transaction.accountId : '');
            document.getElementById('movimientoObservaciones').value = transaction.description || '';
            document.getElementById('movimientoRecurrente').checked = !!transaction.recurring;
            this.toggleRecurrenceFields();
            const freq = document.getElementById('movimientoFrecuencia');
            const count = document.getElementById('movimientoRecurrencias');
            if (freq) freq.value = transaction.recurrenceFrequency || 'monthly';
            if (count) count.value = String(transaction.recurrenceCount || 12);
            this.transferJointFunding = (transaction.transferMode === 'to_joint' || transaction.jointFunding === 'shared')
                ? 'shared'
                : 'mine';
            this.updateTransferJointFundingVisibility();
            this.updateTransferHint();
            this.showToast('Editando transferencia', 'info');
            document.getElementById('movimientoImporte')?.focus();
            return;
        }

        const isIncome = transaction.type === 'income';
        const tipo = isIncome ? 'ingreso' : 'gasto';
        const radio = document.querySelector(`input[name="tipoMovimiento"][value="${tipo}"]`);
        if (radio) {
            radio.checked = true;
            this.toggleMovementFields(tipo);
        }

        document.getElementById('movimientoImporte').value = transaction.amount;
        document.getElementById('movimientoFecha').value = (transaction.date || '').split('T')[0];
        const editAccSel = document.getElementById('movimientoCuenta');
        if (editAccSel) {
            const normAcc = this.accountsManager.normalizeAccountId(transaction.accountId);
            editAccSel.value = normAcc != null ? String(normAcc) : '';
        }
        document.getElementById('movimientoObservaciones').value = transaction.description || transaction.observations || '';
        document.getElementById('movimientoRecurrente').checked = !!transaction.recurring;
        this.toggleRecurrenceFields();
        const freq = document.getElementById('movimientoFrecuencia');
        const count = document.getElementById('movimientoRecurrencias');
        if (freq) freq.value = transaction.recurrenceFrequency || 'monthly';
        if (count) count.value = String(transaction.recurrenceCount || 12);

        if (isIncome) {
            document.getElementById('movimientoTipoIngreso').value = transaction.category || '';
            this.renderRegistroIncomePicker();
        } else {
            document.getElementById('movimientoCategoria').value = transaction.category || '';
            await this.updateSubcategorySelector('movimientoSubcategoria', transaction.category, 'expense');
            document.getElementById('movimientoSubcategoria').value = transaction.subcategory || '';

            const isShared = transaction.sharedWithPartner === true
                || (transaction.sharedWithPartner == null && (
                    (transaction.accountOwnershipPercent != null && transaction.accountOwnershipPercent < 100) ||
                    this.state.accounts.find(a => String(a.id) === String(transaction.accountId))?.isJoint
                ));
            const gastoParejaCb = document.getElementById('movimientoGastoPareja');
            const parejaWrap = document.getElementById('movimientoParejaPctWrap');
            const parejaPct = document.getElementById('movimientoParejaPct');
            if (gastoParejaCb) gastoParejaCb.checked = !!isShared;
            if (parejaWrap) parejaWrap.classList.toggle('hidden', !isShared);
            if (parejaPct) {
                parejaPct.value = transaction.partnerSharePercent || transaction.accountOwnershipPercent || this.getPartnerSharePercent();
            }

            this.renderRegistroGroupPicker();
            this.renderRegistroPartidaPicker();
            this.syncPeajePanelVisibility();
        }

        this.syncGastoParejaVisibility();
        this.syncRegistroPickerSelection();
        this.updateMovementBalancePreview();
        this.showToast('Editando movimiento', 'info');
        document.getElementById('movimientoImporte')?.focus();
    }

    async duplicateTransaction(id) {
        const transaction = this.state.transactions.find(t => String(t.id) === String(id));
        if (!transaction) {
            this.showToast('Movimiento no encontrado', 'error');
            return;
        }

        this.editingTransactionId = null;
        await this.showView('registro');
        await this.updateCategorySelectors();
        await this.updateAccountSelectors();

        const today = this.db.toLocalDateStr(new Date());
        const targetTipo = transaction.isTransfer
            ? 'transferencia'
            : (transaction.type === 'income' ? 'ingreso' : 'gasto');

        const radio = document.querySelector(`input[name="tipoMovimiento"][value="${targetTipo}"]`);
        if (radio) radio.checked = true;
        this.toggleMovementFields(targetTipo, { skipAccountSync: true });

        const catSearch = document.getElementById('registroCatSearch');
        if (catSearch) catSearch.value = '';

        const obsVal = transaction.description || transaction.observations || '';
        const obsEl = document.getElementById('movimientoObservaciones');
        if (obsEl) obsEl.value = obsVal;

        const fechaEl = document.getElementById('movimientoFecha');
        if (fechaEl) fechaEl.value = today;

        const recurEl = document.getElementById('movimientoRecurrente');
        if (recurEl) recurEl.checked = false;
        const freqEl = document.getElementById('movimientoFrecuencia');
        const countEl = document.getElementById('movimientoRecurrencias');
        if (freqEl) freqEl.value = transaction.recurrenceFrequency || 'monthly';
        if (countEl) countEl.value = String(transaction.recurrenceCount || 12);
        this.toggleRecurrenceFields();

        if (transaction.isTransfer) {
            document.getElementById('movimientoImporte').value = String(transaction.userAmount ?? transaction.amount ?? '');
            const origen = document.getElementById('movimientoCuentaOrigen');
            const destino = document.getElementById('movimientoCuentaDestino');
            const normFrom = this.accountsManager.normalizeAccountId(
                transaction.fromAccountId ?? (transaction.transferRole === 'out' ? transaction.accountId : '')
            );
            const normTo = this.accountsManager.normalizeAccountId(
                transaction.toAccountId ?? (transaction.transferRole === 'in' ? transaction.accountId : '')
            );
            if (origen && normFrom != null) origen.value = String(normFrom);
            if (destino && normTo != null) destino.value = String(normTo);
            this.transferJointFunding = (transaction.transferMode === 'to_joint' || transaction.jointFunding === 'shared')
                ? 'shared'
                : 'mine';
            this.updateTransferJointFundingVisibility();
            this.updateTransferHint();
            this.updateMovementBalancePreview();
            this.showToast('Transferencia lista para revisar y aceptar', 'info');
            document.getElementById('movimientoImporte')?.focus();
            return;
        }

        document.getElementById('movimientoImporte').value = String(transaction.amount ?? '');

        const cuentaSel = document.getElementById('movimientoCuenta');
        const normAcc = this.accountsManager.normalizeAccountId(transaction.accountId);
        if (cuentaSel && normAcc != null) {
            const hasOption = Array.from(cuentaSel.options).some(opt => String(opt.value) === String(normAcc));
            if (hasOption) cuentaSel.value = String(normAcc);
        }

        if (targetTipo === 'ingreso') {
            const incSel = document.getElementById('movimientoTipoIngreso');
            if (incSel) incSel.value = transaction.category || '';
            this.renderRegistroIncomePicker();
        } else {
            const catSel = document.getElementById('movimientoCategoria');
            if (catSel) catSel.value = transaction.category || '';
            await this.updateSubcategorySelector('movimientoSubcategoria', transaction.category, 'expense');
            const subSel = document.getElementById('movimientoSubcategoria');
            if (subSel) subSel.value = transaction.subcategory || '';

            const isShared = transaction.sharedWithPartner === true
                || (transaction.sharedWithPartner == null && (
                    (transaction.accountOwnershipPercent != null && transaction.accountOwnershipPercent < 100) ||
                    this.state.accounts.find(a => String(a.id) === String(transaction.accountId))?.isJoint
                ));
            const gastoParejaCb = document.getElementById('movimientoGastoPareja');
            const parejaWrap = document.getElementById('movimientoParejaPctWrap');
            const parejaPct = document.getElementById('movimientoParejaPct');
            if (gastoParejaCb) gastoParejaCb.checked = !!isShared;
            if (parejaWrap) parejaWrap.classList.toggle('hidden', !isShared);
            if (parejaPct) {
                parejaPct.value = transaction.partnerSharePercent || transaction.accountOwnershipPercent || this.getPartnerSharePercent();
            }

            this.renderRegistroGroupPicker();
            this.renderRegistroPartidaPicker();
            this.syncPeajePanelVisibility();
        }

        this.syncGastoParejaVisibility();
        this.syncRegistroPickerSelection();
        this.updateMovementBalancePreview();
        this.showToast('Movimiento listo para revisar y aceptar', 'info');
        document.getElementById('movimientoImporte')?.focus();
    }

    // Actualizar selectores de categorías y pickers visuales de Registro
    async updateCategorySelectors() {
        try {
            const expenseCategories = await this.categoriesManager.getExpenseCategories(this.db);
            const incomeCategories = await this.categoriesManager.getIncomeCategories(this.db);
            this._expenseCategoriesCache = expenseCategories;
            this._incomeCategoriesCache = incomeCategories;

            const movimientoCategoriaSelect = document.getElementById('movimientoCategoria');
            if (movimientoCategoriaSelect) {
                const prev = movimientoCategoriaSelect.value;
                movimientoCategoriaSelect.innerHTML = this.categoriesManager.renderCategorySelector(
                    expenseCategories, '', 'Seleccionar categoría...'
                );
                if (prev && expenseCategories.some(c => c.id === prev)) {
                    movimientoCategoriaSelect.value = prev;
                }
            }

            const movimientoTipoIngresoSelect = document.getElementById('movimientoTipoIngreso');
            if (movimientoTipoIngresoSelect) {
                const prev = movimientoTipoIngresoSelect.value;
                movimientoTipoIngresoSelect.innerHTML = incomeCategories.map(cat =>
                    `<option value="${cat.id}">${this.escapeHtml(cat.name)}</option>`
                ).join('');
                if (prev && incomeCategories.some(c => c.id === prev)) {
                    movimientoTipoIngresoSelect.value = prev;
                }
            }

            this.renderRegistroGroupPicker();
            this.renderRegistroPartidaPicker();
            this.renderRegistroIncomePicker();
            this.syncRegistroPickerSelection();

        } catch (error) {
            console.error('Error actualizando selectores de categorías:', error);
        }
    }

    renderRegistroGroupPicker() {
        const container = document.getElementById('registroGroupPicker');
        if (!container) return;
        const cats = this._expenseCategoriesCache || [];
        const selectedGroup = document.getElementById('movimientoCategoria')?.value || '';

        if (!cats.length) {
            container.innerHTML = '<p class="col-span-full text-xs text-slate-500 dark:text-slate-400">Sin grupos de gasto</p>';
            return;
        }

        container.innerHTML = cats.map(cat => {
            const active = cat.id === selectedGroup;
            return `
                <button type="button" data-group-id="${this.escapeHtml(cat.id)}"
                    class="registro-group-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all min-w-0 ${
                        active
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-500 text-slate-900 dark:text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    }">
                    <span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style="background-color: ${cat.color}22">
                        <i data-lucide="${cat.icon || 'tag'}" class="w-3.5 h-3.5" style="color: ${cat.color}"></i>
                    </span>
                    <span class="text-xs font-medium truncate">${this.escapeHtml(cat.name)}</span>
                </button>`;
        }).join('');

        container.querySelectorAll('.registro-group-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const groupId = btn.dataset.groupId;
                const catSelect = document.getElementById('movimientoCategoria');
                const searchEl = document.getElementById('registroCatSearch');
                if (searchEl) searchEl.value = '';
                if (catSelect) catSelect.value = groupId;
                await this.updateSubcategorySelector('movimientoSubcategoria', groupId, 'expense');
                const group = cats.find(c => c.id === groupId);
                if (group?.subcategories?.length === 1) {
                    const subSelect = document.getElementById('movimientoSubcategoria');
                    if (subSelect) subSelect.value = group.subcategories[0].id;
                }
                this.syncRegistroPickerSelection();
                this.syncPeajePanelVisibility();
            });
        });

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    renderRegistroPartidaPicker() {
        const wrap = document.getElementById('registroPartidaWrap');
        const container = document.getElementById('registroPartidaPicker');
        const searchEl = document.getElementById('registroCatSearch');
        if (!wrap || !container) return;

        wrap.classList.remove('hidden');

        const groupId = document.getElementById('movimientoCategoria')?.value || '';
        const selectedSub = document.getElementById('movimientoSubcategoria')?.value || '';
        const group = (this._expenseCategoriesCache || []).find(c => c.id === groupId);
        const subs = group?.subcategories || [];

        if (!groupId) {
            if (searchEl) searchEl.disabled = true;
            container.innerHTML = '<p class="col-span-full text-xs text-slate-500 dark:text-slate-400 py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-200 dark:border-slate-800">Elige primero una categoría arriba para ver sus subcategorías.</p>';
            return;
        }

        if (subs.length === 0) {
            if (searchEl) searchEl.disabled = true;
            container.innerHTML = '<p class="col-span-full text-xs text-slate-500 dark:text-slate-400 py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-200 dark:border-slate-800">Esta categoría no tiene subcategorías.</p>';
            return;
        }

        if (searchEl) searchEl.disabled = false;
        const q = (searchEl?.value || '').trim().toLowerCase();
        const filtered = q ? subs.filter(s => (s.name || '').toLowerCase().includes(q)) : subs;

        if (!filtered.length) {
            container.innerHTML = '<p class="col-span-full text-xs text-slate-500 dark:text-slate-400 py-2">Sin subcategorías que coincidan</p>';
            return;
        }

        container.innerHTML = filtered.map(sub => {
            const active = sub.id === selectedSub;
            return `
                <button type="button" data-partida-id="${this.escapeHtml(sub.id)}"
                    class="registro-partida-btn w-full min-w-0 px-2.5 py-2 rounded-xl border text-left text-xs truncate transition-all ${
                        active
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-500 text-blue-700 dark:text-blue-300 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 font-medium'
                    }" title="${this.escapeHtml(sub.name)}">
                    ${this.escapeHtml(sub.name)}
                </button>`;
        }).join('');

        container.querySelectorAll('.registro-partida-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const subSelect = document.getElementById('movimientoSubcategoria');
                if (subSelect) subSelect.value = btn.dataset.partidaId;
                this.syncRegistroPickerSelection();
                this.syncPeajePanelVisibility();
            });
        });
    }

    renderRegistroIncomePicker() {
        const container = document.getElementById('registroIncomePicker');
        if (!container) return;
        const cats = this._incomeCategoriesCache || [];
        const selected = document.getElementById('movimientoTipoIngreso')?.value || cats[0]?.id || '';

        if (!cats.length) {
            container.innerHTML = '<p class="col-span-full text-xs text-slate-500 dark:text-slate-400">Sin categorías de ingreso</p>';
            return;
        }

        container.innerHTML = cats.map(cat => {
            const active = cat.id === selected;
            return `
                <button type="button" data-income-id="${this.escapeHtml(cat.id)}"
                    class="registro-income-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all min-w-0 ${
                        active
                            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500 text-slate-900 dark:text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    }">
                    <span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style="background-color: ${cat.color}22">
                        <i data-lucide="${cat.icon || 'trending-up'}" class="w-3.5 h-3.5" style="color: ${cat.color}"></i>
                    </span>
                    <span class="text-xs font-medium truncate">${this.escapeHtml(cat.name)}</span>
                </button>`;
        }).join('');

        container.querySelectorAll('.registro-income-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const sel = document.getElementById('movimientoTipoIngreso');
                if (sel) sel.value = btn.dataset.incomeId;
                this.syncRegistroPickerSelection();
            });
        });

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    syncRegistroPickerSelection() {
        const selectedGroup = document.getElementById('movimientoCategoria')?.value || '';
        const selectedSub = document.getElementById('movimientoSubcategoria')?.value || '';
        const selectedIncome = document.getElementById('movimientoTipoIngreso')?.value || '';

        document.querySelectorAll('#registroGroupPicker .registro-group-btn').forEach(btn => {
            const active = btn.dataset.groupId === selectedGroup;
            btn.className = `registro-group-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all min-w-0 ${
                active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-500 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
            }`;
        });

        document.querySelectorAll('#registroPartidaPicker .registro-partida-btn').forEach(btn => {
            const active = btn.dataset.partidaId === selectedSub;
            btn.className = `registro-partida-btn px-2.5 py-2 rounded-xl border text-left text-xs truncate transition-all ${
                active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-500 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 font-medium'
            }`;
        });

        document.querySelectorAll('#registroIncomePicker .registro-income-btn').forEach(btn => {
            const active = btn.dataset.incomeId === selectedIncome;
            btn.className = `registro-income-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all min-w-0 ${
                active
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
            }`;
        });
    }

    // Actualizar selector de subcategorías
    async updateSubcategorySelector(subcategoryId, categoryId, type) {
        try {
            const subcategorySelect = document.getElementById(subcategoryId);
            if (!subcategorySelect) return;

            if (type === 'expense') {
                const expenseCategories = await this.categoriesManager.getExpenseCategories(this.db);
                const category = expenseCategories.find(cat => cat.id === categoryId);

                if (category && category.subcategories && category.subcategories.length > 0) {
                    subcategorySelect.innerHTML = '<option value="">Seleccionar subcategoría...</option>' +
                        category.subcategories.map(sub =>
                            `<option value="${sub.id}">${this.escapeHtml(sub.name)}</option>`
                        ).join('');
                } else {
                    subcategorySelect.innerHTML = '<option value="">Sin subcategorías</option>';
                }
            } else {
                subcategorySelect.innerHTML = '<option value="">No aplica para ingresos</option>';
            }

            if (subcategoryId === 'movimientoSubcategoria') {
                this.renderRegistroPartidaPicker();
                this.syncPeajePanelVisibility();
            }

        } catch (error) {
            console.error('Error actualizando selector de subcategorías:', error);
        }
    }

    // Calcular estadísticas mensuales
    async calculateMonthlyStats(year, month) {
        const { start, end, untilToday } = this.getMesDateRange();
        // Si se llama con otro year/month distinto al actual de navegación, rango completo de ese mes
        const useNavRange = year === this.currentYear && month === this.currentMonth;
        const startDate = useNavRange ? start : new Date(year, month - 1, 1);
        const endDate = useNavRange ? end : new Date(year, month, 0, 23, 59, 59);
        const partial = useNavRange && untilToday;

        const transactions = await this.db.getTransactionsByDateRange(startDate, endDate);
        
        let income = 0;
        let expenses = 0;
        
        transactions.forEach(transaction => {
            if (transaction.isClosingAdjustment || transaction.isTransfer) return;
            const amount = this.getUserShareAmount(transaction);
            if (transaction.type === 'income') {
                income += amount;
            } else if (transaction.type === 'expense') {
                expenses += amount;
            }
        });
        
        const balance = income - expenses;
        let savingsRate = income > 0 ? (balance / income) * 100 : 0;
        let hasClosing = false;
        let totalDeviation = null;
        let realChange = null;
        let provisional = true;

        // Cierre / desviación solo tienen sentido a mes completo
        if (!partial) {
            const closing = await this.accountsManager.getMonthClosing(this.db, year, month);
            if (closing) {
                hasClosing = true;
                provisional = false;
                totalDeviation = closing.totalDeviation;
                const opening = (closing.openingBalances || []).reduce((s, r) => s + (parseFloat(r.balance) || 0), 0);
                const closingTotal = closing.totalActual;
                realChange = closingTotal - opening;
                savingsRate = income > 0 ? (realChange / income) * 100 : 0;
            }
        }
        
        return {
            income,
            expenses,
            balance,
            savingsRate,
            transactions,
            hasClosing,
            totalDeviation,
            realChange,
            provisional,
            partial
        };
    }

    /** Año, mes (0-11) y día en local desde YYYY-MM-DD (evita desfase UTC). */
    getLocalDateParts(dateValue) {
        const s = (dateValue || '').toString().split('T')[0];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (m) {
            const year = parseInt(m[1], 10);
            const monthIndex = parseInt(m[2], 10) - 1;
            const day = parseInt(m[3], 10);
            if (Number.isFinite(year) && monthIndex >= 0 && monthIndex <= 11 && Number.isFinite(day)) {
                return { year, monthIndex, day };
            }
        }
        const d = new Date(dateValue);
        if (Number.isNaN(d.getTime())) return { year: NaN, monthIndex: 0, day: 1 };
        return { year: d.getFullYear(), monthIndex: d.getMonth(), day: d.getDate() };
    }

    getLocalYear(dateValue) {
        return this.getLocalDateParts(dateValue).year;
    }

    /** Mes 0-11 desde fecha contable YYYY-MM-DD (evita desfase UTC). */
    getLocalMonthIndex(dateValue) {
        return this.getLocalDateParts(dateValue).monthIndex;
    }

    /** Tramo de meses para Total/Media del Año Fiscal. */
    getAnnualStatsMonthSpan(year) {
        const now = new Date();
        const cy = now.getFullYear();
        const cm = now.getMonth();
        if (year < cy) {
            return {
                mode: 'full',
                lastMonthIndex: 11,
                divisor: 12,
                labelTotal: 'Total',
                labelMedia: 'Media',
                hint: 'Año completo'
            };
        }
        if (year > cy) {
            return {
                mode: 'booked',
                lastMonthIndex: 11,
                divisor: null, // se calcula sobre meses con actividad
                labelTotal: 'Total (apuntado)',
                labelMedia: 'Media (apuntado)',
                hint: 'Solo lo apuntado en este año'
            };
        }
        return {
            mode: 'ytd',
            lastMonthIndex: cm,
            divisor: cm + 1,
            labelTotal: 'Total (hasta mes)',
            labelMedia: 'Media (hasta mes)',
            hint: `Hasta ${now.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}`
        };
    }

    sumMonthlyThrough(monthly, lastMonthIndex) {
        let s = 0;
        for (let i = 0; i <= lastMonthIndex; i++) s += monthly[i] || 0;
        return s;
    }

    mediaForSpan(total, span, monthly) {
        if (span.mode === 'booked') {
            const active = (monthly || []).filter((v, i) => i <= span.lastMonthIndex && (v || 0) !== 0).length;
            const div = active > 0 ? active : 1;
            return total / div;
        }
        const div = span.divisor > 0 ? span.divisor : 1;
        return total / div;
    }

    // Calcular estadísticas anuales (jerarquía grupo → partida)
    async calculateAnnualStats(year) {
        const startDate = new Date(year, 0, 1);
        const endDate = new Date(year, 11, 31, 23, 59, 59, 999);
        const transactions = await this.db.getTransactionsByDateRange(startDate, endDate);
        const hierarchy = await this.categoriesManager.getExpenseHierarchy(this.db);
        const span = this.getAnnualStatsMonthSpan(year);

        const stats = {
            year,
            totalIncome: 0,
            totalExpenses: 0,
            monthlyData: {},
            groups: [],
            currentMonthIndex: span.lastMonthIndex,
            statsSpan: span
        };

        for (let month = 0; month < 12; month++) {
            stats.monthlyData[month] = { income: 0, expenses: 0 };
        }

        const amountByKey = {};
        const notesByKey = {};
        const incomeByCat = {};
        const incomeNotesByCat = {};
        transactions.forEach(transaction => {
            if (transaction.isClosingAdjustment || transaction.isTransfer) return;
            const amount = this.getUserShareAmount(transaction);
            const month = this.getLocalMonthIndex(transaction.date);

            if (transaction.type === 'income') {
                stats.monthlyData[month].income += amount;
                const catId = transaction.category || 'sin_categoria';
                if (!incomeByCat[catId]) {
                    incomeByCat[catId] = Array(12).fill(0);
                    incomeNotesByCat[catId] = Array.from({ length: 12 }, () => []);
                }
                incomeByCat[catId][month] += amount;
                const note = (transaction.description || transaction.observations || '').trim();
                if (note) incomeNotesByCat[catId][month].push(note);
                return;
            }

            if (transaction.type !== 'expense') return;

            stats.monthlyData[month].expenses += amount;

            const groupId = transaction.category || 'sin_categoria';
            const lineId = transaction.subcategory || '_sin_partida';
            const key = `${groupId}::${lineId}`;
            if (!amountByKey[key]) {
                amountByKey[key] = Array(12).fill(0);
                notesByKey[key] = Array.from({ length: 12 }, () => []);
            }
            amountByKey[key][month] += amount;
            const note = (transaction.description || transaction.observations || '').trim();
            if (note) {
                notesByKey[key][month].push(note);
            }
        });
        stats.notesByKey = notesByKey;
        stats.incomeNotesByCat = incomeNotesByCat;

        // Totales YTD / año / apuntado sobre el tramo
        for (let m = 0; m <= span.lastMonthIndex; m++) {
            stats.totalIncome += stats.monthlyData[m].income;
            stats.totalExpenses += stats.monthlyData[m].expenses;
        }

        hierarchy.forEach(group => {
            const lines = (group.subcategories || []).map(sub => {
                const monthly = amountByKey[`${group.id}::${sub.id}`] || Array(12).fill(0);
                const total = this.sumMonthlyThrough(monthly, span.lastMonthIndex);
                return {
                    id: sub.id,
                    name: sub.name,
                    monthly,
                    total,
                    media: this.mediaForSpan(total, span, monthly)
                };
            });

            const groupMonthly = Array(12).fill(0);
            lines.forEach(line => {
                line.monthly.forEach((v, i) => { groupMonthly[i] += v; });
            });
            const groupTotal = this.sumMonthlyThrough(groupMonthly, span.lastMonthIndex);

            stats.groups.push({
                id: group.id,
                name: group.name,
                color: group.color,
                monthly: groupMonthly,
                total: groupTotal,
                media: this.mediaForSpan(groupTotal, span, groupMonthly),
                lines
            });
        });

        Object.entries(amountByKey).forEach(([key, monthly]) => {
            const [groupId, lineId] = key.split('::');
            const known = stats.groups.some(g =>
                g.id === groupId && g.lines.some(l => l.id === lineId)
            );
            if (known) return;

            let group = stats.groups.find(g => g.id === groupId);
            if (!group) {
                group = {
                    id: groupId,
                    name: groupId,
                    color: '#9ca3af',
                    monthly: Array(12).fill(0),
                    total: 0,
                    media: 0,
                    lines: []
                };
                stats.groups.push(group);
            }
            const total = this.sumMonthlyThrough(monthly, span.lastMonthIndex);
            group.lines.push({
                id: lineId,
                name: lineId === '_sin_partida' ? '(sin partida)' : lineId,
                monthly,
                total,
                media: this.mediaForSpan(total, span, monthly)
            });
            monthly.forEach((v, i) => { group.monthly[i] += v; });
            group.total = this.sumMonthlyThrough(group.monthly, span.lastMonthIndex);
            group.media = this.mediaForSpan(group.total, span, group.monthly);
        });

        const incomeCategories = await this.categoriesManager.getIncomeCategories(this.db);
        stats.incomeLines = [];
        const seenIncome = new Set();

        incomeCategories.forEach((cat) => {
            const monthly = incomeByCat[cat.id] || Array(12).fill(0);
            const total = this.sumMonthlyThrough(monthly, span.lastMonthIndex);
            seenIncome.add(cat.id);
            stats.incomeLines.push({
                id: cat.id,
                name: cat.name,
                color: cat.color || '#10b981',
                monthly,
                total,
                media: this.mediaForSpan(total, span, monthly)
            });
        });

        Object.entries(incomeByCat).forEach(([catId, monthly]) => {
            if (seenIncome.has(catId)) return;
            const total = this.sumMonthlyThrough(monthly, span.lastMonthIndex);
            stats.incomeLines.push({
                id: catId,
                name: catId === 'sin_categoria' ? 'Sin categoría' : catId,
                color: '#9ca3af',
                monthly,
                total,
                media: this.mediaForSpan(total, span, monthly)
            });
        });

        stats.incomeLines.sort((a, b) => b.total - a.total);

        stats.totalBalance = stats.totalIncome - stats.totalExpenses;
        const expMonthly = Array.from({ length: 12 }, (_, i) => stats.monthlyData[i].expenses);
        stats.averageMonthly = this.mediaForSpan(stats.totalExpenses, span, expMonthly);
        stats.averageIncome = this.mediaForSpan(
            stats.totalIncome,
            span,
            Array.from({ length: 12 }, (_, i) => stats.monthlyData[i].income)
        );
        stats.savingsRate = stats.totalIncome > 0 ? (stats.totalBalance / stats.totalIncome) * 100 : 0;

        try {
            const payrollHistory = await this.payrollManager.getPayrollHistory(this.db, year);
            const payrollForecast = Array(12).fill(0);
            payrollHistory.forEach(raw => {
                const m = (raw.month || 1) - 1;
                if (m >= 0 && m < 12) {
                    payrollForecast[m] = raw.results?.previsionNeto ?? raw.neto?.final ?? 0;
                }
            });
            stats.payrollForecast = payrollForecast;
        } catch (e) {
            console.warn('Error obteniendo nóminas para tabla anual:', e);
            stats.payrollForecast = Array(12).fill(0);
        }

        return stats;
    }

    displayMonthlyStats(stats) {
        document.getElementById('mesIngresos').textContent = this.formatCurrency(stats.income);
        document.getElementById('mesGastos').textContent = this.formatCurrency(stats.expenses);
        document.getElementById('mesBalance').textContent = this.formatCurrency(
            stats.hasClosing && stats.realChange != null ? stats.realChange : stats.balance
        );
        document.getElementById('mesAhorro').textContent = `${stats.savingsRate.toFixed(1)}%`;

        const hint = document.getElementById('mesAhorroHint');
        if (hint) {
            if (stats.partial) {
                hint.textContent = 'Hasta hoy (provisional)';
            } else if (stats.hasClosing) {
                hint.textContent = 'Con cambio real de saldo';
            } else {
                hint.textContent = 'Provisional (sin cierre)';
            }
        }

        const devEl = document.getElementById('mesDesviacion');
        if (devEl) {
            if (stats.hasClosing && stats.totalDeviation != null) {
                const d = stats.totalDeviation;
                const sign = d > 0 ? '+' : '';
                devEl.textContent = `${sign}${this.formatCurrency(d)}`;
                devEl.className = `text-lg sm:text-xl font-mono tabular-nums font-bold mt-1 truncate ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
            } else {
                devEl.textContent = '—';
                devEl.className = 'text-lg sm:text-xl font-mono tabular-nums font-bold mt-1 truncate text-slate-400 dark:text-slate-500';
            }
        }

        const btnLabel = document.getElementById('closeMonthBtnLabel');
        if (btnLabel) {
            btnLabel.textContent = stats.hasClosing ? 'Editar cierre' : 'Cerrar mes';
        }

        const label = document.getElementById('mesCurrentLabel');
        if (label) {
            const d = new Date(this.currentYear, this.currentMonth - 1, 1);
            label.textContent = d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
        }
    }

    displayAnnualStats(stats) {
        document.getElementById('anioIngresos').textContent = this.formatCurrency(stats.totalIncome);
        document.getElementById('anioGastos').textContent = this.formatCurrency(stats.totalExpenses);
        document.getElementById('anioBalance').textContent = this.formatCurrency(stats.totalBalance);
        document.getElementById('anioMedia').textContent = this.formatCurrency(stats.averageMonthly);
        document.getElementById('anioAhorro').textContent = `${stats.savingsRate.toFixed(1)}%`;

        const span = stats.statsSpan || this.getAnnualStatsMonthSpan(stats.year);
        const mediaLabel = document.getElementById('anioMediaLabel');
        if (mediaLabel) mediaLabel.textContent = span.labelMedia || 'Media Mensual';
        const colTotal = document.getElementById('anioColTotal');
        const colMedia = document.getElementById('anioColMedia');
        const subTag = span.mode === 'ytd'
            ? 'hasta mes'
            : (span.mode === 'booked' ? 'apuntado' : 'año');
        if (colTotal) {
            colTotal.innerHTML = span.mode === 'full'
                ? 'Total'
                : `Total<span class="block text-[10px] font-normal text-slate-500 dark:text-slate-400 leading-tight">${subTag}</span>`;
            colTotal.title = span.hint || 'Suma del tramo';
        }
        if (colMedia) {
            colMedia.innerHTML = span.mode === 'full'
                ? 'Media'
                : `Media<span class="block text-[10px] font-normal text-slate-500 dark:text-slate-400 leading-tight">${subTag}</span>`;
            colMedia.title = span.hint || 'Media del tramo';
        }
        const now = new Date();
        const activeMonth = stats.year === now.getFullYear() ? now.getMonth() : -1;
        document.querySelectorAll('#anioView thead th[data-month-col]').forEach(th => {
            const m = parseInt(th.dataset.monthCol, 10);
            const isCurrent = m === activeMonth;
            th.classList.toggle('text-blue-700', isCurrent);
            th.classList.toggle('dark:text-blue-300', isCurrent);
            th.classList.toggle('bg-blue-50', isCurrent);
            th.classList.toggle('dark:bg-slate-900', isCurrent);
            th.classList.toggle('border-b-blue-500', isCurrent);
            th.classList.toggle('text-slate-600', !isCurrent);
            th.classList.toggle('dark:text-slate-400', !isCurrent);
            th.classList.toggle('bg-slate-50', !isCurrent);
            th.classList.toggle('dark:bg-slate-950', !isCurrent);
            th.classList.toggle('border-slate-200', !isCurrent);
            th.classList.toggle('dark:border-slate-800', !isCurrent);
        });
        const hint = document.getElementById('anioTableHint');
        if (hint) {
            hint.textContent = `${span.hint}. Pasa el ratón por una celda para ver notas. Clic para añadir o modificar.`;
        }
    }

    formatCellAmount(amount, { mutedZero = false } = {}) {
        if (!amount) {
            return mutedZero
                ? '<span class="text-slate-400 dark:text-slate-600">€0.00</span>'
                : '€0.00';
        }
        return this.formatCurrency(amount);
    }

    displayAnnualTable(stats) {
        const tbody = document.getElementById('anioTableBody');
        if (!tbody) return;

        const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        const stickyTotalSize = 'md:sticky md:right-[94px] z-10 w-[94px] min-w-[94px] max-w-[94px]';
        const stickyMediaSize = 'md:sticky md:right-0 z-10 w-[94px] min-w-[94px] max-w-[94px]';
        const stickyLeftSize = 'sticky left-0 z-10 min-w-[136px] max-w-[164px]';
        const summaryTd = `px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/90 ${stickyTotalSize}`;
        const summaryTdMedia = `px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-200/70 dark:border-slate-700/70 bg-slate-50/90 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 ${stickyMediaSize}`;
        const summaryTdBold = `px-2 py-2.5 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-700 bg-slate-900 dark:bg-slate-800 ${stickyTotalSize}`;
        let html = '';

        html += `<tr class="bg-slate-900 dark:bg-slate-800 text-white font-semibold">
            <td class="px-3 py-2.5 text-xs sm:text-sm tracking-wide ${stickyLeftSize} bg-slate-900 dark:bg-slate-800 border-r border-slate-700">TOTAL GASTOS</td>`;
        for (let m = 0; m < 12; m++) {
            html += `<td class="px-2 py-2.5 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap">${this.formatCellAmount(stats.monthlyData[m].expenses)}</td>`;
        }
        html += `<td class="${summaryTdBold}">${this.formatCellAmount(stats.totalExpenses)}</td>`;
        html += `<td class="px-2 py-2.5 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-700 bg-slate-900 dark:bg-slate-800 ${stickyMediaSize}">${this.formatCellAmount(stats.averageMonthly)}</td></tr>`;

        stats.groups.forEach(group => {
            const collapsed = this.collapsedAnnualGroups.has(group.id);
            const chevron = collapsed ? 'chevron-right' : 'chevron-down';
            html += `<tr class="font-semibold text-slate-900 dark:text-slate-100 bg-slate-100/95 dark:bg-slate-800/85 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors annual-group-row cursor-pointer" data-group-id="${group.id}" data-filter-label="${this.escapeHtml(group.name.toLowerCase())}">
                <td class="px-3 py-2 text-xs sm:text-sm ${stickyLeftSize} bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700" title="${this.escapeHtml(group.name)}">
                    <div class="flex items-center min-w-0">
                        <button type="button" class="annual-collapse-btn inline-flex items-center mr-1.5 text-slate-500 dark:text-slate-400 shrink-0" data-group-id="${group.id}" aria-label="Colapsar ${this.escapeHtml(group.name)}">
                            <i data-lucide="${chevron}" class="w-3.5 h-3.5"></i>
                        </button>
                        <span class="inline-block w-2.5 h-2.5 rounded-sm mr-2 shrink-0" style="background:${group.color}"></span>
                        <span class="truncate">${this.escapeHtml(group.name.toUpperCase())}</span>
                    </div>
                </td>`;
            for (let m = 0; m < 12; m++) {
                const gAmt = group.monthly[m];
                html += `<td class="px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap ${gAmt ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}">${this.formatCellAmount(gAmt, { mutedZero: true })}</td>`;
            }
            html += `<td class="px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold ${stickyTotalSize}">${this.formatCellAmount(group.total)}</td>`;
            html += `<td class="px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-200/80 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 ${stickyMediaSize}">${this.formatCellAmount(group.media)}</td></tr>`;

            group.lines.forEach((line, idx) => {
                const rowBg = idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/50 dark:bg-slate-900/50';
                const stickyBg = idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-900';
                const hiddenClass = collapsed ? 'hidden' : '';
                const key = `${group.id}::${line.id}`;
                html += `<tr class="${rowBg} hover:bg-blue-50/60 dark:hover:bg-slate-800/70 transition-colors annual-line-row ${hiddenClass}" data-group-id="${group.id}" data-filter-label="${this.escapeHtml(`${group.name} ${line.name}`.toLowerCase())}">
                    <td class="px-2.5 py-2 text-xs ${stickyLeftSize} ${stickyBg} pl-6 text-slate-700 dark:text-slate-200 font-normal truncate border-r border-slate-200/80 dark:border-slate-800" title="${this.escapeHtml(line.name)}">
                        <span class="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle opacity-80" style="background:${group.color}"></span>${this.escapeHtml(line.name)}
                    </td>`;
                for (let m = 0; m < 12; m++) {
                    const amt = line.monthly[m];
                    const notes = (stats.notesByKey?.[key]?.[m] || []);
                    const tipParts = [`${line.name} · ${monthNames[m]}`];
                    if (notes.length) {
                        tipParts.push(notes.map(n => `• ${n}`).join(' | '));
                    }
                    const title = this.escapeHtml(tipParts.join(' — ')).replace(/\n/g, ' ');
                    const noteClass = notes.length ? ' has-note' : '';
                    html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap cursor-pointer hover:bg-blue-100/70 dark:hover:bg-slate-700/80 annual-cell${noteClass} ${amt ? 'text-slate-900 dark:text-slate-100 font-medium' : ''}"
                        data-group="${group.id}" data-line="${line.id}" data-month="${m}"
                        title="${title}">${this.formatCellAmount(amt, { mutedZero: true })}</td>`;
                }
                html += `<td class="${summaryTd} font-medium text-slate-900 dark:text-slate-100">${this.formatCellAmount(line.total, { mutedZero: true })}</td>`;
                html += `<td class="${summaryTdMedia}">${this.formatCellAmount(line.media, { mutedZero: true })}</td></tr>`;
            });
        });

        // Sección de ingresos (cabecera colapsable + filas por categoría)
        const incomeMedia = stats.averageIncome != null
            ? stats.averageIncome
            : this.mediaForSpan(
                stats.totalIncome,
                stats.statsSpan || this.getAnnualStatsMonthSpan(stats.year),
                Array.from({ length: 12 }, (_, i) => stats.monthlyData[i].income)
            );
        const incomeGroupId = '__ingresos__';
        const incomeCollapsed = this.collapsedAnnualGroups.has(incomeGroupId);
        const incomeChevron = incomeCollapsed ? 'chevron-right' : 'chevron-down';
        html += `<tr class="bg-emerald-50/90 dark:bg-emerald-950/50 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 text-emerald-950 dark:text-emerald-100 font-semibold transition-colors annual-group-row cursor-pointer" data-group-id="${incomeGroupId}" data-filter-label="ingresos">
            <td class="px-3 py-2 text-xs sm:text-sm ${stickyLeftSize} bg-emerald-50 dark:bg-emerald-950 border-r border-emerald-200/80 dark:border-emerald-900">
                <div class="flex items-center min-w-0">
                    <button type="button" class="annual-collapse-btn inline-flex items-center mr-1.5 text-emerald-700 dark:text-emerald-400 shrink-0" data-group-id="${incomeGroupId}" aria-label="Colapsar ingresos">
                        <i data-lucide="${incomeChevron}" class="w-3.5 h-3.5"></i>
                    </button>
                    <span class="inline-block w-2.5 h-2.5 rounded-sm mr-2 bg-emerald-500 shrink-0"></span>
                    <span class="truncate">INGRESOS</span>
                </div>
            </td>`;
        for (let m = 0; m < 12; m++) {
            const incAmt = stats.monthlyData[m].income;
            html += `<td class="px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap ${incAmt ? 'text-emerald-900 dark:text-emerald-100' : 'text-emerald-700/40 dark:text-emerald-400/40'}">${this.formatCellAmount(incAmt, { mutedZero: true })}</td>`;
        }
        html += `<td class="px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap border-l border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-100 font-bold ${stickyTotalSize}">${this.formatCellAmount(stats.totalIncome)}</td>`;
        html += `<td class="px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-right whitespace-nowrap border-l border-emerald-200/70 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 ${stickyMediaSize}">${this.formatCellAmount(incomeMedia)}</td></tr>`;

        (stats.incomeLines || []).forEach((line, idx) => {
            const rowBg = idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-emerald-50/25 dark:bg-emerald-950/15';
            const stickyBg = idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-emerald-50/40 dark:bg-slate-900';
            const hiddenClass = incomeCollapsed ? 'hidden' : '';
            html += `<tr class="${rowBg} hover:bg-emerald-50/80 dark:hover:bg-slate-800/70 transition-colors annual-line-row ${hiddenClass}" data-group-id="${incomeGroupId}" data-filter-label="${this.escapeHtml(`ingresos ${line.name}`.toLowerCase())}">
                <td class="px-2.5 py-2 text-xs ${stickyLeftSize} truncate pl-6 text-slate-700 dark:text-slate-200 ${stickyBg} border-r border-slate-200/80 dark:border-slate-800" title="${this.escapeHtml(line.name)}">
                    <span class="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle" style="background:${line.color}"></span>${this.escapeHtml(line.name)}
                </td>`;
            for (let m = 0; m < 12; m++) {
                const amt = line.monthly[m];
                const notes = (stats.incomeNotesByCat?.[line.id]?.[m] || []);
                const tipParts = [`${line.name} · ${monthNames[m]}`];
                if (notes.length) tipParts.push(notes.map(n => `• ${n}`).join(' | '));
                const title = this.escapeHtml(tipParts.join(' — ')).replace(/\n/g, ' ');
                const noteClass = notes.length ? ' has-note' : '';
                html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap cursor-pointer hover:bg-emerald-100/70 dark:hover:bg-slate-700/80 annual-cell${noteClass} ${amt ? 'text-slate-900 dark:text-slate-100 font-medium' : ''}"
                    data-group="${incomeGroupId}" data-line="${line.id}" data-month="${m}" data-type="income"
                    title="${title}">${this.formatCellAmount(amt, { mutedZero: true })}</td>`;
            }
            html += `<td class="${summaryTd} font-medium text-slate-900 dark:text-slate-100">${this.formatCellAmount(line.total, { mutedZero: true })}</td>`;
            html += `<td class="${summaryTdMedia}">${this.formatCellAmount(line.media, { mutedZero: true })}</td></tr>`;
        });

        // Fila PROYEC. REAL (flujo acumulado)
        let runningProy = 0;
        html += `<tr class="bg-blue-50/70 dark:bg-slate-900/90 font-semibold text-slate-800 dark:text-slate-100">
            <td class="px-3 py-2 text-xs ${stickyLeftSize} bg-blue-50 dark:bg-slate-800 border-r border-blue-200/80 dark:border-slate-700 truncate font-semibold text-blue-900 dark:text-blue-200" title="Proyección real acumulada">
                PROYEC. REAL
            </td>`;
        for (let m = 0; m < 12; m++) {
            const netMonth = stats.monthlyData[m].income - stats.monthlyData[m].expenses;
            runningProy += netMonth;
            const proyColor = runningProy >= 0 ? 'text-blue-700 dark:text-blue-300' : 'text-rose-600 dark:text-rose-400';
            html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap ${proyColor}">${this.formatCellAmount(runningProy)}</td>`;
        }
        html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-200 dark:border-slate-700 bg-blue-50 dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-300 ${stickyTotalSize}">AHORRO</td>`;
        html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap border-l border-slate-200/70 dark:border-slate-700/70 bg-blue-50 dark:bg-slate-800 font-bold ${stats.totalBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'} ${stickyMediaSize}">${this.formatCellAmount(stats.totalBalance)}</td></tr>`;

        // Fila PORCENTAJE DE GASTO
        const pctTotal = stats.totalIncome > 0 ? (stats.totalExpenses / stats.totalIncome) * 100 : 0;
        let sumPctMonths = 0;
        let countPctMonths = 0;
        html += `<tr class="bg-slate-50/70 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300">
            <td class="px-3 py-2 text-xs ${stickyLeftSize} bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 truncate font-medium text-slate-600 dark:text-slate-400" title="Porcentaje de gasto sobre ingresos">
                % GASTO
            </td>`;
        for (let m = 0; m < 12; m++) {
            const inc = stats.monthlyData[m].income;
            const exp = stats.monthlyData[m].expenses;
            const pct = inc > 0 ? (exp / inc) * 100 : 0;
            if (inc > 0 || exp > 0) {
                sumPctMonths += pct;
                countPctMonths++;
            }
            const pctText = (inc > 0 || exp > 0) ? `${pct.toFixed(1)}%` : '<span class="text-slate-400 dark:text-slate-600">0.0%</span>';
            const warnClass = pct > 100 ? 'text-rose-600 dark:text-rose-400 font-semibold' : '';
            html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap ${warnClass}">${pctText}</td>`;
        }
        const avgPct = countPctMonths > 0 ? (sumPctMonths / countPctMonths) : 0;
        html += `<td class="${summaryTd} font-semibold text-slate-900 dark:text-slate-100">${pctTotal.toFixed(1)}%</td>`;
        html += `<td class="${summaryTdMedia}">${avgPct.toFixed(1)}%</td></tr>`;

        // Fila PREVISIÓN DE NÓMINA (desde pestaña Nóminas)
        const prevArray = stats.payrollForecast || Array(12).fill(0);
        let prevSum = 0;
        let prevCount = 0;
        prevArray.forEach(v => {
            prevSum += v;
            if (v > 0) prevCount++;
        });
        const prevAvg = prevCount > 0 ? (prevSum / prevCount) : 0;
        html += `<tr class="bg-indigo-50/40 dark:bg-indigo-950/20 text-xs text-indigo-900 dark:text-indigo-200">
            <td class="px-3 py-2 text-xs ${stickyLeftSize} bg-indigo-50/80 dark:bg-slate-900 border-r border-indigo-200/70 dark:border-slate-800 truncate font-medium" title="Previsión neta de nóminas por mes">
                PREVISIÓN NÓMINA
            </td>`;
        for (let m = 0; m < 12; m++) {
            const amt = prevArray[m];
            html += `<td class="px-2 py-2 text-xs font-mono tabular-nums text-right whitespace-nowrap text-indigo-700 dark:text-indigo-300 font-medium">${this.formatCellAmount(amt, { mutedZero: true })}</td>`;
        }
        html += `<td class="${summaryTd} font-semibold text-indigo-700 dark:text-indigo-300">${this.formatCellAmount(prevSum, { mutedZero: true })}</td>`;
        html += `<td class="${summaryTdMedia} font-medium">${this.formatCellAmount(prevAvg, { mutedZero: true })}</td></tr>`;

        tbody.innerHTML = html;

        const searchEl = document.getElementById('anioSearchInput');
        if (searchEl && searchEl.value !== (this.anioSearchQuery || '')) {
            searchEl.value = this.anioSearchQuery || '';
        }
        this.applyAnnualTableFilter();
        this.bindTableCrosshairHover(tbody.closest('table'));

        tbody.querySelectorAll('.annual-cell').forEach(cell => {
            cell.addEventListener('click', () => {
                this.openAnnualCellDetail(
                    cell.dataset.group,
                    cell.dataset.line,
                    parseInt(cell.dataset.month, 10),
                    cell.dataset.type || 'expense'
                );
            });
        });

        tbody.querySelectorAll('.annual-collapse-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleAnnualGroup(btn.dataset.groupId);
            });
        });

        tbody.querySelectorAll('.annual-group-row').forEach(row => {
            row.addEventListener('click', (e) => {
                if (e.target.closest('.annual-collapse-btn')) return;
                this.toggleAnnualGroup(row.dataset.groupId);
            });
        });

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    bindTableCrosshairHover(table) {
        if (!table || table.dataset.crosshairBound === '1') return;
        table.dataset.crosshairBound = '1';
        let activeRow = null;
        let activeCell = null;
        let activeColIdx = -1;

        const clearHighlight = () => {
            if (activeRow) {
                activeRow.classList.remove('table-row-hover');
                activeRow = null;
            }
            if (activeCell) {
                activeCell.classList.remove('table-cell-hover');
                activeCell = null;
            }
            if (activeColIdx >= 0) {
                table.querySelectorAll('.table-col-hover').forEach(el => el.classList.remove('table-col-hover'));
                activeColIdx = -1;
            }
        };

        table.addEventListener('mouseover', (e) => {
            const cell = e.target.closest('tbody td');
            if (!cell || !table.contains(cell)) {
                clearHighlight();
                return;
            }
            const row = cell.parentElement;
            if (!row || (cell.colSpan && cell.colSpan > 1)) {
                clearHighlight();
                return;
            }
            const colIdx = cell.cellIndex;
            if (activeCell !== cell) {
                if (activeCell) activeCell.classList.remove('table-cell-hover');
                activeCell = cell;
                if (colIdx > 0) cell.classList.add('table-cell-hover');
            }
            if (activeRow !== row) {
                if (activeRow) activeRow.classList.remove('table-row-hover');
                activeRow = row;
                row.classList.add('table-row-hover');
            }
            if (activeColIdx !== colIdx) {
                table.querySelectorAll('.table-col-hover').forEach(el => el.classList.remove('table-col-hover'));
                activeColIdx = colIdx;
                if (colIdx > 0) {
                    const hdrCells = table.querySelectorAll('thead tr th');
                    if (hdrCells[colIdx]) hdrCells[colIdx].classList.add('table-col-hover');
                    table.querySelectorAll('tbody tr').forEach((tr) => {
                        if (tr.classList.contains('hidden')) return;
                        const c = tr.children[colIdx];
                        if (c && (!c.colSpan || c.colSpan === 1)) c.classList.add('table-col-hover');
                    });
                }
            }
        });

        table.addEventListener('mouseleave', clearHighlight);
    }

    applyAnnualTableFilter() {
        const tbody = document.getElementById('anioTableBody');
        if (!tbody) return;
        const query = (this.anioSearchQuery || '').trim().toLowerCase();
        const groupRows = [...tbody.querySelectorAll('.annual-group-row')];
        if (!query) {
            groupRows.forEach((gRow) => {
                gRow.classList.remove('hidden');
                const gid = gRow.dataset.groupId;
                const collapsed = this.collapsedAnnualGroups.has(gid);
                tbody.querySelectorAll(`.annual-line-row[data-group-id="${gid}"]`).forEach((lRow) => {
                    lRow.classList.toggle('hidden', collapsed);
                });
            });
            return;
        }

        groupRows.forEach((gRow) => {
            const gid = gRow.dataset.groupId;
            const gMatch = (gRow.dataset.filterLabel || '').includes(query);
            const lines = [...tbody.querySelectorAll(`.annual-line-row[data-group-id="${gid}"]`)];
            let anyLineMatch = false;
            lines.forEach((lRow) => {
                const match = gMatch || (lRow.dataset.filterLabel || '').includes(query);
                lRow.classList.toggle('hidden', !match);
                if (match) anyLineMatch = true;
            });
            gRow.classList.toggle('hidden', !gMatch && !anyLineMatch);
        });
    }

    expandAllAnnualGroups() {
        this.collapsedAnnualGroups.clear();
        this.applyAnnualTableFilter();
        const tbody = document.getElementById('anioTableBody');
        tbody?.querySelectorAll('.annual-collapse-btn').forEach((btn) => {
            btn.innerHTML = '<i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>';
        });
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    collapseAllAnnualGroups() {
        const tbody = document.getElementById('anioTableBody');
        tbody?.querySelectorAll('.annual-group-row').forEach((row) => {
            if (row.dataset.groupId) this.collapsedAnnualGroups.add(row.dataset.groupId);
        });
        this.applyAnnualTableFilter();
        tbody?.querySelectorAll('.annual-collapse-btn').forEach((btn) => {
            btn.innerHTML = '<i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>';
        });
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    applyNominasSheetFilter() {
        const wrap = document.getElementById('nominasSheetWrap');
        if (!wrap) return;
        const query = (this.nominasSheetSearchQuery || '').trim().toLowerCase();
        const hdrs = [...wrap.querySelectorAll('tr[data-nominas-sec-hdr]')];
        const rows = [...wrap.querySelectorAll('tr[data-nominas-sec-row]')];
        const emptyRow = document.getElementById('nominasSheetEmptyRow');

        if (!query) {
            hdrs.forEach((h) => h.classList.remove('hidden'));
            rows.forEach((r) => {
                const secId = r.dataset.nominasSecRow;
                const hidden = secId === 'params'
                    ? !this.nominasSheetShowParams
                    : Boolean(this.nominasSheetCollapsed?.[secId]);
                r.classList.toggle('hidden', hidden);
            });
            emptyRow?.classList.add('hidden');
            return;
        }

        let totalVisible = 0;
        hdrs.forEach((h) => {
            const secId = h.dataset.nominasSecHdr;
            const secRows = rows.filter((r) => r.dataset.nominasSecRow === secId);
            let secMatches = 0;
            secRows.forEach((r) => {
                const match = (r.dataset.nominasLabel || '').includes(query);
                r.classList.toggle('hidden', !match);
                if (match) secMatches++;
            });
            h.classList.toggle('hidden', secMatches === 0);
            totalVisible += secMatches;
        });
        emptyRow?.classList.toggle('hidden', totalVisible > 0);
    }

    toggleAnnualGroup(groupId) {
        if (this.collapsedAnnualGroups.has(groupId)) {
            this.collapsedAnnualGroups.delete(groupId);
        } else {
            this.collapsedAnnualGroups.add(groupId);
        }
        const tbody = document.getElementById('anioTableBody');
        if (!tbody) return;
        const collapsed = this.collapsedAnnualGroups.has(groupId);
        tbody.querySelectorAll(`.annual-line-row[data-group-id="${groupId}"]`).forEach(row => {
            row.classList.toggle('hidden', collapsed);
        });
        const btn = tbody.querySelector(`.annual-collapse-btn[data-group-id="${groupId}"]`);
        if (btn) {
            btn.innerHTML = `<i data-lucide="${collapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5"></i>`;
            setTimeout(() => lucide.createIcons(), 30);
        }
    }

    escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    closeAnnualCellModal() {
        const modal = document.getElementById('annualCellModal');
        if (modal) modal.classList.add('hidden');
        this._annualCellContext = null;
        const pick = document.getElementById('annualCellPick');
        const noteEdit = document.getElementById('annualCellNoteEdit');
        const amountEdit = document.getElementById('annualCellAmountEdit');
        if (pick) pick.classList.add('hidden');
        if (noteEdit) noteEdit.classList.add('hidden');
        if (amountEdit) amountEdit.classList.add('hidden');
    }

    async openAnnualCellDetail(groupId, lineId, monthIndex, cellType = 'expense') {
        const isIncome = cellType === 'income' || groupId === '__ingresos__';
        const year = this.currentYear;
        const start = new Date(year, monthIndex, 1);
        const end = new Date(year, monthIndex + 1, 0, 23, 59, 59);
        const txs = (await this.db.getTransactionsByDateRange(start, end))
            .filter((t) => {
                if (t.isClosingAdjustment || t.isTransfer) return false;
                if (isIncome) {
                    return t.type === 'income' && (t.category || 'sin_categoria') === lineId;
                }
                return t.type === 'expense' && t.category === groupId && (t.subcategory || '_sin_partida') === lineId;
            });

        const monthName = start.toLocaleDateString('es-ES', { month: 'long' });
        let lineName = lineId;
        if (isIncome) {
            const incomeCats = await this.categoriesManager.getIncomeCategories(this.db);
            const found = incomeCats.find((c) => c.id === lineId);
            if (found?.name) lineName = found.name;
            else if (lineId === 'sin_categoria') lineName = 'Sin categoría';
        } else {
            for (const g of this.categoriesManager.defaultCategories) {
                const sub = g.subcategories.find(s => s.id === lineId);
                if (sub) { lineName = sub.name; break; }
            }
            const live = await this.categoriesManager.getCategoryById(this.db, lineId);
            if (live?.name) lineName = live.name;
        }

        this._annualCellContext = {
            groupId,
            lineId,
            monthIndex,
            year,
            end,
            txs,
            lineName,
            monthName,
            cellType: isIncome ? 'income' : 'expense'
        };

        const modal = document.getElementById('annualCellModal');
        const titleEl = document.getElementById('annualCellTitle');
        const listEl = document.getElementById('annualCellList');
        const pick = document.getElementById('annualCellPick');
        const noteEdit = document.getElementById('annualCellNoteEdit');
        const amountEdit = document.getElementById('annualCellAmountEdit');
        const amountBtn = document.getElementById('annualCellAmountBtn');
        const editBtn = document.getElementById('annualCellEditBtn');
        const noteBtn = document.getElementById('annualCellNoteBtn');
        const openRecBtn = document.getElementById('annualCellOpenRecBtn');
        const deleteBtn = document.getElementById('annualCellDeleteBtn');
        const addBtn = document.getElementById('annualCellAddBtn');

        if (!modal || !titleEl || !listEl) return;

        titleEl.textContent = `${lineName} · ${monthName} ${year}`;
        listEl.innerHTML = txs.length
            ? txs.map(t => {
                const note = t.description || t.observations || '';
                const share = this.getUserShareAmount(t);
                const full = parseFloat(t.amount) || 0;
                const shareHint = Math.abs(share - full) > 0.001
                    ? ` <span class="text-xs text-pink-600 dark:text-pink-400">(tuyos ${this.formatCurrency(share)})</span>`
                    : '';
                const recTag = t.recurrenceId
                    ? ' <span class="text-[11px] font-medium text-blue-600 dark:text-blue-400">· recurrente</span>'
                    : '';
                return `<div class="py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span class="font-medium font-mono tabular-nums text-slate-800 dark:text-slate-100">${this.formatDate(t.date)}: ${this.formatCurrency(full)}${shareHint}${recTag}</span>
                    ${note ? `<span class="block text-xs text-slate-500 dark:text-slate-400">${this.escapeHtml(note)}</span>` : ''}
                </div>`;
            }).join('')
            : '<p class="text-slate-500 dark:text-slate-400">Sin movimientos este mes.</p>';

        if (pick) pick.classList.add('hidden');
        if (noteEdit) noteEdit.classList.add('hidden');
        if (amountEdit) amountEdit.classList.add('hidden');
        if (amountBtn) amountBtn.classList.toggle('hidden', txs.length === 0);
        if (editBtn) {
            editBtn.classList.toggle('hidden', txs.length === 0);
            editBtn.textContent = isIncome ? 'Modificar ingreso completo' : 'Modificar gasto completo';
        }
        if (noteBtn) noteBtn.classList.toggle('hidden', txs.length === 0);
        const firstRecTx = txs.find(t => t.recurrenceId);
        if (openRecBtn) openRecBtn.classList.toggle('hidden', !firstRecTx);
        if (deleteBtn) {
            deleteBtn.classList.toggle('hidden', txs.length === 0);
            deleteBtn.textContent = isIncome ? 'Eliminar ingreso' : 'Eliminar gasto';
        }
        if (addBtn) addBtn.textContent = isIncome ? 'Añadir ingreso' : 'Añadir gasto';

        const bindOnce = (id, handler) => {
            const el = document.getElementById(id);
            if (!el) return;
            const clone = el.cloneNode(true);
            el.parentNode.replaceChild(clone, el);
            clone.addEventListener('click', handler);
        };

        bindOnce('annualCellCloseBtn', () => this.closeAnnualCellModal());
        bindOnce('annualCellCancelBtn', () => this.closeAnnualCellModal());
        bindOnce('annualCellAddBtn', () => this.annualCellAddExpense());
        bindOnce('annualCellAmountBtn', () => this.annualCellStartAmountEdit());
        bindOnce('annualCellEditBtn', () => this.annualCellStartEdit());
        bindOnce('annualCellNoteBtn', () => this.annualCellStartNoteEdit());
        bindOnce('annualCellDeleteBtn', () => this.annualCellStartDelete());
        bindOnce('annualCellSaveNoteBtn', () => this.annualCellSaveNote());
        bindOnce('annualCellSaveAmountBtn', () => this.annualCellSaveAmount());
        bindOnce('annualCellOpenRecBtn', () => {
            const select = document.getElementById('annualCellSelect');
            const selectedTx = txs.find(t => String(t.id) === String(select?.value)) || firstRecTx;
            const recId = selectedTx?.recurrenceId || firstRecTx?.recurrenceId || null;
            this.closeAnnualCellModal();
            this.openRecurrentesModal(recId);
        });

        modal.onclick = (e) => { if (e.target === modal) this.closeAnnualCellModal(); };
        modal.classList.remove('hidden');
        setTimeout(() => lucide.createIcons(), 50);
    }

    async annualCellAddExpense() {
        const ctx = this._annualCellContext;
        if (!ctx) return;
        this.closeAnnualCellModal();
        this.returnToViewAfterMovement = 'anio';
        await this.showView('registro');
        this.cancelEditMovement();

        if (ctx.cellType === 'income') {
            const ingresoRadio = document.querySelector('input[name="tipoMovimiento"][value="ingreso"]');
            if (ingresoRadio) {
                ingresoRadio.checked = true;
                this.toggleMovementFields('ingreso');
            }
            const tipoIngreso = document.getElementById('movimientoTipoIngreso');
            if (tipoIngreso) tipoIngreso.value = ctx.lineId;
            this.renderRegistroIncomePicker();
            this.syncRegistroPickerSelection();
        } else {
            const gastoRadio = document.querySelector('input[name="tipoMovimiento"][value="gasto"]');
            if (gastoRadio) {
                gastoRadio.checked = true;
                this.toggleMovementFields('gasto');
            }
            const catEl = document.getElementById('movimientoCategoria');
            if (catEl) catEl.value = ctx.groupId;
            await this.updateSubcategorySelector('movimientoSubcategoria', ctx.groupId, 'expense');
            const subEl = document.getElementById('movimientoSubcategoria');
            if (subEl) subEl.value = ctx.lineId;
            this.renderRegistroGroupPicker();
            this.renderRegistroPartidaPicker();
            this.syncRegistroPickerSelection();
            this.syncPeajePanelVisibility();
        }
        const fecha = document.getElementById('movimientoFecha');
        if (fecha) {
            const mid = new Date(ctx.year, ctx.monthIndex, Math.min(15, ctx.end.getDate()));
            fecha.value = this.db.toLocalDateStr(mid);
        }
        document.getElementById('movimientoImporte')?.focus();
    }

    annualCellPopulateSelect() {
        const ctx = this._annualCellContext;
        const pick = document.getElementById('annualCellPick');
        const select = document.getElementById('annualCellSelect');
        if (!ctx || !pick || !select) return;
        select.innerHTML = ctx.txs.map(t => {
            const note = (t.description || t.observations || '').trim();
            const label = `${this.formatDate(t.date)} · ${this.formatCurrency(t.amount)}${note ? ' — ' + note : ''}`;
            return `<option value="${t.id}">${this.escapeHtml(label)}</option>`;
        }).join('');
        if (ctx.txs.length > 0) {
            select.value = String(ctx.txs[0].id);
        }
        pick.classList.remove('hidden');
    }

    async annualCellStartEdit() {
        const ctx = this._annualCellContext;
        if (!ctx?.txs?.length) return;
        if (ctx.txs.length === 1) {
            this.closeAnnualCellModal();
            this.returnToViewAfterMovement = 'anio';
            await this.editTransaction(ctx.txs[0].id);
            return;
        }
        this.annualCellPopulateSelect();
        document.getElementById('annualCellNoteEdit')?.classList.add('hidden');
        document.getElementById('annualCellAmountEdit')?.classList.add('hidden');
        const deleteBtn = document.getElementById('annualCellDeleteBtn');
        if (deleteBtn) {
            deleteBtn.textContent = ctx.cellType === 'income' ? 'Eliminar ingreso' : 'Eliminar gasto';
            deleteBtn.onclick = () => this.annualCellStartDelete();
        }
        const select = document.getElementById('annualCellSelect');
        if (!select) return;
        const go = async () => {
            const tx = ctx.txs.find(t => String(t.id) === String(select.value));
            const id = tx ? tx.id : parseInt(select.value, 10);
            this.closeAnnualCellModal();
            this.returnToViewAfterMovement = 'anio';
            await this.editTransaction(id);
        };
        select.onchange = go;
        const editBtn = document.getElementById('annualCellEditBtn');
        if (editBtn) {
            editBtn.textContent = 'Abrir seleccionado';
            editBtn.onclick = go;
        }
    }

    async annualCellStartDelete() {
        const ctx = this._annualCellContext;
        if (!ctx?.txs?.length) return;
        if (ctx.txs.length === 1) {
            const deleted = await this.deleteTransaction(ctx.txs[0].id);
            if (deleted) this.closeAnnualCellModal();
            return;
        }
        this.annualCellPopulateSelect();
        document.getElementById('annualCellNoteEdit')?.classList.add('hidden');
        document.getElementById('annualCellAmountEdit')?.classList.add('hidden');
        const editBtn = document.getElementById('annualCellEditBtn');
        if (editBtn) {
            editBtn.textContent = ctx.cellType === 'income' ? 'Modificar ingreso completo' : 'Modificar gasto completo';
            editBtn.onclick = () => this.annualCellStartEdit();
        }
        const select = document.getElementById('annualCellSelect');
        const deleteBtn = document.getElementById('annualCellDeleteBtn');
        if (!select || !deleteBtn) return;
        select.onchange = null;
        deleteBtn.textContent = 'Eliminar seleccionado';
        deleteBtn.onclick = async () => {
            const tx = ctx.txs.find(t => String(t.id) === String(select.value));
            const id = tx ? tx.id : parseInt(select.value, 10);
            const deleted = await this.deleteTransaction(id);
            if (deleted) this.closeAnnualCellModal();
        };
    }

    annualCellStartNoteEdit() {
        const ctx = this._annualCellContext;
        if (!ctx?.txs?.length) return;
        this.annualCellPopulateSelect();
        document.getElementById('annualCellAmountEdit')?.classList.add('hidden');
        const noteEdit = document.getElementById('annualCellNoteEdit');
        const noteInput = document.getElementById('annualCellNoteInput');
        const select = document.getElementById('annualCellSelect');
        if (!noteEdit || !noteInput || !select) return;
        const editBtn = document.getElementById('annualCellEditBtn');
        if (editBtn) {
            editBtn.textContent = ctx.cellType === 'income' ? 'Modificar ingreso completo' : 'Modificar gasto completo';
            editBtn.onclick = () => this.annualCellStartEdit();
        }
        const deleteBtn = document.getElementById('annualCellDeleteBtn');
        if (deleteBtn) {
            deleteBtn.textContent = ctx.cellType === 'income' ? 'Eliminar ingreso' : 'Eliminar gasto';
            deleteBtn.onclick = () => this.annualCellStartDelete();
        }
        noteEdit.classList.remove('hidden');
        const syncNote = () => {
            const tx = ctx.txs.find(t => String(t.id) === String(select.value));
            noteInput.value = tx?.description || tx?.observations || '';
        };
        select.onchange = syncNote;
        syncNote();
    }

    async annualCellSaveNote() {
        const ctx = this._annualCellContext;
        const select = document.getElementById('annualCellSelect');
        const noteInput = document.getElementById('annualCellNoteInput');
        if (!ctx || !select || !noteInput) return;
        const tx = this.state.transactions.find(t => String(t.id) === String(select.value))
            || ctx.txs.find(t => String(t.id) === String(select.value));
        if (!tx) {
            this.showToast('Movimiento no encontrado', 'error');
            return;
        }
        const updated = { ...tx, description: noteInput.value.trim() };
        await this.db.update('transactions', updated);
        const idx = this.state.transactions.findIndex(t => String(t.id) === String(tx.id));
        if (idx >= 0) this.state.transactions[idx] = updated;
        this.closeAnnualCellModal();
        await this.refreshCurrentView();
        this.showToast('Nota actualizada', 'success');
        this.notifyDriveDataChanged();
    }

    annualCellMatchCategoryLine(t, ctx) {
        if (!t || t.isClosingAdjustment || t.isTransfer) return false;
        if (ctx.cellType === 'income') {
            return t.type === 'income' && (t.category || 'sin_categoria') === ctx.lineId;
        }
        return t.type === 'expense' && t.category === ctx.groupId && (t.subcategory || '_sin_partida') === ctx.lineId;
    }

    annualCellStartAmountEdit() {
        const ctx = this._annualCellContext;
        if (!ctx?.txs?.length) return;
        this.annualCellPopulateSelect();
        document.getElementById('annualCellNoteEdit')?.classList.add('hidden');
        const amountEdit = document.getElementById('annualCellAmountEdit');
        const amountInput = document.getElementById('annualCellAmountInput');
        const scopeSelect = document.getElementById('annualCellAmountScope');
        const scopeHint = document.getElementById('annualCellAmountScopeHint');
        const select = document.getElementById('annualCellSelect');
        const openRecBtn = document.getElementById('annualCellOpenRecBtn');
        if (!amountEdit || !amountInput || !scopeSelect || !select) return;

        const updateScopeOptions = () => {
            const tx = ctx.txs.find(t => String(t.id) === String(select.value)) || ctx.txs[0];
            amountInput.value = tx?.amount != null ? String(tx.amount) : '';

            const seriesOpt = scopeSelect.querySelector('option[value="series_from_month"]');
            const hasSeries = !!tx?.recurrenceId;
            if (seriesOpt) {
                seriesOpt.hidden = !hasSeries;
                seriesOpt.disabled = !hasSeries;
            }
            if (openRecBtn) {
                openRecBtn.classList.toggle('hidden', !hasSeries);
            }

            const forwardMatches = (this.state.transactions || []).filter((t) => {
                if (!this.annualCellMatchCategoryLine(t, ctx)) return false;
                const p = this.getLocalDateParts(t.date);
                return p.year === ctx.year && p.monthIndex >= ctx.monthIndex;
            });

            if (hasSeries) {
                scopeSelect.value = 'series_from_month';
            } else if (forwardMatches.length > 1) {
                scopeSelect.value = 'year_forward_update';
            } else {
                scopeSelect.value = 'only_this';
            }
            updateHint();
        };

        const updateHint = () => {
            if (!scopeHint) return;
            const tx = ctx.txs.find(t => String(t.id) === String(select.value)) || ctx.txs[0];
            const scope = scopeSelect.value;
            const monthYm = `${ctx.year}-${String(ctx.monthIndex + 1).padStart(2, '0')}`;
            if (scope === 'only_this') {
                scopeHint.textContent = `Modifica únicamente el apunte seleccionado en ${ctx.monthName} ${ctx.year}.`;
            } else if (scope === 'series_from_month' && tx?.recurrenceId) {
                const count = (this.state.transactions || []).filter(
                    t => t.recurrenceId === tx.recurrenceId && !t.isTransfer && this.db.toLocalDateStr(t.date).slice(0, 7) >= monthYm
                ).length;
                scopeHint.textContent = `Actualiza ${count} cuota(s) de la serie desde ${monthYm} en adelante.`;
            } else if (scope === 'year_forward_update') {
                const count = (this.state.transactions || []).filter((t) => {
                    if (!this.annualCellMatchCategoryLine(t, ctx)) return false;
                    const p = this.getLocalDateParts(t.date);
                    return p.year === ctx.year && p.monthIndex >= ctx.monthIndex;
                }).length;
                scopeHint.textContent = `Actualiza los ${count} apuntes existentes de esta partida entre ${ctx.monthName} y diciembre ${ctx.year}.`;
            } else {
                const remainingMonths = 12 - ctx.monthIndex;
                scopeHint.textContent = `Fija el nuevo importe en los ${remainingMonths} meses (${ctx.monthName}–dic ${ctx.year}), creando los meses vacíos.`;
            }
        };

        amountEdit.classList.remove('hidden');
        select.onchange = updateScopeOptions;
        scopeSelect.onchange = updateHint;
        updateScopeOptions();
        amountInput.focus();
    }

    async annualCellSaveAmount() {
        const ctx = this._annualCellContext;
        const select = document.getElementById('annualCellSelect');
        const amountInput = document.getElementById('annualCellAmountInput');
        const scopeSelect = document.getElementById('annualCellAmountScope');
        if (!ctx || !select || !amountInput || !scopeSelect) return;

        const rawVal = parseFloat(amountInput.value);
        if (!Number.isFinite(rawVal) || rawVal <= 0) {
            this.showToast('Introduce un importe válido mayor que 0', 'error');
            amountInput.focus();
            return;
        }
        const rounded = Math.round(rawVal * 100) / 100;

        const tx = this.state.transactions.find(t => String(t.id) === String(select.value))
            || ctx.txs.find(t => String(t.id) === String(select.value));
        if (!tx) {
            this.showToast('Movimiento no encontrado', 'error');
            return;
        }

        const scope = scopeSelect.value;
        const monthYm = `${ctx.year}-${String(ctx.monthIndex + 1).padStart(2, '0')}`;

        if (scope === 'series_from_month' && tx.recurrenceId) {
            const count = await this.updateRecurringSeriesAmount(tx.recurrenceId, {
                fromMonth: monthYm,
                scope: 'from_month',
                newAmount: rounded,
                silent: true
            });
            this.closeAnnualCellModal();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
            this.showToast(`Serie actualizada desde ${ctx.monthName} (${count} cuota(s) a ${this.formatCurrency(rounded)})`, 'success');
            return;
        }

        if (scope === 'only_this') {
            const updated = { ...tx, amount: rounded };
            await this.db.update('transactions', updated);
            const idx = this.state.transactions.findIndex(t => String(t.id) === String(tx.id));
            if (idx >= 0) this.state.transactions[idx] = updated;
            this.closeAnnualCellModal();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
            this.showToast(`Importe actualizado a ${this.formatCurrency(rounded)}`, 'success');
            return;
        }

        // year_forward_update or year_forward_fill
        let updatedCount = 0;
        let createdCount = 0;
        const monthsWithEntries = new Set();

        for (let i = 0; i < this.state.transactions.length; i++) {
            const t = this.state.transactions[i];
            if (!this.annualCellMatchCategoryLine(t, ctx)) continue;
            const p = this.getLocalDateParts(t.date);
            if (p.year === ctx.year && p.monthIndex >= ctx.monthIndex) {
                monthsWithEntries.add(p.monthIndex);
                const nextTx = { ...t, amount: rounded };
                await this.db.update('transactions', nextTx);
                this.state.transactions[i] = nextTx;
                updatedCount++;
            }
        }

        if (scope === 'year_forward_fill') {
            const baseDay = this.getLocalDateParts(tx.date).day || 15;
            for (let m = ctx.monthIndex; m < 12; m++) {
                if (monthsWithEntries.has(m)) continue;
                const maxDay = new Date(ctx.year, m + 1, 0).getDate();
                const day = Math.min(baseDay, maxDay);
                const dateStr = `${ctx.year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const cloned = {
                    ...tx,
                    date: dateStr,
                    amount: rounded,
                    recurring: false,
                    recurrenceId: null,
                    recurrenceIndex: 0,
                    timestamp: new Date().toISOString()
                };
                delete cloned.id;
                const newId = await this.db.add('transactions', cloned);
                cloned.id = newId;
                this.state.transactions.push(cloned);
                createdCount++;
            }
        }

        this.closeAnnualCellModal();
        await this.refreshCurrentView();
        this.notifyDriveDataChanged();
        const msg = createdCount > 0
            ? `Actualizados ${updatedCount} apuntes y creados ${createdCount} meses hasta diciembre (${this.formatCurrency(rounded)})`
            : `Actualizados ${updatedCount} apunte(s) desde ${ctx.monthName} a ${this.formatCurrency(rounded)}`;
        this.showToast(msg, 'success');
    }

    async loadRecentTransactions() {
        try {
            const categories = await this.categoriesManager.getAllCategoriesFlat(this.db);
            const accounts = this.state.accounts.length
                ? this.state.accounts
                : await this.accountsManager.getAccounts(this.db);
            const accountName = (id) => accounts.find(a => String(a.id) === String(id))?.name || 'Cuenta';

            const txSortKey = (t) => {
                const ts = t.timestamp ? Date.parse(t.timestamp) : NaN;
                const id = typeof t.id === 'number' ? t.id : parseInt(t.id, 10) || 0;
                return {
                    ts: Number.isFinite(ts) ? ts : id,
                    id
                };
            };
            const byNewestFirst = (a, b) => {
                const A = txSortKey(a);
                const B = txSortKey(b);
                if (A.ts !== B.ts) return B.ts - A.ts;
                return B.id - A.id;
            };

            const sorted = [...this.state.transactions]
                .filter(t => !t.isClosingAdjustment)
                .sort(byNewestFirst);

            // Una entrada por transferencia (par) y por serie recurrente
            const seenSeries = new Set();
            const seenTransfers = new Set();
            const unique = [];
            const introTs = (t) => txSortKey(t).ts;

            for (const t of sorted) {
                if (t.isTransfer && t.transferId) {
                    if (t.recurrenceId) {
                        if (seenSeries.has(t.recurrenceId)) continue;
                        seenSeries.add(t.recurrenceId);
                        const series = sorted.filter(x => x.recurrenceId === t.recurrenceId);
                        const out = series.find(x => x.transferRole === 'out' && (x.recurrenceIndex ?? 0) === 0)
                            || series.find(x => x.transferRole === 'out')
                            || t;
                        out._listIntroTs = Math.max(...series.map(introTs));
                        unique.push(out);
                    } else {
                        if (seenTransfers.has(t.transferId)) continue;
                        seenTransfers.add(t.transferId);
                        const out = sorted.find(x => x.transferId === t.transferId && x.transferRole === 'out') || t;
                        out._listIntroTs = introTs(out);
                        unique.push(out);
                    }
                } else if (t.recurrenceId) {
                    if (seenSeries.has(t.recurrenceId)) continue;
                    seenSeries.add(t.recurrenceId);
                    const series = sorted.filter(x => x.recurrenceId === t.recurrenceId && !x.isTransfer);
                    const represent = series.find(x => (x.recurrenceIndex ?? 0) === 0) || t;
                    represent._listIntroTs = Math.max(...series.map(introTs), introTs(t));
                    unique.push(represent);
                } else {
                    t._listIntroTs = introTs(t);
                    unique.push(t);
                }
            }

            unique.sort((a, b) => {
                const A = a._listIntroTs ?? introTs(a);
                const B = b._listIntroTs ?? introTs(b);
                if (A !== B) return B - A;
                return (b.id || 0) - (a.id || 0);
            });
            unique.forEach((t) => { delete t._listIntroTs; });

            const filter = this.recentTxFilter || 'all';
            const query = (this.recentTxSearchQuery || '').trim().toLowerCase();

            const filtered = unique.filter((transaction) => {
                const isTransfer = !!transaction.isTransfer;
                if (filter === 'expense' && (isTransfer || transaction.type !== 'expense')) return false;
                if (filter === 'income' && (isTransfer || transaction.type !== 'income')) return false;
                if (!query) return true;

                const cat = categories.find(c => c.id === transaction.subcategory)
                    || categories.find(c => c.id === transaction.category);
                const parent = categories.find(c => c.id === transaction.category && !c.isSubcategory);
                const haystack = [
                    cat?.name,
                    parent?.name,
                    transaction.description,
                    transaction.observations,
                    isTransfer ? accountName(transaction.fromAccountId) : accountName(transaction.accountId),
                    isTransfer ? accountName(transaction.toAccountId) : ''
                ].filter(Boolean).join(' ').toLowerCase();
                return haystack.includes(query);
            });

            const isFiltered = Boolean(query) || filter !== 'all';
            const maxVisible = (isFiltered || this.recentTxShowAll) ? 20 : 5;
            const displayed = filtered.slice(0, maxVisible);

            const countEl = document.getElementById('recentTxCount');
            if (countEl) {
                countEl.textContent = filtered.length
                    ? (displayed.length < filtered.length ? `${displayed.length} de ${filtered.length}` : `${filtered.length}`)
                    : '0';
            }

            const footerEl = document.getElementById('recentTxFooter');
            const footerHintEl = document.getElementById('recentTxFooterHint');
            const toggleAllBtn = document.getElementById('recentTxToggleAllBtn');
            if (footerEl) {
                const showFooter = !isFiltered && filtered.length > 5;
                footerEl.classList.toggle('hidden', !showFooter);
                if (showFooter) {
                    if (footerHintEl) {
                        footerHintEl.textContent = this.recentTxShowAll
                            ? `Mostrando ${displayed.length} recientes`
                            : `Compactado a los 5 más recientes`;
                    }
                    if (toggleAllBtn) {
                        toggleAllBtn.textContent = this.recentTxShowAll ? 'Compactar a 5' : `Ver ${Math.min(20, filtered.length)}`;
                    }
                }
            }

            const container = document.getElementById('recentTransactions');
            if (!container) return;

            if (displayed.length === 0) {
                container.innerHTML = `<p class="text-slate-500 dark:text-slate-400 text-sm text-center py-6">${
                    unique.length === 0
                        ? 'No hay movimientos aún. ¡Añade el primero!'
                        : 'Ningún movimiento coincide con el filtro.'
                }</p>`;
                return;
            }

            let html = '';
            displayed.forEach((transaction) => {
                const isTransfer = !!transaction.isTransfer;
                const isIncome = !isTransfer && transaction.type === 'income';
                const amountClass = isTransfer
                    ? 'text-blue-600 dark:text-blue-400'
                    : (isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
                const cat = categories.find(c => c.id === transaction.subcategory)
                    || categories.find(c => c.id === transaction.category);
                const parent = categories.find(c => c.id === transaction.category && !c.isSubcategory);

                let label;
                let displayAmount;
                let prefix = isIncome ? '+' : '-';

                if (isTransfer) {
                    const from = accountName(transaction.fromAccountId);
                    const to = accountName(transaction.toAccountId);
                    label = `${this.escapeHtml(from)} → ${this.escapeHtml(to)}`;
                    displayAmount = transaction.userAmount ?? transaction.amount;
                    prefix = '';
                    if (transaction.partnerTopUp > 0.005) {
                        label += ` <span class="text-xs font-normal text-blue-500">(total ${this.formatCurrency(transaction.transferRole === 'out' ? (transaction.userAmount + transaction.partnerTopUp) : transaction.amount)})</span>`;
                    }
                } else {
                    label = this.escapeHtml(cat?.name || transaction.description || transaction.category);
                    displayAmount = this.getUserShareAmount(transaction);
                }

                const recurLabel = transaction.recurring
                    ? ({ weekly: 'semanal', monthly: 'mensual', quarterly: 'trimestral', yearly: 'anual' }[transaction.recurrenceFrequency] || 'recurrente')
                    : '';
                const jointPct = !isTransfer && transaction.type === 'expense'
                    ? this.resolveExpenseOwnershipPercent(transaction)
                    : 100;
                const jointMark = jointPct < 100
                    ? ` <span class="text-xs font-normal text-pink-600 dark:text-pink-400">· ${jointPct}%</span>`
                    : '';
                const transferMark = isTransfer
                    ? ` <span class="text-xs font-normal text-blue-600 dark:text-blue-400">· transfer.</span>`
                    : '';
                const noteText = (!isTransfer && transaction.description && transaction.description !== (cat?.name || ''))
                    ? ` · ${this.escapeHtml(transaction.description)}`
                    : '';
                const dotColor = isTransfer ? '#3b82f6' : (parent?.color || cat?.color || '#94a3b8');
                const txId = String(transaction.id);

                html += `
                    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 rounded-xl transition-colors">
                        <div class="flex items-start sm:items-center justify-between gap-2 min-w-0 flex-1">
                            <div class="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                                <span class="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 sm-mt-0" style="background:${dotColor}"></span>
                                <div class="min-w-0 flex-1">
                                    <p class="text-sm font-medium text-slate-900 dark:text-slate-100 wrap-anywhere">${label}${transaction.recurring ? ` <span class="text-xs font-normal text-blue-600 dark:text-blue-400">↻ ${recurLabel}</span>` : ''}${jointMark}${transferMark}</p>
                                    <p class="hidden sm:block text-xs text-slate-500 dark:text-slate-400 wrap-anywhere">${this.formatDate(transaction.date)}${parent && !isIncome && !isTransfer ? ' · ' + this.escapeHtml(parent.name) : ''}${noteText}</p>
                                </div>
                            </div>
                            <p class="sm:hidden text-sm font-mono tabular-nums font-semibold shrink-0 ${amountClass}">${prefix}${this.formatCurrency(Math.abs(displayAmount))}</p>
                        </div>
                        <div class="flex items-center justify-between sm:justify-end gap-2 pl-4 sm:pl-0 shrink-0">
                            <p class="sm:hidden text-xs text-slate-500 dark:text-slate-400 wrap-anywhere min-w-0 flex-1">${this.formatDate(transaction.date)}${parent && !isIncome && !isTransfer ? ' · ' + this.escapeHtml(parent.name) : ''}${noteText}</p>
                            <div class="flex items-center gap-1 shrink-0 ml-auto sm-ml-0">
                                <p class="hidden sm:block text-sm font-mono tabular-nums font-semibold mr-1 ${amountClass}">${prefix}${this.formatCurrency(Math.abs(displayAmount))}</p>
                                <button type="button" class="recent-dup-btn min-h-[44px] md:min-h-0 inline-flex items-center gap-1 px-2.5 md:px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 rounded-lg transition-colors" data-id="${this.escapeHtml(txId)}" title="Repetir este movimiento">
                                    <i data-lucide="repeat-2" class="w-3.5 h-3.5"></i>
                                    <span>Repetir</span>
                                </button>
                                <button type="button" class="recent-edit-btn min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors" data-id="${this.escapeHtml(txId)}" title="Editar">
                                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" class="recent-del-btn min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors" data-id="${this.escapeHtml(txId)}" title="Eliminar">
                                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;
            const resolveTxId = (rawId) => {
                const match = displayed.find(t => String(t.id) === String(rawId));
                return match ? match.id : rawId;
            };
            container.querySelectorAll('.recent-dup-btn').forEach(btn => {
                btn.addEventListener('click', () => this.duplicateTransaction(resolveTxId(btn.dataset.id)));
            });
            container.querySelectorAll('.recent-edit-btn').forEach(btn => {
                btn.addEventListener('click', () => this.editTransaction(resolveTxId(btn.dataset.id)));
            });
            container.querySelectorAll('.recent-del-btn').forEach(btn => {
                btn.addEventListener('click', () => this.deleteTransaction(resolveTxId(btn.dataset.id)));
            });
            if (typeof lucide !== 'undefined') lucide.createIcons();
        } catch (error) {
            console.error('Error cargando transacciones recientes:', error);
        }
    }

    async deleteTransaction(id) {
        try {
            const tx = this.state.transactions.find(t => t.id === id);
            const isTransfer = !!tx?.isTransfer && tx.transferId;
            const ok = await this.showConfirm({
                title: isTransfer ? 'Eliminar transferencia' : 'Eliminar movimiento',
                message: isTransfer
                    ? '¿Eliminar esta transferencia (origen y destino)?'
                    : '¿Eliminar este movimiento?',
                confirmLabel: 'Eliminar',
                danger: true
            });
            if (!ok) return false;

            if (isTransfer) {
                const removedLegs = this.state.transactions
                    .filter(t => t.transferId === tx.transferId)
                    .map(t => ({ ...t }));
                await this.deleteTransferPair(tx.transferId);
                if (removedLegs.length) {
                    this._undoStack.push({ type: 'restore_txs', items: removedLegs });
                }
            } else {
                const removed = tx ? [{ ...tx }] : [];
                await this.db.delete('transactions', id);
                this.state.transactions = this.state.transactions.filter(t => t.id !== id);
                if (removed.length) {
                    this._undoStack.push({ type: 'restore_txs', items: removed });
                }
            }
            if (this._undoStack.length > 10) this._undoStack.shift();
            await this.refreshCurrentView();
            this.showToast(isTransfer ? 'Transferencia eliminada (Ctrl+Z para deshacer)' : 'Movimiento eliminado (Ctrl+Z para deshacer)', 'success');
            this.notifyDriveDataChanged();
            return true;
        } catch (error) {
            console.error('Error eliminando movimiento:', error);
            this.showToast('No se pudo eliminar', 'error');
            return false;
        }
    }

    getSettingValue(key, fallback = undefined) {
        if (!Array.isArray(this.state.settings)) return fallback;
        const row = this.state.settings.find((s) => s && s.key === key);
        return row !== undefined ? row.value : fallback;
    }

    async setSettingValue(key, value) {
        if (this.db) {
            await this.db.setSetting(key, value);
        }
        if (!Array.isArray(this.state.settings)) {
            this.state.settings = [];
        }
        const idx = this.state.settings.findIndex((s) => s && s.key === key);
        if (idx >= 0) this.state.settings[idx].value = value;
        else this.state.settings.push({ key, value });
        return value;
    }

    getManagedFiscalYears() {
        const raw = this.getSettingValue('managedFiscalYears', null);
        const normList = (arr) => [...new Set(
            (Array.isArray(arr) ? arr : [])
                .map((y) => parseInt(y, 10))
                .filter((y) => Number.isFinite(y) && y >= 1900 && y <= 2100)
        )].sort((a, b) => a - b);
        return {
            years: normList(raw?.years),
            archived: normList(raw?.archived)
        };
    }

    async saveManagedFiscalYears(cfg) {
        const normList = (arr) => [...new Set(
            (Array.isArray(arr) ? arr : [])
                .map((y) => parseInt(y, 10))
                .filter((y) => Number.isFinite(y) && y >= 1900 && y <= 2100)
        )].sort((a, b) => a - b);
        const clean = {
            years: normList(cfg?.years),
            archived: normList(cfg?.archived)
        };
        await this.setSettingValue('managedFiscalYears', clean);
        return clean;
    }

    collectKnownFiscalYears({ includeArchived = false } = {}) {
        const nowY = new Date().getFullYear();
        const activeY = Number.isFinite(Number(this.currentYear)) ? Number(this.currentYear) : nowY;
        const managed = this.getManagedFiscalYears();
        const archivedSet = new Set(managed.archived);
        const set = new Set();

        for (let y = nowY - 5; y <= nowY + 3; y++) set.add(y);
        managed.years.forEach((y) => set.add(y));
        (this.state.transactions || []).forEach((t) => {
            const y = parseInt(String(t?.date || '').slice(0, 4), 10);
            if (Number.isFinite(y) && y >= 1900 && y <= 2100) set.add(y);
        });
        (this._knownPayrollYears || []).forEach((y) => {
            if (Number.isFinite(y) && y >= 1900 && y <= 2100) set.add(y);
        });

        const taxMap = this.getSettingValue('taxParamsByYear', null);
        if (taxMap && typeof taxMap === 'object') {
            Object.keys(taxMap).forEach((k) => {
                const y = parseInt(k, 10);
                if (Number.isFinite(y)) set.add(y);
            });
        }
        const rentalMap = this.getSettingValue('rentalConfigByYear', null);
        if (rentalMap && typeof rentalMap === 'object') {
            Object.keys(rentalMap).forEach((k) => {
                const y = parseInt(k, 10);
                if (Number.isFinite(y)) set.add(y);
            });
        }
        const pCfg = this.payrollManager?.config;
        if (pCfg) {
            ['dietaTarifaPorAnio', 'cotizacionPorAnio', 'defaultsPorAnio'].forEach((mapKey) => {
                const obj = pCfg[mapKey];
                if (obj && typeof obj === 'object') {
                    Object.keys(obj).forEach((k) => {
                        const y = parseInt(k, 10);
                        if (Number.isFinite(y)) set.add(y);
                    });
                }
            });
        }

        set.add(activeY);

        return [...set]
            .filter((y) => includeArchived || !archivedSet.has(y) || y === activeY)
            .sort((a, b) => a - b);
    }

    async setCurrentYear(year, { refresh = true, persist = true } = {}) {
        const y = parseInt(year, 10);
        if (!Number.isFinite(y) || y < 1900 || y > 2100) return false;
        this.currentYear = y;
        if (this.accountsManager) this.accountsManager.currentYear = y;
        if (this.taxEngine) this.taxEngine.currentYear = y;
        if (this.rentalManager) this.rentalManager.currentYear = y;

        const managed = this.getManagedFiscalYears();
        if (managed.archived.includes(y)) {
            await this.saveManagedFiscalYears({
                years: [...managed.years, y],
                archived: managed.archived.filter((a) => a !== y)
            });
        }

        this.populateYearSelector();
        if (persist && this.db) {
            await this.setSettingValue('currentYear', String(y));
        }
        if (refresh) {
            await this.refreshCurrentView();
            if (persist && this.tollsManager && !this.tollsManager.hasTariffs(y) && this.tollsManager.hasAnyTariffsOtherThan(y)) {
                if (!this._warnedMissingTollYears) this._warnedMissingTollYears = new Set();
                if (!this._warnedMissingTollYears.has(y)) {
                    this._warnedMissingTollYears.add(y);
                    this.showToast(`Sin tarifas Interbiak para ${y}. Puedes importarlas en Configuración > Peajes.`, 'info');
                }
            }
        }
        const summaryModal = document.getElementById('mobileSummaryModal');
        if (summaryModal && !summaryModal.classList.contains('hidden')) {
            await this.renderMobileSummaryContent(this.activeMobileSummaryTab || 'anio');
        }
        return true;
    }

    populateYearSelector() {
        const ys = document.getElementById('yearSelector');
        if (!ys) return;
        const activeY = Number.isFinite(Number(this.currentYear)) ? Number(this.currentYear) : new Date().getFullYear();
        this.currentYear = activeY;
        const years = this.collectKnownFiscalYears({ includeArchived: false });
        const prev = String(activeY);
        ys.innerHTML = '';
        years.forEach((y) => {
            const opt = document.createElement('option');
            opt.value = String(y);
            opt.textContent = String(y);
            ys.appendChild(opt);
        });
        ys.value = prev;
        if (ys.value !== prev) {
            const opt = document.createElement('option');
            opt.value = prev;
            opt.textContent = prev;
            ys.appendChild(opt);
            ys.value = prev;
        }
    }

    async showFiscalYearModal() {
        const modal = document.getElementById('fiscalYearModal');
        if (!modal) return;
        try {
            const payrollRows = await this.db.getAll('payroll');
            this._knownPayrollRowsCache = payrollRows || [];
            this._knownPayrollYears = [...new Set(
                this._knownPayrollRowsCache.map((p) => parseInt(p?.year, 10)).filter((y) => Number.isFinite(y))
            )];
        } catch (_) {
            this._knownPayrollRowsCache = [];
        }

        const newInput = document.getElementById('newFiscalYearInput');
        if (newInput && !newInput.value) {
            newInput.value = String(this.currentYear + 1);
        }
        this.renderFiscalYearModalList();
        this.populateCloneYearSelectors();
        modal.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    hideFiscalYearModal() {
        document.getElementById('fiscalYearModal')?.classList.add('hidden');
    }

    populateCloneYearSelectors() {
        const srcSel = document.getElementById('cloneSourceYear');
        const dstSel = document.getElementById('cloneTargetYear');
        if (!srcSel || !dstSel) return;
        const allYears = this.collectKnownFiscalYears({ includeArchived: true });
        const prevSrc = parseInt(srcSel.value, 10);
        const prevDst = parseInt(dstSel.value, 10);
        const optionsHtml = allYears.map((y) => `<option value="${y}">${y}</option>`).join('');
        srcSel.innerHTML = optionsHtml;
        dstSel.innerHTML = optionsHtml;

        const defaultSrc = allYears.includes(this.currentYear - 1) ? this.currentYear - 1 : this.currentYear;
        srcSel.value = String(Number.isFinite(prevSrc) && allYears.includes(prevSrc) ? prevSrc : defaultSrc);
        dstSel.value = String(Number.isFinite(prevDst) && allYears.includes(prevDst) ? prevDst : this.currentYear);
    }

    renderFiscalYearModalList() {
        const box = document.getElementById('fiscalYearsList');
        if (!box) return;
        const showArchived = !!document.getElementById('showArchivedYearsToggle')?.checked;
        const managed = this.getManagedFiscalYears();
        const archivedSet = new Set(managed.archived);
        const years = this.collectKnownFiscalYears({ includeArchived: showArchived }).slice().sort((a, b) => b - a);
        const txByYear = new Map();
        (this.state.transactions || []).forEach((t) => {
            if (t?.isClosingAdjustment) return;
            const y = parseInt(String(t?.date || '').slice(0, 4), 10);
            if (Number.isFinite(y)) txByYear.set(y, (txByYear.get(y) || 0) + 1);
        });
        const payrollByYear = new Map();
        (this._knownPayrollRowsCache || []).forEach((p) => {
            const y = parseInt(p?.year, 10);
            if (Number.isFinite(y)) payrollByYear.set(y, (payrollByYear.get(y) || 0) + 1);
        });
        const taxMap = this.getSettingValue('taxParamsByYear', {}) || {};
        const rentalMap = this.getSettingValue('rentalConfigByYear', {}) || {};

        box.innerHTML = years.map((y) => {
            const isCurrent = y === this.currentYear;
            const isArchived = archivedSet.has(y);
            const txCount = txByYear.get(y) || 0;
            const payCount = payrollByYear.get(y) || 0;
            const hasCfg = Boolean(taxMap[String(y)] || rentalMap[String(y)]);
            const metaParts = [];
            if (txCount > 0) metaParts.push(`${txCount} mov.`);
            if (payCount > 0) metaParts.push(`${payCount} nóminas`);
            if (hasCfg) metaParts.push('conf. propia');
            if (!metaParts.length) metaParts.push(isArchived ? 'archivado' : 'sin movimientos');

            return `
                <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-xl border ${isCurrent ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'}">
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                        <span class="font-mono tabular-nums text-sm font-semibold shrink-0 ${isArchived ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}">${y}</span>
                        <span class="text-xs text-slate-500 dark:text-slate-400 wrap-anywhere">${metaParts.join(' · ')}</span>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0 ml-auto">
                        ${isCurrent
                            ? '<span class="text-xs font-semibold text-blue-600 dark:text-blue-400 px-2 py-1">Activo</span>'
                            : `<button type="button" data-fy-activate="${y}" class="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 transition-colors">Abrir</button>`
                        }
                        ${!isCurrent
                            ? `<button type="button" data-fy-archive="${y}" class="px-2 py-1 text-xs font-medium rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors" title="${isArchived ? 'Restaurar año' : 'Archivar año'}">${isArchived ? 'Restaurar' : 'Archivar'}</button>`
                            : ''
                        }
                    </div>
                </div>
            `;
        }).join('');

        box.querySelectorAll('[data-fy-activate]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const y = parseInt(btn.dataset.fyActivate, 10);
                await this.setCurrentYear(y, { refresh: true });
                this.renderFiscalYearModalList();
                this.populateCloneYearSelectors();
            });
        });
        box.querySelectorAll('[data-fy-archive]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const y = parseInt(btn.dataset.fyArchive, 10);
                await this.toggleArchiveFiscalYear(y);
            });
        });
    }

    async addFiscalYearFromModal() {
        const input = document.getElementById('newFiscalYearInput');
        const y = parseInt(input?.value, 10);
        if (!Number.isFinite(y) || y < 2000 || y > 2100) {
            this.showToast('Introduce un año válido entre 2000 y 2100', 'warning');
            return;
        }
        const managed = this.getManagedFiscalYears();
        await this.saveManagedFiscalYears({
            years: [...managed.years, y],
            archived: managed.archived.filter((a) => a !== y)
        });
        await this.setCurrentYear(y, { refresh: true });
        this.renderFiscalYearModalList();
        this.populateCloneYearSelectors();
        this.showToast(`Ejercicio ${y} añadido y seleccionado`, 'success');
    }

    async toggleArchiveFiscalYear(year) {
        const y = parseInt(year, 10);
        if (!Number.isFinite(y) || y === this.currentYear) return;
        const managed = this.getManagedFiscalYears();
        const isArchived = managed.archived.includes(y);
        const archived = isArchived
            ? managed.archived.filter((a) => a !== y)
            : [...managed.archived, y];
        await this.saveManagedFiscalYears({
            years: managed.years,
            archived
        });
        this.populateYearSelector();
        this.renderFiscalYearModalList();
        this.populateCloneYearSelectors();
        this.showToast(isArchived ? `Ejercicio ${y} restaurado` : `Ejercicio ${y} archivado`, 'info');
    }

    async cloneFiscalYearConfig({
        sourceYear,
        targetYear,
        cloneTax = true,
        cloneRental = true,
        clonePayrollRates = true,
        clonePayrollMonths = false,
        overwrite = false
    }) {
        const src = parseInt(sourceYear, 10);
        const dst = parseInt(targetYear, 10);
        if (!Number.isFinite(src) || !Number.isFinite(dst) || src < 1900 || dst < 1900 || src > 2100 || dst > 2100) {
            throw new Error('Año origen o destino no válido');
        }
        if (src === dst) {
            throw new Error('El año origen y destino deben ser distintos');
        }

        const clonedSections = [];

        if (cloneTax && this.taxEngine) {
            const existingTarget = (this.getSettingValue('taxParamsByYear', {}) || {})[String(dst)];
            if (!existingTarget || overwrite) {
                const srcParams = await this.taxEngine.getYearParams(this.db, src);
                const clonedTax = JSON.parse(JSON.stringify(srcParams));
                clonedTax.year = dst;
                await this.taxEngine.saveYearParams(this.db, dst, clonedTax);
                const updatedTaxMap = (await this.db.getSetting(this.taxEngine.SETTING_KEY))?.value || {};
                await this.setSettingValue(this.taxEngine.SETTING_KEY, updatedTaxMap);
                clonedSections.push('Fiscalidad/IRPF');
            }
        }

        if (cloneRental && this.rentalManager) {
            const existingTarget = (this.getSettingValue('rentalConfigByYear', {}) || {})[String(dst)];
            if (!existingTarget || overwrite) {
                const srcRental = await this.rentalManager.getYearConfig(this.db, src);
                await this.rentalManager.saveYearConfig(this.db, dst, { ...srcRental });
                const updatedRentalMap = (await this.db.getSetting(this.rentalManager.SETTING_KEY))?.value || {};
                await this.setSettingValue(this.rentalManager.SETTING_KEY, updatedRentalMap);
                clonedSections.push('Alquiler');
            }
        }

        if (clonePayrollRates && this.payrollManager) {
            const cfg = JSON.parse(JSON.stringify(this.payrollManager.config || this.payrollManager.getDefaultConfig()));
            const srcDieta = this.payrollManager.getDietaTarifa(src);
            const srcCot = this.payrollManager.getRatesForYear(src);
            const srcDef = this.payrollManager.getYearDefaults(src);
            let ratesChanged = false;

            if (!cfg.dietaTarifaPorAnio) cfg.dietaTarifaPorAnio = {};
            if (!cfg.dietaTarifaPorAnio[dst] || overwrite) {
                const rawSrcDieta = cfg.dietaTarifaPorAnio[src];
                cfg.dietaTarifaPorAnio[dst] = rawSrcDieta
                    ? JSON.parse(JSON.stringify(rawSrcDieta))
                    : { completa: srcDieta.completa, media: srcDieta.media };
                ratesChanged = true;
            }
            if (!cfg.cotizacionPorAnio) cfg.cotizacionPorAnio = {};
            if (!cfg.cotizacionPorAnio[dst] || overwrite) {
                cfg.cotizacionPorAnio[dst] = { mei: srcCot.mei, contComunes: srcCot.contComunes };
                ratesChanged = true;
            }
            if (!cfg.defaultsPorAnio) cfg.defaultsPorAnio = {};
            if (!cfg.defaultsPorAnio[dst] || overwrite) {
                cfg.defaultsPorAnio[dst] = {
                    sueldoBrutoAnual: srcDef.sueldoBrutoAnual || 0,
                    irpfPct: srcDef.irpfPct ?? cfg.defaultIrpfPct ?? 17
                };
                ratesChanged = true;
            }
            if (ratesChanged) {
                await this.payrollManager.saveConfig(this.db, cfg);
                await this.setSettingValue(this.payrollManager.SETTING_CONFIG, this.payrollManager.config);
                clonedSections.push('Tarifas de nómina');
            }
        }

        if (clonePayrollMonths && this.payrollManager) {
            const allPayrolls = await this.payrollManager.getAllPayrolls(this.db);
            const srcMonths = allPayrolls.filter((p) => Number(p.year) === src);
            const dstMonths = allPayrolls.filter((p) => Number(p.year) === dst);
            let copiedCount = 0;

            for (const srcRec of srcMonths) {
                const m = Number(srcRec.month);
                const existingDst = dstMonths.find((p) => Number(p.month) === m);
                if (existingDst && !overwrite) continue;

                const cleanInputs = this.payrollManager.inheritInputsForNextMonth(srcRec, dst);
                cleanInputs.isExtra = !!srcRec.inputs?.isExtra;
                const calc = this.payrollManager.calculatePayrollMonth(cleanInputs, dst, null, m);
                const draft = this.payrollManager.createMonthRecord(dst, m, cleanInputs);
                const fullRec = this.payrollManager.applyCalculation(draft, calc);
                fullRec.linkedTransactionId = existingDst?.linkedTransactionId ?? null;
                if (existingDst?.id != null) fullRec.id = existingDst.id;
                await this.db.savePayroll(fullRec);
                copiedCount++;
            }
            if (copiedCount > 0) {
                clonedSections.push(`${copiedCount} meses de nómina`);
            }
        }

        const managed = this.getManagedFiscalYears();
        await this.saveManagedFiscalYears({
            years: [...managed.years, src, dst],
            archived: managed.archived.filter((a) => a !== dst)
        });

        const payrollRows = await this.db.getAll('payroll');
        this._knownPayrollRowsCache = payrollRows || [];
        this._knownPayrollYears = [...new Set(
            this._knownPayrollRowsCache.map((p) => parseInt(p?.year, 10)).filter((y) => Number.isFinite(y))
        )];

        await this.setCurrentYear(dst, { refresh: true });
        return clonedSections;
    }

    async handleCloneFiscalYear() {
        const src = parseInt(document.getElementById('cloneSourceYear')?.value, 10);
        const dst = parseInt(document.getElementById('cloneTargetYear')?.value, 10);
        const cloneTax = !!document.getElementById('cloneOptTax')?.checked;
        const cloneRental = !!document.getElementById('cloneOptRental')?.checked;
        const clonePayrollRates = !!document.getElementById('cloneOptPayrollRates')?.checked;
        const clonePayrollMonths = !!document.getElementById('cloneOptPayrollMonths')?.checked;
        const overwrite = !!document.getElementById('cloneOptOverwrite')?.checked;

        if (!cloneTax && !cloneRental && !clonePayrollRates && !clonePayrollMonths) {
            this.showToast('Marca al menos un bloque para clonar', 'warning');
            return;
        }
        try {
            const sections = await this.cloneFiscalYearConfig({
                sourceYear: src,
                targetYear: dst,
                cloneTax,
                cloneRental,
                clonePayrollRates,
                clonePayrollMonths,
                overwrite
            });
            this.renderFiscalYearModalList();
            this.populateCloneYearSelectors();
            this.notifyDriveDataChanged();
            if (sections.length === 0) {
                this.showToast(`El año ${dst} ya tenía configuración propia (activa Sobrescribir si deseas reemplazarla)`, 'info');
            } else {
                this.showToast(`Clonado de ${src} a ${dst}: ${sections.join(', ')}`, 'success');
            }
        } catch (err) {
            this.showToast(err.message || 'No se pudo clonar el ejercicio', 'error');
        }
    }

    async changeMonth(delta) {
        this.currentMonth += delta;
        let nextYear = this.currentYear;
        if (this.currentMonth < 1) {
            this.currentMonth = 12;
            nextYear -= 1;
        } else if (this.currentMonth > 12) {
            this.currentMonth = 1;
            nextYear += 1;
        }
        if (nextYear !== this.currentYear) {
            await this.setCurrentYear(nextYear, { refresh: false });
        }
        await this.loadMesView();
    }

    async loadMonthlyTransactions() {
        try {
            const container = document.getElementById('mesMovimientos');
            if (!container) return;

            const { start, end } = this.getMesDateRange();
            const raw = (await this.db.getTransactionsByDateRange(start, end))
                .sort((a, b) => this.compareTransactionsChronoDesc(a, b));
            const categories = await this.categoriesManager.getAllCategoriesFlat(this.db);
            const accounts = await this.accountsManager.getAccounts(this.db);
            const accountName = (id) => accounts.find(a => String(a.id) === String(id))?.name || 'Cuenta';

            const seenTransfers = new Set();
            const transactions = [];
            for (const t of raw) {
                if (t.isClosingAdjustment) continue;
                if (t.isTransfer && t.transferId) {
                    if (seenTransfers.has(t.transferId)) continue;
                    seenTransfers.add(t.transferId);
                    transactions.push(
                        raw.find(x => x.transferId === t.transferId && x.transferRole === 'out') || t
                    );
                } else {
                    transactions.push(t);
                }
            }

            if (!transactions.length) {
                const emptyMsg = this.mesViewScope === 'toToday' && this.isCurrentCalendarMonth()
                    ? 'Sin movimientos hasta hoy'
                    : 'Sin movimientos este mes';
                container.innerHTML = `<p class="text-slate-500 dark:text-slate-400 text-sm text-center py-6">${emptyMsg}</p>`;
                return;
            }

            container.innerHTML = transactions.map(transaction => {
                const isTransfer = !!transaction.isTransfer;
                const isIncome = !isTransfer && transaction.type === 'income';
                const cat = categories.find(c => c.id === (transaction.subcategory || transaction.category));
                const parent = !isTransfer && !isIncome
                    ? categories.find(c => c.id === transaction.category && !c.isSubcategory)
                    : null;
                const displayAmount = isTransfer
                    ? (transaction.userAmount ?? transaction.amount)
                    : this.getUserShareAmount(transaction);
                const jointPct = !isTransfer && transaction.type === 'expense'
                    ? this.resolveExpenseOwnershipPercent(transaction)
                    : 100;
                const jointHint = jointPct < 100
                    ? ` · <span class="text-pink-600 dark:text-pink-400">conjunta ${jointPct}%</span>`
                    : '';
                const label = isTransfer
                    ? `${accountName(transaction.fromAccountId)} → ${accountName(transaction.toAccountId)}`
                    : (cat?.name || transaction.category);
                const dotColor = isTransfer ? '#3b82f6' : (parent?.color || cat?.color || (isIncome ? '#10b981' : '#94a3b8'));
                const amountClass = isTransfer
                    ? 'text-blue-600 dark:text-blue-400'
                    : (isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
                const prefix = isTransfer ? '' : (isIncome ? '+' : '-');
                const metaParts = [this.formatDate(transaction.date)];
                if (parent && parent.name && parent.name !== label) metaParts.push(this.escapeHtml(parent.name));
                const noteTxt = (transaction.description || transaction.observations || '').trim();
                if (noteTxt && noteTxt !== label) metaParts.push(this.escapeHtml(noteTxt));
                return `
                    <div class="flex flex-col md:flex-row md:justify-between md:items-center gap-1.5 md:gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-2 md:px-1.5 -mx-2 md:-mx-1.5 transition-colors">
                        <div class="flex items-start md:items-center justify-between gap-2.5 min-w-0 flex-1">
                            <div class="flex items-start md:items-center gap-2.5 min-w-0 flex-1">
                                <span class="w-2 h-2 rounded-full shrink-0 mt-1.5 md:mt-0" style="background:${dotColor}"></span>
                                <div class="min-w-0 flex-1">
                                    <p class="text-sm font-medium text-slate-900 dark:text-slate-100 wrap-anywhere">${this.escapeHtml(label)}${isTransfer ? ' <span class="text-xs font-normal text-blue-600 dark:text-blue-400">· transfer.</span>' : ''}${jointHint}</p>
                                    <p class="hidden md:block text-xs text-slate-500 dark:text-slate-400 wrap-anywhere">${metaParts.join(' · ')}</p>
                                </div>
                            </div>
                            <p class="md:hidden text-sm font-mono tabular-nums font-semibold shrink-0 ${amountClass}">
                                ${prefix}${this.formatCurrency(Math.abs(displayAmount))}
                            </p>
                        </div>
                        <div class="flex items-center justify-between md:justify-end gap-2 pl-4 md:pl-0 shrink-0">
                            <p class="md:hidden text-xs text-slate-500 dark:text-slate-400 wrap-anywhere min-w-0 flex-1">${metaParts.join(' · ')}</p>
                            <div class="flex items-center gap-1 shrink-0 ml-auto md:ml-0">
                                <p class="hidden md:block text-sm font-mono tabular-nums font-semibold mr-1.5 ${amountClass}">
                                    ${prefix}${this.formatCurrency(Math.abs(displayAmount))}
                                </p>
                                <button type="button" class="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors" onclick="app.editTransaction(${JSON.stringify(transaction.id)})" title="Editar">
                                    <i data-lucide="pencil" class="w-4 h-4 md:w-3.5 md:h-3.5"></i>
                                </button>
                                <button type="button" class="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors" onclick="app.deleteTransaction(${JSON.stringify(transaction.id)})" title="Eliminar">
                                    <i data-lucide="trash-2" class="w-4 h-4 md:w-3.5 md:h-3.5"></i>
                                </button>
                            </div>
                        </div>
                    </div>`;
            }).join('');
            if (typeof lucide !== 'undefined') lucide.createIcons();
        } catch (error) {
            console.error('Error cargando movimientos del mes:', error);
        }
    }

    getCategoryBudgets() {
        const raw = this.getSettingValue('categoryBudgets', null);
        if (!raw || typeof raw !== 'object') return {};
        const clean = {};
        Object.entries(raw).forEach(([id, entry]) => {
            if (!id || !entry || typeof entry !== 'object') return;
            const amount = parseFloat(entry.amount);
            if (!Number.isFinite(amount) || amount <= 0) return;
            clean[String(id)] = {
                amount: Math.round(amount * 100) / 100,
                period: entry.period === 'annual' ? 'annual' : 'monthly'
            };
        });
        return clean;
    }

    async saveCategoryBudgets(map) {
        const clean = {};
        Object.entries(map || {}).forEach(([id, entry]) => {
            if (!id || !entry || typeof entry !== 'object') return;
            const amount = parseFloat(entry.amount);
            if (!Number.isFinite(amount) || amount <= 0) return;
            clean[String(id)] = {
                amount: Math.round(amount * 100) / 100,
                period: entry.period === 'annual' ? 'annual' : 'monthly'
            };
        });
        await this.setSettingValue('categoryBudgets', clean);
        return clean;
    }

    async cleanupCategoryBudgets(ids = []) {
        const budgets = this.getCategoryBudgets();
        let changed = false;
        ids.forEach((id) => {
            if (id != null && budgets[String(id)]) {
                delete budgets[String(id)];
                changed = true;
            }
        });
        if (changed) {
            await this.saveCategoryBudgets(budgets);
        }
    }

    getCategoryBudgetLimit(categoryOrSubId, mode = 'month') {
        if (!categoryOrSubId) return null;
        const entry = this.getCategoryBudgets()[String(categoryOrSubId)];
        if (!entry || !(entry.amount > 0)) return null;
        if (mode === 'year') {
            return entry.period === 'monthly' ? entry.amount * 12 : entry.amount;
        }
        return entry.period === 'annual' ? entry.amount / 12 : entry.amount;
    }

    evaluateBudgetProgress(spent, limit, fallbackColor = '#2563eb') {
        const safeLimit = limit > 0 ? limit : 0;
        const ratio = safeLimit > 0 ? (spent / safeLimit) : 0;
        const pct = Math.round(ratio * 100);
        const barWidth = Math.min(100, Math.max(0, ratio * 100));

        if (ratio >= 1) {
            return {
                limit: safeLimit,
                ratio,
                pct,
                barWidth,
                status: 'exceeded',
                barColor: '#dc2626',
                textClass: 'text-red-600 dark:text-red-400 font-medium',
                icon: 'alert-circle',
                statusText: `${pct}% · Excedido`
            };
        }
        if (ratio >= 0.8) {
            return {
                limit: safeLimit,
                ratio,
                pct,
                barWidth,
                status: 'warning',
                barColor: '#d97706',
                textClass: 'text-amber-600 dark:text-amber-400 font-medium',
                icon: 'alert-triangle',
                statusText: `${pct}% · Cerca del tope`
            };
        }
        return {
            limit: safeLimit,
            ratio,
            pct,
            barWidth,
            status: 'ok',
            barColor: fallbackColor || '#16a34a',
            textClass: 'text-slate-500 dark:text-slate-400',
            icon: null,
            statusText: `${pct}% del ppto.`
        };
    }

    async loadMonthlyCategories() {
        try {
            const container = document.getElementById('mesCategorias');
            if (!container) return;

            const { start, end } = this.getMesDateRange();
            const transactions = await this.db.getTransactionsByDateRange(start, end);
            const hierarchy = await this.categoriesManager.getExpenseHierarchy(this.db);

            const amountByKey = {};
            let monthTotal = 0;
            transactions.forEach((transaction) => {
                if (transaction.isClosingAdjustment || transaction.isTransfer) return;
                if (transaction.type !== 'expense') return;
                const amount = this.getUserShareAmount(transaction);
                monthTotal += amount;
                const groupId = transaction.category || 'sin_categoria';
                const lineId = transaction.subcategory || '_sin_partida';
                const key = `${groupId}::${lineId}`;
                amountByKey[key] = (amountByKey[key] || 0) + amount;
            });

            const groups = [];
            hierarchy.forEach((group) => {
                const groupLimit = this.getCategoryBudgetLimit(group.id, 'month');
                const lines = (group.subcategories || [])
                    .map((sub) => ({
                        id: sub.id,
                        name: sub.name,
                        amount: amountByKey[`${group.id}::${sub.id}`] || 0,
                        limit: this.getCategoryBudgetLimit(sub.id, 'month')
                    }))
                    .filter((l) => l.amount > 0 || l.limit > 0);
                const amount = lines.reduce((s, l) => s + l.amount, 0);
                if (amount <= 0 && !(groupLimit > 0) && lines.length === 0) return;
                groups.push({
                    id: group.id,
                    name: group.name,
                    color: group.color,
                    amount,
                    limit: groupLimit,
                    lines
                });
            });

            Object.entries(amountByKey).forEach(([key, amount]) => {
                if (amount <= 0) return;
                const [groupId, lineId] = key.split('::');
                const known = groups.some((g) =>
                    g.id === groupId && g.lines.some((l) => l.id === lineId)
                );
                if (known) return;

                let group = groups.find((g) => g.id === groupId);
                if (!group) {
                    group = {
                        id: groupId,
                        name: groupId,
                        color: '#9ca3af',
                        amount: 0,
                        limit: this.getCategoryBudgetLimit(groupId, 'month'),
                        lines: []
                    };
                    groups.push(group);
                }
                group.lines.push({
                    id: lineId,
                    name: lineId === '_sin_partida' ? 'Sin partida' : lineId,
                    amount,
                    limit: lineId !== '_sin_partida' ? this.getCategoryBudgetLimit(lineId, 'month') : null
                });
                group.amount += amount;
            });

            groups.sort((a, b) => {
                if ((b.amount > 0) !== (a.amount > 0)) return b.amount - a.amount;
                return b.amount - a.amount;
            });

            let html = '';
            groups.forEach((group) => {
                const pct = monthTotal > 0 ? (group.amount / monthTotal) * 100 : 0;
                const gp = group.limit > 0 ? this.evaluateBudgetProgress(group.amount, group.limit, group.color) : null;
                const barWidth = gp ? gp.barWidth : pct;
                const barColor = gp ? gp.barColor : group.color;

                html += `
                    <div class="py-3 first:pt-0 last:pb-0 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                        <div class="flex justify-between items-center gap-2 mb-1.5">
                            <span class="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center min-w-0 truncate">
                                <span class="w-2.5 h-2.5 rounded-sm mr-2 shrink-0" style="background:${group.color}"></span>
                                <span class="truncate">${this.escapeHtml(group.name)}</span>
                            </span>
                            <div class="flex items-baseline gap-2 shrink-0">
                                <span class="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">${pct.toFixed(0)}%</span>
                                <span class="text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">${this.formatCurrency(group.amount)}</span>
                            </div>
                        </div>
                        <div class="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                            <div class="h-1.5 rounded-full" style="width:${barWidth.toFixed(1)}%;background:${barColor}"></div>
                        </div>
                        ${gp ? `
                            <div class="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] ${gp.textClass}">
                                <span class="inline-flex items-center gap-1 min-w-0 wrap-anywhere">
                                    ${gp.icon ? `<i data-lucide="${gp.icon}" class="w-3 h-3 shrink-0"></i>` : ''}
                                    <span>${gp.statusText}</span>
                                </span>
                                <span class="font-mono tabular-nums shrink-0">${this.formatCurrency(group.amount)} / ${this.formatCurrency(gp.limit)}</span>
                            </div>
                        ` : ''}
                        <div class="mt-2 pl-4 space-y-1.5">
                            ${group.lines.sort((a, b) => b.amount - a.amount).map((l) => {
                                const lp = l.limit > 0 ? this.evaluateBudgetProgress(l.amount, l.limit, group.color) : null;
                                return `
                                    <div>
                                        <div class="flex flex-wrap sm:flex-nowrap justify-between items-baseline gap-1 text-xs text-slate-600 dark:text-slate-400">
                                            <span class="min-w-0 pr-2 inline-flex items-center gap-1 wrap-anywhere">
                                                ${lp?.icon ? `<i data-lucide="${lp.icon}" class="w-3 h-3 shrink-0 ${lp.textClass}"></i>` : ''}
                                                <span>${this.escapeHtml(l.name)}</span>
                                            </span>
                                            <span class="font-mono tabular-nums shrink-0 ml-auto ${lp ? lp.textClass : 'text-slate-700 dark:text-slate-300'}">${this.formatCurrency(l.amount)}${lp ? ` / ${this.formatCurrency(lp.limit)} (${lp.pct}%)` : ''}</span>
                                        </div>
                                        ${lp ? `
                                            <div class="mt-1 w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1 overflow-hidden">
                                                <div class="h-1 rounded-full" style="width:${lp.barWidth.toFixed(1)}%;background:${lp.barColor}"></div>
                                            </div>
                                        ` : ''}
                                    </div>`;
                            }).join('')}
                        </div>
                    </div>`;
            });

            container.innerHTML = html || `<p class="text-slate-500 dark:text-slate-400 text-sm text-center py-4">${
                this.mesViewScope === 'toToday' && this.isCurrentCalendarMonth()
                    ? 'Sin gastos hasta hoy'
                    : 'Sin gastos este mes'
            }</p>`;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        } catch (error) {
            console.error('Error cargando categorías mensuales:', error);
        }
    }

    // Actualizar vista actual
    async refreshCurrentView() {
        await this.loadViewData(this.currentView);
    }

    getStartupView() {
        const allowed = ['registro', 'mes', 'historial', 'anio', 'cuentas', 'estadisticas', 'categorias', 'nominas', 'declaracion'];
        const raw = this.getSettingValue('startupView');
        return allowed.includes(raw) ? raw : 'registro';
    }

    resolveEffectiveStartupView() {
        const desired = this.getStartupView();
        const isMobileViewport = window.matchMedia('(max-width: 767px)').matches;
        if (isMobileViewport && ['anio', 'nominas', 'declaracion'].includes(desired)) {
            return desired === 'anio' ? 'mes' : 'registro';
        }
        if ((desired === 'nominas' || desired === 'declaracion') && !this.isFeatureTabEnabled(desired)) {
            return 'registro';
        }
        return desired;
    }

    getDefaultAccountRules() {
        const raw = this.getSettingValue('defaultAccountRules');
        const src = raw && typeof raw === 'object' ? raw : {};
        return {
            expenseAccountId: src.expenseAccountId != null && src.expenseAccountId !== '' ? String(src.expenseAccountId) : null,
            incomeAccountId: src.incomeAccountId != null && src.incomeAccountId !== '' ? String(src.incomeAccountId) : null,
            transferOriginId: src.transferOriginId != null && src.transferOriginId !== '' ? String(src.transferOriginId) : null,
            transferDestId: src.transferDestId != null && src.transferDestId !== '' ? String(src.transferDestId) : null
        };
    }

    async saveDefaultAccountRules(rules) {
        const clean = {
            expenseAccountId: rules?.expenseAccountId ? String(rules.expenseAccountId) : null,
            incomeAccountId: rules?.incomeAccountId ? String(rules.incomeAccountId) : null,
            transferOriginId: rules?.transferOriginId ? String(rules.transferOriginId) : null,
            transferDestId: rules?.transferDestId ? String(rules.transferDestId) : null
        };
        await this.setSettingValue('defaultAccountRules', clean);
        return clean;
    }

    getQuickMovementTemplates() {
        const raw = this.getSettingValue('quickMovementTemplates');
        return Array.isArray(raw) ? raw : [];
    }

    async saveQuickMovementTemplates(templates) {
        const list = Array.isArray(templates) ? templates : [];
        await this.setSettingValue('quickMovementTemplates', list);
        return list;
    }

    bindQuickTemplateEvents() {
        const saveBtn = document.getElementById('saveCurrentTemplateBtn');
        const confirmBtn = document.getElementById('confirmSaveTemplateBtn');
        const cancelBtn = document.getElementById('cancelSaveTemplateBtn');
        const nameInput = document.getElementById('quickTemplateNameInput');
        const listEl = document.getElementById('quickTemplatesList');

        saveBtn?.addEventListener('click', () => this.openSaveQuickTemplateRow());
        cancelBtn?.addEventListener('click', () => this.hideSaveQuickTemplateRow());
        confirmBtn?.addEventListener('click', () => this.saveQuickTemplateFromForm());
        nameInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.saveQuickTemplateFromForm();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                this.hideSaveQuickTemplateRow();
            }
        });

        listEl?.addEventListener('click', (e) => {
            const delBtn = e.target.closest('[data-delete-template]');
            if (delBtn) {
                e.stopPropagation();
                this.deleteQuickTemplate(delBtn.dataset.deleteTemplate);
                return;
            }
            const applyBtn = e.target.closest('[data-apply-template]');
            if (applyBtn) {
                this.applyQuickTemplate(applyBtn.dataset.applyTemplate);
            }
        });
    }

    renderQuickTemplatesBar() {
        const listEl = document.getElementById('quickTemplatesList');
        if (!listEl) return;
        const templates = this.getQuickMovementTemplates();

        if (!templates.length) {
            listEl.innerHTML = '<p class="quick-tpl-empty text-[11px] text-slate-400 dark:text-slate-500">Sin plantillas guardadas. Rellena el formulario y pulsa «Guardar actual».</p>';
            return;
        }

        const typeBadges = {
            gasto: 'text-red-600 dark:text-red-400',
            ingreso: 'text-emerald-600 dark:text-emerald-400',
            transferencia: 'text-blue-600 dark:text-blue-400'
        };
        const typeLetters = { gasto: 'G', ingreso: 'I', transferencia: 'T' };

        listEl.innerHTML = templates.map((tpl) => {
            const colorCls = typeBadges[tpl.tipo] || typeBadges.gasto;
            const letter = typeLetters[tpl.tipo] || 'G';
            const amtText = tpl.amount > 0 ? `<span class="font-mono tabular-nums text-slate-500 dark:text-slate-400 ml-1">${this.formatCurrency(tpl.amount)}</span>` : '';
            return `
                <div class="inline-flex items-stretch max-w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                    <button type="button" data-apply-template="${this.escapeHtml(tpl.id)}" class="min-w-0 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5">
                        <span class="font-mono text-[10px] font-bold shrink-0 ${colorCls}">${letter}</span>
                        <span class="truncate">${this.escapeHtml(tpl.name)}</span>
                        ${amtText ? `<span class="shrink-0">${amtText}</span>` : ''}
                    </button>
                    <button type="button" data-delete-template="${this.escapeHtml(tpl.id)}" title="Eliminar plantilla" class="px-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 border-l border-slate-200 dark:border-slate-700 transition-colors flex items-center shrink-0">
                        <i data-lucide="x" class="w-3 h-3"></i>
                    </button>
                </div>
            `;
        }).join('');

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    openSaveQuickTemplateRow() {
        const row = document.getElementById('quickTemplateSaveRow');
        const input = document.getElementById('quickTemplateNameInput');
        if (!row || !input) return;

        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value || 'gasto';
        let suggestion = (document.getElementById('movimientoObservaciones')?.value || '').trim();
        if (!suggestion) {
            if (tipo === 'gasto') {
                const subSel = document.getElementById('movimientoSubcategoria');
                const subText = subSel?.selectedOptions?.[0]?.textContent;
                if (subSel?.value && subText) suggestion = subText;
                else {
                    const catSel = document.getElementById('movimientoCategoria');
                    if (catSel?.value) suggestion = catSel.selectedOptions?.[0]?.textContent || '';
                }
            } else if (tipo === 'ingreso') {
                const incSel = document.getElementById('movimientoTipoIngreso');
                if (incSel?.value) suggestion = incSel.selectedOptions?.[0]?.textContent || '';
            } else {
                suggestion = 'Transferencia habitual';
            }
        }

        row.classList.remove('hidden');
        input.value = suggestion.slice(0, 40);
        input.focus();
        input.select();
    }

    hideSaveQuickTemplateRow() {
        const row = document.getElementById('quickTemplateSaveRow');
        const input = document.getElementById('quickTemplateNameInput');
        row?.classList.add('hidden');
        if (input) input.value = '';
    }

    async saveQuickTemplateFromForm() {
        const nameInput = document.getElementById('quickTemplateNameInput');
        const name = (nameInput?.value || '').trim();
        if (!name) {
            this.showToast('Indica un nombre para la plantilla', 'error');
            nameInput?.focus();
            return;
        }

        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value || 'gasto';
        const rawAmount = parseFloat(document.getElementById('movimientoImporte')?.value);
        const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : null;
        const note = (document.getElementById('movimientoObservaciones')?.value || '').trim();

        const tpl = {
            id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name,
            tipo,
            amount,
            accountId: null,
            fromAccountId: null,
            toAccountId: null,
            jointFunding: 'mine',
            category: '',
            subcategory: '',
            description: note,
            note,
            sharedWithPartner: false,
            partnerSharePercent: null
        };

        if (tipo === 'gasto') {
            tpl.accountId = document.getElementById('movimientoCuenta')?.value || null;
            tpl.category = document.getElementById('movimientoCategoria')?.value || '';
            tpl.subcategory = document.getElementById('movimientoSubcategoria')?.value || '';
            const selectedAcc = tpl.accountId
                ? (this.state.accounts || []).find(a => String(a.id) === String(tpl.accountId))
                : null;
            if (this.shouldHideGastoParejaOptionSync()) {
                tpl.sharedWithPartner = !!selectedAcc?.isJoint;
                tpl.partnerSharePercent = tpl.sharedWithPartner ? this.getAccountOwnershipPercent(selectedAcc) : null;
            } else {
                tpl.sharedWithPartner = !!document.getElementById('movimientoGastoPareja')?.checked;
                const pct = parseFloat(document.getElementById('movimientoParejaPct')?.value);
                tpl.partnerSharePercent = tpl.sharedWithPartner && Number.isFinite(pct) ? pct : null;
            }
            if (!tpl.category && !tpl.amount && !tpl.description) {
                this.showToast('Selecciona al menos una categoría o importe antes de guardar', 'warning');
                return;
            }
        } else if (tipo === 'ingreso') {
            tpl.accountId = document.getElementById('movimientoCuenta')?.value || null;
            tpl.category = document.getElementById('movimientoTipoIngreso')?.value || '';
            if (!tpl.category && !tpl.amount && !tpl.description) {
                this.showToast('Selecciona tipo de ingreso o importe antes de guardar', 'warning');
                return;
            }
        } else {
            tpl.fromAccountId = document.getElementById('movimientoCuentaOrigen')?.value || null;
            tpl.toAccountId = document.getElementById('movimientoCuentaDestino')?.value || null;
            tpl.jointFunding = this.transferJointFunding || 'mine';
            if (!tpl.fromAccountId && !tpl.toAccountId && !tpl.amount) {
                this.showToast('Selecciona cuentas o importe antes de guardar', 'warning');
                return;
            }
        }

        const existing = this.getQuickMovementTemplates();
        const sameNameIdx = existing.findIndex(t => t.name.toLowerCase() === name.toLowerCase());
        let next;
        if (sameNameIdx >= 0) {
            next = existing.map((t, idx) => (idx === sameNameIdx ? { ...tpl, id: t.id } : t));
        } else {
            next = [...existing, tpl];
        }

        await this.saveQuickMovementTemplates(next);
        this.hideSaveQuickTemplateRow();
        this.renderQuickTemplatesBar();
        this.showToast(`Plantilla «${name}» guardada`, 'success');
    }

    async applyQuickTemplate(id) {
        const tpl = this.getQuickMovementTemplates().find(t => String(t.id) === String(id));
        if (!tpl) return;

        this.editingTransactionId = null;
        this._applyingQuickTemplate = true;
        try {
            const tipo = ['gasto', 'ingreso', 'transferencia'].includes(tpl.tipo) ? tpl.tipo : 'gasto';
            const radio = document.querySelector(`input[name="tipoMovimiento"][value="${tipo}"]`);
            if (radio) {
                radio.checked = true;
                this.toggleMovementFields(tipo, { skipAccountSync: true });
            }

            await this.updateAccountSelectors({ forceDefaultForType: tipo });

            const importeEl = document.getElementById('movimientoImporte');
            if (importeEl) {
                importeEl.value = tpl.amount > 0 ? String(tpl.amount) : '';
            }

            const noteEl = document.getElementById('movimientoObservaciones');
            if (noteEl) noteEl.value = tpl.description || tpl.note || '';

            const hasAccount = (accId) => accId != null && accId !== '' && (this.state.accounts || []).some(a => String(a.id) === String(accId));

            if (tipo === 'transferencia') {
                const origEl = document.getElementById('movimientoCuentaOrigen');
                const destEl = document.getElementById('movimientoCuentaDestino');
                if (origEl && hasAccount(tpl.fromAccountId)) origEl.value = String(tpl.fromAccountId);
                if (destEl && hasAccount(tpl.toAccountId)) destEl.value = String(tpl.toAccountId);
                this.transferJointFunding = tpl.jointFunding === 'shared' ? 'shared' : 'mine';
                this.updateTransferJointFundingVisibility();
                this.updateTransferHint();
            } else {
                const cuentaEl = document.getElementById('movimientoCuenta');
                if (cuentaEl && hasAccount(tpl.accountId)) {
                    cuentaEl.value = String(tpl.accountId);
                    this.syncGastoParejaWithAccount();
                }

                if (tipo === 'gasto') {
                    const catEl = document.getElementById('movimientoCategoria');
                    if (catEl) catEl.value = tpl.category || '';
                    await this.updateSubcategorySelector('movimientoSubcategoria', tpl.category || '', 'expense');
                    const subEl = document.getElementById('movimientoSubcategoria');
                    if (subEl && tpl.subcategory) subEl.value = tpl.subcategory;

                    const parejaCb = document.getElementById('movimientoGastoPareja');
                    const parejaWrap = document.getElementById('movimientoParejaPctWrap');
                    const parejaPct = document.getElementById('movimientoParejaPct');
                    if (parejaCb) parejaCb.checked = !!tpl.sharedWithPartner;
                    if (parejaWrap) parejaWrap.classList.toggle('hidden', !tpl.sharedWithPartner);
                    if (parejaPct && tpl.sharedWithPartner) {
                        parejaPct.value = tpl.partnerSharePercent || this.getPartnerSharePercent();
                    }

                    this.renderRegistroGroupPicker();
                    this.renderRegistroPartidaPicker();
                    this.syncPeajePanelVisibility();
                    this.syncGastoParejaVisibility();
                } else {
                    const incEl = document.getElementById('movimientoTipoIngreso');
                    if (incEl) incEl.value = tpl.category || '';
                    this.renderRegistroIncomePicker();
                }
                this.syncRegistroPickerSelection();
            }

            if (tpl.amount > 0) {
                noteEl?.focus();
            } else {
                importeEl?.focus();
            }
            this.showToast(`Plantilla «${tpl.name}» aplicada`, 'info');
        } finally {
            this._applyingQuickTemplate = false;
        }
    }

    async deleteQuickTemplate(id) {
        const list = this.getQuickMovementTemplates();
        const target = list.find(t => String(t.id) === String(id));
        if (!target) return;
        const next = list.filter(t => String(t.id) !== String(id));
        await this.saveQuickMovementTemplates(next);
        this.renderQuickTemplatesBar();
        this.showToast(`Plantilla «${target.name}» eliminada`, 'info');
    }

    // Mostrar modal de configuración
    async showSettingsModal(options = {}) {
        const darkToggle = document.getElementById('darkMode');
        const autoBackupToggle = document.getElementById('autoBackup');
        const nominasToggle = document.getElementById('showNominasTab');
        const declaracionToggle = document.getElementById('showDeclaracionTab');
        const mathToggle = document.getElementById('mathExpressionsEnabled');
        const coherenceToggle = document.getElementById('accountCoherenceEnabled');
        const partnerPctInput = document.getElementById('settingsPartnerSharePercent');
        const payrollEpsvModeSelect = document.getElementById('payrollEpsvMode');
        const encPwdInput = document.getElementById('encryptionPassword');
        const startupViewSelect = document.getElementById('settingsStartupView');
        const defExpSelect = document.getElementById('settingsDefaultExpenseAccount');
        const defIncSelect = document.getElementById('settingsDefaultIncomeAccount');
        const defTrOrigSelect = document.getElementById('settingsDefaultTransferOrigin');
        const defTrDestSelect = document.getElementById('settingsDefaultTransferDest');

        if (encPwdInput) {
            encPwdInput.value = this._sessionEncryptionPassword || '';
        }

        const darkSetting = this.state.settings.find(s => s.key === 'darkMode')?.value;
        const isDark = document.documentElement.classList.contains('dark')
            || darkSetting === true
            || darkSetting === 'true'
            || localStorage.getItem('theme') === 'dark';
        if (darkToggle) darkToggle.checked = !!isDark;

        const autoSetting = this.state.settings.find(s => s.key === 'autoBackup')?.value;
        if (autoBackupToggle) {
            autoBackupToggle.checked = autoSetting === true || autoSetting === 'true';
        }
        if (nominasToggle) nominasToggle.checked = this.isFeatureTabEnabled('nominas');
        if (declaracionToggle) declaracionToggle.checked = this.isFeatureTabEnabled('declaracion');
        if (mathToggle) mathToggle.checked = this.isSettingTruthy('mathExpressionsEnabled');
        if (coherenceToggle) {
            const settingRow = this.state.settings.find(s => s.key === 'accountCoherenceEnabled');
            coherenceToggle.checked = settingRow
                ? (settingRow.value === true || settingRow.value === 'true')
                : true;
        }
        if (partnerPctInput) {
            partnerPctInput.value = this.getPartnerSharePercent();
        }
        if (payrollEpsvModeSelect) {
            payrollEpsvModeSelect.value = this.getPayrollEpsvMode();
        }

        if (startupViewSelect) {
            startupViewSelect.value = this.getStartupView();
        }

        const activeAccounts = this.accountsManager
            ? await this.accountsManager.getAccounts(this.db)
            : (this.state.accounts || []);
        const accOptionsHtml = '<option value="">Automática / última usada</option>' +
            activeAccounts.map((a) => `<option value="${a.id}">${this.escapeHtml(a.name)}${a.isJoint ? ' (conjunta)' : ''}</option>`).join('');
        const rules = this.getDefaultAccountRules();
        const populateAccSelect = (el, val) => {
            if (!el) return;
            el.innerHTML = accOptionsHtml;
            if (val && activeAccounts.some(a => String(a.id) === String(val))) {
                el.value = String(val);
            } else {
                el.value = '';
            }
        };
        populateAccSelect(defExpSelect, rules.expenseAccountId);
        populateAccSelect(defIncSelect, rules.incomeAccountId);
        populateAccSelect(defTrOrigSelect, rules.transferOriginId);
        populateAccSelect(defTrDestSelect, rules.transferDestId);

        const tollYearInput = document.getElementById('tollTariffYear');
        if (tollYearInput && options?.tollYear != null && Number.isFinite(Number(options.tollYear))) {
            tollYearInput.value = String(parseInt(options.tollYear, 10));
        }
        this.driveSync?.updateStatusUI();
        this.updateTollSettingsUI();

        if (!this._settingsTogglesBound) {
            this._settingsTogglesBound = true;
            encPwdInput?.addEventListener('input', (e) => {
                this._sessionEncryptionPassword = e.target.value || '';
            });
            darkToggle?.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                if (window.ui) {
                    window.ui.applyTheme(enabled ? 'dark' : 'light');
                } else {
                    document.documentElement.classList.toggle('dark', enabled);
                    localStorage.setItem('theme', enabled ? 'dark' : 'light');
                }
                await this.db.setSetting('darkMode', enabled);
                const idx = this.state.settings.findIndex(s => s.key === 'darkMode');
                if (idx >= 0) this.state.settings[idx].value = enabled;
                else this.state.settings.push({ key: 'darkMode', value: enabled });
                if (this.currentView === 'cuentas') {
                    await this.loadProjectionData();
                } else if (this.currentView === 'estadisticas') {
                    await this.loadEstadisticasView();
                }
            });
            autoBackupToggle?.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                await this.db.setSetting('autoBackup', enabled);
                const idx = this.state.settings.findIndex(s => s.key === 'autoBackup');
                if (idx >= 0) this.state.settings[idx].value = enabled;
                else this.state.settings.push({ key: 'autoBackup', value: enabled });
                this.setupAutoBackup();
                if (enabled) {
                    await this.performAutoBackup();
                }
            });
            nominasToggle?.addEventListener('change', async (e) => {
                await this.setFeatureTabEnabled('nominas', e.target.checked);
            });
            declaracionToggle?.addEventListener('change', async (e) => {
                await this.setFeatureTabEnabled('declaracion', e.target.checked);
            });
            mathToggle?.addEventListener('change', async (e) => {
                const enabled = !!e.target.checked;
                await this.db.setSetting('mathExpressionsEnabled', enabled);
                const idx = this.state.settings.findIndex(s => s.key === 'mathExpressionsEnabled');
                if (idx >= 0) this.state.settings[idx].value = enabled;
                else this.state.settings.push({ key: 'mathExpressionsEnabled', value: enabled });
                window.mathInput?.setEnabled(enabled);
                this.updateRegistroMathHint();
                this.showToast(`Operaciones en casillas ${enabled ? 'activadas' : 'desactivadas'}`, 'info');
            });
            coherenceToggle?.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                await this.db.setSetting('accountCoherenceEnabled', enabled);
                const idx = this.state.settings.findIndex(s => s.key === 'accountCoherenceEnabled');
                if (idx >= 0) this.state.settings[idx].value = enabled;
                else this.state.settings.push({ key: 'accountCoherenceEnabled', value: enabled });
                await this.updateAccountSelectors();
                this.showToast(`Coherencia de cuentas ${enabled ? 'activada' : 'desactivada'}`, 'info');
            });
            partnerPctInput?.addEventListener('change', async (e) => {
                const val = parseFloat(e.target.value) || 50;
                const clamped = Math.min(100, Math.max(1, val));
                e.target.value = clamped;
                await this.db.setSetting('partnerSharePercent', clamped);
                const idx = this.state.settings.findIndex(s => s.key === 'partnerSharePercent');
                if (idx >= 0) this.state.settings[idx].value = clamped;
                else this.state.settings.push({ key: 'partnerSharePercent', value: clamped });
            });
            payrollEpsvModeSelect?.addEventListener('change', async (e) => {
                const mode = e.target.value === 'company_only' ? 'company_only' : 'mixed';
                await this.db.setSetting('payrollEpsvMode', mode);
                const idx = this.state.settings.findIndex(s => s.key === 'payrollEpsvMode');
                if (idx >= 0) this.state.settings[idx].value = mode;
                else this.state.settings.push({ key: 'payrollEpsvMode', value: mode });
                if (this.currentView === 'declaracion') {
                    await this.calculateAndDisplayTaxDeclaration();
                }
                this.showToast(
                    mode === 'mixed'
                        ? 'EPSV de nómina: mixta (empresa + trabajador)'
                        : 'EPSV de nómina: solo aportación de empresa',
                    'info'
                );
            });
            startupViewSelect?.addEventListener('change', async (e) => {
                const view = e.target.value || 'registro';
                await this.setSettingValue('startupView', view);
                this.showToast('Vista de inicio actualizada', 'info');
            });

            const bindDefaultAccountChange = (el, key) => {
                el?.addEventListener('change', async () => {
                    const current = this.getDefaultAccountRules();
                    current[key] = el.value || null;
                    await this.saveDefaultAccountRules(current);
                    if (this.editingTransactionId == null) {
                        const tipo = document.querySelector('input[name="tipoMovimiento"]:checked')?.value || 'gasto';
                        await this.updateAccountSelectors({ forceDefaultForType: tipo });
                    }
                    this.showToast('Cuenta por defecto actualizada', 'info');
                });
            };
            bindDefaultAccountChange(defExpSelect, 'expenseAccountId');
            bindDefaultAccountChange(defIncSelect, 'incomeAccountId');
            bindDefaultAccountChange(defTrOrigSelect, 'transferOriginId');
            bindDefaultAccountChange(defTrDestSelect, 'transferDestId');

            document.getElementById('settingsTabs')?.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-settings-tab]');
                if (!btn) return;
                this.setSettingsTab(btn.dataset.settingsTab);
            });
        }

        if (options?.tab) {
            this.activeSettingsTab = options.tab;
        }
        this.setSettingsTab(this.activeSettingsTab || 'general');
        document.getElementById('settingsModal').classList.remove('hidden');
        setTimeout(() => lucide.createIcons(), 50);
    }

    setSettingsTab(tabName = 'general') {
        const valid = ['general', 'cuentas', 'fiscal', 'peajes', 'datos'];
        const target = valid.includes(tabName) ? tabName : 'general';
        this.activeSettingsTab = target;
        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];
        document.querySelectorAll('#settingsTabs .settings-tab-btn').forEach((btn) => {
            const active = btn.dataset.settingsTab === target;
            btn.classList.remove(...activeCls, ...inactiveCls);
            btn.classList.add(...(active ? activeCls : inactiveCls));
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('#settingsModal .settings-tab-panel').forEach((panel) => {
            panel.classList.toggle('hidden', panel.dataset.settingsPanel !== target);
        });
        setTimeout(() => lucide.createIcons(), 30);
    }

    isSettingTruthy(key) {
        const val = this.state.settings?.find((s) => s.key === key)?.value;
        return val === true || val === 'true';
    }

    isFeatureTabEnabled(view) {
        if (view === 'nominas') return this.isSettingTruthy('showNominasTab');
        if (view === 'declaracion') return this.isSettingTruthy('showDeclaracionTab');
        return true;
    }

    async setFeatureTabEnabled(view, enabled) {
        const key = view === 'nominas' ? 'showNominasTab' : 'showDeclaracionTab';
        await this.db.setSetting(key, enabled);
        const idx = this.state.settings.findIndex((s) => s.key === key);
        if (idx >= 0) this.state.settings[idx].value = enabled;
        else this.state.settings.push({ key, value: enabled });
        this.updateFeatureNavVisibility();
        if (this.currentView === 'registro') {
            this.renderFirstUseGuide();
        }
        if (!enabled && this.currentView === view) {
            await this.showView('registro');
        }
        this.notifyDriveDataChanged();
        this.setupFixedTopBar();
    }

    updateFeatureNavVisibility() {
        const isDesktop = !window.matchMedia('(max-width: 767px)').matches;
        const nominasEnabled = this.isFeatureTabEnabled('nominas');
        const declaracionEnabled = this.isFeatureTabEnabled('declaracion');
        const showNominas = isDesktop && nominasEnabled;
        const showDeclaracion = isDesktop && declaracionEnabled;
        document.querySelectorAll('.nav-btn[data-view="nominas"]').forEach((btn) => {
            btn.classList.toggle('hidden', !showNominas);
        });
        document.querySelectorAll('.nav-btn[data-view="declaracion"]').forEach((btn) => {
            btn.classList.toggle('hidden', !showDeclaracion);
        });
        const groupEl = document.getElementById('nominasDeclaracionNavGroup');
        if (groupEl) {
            groupEl.classList.toggle('hidden', !showNominas && !showDeclaracion);
        }

        const setMobileNodeVisible = (el, visible) => {
            if (!el) return;
            el.classList.toggle('hidden', !visible);
            el.hidden = !visible;
        };

        setMobileNodeVisible(document.getElementById('mobileSummaryNominasBtn'), nominasEnabled);
        setMobileNodeVisible(document.getElementById('mobileSummaryDeclaracionBtn'), declaracionEnabled);

        const nomTab = document.querySelector('#mobileSummaryTabs [data-summary-tab="nominas"]');
        const declTab = document.querySelector('#mobileSummaryTabs [data-summary-tab="declaracion"]');
        setMobileNodeVisible(nomTab, nominasEnabled);
        setMobileNodeVisible(declTab, declaracionEnabled);

        const visibleSummaryTabs = 1 + (nominasEnabled ? 1 : 0) + (declaracionEnabled ? 1 : 0);
        const tabsWrap = document.getElementById('mobileSummaryTabsWrap');
        const tabsGrid = document.getElementById('mobileSummaryTabs');
        if (tabsWrap) {
            setMobileNodeVisible(tabsWrap, visibleSummaryTabs > 1);
        }
        if (tabsGrid) {
            tabsGrid.classList.remove('grid-cols-1', 'grid-cols-2', 'grid-cols-3');
            tabsGrid.classList.add(
                visibleSummaryTabs >= 3 ? 'grid-cols-3' : (visibleSummaryTabs === 2 ? 'grid-cols-2' : 'grid-cols-1')
            );
        }
    }

    async refreshMobileMoreSummaryPreviews() {
        try {
            const anioMeta = document.getElementById('mobileSummaryAnioMeta');
            if (anioMeta) {
                const stats = await this.calculateAnnualStats(this.currentYear);
                const sign = stats.totalBalance >= 0 ? '+' : '';
                anioMeta.textContent = `${this.currentYear} · Balance ${sign}${this.formatCurrency(stats.totalBalance)} · Ahorro ${stats.savingsRate.toFixed(1)}%`;
            }
            const nomMeta = document.getElementById('mobileSummaryNominasMeta');
            if (nomMeta && this.isFeatureTabEnabled('nominas')) {
                await this.ensureNominasYearCache();
                let annualNeto = 0;
                let savedCount = 0;
                for (let m = 1; m <= 12; m++) {
                    const d = this._getPayrollDisplayData(m);
                    if (d?.isSaved) savedCount += 1;
                    annualNeto += Number(d?.results?.previsionNeto || 0);
                }
                nomMeta.textContent = `${this.currentYear} · Neto anual ${this.formatCurrency(annualNeto)} (${savedCount}/12 guardadas)`;
            }
            const declMeta = document.getElementById('mobileSummaryDeclaracionMeta');
            if (declMeta && this.isFeatureTabEnabled('declaracion')) {
                if (!this._lastDeclarationSummary || this._lastDeclarationSummary.year !== this.currentYear) {
                    await this.loadDeclaracionView();
                }
                const decl = this._lastDeclarationSummary;
                if (decl) {
                    const absRes = Math.abs(decl.resultado || 0);
                    const tag = (decl.resultado || 0) <= 0 ? 'A devolver' : 'A pagar';
                    declMeta.textContent = `${this.currentYear} · ${tag}: ${this.formatCurrency(absRes)}`;
                }
            }
        } catch (err) {
            console.error('Error actualizando previsualizaciones móviles:', err);
        }
    }

    async openMobileSummary(tab = 'anio') {
        if (tab === 'nominas' && !this.isFeatureTabEnabled('nominas')) tab = 'anio';
        if (tab === 'declaracion' && !this.isFeatureTabEnabled('declaracion')) tab = 'anio';
        this.closeMobileMoreSheet();
        const modal = document.getElementById('mobileSummaryModal');
        if (!modal) return;
        this.updateFeatureNavVisibility();
        modal.classList.remove('hidden');
        await this.renderMobileSummaryContent(tab);
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    closeMobileSummary() {
        document.getElementById('mobileSummaryModal')?.classList.add('hidden');
    }

    async renderMobileSummaryContent(tab = 'anio') {
        if (tab === 'nominas' && !this.isFeatureTabEnabled('nominas')) tab = 'anio';
        if (tab === 'declaracion' && !this.isFeatureTabEnabled('declaracion')) tab = 'anio';
        this.activeMobileSummaryTab = tab;

        const titles = {
            anio: 'Resumen Año Fiscal',
            nominas: 'Resumen Nóminas',
            declaracion: 'Resumen Declaración Renta'
        };
        const titleEl = document.getElementById('mobileSummaryTitle');
        const yearEl = document.getElementById('mobileSummaryYear');
        const bodyEl = document.getElementById('mobileSummaryBody');
        if (titleEl) titleEl.textContent = titles[tab] || 'Resumen';
        if (yearEl) yearEl.textContent = String(this.currentYear);

        document.querySelectorAll('#mobileSummaryTabs .mobile-summary-tab').forEach((btn) => {
            const tabKey = btn.dataset.summaryTab;
            const enabled = tabKey === 'anio' || this.isFeatureTabEnabled(tabKey);
            const active = tabKey === tab;
            btn.className = 'mobile-summary-tab w-full min-w-0 min-h-[40px] px-1.5 sm:px-3 py-1.5 text-xs rounded-lg transition-all text-center truncate ' + (
                active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
            ) + (enabled ? '' : ' hidden');
            btn.hidden = !enabled;
        });
        this.updateFeatureNavVisibility();

        if (!bodyEl) return;
        bodyEl.innerHTML = '<p class="text-xs text-slate-500 dark:text-slate-400 text-center py-6">Cargando resumen...</p>';

        try {
            if (tab === 'anio') {
                const stats = await this.calculateAnnualStats(this.currentYear);
                const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
                const balTone = stats.totalBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';

                let running = 0;
                const monthsCards = Array.from({ length: 12 }, (_, idx) => {
                    const mData = stats.monthlyData?.[idx] || { income: 0, expenses: 0 };
                    const net = (mData.income || 0) - (mData.expenses || 0);
                    running += net;
                    const netTone = net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
                    const sign = net > 0 ? '+' : '';
                    return `
                        <div class="flex flex-col gap-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                            <div class="flex items-center justify-between gap-2 min-w-0">
                                <p class="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">${monthNames[idx]}</p>
                                <p class="text-sm font-mono tabular-nums font-semibold shrink-0 ${netTone}">${sign}${this.formatCurrency(net)}</p>
                            </div>
                            <div class="flex flex-wrap items-baseline justify-between gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                <span class="min-w-0 wrap-anywhere">Ingr. ${this.formatCurrency(mData.income)} · Gast. ${this.formatCurrency(mData.expenses)}</span>
                                <span class="shrink-0">Acum. ${this.formatCurrency(running)}</span>
                            </div>
                        </div>`;
                }).join('');

                const topGroups = [...(stats.groups || [])]
                    .filter((g) => g.total > 0)
                    .sort((a, b) => b.total - a.total)
                    .slice(0, 5)
                    .map((g) => `
                        <div class="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0 text-xs">
                            <span class="flex items-center gap-2 min-w-0 flex-1 text-slate-700 dark:text-slate-200">
                                <span class="w-2 h-2 rounded-full shrink-0" style="background:${g.color}"></span>
                                <span class="truncate">${this.escapeHtml(g.name)}</span>
                            </span>
                            <span class="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">${this.formatCurrency(g.total)}</span>
                        </div>`).join('');

                bodyEl.innerHTML = `
                    <div class="grid grid-cols-2 gap-2.5">
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Total Ingresos</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">${this.formatCurrency(stats.totalIncome)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Total Gastos</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400 mt-0.5 truncate">${this.formatCurrency(stats.totalExpenses)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Balance Anual</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold ${balTone} mt-0.5 truncate">${stats.totalBalance >= 0 ? '+' : ''}${this.formatCurrency(stats.totalBalance)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Tasa de ahorro</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 mt-0.5 truncate">${stats.savingsRate.toFixed(1)}%</p>
                        </div>
                    </div>
                    ${topGroups ? `
                    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                        <h4 class="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">Principales partidas de gasto</h4>
                        ${topGroups}
                    </div>` : ''}
                    <div class="space-y-2">
                        <h4 class="text-xs font-semibold text-slate-700 dark:text-slate-200 px-0.5">Resumen mes a mes</h4>
                        ${monthsCards}
                    </div>`;
                return;
            }

            if (tab === 'nominas') {
                await this.ensureNominasYearCache();
                const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
                let totalNeto = 0;
                let totalDevengado = 0;
                let totalIRPF = 0;
                let totalDeducciones = 0;
                let savedCount = 0;

                const monthCards = [];
                for (let m = 1; m <= 12; m++) {
                    const d = this._getPayrollDisplayData(m);
                    const res = d?.results || {};
                    const neto = Number(res.previsionNeto || 0);
                    const dev = Number(res.totalDevengado || 0);
                    const irpf = Number(res.irpf || 0);
                    const ss = Number(res.mei || 0) + Number(res.contComunes || 0) + Number(res.formacion || 0) + Number(res.desempleo || 0);
                    const ded = Number(res.totalDeducciones || 0);
                    if (d?.isSaved) savedCount += 1;
                    totalNeto += neto;
                    totalDevengado += dev;
                    totalIRPF += irpf;
                    totalDeducciones += ded;

                    monthCards.push(`
                        <div class="flex flex-col gap-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                            <div class="flex items-center justify-between gap-2 min-w-0">
                                <p class="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">${monthNames[m - 1]} <span class="text-xs font-normal ${d?.isSaved ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}">· ${d?.isSaved ? 'Guardado' : 'Prev.'}</span></p>
                                <span class="text-sm font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">${this.formatCurrency(neto)}</span>
                            </div>
                            <div class="flex flex-wrap items-baseline justify-between gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                <span class="min-w-0 wrap-anywhere">Dev. ${this.formatCurrency(dev)} · IRPF ${this.formatCurrency(irpf)} · SS ${this.formatCurrency(ss)}</span>
                                <span class="font-sans shrink-0">Líquido</span>
                            </div>
                        </div>`);
                }

                bodyEl.innerHTML = `
                    <div class="grid grid-cols-2 gap-2.5">
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Neto anual (12m)</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">${this.formatCurrency(totalNeto)}</p>
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">${savedCount}/12 guardadas</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Total devengado</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">${this.formatCurrency(totalDevengado)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">IRPF retenido</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 mt-0.5 truncate">${this.formatCurrency(totalIRPF)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Total deducciones</p>
                            <p class="text-sm sm:text-base font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400 mt-0.5 truncate">${this.formatCurrency(totalDeducciones)}</p>
                        </div>
                    </div>
                    <div class="space-y-2">
                        <h4 class="text-xs font-semibold text-slate-700 dark:text-slate-200 px-0.5">Nóminas de ${this.currentYear}</h4>
                        ${monthCards.join('')}
                    </div>`;
                return;
            }

            if (tab === 'declaracion') {
                await this.loadDeclaracionView();
                const decl = this._lastDeclarationSummary;
                if (!decl) {
                    bodyEl.innerHTML = '<p class="text-xs text-slate-500 dark:text-slate-400 text-center py-6">No hay datos suficientes para calcular la declaración.</p>';
                    return;
                }
                const isRefund = (decl.resultado || 0) <= 0;
                const resTone = isRefund ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
                const resLabel = isRefund ? 'A devolver' : 'A pagar';
                const modLabel = decl.tributacionConjunta ? 'Conjunta' : 'Individual';
                const deds = decl.deductions || {};
                const activeDeds = Object.entries(deds)
                    .filter(([, val]) => Number(val) > 0.001)
                    .map(([k, val]) => `
                        <div class="flex items-baseline justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                            <span class="text-slate-600 dark:text-slate-300 capitalize min-w-0 flex-1 wrap-anywhere">${this.escapeHtml(k.replace(/([A-Z])/g, ' $1'))}</span>
                            <span class="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">${this.formatCurrency(val)}</span>
                        </div>`).join('');

                bodyEl.innerHTML = `
                    <div class="p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div class="min-w-0">
                            <p class="text-xs text-slate-500 dark:text-slate-400">Resultado estimado · ${modLabel}</p>
                            <p class="text-lg sm:text-xl font-mono tabular-nums font-bold ${resTone} mt-0.5 wrap-anywhere">${this.formatCurrency(Math.abs(decl.resultado || 0))} (${resLabel})</p>
                        </div>
                        <div class="flex sm:block gap-3 sm:text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 shrink-0">
                            <span class="block">Marginal ${(decl.tipoMarginal || 0).toFixed(1)}%</span>
                            <span class="block">Efectivo ${(decl.tipoEfectivo || 0).toFixed(1)}%</span>
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-2.5">
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Base Liq. General</p>
                            <p class="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">${this.formatCurrency(decl.baseLiquidableGeneral)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Base Liq. Ahorro</p>
                            <p class="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">${this.formatCurrency(decl.baseLiquidableAhorro)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Cuota Líquida</p>
                            <p class="text-sm font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 mt-0.5 truncate">${this.formatCurrency(decl.cuotaLiquida)}</p>
                        </div>
                        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 min-w-0">
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">Retenciones totales</p>
                            <p class="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">${this.formatCurrency(decl.totalRetenciones)}</p>
                        </div>
                    </div>
                    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 space-y-1.5 text-xs">
                        <div class="flex justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800"><span class="text-slate-500 min-w-0">Cuota Íntegra Total</span><span class="font-mono tabular-nums font-medium shrink-0">${this.formatCurrency(decl.cuotaIntegra)}</span></div>
                        <div class="flex justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800"><span class="text-slate-500 min-w-0">Minoración cuota Bizkaia</span><span class="font-mono tabular-nums text-emerald-600 shrink-0">-${this.formatCurrency(decl.minoracionCuota)}</span></div>
                        <div class="flex justify-between gap-2 py-1"><span class="text-slate-500 min-w-0">Deducciones aplicadas</span><span class="font-mono tabular-nums text-emerald-600 shrink-0">-${this.formatCurrency(decl.deductionsApplied)}</span></div>
                    </div>
                    ${activeDeds ? `
                    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                        <h4 class="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Desglose de deducciones activas</h4>
                        ${activeDeds}
                    </div>` : ''}`;
            }
        } catch (err) {
            console.error('Error renderizando resumen móvil:', err);
            bodyEl.innerHTML = '<p class="text-xs text-rose-600 dark:text-rose-400 text-center py-6">No se pudo cargar este resumen.</p>';
        }
    }

    /** Vistas navegables (swipe / atajos), respetando toggles y móvil */
    getNavigableViews({ mobile = false } = {}) {
        const views = ['registro', 'mes'];
        if (!mobile) views.push('anio');
        views.push('cuentas', 'categorias', 'estadisticas');
        if (!mobile) {
            if (this.isFeatureTabEnabled('nominas')) views.push('nominas');
            if (this.isFeatureTabEnabled('declaracion')) views.push('declaracion');
        }
        return views;
    }

    // Ocultar modal de configuración
    hideSettingsModal() {
        document.getElementById('settingsModal').classList.add('hidden');
    }

    promptBackupPassword({ title = 'Copia de seguridad cifrada', message = 'Introduce la contraseña de cifrado para descifrar este backup:' } = {}) {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4';
            overlay.innerHTML = `
                <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-5 shadow-xl space-y-4">
                    <div>
                        <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">${this.escapeHtml(title)}</h3>
                        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">${this.escapeHtml(message)}</p>
                    </div>
                    <form class="space-y-3">
                        <input type="password" autocomplete="current-password" class="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Contraseña de descifrado">
                        <div class="flex gap-2">
                            <button type="button" data-action="cancel" class="flex-1 py-2 px-3 text-sm font-medium rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700">Cancelar</button>
                            <button type="submit" class="flex-1 py-2 px-3 text-sm font-semibold rounded-xl bg-primary text-white hover:bg-blue-700">Descifrar</button>
                        </div>
                    </form>
                </div>
            `;
            document.body.appendChild(overlay);
            const form = overlay.querySelector('form');
            const input = overlay.querySelector('input');
            const cancelBtn = overlay.querySelector('[data-action="cancel"]');
            const finish = (val) => {
                overlay.remove();
                resolve(val);
            };
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                finish(input.value || '');
            });
            cancelBtn.addEventListener('click', () => finish(null));
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) finish(null);
            });
            setTimeout(() => input.focus(), 20);
        });
    }

    // Exportar datos
    async exportData() {
        try {
            const data = await this.db.exportAllData();
            if (Array.isArray(data.settings)) {
                data.settings = data.settings.filter((s) => s && s.key !== 'encryptionPassword');
            }
            const encInputVal = document.getElementById('encryptionPassword')?.value;
            const password = (encInputVal != null && encInputVal !== '')
                ? encInputVal
                : (this._sessionEncryptionPassword || '');
            this._sessionEncryptionPassword = password;
            const backupString = await this.backupManager.exportData(data, password);
            
            // Descargar archivo
            const blob = new Blob([backupString], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = this.backupManager.generateBackupFilename();
            a.click();
            URL.revokeObjectURL(url);
            
            this.showToast(
                password ? 'Datos exportados y cifrados correctamente' : 'Datos exportados correctamente',
                'success'
            );
            this.hideSettingsModal();
            
        } catch (error) {
            console.error('Error exportando datos:', error);
            this.showToast('Error al exportar datos', 'error');
        }
    }

    // Importar datos
    async importData() {
        try {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            
            input.onchange = async (e) => {
                try {
                    const file = e.target.files[0];
                    if (!file) return;
                    
                    const backupString = await file.text();
                    let password = document.getElementById('encryptionPassword')?.value
                        || this._sessionEncryptionPassword
                        || '';

                    let needsPasswordPrompt = false;
                    try {
                        const peek = JSON.parse(backupString);
                        needsPasswordPrompt = Boolean(peek?.encrypted || peek?.data?.encrypted);
                    } catch (_) { /* se validará en importData */ }

                    if (needsPasswordPrompt && !password) {
                        const entered = await this.promptBackupPassword();
                        if (entered === null) return;
                        password = entered;
                    }
                    
                    const { data, metadata } = await this.backupManager.importData(backupString, password);
                    await this.db.importAllData(data);
                    if (!(await this.demoManager?.isDemoActive(this.db))) {
                        await this.db.setSetting('demoSeedDismissed', true);
                    }
                    
                    await this.loadInitialData();
                    await this.refreshCurrentView();
                    this.notifyDriveDataChanged();
                    
                    this.showToast('Datos importados correctamente', 'success');
                    this.hideSettingsModal();
                } catch (err) {
                    console.error('Error importando datos:', err);
                    this.showToast(err.message || 'Error al importar datos', 'error');
                }
            };
            
            input.click();
            
        } catch (error) {
            console.error('Error importando datos:', error);
            this.showToast('Error al importar datos', 'error');
        }
    }

    /** Borra todos los datos locales tras confirmación. */
    async deleteAllData() {
        const ok = await this.showConfirm({
            title: 'Borrar todos los datos',
            message: 'Se eliminarán movimientos, cuentas, categorías, cierres de mes y ajustes.\n\nEsta acción no se puede deshacer. ¿Quieres continuar?',
            confirmLabel: 'Borrar todo',
            danger: true
        });

        if (!ok) {
            this.showToast('Borrado cancelado', 'info');
            return;
        }

        try {
            await this.db.clearAllData();
            await this.categoriesManager.initializeCategories(this.db);
            await this.db.setSetting('demoSeedDismissed', true);
            await this.loadInitialData();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
            this.hideSettingsModal();
            this.showToast('Todos los datos se han borrado', 'success');
        } catch (error) {
            console.error('Error borrando datos:', error);
            this.showToast(error.message || 'No se pudieron borrar los datos', 'error');
        }
    }

    // Sincronizar con Google Drive
    async syncWithGoogleDrive() {
        try {
            if (!this.driveSync) {
                this.showToast('Módulo de sync no disponible', 'error');
                return;
            }
            if (!this.driveSync.isConfigured()) {
                this.showToast('Configura GOOGLE_CLIENT_ID en js/google-config.js (ver README)', 'warning');
                return;
            }
            this.showToast('Sincronizando con Drive…', 'info');
            const result = await this.driveSync.syncNow();
            this.driveSync.updateStatusUI();
            if (result?.action === 'in_sync') {
                this.showToast('Ya estás al día con Drive', 'success');
            } else if (result?.action === 'pushed' || result?.action === 'pushed_initial') {
                this.showToast('Datos subidos a Drive', 'success');
            }
            // pulled already toasts inside pullIfNewer
        } catch (err) {
            console.error('syncWithGoogleDrive:', err);
            this.showToast(err.message || 'Error al sincronizar', 'error');
        }
    }

    // Configurar auto-backup
    setupAutoBackup() {
        if (this.autoBackupIntervalId != null) {
            clearInterval(this.autoBackupIntervalId);
            this.autoBackupIntervalId = null;
        }
        const autoBackup = this.isSettingTruthy('autoBackup');
        if (autoBackup) {
            this.autoBackupIntervalId = setInterval(() => {
                this.performAutoBackup();
            }, 24 * 60 * 60 * 1000);
        }
    }

    // Realizar backup automático (usa solo la contraseña en memoria de la sesión si existe)
    async performAutoBackup() {
        try {
            const data = await this.db.exportAllData();
            if (Array.isArray(data.settings)) {
                data.settings = data.settings.filter((s) => s && s.key !== 'encryptionPassword');
            }
            const password = this._sessionEncryptionPassword || '';
            const backupString = await this.backupManager.exportData(data, password);

            localStorage.setItem('autoBackup', backupString);
            console.log('Backup automático realizado');
        } catch (error) {
            console.error('Error en backup automático:', error);
        }
    }

    // Mostrar notificación toast moderna
    showToast(message, type = 'info', { title, duration = 3500 } = {}) {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        const titles = {
            success: 'Hecho',
            error: 'Error',
            warning: 'Atención',
            info: 'Info'
        };
        const icons = {
            success: 'check-circle',
            error: 'circle-alert',
            warning: 'triangle-alert',
            info: 'info'
        };
        const kind = ['success', 'error', 'warning', 'info'].includes(type) ? type : 'info';

        const el = document.createElement('div');
        el.className = `toast-item toast-${kind}`;
        el.setAttribute('role', 'status');
        el.innerHTML = `
            <div class="toast-icon">
                <i data-lucide="${icons[kind]}"></i>
            </div>
            <div class="toast-body">
                <div class="toast-title">${this.escapeHtml(title || titles[kind])}</div>
                <div class="toast-message">${this.escapeHtml(message)}</div>
            </div>
            <button type="button" class="toast-close" aria-label="Cerrar">
                <i data-lucide="x"></i>
            </button>
            <div class="toast-progress" style="animation-duration: ${duration}ms"></div>
        `;

        const remove = () => {
            if (el.dataset.removing) return;
            el.dataset.removing = '1';
            el.classList.add('toast-out');
            setTimeout(() => el.remove(), 280);
        };

        el.querySelector('.toast-close')?.addEventListener('click', remove);
        container.appendChild(el);
        if (typeof lucide !== 'undefined') lucide.createIcons();

        setTimeout(remove, duration);
    }

    getPartnerSharePercent() {
        const raw = this.state.settings.find(s => s.key === 'partnerSharePercent')?.value;
        const n = parseFloat(raw);
        if (Number.isNaN(n) || n <= 0) return 50;
        return Math.min(100, Math.max(1, n));
    }

    getPayrollEpsvMode() {
        const raw = this.state.settings.find(s => s.key === 'payrollEpsvMode')?.value;
        return raw === 'company_only' ? 'company_only' : 'mixed';
    }

    /** % de pertenencia a aplicar a un gasto (snapshot o cuenta conjunta). */
    resolveExpenseOwnershipPercent(transaction) {
        if (transaction.type !== 'expense') return 100;
        // Prioridad 1: Marcado explícito de gasto en pareja
        if (transaction.sharedWithPartner === true) {
            const pct = parseFloat(transaction.partnerSharePercent);
            if (!Number.isNaN(pct) && pct > 0) return Math.min(100, Math.max(1, pct));
            return this.getPartnerSharePercent();
        }
        if (transaction.sharedWithPartner === false) {
            return 100;
        }
        // Prioridad 2: Snapshot de la cuenta o pertenencia de cuenta
        if (transaction.accountOwnershipPercent != null && transaction.accountOwnershipPercent !== '') {
            const n = parseFloat(transaction.accountOwnershipPercent);
            if (!Number.isNaN(n) && n > 0) return Math.min(100, Math.max(1, n));
        }
        const account = this.state.accounts.find(a => String(a.id) === String(transaction.accountId));
        if (account?.isJoint) return this.getAccountOwnershipPercent(account);
        return 100;
    }

    getOwnershipPercentForAccountId(accountId) {
        const account = this.state.accounts.find(a => String(a.id) === String(accountId));
        return this.getAccountOwnershipPercent(account);
    }

    /** Importe que cuenta para el usuario (cuenta conjunta → % pertenencia). */
    getUserShareAmount(transaction) {
        const amount = parseFloat(transaction.amount) || 0;
        if (transaction.type !== 'expense') return amount;
        const pct = this.resolveExpenseOwnershipPercent(transaction);
        if (pct >= 100) return amount;
        return amount * (pct / 100);
    }

    getAccountOwnershipPercent(account) {
        if (!account?.isJoint) return 100;
        const n = parseFloat(account.ownershipPercent);
        if (Number.isNaN(n) || n <= 0) return 50;
        return Math.min(100, Math.max(1, n));
    }

    getUserOwnedBalance(fullBalance, account) {
        return (parseFloat(fullBalance) || 0) * (this.getAccountOwnershipPercent(account) / 100);
    }

    toggleJointAccountFields() {
        const joint = document.getElementById('accountIsJoint');
        const fields = document.getElementById('accountOwnershipFields');
        if (!fields) return;
        fields.classList.toggle('hidden', !joint?.checked);
    }

    // Formatear moneda
    formatCurrency(amount) {
        return new Intl.NumberFormat('es-ES', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    }

    // Formatear fecha en local (evita desfase UTC en cadenas YYYY-MM-DD)
    formatDate(dateString) {
        if (!dateString) return '';
        const { year, monthIndex, day } = this.getLocalDateParts(dateString);
        if (Number.isFinite(year)) {
            return new Date(year, monthIndex, day).toLocaleDateString('es-ES');
        }
        const d = new Date(dateString);
        return Number.isNaN(d.getTime()) ? String(dateString) : d.toLocaleDateString('es-ES');
    }

    // Cargar datos de cuentas y mostrarlos en la UI
    async loadAccountsData() {
        try {
            const today = this.accountsManager.toLocalDateStr(new Date());
            const endOfMonth = this.accountsManager.toLocalDateStr(
                new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
            );
            const [balancesHoy, balancesFinMes, allAccounts] = await Promise.all([
                this.accountsManager.calculateCurrentBalances(this.db, { asOfDate: today, includeInactive: true }),
                this.accountsManager.calculateCurrentBalances(this.db, { asOfDate: endOfMonth, includeInactive: true }),
                this.accountsManager.getAccounts(this.db, { includeInactive: true })
            ]);
            const accounts = allAccounts.filter((acc) => acc.isActive !== false);
            const archivedAccounts = allAccounts.filter((acc) => acc.isActive === false);
            const monthLabel = new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

            const activeCountEl = document.getElementById('accountsActiveCount');
            const archivedCountEl = document.getElementById('accountsArchivedCount');
            if (activeCountEl) activeCountEl.textContent = String(accounts.length);
            if (archivedCountEl) archivedCountEl.textContent = String(archivedAccounts.length);

            const filterMode = this.accountsFilter === 'archived' ? 'archived' : 'active';
            const filterActiveCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
            const filterInactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];
            document.querySelectorAll('#accountsStatusFilter .accounts-filter-btn').forEach((btn) => {
                const active = btn.dataset.accountsFilter === filterMode;
                btn.classList.remove(...filterActiveCls, ...filterInactiveCls);
                btn.classList.add(...(active ? filterActiveCls : filterInactiveCls));
            });

            const sumMine = (balances) => {
                let principal = 0;
                let savings = 0;
                let total = 0;
                accounts.forEach(acc => {
                    const bal = balances[acc.id]?.currentBalance ?? acc.initialBalance;
                    const mine = this.getUserOwnedBalance(bal, acc);
                    if (acc.type === 'corriente' || acc.name.toLowerCase().includes('principal')) {
                        principal += mine;
                    } else if (acc.type === 'ahorro') {
                        savings += mine;
                    }
                    total += mine;
                });
                return { principal, savings, total };
            };

            const hoy = sumMine(balancesHoy);
            const fin = sumMine(balancesFinMes);

            document.getElementById('saldoPrincipal').textContent = this.formatCurrency(hoy.principal);
            document.getElementById('saldoAhorro').textContent = this.formatCurrency(hoy.savings);
            document.getElementById('saldoTotal').textContent = this.formatCurrency(hoy.total);

            const setFinMes = (id, amount) => {
                const el = document.getElementById(id);
                if (el) el.textContent = `Fin de mes (${monthLabel}): ${this.formatCurrency(amount)}`;
            };
            setFinMes('saldoPrincipalFinMes', fin.principal);
            setFinMes('saldoAhorroFinMes', fin.savings);
            setFinMes('saldoTotalFinMes', fin.total);

            const totalHint = document.getElementById('saldoTotalHint');
            if (totalHint) totalHint.textContent = 'Saldo a hoy';

            // Renderizar la lista de cuentas (activas o archivadas según filtro)
            const listContainer = document.getElementById('accountsList');
            const visibleAccounts = filterMode === 'archived' ? archivedAccounts : accounts;
            if (listContainer) {
                if (visibleAccounts.length === 0) {
                    const emptyText = filterMode === 'archived'
                        ? 'No hay cuentas archivadas.'
                        : 'No hay cuentas bancarias activas.';
                    listContainer.innerHTML = `<p class="text-slate-500 dark:text-slate-400 text-sm text-center py-4">${emptyText}</p>`;
                } else {
                    const categories = await this.categoriesManager.getAllCategoriesFlat(this.db);
                    const accountName = (id) => allAccounts.find(a => String(a.id) === String(id))?.name || 'Cuenta';

                    listContainer.innerHTML = visibleAccounts.map(acc => {
                        const isArchived = acc.isActive === false;
                        const balHoy = balancesHoy[acc.id]?.currentBalance ?? acc.initialBalance;
                        const balFin = balancesFinMes[acc.id]?.currentBalance ?? acc.initialBalance;
                        const mineHoy = this.getUserOwnedBalance(balHoy, acc);
                        const mineFin = this.getUserOwnedBalance(balFin, acc);
                        const txCount = balancesHoy[acc.id]?.transactionCount ?? 0;
                        const typeLabel = acc.type.charAt(0).toUpperCase() + acc.type.slice(1);
                        const jointHint = acc.isJoint
                            ? ` · conjunta ${this.getAccountOwnershipPercent(acc)}% (total ${this.formatCurrency(balHoy)})`
                            : '';
                        const finDiffers = !isArchived && Math.abs(mineFin - mineHoy) >= 0.005;
                        const finLine = finDiffers
                            ? `<p class="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">Fin de mes: ${this.formatCurrency(mineFin)}</p>`
                            : '';
                        const accKey = String(acc.id);
                        const expanded = this.expandedAccountIds.has(accKey);
                        const chevron = expanded ? 'chevron-down' : 'chevron-right';
                        const recentHtml = expanded
                            ? this.buildAccountRecentTxHtml(acc.id, categories, accountName)
                            : '';
                        const actionButtonsHtml = isArchived
                            ? `
                                <button type="button" class="min-h-[36px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-lg whitespace-nowrap" onclick="app.reactivateAccount(${JSON.stringify(acc.id)})" title="Reactivar cuenta">
                                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                                    <span>Reactivar</span>
                                </button>
                            `
                            : `
                                <button type="button" class="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2.5 md:p-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg" onclick="app.editAccount(${JSON.stringify(acc.id)})" title="Editar">
                                    <i data-lucide="edit-2" class="w-4 h-4"></i>
                                </button>
                                <button type="button" class="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2.5 md:p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg" onclick="app.deleteAccount(${JSON.stringify(acc.id)})" title="Eliminar o desactivar">
                                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                                </button>
                            `;
                        return `
                            <div class="bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden ${isArchived ? 'opacity-85' : ''}" data-account-id="${accKey}">
                                <div class="p-3 sm:p-4 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors space-y-2.5 sm:space-y-0 sm:flex sm:items-start sm:justify-between sm:gap-3">
                                    <button type="button" class="flex items-start space-x-3 min-h-[44px] md:min-h-0 min-w-0 w-full sm:flex-1 text-left account-expand-btn" data-account-id="${accKey}" title="Ver últimos movimientos">
                                        <i data-lucide="${chevron}" class="w-4 h-4 text-slate-400 flex-shrink-0 mt-1"></i>
                                        <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white flex-shrink-0" style="background-color: ${acc.color || '#3b82f6'}">
                                            <i data-lucide="${acc.type === 'tarjeta' ? 'credit-card' : 'wallet'}" class="w-5 h-5"></i>
                                        </div>
                                        <div class="min-w-0 flex-1">
                                            <div class="flex items-baseline justify-between gap-2 sm:block">
                                                <p class="text-sm font-medium text-slate-900 dark:text-slate-100 wrap-anywhere">${this.escapeHtml(acc.name)}${acc.isJoint ? ' <span class="text-xs font-normal text-pink-600 dark:text-pink-400">conjunta</span>' : ''}${isArchived ? ' <span class="text-xs font-normal text-slate-500 dark:text-slate-400">· archivada</span>' : ''}</p>
                                                <p class="sm:hidden text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">${this.formatCurrency(mineHoy)}</p>
                                            </div>
                                            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed wrap-anywhere">${this.escapeHtml(typeLabel)} · ${this.escapeHtml(acc.bank || 'Sin banco')}</p>
                                            <p class="text-xs text-slate-500 dark:text-slate-400 wrap-anywhere">${txCount} movimientos${jointHint}</p>
                                        </div>
                                    </button>
                                    <div class="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 pl-2 sm:pl-0 sm:flex-shrink-0">
                                        <div class="text-left sm:text-right min-w-0">
                                            <p class="hidden sm:block text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">${this.formatCurrency(mineHoy)}</p>
                                            <p class="text-xs text-slate-500 dark:text-slate-400">${acc.isJoint ? 'Tu parte · a hoy' : 'Saldo a hoy'}</p>
                                            ${finLine}
                                        </div>
                                        <div class="flex items-center space-x-1 flex-shrink-0 ml-auto sm-ml-0">
                                            ${actionButtonsHtml}
                                        </div>
                                    </div>
                                </div>
                                <div class="account-recent-panel ${expanded ? '' : 'hidden'} border-t border-slate-200 dark:border-slate-700 px-3 sm:px-4 pb-3" data-account-id="${accKey}">
                                    ${recentHtml}
                                </div>
                            </div>
                        `;
                    }).join('');

                    listContainer.querySelectorAll('.account-expand-btn').forEach((btn) => {
                        btn.addEventListener('click', () => this.toggleAccountRecent(btn.dataset.accountId));
                    });
                    if (typeof lucide !== 'undefined') lucide.createIcons();
                }
            }
        } catch (error) {
            console.error('Error al cargar datos de cuentas:', error);
        }
    }

    getAccountRecentTransactions(accountId, limit = 10) {
        const id = String(accountId);
        const today = this.accountsManager.toLocalDateStr(new Date());

        const sorted = (this.state.transactions || [])
            .filter((t) => {
                if (t.isClosingAdjustment) return false;
                const txDate = (t.date || '').toString().split('T')[0];
                if (txDate && txDate > today) return false;
                if (String(t.accountId) === id) return true;
                if (t.isTransfer && (String(t.fromAccountId) === id || String(t.toAccountId) === id)) return true;
                return false;
            })
            .sort((a, b) => this.compareTransactionsChronoDesc(a, b));

        const seenTransfers = new Set();
        const unique = [];
        for (const t of sorted) {
            if (t.isTransfer && t.transferId) {
                if (seenTransfers.has(t.transferId)) continue;
                seenTransfers.add(t.transferId);
                const out = sorted.find((x) => x.transferId === t.transferId && x.transferRole === 'out') || t;
                unique.push(out);
            } else {
                unique.push(t);
            }
            if (unique.length >= limit) break;
        }
        return unique;
    }

    buildAccountRecentTxHtml(accountId, categories, accountName) {
        const txs = this.getAccountRecentTransactions(accountId, 10);
        if (!txs.length) {
            return '<p class="text-xs text-slate-500 dark:text-slate-400 py-2">Sin movimientos hasta hoy</p>';
        }

        return `<p class="text-xs font-medium text-slate-500 dark:text-slate-400 pt-2.5 pb-1.5">Últimos movimientos (hasta hoy)</p>
            <div class="space-y-1.5">${txs.map((transaction) => {
            const isTransfer = !!transaction.isTransfer;
            const isIncome = !isTransfer && transaction.type === 'income';
            const amountClass = isTransfer
                ? 'text-blue-600 dark:text-blue-400'
                : (isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
            const cat = categories.find((c) => c.id === (transaction.subcategory || transaction.category));
            let label;
            let displayAmount;
            let prefix = isIncome ? '+' : '-';

            if (isTransfer) {
                const from = accountName(transaction.fromAccountId);
                const to = accountName(transaction.toAccountId);
                label = `${from} → ${to}`;
                displayAmount = transaction.userAmount ?? transaction.amount;
                prefix = '';
            } else {
                label = cat?.name || transaction.description || transaction.category;
                displayAmount = this.getUserShareAmount(transaction);
            }

            return `
                <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-1 md:gap-2 py-2 md:py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <div class="flex items-start md:items-center justify-between gap-2 min-w-0 flex-1">
                        <div class="min-w-0 flex-1 pr-1">
                            <p class="text-xs font-medium wrap-anywhere text-slate-800 dark:text-slate-100">${this.escapeHtml(label)}${isTransfer ? ' <span class="text-blue-600 dark:text-blue-400">transfer.</span>' : ''}</p>
                            <p class="hidden md:block text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">${this.formatDate(transaction.date)}</p>
                        </div>
                        <span class="md:hidden text-xs font-mono tabular-nums font-semibold shrink-0 ${amountClass}">${prefix}${this.formatCurrency(Math.abs(displayAmount))}</span>
                    </div>
                    <div class="flex items-center justify-between md:justify-end gap-1 flex-shrink-0">
                        <span class="md:hidden text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">${this.formatDate(transaction.date)}</span>
                        <div class="flex items-center gap-0.5 flex-shrink-0">
                            <span class="hidden md:inline text-xs font-mono tabular-nums font-semibold mr-1 ${amountClass}">${prefix}${this.formatCurrency(Math.abs(displayAmount))}</span>
                            <button type="button" class="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg" onclick="app.editTransaction(${JSON.stringify(transaction.id)})" title="Editar">
                                <i data-lucide="pencil" class="w-4 h-4 md:w-3.5 md:h-3.5"></i>
                            </button>
                            <button type="button" class="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg" onclick="app.deleteTransaction(${JSON.stringify(transaction.id)})" title="Eliminar">
                                <i data-lucide="trash-2" class="w-4 h-4 md:w-3.5 md:h-3.5"></i>
                            </button>
                        </div>
                    </div>
                </div>`;
        }).join('')}</div>`;
    }

    async toggleAccountRecent(accountId) {
        const key = String(accountId);
        if (this.expandedAccountIds.has(key)) {
            this.expandedAccountIds.delete(key);
        } else {
            this.expandedAccountIds.add(key);
        }
        await this.loadAccountsData();
    }

    getProjectionPreferences() {
        const def = this.accountsManager?.getDefaultProjectionConfig() || {
            monthsToProject: 12,
            includeSeasonality: true,
            seasonalFactors: { 1: 1.2, 2: 0.9, 3: 1, 4: 1, 5: 1.1, 6: 1.1, 7: 1.2, 8: 1.1, 9: 1, 10: 1, 11: 1.1, 12: 1.3 }
        };
        const raw = this.getSettingValue('projectionPreferences', null);
        const monthsNum = parseInt(raw?.months ?? def.monthsToProject, 10);
        const months = [6, 12, 24].includes(monthsNum) ? monthsNum : 12;
        const seasonalFactors = { ...def.seasonalFactors };
        if (raw?.seasonalFactors && typeof raw.seasonalFactors === 'object') {
            for (let m = 1; m <= 12; m++) {
                const v = parseFloat(raw.seasonalFactors[m] ?? raw.seasonalFactors[String(m)]);
                if (Number.isFinite(v) && v >= 0.1 && v <= 5) {
                    seasonalFactors[m] = Math.round(v * 100) / 100;
                }
            }
        }
        return {
            months,
            includeSeasonality: raw?.includeSeasonality !== undefined ? !!raw.includeSeasonality : !!def.includeSeasonality,
            seasonalFactors,
            excludedAccountIds: Array.isArray(raw?.excludedAccountIds) ? raw.excludedAccountIds.map((id) => String(id)) : []
        };
    }

    syncProjectionPreferencesToManager() {
        const prefs = this.getProjectionPreferences();
        this.accountsManager?.applyProjectionPreferences(prefs);
        return prefs;
    }

    async saveProjectionPreferences(nextPrefs) {
        const merged = {
            ...this.getProjectionPreferences(),
            ...(nextPrefs || {})
        };
        await this.setSettingValue('projectionPreferences', merged);
        this.accountsManager?.applyProjectionPreferences(merged);
        this.notifyDriveDataChanged();
        return merged;
    }

    bindProjectionConfigEvents() {
        if (this._projConfigEventsBound) return;
        this._projConfigEventsBound = true;

        document.querySelectorAll('.proj-horizon-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const months = parseInt(btn.dataset.months, 10);
                if (![6, 12, 24].includes(months)) return;
                await this.saveProjectionPreferences({ months });
                await this.loadProjectionData();
            });
        });

        document.getElementById('toggleProjectionConfigBtn')?.addEventListener('click', () => {
            document.getElementById('projectionConfigPanel')?.classList.toggle('hidden');
        });

        document.getElementById('projIncludeSeasonality')?.addEventListener('change', async (e) => {
            await this.saveProjectionPreferences({ includeSeasonality: !!e.target.checked });
            await this.loadProjectionData();
        });

        document.getElementById('projAutoSeasonalityBtn')?.addEventListener('click', async () => {
            if (!this.accountsManager) return;
            const prefs = this.getProjectionPreferences();
            const res = await this.accountsManager.calculateHistoricalSeasonalFactors(this.db, {
                excludedAccountIds: prefs.excludedAccountIds
            });
            if (!res.ok) {
                this.showToast('Necesitas al menos 2 meses con gastos variables registrados para calcular la estacionalidad', 'warning');
                return;
            }
            await this.saveProjectionPreferences({
                seasonalFactors: res.factors,
                includeSeasonality: true
            });
            await this.loadProjectionData();
            this.showToast(`Estacionalidad calculada con ${res.observedMonths} mes(es) de histórico`, 'success');
        });

        document.getElementById('projResetSeasonalityBtn')?.addEventListener('click', async () => {
            const def = this.accountsManager?.getDefaultProjectionConfig()?.seasonalFactors || {};
            await this.saveProjectionPreferences({ seasonalFactors: { ...def } });
            await this.loadProjectionData();
            this.showToast('Factores estacionales restablecidos', 'info');
        });
    }

    renderProjectionConfigControls(accounts = [], prefs = null) {
        const p = prefs || this.getProjectionPreferences();
        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'ring-1', 'ring-slate-900/5', 'dark:ring-white/10', 'font-semibold'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100', 'font-medium'];

        document.querySelectorAll('.proj-horizon-btn').forEach((btn) => {
            const active = parseInt(btn.dataset.months, 10) === p.months;
            btn.classList.remove(...activeCls, ...inactiveCls);
            btn.classList.add(...(active ? activeCls : inactiveCls));
        });

        const seaCheck = document.getElementById('projIncludeSeasonality');
        const seaGrid = document.getElementById('projSeasonalityGrid');
        if (seaCheck) seaCheck.checked = !!p.includeSeasonality;
        if (seaGrid) {
            const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
            seaGrid.classList.toggle('opacity-50', !p.includeSeasonality);
            seaGrid.innerHTML = monthNames.map((name, idx) => {
                const m = idx + 1;
                const factor = p.seasonalFactors?.[m] ?? 1.0;
                return `
                    <label class="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] min-w-0">
                        <span class="text-slate-500 dark:text-slate-400 shrink-0">${name}</span>
                        <input type="number" step="0.05" min="0.1" max="5" data-proj-season-month="${m}" value="${Number(factor).toFixed(2)}"
                            class="w-12 min-w-0 text-right font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none">
                    </label>`;
            }).join('');

            seaGrid.querySelectorAll('[data-proj-season-month]').forEach((input) => {
                input.addEventListener('change', async () => {
                    const m = parseInt(input.dataset.projSeasonMonth, 10);
                    const val = parseFloat(input.value);
                    const nextFactors = { ...(this.getProjectionPreferences().seasonalFactors || {}) };
                    nextFactors[m] = Number.isFinite(val) ? Math.max(0.1, Math.min(5, Math.round(val * 100) / 100)) : 1.0;
                    input.value = nextFactors[m].toFixed(2);
                    await this.saveProjectionPreferences({ seasonalFactors: nextFactors });
                    await this.loadProjectionData();
                });
            });
        }

        const accList = document.getElementById('projAccountsList');
        if (accList) {
            const excludedSet = new Set((p.excludedAccountIds || []).map((id) => String(id)));
            accList.innerHTML = (accounts || []).map((acc) => {
                const included = !excludedSet.has(String(acc.id));
                return `
                    <label class="inline-flex items-center gap-1.5 max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input type="checkbox" data-proj-account-id="${this.escapeHtml(String(acc.id))}" ${included ? 'checked' : ''} class="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 shrink-0">
                        <span class="truncate">${this.escapeHtml(acc.name)}</span>
                    </label>`;
            }).join('');

            accList.querySelectorAll('[data-proj-account-id]').forEach((cb) => {
                cb.addEventListener('change', async () => {
                    const nextExcluded = [...accList.querySelectorAll('[data-proj-account-id]')]
                        .filter((el) => !el.checked)
                        .map((el) => String(el.dataset.projAccountId));
                    if (nextExcluded.length >= accounts.length && accounts.length > 0) {
                        cb.checked = true;
                        this.showToast('Mantén al menos una cuenta incluida en la proyección', 'warning');
                        return;
                    }
                    await this.saveProjectionPreferences({ excludedAccountIds: nextExcluded });
                    await this.loadProjectionData();
                });
            });
        }
    }

    // Cargar proyección de saldos (sin inflación, base mensual real y con flujo mensual neto)
    async loadProjectionData() {
        try {
            const accounts = await this.accountsManager.getAccounts(this.db);
            const prefs = this.syncProjectionPreferencesToManager();
            this.renderProjectionConfigControls(accounts, prefs);

            const subtitleEl = document.getElementById('projectionSubtitle');
            const summaryBar = document.getElementById('projectionSummaryBar');
            const container = document.getElementById('projectionChart');
            if (!container) return;

            if (accounts.length === 0) {
                if (subtitleEl) subtitleEl.textContent = 'Sin cuentas activas';
                summaryBar?.classList.add('hidden');
                return;
            }

            const projectionResult = await this.accountsManager.projectTotalFutureBalances(
                this.db,
                prefs.months,
                { excludedAccountIds: prefs.excludedAccountIds }
            );

            const summary = projectionResult.summary || {};
            if (subtitleEl) {
                const extras = [];
                if (prefs.includeSeasonality) extras.push('estacional');
                if (summary.minBalance < 0) extras.push('alerta saldo negativo');
                subtitleEl.textContent = `${projectionResult.label} · ${prefs.months} meses${extras.length ? ' · ' + extras.join(' · ') : ''}`;
            }

            if (summaryBar && projectionResult.projections?.length) {
                const startBal = projectionResult.currentBalance || 0;
                const endBal = projectionResult.projections[projectionResult.projections.length - 1].projectedBalance || 0;
                const delta = endBal - startBal;
                const monthlyNet = summary.avgMonthlyNet ?? (delta / Math.max(1, projectionResult.projections.length));
                const startEl = document.getElementById('projSummaryStart');
                const endEl = document.getElementById('projSummaryEnd');
                const monthlyNetEl = document.getElementById('projSummaryMonthlyNet');
                const deltaEl = document.getElementById('projSummaryDelta');
                if (startEl) startEl.textContent = this.formatCurrency(startBal);
                if (endEl) endEl.textContent = this.formatCurrency(endBal);
                if (monthlyNetEl) {
                    const sign = monthlyNet > 0 ? '+' : '';
                    monthlyNetEl.textContent = `${sign}${this.formatCurrency(monthlyNet)}`;
                    monthlyNetEl.className = `font-mono tabular-nums font-semibold ${monthlyNet >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
                }
                if (deltaEl) {
                    const sign = delta > 0 ? '+' : '';
                    deltaEl.textContent = `${sign}${this.formatCurrency(delta)}`;
                    deltaEl.className = `font-mono tabular-nums font-semibold ${delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
                }
                summaryBar.classList.remove('hidden');
            }

            container.innerHTML = '<canvas id="projectionCanvas" class="w-full h-full"></canvas>';
            const ctx = document.getElementById('projectionCanvas').getContext('2d');

            if (window.projectionChartInstance) {
                window.projectionChartInstance.destroy();
            }

            const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
            const points = projectionResult.projections || [];
            const labels = ['Hoy', ...points.map(p => `${monthNames[p.month - 1]} ${p.year}`)];
            const data = [projectionResult.currentBalance || 0, ...points.map(p => p.projectedBalance)];

            const isDark = document.documentElement.classList.contains('dark');
            const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
            const tickColor = isDark ? '#94a3b8' : '#64748b';
            const self = this;

            window.projectionChartInstance = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [{
                        label: 'Saldo total proyectado',
                        data: data,
                        borderColor: '#3b82f6',
                        backgroundColor: 'rgba(59, 130, 246, 0.1)',
                        fill: true,
                        tension: 0.3,
                        borderWidth: 2,
                        pointRadius: 3
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: {
                            ticks: { color: tickColor },
                            grid: { color: gridColor }
                        },
                        y: {
                            ticks: {
                                color: tickColor,
                                callback: function(value) {
                                    return value.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
                                }
                            },
                            grid: { color: gridColor }
                        }
                    },
                    plugins: {
                        legend: {
                            labels: { color: tickColor }
                        },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const idx = context.dataIndex;
                                    if (idx === 0) {
                                        return `Saldo actual: ${self.formatCurrency(context.raw)}`;
                                    }
                                    const pt = points[idx - 1];
                                    if (!pt) return `Saldo: ${self.formatCurrency(context.raw)}`;
                                    return [
                                        `Saldo est.: ${self.formatCurrency(pt.projectedBalance)}`,
                                        `Ingresos est.: +${self.formatCurrency(pt.projectedIncome)}`,
                                        `Gastos est.: -${self.formatCurrency(pt.projectedExpenses)}`,
                                        `Flujo neto: ${pt.netFlow >= 0 ? '+' : ''}${self.formatCurrency(pt.netFlow)}`
                                    ];
                                }
                            }
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error al cargar proyecciones:', error);
            const el = document.getElementById('projectionChart');
            if (el) el.innerHTML = `<p class="text-red-500 text-center py-4">Error al generar proyección: ${this.escapeHtml(error.message || '')}</p>`;
        }
    }

    // Cargar resumen del cierre de mes (sustituye el análisis previsión vs apuntado)
    async loadVarianceData() {
        try {
            const container = document.getElementById('varianceAnalysis');
            if (!container) return;

            const year = this.currentYear;
            const month = this.currentMonth;
            const closing = await this.accountsManager.getMonthClosing(this.db, year, month);
            const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

            if (!closing) {
                container.innerHTML = `
                    <p class="text-slate-500 dark:text-slate-400 text-sm">
                        Aún no hay cierre para <span class="capitalize font-medium text-slate-700 dark:text-slate-200">${monthLabel}</span>.
                        Ve a la vista Mes e introduce el saldo real de cada cuenta.
                    </p>`;
                return;
            }

            const opening = (closing.openingBalances || []).reduce((s, r) => s + (parseFloat(r.balance) || 0), 0);
            const realChange = closing.totalActual - opening;
            const dev = closing.totalDeviation;
            const sign = dev > 0 ? '+' : '';

            container.innerHTML = `
                <p class="text-sm text-slate-600 dark:text-slate-400 mb-3 capitalize">Cierre de <strong class="text-slate-800 dark:text-slate-100">${monthLabel}</strong>
                    <span class="text-xs text-slate-400">· ${new Date(closing.closedAt).toLocaleDateString('es-ES')}</span>
                </p>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                    <div class="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                        <p class="text-xs text-slate-500 dark:text-slate-400">Saldo contable</p>
                        <p class="text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">${this.formatCurrency(closing.totalBook)}</p>
                    </div>
                    <div class="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                        <p class="text-xs text-slate-500 dark:text-slate-400">Saldo real</p>
                        <p class="text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">${this.formatCurrency(closing.totalActual)}</p>
                    </div>
                    <div class="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                        <p class="text-xs text-slate-500 dark:text-slate-400">Desviación</p>
                        <p class="text-sm font-mono tabular-nums font-semibold mt-0.5 ${dev >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${sign}${this.formatCurrency(dev)}</p>
                    </div>
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400 mb-3">
                    Cambio real de saldo: <strong class="font-mono tabular-nums text-slate-700 dark:text-slate-200">${this.formatCurrency(realChange)}</strong>
                    (apertura ${this.formatCurrency(opening)} → cierre ${this.formatCurrency(closing.totalActual)})
                </p>
                <div class="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                    <table class="w-full text-xs">
                        <thead class="bg-slate-50 dark:bg-slate-800/70">
                            <tr>
                                <th class="px-3 py-2 text-left text-slate-600 dark:text-slate-300">Cuenta</th>
                                <th class="px-3 py-2 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">Contable</th>
                                <th class="px-3 py-2 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">Real</th>
                                <th class="px-3 py-2 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">Desv.</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                            ${(closing.accounts || []).map(a => {
                                const d = a.deviation;
                                const s = d > 0 ? '+' : '';
                                return `<tr>
                                    <td class="px-3 py-2 text-slate-800 dark:text-slate-100 wrap-anywhere">${this.escapeHtml(a.accountName || a.accountId)}</td>
                                    <td class="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">${this.formatCurrency(a.bookBalance)}</td>
                                    <td class="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">${this.formatCurrency(a.actualBalance)}</td>
                                    <td class="px-3 py-2 text-right font-mono tabular-nums font-medium whitespace-nowrap ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${s}${this.formatCurrency(d)}</td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } catch (error) {
            console.error('Error al cargar cierre de mes:', error);
            const el = document.getElementById('varianceAnalysis');
            if (el) el.innerHTML = '<p class="text-rose-500 text-center py-4">Error al cargar el cierre de mes.</p>';
        }
    }

    hideMonthClosingModal() {
        document.getElementById('monthClosingModal')?.classList.add('hidden');
    }

    async openMonthClosingModal() {
        try {
            const year = this.currentYear;
            const month = this.currentMonth;
            const form = await this.accountsManager.prepareMonthClosingForm(this.db, year, month);
            const modal = document.getElementById('monthClosingModal');
            const rowsEl = document.getElementById('monthClosingRows');
            const titleEl = document.getElementById('monthClosingTitle');
            if (!modal || !rowsEl) return;

            const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
            if (titleEl) {
                titleEl.textContent = form.existing ? `Editar cierre · ${monthLabel}` : `Cerrar mes · ${monthLabel}`;
            }

            rowsEl.innerHTML = form.rows.map(row => {
                const d = row.deviation;
                const sign = d > 0 ? '+' : '';
                const jointHint = row.isJoint
                    ? ` · tu parte ${row.ownershipPercent}%`
                    : '';
                const bookLabel = row.isJoint
                    ? `Contable (tuyos): ${this.formatCurrency(row.bookBalance)}`
                    : `Contable: ${this.formatCurrency(row.bookBalance)}`;
                const formulaHint = `${this.formatCurrency(row.openingMine ?? row.openingFull ?? 0)} + ${this.formatCurrency(row.monthIncome || 0)} − ${this.formatCurrency(row.monthExpense || 0)}`;
                return `
                    <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40" data-account-id="${row.accountId}">
                        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-1 gap-1 sm:gap-2">
                            <span class="text-sm font-medium text-slate-900 dark:text-slate-100 wrap-anywhere min-w-0">${this.escapeHtml(row.accountName)}${row.isJoint ? ' <span class="text-xs font-normal text-pink-600 dark:text-pink-400">conjunta</span>' : ''}</span>
                            <span class="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 sm:text-right shrink-0">${bookLabel}</span>
                        </div>
                        <p class="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mb-2 wrap-anywhere" title="${this.escapeHtml(formulaHint)}">${this.escapeHtml(formulaHint)}</p>
                        <label class="block text-xs text-slate-600 dark:text-slate-400 mb-1">Saldo real en banco (€)${jointHint}</label>
                        <input type="number" step="0.01" class="closing-actual-input w-full px-3 py-2 font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                            data-account-id="${row.accountId}"
                            data-book="${row.bookBalance}"
                            data-ownership="${row.ownershipPercent}"
                            value="${row.actualBalanceFull}">
                        <p class="closing-row-dev text-xs font-mono tabular-nums mt-1.5 ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">
                            Desviación (tu parte): ${sign}${this.formatCurrency(d)}
                        </p>
                    </div>
                `;
            }).join('');

            const updateTotals = () => {
                let totalDev = 0;
                rowsEl.querySelectorAll('.closing-actual-input').forEach(input => {
                    const bookShare = parseFloat(input.dataset.book) || 0;
                    const ownership = (parseFloat(input.dataset.ownership) || 100) / 100;
                    const actualFull = parseFloat(input.value);
                    const actualShare = Number.isNaN(actualFull) ? NaN : actualFull * ownership;
                    const dev = Number.isNaN(actualShare) ? 0 : actualShare - bookShare;
                    totalDev += Number.isNaN(actualShare) ? 0 : dev;
                    const label = input.closest('[data-account-id]')?.querySelector('.closing-row-dev');
                    if (label) {
                        const s = dev > 0 ? '+' : '';
                        if (Number.isNaN(actualShare)) {
                            label.textContent = 'Introduce un saldo';
                            label.className = 'closing-row-dev text-xs mt-1.5 text-slate-500';
                        } else {
                            const shareHint = ownership < 1
                                ? ` · tuyos ${this.formatCurrency(actualShare)}`
                                : '';
                            label.textContent = `Desviación (tu parte): ${s}${this.formatCurrency(dev)}${shareHint}`;
                            label.className = `closing-row-dev text-xs font-mono tabular-nums mt-1.5 ${dev >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
                        }
                    }
                });
                const totalEl = document.getElementById('monthClosingTotalDev');
                if (totalEl) {
                    const s = totalDev > 0 ? '+' : '';
                    totalEl.textContent = `${s}${this.formatCurrency(totalDev)}`;
                    totalEl.className = `text-lg font-mono tabular-nums font-bold ${totalDev >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
                }
            };

            rowsEl.querySelectorAll('.closing-actual-input').forEach(input => {
                input.addEventListener('input', updateTotals);
            });
            updateTotals();

            modal.classList.remove('hidden');
            setTimeout(() => lucide.createIcons(), 50);
        } catch (error) {
            console.error('Error abriendo cierre de mes:', error);
            this.showToast('No se pudo abrir el cierre de mes', 'error');
        }
    }

    async saveMonthClosingFromModal() {
        try {
            const rowsEl = document.getElementById('monthClosingRows');
            if (!rowsEl) return;

            const actualBalances = {};
            let invalid = false;
            rowsEl.querySelectorAll('.closing-actual-input').forEach(input => {
                const val = parseFloat(input.value);
                if (Number.isNaN(val)) invalid = true;
                actualBalances[input.dataset.accountId] = val;
            });
            if (invalid) {
                this.showToast('Revisa los saldos reales introducidos', 'error');
                return;
            }

            await this.accountsManager.saveMonthClosing(
                this.db,
                this.currentYear,
                this.currentMonth,
                actualBalances
            );

            this.state.transactions = await this.db.getAll('transactions');
            this.hideMonthClosingModal();
            await this.refreshCurrentView();
            this.showToast('Cierre de mes guardado', 'success');
            this.notifyDriveDataChanged();
        } catch (error) {
            console.error('Error guardando cierre:', error);
            this.showToast(error.message || 'Error al guardar el cierre', 'error');
        }
    }

    /** Obtiene el total anual de ingresos en la categoría Alquiler del sistema */
    getAnnualRentalGrossFromCategories(year = this.currentYear) {
        const yNum = Number(year);
        const categories = Array.isArray(this.state?.categories) ? this.state.categories : [];
        const exactIncomeCatIds = new Set(['ingreso_alquiler']);
        const fallbackIncomeCatIds = new Set(['alquiler', 'ingreso_alquiler']);

        categories.forEach((cat) => {
            if (cat?.type !== 'income') return;
            const normName = String(cat?.name || '').trim().toLowerCase();
            if (cat?.id === 'ingreso_alquiler' || normName === 'alquiler') {
                exactIncomeCatIds.add(cat.id);
                fallbackIncomeCatIds.add(cat.id);
            }
        });

        let primaryTotal = 0;
        let primaryCount = 0;
        let fallbackTotal = 0;
        let fallbackCount = 0;

        (this.state?.transactions || []).forEach((t) => {
            if (!t || t.isClosingAdjustment || t.isTransfer || t.type !== 'income') return;
            if (this.getLocalYear(t.date) !== yNum) return;

            const amount = this.getUserShareAmount(t);
            if (!Number.isFinite(amount)) return;

            if (exactIncomeCatIds.has(t.category)) {
                primaryTotal += amount;
                primaryCount += 1;
            } else if (fallbackIncomeCatIds.has(t.category)) {
                fallbackTotal += amount;
                fallbackCount += 1;
            }
        });

        const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
        if (primaryCount > 0) {
            return { total: r2(primaryTotal), count: primaryCount };
        }
        return { total: r2(fallbackTotal), count: fallbackCount };
    }

    // Calcular y mostrar estimación fiscal (Bizkaia Norma Foral)
    async calculateAndDisplayTaxDeclaration() {
        try {
            const paramsRes = await this.taxEngine.getYearParamsResolution(this.db, this.currentYear);
            const rentalRes = await this.rentalManager.getYearConfigResolution(this.db, this.currentYear);
            const currentParams = paramsRes.params;
            const rentalConfig = rentalRes.config;

            const incomeData = {
                nominaBaseIRPF: 0,
                nomina: 0,
                retencionTrabajo: 0,
                retenciones: 0,
                epsvEmpresa: 0,
                epsvTrabajador: 0,
                epsvExtra: Number(currentParams.epsvExtraManual) || 0,
                alquilerRendimientoNeto: 0,
                intereses: 0,
                dividendos: 0,
                gananciasPatrimoniales: 0,
                perdidasPatrimoniales: 0,
                compensaciones: 0,
                otrosIngresos: 0,
                retencionCapitalMobiliario: 0,
                retencionCapitalInmobiliario: 0,
                otrasRetenciones: 0
            };

            const pPers = currentParams.personal || {};
            const expensesData = {
                gastosTrabajoSS: 0,
                gastosDeducibles: 0,
                alquilerViviendaHabitual: Number(pPers.alquilerViviendaImporte ?? currentParams.deductionAlquilerViviendaHabitual) || 0,
                viviendaHabitual: Number(pPers.viviendaHabitualImporte ?? currentParams.deductionViviendaHabitual) || 0,
                donativos: Number(pPers.donativosImporte ?? currentParams.deductionDonativos) || 0,
                sindicatosColegios: Number(pPers.cuotaSindicatos ?? currentParams.deductionSindicatosColegios) || 0,
                otrasDeduccionesCuota: Number(pPers.otrasDeducciones ?? currentParams.otrasDeduccionesCuota) || 0
            };

            // 1. Nóminas del año fiscal (pestaña Nóminas: solo meses calculados) o datos manuales (prioritarios si el interruptor está activo)
            const readInputNum = (id, savedVal) => {
                const el = document.getElementById(id);
                if (!el) return Number(savedVal) || 0;
                if (el.value === '') return 0;
                const v = Number(el.value);
                return Number.isFinite(v) ? v : 0;
            };
            const manualBaseIRPF = readInputNum('rentaManualBaseIRPF', currentParams.manualBaseIRPF);
            const manualGastosSS = readInputNum('rentaManualGastosSS', currentParams.manualGastosSS);
            const manualRetencion = readInputNum('rentaManualRetencion', currentParams.manualRetencion);
            const manualEpsv = readInputNum('rentaManualEpsv', currentParams.manualEpsv);
            const manualToggleEl = document.getElementById('rentaManualWorkEnabled');
            const manualToggleChecked = manualToggleEl ? !!manualToggleEl.checked : Boolean(currentParams.manualWorkEnabled);
            const hasManualValues = manualBaseIRPF > 0 || manualGastosSS > 0 || manualRetencion > 0 || manualEpsv > 0;

            const payrollEpsvMode = this.getPayrollEpsvMode();
            const payrollHistory = await this.payrollManager.getPayrollHistory(this.db, this.currentYear);
            let hasPayrollRecords = false;
            let payrollMonthCount = 0;
            payrollHistory.forEach((raw) => {
                const isCalculated = Boolean(raw.calculatedAt || raw.results?.previsionNeto != null || raw.results?.baseIRPF != null);
                if (!isCalculated) return;
                const p = this.payrollManager.toLegacyShape(raw);
                if (!p) return;
                hasPayrollRecords = true;
                payrollMonthCount += 1;
                const baseIrpf = raw.results?.baseIRPF ?? raw.results?.baseIrpf ?? p.irpf?.base ?? p.gross?.monthly ?? 0;
                incomeData.nominaBaseIRPF += baseIrpf;
                incomeData.nomina += baseIrpf;
                incomeData.retencionTrabajo += raw.results?.irpf ?? p.irpf?.retencion ?? 0;
                const hasSeparateEpsv = raw.results?.epsvEmpresa != null || raw.results?.epsvTrabajador != null;
                const rawEpsvFallback = Number(raw.results?.epsv ?? p.epsv?.contribution) || 0;
                const epsvEmpresaVal = hasSeparateEpsv
                    ? (Number(raw.results?.epsvEmpresa) || 0)
                    : rawEpsvFallback;
                const epsvTrabajadorVal = hasSeparateEpsv
                    ? (Number(raw.results?.epsvTrabajador) || 0)
                    : (payrollEpsvMode === 'mixed' ? rawEpsvFallback : 0);
                incomeData.epsvEmpresa += epsvEmpresaVal;
                incomeData.epsvTrabajador += epsvTrabajadorVal;

                const ssMonth = (raw.results?.mei || 0) + (raw.results?.contComunes || 0)
                    + (raw.results?.formacion || 0) + (raw.results?.desempleo || 0);
                expensesData.gastosTrabajoSS += ssMonth || (p.cotizaciones?.total || 0);
            });

            // Si está activo el interruptor manual, sus valores tienen prioridad estricta sobre Nóminas y movimientos ordinarios.
            // Si no está activo, solo se usan valores manuales cuando no existen nóminas en el ejercicio.
            const usingManualWork = manualToggleChecked || (!hasPayrollRecords && hasManualValues);
            if (usingManualWork) {
                incomeData.nominaBaseIRPF = manualBaseIRPF;
                incomeData.nomina = manualBaseIRPF;
                incomeData.retencionTrabajo = manualRetencion;
                incomeData.epsvEmpresa = 0;
                incomeData.epsvTrabajador = manualEpsv;
                expensesData.gastosTrabajoSS = manualGastosSS;
            }
            incomeData.retenciones = incomeData.retencionTrabajo;

            const manualStatusBadge = document.getElementById('rentaManualWorkStatusBadge');
            const manualResumenEl = document.getElementById('rentaManualWorkResumen');
            if (manualStatusBadge) {
                manualStatusBadge.textContent = manualToggleChecked
                    ? '· Manual prioritario (activo)'
                    : (usingManualWork
                        ? '· Manual (sin nóminas)'
                        : (hasPayrollRecords ? `· Leyendo Nóminas (${payrollMonthCount} meses)` : '· Sin nóminas'));
            }
            if (manualResumenEl) {
                manualResumenEl.textContent = usingManualWork
                    ? `Calculando con datos manuales${manualToggleChecked ? ' (prioridad activa)' : ''}: Base IRPF ${this.formatCurrency(manualBaseIRPF)} · SS ${this.formatCurrency(manualGastosSS)} · IRPF pagado ${this.formatCurrency(manualRetencion)} · EPSV ${this.formatCurrency(manualEpsv)}.`
                    : (hasPayrollRecords
                        ? (hasManualValues
                            ? `Hay ${payrollMonthCount} nóminas guardadas activas. Activa el interruptor superior para dar prioridad a los datos manuales.`
                            : `Leyendo ${payrollMonthCount} nóminas guardadas. Activa el interruptor para introducir datos manuales con prioridad sobre Nóminas.`)
                        : 'No hay nóminas guardadas para este ejercicio. Activa el interruptor o rellena estos campos para calcular sin nóminas.');
            }

            // 2. Alquiler de inmueble (Base del Ahorro Bizkaia, leyendo categoría Alquiler del sistema)
            const rentalGrossInfo = this.getAnnualRentalGrossFromCategories(this.currentYear);
            const rentalEffectiveEnabled = (rentalRes.isDefault && rentalGrossInfo.total > 0)
                ? true
                : !!rentalConfig.enabled;
            const rentalSummary = this.rentalManager.calculateAnnualSummaryFromConfig(rentalConfig, rentalGrossInfo.total);
            if (rentalEffectiveEnabled) {
                incomeData.alquilerRendimientoNeto = rentalSummary.rendimientoFiscal;
                const rentalResumenEl = document.getElementById('rentaAlquilerResumen');
                if (rentalResumenEl) {
                    rentalResumenEl.innerHTML = `
                        <div><span class="text-slate-500">Ingreso bruto (cat. Alquiler · ${rentalGrossInfo.count} mov.):</span> <strong class="font-mono tabular-nums text-slate-800 dark:text-slate-200">${this.formatCurrency(rentalSummary.grossAnnual)}</strong></div>
                        <div><span class="text-slate-500">Bonificación (${rentalConfig.bonificationPct}%):</span> <strong class="font-mono tabular-nums text-emerald-600">-${this.formatCurrency(rentalSummary.bonificationAmount)}</strong></div>
                        <div><span class="text-slate-500">Gastos anuales (Int + Rep):</span> <strong class="font-mono tabular-nums text-slate-800 dark:text-slate-200">-${this.formatCurrency(rentalSummary.totalExpenses)}</strong></div>
                        <div><span class="text-slate-500">Rto. Capital Inmobiliario:</span> <strong class="font-mono tabular-nums ${rentalSummary.rendimientoFiscal >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400'}">${this.formatCurrency(rentalSummary.rendimientoFiscal)}</strong></div>
                    `;
                }
            } else {
                const rentalResumenEl = document.getElementById('rentaAlquilerResumen');
                if (rentalResumenEl) rentalResumenEl.innerHTML = `<span class="text-slate-400 col-span-2 sm:col-span-4">Alquiler desactivado (detectado en cat. Alquiler: ${this.formatCurrency(rentalGrossInfo.total)}).</span>`;
            }

            // 3. Cuenta Remunerada (Base del Ahorro: Capital Mobiliario + Retención)
            const remConfig = currentParams.remunerada || currentParams.cuentaRemunerada || {};
            const remSummary = this.taxEngine.calculateRemuneradaAnnual(remConfig);
            this.updateRemuneradaMonthlyTableDisplay(remSummary);
            if (remConfig.enabled) {
                incomeData.intereses += remSummary.totalBruto;
                incomeData.retencionCapitalMobiliario += remSummary.totalRetencion;
                const remResumenEl = document.getElementById('rentaRemuneradaResumen');
                if (remResumenEl) {
                    remResumenEl.innerHTML = `
                        <div><span class="text-slate-500">Rto. Bruto anual:</span> <strong class="font-mono tabular-nums text-slate-800 dark:text-slate-200">${this.formatCurrency(remSummary.totalBruto)}</strong></div>
                        <div><span class="text-slate-500">Retención (${remSummary.withholdingPct}%):</span> <strong class="font-mono tabular-nums text-rose-500">${this.formatCurrency(remSummary.totalRetencion)}</strong></div>
                        <div><span class="text-slate-500">Rto. Neto anual:</span> <strong class="font-mono tabular-nums text-emerald-600">${this.formatCurrency(remSummary.totalNeto)}</strong></div>
                        <div><span class="text-slate-500">Capital final:</span> <strong class="font-mono tabular-nums text-blue-600 dark:text-blue-400">${this.formatCurrency(remSummary.finalCapital)}</strong></div>
                    `;
                }
            } else {
                const remResumenEl = document.getElementById('rentaRemuneradaResumen');
                if (remResumenEl) remResumenEl.innerHTML = '<span class="text-slate-400 col-span-2 sm:col-span-4">Cuenta remunerada desactivada.</span>';
            }

            // 4. Transacciones ordinarias del año fiscal (sin desfase UTC y alineado con CategoriesManager)
            const categoryById = new Map();
            const subNameById = new Map();
            (this.state.categories || []).forEach((cat) => {
                if (!cat?.id) return;
                categoryById.set(cat.id, cat);
                (cat.subcategories || []).forEach((sub) => {
                    if (sub?.id) {
                        subNameById.set(sub.id, String(sub.name || '').trim().toLowerCase());
                    }
                });
            });

            const yearTransactions = this.state.transactions.filter(t => {
                if (!t || t.isClosingAdjustment || t.isTransfer) return false;
                return this.getLocalYear(t.date) === Number(this.currentYear);
            });

            yearTransactions.forEach(t => {
                const amount = this.getUserShareAmount(t);
                if (!Number.isFinite(amount)) return;

                if (t.type === 'income') {
                    const catId = t.category;
                    if (catId === 'ingreso_dividendos' || catId === 'dividendos') {
                        incomeData.dividendos += amount;
                    } else if (catId === 'ingreso_intereses' || catId === 'intereses') {
                        incomeData.intereses += amount;
                    } else if (catId === 'ingreso_ganancias' || catId === 'ganancias_patrimoniales') {
                        incomeData.gananciasPatrimoniales += amount;
                    } else if (catId === 'ingreso_compensaciones' || catId === 'compensaciones') {
                        incomeData.compensaciones += amount;
                    } else if (catId === 'ingreso_otros' || catId === 'otros_ingresos') {
                        incomeData.otrosIngresos += amount;
                    } else if (catId === 'ingreso_nomina' || catId === 'nomina') {
                        if (!hasPayrollRecords && !usingManualWork) {
                            incomeData.nominaBaseIRPF += amount;
                            incomeData.nomina += amount;
                            incomeData.retencionTrabajo += amount * 0.15;
                        }
                    } else if (catId !== 'ingreso_alquiler' && catId !== 'alquiler') {
                        const catObj = categoryById.get(catId);
                        if (catObj?.fiscalImpact) {
                            incomeData.otrosIngresos += amount;
                        }
                    }
                } else if (t.type === 'expense') {
                    const subId = t.subcategory || '';
                    const subNorm = subNameById.get(subId) || '';
                    const catId = t.category || '';
                    const catNorm = String(categoryById.get(catId)?.name || '').trim().toLowerCase();

                    const isEpsvExpense = catId === 'plan_pensiones' || subId === 'plan_pensiones'
                        || subId.includes('epsv') || subNorm.includes('epsv') || subNorm.includes('plan de pensiones') || catNorm.includes('epsv');
                    const isDonativosExpense = subId === 'donaciones' || subId === 'donativos'
                        || subId.includes('donacion') || subId.includes('donativo') || subNorm.includes('donacion') || subNorm.includes('donativo');
                    const isSindicatoExpense = subId === 'sindicatos' || subId.includes('sindicat') || subNorm.includes('sindicat');

                    if (!usingManualWork && isEpsvExpense) {
                        incomeData.epsvTrabajador += amount;
                    } else if (isDonativosExpense && !(pPers.donativosImporte || currentParams.deductionDonativos)) {
                        expensesData.donativos += amount;
                    } else if (isSindicatoExpense && !(pPers.cuotaSindicatos || currentParams.deductionSindicatosColegios)) {
                        expensesData.sindicatosColegios += amount;
                    }
                }
            });
            incomeData.retenciones = incomeData.retencionTrabajo;

            // 5. Cálculo foral completo
            const declaration = await this.taxEngine.calculateTaxDeclaration(
                incomeData,
                expensesData,
                currentParams,
                this.currentYear
            );

            // 6. Actualizar 4 KPIs principales y barra de composición visual
            const bgEl = document.getElementById('baseGeneral');
            if (bgEl) bgEl.textContent = this.formatCurrency(declaration.baseLiquidableGeneral);
            const bgSub = document.getElementById('baseGeneralSub');
            if (bgSub) {
                const conjTxt = declaration.reduccionConjunta > 0 ? ` · Conj: -${this.formatCurrency(declaration.reduccionConjunta)}` : '';
                bgSub.textContent = `Imp: ${this.formatCurrency(declaration.baseGeneral)} · EPSV: -${this.formatCurrency(declaration.reduccionPrevision)}${conjTxt}`;
            }

            const baEl = document.getElementById('baseAhorro');
            if (baEl) baEl.textContent = this.formatCurrency(declaration.baseLiquidableAhorro);
            const baSub = document.getElementById('baseAhorroSub');
            if (baSub) baSub.textContent = `Mob: ${this.formatCurrency(declaration.capitalMobiliario)} · Inmob: ${this.formatCurrency(declaration.capitalInmobiliario)}`;

            const clEl = document.getElementById('cuotaLiquidaKpi');
            if (clEl) clEl.textContent = this.formatCurrency(declaration.cuotaLiquida);
            const clSub = document.getElementById('cuotaLiquidaSub');
            if (clSub) clSub.textContent = `Íntegra: ${this.formatCurrency(declaration.cuotaIntegra)} · Deduc: -${this.formatCurrency(declaration.deductionsApplied)}`;

            const resEl = document.getElementById('resultadoFiscal');
            const resSub = document.getElementById('resultadoFiscalSub');
            if (resEl) {
                const absRes = Math.abs(declaration.resultado);
                const isRefund = declaration.resultado <= 0;
                resEl.textContent = `${this.formatCurrency(absRes)} ${isRefund ? '(A devolver)' : '(A pagar)'}`;
                resEl.className = `text-lg sm:text-xl font-mono tabular-nums font-bold wrap-anywhere ${isRefund ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
            }
            if (resSub) {
                resSub.textContent = `Retenciones: ${this.formatCurrency(declaration.totalRetenciones)} · Cuota líq: ${this.formatCurrency(declaration.cuotaLiquida)}`;
            }

            // Resumen visual de liquidación
            const cuotaPreviaTotal = (declaration.cuotaIntegraGeneralPrevia || 0) + (declaration.cuotaIntegraAhorro || 0);
            const minAmt = declaration.minoracionCuota || 0;
            const dedAmt = declaration.deductionsApplied || 0;
            const liqAmt = declaration.cuotaLiquida || 0;

            const headlineEl = document.getElementById('rentaVisualHeadline');
            if (headlineEl) {
                const modLabel = declaration.tributacionConjunta ? 'Conjunta' : 'Individual';
                headlineEl.textContent = `${modLabel} · Cuota previa ${this.formatCurrency(cuotaPreviaTotal)} → Líquida ${this.formatCurrency(liqAmt)}`;
            }
            const pctLiq = cuotaPreviaTotal > 0 ? Math.min(100, (liqAmt / cuotaPreviaTotal) * 100) : 0;
            const pctDed = cuotaPreviaTotal > 0 ? Math.min(100 - pctLiq, (dedAmt / cuotaPreviaTotal) * 100) : 0;
            const pctMin = cuotaPreviaTotal > 0 ? Math.max(0, 100 - pctLiq - pctDed) : 0;

            const barLiq = document.getElementById('rentaBarCuotaLiquida');
            const barDed = document.getElementById('rentaBarDeducciones');
            const barMin = document.getElementById('rentaBarMinoracion');
            if (barLiq) barLiq.style.width = `${pctLiq.toFixed(2)}%`;
            if (barDed) barDed.style.width = `${pctDed.toFixed(2)}%`;
            if (barMin) barMin.style.width = `${pctMin.toFixed(2)}%`;

            const legendEl = document.getElementById('rentaVisualLegend');
            if (legendEl) {
                legendEl.innerHTML = `
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-blue-600 dark:bg-blue-500"></span>Cuota líquida <strong class="font-mono tabular-nums">${this.formatCurrency(liqAmt)}</strong></span>
                        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500 dark:bg-emerald-400"></span>Deducciones <strong class="font-mono tabular-nums">${this.formatCurrency(dedAmt)}</strong></span>
                        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-amber-400 dark:bg-amber-500"></span>Minoración <strong class="font-mono tabular-nums">${this.formatCurrency(minAmt)}</strong></span>
                    </div>
                    <div class="font-mono tabular-nums text-slate-500 dark:text-slate-400">Retenciones: <strong class="text-slate-800 dark:text-slate-200">${this.formatCurrency(declaration.totalRetenciones)}</strong></div>
                `;
            }

            const alertsEl = document.getElementById('rentaVisualAlerts');
            if (alertsEl) {
                const alertLines = [];
                if (declaration.insuficienciaCuota > 0) {
                    alertLines.push(`<p class="text-amber-600 dark:text-amber-400">Insuficiencia de cuota: <strong>${this.formatCurrency(declaration.insuficienciaCuota)}</strong> de deducciones no aplicadas al superar la cuota íntegra.</p>`);
                }
                (declaration.incompatibilities || []).forEach(inc => {
                    alertLines.push(`<p class="text-rose-600 dark:text-rose-400">${this.escapeHtml(inc.reason)}</p>`);
                });
                if (alertLines.length) {
                    alertsEl.innerHTML = alertLines.join('');
                    alertsEl.classList.remove('hidden');
                } else {
                    alertsEl.innerHTML = '';
                    alertsEl.classList.add('hidden');
                }
            }

            // Tipos impositivos
            const tmEl = document.getElementById('tipoMarginal');
            if (tmEl) tmEl.textContent = `${(declaration.tipoMarginal || 0).toFixed(1)}%`;
            const teEl = document.getElementById('tipoEfectivo');
            if (teEl) teEl.textContent = `${(declaration.tipoEfectivo || 0).toFixed(1)}%`;

            // Desglose de bases
            const taxDetailsEl = document.getElementById('taxDetails');
            if (taxDetailsEl) {
                taxDetailsEl.innerHTML = `
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Rendimientos íntegros trabajo (Base IRPF + EPSV emp.):</span>
                        <span class="font-mono font-medium shrink-0 text-right">${this.formatCurrency(declaration.ingresosTrabajo)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Gastos deducibles Seg. Social:</span>
                        <span class="font-mono text-red-500 shrink-0 text-right">-${this.formatCurrency(declaration.gastosTrabajoSS)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Bonificación del trabajo (Art. 23 Bizkaia):</span>
                        <span class="font-mono text-emerald-600 shrink-0 text-right">-${this.formatCurrency(declaration.bonificacionTrabajo)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-medium">
                        <span class="text-slate-800 dark:text-slate-200 min-w-0 flex-1 wrap-anywhere">Base Imponible General:</span>
                        <span class="font-mono shrink-0 text-right">${this.formatCurrency(declaration.baseGeneral)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-blue-600 dark:text-blue-400">
                        <span class="min-w-0 flex-1 wrap-anywhere">Reducción EPSV / Planes de pensiones:</span>
                        <span class="font-mono shrink-0 text-right">-${this.formatCurrency(declaration.reduccionPrevision)}</span>
                    </div>
                    ${(declaration.tributacionConjunta || declaration.reduccionConjunta > 0) ? `
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-blue-600 dark:text-blue-400">
                        <span class="min-w-0 flex-1 wrap-anywhere">Reducción por tributación conjunta:</span>
                        <span class="font-mono shrink-0 text-right">-${this.formatCurrency(declaration.reduccionConjunta)}</span>
                    </div>` : ''}
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-semibold bg-slate-50 dark:bg-slate-800/40 px-1 rounded">
                        <span class="min-w-0 flex-1 wrap-anywhere">Base Liquidable General:</span>
                        <span class="font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0 text-right">${this.formatCurrency(declaration.baseLiquidableGeneral)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 pt-2">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Rendimiento capital mobiliario:</span>
                        <span class="font-mono tabular-nums font-medium shrink-0 text-right">${this.formatCurrency(declaration.capitalMobiliario)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Rendimiento capital inmobiliario (Alquiler):</span>
                        <span class="font-mono tabular-nums font-medium shrink-0 text-right ${declaration.capitalInmobiliario < 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}">${this.formatCurrency(declaration.capitalInmobiliario)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-semibold bg-emerald-50/60 dark:bg-emerald-950/30 px-1 rounded">
                        <span class="min-w-0 flex-1 wrap-anywhere">Base Liquidable del Ahorro (Mob + Inmob):</span>
                        <span class="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0 text-right">${this.formatCurrency(declaration.baseLiquidableAhorro)}</span>
                    </div>
                `;
            }

            // Desglose de cuota y liquidación
            const taxLiqEl = document.getElementById('taxLiquidacionDetails');
            if (taxLiqEl) {
                const dedAppliedText = declaration.insuficienciaCuota > 0
                    ? `-${this.formatCurrency(declaration.deductionsApplied)} (de ${this.formatCurrency(declaration.totalDeductions)})`
                    : `-${this.formatCurrency(declaration.totalDeductions)}`;
                taxLiqEl.innerHTML = `
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Cuota previa General:</span>
                        <span class="font-mono shrink-0 text-right">${this.formatCurrency(declaration.cuotaIntegraGeneralPrevia)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-emerald-600">
                        <span class="min-w-0 flex-1 wrap-anywhere">Minoración de cuota Bizkaia:</span>
                        <span class="font-mono shrink-0 text-right">-${this.formatCurrency(declaration.minoracionCuota)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Cuota íntegra General:</span>
                        <span class="font-mono font-medium shrink-0 text-right">${this.formatCurrency(declaration.cuotaIntegraGeneral)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400 min-w-0 flex-1 wrap-anywhere">Cuota íntegra Ahorro:</span>
                        <span class="font-mono font-medium shrink-0 text-right">${this.formatCurrency(declaration.cuotaIntegraAhorro)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-medium">
                        <span class="text-slate-800 dark:text-slate-200 min-w-0 flex-1 wrap-anywhere">Cuota Íntegra Total:</span>
                        <span class="font-mono shrink-0 text-right">${this.formatCurrency(declaration.cuotaIntegra)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-emerald-600 dark:text-emerald-400 font-medium">
                        <span class="min-w-0 flex-1 wrap-anywhere">Deducciones aplicadas:</span>
                        <span class="font-mono shrink-0 text-right">${dedAppliedText}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-bold bg-slate-50 dark:bg-slate-800/50 px-1 rounded">
                        <span class="min-w-0 flex-1 wrap-anywhere">Cuota Líquida:</span>
                        <span class="font-mono shrink-0 text-right">${this.formatCurrency(declaration.cuotaLiquida)}</span>
                    </div>
                    <div class="flex items-baseline justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                        <span class="min-w-0 flex-1 wrap-anywhere">Retenciones a cuenta (Trabajo + Remunerada + Atrib.):</span>
                        <span class="font-mono shrink-0 text-right">${this.formatCurrency(declaration.totalRetenciones)}</span>
                    </div>
                    <div class="flex flex-wrap items-baseline justify-between gap-2 text-sm py-1.5 font-bold ${declaration.resultado <= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">
                        <span class="min-w-0">Resultado Final:</span>
                        <span class="font-mono shrink-0 text-right">${this.formatCurrency(Math.abs(declaration.resultado))} ${declaration.resultado <= 0 ? '(A DEVOLVER)' : '(A PAGAR)'}</span>
                    </div>
                `;
            }

            // Lista de deducciones, subtotales de bloque y avisos en Situación personal
            const deds = declaration.deductions || {};
            const blockTotals = declaration.deductionBlockTotals || {};
            const dedWarnings = declaration.deductionWarnings || {};
            const epsvBaseEl = document.getElementById('rentaEpsvBaseReadonly');
            if (epsvBaseEl) epsvBaseEl.textContent = this.formatCurrency(declaration.epsvTrabajador || 0);
            const sumDedEl = document.getElementById('rentaSumaDeduccionesCell');
            if (sumDedEl) sumDedEl.textContent = this.formatCurrency(declaration.totalDeductions || 0);
            const personalSumHeaderEl = document.getElementById('rentaPersonalSummaryTotal');
            if (personalSumHeaderEl) {
                personalSumHeaderEl.textContent = (declaration.totalDeductions || 0) > 0
                    ? `(${this.formatCurrency(declaration.totalDeductions)})`
                    : '';
            }

            document.querySelectorAll('#rentaPersonalDetails [data-ded-block]').forEach((el) => {
                const key = el.dataset.dedBlock;
                el.textContent = this.formatCurrency(Number(blockTotals[key]) || 0);
            });

            document.querySelectorAll('#rentaPersonalDetails [data-ded-warn]').forEach((el) => {
                const key = el.dataset.dedWarn;
                const msg = dedWarnings[key] || '';
                el.textContent = msg;
                el.classList.toggle('hidden', !msg);
            });

            document.querySelectorAll('#rentaPersonalDetails [data-ded-cell]').forEach((cell) => {
                const key = cell.dataset.dedCell;
                if (key === 'retencionesAtribuibles') {
                    cell.textContent = this.formatCurrency(Number(declaration.paramsUsed?.personal?.retencionesAtribuibles) || 0);
                } else {
                    cell.textContent = this.formatCurrency(Number(deds[key]) || 0);
                }
            });

            this._lastDeclarationSummary = { ...declaration, year: declaration.year ?? this.currentYear };

            const dedListEl = document.getElementById('deductionsList');
            if (dedListEl) {
                const drUsed = declaration.paramsUsed?.deductionRates || {};
                const epsvPct = declaration.epsvEffectiveRatePct ?? (declaration.isUnder36 ? 25 : 20);
                const items = [
                    { label: `EPSV / Sist. previsión social (${epsvPct}%)`, val: deds.epsv, limitHint: `Límite red. base ${(declaration.paramsUsed?.epsvReductionMax ?? 5000).toLocaleString('es-ES')} € · Art. 91 bis/ter` },
                    { label: 'Inversión vivienda habitual (Art. 87)', val: deds.viviendaHabitual, limitHint: 'Tope 1.530 € (general) / 1.955 € (<36 o FN)' },
                    { label: 'Alquiler vivienda habitual (Art. 86)', val: deds.alquilerVivienda, limitHint: 'Tope 1.600 € (20%) / 2.800 € (35% <36)' },
                    { label: 'Cuenta vivienda', val: deds.cuentaVivienda, limitHint: 'Tope 1.530 € (18%) / 1.955 € (23% <36)' },
                    { label: 'Rehabilitación vivienda alquilada (Art. 87 bis)', val: deds.rehabilitacionAlquilada, limitHint: '18%, máximo 3.000 € anuales' },
                    { label: 'Eficiencia energética (Art. 91 quater)', val: deds.eficienciaEnergetica, limitHint: '15%, base máxima 20.000 € (3.000 €)' },
                    { label: 'Vehículos eléctricos (Art. 91 quinquies)', val: deds.vehiculoElectrico, limitHint: '5%–10% s/ base máx. 40k coche / 10k moto' },
                    { label: 'Puntos de recarga (Art. 91 sexies)', val: deds.puntoRecarga, limitHint: '15%, base máxima 5.000 € (750 €)' },
                    { label: 'Descendientes y cargas familiares', val: (deds.descendientes || 0) + (deds.descendientesMenores6 || 0) + (deds.ascendientes || 0), limitHint: 'Arts. 79 y 81 NF 13/2013 Bizkaia' },
                    { label: 'Edad / viudedad / discapacidad / cuidados', val: (deds.edad || 0) + (deds.viudedad || 0) + (deds.discapacidad || 0) + (deds.cuidados || 0), limitHint: 'Arts. 82–83 quinquies Bizkaia' },
                    { label: 'Paralización / reincorporación laboral', val: deds.paralizacionLaboral, limitHint: '1.500 € mujer / 200 € hombre · prorrateo días' },
                    { label: 'Anualidades por alimentos (Art. 80)', val: deds.alimentos, limitHint: '15% pagado · tope 30% escala descendientes' },
                    { label: 'Donativos (Art. 91)', val: deds.donativos, limitHint: '30%–45% · tope 35% Base Imponible Total' },
                    { label: `Cuotas a sindicatos (${drUsed.sindicatosPct ?? 20}%)`, val: deds.sindicatos, limitHint: 'Art. 93 NF 13/2013' },
                    { label: `Cuotas a partidos políticos (${drUsed.partidosPoliticosPct ?? 20}%)`, val: deds.partidosPoliticos, limitHint: 'Art. 93 NF 13/2013' },
                    { label: 'Patrimonio protegido discapacidad (Art. 85)', val: deds.patrimonioProtegido, limitHint: '30%, máximo anual 3.000 €' },
                    { label: 'Inversión act. econ. soc. trans. fiscal', val: deds.actEconSocTransFiscal, limitHint: 'Importe directo certificado' },
                    { label: 'Participación trabajadores en la empresa (Art. 89)', val: deds.participacionTrabajadores, limitHint: 'Tope 1.200–1.800 € (prést. 6k–9k €)' },
                    { label: 'Inversión en microempresas / PYMES (Art. 90)', val: deds.inversionEmpresas, limitHint: '25%–40% · tope 20% Base Liquidable' },
                    { label: 'Fondos europeos innovación (Art. 90 bis)', val: deds.fondosInnovacion, limitHint: '15%, máximo anual 750 €' },
                    { label: 'Doble imposición internacional (Art. 92)', val: deds.dobleImposicion, limitHint: 'Art. 92.1 o 92.2 excluyentes' },
                    { label: 'Soc. civiles sujetas al Imp. Sociedades', val: deds.socCivilesIS, limitHint: 'Importe directo' },
                    { label: 'Deducciones extraordinarias', val: deds.extraordinarias, limitHint: 'Importe directo' },
                    { label: 'Otras deducciones en cuota', val: deds.otras, limitHint: 'Importe directo' }
                ].filter(d => d.val > 0.001);

                if (items.length) {
                    dedListEl.innerHTML = items.map(d => `
                        <div class="flex items-start justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800" title="${this.escapeHtml(d.limitHint || '')}">
                            <div class="min-w-0 flex-1">
                                <span class="text-slate-700 dark:text-slate-300 block wrap-anywhere">${d.label}</span>
                                <span class="text-[10px] text-slate-400 dark:text-slate-500 block wrap-anywhere">${this.escapeHtml(d.limitHint || '')}</span>
                            </div>
                            <span class="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400 shrink-0">${this.formatCurrency(d.val)}</span>
                        </div>
                    `).join('');
                } else {
                    dedListEl.innerHTML = '<p class="text-xs text-slate-400">Sin deducciones adicionales aplicadas para este ejercicio.</p>';
                }
            }

            this.renderTaxScaleBreakdowns(declaration);

        } catch (error) {
            console.error('Error calculando declaración fiscal Bizkaia:', error);
        }
    }

    renderTaxScaleBreakdowns(declaration) {
        const container = document.getElementById('rentaEscalaContent');
        if (!container || !declaration) return;

        const fmtRange = (b) => {
            const minTxt = this.formatCurrency(b.min || 0);
            const maxTxt = b.max == null ? 'en adelante' : this.formatCurrency(b.max);
            return `${minTxt} – ${maxTxt}`;
        };

        const renderTable = (title, subtitle, brackets, baseTotal, cuotaTotal) => {
            const rows = (brackets || []).length
                ? brackets.map((b) => `
                    <tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
                        <td class="py-1.5 pr-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">${fmtRange(b)}</td>
                        <td class="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">${((Number(b.rate) || 0) * 100).toFixed(2)}%</td>
                        <td class="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">${this.formatCurrency(b.taxable || 0)}</td>
                        <td class="py-1.5 pl-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">${this.formatCurrency(b.tax || 0)}</td>
                    </tr>`).join('')
                : `<tr><td colspan="4" class="py-3 text-center text-xs text-slate-400">Base liquidable a 0,00 € · sin tramos aplicados</td></tr>`;

            return `
                <div class="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div class="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                        <div class="min-w-0 flex-1">
                            <h4 class="text-xs font-semibold text-slate-800 dark:text-slate-100 wrap-anywhere">${title}</h4>
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 wrap-anywhere">${subtitle}</p>
                        </div>
                        <div class="text-right font-mono tabular-nums shrink-0 ml-auto">
                            <span class="block text-[10px] text-slate-500 dark:text-slate-400">Cuota escala</span>
                            <span class="text-xs font-bold text-blue-600 dark:text-blue-400">${this.formatCurrency(cuotaTotal || 0)}</span>
                        </div>
                    </div>
                    <div class="table-scroll-shell">
                        <div class="table-scroll-fade-l" aria-hidden="true"></div>
                        <div class="overflow-x-auto px-3 py-2">
                            <table class="w-full text-[11px]">
                                <thead class="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                                    <tr>
                                        <th class="py-1 pr-2 text-left font-medium">Tramo</th>
                                        <th class="py-1 px-2 text-right font-medium">Tipo</th>
                                        <th class="py-1 px-2 text-right font-medium">Base</th>
                                        <th class="py-1 pl-2 text-right font-medium">Cuota</th>
                                    </tr>
                                </thead>
                                <tbody>${rows}</tbody>
                                <tfoot class="border-t border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-100">
                                    <tr>
                                        <td colspan="2" class="pt-1.5 pr-2">Total base aplicada</td>
                                        <td class="pt-1.5 px-2 text-right font-mono tabular-nums">${this.formatCurrency(baseTotal || 0)}</td>
                                        <td class="pt-1.5 pl-2 text-right font-mono tabular-nums">${this.formatCurrency(cuotaTotal || 0)}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                        <div class="table-scroll-fade-r" aria-hidden="true">
                            <span class="table-scroll-cue"><i data-lucide="chevron-right" class="w-3.5 h-3.5"></i></span>
                        </div>
                    </div>
                </div>`;
        };

        container.innerHTML = [
            renderTable(
                'Escala Base General',
                `Tipo medio: ${(declaration.tipoMedioGeneral || 0).toFixed(2)}% · previa antes de minoración`,
                declaration.generalBracketsApplied,
                declaration.baseLiquidableGeneral,
                declaration.cuotaIntegraGeneralPrevia
            ),
            renderTable(
                'Escala Base del Ahorro',
                'Capital mobiliario + inmobiliario + ganancias',
                declaration.ahorroBracketsApplied,
                declaration.baseLiquidableAhorro,
                declaration.cuotaIntegraAhorro
            )
        ].join('');
        this.bindHorizontalScrollIndicators(container);
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    hasUnsavedChanges() {
        if (this._rentaAdjustDraft != null) return true;
        if (this._nominasSaveTimers && Object.keys(this._nominasSaveTimers).length > 0) return true;
        if (this.nominasCache && Object.values(this.nominasCache).some(r => r && r._dirty)) return true;
        if (this.editingTransactionId != null) return true;
        if (this.currentView === 'registro') {
            const amt = String(document.getElementById('movimientoImporte')?.value || '').trim();
            const obs = String(document.getElementById('movimientoObservaciones')?.value || '').trim();
            if (amt !== '' || obs !== '') return true;
        }
        return false;
    }

    async saveCurrentData() {
        try {
            const rentaModal = document.getElementById('rentaAdjustModal');
            if (rentaModal && !rentaModal.classList.contains('hidden')) {
                await this.saveRentaAdjustModal();
                return;
            }
            const accountModal = document.getElementById('accountModal');
            if (accountModal && !accountModal.classList.contains('hidden')) {
                document.getElementById('accountForm')?.requestSubmit();
                return;
            }
            const monthClosingModal = document.getElementById('monthClosingModal');
            if (monthClosingModal && !monthClosingModal.classList.contains('hidden')) {
                await this.saveMonthClosingFromModal();
                return;
            }
            const catModal = document.getElementById('categoryModal');
            if (catModal && !catModal.classList.contains('hidden')) {
                document.getElementById('categoryForm')?.requestSubmit();
                return;
            }

            if (this.currentView === 'registro') {
                await this.addMovement();
                return;
            }
            if (this.currentView === 'nominas') {
                await this.flushPendingNominasSave();
                if (this.nominasMode === 'month' && this.nominasCache?.[this.nominasMonth]) {
                    this._syncNominasMonthFromDOM(this.nominasMonth);
                    await this.persistNominasMonth(this.nominasMonth);
                }
                this.showToast('Nómina guardada', 'success');
                return;
            }
            if (this.currentView === 'declaracion') {
                await this.calculateAndDisplayTaxDeclaration();
                this.showToast('Declaración actualizada y guardada', 'success');
                return;
            }
            this.showToast('Todos los datos están guardados en local', 'info');
        } catch (error) {
            console.error('Error guardando vista actual:', error);
            this.showToast('No se pudo guardar en esta vista', 'error');
        }
    }

    async undoLastAction() {
        if (!this._undoStack?.length) {
            this.showToast('No hay acciones recientes para deshacer', 'info');
            return false;
        }
        const action = this._undoStack.pop();
        try {
            if (action.type === 'restore_txs' && Array.isArray(action.items)) {
                for (const item of action.items) {
                    await this.db.update('transactions', item);
                    if (!this.state.transactions.some(t => t.id === item.id)) {
                        this.state.transactions.push(item);
                    }
                }
                await this.refreshCurrentView();
                this.notifyDriveDataChanged();
                this.showToast(
                    action.items.length > 1 ? 'Transferencia restaurada' : 'Movimiento restaurado',
                    'success'
                );
                return true;
            }
        } catch (error) {
            console.error('Error al deshacer acción:', error);
            this.showToast('No se pudo deshacer la última acción', 'error');
        }
        return false;
    }

    downloadCSV(filename, headers, rows) {
        const escapeCell = (val) => {
            const s = String(val ?? '');
            if (/[",\r\n]/.test(s)) {
                return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
        };
        const lines = [
            headers.map(escapeCell).join(','),
            ...rows.map(r => r.map(escapeCell).join(','))
        ];
        const csvContent = '\uFEFF' + lines.join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    async exportMesCSV() {
        try {
            const { start, end } = this.getMesDateRange();
            const raw = (await this.db.getTransactionsByDateRange(start, end))
                .sort((a, b) => this.compareTransactionsChronoDesc(a, b));
            const categories = await this.categoriesManager.getAllCategoriesFlat(this.db);
            const accounts = await this.accountsManager.getAccounts(this.db);
            const catName = (id) => categories.find(c => c.id === id)?.name || id || '';
            const accName = (id) => accounts.find(a => String(a.id) === String(id))?.name || '';

            const seenTransfers = new Set();
            const txs = [];
            for (const t of raw) {
                if (t.isClosingAdjustment) continue;
                if (t.isTransfer && t.transferId) {
                    if (seenTransfers.has(t.transferId)) continue;
                    seenTransfers.add(t.transferId);
                    txs.push(raw.find(x => x.transferId === t.transferId && x.transferRole === 'out') || t);
                } else {
                    txs.push(t);
                }
            }

            if (!txs.length) {
                this.showToast('No hay movimientos este mes para exportar', 'info');
                return;
            }

            const headers = ['Fecha', 'Tipo', 'Categoría', 'Partida', 'Cuenta', 'Importe total (€)', 'Tu parte (€)', 'Compartido (%)', 'Descripción'];
            const rows = txs.map((t) => {
                const isTransfer = !!t.isTransfer;
                const tipoLabel = isTransfer ? 'Transferencia' : (t.type === 'income' ? 'Ingreso' : 'Gasto');
                const catLabel = isTransfer ? 'Transferencia' : catName(t.category);
                const subLabel = isTransfer ? '' : catName(t.subcategory);
                const cuentaLabel = isTransfer
                    ? `${accName(t.fromAccountId)} -> ${accName(t.toAccountId)}`
                    : (accName(t.accountId) || 'Sin cuenta');
                const totalAmt = Number(t.userAmount ?? t.amount) || 0;
                const userAmt = isTransfer ? totalAmt : this.getUserShareAmount(t);
                const sharePct = !isTransfer && t.type === 'expense' ? this.resolveExpenseOwnershipPercent(t) : 100;
                return [
                    this.db.toLocalDateStr(t.date),
                    tipoLabel,
                    catLabel,
                    subLabel,
                    cuentaLabel,
                    totalAmt.toFixed(2),
                    userAmt.toFixed(2),
                    String(sharePct),
                    t.description || t.observations || ''
                ];
            });

            const monthSlug = `${this.currentYear}-${String(this.currentMonth).padStart(2, '0')}`;
            this.downloadCSV(`txanpon_mes_${monthSlug}.csv`, headers, rows);
            this.showToast(`Exportados ${rows.length} movimientos a CSV`, 'success');
        } catch (error) {
            console.error('Error exportando CSV de Mes:', error);
            this.showToast('No se pudo exportar el CSV del mes', 'error');
        }
    }

    async exportAnioCSV() {
        try {
            const stats = await this.calculateAnnualStats(this.currentYear);
            const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
            const headers = ['Bloque', 'Partida', ...months, 'Total', 'Media'];
            const rows = [];
            const fmtNum = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);

            (stats.groups || []).forEach((g) => {
                rows.push([g.name, 'TOTAL GRUPO', ...g.monthly.map(fmtNum), fmtNum(g.total), fmtNum(g.media)]);
                (g.lines || []).forEach((line) => {
                    rows.push([g.name, line.name, ...line.monthly.map(fmtNum), fmtNum(line.total), fmtNum(line.media)]);
                });
            });

            const incMonthly = Array.from({ length: 12 }, (_, m) => stats.monthlyData?.[m]?.income || 0);
            rows.push(['INGRESOS', 'TOTAL INGRESOS', ...incMonthly.map(fmtNum), fmtNum(stats.totalIncome), fmtNum(stats.averageIncome)]);
            (stats.incomeLines || []).forEach((line) => {
                rows.push(['INGRESOS', line.name, ...line.monthly.map(fmtNum), fmtNum(line.total), fmtNum(line.media)]);
            });

            let running = 0;
            const proyMonthly = Array.from({ length: 12 }, (_, m) => {
                running += (stats.monthlyData?.[m]?.income || 0) - (stats.monthlyData?.[m]?.expenses || 0);
                return running;
            });
            rows.push(['RESUMEN', 'PROYEC. REAL ACUMULADA', ...proyMonthly.map(fmtNum), fmtNum(stats.totalBalance), '']);

            const pctMonthly = Array.from({ length: 12 }, (_, m) => {
                const inc = stats.monthlyData?.[m]?.income || 0;
                const exp = stats.monthlyData?.[m]?.expenses || 0;
                return inc > 0 ? ((exp / inc) * 100).toFixed(1) + '%' : '0.0%';
            });
            const pctTotal = stats.totalIncome > 0 ? ((stats.totalExpenses / stats.totalIncome) * 100).toFixed(1) + '%' : '0.0%';
            rows.push(['RESUMEN', '% GASTO', ...pctMonthly, pctTotal, '']);

            const prevArr = stats.payrollForecast || Array(12).fill(0);
            const prevSum = prevArr.reduce((s, v) => s + v, 0);
            const prevCnt = prevArr.filter(v => v > 0).length;
            rows.push(['RESUMEN', 'PREVISIÓN NÓMINA', ...prevArr.map(fmtNum), fmtNum(prevSum), fmtNum(prevCnt > 0 ? prevSum / prevCnt : 0)]);

            this.downloadCSV(`txanpon_anio_${this.currentYear}.csv`, headers, rows);
            this.showToast(`Tabla anual ${this.currentYear} exportada a CSV`, 'success');
        } catch (error) {
            console.error('Error exportando CSV anual:', error);
            this.showToast('No se pudo exportar el CSV anual', 'error');
        }
    }

    async exportCuentasCSV() {
        try {
            const csv = await this.accountsManager.exportToCSV(this.db);
            const bomCsv = '\uFEFF' + csv;
            const blob = new Blob([bomCsv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `txanpon_cuentas_${this.db.toLocalDateStr(new Date())}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            this.showToast('Cuentas exportadas a CSV', 'success');
        } catch (error) {
            console.error('Error exportando CSV de cuentas:', error);
            this.showToast('No se pudo exportar el CSV de cuentas', 'error');
        }
    }

    // =========================================================================
    // FASE 5: HISTORIAL GLOBAL (5.1), RECURRENTES (5.2), SIMULADOR RENTA (5.5)
    // =========================================================================

    bindFase5Events() {
        // 5.1 Historial y Búsqueda Global
        const onFilterInput = () => {
            this.historialPageLimit = 80;
            this.readHistorialFiltersFromDOM();
            this.renderHistorialResults();
        };
        document.getElementById('historialSearchInput')?.addEventListener('input', onFilterInput);
        ['historialTypeFilter', 'historialAccountFilter', 'historialSortOrder', 'historialSubcategoryFilter', 'historialDateFrom', 'historialDateTo', 'historialAmountMin', 'historialAmountMax', 'historialRecurringOnly'].forEach((id) => {
            document.getElementById(id)?.addEventListener('change', onFilterInput);
            if (id === 'historialAmountMin' || id === 'historialAmountMax') {
                document.getElementById(id)?.addEventListener('input', onFilterInput);
            }
        });
        document.getElementById('historialCategoryFilter')?.addEventListener('change', () => {
            this.readHistorialFiltersFromDOM();
            this.populateHistorialSubcategoryFilter();
            this.historialPageLimit = 80;
            this.renderHistorialResults();
        });
        document.getElementById('historialClearFiltersBtn')?.addEventListener('click', () => this.clearHistorialFilters());
        document.getElementById('historialExportCsvBtn')?.addEventListener('click', () => this.exportHistorialCSV());
        document.getElementById('historialLoadMoreBtn')?.addEventListener('click', () => {
            this.historialPageLimit += 80;
            this.renderHistorialResults();
        });
        document.getElementById('historialSelectAllVisible')?.addEventListener('change', (e) => {
            const visible = this._lastHistorialVisibleItems || [];
            if (e.target.checked) {
                visible.forEach((tx) => {
                    if (tx?.id != null) this.historialSelectedIds.add(String(tx.id));
                });
            } else {
                visible.forEach((tx) => {
                    if (tx?.id != null) this.historialSelectedIds.delete(String(tx.id));
                });
            }
            this.renderHistorialResults();
        });
        document.getElementById('historialClearSelectionBtn')?.addEventListener('click', () => {
            this.historialSelectedIds.clear();
            this.renderHistorialResults();
        });
        document.getElementById('historialBulkCategorySelect')?.addEventListener('change', () => {
            this.updateHistorialBulkSubcategorySelect();
        });
        document.getElementById('historialBulkApplyAccountBtn')?.addEventListener('click', () => this.bulkReassignAccount());
        document.getElementById('historialBulkApplyCategoryBtn')?.addEventListener('click', () => this.bulkReassignCategory());
        document.getElementById('historialBulkDeleteBtn')?.addEventListener('click', () => this.bulkDeleteSelected());

        // 5.2 Gestor de Recurrentes y Suscripciones
        document.getElementById('mesRecurrentesBtn')?.addEventListener('click', () => this.openRecurrentesModal());
        document.getElementById('historialRecurrentesBtn')?.addEventListener('click', () => this.openRecurrentesModal());
        document.getElementById('recurrentesCloseBtn')?.addEventListener('click', () => this.closeRecurrentesModal());
        document.getElementById('recurrentesModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'recurrentesModal') this.closeRecurrentesModal();
        });
        document.getElementById('recurrentesFilterTabs')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-rec-filter]');
            if (!btn) return;
            const f = btn.dataset.recFilter;
            if (!f || f === this.recurrentesFilter) return;
            this.recurrentesFilter = f;
            this.renderRecurrentesModal();
        });

        // 5.5 Simulador "¿Qué pasa si...?" en Declaración
        document.getElementById('openTaxSimulatorBtn')?.addEventListener('click', () => this.openSimulatorModal('declaracion'));
        document.getElementById('simulatorCloseBtn')?.addEventListener('click', () => this.closeSimulatorModal());
        document.getElementById('simDiscardBtn')?.addEventListener('click', () => this.closeSimulatorModal());
        document.getElementById('simulatorModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'simulatorModal') this.closeSimulatorModal();
        });
        document.getElementById('simResetBtn')?.addEventListener('click', () => this.resetSimulatorInputs());
        document.getElementById('simApplyToRentaBtn')?.addEventListener('click', () => this.applySimulatorToDeclaracion());
        document.getElementById('simulatorModal')?.addEventListener('input', (e) => {
            if (e.target?.classList?.contains('sim-input')) {
                this.recomputeSimulatorResults();
            }
        });
        document.getElementById('simulatorModal')?.addEventListener('change', (e) => {
            if (e.target?.classList?.contains('sim-input')) {
                this.recomputeSimulatorResults();
            }
        });
        document.getElementById('simulatorModal')?.addEventListener('click', (e) => {
            const presetBtn = e.target.closest('.sim-preset-btn');
            if (!presetBtn) return;
            const [kind, rawVal] = String(presetBtn.dataset.simPreset || '').split(':');
            const val = parseFloat(rawVal);
            if (!Number.isFinite(val)) return;
            const idMap = {
                salary: 'simSalaryDelta',
                epsv: 'simEpsvExtraDelta',
                vivienda: 'simViviendaExtraDelta'
            };
            const inp = document.getElementById(idMap[kind]);
            if (inp) {
                inp.value = String(val);
                this.recomputeSimulatorResults();
            }
        });
    }

    async loadHistorialView() {
        await this.populateHistorialFilterOptions();
        this.readHistorialFiltersFromDOM();
        this.renderHistorialResults();
    }

    async populateHistorialFilterOptions() {
        const accounts = await this.accountsManager.getAccounts(this.db, { includeInactive: true });
        const expCats = await this.categoriesManager.getExpenseCategories(this.db);
        const incCats = await this.categoriesManager.getIncomeCategories(this.db);
        this._expenseCategoriesCache = expCats;
        this._incomeCategoriesCache = incCats;

        const accFilter = document.getElementById('historialAccountFilter');
        if (accFilter) {
            const prev = this.historialFilters.accountId || accFilter.value;
            accFilter.innerHTML = `<option value="">Todas las cuentas</option>` + accounts.map(a =>
                `<option value="${this.escapeHtml(String(a.id))}">${this.escapeHtml(a.name)}${a.isActive === false ? ' (inactiva)' : ''}</option>`
            ).join('');
            if (prev && [...accFilter.options].some(o => o.value === prev)) accFilter.value = prev;
        }

        const catFilter = document.getElementById('historialCategoryFilter');
        if (catFilter) {
            const prev = this.historialFilters.category || catFilter.value;
            catFilter.innerHTML = `<option value="">Todas</option>`
                + `<optgroup label="Gastos">${expCats.map(c => `<option value="exp:${this.escapeHtml(c.id)}">${this.escapeHtml(c.name)}</option>`).join('')}</optgroup>`
                + `<optgroup label="Ingresos">${incCats.map(c => `<option value="inc:${this.escapeHtml(c.id)}">${this.escapeHtml(c.name)}</option>`).join('')}</optgroup>`;
            if (prev && [...catFilter.options].some(o => o.value === prev)) catFilter.value = prev;
        }
        this.populateHistorialSubcategoryFilter();

        const bulkAcc = document.getElementById('historialBulkAccountSelect');
        if (bulkAcc) {
            const prev = bulkAcc.value;
            const activeAccounts = accounts.filter(a => a.isActive !== false);
            bulkAcc.innerHTML = `<option value="">Cambiar cuenta a...</option>` + activeAccounts.map(a =>
                `<option value="${this.escapeHtml(String(a.id))}">${this.escapeHtml(a.name)}</option>`
            ).join('');
            if (prev && [...bulkAcc.options].some(o => o.value === prev)) bulkAcc.value = prev;
        }

        const bulkCat = document.getElementById('historialBulkCategorySelect');
        if (bulkCat) {
            const prev = bulkCat.value;
            bulkCat.innerHTML = `<option value="">Cambiar categoría a...</option>`
                + `<optgroup label="Gastos">${expCats.map(c => `<option value="exp:${this.escapeHtml(c.id)}">${this.escapeHtml(c.name)}</option>`).join('')}</optgroup>`
                + `<optgroup label="Ingresos">${incCats.map(c => `<option value="inc:${this.escapeHtml(c.id)}">${this.escapeHtml(c.name)}</option>`).join('')}</optgroup>`;
            if (prev && [...bulkCat.options].some(o => o.value === prev)) bulkCat.value = prev;
            this.updateHistorialBulkSubcategorySelect();
        }
    }

    populateHistorialSubcategoryFilter() {
        const subEl = document.getElementById('historialSubcategoryFilter');
        if (!subEl) return;
        const catVal = document.getElementById('historialCategoryFilter')?.value || this.historialFilters.category || '';
        const prev = this.historialFilters.subcategory || subEl.value;
        if (!catVal.startsWith('exp:')) {
            subEl.innerHTML = '<option value="">Todas</option>';
            subEl.value = '';
            subEl.disabled = true;
            this.historialFilters.subcategory = '';
            return;
        }
        const catId = catVal.slice(4);
        const group = (this._expenseCategoriesCache || []).find(c => c.id === catId);
        const subs = group?.subcategories || [];
        subEl.disabled = subs.length === 0;
        subEl.innerHTML = `<option value="">Todas las partidas</option>` + subs.map(s =>
            `<option value="${this.escapeHtml(s.id)}">${this.escapeHtml(s.name)}</option>`
        ).join('');
        if (prev && subs.some(s => s.id === prev)) {
            subEl.value = prev;
        } else {
            subEl.value = '';
            this.historialFilters.subcategory = '';
        }
    }

    updateHistorialBulkSubcategorySelect() {
        const catVal = document.getElementById('historialBulkCategorySelect')?.value || '';
        const subEl = document.getElementById('historialBulkSubcategorySelect');
        if (!subEl) return;
        if (!catVal.startsWith('exp:')) {
            subEl.classList.add('hidden');
            subEl.innerHTML = '<option value="">Partida...</option>';
            return;
        }
        const catId = catVal.slice(4);
        const group = (this._expenseCategoriesCache || []).find(c => c.id === catId);
        const subs = group?.subcategories || [];
        if (!subs.length) {
            subEl.classList.add('hidden');
            subEl.innerHTML = '<option value="">Sin partidas</option>';
            return;
        }
        subEl.classList.remove('hidden');
        subEl.innerHTML = subs.map(s =>
            `<option value="${this.escapeHtml(s.id)}">${this.escapeHtml(s.name)}</option>`
        ).join('');
    }

    readHistorialFiltersFromDOM() {
        const getVal = (id, fb = '') => document.getElementById(id)?.value ?? fb;
        this.historialFilters = {
            search: String(getVal('historialSearchInput', '')).trim(),
            type: getVal('historialTypeFilter', 'all'),
            accountId: getVal('historialAccountFilter', ''),
            category: getVal('historialCategoryFilter', ''),
            subcategory: getVal('historialSubcategoryFilter', ''),
            dateFrom: getVal('historialDateFrom', ''),
            dateTo: getVal('historialDateTo', ''),
            amountMin: getVal('historialAmountMin', ''),
            amountMax: getVal('historialAmountMax', ''),
            recurringOnly: !!document.getElementById('historialRecurringOnly')?.checked,
            sort: getVal('historialSortOrder', 'date_desc')
        };
    }

    clearHistorialFilters() {
        this.historialFilters = {
            search: '',
            type: 'all',
            accountId: '',
            category: '',
            subcategory: '',
            dateFrom: '',
            dateTo: '',
            amountMin: '',
            amountMax: '',
            recurringOnly: false,
            sort: 'date_desc'
        };
        this.historialPageLimit = 80;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        setVal('historialSearchInput', '');
        setVal('historialTypeFilter', 'all');
        setVal('historialAccountFilter', '');
        setVal('historialCategoryFilter', '');
        setVal('historialSubcategoryFilter', '');
        setVal('historialDateFrom', '');
        setVal('historialDateTo', '');
        setVal('historialAmountMin', '');
        setVal('historialAmountMax', '');
        setVal('historialSortOrder', 'date_desc');
        const recCb = document.getElementById('historialRecurringOnly');
        if (recCb) recCb.checked = false;
        this.populateHistorialSubcategoryFilter();
        this.renderHistorialResults();
    }

    getFilteredHistorialTransactions(filters = this.historialFilters) {
        const f = filters || this.historialFilters;
        const raw = Array.isArray(this.state.transactions) ? this.state.transactions : [];
        const catsFlat = [
            ...(this._expenseCategoriesCache || []),
            ...(this._incomeCategoriesCache || [])
        ];
        const catMap = new Map();
        const subMap = new Map();
        catsFlat.forEach((c) => {
            if (!c?.id) return;
            catMap.set(c.id, c);
            (c.subcategories || []).forEach((s) => {
                if (s?.id) subMap.set(s.id, s);
            });
        });
        const accMap = new Map((this.state.accounts || []).map(a => [String(a.id), a]));

        // Deduplicate transfer pairs into single logical transfer items ('out' preferred)
        const logicalList = [];
        const seenTransferIds = new Set();
        for (const t of raw) {
            if (!t || t.isClosingAdjustment) continue;
            if (t.isTransfer && t.transferId) {
                if (seenTransferIds.has(t.transferId)) continue;
                seenTransferIds.add(t.transferId);
                const outLeg = raw.find(x => x.transferId === t.transferId && x.transferRole === 'out') || t;
                logicalList.push(outLeg);
            } else {
                logicalList.push(t);
            }
        }

        const q = (f.search || '').trim().toLowerCase();
        const minVal = f.amountMin !== '' && Number.isFinite(parseFloat(f.amountMin)) ? parseFloat(f.amountMin) : null;
        const maxVal = f.amountMax !== '' && Number.isFinite(parseFloat(f.amountMax)) ? parseFloat(f.amountMax) : null;
        const catSpec = f.category || '';
        const catTypeFilter = catSpec.startsWith('exp:') ? 'expense' : (catSpec.startsWith('inc:') ? 'income' : '');
        const catIdFilter = catSpec.includes(':') ? catSpec.slice(4) : catSpec;

        const filtered = logicalList.filter((t) => {
            const isTransfer = !!t.isTransfer;
            if (f.type === 'expense' && (isTransfer || t.type !== 'expense')) return false;
            if (f.type === 'income' && (isTransfer || t.type !== 'income')) return false;
            if (f.type === 'transfer' && !isTransfer) return false;

            if (f.recurringOnly && !(t.recurring || t.recurrenceId)) return false;

            if (f.accountId) {
                if (isTransfer) {
                    if (String(t.fromAccountId) !== String(f.accountId) && String(t.toAccountId) !== String(f.accountId)) return false;
                } else if (String(t.accountId) !== String(f.accountId)) {
                    return false;
                }
            }

            if (catIdFilter) {
                if (isTransfer) return false;
                if (catTypeFilter && t.type !== catTypeFilter) return false;
                if (t.category !== catIdFilter) return false;
            }
            if (f.subcategory && t.subcategory !== f.subcategory) return false;

            const txDate = this.db.toLocalDateStr(t.date);
            if (f.dateFrom && (!txDate || txDate < f.dateFrom)) return false;
            if (f.dateTo && (!txDate || txDate > f.dateTo)) return false;

            const amt = isTransfer ? (Number(t.userAmount ?? t.amount) || 0) : this.getUserShareAmount(t);
            if (minVal != null && amt < minVal) return false;
            if (maxVal != null && amt > maxVal) return false;

            if (q) {
                const catName = isTransfer ? 'transferencia' : (catMap.get(t.category)?.name || t.category || '');
                const subName = isTransfer ? '' : (subMap.get(t.subcategory)?.name || t.subcategory || '');
                const accText = isTransfer
                    ? `${accMap.get(String(t.fromAccountId))?.name || ''} ${accMap.get(String(t.toAccountId))?.name || ''}`
                    : (accMap.get(String(t.accountId))?.name || '');
                const hay = [catName, subName, accText, t.description, t.observations, txDate]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }

            return true;
        });

        const sort = f.sort || 'date_desc';
        filtered.sort((a, b) => {
            if (sort === 'date_asc') return -this.compareTransactionsChronoDesc(a, b);
            const amtA = a.isTransfer ? (Number(a.userAmount ?? a.amount) || 0) : this.getUserShareAmount(a);
            const amtB = b.isTransfer ? (Number(b.userAmount ?? b.amount) || 0) : this.getUserShareAmount(b);
            if (sort === 'amount_desc') return amtB - amtA || this.compareTransactionsChronoDesc(a, b);
            if (sort === 'amount_asc') return amtA - amtB || this.compareTransactionsChronoDesc(a, b);
            return this.compareTransactionsChronoDesc(a, b);
        });

        return filtered;
    }

    renderHistorialResults() {
        const listEl = document.getElementById('historialResultsList');
        if (!listEl) return;

        const filtered = this.getFilteredHistorialTransactions();
        const existingIdSet = new Set(filtered.map(t => String(t.id)));
        for (const id of [...this.historialSelectedIds]) {
            if (!existingIdSet.has(id)) this.historialSelectedIds.delete(id);
        }

        let totalIncome = 0;
        let totalExpense = 0;
        filtered.forEach((t) => {
            if (t.isTransfer) return;
            const amt = this.getUserShareAmount(t);
            if (t.type === 'income') totalIncome += amt;
            else totalExpense += amt;
        });
        const net = totalIncome - totalExpense;

        const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setText('historialCountKpi', String(filtered.length));
        setText('historialIncomeKpi', this.formatCurrency(totalIncome));
        setText('historialExpenseKpi', this.formatCurrency(totalExpense));
        const netEl = document.getElementById('historialNetKpi');
        if (netEl) {
            netEl.textContent = `${net >= 0 ? '+' : ''}${this.formatCurrency(net)}`;
            netEl.className = `text-lg font-mono tabular-nums font-bold mt-0.5 truncate ${net >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600 dark:text-rose-400'}`;
        }

        const f = this.historialFilters;
        const activeFilterCount = [
            f.search, f.type !== 'all' ? f.type : '', f.accountId, f.category, f.subcategory,
            f.dateFrom, f.dateTo, f.amountMin, f.amountMax, f.recurringOnly ? 'rec' : ''
        ].filter(Boolean).length;
        setText('historialActiveFilterHint', activeFilterCount ? `${activeFilterCount} filtro(s) activo(s)` : 'Sin filtros activos');

        const visible = filtered.slice(0, this.historialPageLimit);
        this._lastHistorialVisibleItems = visible;

        const loadMoreWrap = document.getElementById('historialLoadMoreWrap');
        const loadMoreBtn = document.getElementById('historialLoadMoreBtn');
        if (loadMoreWrap && loadMoreBtn) {
            const remaining = Math.max(0, filtered.length - visible.length);
            loadMoreWrap.classList.toggle('hidden', remaining === 0);
            if (remaining > 0) {
                loadMoreBtn.textContent = `Mostrar más movimientos (quedan ${remaining})`;
            }
        }
        setText('historialShowingLabel', filtered.length ? `Mostrando ${visible.length} de ${filtered.length}` : '0 resultados');

        const catsFlat = [...(this._expenseCategoriesCache || []), ...(this._incomeCategoriesCache || [])];
        const catMap = new Map();
        const subMap = new Map();
        catsFlat.forEach((c) => {
            if (!c?.id) return;
            catMap.set(c.id, c);
            (c.subcategories || []).forEach((s) => { if (s?.id) subMap.set(s.id, s); });
        });
        const accMap = new Map((this.state.accounts || []).map(a => [String(a.id), a]));

        if (!visible.length) {
            listEl.innerHTML = '<p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 text-center py-10">No se encontraron movimientos con los filtros actuales.</p>';
            this.syncHistorialSelectionUI(visible);
            return;
        }

        listEl.innerHTML = visible.map((t) => {
            const isTransfer = !!t.isTransfer;
            const isIncome = !isTransfer && t.type === 'income';
            const dateStr = this.db.toLocalDateStr(t.date);
            const checked = this.historialSelectedIds.has(String(t.id));
            const cat = catMap.get(t.category);
            const sub = subMap.get(t.subcategory);
            const color = isTransfer ? '#3b82f6' : (cat?.color || (isIncome ? '#10b981' : '#ef4444'));
            const title = isTransfer
                ? `${accMap.get(String(t.fromAccountId))?.name || 'Origen'} → ${accMap.get(String(t.toAccountId))?.name || 'Destino'}`
                : `${cat?.name || t.category || 'Sin categoría'}${sub ? ` · ${sub.name}` : ''}`;
            const accLabel = isTransfer
                ? 'Transferencia'
                : (accMap.get(String(t.accountId))?.name || 'Sin cuenta');
            const noteText = (t.description || t.observations || '').trim();
            const recurText = (t.recurring || t.recurrenceId)
                ? ` · Serie ${(t.recurrenceIndex ?? 0) + 1}/${t.recurrenceCount || '?'}`
                : '';
            const amt = isTransfer ? (Number(t.userAmount ?? t.amount) || 0) : this.getUserShareAmount(t);
            const sign = isTransfer ? '' : (isIncome ? '+' : '-');
            const amtClass = isTransfer
                ? 'text-blue-600 dark:text-blue-400'
                : (isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');

            return `
                <div class="px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${checked ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''}">
                    <div class="flex items-start sm:items-center justify-between gap-2 min-w-0 flex-1">
                        <div class="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0 flex-1">
                            <label class="min-h-[44px] min-w-[32px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center cursor-pointer shrink-0">
                                <input type="checkbox" class="historial-row-cb w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500" data-tx-id="${this.escapeHtml(String(t.id))}" ${checked ? 'checked' : ''}>
                            </label>
                            <span class="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 sm-mt-0" style="background-color:${color}"></span>
                            <div class="min-w-0 flex-1">
                                <p class="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 wrap-anywhere">${this.escapeHtml(title)}</p>
                                <p class="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 wrap-anywhere font-mono tabular-nums">
                                    ${this.escapeHtml(dateStr)} · <span class="font-sans">${this.escapeHtml(accLabel)}${this.escapeHtml(recurText)}${noteText ? ` · ${this.escapeHtml(noteText)}` : ''}</span>
                                </p>
                            </div>
                        </div>
                        <span class="sm:hidden text-xs font-mono tabular-nums font-semibold shrink-0 mt-1 ${amtClass}">${sign}${this.formatCurrency(amt)}</span>
                    </div>
                    <div class="flex items-center justify-between sm:justify-end gap-2 pl-4 sm:pl-0 shrink-0">
                        <p class="sm:hidden text-[11px] text-slate-500 dark:text-slate-400 wrap-anywhere min-w-0 flex-1 font-mono tabular-nums">
                            ${this.escapeHtml(dateStr)} · <span class="font-sans">${this.escapeHtml(accLabel)}${this.escapeHtml(recurText)}${noteText ? ` · ${this.escapeHtml(noteText)}` : ''}</span>
                        </p>
                        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto sm-ml-0">
                            <span class="hidden sm:inline text-sm font-mono tabular-nums font-semibold ${amtClass}">${sign}${this.formatCurrency(amt)}</span>
                            <div class="flex items-center">
                                <button type="button" class="hist-edit-btn min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors" data-tx-id="${this.escapeHtml(String(t.id))}" title="Editar">
                                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" class="hist-dup-btn min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded-lg transition-colors" data-tx-id="${this.escapeHtml(String(t.id))}" title="Duplicar">
                                    <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" class="hist-del-btn min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 inline-flex items-center justify-center p-2 md:p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors" data-tx-id="${this.escapeHtml(String(t.id))}" title="Eliminar">
                                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        const resolveTxId = (rawId) => {
            const match = this.state.transactions.find(t => String(t.id) === String(rawId));
            return match ? match.id : rawId;
        };

        listEl.querySelectorAll('.historial-row-cb').forEach((cb) => {
            cb.addEventListener('change', () => {
                const key = String(cb.dataset.txId);
                if (cb.checked) this.historialSelectedIds.add(key);
                else this.historialSelectedIds.delete(key);
                this.syncHistorialSelectionUI(visible);
            });
        });
        listEl.querySelectorAll('.hist-edit-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.editTransaction(resolveTxId(btn.dataset.txId)));
        });
        listEl.querySelectorAll('.hist-dup-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.duplicateTransaction(resolveTxId(btn.dataset.txId)));
        });
        listEl.querySelectorAll('.hist-del-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.deleteTransaction(resolveTxId(btn.dataset.txId)));
        });

        this.syncHistorialSelectionUI(visible);
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    syncHistorialSelectionUI(visible = this._lastHistorialVisibleItems || []) {
        const count = this.historialSelectedIds.size;
        const bar = document.getElementById('historialBulkBar');
        const label = document.getElementById('historialBulkCountLabel');
        if (bar) bar.classList.toggle('hidden', count === 0);
        if (label) label.textContent = `${count} movimiento${count === 1 ? '' : 's'} seleccionado${count === 1 ? '' : 's'}`;

        const selectAll = document.getElementById('historialSelectAllVisible');
        if (selectAll) {
            const visIds = visible.map(t => String(t.id));
            const allChecked = visIds.length > 0 && visIds.every(id => this.historialSelectedIds.has(id));
            const someChecked = visIds.some(id => this.historialSelectedIds.has(id));
            selectAll.checked = allChecked;
            selectAll.indeterminate = !allChecked && someChecked;
        }
    }

    async bulkReassignAccount() {
        const rawAccId = document.getElementById('historialBulkAccountSelect')?.value;
        if (!rawAccId) {
            this.showToast('Selecciona la cuenta destino', 'warning');
            return;
        }
        if (this.historialSelectedIds.size === 0) return;

        const targetAccId = this.accountsManager.normalizeAccountId(rawAccId);
        const targetOwnerPct = this.getOwnershipPercentForAccountId(targetAccId);
        let updated = 0;
        let skippedTransfers = 0;

        for (const strId of [...this.historialSelectedIds]) {
            const idx = this.state.transactions.findIndex(t => String(t.id) === strId);
            if (idx < 0) continue;
            const tx = this.state.transactions[idx];
            if (tx.isTransfer) {
                skippedTransfers++;
                continue;
            }
            const nextTx = {
                ...tx,
                accountId: targetAccId
            };
            if (tx.type === 'expense' && !tx.sharedWithPartner) {
                nextTx.accountOwnershipPercent = targetOwnerPct;
            }
            await this.db.update('transactions', nextTx);
            this.state.transactions[idx] = nextTx;
            updated++;
        }

        this.historialSelectedIds.clear();
        await this.loadHistorialView();
        this.notifyDriveDataChanged();
        if (updated > 0) {
            const extra = skippedTransfers > 0 ? ` (${skippedTransfers} transf. omitidas)` : '';
            this.showToast(`Cuenta actualizada en ${updated} movimiento(s)${extra}`, 'success');
        } else {
            this.showToast('Las transferencias no admiten cambio de cuenta único en bloque', 'info');
        }
    }

    async bulkReassignCategory() {
        const catSpec = document.getElementById('historialBulkCategorySelect')?.value;
        if (!catSpec) {
            this.showToast('Selecciona una categoría destino', 'warning');
            return;
        }
        if (this.historialSelectedIds.size === 0) return;

        const targetType = catSpec.startsWith('inc:') ? 'income' : 'expense';
        const targetCategoryId = catSpec.slice(4);
        const subVal = document.getElementById('historialBulkSubcategorySelect')?.value || '';

        let updated = 0;
        let skipped = 0;

        for (const strId of [...this.historialSelectedIds]) {
            const idx = this.state.transactions.findIndex(t => String(t.id) === strId);
            if (idx < 0) continue;
            const tx = this.state.transactions[idx];
            if (tx.isTransfer || tx.type !== targetType) {
                skipped++;
                continue;
            }
            const nextTx = {
                ...tx,
                category: targetCategoryId
            };
            if (targetType === 'expense') {
                nextTx.subcategory = subVal || null;
            } else {
                delete nextTx.subcategory;
            }
            await this.db.update('transactions', nextTx);
            this.state.transactions[idx] = nextTx;
            updated++;
        }

        this.historialSelectedIds.clear();
        await this.loadHistorialView();
        this.notifyDriveDataChanged();
        if (updated > 0) {
            const extra = skipped > 0 ? ` (${skipped} incompatibles omitidos)` : '';
            this.showToast(`Categoría actualizada en ${updated} movimiento(s)${extra}`, 'success');
        } else {
            this.showToast(`Ningún movimiento seleccionado es de tipo ${targetType === 'income' ? 'ingreso' : 'gasto'}`, 'warning');
        }
    }

    async bulkDeleteSelected() {
        const count = this.historialSelectedIds.size;
        if (count === 0) return;
        const ok = await this.showConfirm({
            title: 'Eliminar selección',
            message: `¿Eliminar los ${count} movimiento(s) seleccionado(s)? Si hay transferencias, se eliminarán origen y destino. Podrás deshacer con Ctrl+Z.`,
            confirmLabel: `Eliminar (${count})`,
            danger: true
        });
        if (!ok) return;

        const removedItems = [];
        const deletedTransferIds = new Set();

        for (const strId of [...this.historialSelectedIds]) {
            const tx = this.state.transactions.find(t => String(t.id) === strId);
            if (!tx) continue;
            if (tx.isTransfer && tx.transferId) {
                if (deletedTransferIds.has(tx.transferId)) continue;
                deletedTransferIds.add(tx.transferId);
                const legs = this.state.transactions.filter(x => x.transferId === tx.transferId).map(x => ({ ...x }));
                removedItems.push(...legs);
                await this.deleteTransferPair(tx.transferId);
            } else {
                removedItems.push({ ...tx });
                await this.db.delete('transactions', tx.id);
                this.state.transactions = this.state.transactions.filter(x => x.id !== tx.id);
            }
        }

        if (removedItems.length) {
            this._undoStack.push({ type: 'restore_txs', items: removedItems });
            if (this._undoStack.length > 10) this._undoStack.shift();
        }

        this.historialSelectedIds.clear();
        await this.loadHistorialView();
        this.notifyDriveDataChanged();
        this.showToast(`${count} movimiento(s) eliminado(s) (Ctrl+Z para deshacer)`, 'success');
    }

    async exportHistorialCSV() {
        const filtered = this.getFilteredHistorialTransactions();
        if (!filtered.length) {
            this.showToast('No hay movimientos filtrados para exportar', 'info');
            return;
        }
        const cats = await this.categoriesManager.getAllCategoriesFlat(this.db);
        const accounts = await this.accountsManager.getAccounts(this.db, { includeInactive: true });
        const catName = (id) => cats.find(c => c.id === id)?.name || id || '';
        const accName = (id) => accounts.find(a => String(a.id) === String(id))?.name || '';

        const headers = ['Fecha', 'Tipo', 'Categoría', 'Partida', 'Cuenta', 'Importe total (€)', 'Tu parte (€)', 'Recurrente', 'Descripción'];
        const rows = filtered.map((t) => {
            const isTransfer = !!t.isTransfer;
            const tipoLabel = isTransfer ? 'Transferencia' : (t.type === 'income' ? 'Ingreso' : 'Gasto');
            const totalAmt = Number(t.userAmount ?? t.amount) || 0;
            const userAmt = isTransfer ? totalAmt : this.getUserShareAmount(t);
            const accLabel = isTransfer
                ? `${accName(t.fromAccountId)} -> ${accName(t.toAccountId)}`
                : (accName(t.accountId) || 'Sin cuenta');
            return [
                this.db.toLocalDateStr(t.date),
                tipoLabel,
                isTransfer ? 'Transferencia' : catName(t.category),
                isTransfer ? '' : catName(t.subcategory),
                accLabel,
                totalAmt.toFixed(2),
                userAmt.toFixed(2),
                (t.recurring || t.recurrenceId) ? 'Sí' : 'No',
                t.description || t.observations || ''
            ];
        });
        this.downloadCSV(`txanpon_historial_${this.db.toLocalDateStr(new Date())}.csv`, headers, rows);
        this.showToast(`Exportados ${rows.length} movimientos a CSV`, 'success');
    }

    // -------------------------------------------------------------------------
    // 5.2 Gestor de Recurrentes y Suscripciones
    // -------------------------------------------------------------------------

    getRecurrenceMonthlyMultiplier(freq) {
        switch (String(freq || 'monthly').toLowerCase()) {
            case 'weekly': return 52 / 12;
            case 'biweekly': return 26 / 12;
            case 'bimonthly': return 0.5;
            case 'quarterly': return 1 / 3;
            case 'semiannual': return 1 / 6;
            case 'yearly':
            case 'annual': return 1 / 12;
            case 'monthly':
            default:
                return 1;
        }
    }

    getRecurrenceFrequencyLabel(freq) {
        const map = {
            weekly: 'Semanal',
            biweekly: 'Quincenal',
            monthly: 'Mensual',
            bimonthly: 'Bimestral',
            quarterly: 'Trimestral',
            semiannual: 'Semestral',
            yearly: 'Anual',
            annual: 'Anual'
        };
        return map[String(freq || 'monthly').toLowerCase()] || 'Mensual';
    }

    getPausedRecurrenceMap() {
        const raw = this.getSettingValue('pausedRecurrenceSeries', null);
        return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    }

    async savePausedRecurrenceMap(map) {
        await this.setSettingValue('pausedRecurrenceSeries', map || {});
    }

    collectRecurringSeries() {
        const todayStr = this.db.toLocalDateStr(new Date());
        const pausedMap = this.getPausedRecurrenceMap();
        const catsFlat = [...(this._expenseCategoriesCache || []), ...(this._incomeCategoriesCache || [])];
        const catMap = new Map();
        const subMap = new Map();
        catsFlat.forEach((c) => {
            if (!c?.id) return;
            catMap.set(c.id, c);
            (c.subcategories || []).forEach((s) => { if (s?.id) subMap.set(s.id, s); });
        });
        const accMap = new Map((this.state.accounts || []).map(a => [String(a.id), a]));

        const seriesBuckets = new Map();
        const ensureBucket = (recId) => {
            if (!seriesBuckets.has(recId)) {
                seriesBuckets.set(recId, {
                    recurrenceId: recId,
                    activeRawItems: [],
                    logicalItems: [],
                    seenTransfers: new Set(),
                    pausedEntry: pausedMap[recId] || null
                });
            }
            return seriesBuckets.get(recId);
        };

        (this.state.transactions || []).forEach((t) => {
            if (!t || !t.recurrenceId || t.isClosingAdjustment) return;
            const bucket = ensureBucket(t.recurrenceId);
            bucket.activeRawItems.push(t);
            if (t.isTransfer && t.transferId) {
                if (bucket.seenTransfers.has(t.transferId)) return;
                bucket.seenTransfers.add(t.transferId);
                const outLeg = (this.state.transactions || []).find(x => x.transferId === t.transferId && x.transferRole === 'out') || t;
                bucket.logicalItems.push(outLeg);
            } else {
                bucket.logicalItems.push(t);
            }
        });

        Object.entries(pausedMap).forEach(([recId, entry]) => {
            if (entry && Array.isArray(entry.items) && entry.items.length > 0) {
                ensureBucket(recId);
            }
        });

        const seriesList = [];
        seriesBuckets.forEach((bucket, recId) => {
            const pausedRaw = Array.isArray(bucket.pausedEntry?.items) ? bucket.pausedEntry.items : [];
            const pausedLogical = [];
            const seenPausedTransfers = new Set();
            pausedRaw.forEach((t) => {
                if (!t) return;
                if (t.isTransfer && t.transferId) {
                    if (seenPausedTransfers.has(t.transferId)) return;
                    seenPausedTransfers.add(t.transferId);
                    const outLeg = pausedRaw.find(x => x.transferId === t.transferId && x.transferRole === 'out') || t;
                    pausedLogical.push(outLeg);
                } else {
                    pausedLogical.push(t);
                }
            });

            const sortedActive = [...bucket.logicalItems].sort((a, b) =>
                this.db.toLocalDateStr(a.date).localeCompare(this.db.toLocalDateStr(b.date))
            );
            const sortedPaused = [...pausedLogical].sort((a, b) =>
                this.db.toLocalDateStr(a.date).localeCompare(this.db.toLocalDateStr(b.date))
            );
            const pastItems = sortedActive.filter(t => this.db.toLocalDateStr(t.date) <= todayStr);
            const futureActiveItems = sortedActive.filter(t => this.db.toLocalDateStr(t.date) > todayStr);
            const futureItems = futureActiveItems.length ? futureActiveItems : sortedPaused;

            const sample = futureItems[0] || pastItems[pastItems.length - 1] || sortedPaused[0];
            if (!sample) return;

            const isPaused = pausedRaw.length > 0 && futureActiveItems.length === 0;
            const isFinished = !isPaused && futureActiveItems.length === 0;
            const isTransfer = !!sample.isTransfer;
            const type = isTransfer ? 'transfer' : (sample.type === 'income' ? 'income' : 'expense');
            const freq = sample.recurrenceFrequency || 'monthly';
            const mult = this.getRecurrenceMonthlyMultiplier(freq);
            const unitAmount = isTransfer ? (Number(sample.userAmount ?? sample.amount) || 0) : this.getUserShareAmount(sample);
            const monthlyEquivalent = unitAmount * mult;
            const annualEquivalent = monthlyEquivalent * 12;

            const cat = catMap.get(sample.category);
            const sub = subMap.get(sample.subcategory);
            const title = isTransfer
                ? `${accMap.get(String(sample.fromAccountId))?.name || 'Origen'} → ${accMap.get(String(sample.toAccountId))?.name || 'Destino'}`
                : (sample.description?.trim() || `${cat?.name || sample.category || 'Serie'}${sub ? ` · ${sub.name}` : ''}`);
            const subtitle = isTransfer
                ? 'Transferencia recurrente'
                : `${cat?.name || ''}${sub ? ` · ${sub.name}` : ''} · ${accMap.get(String(sample.accountId))?.name || 'Sin cuenta'}`;

            const allLogicalItems = [...sortedActive, ...sortedPaused].sort((a, b) =>
                this.db.toLocalDateStr(a.date).localeCompare(this.db.toLocalDateStr(b.date))
            );
            const monthOptionsMap = new Map();
            allLogicalItems.forEach((item) => {
                const dStr = this.db.toLocalDateStr(item.date);
                const ym = dStr.slice(0, 7);
                if (!ym || ym.length < 7) return;
                const amt = isTransfer ? (Number(item.userAmount ?? item.amount) || 0) : (Number(item.amount) || 0);
                if (!monthOptionsMap.has(ym)) {
                    const [yy, mm] = ym.split('-').map(Number);
                    const mDate = new Date(yy, (mm || 1) - 1, 1);
                    const label = mDate.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' });
                    monthOptionsMap.set(ym, { ym, label, amount: amt });
                }
            });
            const monthOptions = Array.from(monthOptionsMap.values());
            const defaultFromMonth = (futureItems[0]
                ? this.db.toLocalDateStr(futureItems[0].date).slice(0, 7)
                : (monthOptions[monthOptions.length - 1]?.ym || todayStr.slice(0, 7)));
            const lastItem = allLogicalItems[allLogicalItems.length - 1] || sample;
            const lastOccurrenceDate = lastItem ? this.db.toLocalDateStr(lastItem.date) : todayStr;
            const maxRecurrenceIndex = allLogicalItems.reduce(
                (mx, item, idx) => Math.max(mx, Number.isFinite(Number(item.recurrenceIndex)) ? Number(item.recurrenceIndex) : idx),
                Math.max(0, allLogicalItems.length - 1)
            );

            seriesList.push({
                recurrenceId: recId,
                sample,
                lastItem,
                allLogicalItems,
                monthOptions,
                defaultFromMonth,
                lastOccurrenceDate,
                maxRecurrenceIndex,
                totalOccurrences: allLogicalItems.length,
                type,
                isTransfer,
                title,
                subtitle,
                color: isTransfer ? '#3b82f6' : (cat?.color || (type === 'income' ? '#10b981' : '#ef4444')),
                frequency: freq,
                frequencyLabel: this.getRecurrenceFrequencyLabel(freq),
                unitAmount,
                rawEditAmount: isTransfer ? (Number(sample.userAmount ?? sample.amount) || 0) : (Number(sample.amount) || 0),
                monthlyEquivalent,
                annualEquivalent,
                pastCount: pastItems.length,
                futureCount: futureItems.length,
                nextDate: futureItems[0] ? this.db.toLocalDateStr(futureItems[0].date) : null,
                lastDate: lastOccurrenceDate,
                isPaused,
                isFinished,
                status: isPaused ? 'paused' : (isFinished ? 'finished' : 'active')
            });
        });

        seriesList.sort((a, b) => {
            const rank = { active: 0, paused: 1, finished: 2 };
            if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
            return b.monthlyEquivalent - a.monthlyEquivalent;
        });

        return { seriesList, todayStr };
    }

    async openRecurrentesModal(focusRecurrenceId = null) {
        const modal = document.getElementById('recurrentesModal');
        if (!modal) return;
        if (!this._expenseCategoriesCache?.length || !this._incomeCategoriesCache?.length) {
            await this.updateCategorySelectors();
        }
        this._recurrentesEditingId = focusRecurrenceId || null;
        this._recurrentesExtendingId = null;
        if (focusRecurrenceId) {
            const { seriesList } = this.collectRecurringSeries();
            const found = seriesList.find(s => s.recurrenceId === focusRecurrenceId);
            if (found?.isFinished) this.recurrentesFilter = 'all';
        }
        modal.classList.remove('hidden');
        this.renderRecurrentesModal();
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    closeRecurrentesModal() {
        document.getElementById('recurrentesModal')?.classList.add('hidden');
        this._recurrentesEditingId = null;
        this._recurrentesExtendingId = null;
    }

    renderRecurrentesModal() {
        const body = document.getElementById('recurrentesListBody');
        if (!body) return;

        const { seriesList, todayStr } = this.collectRecurringSeries();
        let monthlyExpense = 0;
        let monthlyIncome = 0;
        let activeCount = 0;
        let pausedCount = 0;

        seriesList.forEach((s) => {
            if (s.status === 'active') {
                activeCount++;
                if (s.type === 'expense') monthlyExpense += s.monthlyEquivalent;
                else if (s.type === 'income') monthlyIncome += s.monthlyEquivalent;
            } else if (s.status === 'paused') {
                pausedCount++;
            }
        });

        const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setText('recurrentesMonthlyExpenseKpi', this.formatCurrency(monthlyExpense));
        setText('recurrentesAnnualExpenseKpi', this.formatCurrency(monthlyExpense * 12));
        setText('recurrentesMonthlyIncomeKpi', this.formatCurrency(monthlyIncome));
        setText('recurrentesSeriesCountKpi', `${activeCount} act. · ${pausedCount} paus.`);
        setText('recurrentesAsOfHint', `Corte histórico ≤ ${todayStr}`);

        document.querySelectorAll('#recurrentesFilterTabs .rec-filter-btn').forEach((btn) => {
            const active = btn.dataset.recFilter === this.recurrentesFilter;
            btn.className = active
                ? 'rec-filter-btn w-full sm:w-auto min-w-0 truncate px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-all text-center bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10'
                : 'rec-filter-btn w-full sm:w-auto min-w-0 truncate px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg transition-all text-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100';
        });

        const visible = this.recurrentesFilter === 'all'
            ? seriesList
            : seriesList.filter(s => s.status !== 'finished');

        if (!visible.length) {
            body.innerHTML = '<p class="text-sm text-slate-500 dark:text-slate-400 text-center py-10">No hay series recurrentes para mostrar en este filtro. Marca «Hacer este movimiento recurrente» al registrar un movimiento.</p>';
            return;
        }

        body.innerHTML = visible.map((s) => {
            const statusText = s.isPaused
                ? 'Pausada'
                : (s.isFinished ? 'Finalizada' : `Activa · Próx. ${s.nextDate}`);
            const statusTone = s.isPaused
                ? 'text-amber-600 dark:text-amber-400'
                : (s.isFinished ? 'text-slate-400 dark:text-slate-500' : 'text-emerald-600 dark:text-emerald-400');
            const amtTone = s.type === 'income'
                ? 'text-emerald-600 dark:text-emerald-400'
                : (s.type === 'transfer' ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600 dark:text-rose-400');
            const isEditing = this._recurrentesEditingId === s.recurrenceId;
            const isExtending = this._recurrentesExtendingId === s.recurrenceId;

            const monthSelectHtml = s.monthOptions.map((m) => `
                <option value="${this.escapeHtml(m.ym)}" ${m.ym === s.defaultFromMonth ? 'selected' : ''}>
                    ${this.escapeHtml(m.label)} (${this.formatCurrency(m.amount)})
                </option>
            `).join('');

            const nextSuggestedTotal = Math.min(240, s.totalOccurrences + 12);

            return `
                <div class="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 bg-white dark:bg-slate-950/40 space-y-3 min-w-0">
                    <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 min-w-0">
                        <div class="flex items-start gap-2.5 min-w-0 flex-1">
                            <span class="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style="background-color:${s.color}"></span>
                            <div class="min-w-0 flex-1">
                                <p class="text-sm font-semibold text-slate-900 dark:text-slate-100 wrap-anywhere">${this.escapeHtml(s.title)}</p>
                                <p class="text-xs text-slate-500 dark:text-slate-400 wrap-anywhere">${this.escapeHtml(s.subtitle)}</p>
                                <p class="text-[11px] font-mono tabular-nums mt-1 wrap-anywhere ${statusTone}">
                                    ${this.escapeHtml(s.frequencyLabel)} · ${this.escapeHtml(statusText)} · ${s.totalOccurrences} cuotas (${s.pastCount} pasadas / ${s.futureCount} futuras)
                                </p>
                            </div>
                        </div>
                        <div class="sm:text-right font-mono tabular-nums shrink-0 pl-4 sm:pl-0">
                            <p class="text-sm sm:text-base font-bold ${amtTone}">${this.formatCurrency(s.unitAmount)} <span class="text-[11px] font-normal text-slate-500 dark:text-slate-400">/ cuota</span></p>
                            <p class="text-[11px] text-slate-500 dark:text-slate-400">
                                ${this.formatCurrency(s.monthlyEquivalent)}/mes · ${this.formatCurrency(s.annualEquivalent)}/año
                            </p>
                        </div>
                    </div>

                    ${isEditing ? `
                        <div class="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                            <div class="sm:col-span-4 min-w-0">
                                <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1" for="recEditFromMonth">Mes de referencia</label>
                                <select id="recEditFromMonth" class="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg">${monthSelectHtml}</select>
                            </div>
                            <div class="sm:col-span-4 min-w-0">
                                <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1" for="recEditScope">Alcance</label>
                                <select id="recEditScope" class="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg">
                                    <option value="from_month" selected>Desde ese mes en adelante</option>
                                    <option value="only_month">Solo ese mes</option>
                                </select>
                            </div>
                            <div class="sm:col-span-4 min-w-0">
                                <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1" for="recEditAmountInput">Nuevo importe (€)</label>
                                <input type="number" step="0.01" min="0.01" id="recEditAmountInput" value="${s.rawEditAmount}" class="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg">
                            </div>
                            <div class="sm:col-span-12 flex flex-wrap justify-end gap-2 pt-1">
                                <button type="button" class="rec-cancel-amount-btn px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Cancelar</button>
                                <button type="button" class="rec-save-amount-btn px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-blue-700" data-rec-id="${this.escapeHtml(s.recurrenceId)}">Aplicar importe</button>
                            </div>
                        </div>
                    ` : isExtending ? `
                        <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            <div class="flex flex-wrap items-end justify-between gap-2.5">
                                <div class="flex flex-wrap items-end gap-2.5 min-w-0">
                                    <div class="min-w-0">
                                        <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1" for="recExtendTargetCount">Total de cuotas (actual: ${s.totalOccurrences})</label>
                                        <input type="number" step="1" min="${s.totalOccurrences + 1}" max="240" id="recExtendTargetCount" value="${nextSuggestedTotal}" class="w-28 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg">
                                    </div>
                                    <div class="flex flex-wrap items-center gap-1.5">
                                        <button type="button" class="rec-extend-preset-btn px-2.5 py-1.5 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800" data-target="${Math.min(240, s.totalOccurrences + 6)}">+6 (${Math.min(240, s.totalOccurrences + 6)})</button>
                                        <button type="button" class="rec-extend-preset-btn px-2.5 py-1.5 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800" data-target="${Math.min(240, s.totalOccurrences + 12)}">+12 (${Math.min(240, s.totalOccurrences + 12)})</button>
                                    </div>
                                </div>
                                <div class="flex flex-wrap items-center gap-2 ml-auto">
                                    <button type="button" class="rec-cancel-extend-btn px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Cancelar</button>
                                    <button type="button" class="rec-save-extend-btn px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-blue-700" data-rec-id="${this.escapeHtml(s.recurrenceId)}">Ampliar serie</button>
                                </div>
                            </div>
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 wrap-anywhere">Genera cuotas adicionales a partir de la última (${s.lastOccurrenceDate}) manteniendo el importe de ${this.formatCurrency(s.rawEditAmount)}.</p>
                        </div>
                    ` : `
                        <div class="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <button type="button" class="rec-edit-btn min-h-[40px] md:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 min-w-0" data-rec-id="${this.escapeHtml(s.recurrenceId)}">
                                <i data-lucide="pencil" class="w-3.5 h-3.5 shrink-0"></i>
                                <span class="truncate">Editar importe</span>
                            </button>
                            <button type="button" class="rec-extend-btn min-h-[40px] md:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center justify-center gap-1.5 min-w-0" data-rec-id="${this.escapeHtml(s.recurrenceId)}">
                                <i data-lucide="calendar-plus" class="w-3.5 h-3.5 shrink-0"></i>
                                <span class="truncate">Ampliar (${s.totalOccurrences})</span>
                            </button>
                            ${!s.isFinished ? `
                                <button type="button" class="rec-pause-btn min-h-[40px] md:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center justify-center gap-1.5 min-w-0" data-rec-id="${this.escapeHtml(s.recurrenceId)}">
                                    <i data-lucide="${s.isPaused ? 'play' : 'pause'}" class="w-3.5 h-3.5 shrink-0"></i>
                                    <span class="truncate">${s.isPaused ? 'Reanudar' : 'Pausar'}</span>
                                </button>
                                <button type="button" class="rec-end-btn min-h-[40px] md:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center gap-1.5 min-w-0" data-rec-id="${this.escapeHtml(s.recurrenceId)}">
                                    <i data-lucide="square-x" class="w-3.5 h-3.5 shrink-0"></i>
                                    <span class="truncate">Finalizar</span>
                                </button>
                            ` : ''}
                        </div>
                    `}
                </div>
            `;
        }).join('');

        body.querySelectorAll('.rec-edit-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this._recurrentesEditingId = btn.dataset.recId;
                this._recurrentesExtendingId = null;
                this.renderRecurrentesModal();
                document.getElementById('recEditAmountInput')?.focus();
            });
        });
        body.querySelectorAll('.rec-cancel-amount-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this._recurrentesEditingId = null;
                this.renderRecurrentesModal();
            });
        });
        body.querySelectorAll('.rec-save-amount-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const newAmount = parseFloat(document.getElementById('recEditAmountInput')?.value);
                const fromMonth = document.getElementById('recEditFromMonth')?.value;
                const scope = document.getElementById('recEditScope')?.value || 'from_month';
                this.updateRecurringSeriesAmount(btn.dataset.recId, { fromMonth, scope, newAmount });
            });
        });
        body.querySelectorAll('.rec-extend-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this._recurrentesExtendingId = btn.dataset.recId;
                this._recurrentesEditingId = null;
                this.renderRecurrentesModal();
                document.getElementById('recExtendTargetCount')?.focus();
            });
        });
        body.querySelectorAll('.rec-cancel-extend-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this._recurrentesExtendingId = null;
                this.renderRecurrentesModal();
            });
        });
        body.querySelectorAll('.rec-extend-preset-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const inp = document.getElementById('recExtendTargetCount');
                if (inp && btn.dataset.target) inp.value = btn.dataset.target;
            });
        });
        body.querySelectorAll('.rec-save-extend-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const targetCount = parseInt(document.getElementById('recExtendTargetCount')?.value, 10);
                this.extendRecurringSeries(btn.dataset.recId, targetCount);
            });
        });
        body.querySelectorAll('.rec-pause-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.togglePauseRecurringSeries(btn.dataset.recId));
        });
        body.querySelectorAll('.rec-end-btn').forEach((btn) => {
            btn.addEventListener('click', () => this.finalizeRecurringSeries(btn.dataset.recId));
        });

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    async togglePauseRecurringSeries(recurrenceId) {
        if (!recurrenceId) return;
        const todayStr = this.db.toLocalDateStr(new Date());
        const pausedMap = { ...this.getPausedRecurrenceMap() };
        const existingPaused = pausedMap[recurrenceId];

        if (existingPaused && Array.isArray(existingPaused.items) && existingPaused.items.length > 0) {
            for (const item of existingPaused.items) {
                const clone = { ...item };
                await this.db.update('transactions', clone);
                if (!this.state.transactions.some(t => t.id === clone.id)) {
                    this.state.transactions.push(clone);
                }
            }
            delete pausedMap[recurrenceId];
            await this.savePausedRecurrenceMap(pausedMap);
            this.renderRecurrentesModal();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
            this.showToast(`Serie reanudada (${existingPaused.items.length} registro(s) futuro(s) restaurados)`, 'success');
            return;
        }

        const futureRaw = (this.state.transactions || []).filter(
            t => t.recurrenceId === recurrenceId && this.db.toLocalDateStr(t.date) > todayStr
        );
        if (!futureRaw.length) {
            this.showToast('Esta serie no tiene cuotas futuras pendientes de pausar', 'info');
            return;
        }

        pausedMap[recurrenceId] = {
            pausedAt: new Date().toISOString(),
            items: futureRaw.map(t => ({ ...t }))
        };
        for (const t of futureRaw) {
            await this.db.delete('transactions', t.id);
        }
        const futureIds = new Set(futureRaw.map(t => t.id));
        this.state.transactions = this.state.transactions.filter(t => !futureIds.has(t.id));

        await this.savePausedRecurrenceMap(pausedMap);
        this.renderRecurrentesModal();
        await this.refreshCurrentView();
        this.notifyDriveDataChanged();
        this.showToast(`Serie pausada (${futureRaw.length} registro(s) futuro(s) apartados)`, 'info');
    }

    async updateRecurringFutureAmount(recurrenceId, newAmount) {
        const todayYm = this.db.toLocalDateStr(new Date()).slice(0, 7);
        return this.updateRecurringSeriesAmount(recurrenceId, {
            fromMonth: todayYm,
            scope: 'from_month',
            newAmount
        });
    }

    async updateRecurringSeriesAmount(recurrenceId, { fromMonth, scope = 'from_month', newAmount, silent = false } = {}) {
        if (!recurrenceId || !Number.isFinite(newAmount) || newAmount <= 0) {
            if (!silent) this.showToast('Introduce un importe válido mayor que 0', 'error');
            return 0;
        }
        const targetYm = fromMonth || this.db.toLocalDateStr(new Date()).slice(0, 7);
        const matchesMonth = (dateVal) => {
            const ym = this.db.toLocalDateStr(dateVal).slice(0, 7);
            return scope === 'only_month' ? ym === targetYm : ym >= targetYm;
        };
        const rounded = Math.round(newAmount * 100) / 100;
        const pausedMap = { ...this.getPausedRecurrenceMap() };
        let updatedCount = 0;

        const updateItemAmount = (item) => {
            if (!item.isTransfer) {
                return { ...item, amount: rounded };
            }
            const fromAcc = this.state.accounts.find(a => String(a.id) === String(item.fromAccountId));
            const toAcc = this.state.accounts.find(a => String(a.id) === String(item.toAccountId));
            const jf = item.jointFunding || (item.transferMode === 'to_joint' ? 'shared' : 'mine');
            const calc = this.computeTransferAmounts(fromAcc, toAcc, rounded, { jointFunding: jf });
            return {
                ...item,
                userAmount: calc.userAmount,
                partnerTopUp: calc.partnerTopUp,
                amount: item.transferRole === 'in'
                    ? Math.round(calc.inAmount * 100) / 100
                    : Math.round(calc.outAmount * 100) / 100
            };
        };

        for (let i = 0; i < this.state.transactions.length; i++) {
            const t = this.state.transactions[i];
            if (t.recurrenceId === recurrenceId && matchesMonth(t.date)) {
                const nextTx = updateItemAmount(t);
                await this.db.update('transactions', nextTx);
                this.state.transactions[i] = nextTx;
                updatedCount++;
            }
        }

        if (pausedMap[recurrenceId] && Array.isArray(pausedMap[recurrenceId].items)) {
            let touchedPaused = false;
            pausedMap[recurrenceId] = {
                ...pausedMap[recurrenceId],
                items: pausedMap[recurrenceId].items.map((item) => {
                    if (!matchesMonth(item.date)) return item;
                    touchedPaused = true;
                    updatedCount++;
                    return updateItemAmount(item);
                })
            };
            if (touchedPaused) await this.savePausedRecurrenceMap(pausedMap);
        }

        if (!silent) {
            this._recurrentesEditingId = null;
            this.renderRecurrentesModal();
            await this.refreshCurrentView();
            this.notifyDriveDataChanged();
            const labelScope = scope === 'only_month' ? `en ${targetYm}` : `desde ${targetYm}`;
            this.showToast(`Actualizadas ${updatedCount} cuota(s) ${labelScope} a ${this.formatCurrency(rounded)}`, 'success');
        }
        return updatedCount;
    }

    async extendRecurringSeries(recurrenceId, targetTotalCount) {
        if (!recurrenceId) return 0;
        const { seriesList } = this.collectRecurringSeries();
        const series = seriesList.find(s => s.recurrenceId === recurrenceId);
        if (!series) {
            this.showToast('Serie no encontrada', 'error');
            return 0;
        }
        if (series.isPaused) {
            this.showToast('Reanuda la serie antes de ampliar nuevas cuotas', 'warning');
            return 0;
        }
        if (!Number.isFinite(targetTotalCount) || targetTotalCount <= series.totalOccurrences) {
            this.showToast(`El total debe ser mayor que las ${series.totalOccurrences} cuotas actuales`, 'error');
            return 0;
        }

        const safeTarget = Math.min(240, Math.round(targetTotalCount));
        const toAdd = safeTarget - series.totalOccurrences;
        const template = series.lastItem;
        const freq = template.recurrenceFrequency || series.frequency || 'monthly';
        const baseDate = series.lastOccurrenceDate;
        const startIdx = series.maxRecurrenceIndex + 1;

        for (let i = 0; i < this.state.transactions.length; i++) {
            const t = this.state.transactions[i];
            if (t.recurrenceId === recurrenceId) {
                const updated = { ...t, recurring: true, recurrenceCount: safeTarget };
                await this.db.update('transactions', updated);
                this.state.transactions[i] = updated;
            }
        }

        if (template.isTransfer) {
            const jf = template.jointFunding || (template.transferMode === 'to_joint' ? 'shared' : 'mine');
            for (let k = 1; k <= toAdd; k++) {
                await this.createTransferPair({
                    fromId: template.fromAccountId,
                    toId: template.toAccountId,
                    userAmount: Number(template.userAmount ?? template.amount) || 0,
                    date: this.addRecurrencePeriod(baseDate, freq, k),
                    description: template.description || '',
                    transferId: this.generateTransferId(),
                    recurring: true,
                    recurrenceFrequency: freq,
                    recurrenceCount: safeTarget,
                    recurrenceId,
                    recurrenceIndex: startIdx + (k - 1),
                    jointFunding: jf
                });
            }
        } else {
            for (let k = 1; k <= toAdd; k++) {
                const nextTx = {
                    ...template,
                    date: this.addRecurrencePeriod(baseDate, freq, k),
                    recurring: true,
                    recurrenceFrequency: freq,
                    recurrenceCount: safeTarget,
                    recurrenceId,
                    recurrenceIndex: startIdx + (k - 1),
                    timestamp: new Date().toISOString()
                };
                delete nextTx.id;
                const newId = await this.db.add('transactions', nextTx);
                nextTx.id = newId;
                this.state.transactions.push(nextTx);
            }
        }

        this._recurrentesExtendingId = null;
        this.renderRecurrentesModal();
        await this.refreshCurrentView();
        this.notifyDriveDataChanged();
        this.showToast(`Serie ampliada a ${safeTarget} cuotas (+${toAdd} nuevas)`, 'success');
        return toAdd;
    }

    async finalizeRecurringSeries(recurrenceId) {
        if (!recurrenceId) return;
        const todayStr = this.db.toLocalDateStr(new Date());
        const pausedMap = { ...this.getPausedRecurrenceMap() };
        const futureActive = (this.state.transactions || []).filter(
            t => t.recurrenceId === recurrenceId && this.db.toLocalDateStr(t.date) > todayStr
        );
        const pausedCount = Array.isArray(pausedMap[recurrenceId]?.items) ? pausedMap[recurrenceId].items.length : 0;
        const totalFuture = futureActive.length + pausedCount;

        if (totalFuture === 0) {
            this.showToast('Esta serie ya no tiene cuotas futuras', 'info');
            return;
        }

        const ok = await this.showConfirm({
            title: 'Finalizar serie recurrente',
            message: `Se eliminarán las cuotas futuras pendientes posteriores a ${todayStr}, manteniendo intactos todos los movimientos históricos anteriores.`,
            confirmLabel: 'Finalizar serie',
            danger: true
        });
        if (!ok) return;

        if (futureActive.length) {
            this._undoStack.push({ type: 'restore_txs', items: futureActive.map(t => ({ ...t })) });
            if (this._undoStack.length > 10) this._undoStack.shift();
            for (const t of futureActive) {
                await this.db.delete('transactions', t.id);
            }
            const delIds = new Set(futureActive.map(t => t.id));
            this.state.transactions = this.state.transactions.filter(t => !delIds.has(t.id));
        }
        if (pausedMap[recurrenceId]) {
            delete pausedMap[recurrenceId];
            await this.savePausedRecurrenceMap(pausedMap);
        }

        this.renderRecurrentesModal();
        await this.refreshCurrentView();
        this.notifyDriveDataChanged();
        this.showToast('Serie recurrente finalizada conservando el histórico', 'success');
    }

    // -------------------------------------------------------------------------
    // 5.5 Simulador "¿Qué pasa si...?" en Renta y Nómina
    // -------------------------------------------------------------------------

    async buildTaxSimulatorBaseline(year = this.currentYear) {
        const yNum = Number(year);
        const paramsRes = await this.taxEngine.getYearParamsResolution(this.db, yNum);
        const rentalRes = await this.rentalManager.getYearConfigResolution(this.db, yNum);
        const currentParams = paramsRes.params;
        const rentalConfig = rentalRes.config;
        const pPers = currentParams.personal || {};

        const baseIncomeData = {
            nominaBaseIRPF: 0,
            nomina: 0,
            retencionTrabajo: 0,
            retenciones: 0,
            epsvEmpresa: 0,
            epsvTrabajador: 0,
            epsvExtra: Number(currentParams.epsvExtraManual) || 0,
            alquilerRendimientoNeto: 0,
            intereses: 0,
            dividendos: 0,
            gananciasPatrimoniales: 0,
            perdidasPatrimoniales: 0,
            compensaciones: 0,
            otrosIngresos: 0,
            retencionCapitalMobiliario: 0,
            retencionCapitalInmobiliario: 0,
            otrasRetenciones: 0
        };

        const baseExpensesData = {
            gastosTrabajoSS: 0,
            gastosDeducibles: 0,
            alquilerViviendaHabitual: Number(pPers.alquilerViviendaImporte ?? currentParams.deductionAlquilerViviendaHabitual) || 0,
            viviendaHabitual: Number(pPers.viviendaHabitualImporte ?? currentParams.deductionViviendaHabitual) || 0,
            donativos: Number(pPers.donativosImporte ?? currentParams.deductionDonativos) || 0,
            sindicatosColegios: Number(pPers.cuotaSindicatos ?? currentParams.deductionSindicatosColegios) || 0,
            otrasDeduccionesCuota: Number(pPers.otrasDeducciones ?? currentParams.otrasDeduccionesCuota) || 0
        };

        const payrollEpsvMode = this.getPayrollEpsvMode();
        const payrollHistory = await this.payrollManager.getPayrollHistory(this.db, yNum);
        const calculatedPayrolls = [];
        let baseAnnualNeto = 0;
        let irpfWeightedNum = 0;
        let irpfWeightedDen = 0;

        payrollHistory.forEach((raw) => {
            const isCalculated = Boolean(raw.calculatedAt || raw.results?.previsionNeto != null || raw.results?.baseIRPF != null);
            if (!isCalculated) return;
            const p = this.payrollManager.toLegacyShape(raw);
            if (!p) return;
            calculatedPayrolls.push(raw);

            const baseIrpf = raw.results?.baseIRPF ?? raw.results?.baseIrpf ?? p.irpf?.base ?? p.gross?.monthly ?? 0;
            const ret = raw.results?.irpf ?? p.irpf?.retencion ?? 0;
            const net = Number(raw.results?.previsionNeto ?? p.net?.monthly ?? 0) || 0;
            const irpfPctInput = Number(raw.inputs?.irpfPct);

            baseAnnualNeto += net;
            if (Number.isFinite(irpfPctInput) && baseIrpf > 0) {
                irpfWeightedNum += irpfPctInput * baseIrpf;
                irpfWeightedDen += baseIrpf;
            }

            baseIncomeData.nominaBaseIRPF += baseIrpf;
            baseIncomeData.nomina += baseIrpf;
            baseIncomeData.retencionTrabajo += ret;

            const hasSeparateEpsv = raw.results?.epsvEmpresa != null || raw.results?.epsvTrabajador != null;
            const rawEpsvFallback = Number(raw.results?.epsv ?? p.epsv?.contribution) || 0;
            baseIncomeData.epsvEmpresa += hasSeparateEpsv ? (Number(raw.results?.epsvEmpresa) || 0) : rawEpsvFallback;
            baseIncomeData.epsvTrabajador += hasSeparateEpsv
                ? (Number(raw.results?.epsvTrabajador) || 0)
                : (payrollEpsvMode === 'mixed' ? rawEpsvFallback : 0);

            const ssMonth = (raw.results?.mei || 0) + (raw.results?.contComunes || 0)
                + (raw.results?.formacion || 0) + (raw.results?.desempleo || 0);
            baseExpensesData.gastosTrabajoSS += ssMonth || (p.cotizaciones?.total || 0);
        });

        const hasPayrollRecords = calculatedPayrolls.length > 0;
        const manualBaseIRPF = Number(currentParams.manualBaseIRPF) || 0;
        const manualGastosSS = Number(currentParams.manualGastosSS) || 0;
        const manualRetencion = Number(currentParams.manualRetencion) || 0;
        const manualEpsv = Number(currentParams.manualEpsv) || 0;
        const hasManualValues = manualBaseIRPF > 0 || manualGastosSS > 0 || manualRetencion > 0 || manualEpsv > 0;
        const usingManualWork = Boolean(currentParams.manualWorkEnabled) || (!hasPayrollRecords && hasManualValues);

        if (usingManualWork) {
            baseIncomeData.nominaBaseIRPF = manualBaseIRPF;
            baseIncomeData.nomina = manualBaseIRPF;
            baseIncomeData.retencionTrabajo = manualRetencion;
            baseIncomeData.epsvEmpresa = 0;
            baseIncomeData.epsvTrabajador = manualEpsv;
            baseExpensesData.gastosTrabajoSS = manualGastosSS;
            baseAnnualNeto = Math.max(0, manualBaseIRPF - manualRetencion - manualGastosSS);
        }

        const rentalGrossInfo = this.getAnnualRentalGrossFromCategories(yNum);
        const rentalEffectiveEnabled = (rentalRes.isDefault && rentalGrossInfo.total > 0) ? true : !!rentalConfig.enabled;
        if (rentalEffectiveEnabled) {
            const rentalSummary = this.rentalManager.calculateAnnualSummaryFromConfig(rentalConfig, rentalGrossInfo.total);
            baseIncomeData.alquilerRendimientoNeto = rentalSummary.rendimientoFiscal;
        }

        const remConfig = currentParams.remunerada || currentParams.cuentaRemunerada || {};
        if (remConfig.enabled) {
            const remSummary = this.taxEngine.calculateRemuneradaAnnual(remConfig);
            baseIncomeData.intereses += remSummary.totalBruto;
            baseIncomeData.retencionCapitalMobiliario += remSummary.totalRetencion;
        }

        const categoryById = new Map();
        const subNameById = new Map();
        (this.state.categories || []).forEach((cat) => {
            if (!cat?.id) return;
            categoryById.set(cat.id, cat);
            (cat.subcategories || []).forEach((sub) => {
                if (sub?.id) subNameById.set(sub.id, String(sub.name || '').trim().toLowerCase());
            });
        });

        let fallbackWorkNeto = 0;
        (this.state.transactions || []).forEach((t) => {
            if (!t || t.isClosingAdjustment || t.isTransfer) return;
            if (this.getLocalYear(t.date) !== yNum) return;
            const amount = this.getUserShareAmount(t);
            if (!Number.isFinite(amount)) return;

            if (t.type === 'income') {
                const catId = t.category;
                if (catId === 'ingreso_dividendos' || catId === 'dividendos') baseIncomeData.dividendos += amount;
                else if (catId === 'ingreso_intereses' || catId === 'intereses') baseIncomeData.intereses += amount;
                else if (catId === 'ingreso_ganancias' || catId === 'ganancias_patrimoniales') baseIncomeData.gananciasPatrimoniales += amount;
                else if (catId === 'ingreso_compensaciones' || catId === 'compensaciones') baseIncomeData.compensaciones += amount;
                else if (catId === 'ingreso_otros' || catId === 'otros_ingresos') baseIncomeData.otrosIngresos += amount;
                else if (catId === 'ingreso_nomina' || catId === 'nomina') {
                    if (!hasPayrollRecords && !usingManualWork) {
                        baseIncomeData.nominaBaseIRPF += amount;
                        baseIncomeData.nomina += amount;
                        baseIncomeData.retencionTrabajo += amount * 0.15;
                        fallbackWorkNeto += amount;
                    }
                } else if (catId !== 'ingreso_alquiler' && catId !== 'alquiler') {
                    const catObj = categoryById.get(catId);
                    if (catObj?.fiscalImpact) baseIncomeData.otrosIngresos += amount;
                }
            } else if (t.type === 'expense') {
                const subId = t.subcategory || '';
                const subNorm = subNameById.get(subId) || '';
                const catId = t.category || '';
                const catNorm = String(categoryById.get(catId)?.name || '').trim().toLowerCase();

                const isEpsvExpense = catId === 'plan_pensiones' || subId === 'plan_pensiones'
                    || subId.includes('epsv') || subNorm.includes('epsv') || subNorm.includes('plan de pensiones') || catNorm.includes('epsv');
                const isDonativosExpense = subId === 'donaciones' || subId === 'donativos'
                    || subId.includes('donacion') || subId.includes('donativo') || subNorm.includes('donacion') || subNorm.includes('donativo');
                const isSindicatoExpense = subId === 'sindicatos' || subId.includes('sindicat') || subNorm.includes('sindicat');

                if (!usingManualWork && isEpsvExpense) {
                    baseIncomeData.epsvTrabajador += amount;
                } else if (isDonativosExpense && !(pPers.donativosImporte || currentParams.deductionDonativos)) {
                    baseExpensesData.donativos += amount;
                } else if (isSindicatoExpense && !(pPers.cuotaSindicatos || currentParams.deductionSindicatosColegios)) {
                    baseExpensesData.sindicatosColegios += amount;
                }
            }
        });

        baseIncomeData.retenciones = baseIncomeData.retencionTrabajo;
        if (!hasPayrollRecords && !usingManualWork) {
            baseAnnualNeto = fallbackWorkNeto;
        }

        const baseDeclaration = await this.taxEngine.calculateTaxDeclaration(
            baseIncomeData,
            baseExpensesData,
            currentParams,
            yNum
        );

        const baseAvgIrpfPct = irpfWeightedDen > 0
            ? Math.round((irpfWeightedNum / irpfWeightedDen) * 100) / 100
            : (baseIncomeData.nominaBaseIRPF > 0
                ? Math.round(((baseIncomeData.retencionTrabajo / baseIncomeData.nominaBaseIRPF) * 100) * 100) / 100
                : (Number(this.payrollManager?.config?.defaultIrpfPct) || 18));

        const monthDivisor = calculatedPayrolls.length > 0 ? calculatedPayrolls.length : 12;

        return {
            year: yNum,
            currentParams,
            baseIncomeData,
            baseExpensesData,
            baseDeclaration,
            calculatedPayrolls,
            usingManualWork,
            payrollEpsvMode,
            baseAnnualNeto,
            baseMonthlyNeto: baseAnnualNeto / monthDivisor,
            baseAvgIrpfPct,
            monthDivisor
        };
    }

    async openSimulatorModal(source = 'declaracion') {
        await this.flushPendingNominasSave?.();
        const baseline = await this.buildTaxSimulatorBaseline(this.currentYear);
        this._simBaseline = baseline;

        const yearEl = document.getElementById('simulatorYearLabel');
        if (yearEl) yearEl.textContent = String(baseline.year);

        const hintEl = document.getElementById('simulatorSourceHint');
        if (hintEl) {
            const payrollInfo = baseline.calculatedPayrolls.length > 0 && !baseline.usingManualWork
                ? `${baseline.calculatedPayrolls.length} nóminas calculadas`
                : (baseline.usingManualWork ? 'datos manuales de trabajo' : 'estimación base del año');
            hintEl.textContent = `Simulación sobre tu Declaración (${payrollInfo}). En memoria: nada se guarda hasta pulsar Aplicar.`;
        }

        this.resetSimulatorInputs();
        document.getElementById('simulatorModal')?.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    closeSimulatorModal() {
        document.getElementById('simulatorModal')?.classList.add('hidden');
        this._simBaseline = null;
        this._simInitialIrpfStr = null;
    }

    resetSimulatorInputs() {
        const b = this._simBaseline;
        if (!b) return;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        const irpfStr = b.baseAvgIrpfPct.toFixed(2);
        this._simInitialIrpfStr = irpfStr;
        setVal('simSalaryDelta', '0');
        setVal('simIrpfPct', irpfStr);
        setVal('simEpsvExtraDelta', '0');
        setVal('simViviendaExtraDelta', '0');
        setVal('simTributacionSelect', b.currentParams.tributacionConjunta ? 'conjunta' : 'individual');

        const irpfHint = document.getElementById('simIrpfBaselineHint');
        if (irpfHint) irpfHint.textContent = `Base actual: ${irpfStr}%`;

        this.recomputeSimulatorResults();
    }

    async recomputeSimulatorResults() {
        const b = this._simBaseline;
        const tbody = document.getElementById('simulatorComparisonBody');
        if (!b || !tbody) return;

        const numVal = (id, fb = 0) => {
            const el = document.getElementById(id);
            if (!el || el.value === '') return fb;
            const n = parseFloat(el.value);
            return Number.isFinite(n) ? n : fb;
        };

        const salaryDelta = numVal('simSalaryDelta', 0);
        const irpfInputEl = document.getElementById('simIrpfPct');
        const rawIrpfVal = irpfInputEl ? String(irpfInputEl.value).trim() : '';
        const isIrpfModified = rawIrpfVal !== '' && rawIrpfVal !== String(this._simInitialIrpfStr ?? '');
        const simIrpfPct = isIrpfModified
            ? Math.max(0, Math.min(60, numVal('simIrpfPct', b.baseAvgIrpfPct)))
            : b.baseAvgIrpfPct;
        const irpfDelta = isIrpfModified ? (simIrpfPct - b.baseAvgIrpfPct) : 0;
        const epsvExtraDelta = Math.max(0, numVal('simEpsvExtraDelta', 0));
        const viviendaExtraDelta = Math.max(0, numVal('simViviendaExtraDelta', 0));
        const simConjunta = document.getElementById('simTributacionSelect')?.value === 'conjunta';

        const simIncome = {
            ...b.baseIncomeData,
            epsvExtra: (Number(b.baseIncomeData.epsvExtra) || 0) + epsvExtraDelta
        };
        const simExpenses = {
            ...b.baseExpensesData,
            viviendaHabitual: (Number(b.baseExpensesData.viviendaHabitual) || 0) + viviendaExtraDelta
        };
        const simParams = {
            ...b.currentParams,
            tributacionConjunta: simConjunta,
            personal: viviendaExtraDelta > 0
                ? {
                    ...(b.currentParams.personal || {}),
                    viviendaHabitualImporte: (Number(b.currentParams.personal?.viviendaHabitualImporte ?? b.baseExpensesData.viviendaHabitual) || 0) + viviendaExtraDelta,
                    viviendaHabitualOption: (!b.currentParams.personal?.viviendaHabitualOption || b.currentParams.personal.viviendaHabitualOption === 'No')
                        ? 'General'
                        : b.currentParams.personal.viviendaHabitualOption
                }
                : { ...(b.currentParams.personal || {}) }
        };

        let simAnnualNeto = b.baseAnnualNeto;
        const payrollChanged = Math.abs(salaryDelta) > 0.001 || Math.abs(irpfDelta) > 0.0001;

        if (!b.usingManualWork && b.calculatedPayrolls.length > 0) {
            if (payrollChanged) {
                let accNeto = 0;
                let accBaseIrpf = 0;
                let accRet = 0;
                let accEpsvEmp = 0;
                let accEpsvTrab = 0;
                let accSS = 0;

                b.calculatedPayrolls.forEach((raw) => {
                    const clonedInputs = { ...(raw.inputs || {}), rateOverrides: { ...(raw.inputs?.rateOverrides || {}) } };
                    const baseAnnual = Number(clonedInputs.sueldoBrutoAnual) || 0;
                    const pagas = Math.max(1, Number(clonedInputs.numPagas) || 14);
                    if (Math.abs(salaryDelta) > 0.001) {
                        clonedInputs.sueldoBrutoAnual = Math.max(0, baseAnnual + salaryDelta);
                        if (this.payrollManager._hasValue(clonedInputs.brutoMensualOverride)) {
                            clonedInputs.brutoMensualOverride = Math.max(0, parseFloat(clonedInputs.brutoMensualOverride) + (salaryDelta / pagas));
                        }
                    }
                    if (Math.abs(irpfDelta) > 0.0001) {
                        clonedInputs.irpfPct = Math.max(0, Math.min(60, (Number(clonedInputs.irpfPct) || 0) + irpfDelta));
                    }

                    const calc = this.payrollManager.calculatePayrollMonth(clonedInputs, b.year, null, raw.month);
                    const r = calc.results || {};
                    const monthBaseIrpf = Number(r.baseIRPF) || 0;
                    const monthRet = Number(r.irpf) || 0;
                    const monthEpsvEmp = Number(r.epsvEmpresa ?? r.epsv) || 0;
                    const monthEpsvTrab = b.payrollEpsvMode === 'mixed' ? monthEpsvEmp : 0;
                    const monthSS = (Number(r.mei) || 0) + (Number(r.contComunes) || 0) + (Number(r.formacion) || 0) + (Number(r.desempleo) || 0);

                    accNeto += Number(r.previsionNeto) || 0;
                    accBaseIrpf += monthBaseIrpf;
                    accRet += monthRet;
                    accEpsvEmp += monthEpsvEmp;
                    accEpsvTrab += monthEpsvTrab;
                    accSS += monthSS;
                });

                // Preserve non-payroll EPSV expenses from transactions if any
                const extraTxEpsv = Math.max(0, (b.baseIncomeData.epsvTrabajador || 0) - b.calculatedPayrolls.reduce((s, raw) => {
                    const hasSep = raw.results?.epsvTrabajador != null;
                    const rawVal = hasSep ? Number(raw.results.epsvTrabajador) : (b.payrollEpsvMode === 'mixed' ? Number(raw.results?.epsv || 0) : 0);
                    return s + (rawVal || 0);
                }, 0));

                simAnnualNeto = accNeto;
                simIncome.nominaBaseIRPF = accBaseIrpf;
                simIncome.nomina = accBaseIrpf;
                simIncome.retencionTrabajo = accRet;
                simIncome.retenciones = accRet;
                simIncome.epsvEmpresa = accEpsvEmp;
                simIncome.epsvTrabajador = accEpsvTrab + extraTxEpsv;
                simExpenses.gastosTrabajoSS = accSS;
            }
        } else if (payrollChanged) {
            const nextBruto = Math.max(0, (Number(b.baseIncomeData.nominaBaseIRPF) || 0) + salaryDelta);
            const nextRet = nextBruto * (simIrpfPct / 100);
            simIncome.nominaBaseIRPF = nextBruto;
            simIncome.nomina = nextBruto;
            simIncome.retencionTrabajo = nextRet;
            simIncome.retenciones = nextRet;
            simAnnualNeto = Math.max(0, nextBruto - nextRet - (Number(simExpenses.gastosTrabajoSS) || 0));
        }

        const simDecl = await this.taxEngine.calculateTaxDeclaration(simIncome, simExpenses, simParams, b.year);
        const simMonthlyNeto = simAnnualNeto / b.monthDivisor;

        const baseTotalSavingsBenefit = (b.baseDeclaration.reduccionPrevision || 0) + (b.baseDeclaration.deductionsApplied || 0);
        const simTotalSavingsBenefit = (simDecl.reduccionPrevision || 0) + (simDecl.deductionsApplied || 0);

        const formatResultStr = (res) => {
            const abs = Math.abs(res || 0);
            return `${this.formatCurrency(abs)} ${res <= 0 ? 'Devolver' : 'Pagar'}`;
        };

        // Combined impact: positive = more money in user's pocket (higher net salary + lower tax cuotaLiquida)
        const netPayGain = simAnnualNeto - b.baseAnnualNeto;
        const taxQuotaReduction = (b.baseDeclaration.cuotaLiquida || 0) - (simDecl.cuotaLiquida || 0);
        const rawCombined = netPayGain + taxQuotaReduction;
        const combinedBenefit = Math.abs(rawCombined) < 0.005 ? 0 : rawCombined;
        const calloutEl = document.getElementById('simCombinedSavingsCallout');
        if (calloutEl) {
            const sign = combinedBenefit > 0 ? '+' : '';
            calloutEl.textContent = `${sign}${this.formatCurrency(combinedBenefit)} / año`;
            calloutEl.className = `text-base font-mono tabular-nums font-bold mt-1 ${
                combinedBenefit > 0.005 ? 'text-emerald-600 dark:text-emerald-400' : (combinedBenefit < -0.005 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100')
            }`;
        }

        const renderDiff = (diff, { invertGood = false, suffix = ' €', isPct = false } = {}) => {
            if (Math.abs(diff) < 0.01) return '<span class="text-slate-400">0,00</span>';
            const good = invertGood ? diff < 0 : diff > 0;
            const cls = good ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold';
            const sign = diff > 0 ? '+' : '';
            const text = isPct ? `${sign}${diff.toFixed(1)}%` : `${sign}${this.formatCurrency(diff)}`;
            return `<span class="${cls}">${text}</span>`;
        };

        const rows = [
            {
                label: 'Neto medio mensual (nómina)',
                cur: this.formatCurrency(b.baseMonthlyNeto),
                sim: this.formatCurrency(simMonthlyNeto),
                diffHtml: renderDiff(simMonthlyNeto - b.baseMonthlyNeto)
            },
            {
                label: 'Neto anual nóminas',
                cur: this.formatCurrency(b.baseAnnualNeto),
                sim: this.formatCurrency(simAnnualNeto),
                diffHtml: renderDiff(simAnnualNeto - b.baseAnnualNeto)
            },
            {
                label: 'Base Liquidable General',
                cur: this.formatCurrency(b.baseDeclaration.baseLiquidableGeneral),
                sim: this.formatCurrency(simDecl.baseLiquidableGeneral),
                diffHtml: renderDiff(simDecl.baseLiquidableGeneral - b.baseDeclaration.baseLiquidableGeneral, { invertGood: true })
            },
            {
                label: 'Base Liquidable Ahorro',
                cur: this.formatCurrency(b.baseDeclaration.baseLiquidableAhorro),
                sim: this.formatCurrency(simDecl.baseLiquidableAhorro),
                diffHtml: renderDiff(simDecl.baseLiquidableAhorro - b.baseDeclaration.baseLiquidableAhorro)
            },
            {
                label: 'Reducción EPSV + Deducciones aplicadas',
                cur: this.formatCurrency(baseTotalSavingsBenefit),
                sim: this.formatCurrency(simTotalSavingsBenefit),
                diffHtml: renderDiff(simTotalSavingsBenefit - baseTotalSavingsBenefit)
            },
            {
                label: 'Cuota Líquida (IRPF final)',
                cur: this.formatCurrency(b.baseDeclaration.cuotaLiquida),
                sim: this.formatCurrency(simDecl.cuotaLiquida),
                diffHtml: renderDiff(simDecl.cuotaLiquida - b.baseDeclaration.cuotaLiquida, { invertGood: true })
            },
            {
                label: 'Retenciones a cuenta',
                cur: this.formatCurrency(b.baseDeclaration.totalRetenciones),
                sim: this.formatCurrency(simDecl.totalRetenciones),
                diffHtml: renderDiff(simDecl.totalRetenciones - b.baseDeclaration.totalRetenciones)
            },
            {
                label: 'Tipo marginal / efectivo',
                cur: `${(b.baseDeclaration.tipoMarginal || 0).toFixed(1)}% / ${(b.baseDeclaration.tipoEfectivo || 0).toFixed(1)}%`,
                sim: `${(simDecl.tipoMarginal || 0).toFixed(1)}% / ${(simDecl.tipoEfectivo || 0).toFixed(1)}%`,
                diffHtml: renderDiff((simDecl.tipoEfectivo || 0) - (b.baseDeclaration.tipoEfectivo || 0), { invertGood: true, isPct: true })
            },
            {
                label: 'Resultado Renta estimado',
                cur: formatResultStr(b.baseDeclaration.resultado),
                sim: formatResultStr(simDecl.resultado),
                diffHtml: renderDiff(simDecl.resultado - b.baseDeclaration.resultado, { invertGood: true }),
                highlight: true
            }
        ];

        tbody.innerHTML = rows.map(r => `
            <tr class="${r.highlight ? 'bg-slate-50/90 dark:bg-slate-800/40 font-semibold' : ''}">
                <td class="py-2.5 px-4 text-slate-700 dark:text-slate-200">${this.escapeHtml(r.label)}</td>
                <td class="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">${this.escapeHtml(r.cur)}</td>
                <td class="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap">${this.escapeHtml(r.sim)}</td>
                <td class="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">${r.diffHtml}</td>
            </tr>
        `).join('');
    }

    async applySimulatorToDeclaracion() {
        const b = this._simBaseline;
        if (!b) return;
        const epsvExtraDelta = Math.max(0, parseFloat(document.getElementById('simEpsvExtraDelta')?.value) || 0);
        const viviendaExtraDelta = Math.max(0, parseFloat(document.getElementById('simViviendaExtraDelta')?.value) || 0);
        const simConjunta = document.getElementById('simTributacionSelect')?.value === 'conjunta';
        const modalidadChanged = simConjunta !== !!b.currentParams.tributacionConjunta;

        if (epsvExtraDelta <= 0 && viviendaExtraDelta <= 0 && !modalidadChanged) {
            this.showToast('No hay cambios de EPSV extra, vivienda o modalidad para aplicar a Declaración', 'info');
            return;
        }

        const existing = await this.taxEngine.getYearParams(this.db, b.year);
        const prevEpsvExtra = Number(existing.epsvExtraManual) || 0;
        const prevVivImp = Number(existing.personal?.viviendaHabitualImporte ?? b.baseExpensesData.viviendaHabitual) || 0;
        const prevVivOpt = existing.personal?.viviendaHabitualOption || 'No';

        const nextParams = {
            ...existing,
            tributacionConjunta: simConjunta,
            epsvExtraManual: Math.round((prevEpsvExtra + epsvExtraDelta) * 100) / 100,
            personal: {
                ...(existing.personal || {}),
                viviendaHabitualImporte: Math.round((prevVivImp + viviendaExtraDelta) * 100) / 100,
                viviendaHabitualOption: viviendaExtraDelta > 0 && (!prevVivOpt || prevVivOpt === 'No') ? 'General' : prevVivOpt
            }
        };

        await this.taxEngine.saveYearParams(this.db, b.year, nextParams);
        this.closeSimulatorModal();
        if (this.currentView === 'declaracion') {
            await this.loadDeclaracionView();
        }
        this.notifyDriveDataChanged();
        this.showToast(`Ajustes simulados aplicados a Declaración ${b.year}`, 'success');
    }
}

// Exportar la clase
window.FinanzasApp = FinanzasApp;

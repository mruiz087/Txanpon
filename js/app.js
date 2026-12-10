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
            this.expandedAccountIds = new Set();
            this._annualCellContext = null;
            this.returnToViewAfterMovement = null;
            this.activeCategoryTab = 'expenses';
            this.categorySearchQuery = '';
            this.recentTxFilter = 'all';
            this.recentTxSearchQuery = '';
            this._subRowCounter = 0;
            this._reassignContext = null;
            this._expenseCategoriesCache = [];
            this._incomeCategoriesCache = [];
            this.driveSync = typeof DriveSyncManager !== 'undefined' ? new DriveSyncManager() : null;
            
            // Estado de la aplicación
            this.state = {
                transactions: [],
                categories: [],
                accounts: [],
                settings: {}
            };
            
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
            // Cargar vista inicial
            this.showView('registro');
            console.log('Vista inicial cargada');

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
            this.state.settings = await this.db.getAll('settings');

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
                await this.demoManager.seedFictionalData(this);
                return;
            }

            // Actualizar selects de categorías y cuentas
            await this.updateCategorySelectors();
            await this.updateAccountSelectors();

            // Sync year selector with app year
            this.populateYearSelector();
            this.updateFeatureNavVisibility();
            window.mathInput?.setEnabled(this.isSettingTruthy('mathExpressionsEnabled'));

            const isDemo = await this.demoManager?.isDemoActive(this.db);
            this.demoManager?.updateBannerUI(isDemo);

            // Aplicar tema desde settings / localStorage
            const darkSetting = this.state.settings.find(s => s.key === 'darkMode')?.value;
            const preferDark = darkSetting === true || darkSetting === 'true' || localStorage.getItem('theme') === 'dark';
            if (window.ui) {
                window.ui.applyTheme(preferDark ? 'dark' : 'light');
            } else {
                document.documentElement.classList.toggle('dark', preferDark);
            }
        } catch (error) {
            console.error('Error cargando datos iniciales:', error);
        }
    }

    // Cargar configuración por defecto
    async loadDefaultSettings() {
        const defaultSettings = [
            { key: 'currency', value: 'EUR' },
            { key: 'dateFormat', value: 'DD/MM/YYYY' },
            { key: 'autoBackup', value: false },
            { key: 'encryptionPassword', value: '' },
            { key: 'darkMode', value: false },
            { key: 'showNominasTab', value: false },
            { key: 'showDeclaracionTab', value: false },
            { key: 'mathExpressionsEnabled', value: false },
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
        sheet.classList.remove('hidden');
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

        // Mobile "Más" bottom sheet
        document.getElementById('mobileMoreBtn')?.addEventListener('click', () => this.openMobileMoreSheet());
        document.getElementById('mobileMoreBackdrop')?.addEventListener('click', () => this.closeMobileMoreSheet());
        document.getElementById('mobileMoreCloseBtn')?.addEventListener('click', () => this.closeMobileMoreSheet());
        document.getElementById('mobileSyncBtn')?.addEventListener('click', () => {
            this.closeMobileMoreSheet();
            this.syncWithGoogleDrive();
        });
        document.getElementById('mobileSettingsBtn')?.addEventListener('click', () => {
            this.closeMobileMoreSheet();
            this.showSettingsModal();
        });

        // Tema rápido en sidebar y cabecera móvil
        document.getElementById('sidebarThemeBtn')?.addEventListener('click', () => this.toggleThemeFromUI());
        document.getElementById('headerThemeBtn')?.addEventListener('click', () => this.toggleThemeFromUI());

        // Selector de año
        document.getElementById('yearSelector')?.addEventListener('change', (e) => {
            this.currentYear = parseInt(e.target.value);
            this.refreshCurrentView();
        });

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
                    ? 'recent-filter-btn px-2.5 py-1 text-xs font-medium rounded-md bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'recent-filter-btn px-2.5 py-1 text-xs font-medium rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
            });
            this.loadRecentTransactions();
        });

        // Hint de transferencia (complemento conjunta)
        const refreshTransferHint = () => this.updateTransferHint();
        document.getElementById('movimientoImporte')?.addEventListener('input', refreshTransferHint);
        document.getElementById('movimientoCuentaOrigen')?.addEventListener('change', refreshTransferHint);
        document.getElementById('movimientoCuentaDestino')?.addEventListener('change', () => {
            this.updateTransferJointFundingVisibility();
            this.updateTransferHint();
        });
        document.getElementById('transferJointFunding')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-joint-funding]');
            if (!btn) return;
            const mode = btn.dataset.jointFunding;
            if (mode !== 'mine' && mode !== 'shared') return;
            this.transferJointFunding = mode;
            this.updateTransferJointFundingUI();
            this.updateTransferHint();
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
        document.getElementById('settingsBtnMobile')?.addEventListener('click', () => {
            this.showSettingsModal();
        });

        document.getElementById('closeSettings')?.addEventListener('click', () => {
            this.hideSettingsModal();
        });

        // Eventos del modal de Cuenta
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

        // Peaje Interbiak (Registro) — visible solo con Coche + Peajes
        document.getElementById('peajeOrigen')?.addEventListener('change', () => this.onPeajeRouteChange());
        document.getElementById('peajeDestino')?.addEventListener('change', () => this.onPeajeRouteChange());
        document.getElementById('peajeSwapBtn')?.addEventListener('click', () => this.swapPeajeRoute());
        document.getElementById('peajeFavBtn')?.addEventListener('click', () => this.togglePeajeFavorite());

        // Peajes en Configuración
        document.getElementById('tollImportBtn')?.addEventListener('click', () => {
            document.getElementById('tollTariffFile')?.click();
        });
        document.getElementById('tollTariffFile')?.addEventListener('change', (e) => this.handleTollImport(e));
        document.getElementById('tollClearBtn')?.addEventListener('click', () => this.clearTollTariffs());
        document.getElementById('tollTariffYear')?.addEventListener('change', () => this.updateTollSettingsUI());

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
            const isMoreView = viewName === 'categorias';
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

    changeStatsPeriod(delta) {
        this.statsDrillGroupId = null;
        if (this.statsMode === 'year') {
            this.currentYear += delta;
            this.populateYearSelector();
        } else {
            this.currentMonth += delta;
            if (this.currentMonth < 1) {
                this.currentMonth = 12;
                this.currentYear -= 1;
            } else if (this.currentMonth > 12) {
                this.currentMonth = 1;
                this.currentYear += 1;
            }
            this.populateYearSelector();
        }
        this.loadEstadisticasView();
    }

    updateStatsModeToggleUI() {
        document.querySelectorAll('.stats-mode-btn').forEach((btn) => {
            const active = btn.dataset.statsMode === this.statsMode;
            btn.classList.toggle('bg-primary', active);
            btn.classList.toggle('text-white', active);
            btn.classList.toggle('shadow-sm', active);
            btn.classList.toggle('text-slate-600', !active);
            btn.classList.toggle('dark:text-slate-300', !active);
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
            <button type="button" class="stats-drill-back inline-flex items-center gap-1.5 text-sm text-primary dark:text-blue-400 hover:underline">
                <i data-lucide="chevron-left" class="w-4 h-4"></i>
                Todas las categorías
            </button>
            <span class="text-sm text-gray-500 dark:text-gray-400 mx-1">/</span>
            <span class="text-sm font-medium dark:text-gray-200">${this.escapeHtml(drillGroup.name)}</span>`;
        nav.querySelector('.stats-drill-back')?.addEventListener('click', () => this.setStatsDrillGroup(null));
    }

    renderStatsCatsList(listEl, slices, totalExpenses, { drillableLevel }) {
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
            const btnClass = canDrill
                ? 'w-full flex justify-between items-center text-sm py-2 border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-2 -mx-2 cursor-pointer text-left transition-colors'
                : 'flex justify-between items-center text-sm py-2 border-b border-slate-100 dark:border-slate-800';
            const inner = `
                <span class="flex items-center gap-2 min-w-0">
                    <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${g.color}"></span>
                    <span class="truncate text-slate-800 dark:text-slate-200">${this.escapeHtml(g.name)}</span>
                </span>
                <span class="flex items-center gap-2 flex-shrink-0">
                    <span class="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">${this.formatCurrency(g.amount)} <span class="text-xs text-slate-500 dark:text-slate-400">${pct}%</span></span>
                    ${chevron}
                </span>`;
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

    async renderStatsMonth() {
        const year = this.currentYear;
        const month = this.currentMonth;
        const start = new Date(year, month - 1, 1);
        const end = new Date(year, month, 0, 23, 59, 59);
        const transactions = await this.db.getTransactionsByDateRange(start, end);
        const hierarchy = await this.categoriesManager.getExpenseHierarchy(this.db);

        let income = 0;
        let expenses = 0;
        transactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer) return;
            const amount = this.getUserShareAmount(t);
            if (t.type === 'income') income += amount;
            else if (t.type === 'expense') expenses += amount;
        });

        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = this.formatCurrency(val);
        };
        set('statsIngresos', income);
        set('statsGastos', expenses);
        set('statsBalance', income - expenses);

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
            hint.classList.toggle('hidden', !!drillGroup);
        }

        this.renderStatsCatsList(
            document.getElementById('statsMonthCatsList'),
            slices,
            total || expenses,
            { drillableLevel }
        );

        const canvas = document.getElementById('statsMonthCatsChart');
        if (!canvas || typeof Chart === 'undefined') return;
        if (this._statsMonthCatsChart) {
            this._statsMonthCatsChart.destroy();
            this._statsMonthCatsChart = null;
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
        const transactions = await this.db.getTransactionsByDateRange(start, end);
        const hierarchy = await this.categoriesManager.getExpenseHierarchy(this.db);
        const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        const incomeByMonth = Array(12).fill(0);
        const expenseByMonth = Array(12).fill(0);
        let income = 0;
        let expenses = 0;

        transactions.forEach((t) => {
            if (t.isClosingAdjustment || t.isTransfer) return;
            const amount = this.getUserShareAmount(t);
            const mi = this.getLocalMonthIndex(t.date);
            if (t.type === 'income') {
                income += amount;
                incomeByMonth[mi] += amount;
            } else if (t.type === 'expense') {
                expenses += amount;
                expenseByMonth[mi] += amount;
            }
        });

        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = this.formatCurrency(val);
        };
        set('statsIngresos', income);
        set('statsGastos', expenses);
        set('statsBalance', income - expenses);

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
                            borderRadius: 4
                        },
                        {
                            label: 'Gastos',
                            data: expenseByMonth.map((v) => Math.round(v * 100) / 100),
                            backgroundColor: 'rgba(239, 68, 68, 0.75)',
                            borderRadius: 4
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
        if (hint) hint.classList.toggle('hidden', !!drillGroup);

        this.renderStatsCatsList(
            document.getElementById('statsYearCatsList'),
            slices,
            total || expenses,
            { drillableLevel }
        );

        const topCanvas = document.getElementById('statsYearTopChart');
        if (topCanvas && typeof Chart !== 'undefined') {
            if (this._statsYearTopChart) {
                this._statsYearTopChart.destroy();
                this._statsYearTopChart = null;
            }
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
    }

    // —— Peajes Interbiak ——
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
        const has = this.tollsManager?.hasTariffs(year);
        const hint = document.getElementById('peajeNoTariffsHint');
        hint?.classList.toggle('hidden', !!has);

        const stations = has ? this.tollsManager.getStations(year) : [];
        const fillSelect = (id) => {
            const el = document.getElementById(id);
            if (!el) return;
            const cur = el.value;
            el.innerHTML = `<option value="">${id === 'peajeOrigen' ? 'Origen...' : 'Destino...'}</option>`
                + stations.map((s) => `<option value="${this.escapeHtml(s)}" ${s === cur ? 'selected' : ''}>${this.escapeHtml(s)}</option>`).join('');
            el.disabled = !has;
        };
        fillSelect('peajeOrigen');
        fillSelect('peajeDestino');
        this.renderPeajeFavorites(year);
        this.onPeajeRouteChange();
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
            return `<button type="button" class="peaje-fav-chip text-xs px-2 py-1 rounded-full border border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-800 text-amber-900 dark:text-amber-100" data-from="${this.escapeHtml(f.from)}" data-to="${this.escapeHtml(f.to)}">${this.escapeHtml(f.from)} → ${this.escapeHtml(f.to)}${priceLabel}</button>`;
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
        const priceHint = document.getElementById('peajePriceHint');
        const descEl = document.getElementById('movimientoDescripcionGasto');
        const amountEl = document.getElementById('movimientoImporte');

        if (from && to && from !== to) {
            if (descEl) descEl.value = `Peaje ${from} → ${to}`;
            const price = this.tollsManager?.getPrice(year, from, to);
            if (price != null && amountEl) {
                amountEl.value = price.toFixed(2);
                if (priceHint) {
                    priceHint.textContent = price === 0
                        ? `Sin peaje (0,00 €) en ${year}`
                        : `Tarifa ligeros ${year}: ${price.toFixed(2)} €`;
                }
            } else if (priceHint) {
                priceHint.textContent = this.tollsManager?.hasTariffs(year)
                    ? 'Sin tarifa para este trayecto — indica importe'
                    : 'Sin tarifas importadas — indica importe';
            }
        } else if (priceHint) {
            priceHint.textContent = '';
        }

        const favBtn = document.getElementById('peajeFavBtn');
        if (favBtn && this.tollsManager && from && to) {
            const isFav = this.tollsManager.isFavorite(from, to);
            favBtn.innerHTML = `<i data-lucide="star" class="w-3.5 h-3.5 inline"></i> ${isFav ? 'Quitar favorito' : 'Favorito'}`;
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

    updateTollSettingsUI() {
        const yearInput = document.getElementById('tollTariffYear');
        const status = document.getElementById('tollTariffStatus');
        if (!yearInput) return;
        if (!yearInput.value) yearInput.value = String(this.currentYear);
        const year = parseInt(yearInput.value, 10) || this.currentYear;
        const link = document.getElementById('tollPdfHelpLink');
        if (link) {
            link.href = `https://interbiak.bizkaia.eus/fitxategiak/Dokumentuak/Tarifas/Bidesariak%20AP8-AP1%2001-01-${year}.pdf`;
        }
        if (!status || !this.tollsManager) return;
        if (this.tollsManager.hasTariffs(year)) {
            const n = this.tollsManager.countRoutes(year);
            const data = this.tollsManager.getYearData(year);
            status.textContent = `${year}: ${n} trayectos · ${data?.stations?.length || 0} estaciones (${data?.source || 'import'})`;
            status.className = 'text-xs text-emerald-600 dark:text-emerald-400';
        } else {
            status.textContent = `${year}: sin tarifas importadas`;
            status.className = 'text-xs text-gray-600 dark:text-gray-400';
        }
    }

    async handleTollImport(e) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !this.tollsManager) return;
        const year = parseInt(document.getElementById('tollTariffYear')?.value, 10) || this.currentYear;
        try {
            this.showToast('Importando tarifas…', 'info');
            const result = await this.tollsManager.importFile(this.db, file, year);
            if (result.multi) {
                this.showToast(`Tarifas importadas: años ${result.years.join(', ')}`, 'success');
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
            title: 'Borrar tarifas',
            message: `¿Eliminar las tarifas de peaje del año ${year}?`,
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
            btn.className = 'mes-scope-btn px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap ' + (
                active
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
                    : btn.disabled
                        ? 'text-slate-400 dark:text-slate-500 opacity-40 cursor-not-allowed'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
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

        const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-xs'];
        const inactiveCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100'];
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
            this.currentYear = y;
            this.populateYearSelector();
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
                ? `<button type="button" class="nominas-clear-override-btn px-1.5 py-0.5 text-[11px] font-medium rounded-md text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-900/70" data-clear-month="${month}" data-clear-group="${group}" data-clear-key="${key}" title="Restaurar valor automático">↺</button>`
                : '';

            return `
            <div class="${fOpts.full ? 'sm:col-span-2' : ''}">
                <div class="flex items-center justify-between gap-1 mb-1">
                    <label class="block text-xs font-medium text-gray-500 dark:text-gray-400" for="nf_${group}_${key}">${label}${isOverridden ? ' <span class="text-amber-600">(propio)</span>' : ''}</label>
                    ${clearBtn}
                </div>
                <input type="number" step="any" id="nf_${group}_${key}" class="nominas-field w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 rounded-lg tabular-nums ${ringClass} ${fOpts.highlight ? 'text-lg font-semibold' : ''}"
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
            ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">Guardada ✓</span>'
            : (data.isInherited
                ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">Previsión · propuesta de ${monthNames[rec._inheritedFrom.month]}</span>`
                : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">Previsión sin guardar</span>');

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
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-amber-200/70 dark:border-amber-800/40">
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-2.5 py-1.5">
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">Total devengado</p>
                    <p class="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">${fmtVal(res.totalDevengado)}</p>
                </div>
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-2.5 py-1.5">
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">Base SS</p>
                    <p class="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">${fmtVal(res.totalBaseSS)}</p>
                </div>
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-2.5 py-1.5">
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">Base IRPF</p>
                    <p class="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">${fmtVal(res.baseIRPF)}</p>
                </div>
                <div class="bg-white/80 dark:bg-slate-900/60 rounded-lg px-2.5 py-1.5">
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">Total deducciones</p>
                    <p class="text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">${fmtVal(res.totalDeducciones)}</p>
                </div>
            </div>`;

        wrap.innerHTML = `
            <div class="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 p-3.5 space-y-2.5">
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
                    <summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 px-3.5 py-2.5 select-none flex items-center justify-between gap-2">
                        <span>1 · Salario base y retención</span>
                        <span class="text-[11px] font-normal normal-case text-slate-500 dark:text-slate-400">${fmtVal(inp.sueldoBrutoAnual)}/año · ${Number(inp.irpfPct) || 0}% IRPF${inp.isExtra ? ' · Con extra' : ''}</span>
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
                    <summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 px-3.5 py-2.5 select-none flex items-center justify-between gap-2">
                        <span>2 · Complementos y variaciones del mes</span>
                        <span class="text-[11px] font-normal normal-case text-slate-500 dark:text-slate-400">${fmtVal((Number(inp.teletrabajo) || 0) + (Number(inp.upGourmet) || 0) + (Number(inp.atrasos) || 0) + (Number(inp.plusNoCotizable) || 0))}</span>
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
                    <summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 px-3.5 py-2.5 select-none flex items-center justify-between gap-2">
                        <span>3 · Dietas y kilometraje</span>
                        <span class="text-[11px] font-normal normal-case text-slate-500 dark:text-slate-400">${(dietasGravadasTotal + dietasExentasTotal + kmGravado + kmExento) > 0 ? `Gravado: ${fmtVal(dietasGravadasTotal + kmGravado)} · Exento: ${fmtVal(dietasExentasTotal + kmExento)}` : '0,00 €'}</span>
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
                        <button type="button" id="nominasRecalcBreakdownBtn" class="px-3.5 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 whitespace-nowrap">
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
                return `<td class="w-[66px] min-w-[62px] max-w-[70px] px-1 py-1 text-right font-mono tabular-nums text-[11px] whitespace-nowrap ${cellGridCls} ${activeColTint} ${tone}">${text}</td>`;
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
                ? `<button type="button" class="nominas-sheet-clear-ov shrink-0 text-[10px] leading-none px-0.5 py-0.5 text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100" data-month="${m}" data-group="${group}" data-key="${row.key}" title="Restaurar fórmula automática">↺</button>`
                : '';

            const defaultAttr = defVal != null ? ` data-default="${this.escapeHtml(String(defVal))}"` : '';

            return `
                <td class="w-[66px] min-w-[62px] max-w-[70px] p-0 ${cellGridCls} ${tdBg}">
                    <div class="flex items-center">
                        <input type="number" step="any"
                            class="nominas-sheet-cell w-full bg-transparent px-1 py-1 text-right text-[11px] font-mono tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:ring-1 focus:ring-inset transition-colors ${inputTone}"
                            data-month="${m}" data-group="${group}" data-key="${row.key}"${row.nullable ? ' data-nullable="true"' : ''}${defaultAttr}
                            value="${fmtInputVal(val)}">
                        ${clearAction}
                    </div>
                </td>`;
        };

        const renderRowTotal = (row) => {
            const totalTdCls = 'sticky right-0 z-10 w-[90px] min-w-[86px] max-w-[94px] px-2 py-1 text-right font-mono tabular-nums text-[11px] border-b border-l border-slate-200 dark:border-slate-700 whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.08)]';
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
                <tr class="bg-slate-100/95 dark:bg-slate-800/95">
                    <td colspan="14" class="px-2.5 py-1.5 border-y border-slate-200 dark:border-slate-700">
                        <div class="sticky left-2.5 w-fit flex items-center gap-1.5">
                            <button type="button" ${sec.collapsible ? 'id="nominasSheetParamsInlineBtn"' : ''}
                                class="nominas-sheet-sec-toggle inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:text-primary dark:hover:text-blue-400 transition-colors"
                                data-sec-id="${sec.id}">
                                <span class="inline-block w-2.5 text-slate-400 text-[10px]">${isCollapsed ? '▸' : '▾'}</span>
                                <span>${this.escapeHtml(sec.title)}</span>
                                <span class="text-[10px] font-normal text-slate-500 dark:text-slate-400">· ${this.escapeHtml(sec.hint)}</span>
                            </button>
                        </div>
                    </td>
                </tr>`;
            if (isCollapsed) return sectionHeader;
            const rowsHtml = sec.rows.map((row) => {
                const labelTone = (row.isNet || row.isTotal) ? 'font-semibold text-slate-900 dark:text-white' : 'font-medium text-slate-700 dark:text-slate-200';
                const stickyBg = row.isNet
                    ? 'bg-emerald-50 dark:bg-emerald-950'
                    : (row.isTotal ? 'bg-slate-100 dark:bg-slate-800' : 'bg-white dark:bg-slate-900');
                return `
                <tr class="${row.rowClass || 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors'}" title="${this.escapeHtml(row.rowTitle || row.label)}">
                    <td class="sticky left-0 z-10 w-[170px] min-w-[160px] max-w-[175px] px-2.5 py-1 text-[11px] ${labelTone} ${stickyBg} border-b border-r border-slate-200 dark:border-slate-700 whitespace-nowrap shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)] truncate" title="${this.escapeHtml(row.label)}">${this.escapeHtml(row.label)}</td>
                    ${shortMonths.map((_, idx) => renderRowCell(row, idx + 1)).join('')}
                    ${renderRowTotal(row)}
                </tr>`;
            }).join('');
            return sectionHeader + rowsHtml;
        }).join('');

        const actionsRowHtml = `
            <tr class="bg-slate-50/90 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-700">
                <td class="sticky left-0 z-10 w-[170px] min-w-[160px] max-w-[175px] px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)]">Acciones mes</td>
                ${shortMonths.map((_, idx) => {
                    const m = idx + 1;
                    const rec = this.nominasCache[m];
                    const linkedTx = rec?.linkedTransactionId && (this.state.transactions || []).some((t) => t.id === rec.linkedTransactionId);
                    return `
                    <td class="w-[66px] min-w-[62px] max-w-[70px] px-0.5 py-1 text-center border-r border-slate-200/70 dark:border-slate-800/80">
                        <div class="inline-flex items-center justify-center gap-0.5">
                            <button type="button" class="nominas-sheet-calc-btn px-1.5 py-0.5 text-[10px] font-medium rounded bg-primary text-white hover:bg-blue-700 transition-colors" data-month="${m}" title="Recalcular ${shortMonths[idx]}">Calc</button>
                            <button type="button" class="nominas-sheet-income-btn px-1 py-0.5 text-[10px] font-medium rounded border transition-colors ${linkedTx ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'}" data-month="${m}" title="${linkedTx ? 'Actualizar ingreso vinculado' : 'Añadir como ingreso'}">${linkedTx ? '✓' : '+'}</button>
                            <button type="button" class="nominas-sheet-reset-btn px-1 py-0.5 text-[10px] rounded border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30" data-month="${m}" title="Resetear mes">↺</button>
                        </div>
                    </td>`;
                }).join('')}
                <td class="sticky right-0 z-10 w-[90px] min-w-[86px] max-w-[94px] px-2 py-1.5 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700 shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.08)]"></td>
            </tr>`;

        const anyCollapsed = ['cuantias', 'devengos', 'datos', 'deducciones', 'neto'].some((k) => this.nominasSheetCollapsed[k]) || !this.nominasSheetShowParams;

        wrap.innerHTML = `
            <div class="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 bg-white dark:bg-slate-900">
                <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:divide-x sm:divide-slate-200 dark:sm:divide-slate-800">
                    <div class="sm:pr-3">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400 block">Neto anual (12m)</span>
                        <span class="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">${fmtEur(annualNeto)}</span>
                    </div>
                    <div class="sm:px-3">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400 block">Total devengado</span>
                        <span class="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">${fmtEur(annualDevengado)}</span>
                    </div>
                    <div class="sm:px-3">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400 block">Base IRPF anual</span>
                        <span class="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">${fmtEur(annualBaseIRPF)}</span>
                    </div>
                    <div class="sm:px-3">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400 block">IRPF retenido</span>
                        <span class="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">${fmtEur(annualIRPF)}</span>
                    </div>
                    <div class="sm:pl-3">
                        <span class="text-[11px] text-slate-500 dark:text-slate-400 block">Total deducciones</span>
                        <span class="text-xs font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400">${fmtEur(annualDed)}</span>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-xs">
                    <span class="text-slate-500 dark:text-slate-400 whitespace-nowrap text-[11px]">Guardados: <strong class="text-slate-800 dark:text-slate-200">${savedMonthsCount}/12</strong></span>
                    <button type="button" id="nominasSheetToggleParamsBtn" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0 transition-colors">
                        ${this.nominasSheetShowParams ? 'Ocultar tarifas y %' : 'Mostrar tarifas y %'}
                    </button>
                    <button type="button" id="nominasSheetExpandAllBtn" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0 transition-colors">
                        ${anyCollapsed ? 'Expandir todo' : 'Colapsar todo'}
                    </button>
                </div>
            </div>
            <div id="nominasSheetScroll" class="overflow-x-auto max-h-[75vh] overflow-y-auto">
                <table class="w-full border-collapse text-left">
                    <thead class="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                            <th class="sticky left-0 z-30 w-[170px] min-w-[160px] max-w-[175px] px-2.5 py-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)] truncate">
                                Concepto · ${this.currentYear}
                            </th>
                            ${shortMonths.map((name, idx) => {
                                const m = idx + 1;
                                const isSel = m === this.nominasMonth;
                                const isCalc = Boolean(this.nominasCache[m]?.calculatedAt);
                                return `
                                <th class="w-[66px] min-w-[62px] max-w-[70px] px-0.5 py-1.5 text-center border-r border-slate-200/70 dark:border-slate-800 ${isSel ? 'bg-blue-50/80 dark:bg-blue-950/40' : ''}">
                                    <button type="button" class="nominas-sheet-month-hdr hover:underline inline-flex flex-col items-center leading-tight w-full" data-month="${m}" title="Abrir ${name} en vista mensual">
                                        <span class="text-xs font-semibold ${isSel ? 'text-primary dark:text-blue-400' : 'text-slate-800 dark:text-slate-100'}">${name}</span>
                                        <span class="text-[10px] font-medium ${isCalc ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}">${isCalc ? 'Guardado' : 'Prev.'}</span>
                                    </button>
                                </th>`;
                            }).join('')}
                            <th class="sticky right-0 z-30 w-[90px] min-w-[86px] max-w-[94px] px-2 py-2 text-right text-[11px] font-bold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700 shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.08)]">
                                Total anual
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        ${bodyHtml}
                        ${actionsRowHtml}
                    </tbody>
                </table>
            </div>
        `;

        const scrollEl = document.getElementById('nominasSheetScroll');
        if (scrollEl && prevScroll) scrollEl.scrollLeft = prevScroll;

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
            await this.calculateAndDisplayTaxDeclaration();

        } catch (error) {
            console.error('Error cargando vista declaración:', error);
            this.showToast('Error al cargar la declaración fiscal', 'error');
        }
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
                ? 'renta-adjust-tab-btn px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs whitespace-nowrap'
                : 'renta-adjust-tab-btn px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap';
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

        let html = '';
        displayCategories.forEach(category => {
            const isCustom = !!category.custom;
            const usageCount = this.getCategoryUsageCount(category.id);
            const subs = category.subcategories || [];

            html += `
                <div class="bg-slate-50/70 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                    <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background-color: ${category.color}1f">
                                <i data-lucide="${category.icon}" class="w-5 h-5" style="color: ${category.color}"></i>
                            </div>
                            <div class="min-w-0">
                                <h4 class="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">${this.escapeHtml(category.name)}</h4>
                                <p class="text-xs text-slate-500 dark:text-slate-400">
                                    ${isCustom ? 'Personalizada' : 'Sistema'} · ${usageCount} ${usageCount === 1 ? 'mov.' : 'movs.'}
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
                        <div class="border-t border-slate-200/80 dark:border-slate-800 pt-3">
                            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">Partidas (${subs.length})</p>
                            ${subs.length ? `
                                <div class="flex flex-wrap gap-1.5">
                                    ${subs.map(sub => `<span class="text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-lg">${this.escapeHtml(sub.name)}</span>`).join('')}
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

        const activeTabCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-xs'];
        const inactiveTabCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-100'];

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

            if (isExpense && category.subcategories?.length) {
                category.subcategories.forEach(sub => {
                    const usageCount = this.getSubcategoryUsageCount(category.id, sub.id);
                    this.addSubcategoryField(sub, usageCount);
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

    // Actualizar selectores de cuentas
    async updateAccountSelectors() {
        try {
            const balances = await this.accountsManager.calculateCurrentBalances(this.db);
            const accounts = await this.accountsManager.getAccounts(this.db);
            const coherenceEnabled = await this.accountsManager.isAccountCoherenceEnabled(this.db);

            const hintText = coherenceEnabled ? 'Seleccionar cuenta...' : 'Sin cuenta específica (opcional)...';
            const defaultOption = `<option value="">${hintText}</option>`;
            const optionsHtml = defaultOption +
                accounts.map(acc => {
                    const bal = balances[acc.id]?.currentBalance ?? acc.initialBalance;
                    const joint = acc.isJoint ? ' (conjunta)' : '';
                    return `<option value="${acc.id}">${acc.name}${joint} (${this.formatCurrency(bal)})</option>`;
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
                if (currentVal && (currentVal === '' || accounts.some(a => String(a.id) === String(currentVal)))) {
                    select.value = currentVal;
                } else {
                    const preferred = this.lastUsedAccountId && accounts.some(a => String(a.id) === String(this.lastUsedAccountId))
                        ? this.lastUsedAccountId
                        : (coherenceEnabled ? (accounts[0]?.id || '') : '');
                    if (preferred != null) select.value = preferred;
                }
                this.syncGastoParejaWithAccount();
            }

            const origen = document.getElementById('movimientoCuentaOrigen');
            const destino = document.getElementById('movimientoCuentaDestino');
            if (origen) {
                origen.innerHTML = optionsHtml.replace(hintText, 'Origen...');
                if (this.lastUsedAccountId) origen.value = this.lastUsedAccountId;
                else if (accounts[0]) origen.value = accounts[0].id;
            }
            if (destino) {
                destino.innerHTML = optionsHtml.replace(hintText, 'Destino...');
                const joint = accounts.find(a => a.isJoint);
                const fallback = accounts.find(a => String(a.id) !== String(origen?.value)) || accounts[1] || accounts[0];
                destino.value = joint && String(joint.id) !== String(origen?.value)
                    ? joint.id
                    : (fallback?.id ?? '');
            }

            this.updateTransferHint();
        } catch (error) {
            console.error('Error actualizando selector de cuentas:', error);
        }
    }

    syncGastoParejaWithAccount() {
        if (this.editingTransactionId != null) return;
        const select = document.getElementById('movimientoCuenta');
        const accountId = select?.value;
        const account = accountId ? this.state.accounts.find(a => String(a.id) === String(accountId)) : null;
        const gastoPareja = document.getElementById('movimientoGastoPareja');
        const wrap = document.getElementById('movimientoParejaPctWrap');
        const pctInput = document.getElementById('movimientoParejaPct');
        if (account?.isJoint) {
            if (gastoPareja) gastoPareja.checked = true;
            if (wrap) wrap.classList.remove('hidden');
            if (pctInput) {
                pctInput.value = account.ownershipPercent || this.getPartnerSharePercent();
            }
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

            if (formData.type === 'expense') {
                formData.subcategories = this.getSubcategoriesFromForm();
            }

            const errors = this.categoriesManager.validateCategoryData(formData);
            if (errors.length > 0) {
                this.showToast(errors.join(', '), 'error');
                return;
            }

            if (editId) {
                document.getElementById('categoryType').disabled = false;
                await this.categoriesManager.updateCategory(this.db, editId, formData);
                this.showToast('Categoría actualizada correctamente', 'success');
            } else {
                await this.categoriesManager.addCustomCategory(this.db, formData);
                this.showToast('Categoría creada correctamente', 'success');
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

            const month = new Date(transaction.date).toLocaleDateString('es-ES', { year: 'numeric', month: 'short' });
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
                const date = new Date(t.date).toLocaleDateString('es-ES');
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

    // Añadir campo de subcategoría
    addSubcategoryField(subcategory = null, usageCount = 0) {
        const container = document.getElementById('subcategoriesContainer');
        if (!container) return;
        const subcategoryId = subcategory ? subcategory.id : `new_${Date.now()}_${++this._subRowCounter}`;

        const row = document.createElement('div');
        row.className = 'flex items-center gap-2';
        row.dataset.subcategoryId = subcategoryId;

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'flex-1 px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500';
        input.placeholder = 'Nombre de partida';
        input.value = subcategory ? subcategory.name : '';

        row.appendChild(input);

        if (usageCount > 0) {
            const countBadge = document.createElement('span');
            countBadge.className = 'text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0 px-1.5';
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

    // Obtener subcategorías del formulario (conserva IDs existentes y evita colisiones)
    getSubcategoriesFromForm() {
        const container = document.getElementById('subcategoriesContainer');
        const rows = container.querySelectorAll('[data-subcategory-id]');
        const subcategories = [];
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
        });

        return subcategories;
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
        const desc = document.getElementById('movimientoDescripcion');
        const descGasto = document.getElementById('movimientoDescripcionGasto');
        const cat = document.getElementById('movimientoCategoria');
        const sub = document.getElementById('movimientoSubcategoria');
        const catSearch = document.getElementById('registroCatSearch');
        const recur = document.getElementById('movimientoRecurrente');
        const freq = document.getElementById('movimientoFrecuencia');
        const count = document.getElementById('movimientoRecurrencias');

        if (amount) amount.value = '';
        if (obs) obs.value = '';
        if (desc) desc.value = '';
        if (descGasto) descGasto.value = '';
        if (cat) cat.value = '';
        if (sub) sub.innerHTML = '<option value="">Seleccionar...</option>';
        if (catSearch) catSearch.value = '';
        if (recur) recur.checked = false;
        if (freq) freq.value = 'monthly';
        if (count) count.value = '12';
        this.toggleRecurrenceFields();

        const gastoPareja = document.getElementById('movimientoGastoPareja');
        const parejaPct = document.getElementById('movimientoParejaPct');
        const parejaWrap = document.getElementById('movimientoParejaPctWrap');
        if (gastoPareja) gastoPareja.checked = false;
        if (parejaPct) parejaPct.value = this.getPartnerSharePercent();
        if (parejaWrap) parejaWrap.classList.add('hidden');

        const today = new Date().toISOString().split('T')[0];
        const fecha = document.getElementById('movimientoFecha');
        if (fecha) fecha.value = today;

        const radio = document.querySelector(`input[name="tipoMovimiento"][value="${keepTipo}"]`);
        if (radio) {
            radio.checked = true;
            this.toggleMovementFields(keepTipo);
        }

        this.renderRegistroGroupPicker();
        this.renderRegistroPartidaPicker();
        this.renderRegistroIncomePicker();
        this.updateAccountSelectors();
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
        const d = new Date(dateStr + 'T12:00:00');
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
        return d.toISOString().split('T')[0];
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
    toggleMovementFields(type) {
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

        const activeSegCls = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-xs'];
        const inactiveSegCls = ['text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-slate-200'];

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
            submitBtn.className = 'w-full bg-red-600 text-white py-3 px-4 rounded-xl hover:bg-red-700 transition-colors text-base font-semibold whitespace-nowrap';
            submitBtn.textContent = editing ? 'Guardar cambios' : 'Añadir Gasto';
            this.syncPeajePanelVisibility();
        } else if (type === 'ingreso') {
            submitBtn.className = 'w-full bg-emerald-600 text-white py-3 px-4 rounded-xl hover:bg-emerald-700 transition-colors text-base font-semibold whitespace-nowrap';
            submitBtn.textContent = editing ? 'Guardar cambios' : 'Añadir Ingreso';
        } else {
            submitBtn.className = 'w-full bg-blue-600 text-white py-3 px-4 rounded-xl hover:bg-blue-700 transition-colors text-base font-semibold whitespace-nowrap';
            submitBtn.textContent = editing ? 'Guardar cambios' : 'Transferir';
            this.updateTransferHint();
        }

        this.syncRegistroPickerSelection();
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
            btn.classList.toggle('bg-primary', active);
            btn.classList.toggle('text-white', active);
            btn.classList.toggle('shadow-sm', active);
            btn.classList.toggle('text-gray-600', !active);
            btn.classList.toggle('dark:text-gray-300', !active);
            btn.classList.toggle('hover:bg-gray-100', !active);
            btn.classList.toggle('dark:hover:bg-gray-700', !active);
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

                const gastoParejaCheckbox = document.getElementById('movimientoGastoPareja');
                const isShared = !!gastoParejaCheckbox?.checked;
                const partnerPctInput = document.getElementById('movimientoParejaPct');
                const partnerSharePercent = isShared
                    ? (parseFloat(partnerPctInput?.value) || this.getPartnerSharePercent())
                    : null;

                const accountOwnerPct = accountId != null
                    ? this.getOwnershipPercentForAccountId(accountId)
                    : (isShared ? partnerSharePercent : 100);

                base = {
                    type: 'expense',
                    amount,
                    date,
                    category,
                    subcategory,
                    accountId,
                    description: document.getElementById('movimientoDescripcionGasto')?.value
                        || document.getElementById('movimientoObservaciones')?.value
                        || '',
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
                base = {
                    type: 'income',
                    amount,
                    date,
                    category,
                    accountId,
                    description: document.getElementById('movimientoDescripcion').value,
                    observations: document.getElementById('movimientoObservaciones').value,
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
        recurrenceIndex = 0
    }) {
        const fromAcc = await this.accountsManager.getAccount(this.db, fromId)
            || this.state.accounts.find(a => String(a.id) === String(fromId));
        const toAcc = await this.accountsManager.getAccount(this.db, toId)
            || this.state.accounts.find(a => String(a.id) === String(toId));
        const calc = this.computeTransferAmounts(fromAcc, toAcc, userAmount);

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
        document.getElementById('movimientoCuenta').value = transaction.accountId || '';
        document.getElementById('movimientoObservaciones').value = transaction.description || transaction.observations || '';
        document.getElementById('movimientoRecurrente').checked = !!transaction.recurring;
        this.toggleRecurrenceFields();
        const freq = document.getElementById('movimientoFrecuencia');
        const count = document.getElementById('movimientoRecurrencias');
        if (freq) freq.value = transaction.recurrenceFrequency || 'monthly';
        if (count) count.value = String(transaction.recurrenceCount || 12);

        if (isIncome) {
            document.getElementById('movimientoTipoIngreso').value = transaction.category || '';
            document.getElementById('movimientoDescripcion').value = transaction.description || '';
            this.renderRegistroIncomePicker();
        } else {
            document.getElementById('movimientoCategoria').value = transaction.category || '';
            await this.updateSubcategorySelector('movimientoSubcategoria', transaction.category, 'expense');
            document.getElementById('movimientoSubcategoria').value = transaction.subcategory || '';
            const descGasto = document.getElementById('movimientoDescripcionGasto');
            if (descGasto) descGasto.value = transaction.description || '';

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

        this.syncRegistroPickerSelection();
        this.showToast('Editando movimiento', 'info');
        document.getElementById('movimientoImporte')?.focus();
    }

    async duplicateTransaction(id) {
        const transaction = this.state.transactions.find(t => t.id === id);
        if (!transaction) {
            this.showToast('Movimiento no encontrado', 'error');
            return;
        }

        await this.showView('registro');
        this.editingTransactionId = null;
        await this.updateCategorySelectors();
        await this.updateAccountSelectors();

        const today = new Date().toISOString().split('T')[0];

        if (transaction.isTransfer) {
            const radio = document.querySelector('input[name="tipoMovimiento"][value="transferencia"]');
            if (radio) {
                radio.checked = true;
                this.toggleMovementFields('transferencia');
            }
            document.getElementById('movimientoImporte').value = transaction.userAmount ?? transaction.amount;
            document.getElementById('movimientoFecha').value = today;
            const origen = document.getElementById('movimientoCuentaOrigen');
            const destino = document.getElementById('movimientoCuentaDestino');
            if (origen) origen.value = transaction.fromAccountId ?? (transaction.transferRole === 'out' ? transaction.accountId : '');
            if (destino) destino.value = transaction.toAccountId ?? (transaction.transferRole === 'in' ? transaction.accountId : '');
            document.getElementById('movimientoObservaciones').value = transaction.description || '';
            document.getElementById('movimientoRecurrente').checked = false;
            this.toggleRecurrenceFields();
            this.transferJointFunding = (transaction.transferMode === 'to_joint' || transaction.jointFunding === 'shared')
                ? 'shared'
                : 'mine';
            this.updateTransferJointFundingVisibility();
            this.updateTransferHint();
            this.showToast('Transferencia cargada para duplicar', 'info');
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
        document.getElementById('movimientoFecha').value = today;
        document.getElementById('movimientoCuenta').value = transaction.accountId || '';
        document.getElementById('movimientoObservaciones').value = transaction.observations || '';
        document.getElementById('movimientoRecurrente').checked = false;
        this.toggleRecurrenceFields();

        if (isIncome) {
            document.getElementById('movimientoTipoIngreso').value = transaction.category || '';
            document.getElementById('movimientoDescripcion').value = transaction.description || '';
            this.renderRegistroIncomePicker();
        } else {
            document.getElementById('movimientoCategoria').value = transaction.category || '';
            await this.updateSubcategorySelector('movimientoSubcategoria', transaction.category, 'expense');
            document.getElementById('movimientoSubcategoria').value = transaction.subcategory || '';
            const descGasto = document.getElementById('movimientoDescripcionGasto');
            if (descGasto) descGasto.value = transaction.description || '';
            this.renderRegistroGroupPicker();
            this.renderRegistroPartidaPicker();
            this.syncPeajePanelVisibility();
        }

        this.syncRegistroPickerSelection();
        this.showToast('Movimiento cargado con fecha de hoy', 'info');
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
                    class="registro-partida-btn px-2.5 py-2 rounded-xl border text-left text-xs truncate transition-all ${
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
            html += `<tr class="font-semibold text-slate-900 dark:text-slate-100 bg-slate-100/95 dark:bg-slate-800/85 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors annual-group-row cursor-pointer" data-group-id="${group.id}">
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
                html += `<tr class="${rowBg} hover:bg-blue-50/60 dark:hover:bg-slate-800/70 transition-colors annual-line-row ${hiddenClass}" data-group-id="${group.id}">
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
        html += `<tr class="bg-emerald-50/90 dark:bg-emerald-950/50 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 text-emerald-950 dark:text-emerald-100 font-semibold transition-colors annual-group-row cursor-pointer" data-group-id="${incomeGroupId}">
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
            html += `<tr class="${rowBg} hover:bg-emerald-50/80 dark:hover:bg-slate-800/70 transition-colors annual-line-row ${hiddenClass}" data-group-id="${incomeGroupId}">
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
        if (pick) pick.classList.add('hidden');
        if (noteEdit) noteEdit.classList.add('hidden');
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
            cellType: isIncome ? 'income' : 'expense'
        };

        const modal = document.getElementById('annualCellModal');
        const titleEl = document.getElementById('annualCellTitle');
        const listEl = document.getElementById('annualCellList');
        const pick = document.getElementById('annualCellPick');
        const noteEdit = document.getElementById('annualCellNoteEdit');
        const editBtn = document.getElementById('annualCellEditBtn');
        const noteBtn = document.getElementById('annualCellNoteBtn');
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
                return `<div class="py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span class="font-medium font-mono tabular-nums text-slate-800 dark:text-slate-100">${new Date(t.date).toLocaleDateString('es-ES')}: ${this.formatCurrency(full)}${shareHint}</span>
                    ${note ? `<span class="block text-xs text-slate-500 dark:text-slate-400">${this.escapeHtml(note)}</span>` : ''}
                </div>`;
            }).join('')
            : '<p class="text-slate-500 dark:text-slate-400">Sin movimientos este mes.</p>';

        if (pick) pick.classList.add('hidden');
        if (noteEdit) noteEdit.classList.add('hidden');
        if (editBtn) {
            editBtn.classList.toggle('hidden', txs.length === 0);
            editBtn.textContent = isIncome ? 'Modificar ingreso' : 'Modificar gasto';
        }
        if (noteBtn) noteBtn.classList.toggle('hidden', txs.length === 0);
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
        bindOnce('annualCellEditBtn', () => this.annualCellStartEdit());
        bindOnce('annualCellNoteBtn', () => this.annualCellStartNoteEdit());
        bindOnce('annualCellDeleteBtn', () => this.annualCellStartDelete());
        bindOnce('annualCellSaveNoteBtn', () => this.annualCellSaveNote());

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
            fecha.value = mid.toISOString().split('T')[0];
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
            const label = `${new Date(t.date).toLocaleDateString('es-ES')} · ${this.formatCurrency(t.amount)}${note ? ' — ' + note : ''}`;
            return `<option value="${t.id}">${this.escapeHtml(label)}</option>`;
        }).join('');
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
        // Also allow confirming via double-intent: change button temporarily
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
        const editBtn = document.getElementById('annualCellEditBtn');
        if (editBtn) {
            editBtn.textContent = ctx.cellType === 'income' ? 'Modificar ingreso' : 'Modificar gasto';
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
        const noteEdit = document.getElementById('annualCellNoteEdit');
        const noteInput = document.getElementById('annualCellNoteInput');
        const select = document.getElementById('annualCellSelect');
        if (!noteEdit || !noteInput || !select) return;
        const editBtn = document.getElementById('annualCellEditBtn');
        if (editBtn) {
            editBtn.textContent = ctx.cellType === 'income' ? 'Modificar ingreso' : 'Modificar gasto';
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
        const id = parseInt(select.value, 10);
        const tx = this.state.transactions.find(t => t.id === id) || ctx.txs.find(t => t.id === id);
        if (!tx) {
            this.showToast('Movimiento no encontrado', 'error');
            return;
        }
        const updated = { ...tx, description: noteInput.value.trim() };
        await this.db.update('transactions', updated);
        const idx = this.state.transactions.findIndex(t => t.id === id);
        if (idx >= 0) this.state.transactions[idx] = updated;
        this.closeAnnualCellModal();
        await this.refreshCurrentView();
        this.showToast('Nota actualizada', 'success');
        this.notifyDriveDataChanged();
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

            const displayed = filtered.slice(0, 20);

            const countEl = document.getElementById('recentTxCount');
            if (countEl) {
                countEl.textContent = filtered.length
                    ? (displayed.length < filtered.length ? `${displayed.length} de ${filtered.length}` : `${filtered.length}`)
                    : '0';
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
                    <div class="flex items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 rounded-xl transition-colors">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${dotColor}"></span>
                            <div class="min-w-0">
                                <p class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">${label}${transaction.recurring ? ` <span class="text-xs font-normal text-blue-600 dark:text-blue-400">↻ ${recurLabel}</span>` : ''}${jointMark}${transferMark}</p>
                                <p class="text-xs text-slate-500 dark:text-slate-400 truncate">${new Date(transaction.date).toLocaleDateString('es-ES')}${parent && !isIncome && !isTransfer ? ' · ' + this.escapeHtml(parent.name) : ''}${noteText}</p>
                            </div>
                        </div>
                        <div class="flex items-center gap-1 flex-shrink-0">
                            <p class="text-sm font-mono tabular-nums font-semibold mr-1 ${amountClass}">${prefix}${this.formatCurrency(Math.abs(displayAmount))}</p>
                            <button type="button" class="recent-dup-btn p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-lg transition-colors" data-id="${this.escapeHtml(txId)}" title="Duplicar">
                                <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                            </button>
                            <button type="button" class="recent-edit-btn p-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors" data-id="${this.escapeHtml(txId)}" title="Editar">
                                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                            </button>
                            <button type="button" class="recent-del-btn p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors" data-id="${this.escapeHtml(txId)}" title="Eliminar">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            </button>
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
                await this.deleteTransferPair(tx.transferId);
            } else {
                await this.db.delete('transactions', id);
                this.state.transactions = this.state.transactions.filter(t => t.id !== id);
            }
            await this.refreshCurrentView();
            this.showToast(isTransfer ? 'Transferencia eliminada' : 'Movimiento eliminado', 'success');
            this.notifyDriveDataChanged();
            return true;
        } catch (error) {
            console.error('Error eliminando movimiento:', error);
            this.showToast('No se pudo eliminar', 'error');
            return false;
        }
    }

    populateYearSelector() {
        const ys = document.getElementById('yearSelector');
        if (!ys) return;
        const nowY = new Date().getFullYear();
        let minY = nowY - 5;
        let maxY = nowY + 3;
        (this.state.transactions || []).forEach((t) => {
            const y = parseInt(String(t.date || '').slice(0, 4), 10);
            if (!Number.isNaN(y)) {
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        });
        minY = Math.min(minY, this.currentYear);
        maxY = Math.max(maxY, this.currentYear);
        const prev = String(this.currentYear);
        ys.innerHTML = '';
        for (let y = minY; y <= maxY; y++) {
            const opt = document.createElement('option');
            opt.value = String(y);
            opt.textContent = String(y);
            ys.appendChild(opt);
        }
        ys.value = prev;
        if (ys.value !== prev) {
            const opt = document.createElement('option');
            opt.value = prev;
            opt.textContent = prev;
            ys.appendChild(opt);
            ys.value = prev;
        }
    }

    changeMonth(delta) {
        this.currentMonth += delta;
        if (this.currentMonth < 1) {
            this.currentMonth = 12;
            this.currentYear -= 1;
        } else if (this.currentMonth > 12) {
            this.currentMonth = 1;
            this.currentYear += 1;
        }
        this.populateYearSelector();
        this.loadMesView();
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
                const metaParts = [new Date(transaction.date).toLocaleDateString('es-ES')];
                if (parent && parent.name && parent.name !== label) metaParts.push(this.escapeHtml(parent.name));
                const noteTxt = (transaction.description || transaction.observations || '').trim();
                if (noteTxt && noteTxt !== label) metaParts.push(this.escapeHtml(noteTxt));
                return `
                    <div class="flex justify-between items-center gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-1.5 -mx-1.5 transition-colors">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <span class="w-2 h-2 rounded-full shrink-0" style="background:${dotColor}"></span>
                            <div class="min-w-0">
                                <p class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">${this.escapeHtml(label)}${isTransfer ? ' <span class="text-xs font-normal text-blue-600 dark:text-blue-400">· transfer.</span>' : ''}${jointHint}</p>
                                <p class="text-xs text-slate-500 dark:text-slate-400 truncate">${metaParts.join(' · ')}</p>
                            </div>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <p class="text-sm font-mono tabular-nums font-semibold mr-1.5 ${amountClass}">
                                ${prefix}${this.formatCurrency(Math.abs(displayAmount))}
                            </p>
                            <button type="button" class="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors" onclick="app.editTransaction(${JSON.stringify(transaction.id)})" title="Editar">
                                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                            </button>
                            <button type="button" class="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors" onclick="app.deleteTransaction(${JSON.stringify(transaction.id)})" title="Eliminar">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    </div>`;
            }).join('');
            if (typeof lucide !== 'undefined') lucide.createIcons();
        } catch (error) {
            console.error('Error cargando movimientos del mes:', error);
        }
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
                const lines = (group.subcategories || [])
                    .map((sub) => ({
                        id: sub.id,
                        name: sub.name,
                        amount: amountByKey[`${group.id}::${sub.id}`] || 0
                    }))
                    .filter((l) => l.amount > 0);
                const amount = lines.reduce((s, l) => s + l.amount, 0);
                if (amount <= 0) return;
                groups.push({
                    id: group.id,
                    name: group.name,
                    color: group.color,
                    amount,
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
                        lines: []
                    };
                    groups.push(group);
                }
                group.lines.push({ id: lineId, name: lineId === '_sin_partida' ? 'Sin partida' : lineId, amount });
                group.amount += amount;
            });

            groups.sort((a, b) => b.amount - a.amount);

            let html = '';
            groups.forEach((group) => {
                const pct = monthTotal > 0 ? (group.amount / monthTotal) * 100 : 0;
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
                            <div class="h-1.5 rounded-full" style="width:${pct.toFixed(1)}%;background:${group.color}"></div>
                        </div>
                        <div class="mt-2 pl-4 space-y-1">
                            ${group.lines.sort((a, b) => b.amount - a.amount).map((l) => `
                                <div class="flex justify-between items-center text-xs text-slate-600 dark:text-slate-400">
                                    <span class="truncate pr-2">${this.escapeHtml(l.name)}</span>
                                    <span class="font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">${this.formatCurrency(l.amount)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>`;
            });

            container.innerHTML = html || `<p class="text-slate-500 dark:text-slate-400 text-sm text-center py-4">${
                this.mesViewScope === 'toToday' && this.isCurrentCalendarMonth()
                    ? 'Sin gastos hasta hoy'
                    : 'Sin gastos este mes'
            }</p>`;
        } catch (error) {
            console.error('Error cargando categorías mensuales:', error);
        }
    }

    // Actualizar vista actual
    async refreshCurrentView() {
        await this.loadViewData(this.currentView);
    }

    // Mostrar modal de configuración
    async showSettingsModal() {
        const darkToggle = document.getElementById('darkMode');
        const autoBackupToggle = document.getElementById('autoBackup');
        const nominasToggle = document.getElementById('showNominasTab');
        const declaracionToggle = document.getElementById('showDeclaracionTab');
        const mathToggle = document.getElementById('mathExpressionsEnabled');
        const coherenceToggle = document.getElementById('accountCoherenceEnabled');
        const partnerPctInput = document.getElementById('settingsPartnerSharePercent');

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
            const val = this.state.settings.find(s => s.key === 'accountCoherenceEnabled')?.value;
            coherenceToggle.checked = val === true || val === 'true';
        }
        if (partnerPctInput) {
            partnerPctInput.value = this.getPartnerSharePercent();
        }

        this.driveSync?.updateStatusUI();
        this.updateTollSettingsUI();

        if (!this._settingsTogglesBound) {
            this._settingsTogglesBound = true;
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
                if (enabled) this.setupAutoBackup();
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
        }

        document.getElementById('settingsModal').classList.remove('hidden');
        setTimeout(() => lucide.createIcons(), 50);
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
        if (!enabled && this.currentView === view) {
            await this.showView('registro');
        }
        this.setupFixedTopBar();
    }

    updateFeatureNavVisibility() {
        const isDesktop = !window.matchMedia('(max-width: 767px)').matches;
        const showNominas = isDesktop && this.isFeatureTabEnabled('nominas');
        const showDeclaracion = isDesktop && this.isFeatureTabEnabled('declaracion');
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

    // Exportar datos
    async exportData() {
        try {
            const data = await this.db.exportAllData();
            const password = document.getElementById('encryptionPassword').value;
            const backupString = await this.backupManager.exportData(data, password);
            
            // Descargar archivo
            const blob = new Blob([backupString], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = this.backupManager.generateBackupFilename();
            a.click();
            URL.revokeObjectURL(url);
            
            this.showToast('Datos exportados correctamente', 'success');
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
                    const password = document.getElementById('encryptionPassword').value;
                    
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
        // Implementación de auto-backup periódico
        const autoBackup = this.state.settings.find(s => s.key === 'autoBackup')?.value;
        if (autoBackup) {
            // Configurar backup automático cada 24 horas
            setInterval(() => {
                this.performAutoBackup();
            }, 24 * 60 * 60 * 1000);
        }
    }

    // Realizar backup automático
    async performAutoBackup() {
        try {
            const data = await this.db.exportAllData();
            const password = this.state.settings.find(s => s.key === 'encryptionPassword')?.value;
            const backupString = await this.backupManager.exportData(data, password);
            
            // Guardar en localStorage como backup local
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

    // Formatear fecha
    formatDate(dateString) {
        return new Date(dateString).toLocaleDateString('es-ES');
    }

    // Cargar datos de cuentas y mostrarlos en la UI
    async loadAccountsData() {
        try {
            const today = this.accountsManager.toLocalDateStr(new Date());
            const endOfMonth = this.accountsManager.toLocalDateStr(
                new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
            );
            const [balancesHoy, balancesFinMes, accounts] = await Promise.all([
                this.accountsManager.calculateCurrentBalances(this.db, { asOfDate: today }),
                this.accountsManager.calculateCurrentBalances(this.db, { asOfDate: endOfMonth }),
                this.accountsManager.getAccounts(this.db)
            ]);
            const monthLabel = new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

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

            // Renderizar la lista de cuentas
            const listContainer = document.getElementById('accountsList');
            if (listContainer) {
                if (accounts.length === 0) {
                    listContainer.innerHTML = '<p class="text-slate-500 dark:text-slate-400 text-sm text-center py-4">No hay cuentas bancarias registradas.</p>';
                } else {
                    const categories = await this.categoriesManager.getAllCategoriesFlat(this.db);
                    const accountName = (id) => accounts.find(a => String(a.id) === String(id))?.name || 'Cuenta';

                    listContainer.innerHTML = accounts.map(acc => {
                        const balHoy = balancesHoy[acc.id]?.currentBalance ?? acc.initialBalance;
                        const balFin = balancesFinMes[acc.id]?.currentBalance ?? acc.initialBalance;
                        const mineHoy = this.getUserOwnedBalance(balHoy, acc);
                        const mineFin = this.getUserOwnedBalance(balFin, acc);
                        const txCount = balancesHoy[acc.id]?.transactionCount ?? 0;
                        const typeLabel = acc.type.charAt(0).toUpperCase() + acc.type.slice(1);
                        const jointHint = acc.isJoint
                            ? ` · conjunta ${this.getAccountOwnershipPercent(acc)}% (total ${this.formatCurrency(balHoy)})`
                            : '';
                        const finDiffers = Math.abs(mineFin - mineHoy) >= 0.005;
                        const finLine = finDiffers
                            ? `<p class="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">Fin de mes: ${this.formatCurrency(mineFin)}</p>`
                            : '';
                        const accKey = String(acc.id);
                        const expanded = this.expandedAccountIds.has(accKey);
                        const chevron = expanded ? 'chevron-down' : 'chevron-right';
                        const recentHtml = expanded
                            ? this.buildAccountRecentTxHtml(acc.id, categories, accountName)
                            : '';
                        return `
                            <div class="bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden" data-account-id="${accKey}">
                                <div class="p-3 sm:p-4 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors space-y-3 sm:space-y-0 sm:flex sm:items-start sm:justify-between sm:gap-3">
                                    <button type="button" class="flex items-start space-x-3 min-w-0 w-full sm:flex-1 text-left account-expand-btn" data-account-id="${accKey}" title="Ver últimos movimientos">
                                        <i data-lucide="${chevron}" class="w-4 h-4 text-slate-400 flex-shrink-0 mt-1"></i>
                                        <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white flex-shrink-0" style="background-color: ${acc.color || '#3b82f6'}">
                                            <i data-lucide="${acc.type === 'tarjeta' ? 'credit-card' : 'wallet'}" class="w-5 h-5"></i>
                                        </div>
                                        <div class="min-w-0 flex-1">
                                            <p class="text-sm font-medium text-slate-900 dark:text-slate-100 break-words">${this.escapeHtml(acc.name)}${acc.isJoint ? ' <span class="text-xs font-normal text-pink-600 dark:text-pink-400">conjunta</span>' : ''}</p>
                                            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">${this.escapeHtml(typeLabel)} · ${this.escapeHtml(acc.bank || 'Sin banco')}</p>
                                            <p class="text-xs text-slate-500 dark:text-slate-400">${txCount} movimientos${jointHint}</p>
                                        </div>
                                    </button>
                                    <div class="flex items-center justify-between sm:justify-end gap-3 pl-7 sm:pl-0 sm:flex-shrink-0">
                                        <div class="text-left sm:text-right">
                                            <p class="text-base sm:text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">${this.formatCurrency(mineHoy)}</p>
                                            <p class="text-xs text-slate-500 dark:text-slate-400">${acc.isJoint ? 'Tu parte · a hoy' : 'Saldo a hoy'}</p>
                                            ${finLine}
                                        </div>
                                        <div class="flex space-x-1 flex-shrink-0">
                                            <button type="button" class="p-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg" onclick="app.editAccount(${JSON.stringify(acc.id)})" title="Editar">
                                                <i data-lucide="edit-2" class="w-4 h-4"></i>
                                            </button>
                                            <button type="button" class="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg" onclick="app.deleteAccount(${JSON.stringify(acc.id)})" title="Eliminar">
                                                <i data-lucide="trash-2" class="w-4 h-4"></i>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                <div class="account-recent-panel ${expanded ? '' : 'hidden'} border-t border-slate-200 dark:border-slate-700 px-4 pb-3" data-account-id="${accKey}">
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
                <div class="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <div class="min-w-0 pr-2">
                        <p class="text-xs font-medium truncate text-slate-800 dark:text-slate-100">${this.escapeHtml(label)}${isTransfer ? ' <span class="text-blue-600 dark:text-blue-400">transfer.</span>' : ''}</p>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400">${new Date(transaction.date).toLocaleDateString('es-ES')}</p>
                    </div>
                    <div class="flex items-center space-x-0.5 flex-shrink-0">
                        <span class="text-xs font-mono tabular-nums font-semibold mr-1 ${amountClass}">${prefix}${this.formatCurrency(Math.abs(displayAmount))}</span>
                        <button type="button" class="p-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg" onclick="app.editTransaction(${JSON.stringify(transaction.id)})" title="Editar">
                            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" class="p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg" onclick="app.deleteTransaction(${JSON.stringify(transaction.id)})" title="Eliminar">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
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

    // Cargar proyección de saldos (todas las cuentas) y graficarla
    async loadProjectionData() {
        try {
            const accounts = await this.accountsManager.getAccounts(this.db);
            if (accounts.length === 0) return;

            const projectionResult = await this.accountsManager.projectTotalFutureBalances(this.db, 12);

            const container = document.getElementById('projectionChart');
            if (!container) return;

            container.innerHTML = '<canvas id="projectionCanvas" class="w-full h-full"></canvas>';
            const ctx = document.getElementById('projectionCanvas').getContext('2d');

            if (window.projectionChartInstance) {
                window.projectionChartInstance.destroy();
            }

            const labels = projectionResult.projections.map(p => {
                const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
                return `${months[p.month - 1]} ${p.year}`;
            });
            const data = projectionResult.projections.map(p => p.projectedBalance);

            const isDark = document.documentElement.classList.contains('dark');
            const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
            const tickColor = isDark ? '#94a3b8' : '#64748b';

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
                        borderWidth: 2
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
                                    return context.dataset.label + ': ' + context.raw.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
                                }
                            }
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error al cargar proyecciones:', error);
            const el = document.getElementById('projectionChart');
            if (el) el.innerHTML = `<p class="text-red-500 text-center py-4">Error al generar proyección: ${error.message}</p>`;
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
                <div class="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table class="w-full text-xs">
                        <thead class="bg-slate-50 dark:bg-slate-800/70">
                            <tr>
                                <th class="px-3 py-2 text-left text-slate-600 dark:text-slate-300">Cuenta</th>
                                <th class="px-3 py-2 text-right text-slate-600 dark:text-slate-300">Contable</th>
                                <th class="px-3 py-2 text-right text-slate-600 dark:text-slate-300">Real</th>
                                <th class="px-3 py-2 text-right text-slate-600 dark:text-slate-300">Desv.</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                            ${(closing.accounts || []).map(a => {
                                const d = a.deviation;
                                const s = d > 0 ? '+' : '';
                                return `<tr>
                                    <td class="px-3 py-2 text-slate-800 dark:text-slate-100">${this.escapeHtml(a.accountName || a.accountId)}</td>
                                    <td class="px-3 py-2 text-right font-mono tabular-nums">${this.formatCurrency(a.bookBalance)}</td>
                                    <td class="px-3 py-2 text-right font-mono tabular-nums">${this.formatCurrency(a.actualBalance)}</td>
                                    <td class="px-3 py-2 text-right font-mono tabular-nums font-medium ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${s}${this.formatCurrency(d)}</td>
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
                        <div class="flex items-center justify-between mb-1 gap-2">
                            <span class="text-sm font-medium text-slate-900 dark:text-slate-100">${this.escapeHtml(row.accountName)}${row.isJoint ? ' <span class="text-xs font-normal text-pink-600 dark:text-pink-400">conjunta</span>' : ''}</span>
                            <span class="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 text-right">${bookLabel}</span>
                        </div>
                        <p class="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mb-2 truncate" title="${this.escapeHtml(formulaHint)}">${this.escapeHtml(formulaHint)}</p>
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
                const epsvEmpresaVal = hasSeparateEpsv
                    ? (Number(raw.results?.epsvEmpresa) || 0)
                    : (Number(raw.results?.epsv ?? p.epsv?.contribution) || 0);
                const epsvTrabajadorVal = hasSeparateEpsv
                    ? (Number(raw.results?.epsvTrabajador) || 0)
                    : 0;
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
                resEl.className = `text-lg sm:text-xl font-mono tabular-nums font-bold ${isRefund ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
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
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Rendimientos íntegros trabajo (Base IRPF + EPSV emp.):</span>
                        <span class="font-mono font-medium">${this.formatCurrency(declaration.ingresosTrabajo)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Gastos deducibles Seg. Social:</span>
                        <span class="font-mono text-red-500">-${this.formatCurrency(declaration.gastosTrabajoSS)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Bonificación del trabajo (Art. 23 Bizkaia):</span>
                        <span class="font-mono text-emerald-600">-${this.formatCurrency(declaration.bonificacionTrabajo)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-medium">
                        <span class="text-slate-800 dark:text-slate-200">Base Imponible General:</span>
                        <span class="font-mono">${this.formatCurrency(declaration.baseGeneral)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-blue-600 dark:text-blue-400">
                        <span>Reducción EPSV / Planes de pensiones:</span>
                        <span class="font-mono">-${this.formatCurrency(declaration.reduccionPrevision)}</span>
                    </div>
                    ${(declaration.tributacionConjunta || declaration.reduccionConjunta > 0) ? `
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-blue-600 dark:text-blue-400">
                        <span>Reducción por tributación conjunta:</span>
                        <span class="font-mono">-${this.formatCurrency(declaration.reduccionConjunta)}</span>
                    </div>` : ''}
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-semibold bg-slate-50 dark:bg-slate-800/40 px-1 rounded">
                        <span>Base Liquidable General:</span>
                        <span class="font-mono tabular-nums text-blue-600 dark:text-blue-400">${this.formatCurrency(declaration.baseLiquidableGeneral)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 pt-2">
                        <span class="text-slate-600 dark:text-slate-400">Rendimiento capital mobiliario:</span>
                        <span class="font-mono tabular-nums font-medium">${this.formatCurrency(declaration.capitalMobiliario)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Rendimiento capital inmobiliario (Alquiler):</span>
                        <span class="font-mono tabular-nums font-medium ${declaration.capitalInmobiliario < 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}">${this.formatCurrency(declaration.capitalInmobiliario)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-semibold bg-emerald-50/60 dark:bg-emerald-950/30 px-1 rounded">
                        <span>Base Liquidable del Ahorro (Mob + Inmob):</span>
                        <span class="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">${this.formatCurrency(declaration.baseLiquidableAhorro)}</span>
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
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Cuota previa General:</span>
                        <span class="font-mono">${this.formatCurrency(declaration.cuotaIntegraGeneralPrevia)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-emerald-600">
                        <span>Minoración de cuota Bizkaia:</span>
                        <span class="font-mono">-${this.formatCurrency(declaration.minoracionCuota)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Cuota íntegra General:</span>
                        <span class="font-mono font-medium">${this.formatCurrency(declaration.cuotaIntegraGeneral)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                        <span class="text-slate-600 dark:text-slate-400">Cuota íntegra Ahorro:</span>
                        <span class="font-mono font-medium">${this.formatCurrency(declaration.cuotaIntegraAhorro)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-medium">
                        <span class="text-slate-800 dark:text-slate-200">Cuota Íntegra Total:</span>
                        <span class="font-mono">${this.formatCurrency(declaration.cuotaIntegra)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-emerald-600 dark:text-emerald-400 font-medium">
                        <span>Deducciones aplicadas:</span>
                        <span class="font-mono">${dedAppliedText}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 font-bold bg-slate-50 dark:bg-slate-800/50 px-1 rounded">
                        <span>Cuota Líquida:</span>
                        <span class="font-mono">${this.formatCurrency(declaration.cuotaLiquida)}</span>
                    </div>
                    <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                        <span>Retenciones a cuenta (Trabajo + Remunerada + Atrib.):</span>
                        <span class="font-mono">${this.formatCurrency(declaration.totalRetenciones)}</span>
                    </div>
                    <div class="flex justify-between text-sm py-1.5 font-bold ${declaration.resultado <= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">
                        <span>Resultado Final:</span>
                        <span class="font-mono">${this.formatCurrency(Math.abs(declaration.resultado))} ${declaration.resultado <= 0 ? '(A DEVOLVER)' : '(A PAGAR)'}</span>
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
                    : '(pulsa para expandir)';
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

            const dedListEl = document.getElementById('deductionsList');
            if (dedListEl) {
                const drUsed = declaration.paramsUsed?.deductionRates || {};
                const epsvPct = declaration.epsvEffectiveRatePct ?? (declaration.isUnder36 ? 25 : 20);
                const items = [
                    { label: `EPSV / Sist. previsión social (${epsvPct}%)`, val: deds.epsv },
                    { label: 'Inversión vivienda habitual (Art. 87)', val: deds.viviendaHabitual },
                    { label: 'Alquiler vivienda habitual (Art. 86)', val: deds.alquilerVivienda },
                    { label: 'Cuenta vivienda', val: deds.cuentaVivienda },
                    { label: 'Rehabilitación vivienda alquilada (Art. 87 bis)', val: deds.rehabilitacionAlquilada },
                    { label: 'Eficiencia energética (Art. 91 quater)', val: deds.eficienciaEnergetica },
                    { label: 'Vehículos eléctricos (Art. 91 quinquies)', val: deds.vehiculoElectrico },
                    { label: 'Puntos de recarga (Art. 91 sexies)', val: deds.puntoRecarga },
                    { label: 'Descendientes y cargas familiares', val: (deds.descendientes || 0) + (deds.descendientesMenores6 || 0) + (deds.ascendientes || 0) },
                    { label: 'Edad / viudedad / discapacidad / cuidados', val: (deds.edad || 0) + (deds.viudedad || 0) + (deds.discapacidad || 0) + (deds.cuidados || 0) },
                    { label: 'Paralización / reincorporación laboral', val: deds.paralizacionLaboral },
                    { label: 'Anualidades por alimentos (Art. 80)', val: deds.alimentos },
                    { label: 'Donativos (Art. 91)', val: deds.donativos },
                    { label: `Cuotas a sindicatos (${drUsed.sindicatosPct ?? 20}%)`, val: deds.sindicatos },
                    { label: `Cuotas a partidos políticos (${drUsed.partidosPoliticosPct ?? 20}%)`, val: deds.partidosPoliticos },
                    { label: 'Patrimonio protegido discapacidad (Art. 85)', val: deds.patrimonioProtegido },
                    { label: 'Inversión act. econ. soc. trans. fiscal', val: deds.actEconSocTransFiscal },
                    { label: 'Participación trabajadores en la empresa (Art. 89)', val: deds.participacionTrabajadores },
                    { label: 'Inversión en microempresas / PYMES (Art. 90)', val: deds.inversionEmpresas },
                    { label: 'Fondos europeos innovación (Art. 90 bis)', val: deds.fondosInnovacion },
                    { label: 'Doble imposición internacional (Art. 92)', val: deds.dobleImposicion },
                    { label: 'Soc. civiles sujetas al Imp. Sociedades', val: deds.socCivilesIS },
                    { label: 'Deducciones extraordinarias', val: deds.extraordinarias },
                    { label: 'Otras deducciones en cuota', val: deds.otras }
                ].filter(d => d.val > 0.001);

                if (items.length) {
                    dedListEl.innerHTML = items.map(d => `
                        <div class="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                            <span class="text-slate-600 dark:text-slate-400">${d.label}:</span>
                            <span class="font-mono font-medium text-emerald-600 dark:text-emerald-400">${this.formatCurrency(d.val)}</span>
                        </div>
                    `).join('');
                } else {
                    dedListEl.innerHTML = '<p class="text-xs text-slate-400">Sin deducciones adicionales aplicadas para este ejercicio.</p>';
                }
            }

        } catch (error) {
            console.error('Error calculando declaración fiscal Bizkaia:', error);
        }
    }
}

// Exportar la clase
window.FinanzasApp = FinanzasApp;

// Main.js - Punto de entrada y inicialización de la aplicación
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Verificar que todas las clases necesarias estén disponibles
        const requiredClasses = [
            'FinanzasApp', 'UIManager', 'DatabaseManager', 
            'CategoriesManager', 'TaxEngineBizkaia', 'BackupManager', 'EncryptionManager'
        ];
        
        for (const className of requiredClasses) {
            if (typeof window[className] === 'undefined') {
                throw new Error(`Clase ${className} no está definida. Verifica que el archivo JavaScript se cargue correctamente.`);
            }
        }
        
        console.log('Todas las clases requeridas están disponibles');
        
        // Crear instancia de la aplicación
        window.app = new FinanzasApp();
        window.ui = new UIManager();
        
        // Tema lo antes posible (loadInitialData puede refinar desde settings)
        window.ui.loadTheme();
        
        // Inicializar aplicación
        await window.app.init();
        
        // Inicializar UI
        window.ui.initTooltips();
        
        // Configurar service worker para PWA (rutas relativas: GitHub Pages /Txanpon/)
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register(new URL('sw.js', window.location.href), {
                scope: new URL('./', window.location.href).pathname
            })
                .then(registration => {
                    console.log('Service Worker registrado:', registration);
                    registration.update?.().catch(() => {});
                })
                .catch(error => {
                    console.log('Error registrando Service Worker:', error);
                });
        }
        
        // Manejar eventos de conexión
        window.addEventListener('online', () => {
            window.ui.showNotification({
                type: 'success',
                message: 'Conexión restaurada',
                duration: 3000
            });
        });
        
        window.addEventListener('offline', () => {
            window.ui.showNotification({
                type: 'warning',
                message: 'Sin conexión. Modo offline activado.',
                persistent: true
            });
        });
        
        // Manejar eventos de visibilidad
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                // La aplicación volvió a ser visible
                window.app.refreshCurrentView();
            }
        });
        
        // Manejar eventos de beforeunload
        window.addEventListener('beforeunload', (e) => {
            // Verificar si hay cambios sin guardar
            const hasUnsavedChanges = window.app.hasUnsavedChanges?.();
            if (hasUnsavedChanges) {
                e.preventDefault();
                e.returnValue = 'Tienes cambios sin guardar. ¿Estás seguro de que quieres salir?';
            }
        });
        
        // Configurar atajos de teclado
        setupKeyboardShortcuts();
        
        // Configurar gestos táctiles para móvil
        setupTouchGestures();
        
        console.log('Aplicación Txanpon iniciada correctamente');
        
    } catch (error) {
        console.error('Error crítico iniciando la aplicación:', error);
        
        // Mostrar mensaje de error al usuario
        document.body.innerHTML = `
            <div class="min-h-screen bg-gray-50 flex items-center justify-center">
                <div class="text-center p-8 bg-white rounded-lg shadow-lg max-w-md">
                    <i data-lucide="alert-circle" class="w-16 h-16 text-red-600 mx-auto mb-4"></i>
                    <h1 class="text-2xl font-bold text-gray-900 mb-2">Error de Inicialización</h1>
                    <p class="text-gray-600 mb-4">No se pudo iniciar la aplicación correctamente.</p>
                    <div class="text-left bg-gray-100 p-4 rounded mb-4">
                        <p class="text-sm text-gray-700"><strong>Error:</strong> ${error.message}</p>
                    </div>
                    <button onclick="location.reload()" class="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors">
                        Reintentar
                    </button>
                </div>
            </div>
        `;
        
        // Inicializar icons para el mensaje de error
        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    }
});

// Configurar atajos de teclado
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        const keyLower = String(e.key || '').toLowerCase();
        const tag = (e.target?.tagName || '').toUpperCase();
        const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
            || e.target?.isContentEditable;

        // Ctrl/Cmd + S: Guardar en la vista activa
        if ((e.ctrlKey || e.metaKey) && keyLower === 's') {
            e.preventDefault();
            window.app.saveCurrentData?.();
            return;
        }
        
        // Ctrl/Cmd + N: Ir a Registro / enfocar importe
        if ((e.ctrlKey || e.metaKey) && keyLower === 'n') {
            e.preventDefault();
            if (window.app.currentView === 'registro') {
                document.getElementById('movimientoImporte')?.focus();
            } else {
                window.app.showView?.('registro')?.then(() => {
                    document.getElementById('movimientoImporte')?.focus();
                });
            }
            return;
        }

        // Ctrl/Cmd + Z: Deshacer última eliminación (no interferir con Ctrl+Z nativo dentro de campos de texto)
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && keyLower === 'z' && !isEditable) {
            e.preventDefault();
            window.app.undoLastAction?.();
            return;
        }
        
        // Ctrl/Cmd + E: Exportar
        if ((e.ctrlKey || e.metaKey) && keyLower === 'e') {
            e.preventDefault();
            window.app.exportData?.();
            return;
        }
        
        // Ctrl/Cmd + I: Importar
        if ((e.ctrlKey || e.metaKey) && keyLower === 'i') {
            e.preventDefault();
            window.app.importData?.();
            return;
        }
        
        // F1: Ayuda
        if (e.key === 'F1') {
            e.preventDefault();
            showHelpModal();
            return;
        }
        
        // Escape: Cerrar modales y hoja móvil
        if (e.key === 'Escape') {
            const rentaModal = document.getElementById('rentaAdjustModal');
            if (rentaModal && !rentaModal.classList.contains('hidden')) {
                window.app?.closeRentaAdjustModal?.();
            }
            const modals = document.querySelectorAll('.fixed[id$="Modal"], #mobileMoreSheet');
            modals.forEach(modal => {
                if (!modal.classList.contains('hidden')) {
                    modal.classList.add('hidden');
                }
            });
            return;
        }
        
        // Números 1-8: Navegación rápida (no interferir al escribir en campos)
        if (e.key >= '1' && e.key <= '8' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (isEditable) return;

            const views = window.app.getNavigableViews({
                mobile: window.matchMedia('(max-width: 767px)').matches
            });
            const viewIndex = parseInt(e.key, 10) - 1;
            if (views[viewIndex]) {
                window.app.showView(views[viewIndex]);
            }
        }
    });
}

// Configurar gestos táctiles con guardia anti-scroll horizontal y modales
function setupTouchGestures() {
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let touchAllowed = false;

    const isSwipeBlocked = (target) => {
        if (!target || typeof target.closest !== 'function') return true;
        // No cambiar de vista si hay un modal o hoja inferior abierta
        if (document.querySelector('.fixed[id$="Modal"]:not(.hidden), #mobileMoreSheet:not(.hidden)')) {
            return true;
        }
        // Ignorar toques sobre campos interactivos, gráficos o zonas marcadas explícitamente
        if (target.closest('input, textarea, select, canvas, [contenteditable="true"], [data-no-swipe="true"]')) {
            return true;
        }
        // Proteger contenedores con scroll horizontal (tablas anchas, listas deslizables)
        let node = target;
        while (node && node !== document.body && node !== document.documentElement) {
            if (node.scrollWidth > node.clientWidth + 4) {
                const ox = window.getComputedStyle(node).overflowX;
                if (ox === 'auto' || ox === 'scroll') {
                    return true;
                }
            }
            node = node.parentElement;
        }
        return false;
    };
    
    document.addEventListener('touchstart', (e) => {
        if (!e.touches || e.touches.length !== 1 || isSwipeBlocked(e.target)) {
            touchAllowed = false;
            return;
        }
        touchAllowed = true;
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
        touchStartTime = Date.now();
    }, { passive: true });

    document.addEventListener('touchcancel', () => {
        touchAllowed = false;
    }, { passive: true });
    
    document.addEventListener('touchend', (e) => {
        if (!touchAllowed || !e.changedTouches || e.changedTouches.length !== 1) return;
        touchAllowed = false;

        const endX = e.changedTouches[0].screenX;
        const endY = e.changedTouches[0].screenY;
        const diffX = endX - touchStartX;
        const diffY = endY - touchStartY;
        const elapsed = Date.now() - touchStartTime;

        // Exigir gesto rápido y claramente horizontal (evita falsos disparos al hacer scroll vertical/diagonal)
        if (elapsed > 700 || Math.abs(diffX) < 70 || Math.abs(diffX) <= Math.abs(diffY) * 1.6) {
            return;
        }

        const views = window.app.getNavigableViews({ mobile: true });
        const currentViewIndex = views.indexOf(window.app.currentView);
        if (currentViewIndex < 0) return;

        if (diffX > 0 && currentViewIndex > 0) {
            window.app.showView(views[currentViewIndex - 1]);
        } else if (diffX < 0 && currentViewIndex < views.length - 1) {
            window.app.showView(views[currentViewIndex + 1]);
        }
    }, { passive: true });
}

// Mostrar modal de ayuda
function showHelpModal() {
    const helpContent = `
        <div class="space-y-4">
            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Atajos de Teclado</h4>
                <ul class="text-sm space-y-1.5 text-slate-600 dark:text-slate-300">
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+S</kbd> - Guardar en la vista actual</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+N</kbd> - Ir a Registro y enfocar importe</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+Z</kbd> - Deshacer última eliminación de movimiento</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+E</kbd> - Exportar copia de seguridad (JSON)</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+I</kbd> - Importar copia de seguridad</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">1-8</kbd> - Navegación rápida entre vistas</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">F1</kbd> - Abrir esta ayuda</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Esc</kbd> - Cerrar modales abiertos</li>
                </ul>
            </div>

            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Operaciones en casillas y CSV</h4>
                <ul class="text-sm space-y-1 text-slate-600 dark:text-slate-300">
                    <li>Activa <strong>Operaciones matemáticas en casillas</strong> en Configuración para escribir sumas, restas, multiplicaciones o paréntesis (<span class="font-mono text-xs">120+45,5*2</span>) con vista previa en vivo y cálculo al pulsar <kbd class="px-1.5 py-0.5 text-[11px] font-mono bg-slate-100 dark:bg-slate-800 rounded">Enter</kbd> o salir.</li>
                    <li>Puedes exportar tablas directamente a CSV desde <strong>Mes</strong>, <strong>Año Fiscal</strong> y <strong>Cuentas</strong>.</li>
                </ul>
            </div>

            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Gestos Táctiles (Móvil)</h4>
                <ul class="text-sm space-y-1 text-slate-600 dark:text-slate-300">
                    <li>Deslizar izquierda / derecha - Cambiar entre vistas principales (protegido en tablas anchas y gráficos)</li>
                </ul>
            </div>

            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Información</h4>
                <p class="text-sm text-slate-600 dark:text-slate-300">
                    Txanpon — Gestión financiera personal offline-first.<br>
                    Todos tus datos se guardan en local en tu dispositivo.
                </p>
            </div>
        </div>
    `;

    window.ui.createModal({
        title: 'Ayuda y atajos',
        content: helpContent,
        size: 'lg'
    });
}

// Funciones de utilidad global
window.utils = {
    // Formatear moneda
    formatCurrency: (amount) => {
        return new Intl.NumberFormat('es-ES', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    },
    
    // Formatear fecha
    formatDate: (dateString) => {
        if (!dateString) return '';
        const s = String(dateString).split('T')[0];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (m) {
            return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)).toLocaleDateString('es-ES');
        }
        const d = new Date(dateString);
        return Number.isNaN(d.getTime()) ? String(dateString) : d.toLocaleDateString('es-ES');
    },
    
    // Formatear fecha y hora
    formatDateTime: (dateString) => {
        return new Date(dateString).toLocaleString('es-ES');
    },
    
    // Calcular días entre fechas
    daysBetween: (startDate, endDate) => {
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end - start);
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    },
    
    // Generar color aleatorio
    randomColor: () => {
        const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
        return colors[Math.floor(Math.random() * colors.length)];
    },
    
    // Validar email
    isValidEmail: (email) => {
        const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(email);
    },
    
    // Validar IBAN
    isValidIBAN: (iban) => {
        const re = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;
        return re.test(iban.replace(/\s/g, ''));
    },
    
    // Descargar archivo
    downloadFile: (content, filename, type = 'application/json') => {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    },
    
    // Copiar al portapapeles
    copyToClipboard: async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            window.ui.showNotification({
                type: 'success',
                message: 'Copiado al portapapeles',
                duration: 2000
            });
        } catch (error) {
            console.error('Error copiando al portapapeles:', error);
        }
    },
    
    // Generar UUID
    generateUUID: () => {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
            const r = Math.random() * 16 | 0;
            const v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    },
    
    // Debounce
    debounce: (func, wait) => {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    },
    
    // Throttle
    throttle: (func, limit) => {
        let inThrottle;
        return function() {
            const args = arguments;
            const context = this;
            if (!inThrottle) {
                func.apply(context, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        };
    }
};

// Manejar errores no capturados
window.addEventListener('error', (e) => {
    console.error('Error no capturado:', e.error);
    
    // Enviar error a servicio de logging (opcional)
    if (window.app && window.app.logError) {
        window.app.logError(e.error);
    }
});

// Manejar promesas rechazadas no capturadas
window.addEventListener('unhandledrejection', (e) => {
    console.error('Promesa rechazada no capturada:', e.reason);
    
    if (window.app && window.app.logError) {
        window.app.logError(e.reason);
    }
});

// Escuchar cambios en el tema del sistema si no hay preferencia guardada
if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        if (!localStorage.getItem('theme') && window.ui) {
            window.ui.applyTheme(e.matches ? 'dark' : 'light');
        }
    });
}

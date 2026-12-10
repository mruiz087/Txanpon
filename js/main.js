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
        // Ctrl/Cmd + S: Guardar
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            window.app.saveCurrentData?.();
        }
        
        // Ctrl/Cmd + N: Nuevo gasto/ingreso
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
            e.preventDefault();
            if (window.app.currentView === 'registro') {
                document.getElementById('movimientoImporte')?.focus();
            }
        }
        
        // Ctrl/Cmd + E: Exportar
        if ((e.ctrlKey || e.metaKey) && e.key === 'e') {
            e.preventDefault();
            window.app.exportData?.();
        }
        
        // Ctrl/Cmd + I: Importar
        if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
            e.preventDefault();
            window.app.importData?.();
        }
        
        // F1: Ayuda
        if (e.key === 'F1') {
            e.preventDefault();
            showHelpModal();
        }
        
        // Escape: Cerrar modales
        if (e.key === 'Escape') {
            const modals = document.querySelectorAll('.fixed[id$="Modal"]');
            modals.forEach(modal => {
                if (!modal.classList.contains('hidden')) {
                    modal.classList.add('hidden');
                }
            });
        }
        
        // Números 1-5: Navegación rápida (no interferir al escribir en campos)
        if (e.key >= '1' && e.key <= '5' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const tag = (e.target?.tagName || '').toUpperCase();
            const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
                || e.target?.isContentEditable;
            if (isEditable) return;

            const views = window.app.getNavigableViews({
                mobile: window.matchMedia('(max-width: 767px)').matches
            });
            const viewIndex = parseInt(e.key) - 1;
            if (views[viewIndex]) {
                window.app.showView(views[viewIndex]);
            }
        }
    });
}

// Configurar gestos táctiles
function setupTouchGestures() {
    let touchStartX = 0;
    let touchEndX = 0;
    
    document.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].screenX;
    });
    
    document.addEventListener('touchend', (e) => {
        touchEndX = e.changedTouches[0].screenX;
        handleSwipe();
    });
    
    function handleSwipe() {
        const swipeThreshold = 50;
        const diff = touchEndX - touchStartX;
        
        if (Math.abs(diff) < swipeThreshold) return;
        
        // En móvil no incluir Año (solo desktop); Nóminas/Declaración según configuración
        const views = window.app.getNavigableViews({ mobile: true });
        const currentViewIndex = views.indexOf(window.app.currentView);
        
        if (currentViewIndex < 0) return;

        if (diff > 0 && currentViewIndex > 0) {
            // Swipe derecha - vista anterior
            window.app.showView(views[currentViewIndex - 1]);
        } else if (diff < 0 && currentViewIndex < views.length - 1) {
            // Swipe izquierda - vista siguiente
            window.app.showView(views[currentViewIndex + 1]);
        }
    }
}

// Mostrar modal de ayuda
function showHelpModal() {
    const helpContent = `
        <div class="space-y-4">
            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Atajos de Teclado</h4>
                <ul class="text-sm space-y-1.5 text-slate-600 dark:text-slate-300">
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+S</kbd> - Guardar datos</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+N</kbd> - Nuevo registro</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+E</kbd> - Exportar datos</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Ctrl+I</kbd> - Importar datos</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">1-5</kbd> - Navegación rápida</li>
                    <li><kbd class="px-2 py-0.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Esc</kbd> - Cerrar modales</li>
                </ul>
            </div>

            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Gestos Táctiles</h4>
                <ul class="text-sm space-y-1 text-slate-600 dark:text-slate-300">
                    <li>Swipe derecha - Vista anterior</li>
                    <li>Swipe izquierda - Vista siguiente</li>
                </ul>
            </div>

            <div>
                <h4 class="font-semibold mb-2 text-slate-900 dark:text-slate-100">Información</h4>
                <p class="text-sm text-slate-600 dark:text-slate-300">
                    Txanpon v1.0.0<br>
                    Aplicación offline-first para gestión financiera personal<br>
                    Todos los datos se almacenan localmente en tu dispositivo.
                </p>
            </div>
        </div>
    `;

    window.ui.createModal({
        title: 'Ayuda',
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
        return new Date(dateString).toLocaleDateString('es-ES');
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

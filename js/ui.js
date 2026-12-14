// UI.js - Gestión de interfaz de usuario y utilidades visuales
class UIManager {
    constructor() {
        this.currentTheme = 'light';
        this.isMobile = window.innerWidth <= 768;
        this.loadingStates = new Map();
        
        // Inicializar listeners responsive
        this.setupResponsiveListeners();
    }

    // Configurar listeners responsive
    setupResponsiveListeners() {
        window.addEventListener('resize', () => {
            this.isMobile = window.innerWidth <= 768;
            this.handleResize();
        });
    }

    // Manejar cambio de tamaño
    handleResize() {
        // Ajustar layouts según tamaño de pantalla
        if (this.isMobile) {
            this.enableMobileMode();
        } else {
            this.enableDesktopMode();
        }
    }

    // Activar modo móvil
    enableMobileMode() {
        document.body.classList.add('mobile-mode');
        // La barra superior fusionada permanece siempre visible
        this.adjustViewsForMobile();
    }

    // Activar modo escritorio
    enableDesktopMode() {
        document.body.classList.remove('mobile-mode');
        this.adjustViewsForDesktop();
    }

    // Ajustar vistas para móvil
    adjustViewsForMobile() {
        document.querySelectorAll('table').forEach(table => {
            table.classList.add('mobile-scroll');
        });
    }

    // Ajustar vistas para escritorio
    adjustViewsForDesktop() {
        document.querySelectorAll('.mobile-scroll').forEach(element => {
            element.classList.remove('mobile-scroll');
        });
    }

    // Menú móvil: la nav ya es fija; no-op por compatibilidad
    toggleMobileMenu() {
        // Intencionalmente vacío: las vistas están siempre a la vista en la barra superior
    }

    // Crear modal dinámico
    createModal(options = {}) {
        const {
            title = 'Modal',
            content = '',
            size = 'md',
            closable = true,
            backdrop = true
        } = options;

        const modal = document.createElement('div');
        modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4';
        modal.id = 'dynamicModal';

        if (backdrop) {
            modal.innerHTML += `
                <div class="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" onclick="this.parentElement.remove()"></div>
            `;
        }

        const sizeClasses = {
            sm: 'max-w-sm',
            md: 'max-w-md',
            lg: 'max-w-lg',
            xl: 'max-w-xl',
            '2xl': 'max-w-2xl',
            '3xl': 'max-w-3xl',
            'full': 'max-w-full mx-4'
        };

        modal.innerHTML += `
            <div class="relative bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl ${sizeClasses[size]} w-full z-10 fade-in max-h-[90dvh] flex flex-col overflow-hidden">
                <div class="flex items-center justify-between gap-2 px-4 sm-px-5 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
                    <h3 class="text-base font-semibold tracking-tight min-w-0 wrap-anywhere">${title}</h3>
                    ${closable ? `
                        <button onclick="this.closest('.fixed').remove()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0">
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    ` : ''}
                </div>
                <div class="p-4 sm:p-5 overflow-y-auto">
                    ${content}
                </div>
            </div>
        `;

        document.body.appendChild(modal);
        lucide.createIcons();

        return modal;
    }

    // Crear confirmación
    createConfirm(options = {}) {
        const {
            title = 'Confirmar',
            message = '¿Estás seguro?',
            confirmText = 'Confirmar',
            cancelText = 'Cancelar',
            confirmClass = 'bg-red-600 hover:bg-red-700',
            onConfirm = () => {},
            onCancel = () => {}
        } = options;

        const modal = this.createModal({
            title,
            content: `
                <div class="text-center">
                    <i data-lucide="alert-triangle" class="w-11 h-11 text-amber-500 mx-auto mb-3"></i>
                    <p class="text-sm text-slate-600 dark:text-slate-300 mb-6 wrap-anywhere">${message}</p>
                    <div class="flex flex-wrap gap-2.5 sm:gap-3 justify-center">
                        <button onclick="this.closest('.fixed').remove(); (${onCancel.toString()})()" 
                                class="flex-1 min-w-0 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm font-medium">
                            ${cancelText}
                        </button>
                        <button onclick="this.closest('.fixed').remove(); (${onConfirm.toString()})()" 
                                class="flex-1 min-w-0 px-4 py-2.5 text-white rounded-xl transition-colors text-sm font-medium ${confirmClass}">
                            ${confirmText}
                        </button>
                    </div>
                </div>
            `
        });

        return modal;
    }

    // Mostrar loading
    showLoading(elementId, message = 'Cargando...') {
        const element = document.getElementById(elementId);
        if (!element) return;

        this.loadingStates.set(elementId, element.innerHTML);
        
        element.innerHTML = `
            <div class="flex items-center justify-center py-8">
                <div class="text-center">
                    <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
                    <p class="text-sm text-gray-600">${message}</p>
                </div>
            </div>
        `;
    }

    // Ocultar loading
    hideLoading(elementId) {
        const element = document.getElementById(elementId);
        if (!element) return;

        const originalContent = this.loadingStates.get(elementId);
        if (originalContent !== undefined) {
            element.innerHTML = originalContent;
            this.loadingStates.delete(elementId);
        }
    }

    // Crear tarjeta de estadística
    createStatCard(options = {}) {
        const {
            title = '',
            value = '',
            icon = 'chart-bar',
            color = 'blue',
            trend = null,
            subtitle = ''
        } = options;

        const colorClasses = {
            blue: 'text-blue-600 bg-blue-50',
            green: 'text-green-600 bg-green-50',
            red: 'text-red-600 bg-red-50',
            yellow: 'text-yellow-600 bg-yellow-50',
            purple: 'text-purple-600 bg-purple-50',
            gray: 'text-gray-600 bg-gray-50'
        };

        const iconColor = colorClasses[color] || colorClasses.blue;

        return `
            <div class="bg-white rounded-lg shadow-md p-4 hover:shadow-lg transition-shadow">
                <div class="flex items-center justify-between mb-2">
                    <div class="${iconColor} p-2 rounded-lg">
                        <i data-lucide="${icon}" class="w-5 h-5"></i>
                    </div>
                    ${trend ? `
                        <div class="flex items-center text-sm ${trend > 0 ? 'text-green-600' : 'text-red-600'}">
                            <i data-lucide="${trend > 0 ? 'trending-up' : 'trending-down'}" class="w-4 h-4 mr-1"></i>
                            <span>${Math.abs(trend).toFixed(1)}%</span>
                        </div>
                    ` : ''}
                </div>
                <h3 class="text-2xl font-bold text-gray-900 mb-1">${value}</h3>
                <p class="text-sm text-gray-600">${title}</p>
                ${subtitle ? `<p class="text-xs text-gray-500 mt-1">${subtitle}</p>` : ''}
            </div>
        `;
    }

    // Crear gráfico de barras simple
    createBarChart(data, options = {}) {
        const {
            height = 200,
            color = '#3b82f6',
            showLabels = true,
            showValues = true
        } = options;

        const maxValue = Math.max(...data.map(d => d.value));
        const chartHeight = height - 40; // Espacio para etiquetas

        let html = `
            <div class="w-full" style="height: ${height}px;">
                <div class="flex items-end justify-between h-full">
        `;

        data.forEach((item, index) => {
            const barHeight = (item.value / maxValue) * chartHeight;
            const barWidth = `${100 / data.length - 2}%`;

            html += `
                <div class="flex flex-col items-center flex-1 mx-1">
                    <div class="w-full relative" style="height: ${chartHeight}px;">
                        <div class="absolute bottom-0 w-full bg-blue-500 rounded-t transition-all duration-300 hover:opacity-80"
                             style="height: ${barHeight}px; background-color: ${color};">
                            ${showValues && item.value > 0 ? `
                                <div class="absolute -top-6 left-1/2 transform -translate-x-1/2 text-xs font-semibold">
                                    ${item.value}
                                </div>
                            ` : ''}
                        </div>
                    </div>
                    ${showLabels ? `
                        <div class="text-xs text-gray-600 mt-2 text-center truncate w-full">
                            ${item.label}
                        </div>
                    ` : ''}
                </div>
            `;
        });

        html += `
                </div>
            </div>
        `;

        return html;
    }

    // Crear gráfico circular simple
    createPieChart(data, options = {}) {
        const {
            size = 200,
            showLegend = true,
            showPercentage = true
        } = options;

        const total = data.reduce((sum, item) => sum + item.value, 0);
        let currentAngle = 0;

        // Generar colores si no se proporcionan
        const colors = [
            '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
            '#ec4899', '#06b6d4', '#f97316', '#059669', '#6366f1'
        ];

        let svgContent = '';
        let legendContent = '';

        data.forEach((item, index) => {
            const percentage = (item.value / total) * 100;
            const angle = (item.value / total) * 360;
            
            const startAngle = currentAngle;
            const endAngle = currentAngle + angle;
            
            const startRad = (startAngle * Math.PI) / 180;
            const endRad = (endAngle * Math.PI) / 180;
            
            const x1 = size / 2 + (size / 2 - 10) * Math.cos(startRad);
            const y1 = size / 2 + (size / 2 - 10) * Math.sin(startRad);
            const x2 = size / 2 + (size / 2 - 10) * Math.cos(endRad);
            const y2 = size / 2 + (size / 2 - 10) * Math.sin(endRad);
            
            const largeArc = angle > 180 ? 1 : 0;
            
            const pathData = [
                `M ${size / 2} ${size / 2}`,
                `L ${x1} ${y1}`,
                `A ${size / 2 - 10} ${size / 2 - 10} 0 ${largeArc} 1 ${x2} ${y2}`,
                'Z'
            ].join(' ');
            
            svgContent += `
                <path d="${pathData}" 
                      fill="${colors[index % colors.length]}" 
                      stroke="white" 
                      stroke-width="2"
                      class="hover:opacity-80 transition-opacity cursor-pointer">
                    <title>${item.label}: ${item.value} (${percentage.toFixed(1)}%)</title>
                </path>
            `;
            
            if (showLegend) {
                legendContent += `
                    <div class="flex items-center space-x-2 mb-1">
                        <div class="w-3 h-3 rounded" style="background-color: ${colors[index % colors.length]}"></div>
                        <span class="text-sm">${item.label}</span>
                        ${showPercentage ? `<span class="text-xs text-gray-500">(${percentage.toFixed(1)}%)</span>` : ''}
                    </div>
                `;
            }
            
            currentAngle = endAngle;
        });

        const chartHtml = `
            <div class="flex items-center justify-center">
                <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
                    ${svgContent}
                </svg>
                ${showLegend ? `
                    <div class="ml-6">
                        ${legendContent}
                    </div>
                ` : ''}
            </div>
        `;

        return chartHtml;
    }

    // Crear tabla de datos
    createDataTable(data, options = {}) {
        const {
            columns = [],
            sortable = true,
            pagination = true,
            pageSize = 10,
            className = ''
        } = options;

        if (!columns.length && data.length > 0) {
            columns = Object.keys(data[0]).map(key => ({
                key,
                label: key.charAt(0).toUpperCase() + key.slice(1),
                sortable: true
            }));
        }

        let html = `
            <div class="overflow-x-auto">
                <table class="w-full border-collapse ${className}">
                    <thead class="bg-gray-50">
                        <tr>
        `;

        columns.forEach(column => {
            html += `
                <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    ${column.label}
                    ${sortable && column.sortable ? `
                        <button onclick="uiManager.sortTable('${column.key}')" class="ml-1 text-gray-400 hover:text-gray-600">
                            <i data-lucide="chevron-down" class="w-3 h-3"></i>
                        </button>
                    ` : ''}
                </th>
            `;
        });

        html += `
                        </tr>
                    </thead>
                    <tbody class="bg-white divide-y divide-gray-200">
        `;

        data.forEach((row, index) => {
            html += '<tr class="hover:bg-gray-50">';
            columns.forEach(column => {
                const value = row[column.key] || '';
                const formattedValue = this.formatCellValue(value, column);
                html += `<td class="px-4 py-3 text-sm">${formattedValue}</td>`;
            });
            html += '</tr>';
        });

        html += `
                    </tbody>
                </table>
            </div>
        `;

        return html;
    }

    // Formatear valor de celda
    formatCellValue(value, column) {
        if (column.type === 'currency') {
            return this.formatCurrency(value);
        } else if (column.type === 'date') {
            return this.formatDate(value);
        } else if (column.type === 'percentage') {
            return `${value}%`;
        } else if (column.type === 'boolean') {
            return value ? '<i data-lucide="check" class="w-4 h-4 text-green-600"></i>' : '<i data-lucide="x" class="w-4 h-4 text-red-600"></i>';
        }
        return value;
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
        if (!dateString) return '';
        const s = String(dateString).split('T')[0];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (m) {
            return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)).toLocaleDateString('es-ES');
        }
        const d = new Date(dateString);
        return Number.isNaN(d.getTime()) ? String(dateString) : d.toLocaleDateString('es-ES');
    }

    // Ordenar tabla
    sortTable(columnKey) {
        // Implementación de ordenamiento
        console.log('Sorting by:', columnKey);
    }

    // Crear paginación
    createPagination(currentPage, totalPages, onPageChange) {
        let html = '<div class="flex items-center justify-between">';
        
        // Información de página
        html += `
            <div class="text-sm text-gray-700">
                Mostrando página <span class="font-medium">${currentPage}</span> de <span class="font-medium">${totalPages}</span>
            </div>
        `;
        
        // Botones de navegación
        html += '<div class="flex space-x-2">';
        
        // Botón anterior
        html += `
            <button onclick="(${onPageChange.toString()})(${currentPage - 1})" 
                    class="px-3 py-1 border border-gray-300 rounded-md ${currentPage === 1 ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-50'}"
                    ${currentPage === 1 ? 'disabled' : ''}>
                <i data-lucide="chevron-left" class="w-4 h-4"></i>
            </button>
        `;
        
        // Números de página
        const startPage = Math.max(1, currentPage - 2);
        const endPage = Math.min(totalPages, currentPage + 2);
        
        for (let i = startPage; i <= endPage; i++) {
            html += `
                <button onclick="(${onPageChange.toString()})(${i})" 
                        class="px-3 py-1 border border-gray-300 rounded-md ${i === currentPage ? 'bg-blue-600 text-white' : 'hover:bg-gray-50'}">
                    ${i}
                </button>
            `;
        }
        
        // Botón siguiente
        html += `
            <button onclick="(${onPageChange.toString()})(${currentPage + 1})" 
                    class="px-3 py-1 border border-gray-300 rounded-md ${currentPage === totalPages ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-50'}"
                    ${currentPage === totalPages ? 'disabled' : ''}>
                <i data-lucide="chevron-right" class="w-4 h-4"></i>
            </button>
        `;
        
        html += '</div></div>';
        
        return html;
    }

    // Cambiar tema
    applyTheme(theme) {
        this.currentTheme = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.classList.toggle('dark', this.currentTheme === 'dark');
        document.documentElement.setAttribute('data-theme', this.currentTheme);
        localStorage.setItem('theme', this.currentTheme);
        document.querySelectorAll('[data-theme-icon]').forEach((el) => {
            el.setAttribute('data-lucide', this.currentTheme === 'dark' ? 'sun' : 'moon');
        });
        document.querySelectorAll('[data-theme-label]').forEach((el) => {
            el.textContent = this.currentTheme === 'dark' ? 'Modo claro' : 'Modo oscuro';
        });
        const darkToggle = document.getElementById('darkMode');
        if (darkToggle) darkToggle.checked = this.currentTheme === 'dark';
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    toggleTheme() {
        this.applyTheme(this.currentTheme === 'light' ? 'dark' : 'light');
    }

    // Cargar tema guardado
    loadTheme() {
        const stored = localStorage.getItem('theme');
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        const savedTheme = stored || (prefersDark ? 'dark' : 'light');
        this.applyTheme(savedTheme);
    }

    // Mostrar notificación
    showNotification(options = {}) {
        const {
            type = 'info',
            title = '',
            message = '',
            duration = 5000,
            persistent = false
        } = options;

        const notification = document.createElement('div');
        notification.className = `fixed top-4 right-4 z-50 p-4 rounded-lg shadow-lg max-w-sm fade-in`;
        
        const typeClasses = {
            info: 'bg-blue-600 text-white',
            success: 'bg-green-600 text-white',
            warning: 'bg-yellow-600 text-white',
            error: 'bg-red-600 text-white'
        };
        
        notification.classList.add(...typeClasses[type].split(' '));
        
        const icons = {
            info: 'info',
            success: 'check-circle',
            warning: 'alert-triangle',
            error: 'x-circle'
        };
        
        notification.innerHTML = `
            <div class="flex items-start">
                <i data-lucide="${icons[type]}" class="w-5 h-5 mr-3 flex-shrink-0 mt-0.5"></i>
                <div class="flex-1">
                    ${title ? `<h4 class="font-semibold mb-1">${title}</h4>` : ''}
                    <p class="text-sm">${message}</p>
                </div>
                ${!persistent ? `
                    <button onclick="this.parentElement.parentElement.remove()" class="ml-3 text-white hover:text-gray-200">
                        <i data-lucide="x" class="w-4 h-4"></i>
                    </button>
                ` : ''}
            </div>
        `;
        
        document.body.appendChild(notification);
        lucide.createIcons();
        
        // Auto-eliminar si no es persistente
        if (!persistent && duration > 0) {
            setTimeout(() => {
                notification.remove();
            }, duration);
        }
        
        return notification;
    }

    // Inicializar tooltips
    initTooltips() {
        document.querySelectorAll('[data-tooltip]').forEach(element => {
            const tooltip = document.createElement('div');
            tooltip.className = 'absolute z-50 px-2 py-1 text-xs text-white bg-gray-900 rounded shadow-lg opacity-0 pointer-events-none transition-opacity';
            tooltip.textContent = element.dataset.tooltip;
            
            element.addEventListener('mouseenter', (e) => {
                document.body.appendChild(tooltip);
                const rect = element.getBoundingClientRect();
                tooltip.style.left = rect.left + rect.width / 2 - tooltip.offsetWidth / 2 + 'px';
                tooltip.style.top = rect.top - tooltip.offsetHeight - 5 + 'px';
                tooltip.classList.remove('opacity-0');
            });
            
            element.addEventListener('mouseleave', () => {
                tooltip.classList.add('opacity-0');
                setTimeout(() => tooltip.remove(), 200);
            });
        });
    }

    // Animar números
    animateNumber(element, start, end, duration = 1000) {
        const startTime = performance.now();
        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            const current = start + (end - start) * this.easeOutQuad(progress);
            element.textContent = this.formatCurrency(current);
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };
        
        requestAnimationFrame(animate);
    }

    // Función de easing
    easeOutQuad(t) {
        return t * (2 - t);
    }
}

// Exportar la clase
window.UIManager = UIManager;

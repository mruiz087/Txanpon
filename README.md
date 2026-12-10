# Finanzas Bizkaia

Aplicación avanzada de finanzas personales y simulación fiscal para Bizkaia, diseñada como PWA (Progressive Web App) con enfoque offline-first.

## 🚀 Características Principales

### 💰 Gestión Financiera Completa
- **Control de gastos** con categorías y subcategorías personalizadas
- **Gestión de ingresos** (nóminas, alquileres, inversiones)
- **Proyección de saldos** bancarios
- **Análisis de desviación** entre previsión y realidad

### 📊 Vistas y Análisis
- **Registro rápido** para entrada de datos sin distracciones
- **Vista mensual** con estadísticas y comparativas
- **Vista anual tipo Excel** con tabla dinámica completa
- **Proyección de cuentas** con visualización gráfica
- **Simulación fiscal** específica para Bizkaia

### 🔒 Privacidad y Seguridad
- **100% offline-first** - Todos los datos son locales
- **Cifrado AES** opcional para protección de datos
- **Backup en Google Drive** con permisos mínimos
- **Sin acceso a bancos** ni APIs financieras externas

### 📱 Experiencia Multiplataforma
- **PWA instalable** en móviles y escritorio
- **Diseño responsive** optimizado para cada dispositivo
- **Gestos táctiles** y atajos de teclado
- **Modo oscuro** automático del sistema

## 🛠️ Instalación

### Desarrollo Local
1. Clona este repositorio
2. Abre el archivo `index.html` en tu navegador
3. La aplicación funciona completamente offline

### Instalación como PWA
1. Abre la aplicación en un navegador compatible (Chrome, Edge, Firefox)
2. Haz clic en el icono de instalación en la barra de direcciones
3. La aplicación se instalará en tu dispositivo

### Google Drive (sincronización)

La app guarda un único archivo privado `txanpon-sync.json` en el **appDataFolder** de tu cuenta Google (no aparece en «Mi unidad»). Tras cada cambio se sube (con debounce); al abrir en otro dispositivo, si Drive es más nuevo se importa. Si hay conflicto, **gana la copia más reciente**.

#### Configurar OAuth (una vez)

1. En [Google Cloud Console](https://console.cloud.google.com/) crea un proyecto.
2. APIs y servicios → Biblioteca → habilita **Google Drive API**.
3. Credenciales → Crear credenciales → **ID de cliente OAuth** → tipo **Aplicación web**.
4. Orígenes JavaScript autorizados (ajusta a tu Pages):
   - `https://mruiz087.github.io`
   - `https://mruiz087.github.io/Txanpon`
   - `http://localhost:8000` (desarrollo)
5. Client ID en GitHub (producción):
   - Repo → **Settings → Secrets and variables → Actions** → secret `GOOGLE_CLIENT_ID` (ya configurado).
   - Repo → **Settings → Pages → Source: GitHub Actions** (no “Deploy from a branch”).
   - El workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) inyecta el secret en `js/google-config.js` al publicar (el repo solo tiene un placeholder).
6. Local: edita [`js/google-config.js`](js/google-config.js) o copia [`js/google-config.example.js`](js/google-config.example.js) con tu Client ID (no hace falta subirlo).
7. En la app: Configuración → **Conectar Google Drive**.

El Client ID sigue siendo visible en el JS de la web publicada; el secret solo evita dejarlo en el historial de git.

El export/import manual con contraseña sigue disponible por separado; el archivo de sync no usa cifrado extra (la protección es tu cuenta Google).

## 🏗️ Arquitectura

### Estructura de Archivos
```
finanzas-bizkaia/
├── index.html              # Página principal
├── manifest.json           # Manifiesto PWA
├── sw.js                   # Service Worker
├── js/
│   ├── database.js         # Gestión IndexedDB
│   ├── encryption.js       # Cifrado AES
│   ├── categories.js       # Sistema de categorías
│   ├── tax-engine.js       # Motor fiscal Bizkaia
│   ├── google-config.js    # Placeholder; CI inyecta el Client ID
│   ├── google-config.example.js
│   ├── drive-sync.js       # Sync LWW con Google Drive
│   ├── app.js             # Lógica principal
│   ├── ui.js              # Utilidades de interfaz
│   ├── backup.js          # Sistema de backups
│   └── main.js            # Punto de entrada
├── .github/workflows/     # Deploy Pages + inject secret
├── icons/                 # Iconos PWA
└── screenshots/           # Capturas de pantalla
```

### Tecnologías Utilizadas
- **Frontend**: HTML5, CSS3 (Tailwind), JavaScript Vanilla
- **Almacenamiento**: IndexedDB con cifrado AES
- **PWA**: Service Worker, Web App Manifest
- **UI Framework**: Tailwind CSS + Lucide Icons
- **Motor Fiscal**: JavaScript puro determinista

## 📋 Funcionalidades Detalladas

### 1. Sistema de Gastos
- **Categorías predefinidas** con iconos y colores
- **Subcategorías** dependientes
- **Gastos recurrentes** y puntuales
- **Impacto fiscal** configurable
- **Vista anual tipo Excel** con totales automáticos

### 2. Gestión de Ingresos
#### Nóminas
- Cálculo automático mensual
- Todos los campos editables
- Histórico completo
- Vinculado al cálculo fiscal

#### Alquileres
- Cálculo automático de rendimientos
- Gastos deducibles configurables
- Alineado con normativa Bizkaia

#### Inversiones
- Dividendos, intereses, ganancias patrimoniales
- Clasificación en base del ahorro
- Compensaciones y pérdidas

### 3. Motor Fiscal Bizkaia
- **Parámetros por ejercicio fiscal** (2024-2026)
- **Tramos IRPF forales** actualizados
- **Mínimos personales y familiares**
- **Deducciones habituales** (EPSV, vivienda)
- **Cálculo automático** al cambiar datos

### 4. Sistema de Cuentas
- **Múltiples cuentas bancarias**
- **Saldo inicial** por cuenta
- **Evolución automática** del saldo
- **Proyección temporal**
- **Análisis de desviación**

### 5. Backup y Sincronización
- **Exportación cifrada** a archivo local
- **Importación desde Google Drive**
- **Gestión de conflictos** básica
- **Backup automático** configurable

## 🔧 Configuración

### Configuración Inicial
1. **Contraseña de cifrado** (opcional)
2. **Cuentas bancarias** iniciales
3. **Categorías personalizadas** (opcional)
4. **Preferencias de backup**

### Configuración Fiscal
- **Ejercicio fiscal** actual
- **Situación familiar** (para mínimos)
- **Deducciones aplicables**
- **Parámetros personalizados**

## 📊 Uso

### Flujo de Trabajo Típico
1. **Registro diario** de gastos e ingresos
2. **Revisión mensual** de balances y categorías
3. **Análisis anual** con tabla completa
4. **Simulación fiscal** para planificación
5. **Backup periódico** de datos

### Atajos de Teclado
- `Ctrl+S` - Guardar datos
- `Ctrl+N` - Nuevo registro
- `Ctrl+E` - Exportar datos
- `Ctrl+I` - Importar datos
- `1-5` - Navegación rápida
- `F1` - Ayuda

### Gestos Táctiles (Móvil)
- **Swipe derecha** - Vista anterior
- **Swipe izquierda** - Vista siguiente

## 🔒 Privacidad

### Principios de Privacidad
- **Datos locales** - Nunca salen del dispositivo
- **Cifrado opcional** - Protección adicional
- **Sin tracking** - No hay analítica
- **Código abierto** - Transparente y verificable

### Google Drive Integration
- **Permisos mínimos** (`drive.file`)
- **Solo backups** - No es backend
- **Control total** del usuario
- **Cifrado extremo a extremo**

## 🚀 Desarrollo

### Requisitos
- Navegador moderno con soporte PWA
- Conexión a internet solo para backups
- Almacenamiento local disponible

### Personalización
- **Categorías** editables
- **Colores** personalizables
- **Iconos** configurables
- **Deducciones** ampliables

### Extensión Futura
- **Otros territorios** fiscales
- **Más ejercicios** fiscales
- **Nuevos proveedores** de backup
- **Integraciones** opcionales

## 📝 Notas Legales

### Aviso Fiscal
Esta aplicación proporciona **estimaciones orientativas** basadas en los datos introducidos. 
No constituye asesoramiento fiscal oficial. Consulte siempre con un profesional cualificado.

### Licencia
MIT License - Código abierto para uso y modificación.

## 🤝 Contribución

### Reporte de Issues
- Use GitHub Issues para reportar problemas
- Incluya capturas de pantalla y pasos
- Especifique navegador y dispositivo

### Desarrollo Local
```bash
# Servidor local para desarrollo
python -m http.server 8000
# o
npx serve .
```

## 📞 Soporte

### Documentación
- Guía de usuario completa
- API de referencia
- Tutoriales en video

### Comunidad
- GitHub Discussions
- Foro de usuarios
- Canales de soporte

---

**Finanzas Bizkaia** - Tu control financiero privado y local.

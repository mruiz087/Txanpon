# Txanpon

Aplicación web progresiva (**PWA**) offline-first para la gestión completa de finanzas personales, control de cuentas bancarias, cálculo de nóminas y simulación fiscal de IRPF en **Bizkaia**.

---

## Características principales

### 1. Registro rápido y recurrentes
- **Tres tipos de movimiento**: Gastos, Ingresos y Transferencias entre cuentas propias.
- **Plantillas rápidas (1 clic)**: accesos directos reutilizables a partir de tus últimos movimientos o categorías habituales.
- **Operaciones matemáticas en campos numéricos**: evaluador seguro integrado (ej. `12+4,50*2` o `=150/3`, compatible con coma o punto decimal) configurable en Ajustes.
- **Gestión avanzada de movimientos**:
  - Repetir movimiento (autorrellena el formulario para aceptar o ajustar antes de guardar).
  - Gastos compartidos en pareja con porcentaje configurable (y ocultación automática cuando hay una cuenta conjunta con coherencia de cuentas activa).
  - Movimientos recientes con filtro rápido, edición y eliminación con opción de **Deshacer** (`Ctrl/Cmd+Z`).
- **Movimientos recurrentes y suscripciones**:
  - Creación con frecuencia configurable y número de repeticiones.
  - Gestor dedicado (*Recurrentes*): modifica el importe **desde un mes en adelante**, amplía la duración de series existentes (p. ej. de 12 a 24 meses), pausa/reanuda o finaliza series sin borrar el histórico.
- **Peajes (Interbiak + trayectos manuales)**:
  - Si hay cuadro tarifario **Interbiak (AP8–AP1)** importado para el ejercicio, permite seleccionar origen/destino (con favoritos e inversión de sentido) calculando la tarifa *Arinak-Ligeros* automáticamente; avisa si cambias a un ejercicio sin tarifas cargadas.
  - Si no hay tarifas Interbiak importadas para ese año, ofrece un modo manual con **origen, destino y precio**, guardado de trayectos frecuentes y actualización de precio guardado.
- **Guía de primeros pasos** cuando la app se inicia vacía (crear cuenta principal, revisar categorías y activar nóminas si aplica) y opción de cargar **datos de demostración** aislados en el ejercicio.

### 2. Vistas de análisis y control
- **Mes**:
  - Alternancia entre **Mes completo** y **Hasta hoy** (para separar previsiones futuras de la ejecución real).
  - KPIs de ingresos, gastos, balance, ahorro y **desviación (real vs. apuntado)** al realizar el **cierre mensual**.
  - Desglose por categoría y listado de movimientos del mes; exportación del mes a **CSV**.
- **Historial y búsqueda global**:
  - Búsqueda en todos los ejercicios fiscales por texto, tipo, cuenta, categoría/subcategoría, rango de fechas, rango de importes y solo recurrentes.
  - KPIs agregados sobre el filtro actual y **edición en bloque** (reasignar cuenta, categoría/partida o eliminar múltiples movimientos seleccionados).
- **Estadísticas**:
  - Dos modos: **Mes** y **Año**, con comparativa frente al periodo anterior.
  - Gráficos interactivos locales (**Chart.js**): distribución por categoría con **navegación drill-down** a subcategorías, top gastos del mes, ingresos vs. presupuestos por categoría, evolución mensual de ingresos/gastos/balance y destacados del ejercicio.
- **Año Fiscal** *(escritorio)*:
  - Tabla anual tipo hoja de cálculo (Ene–Dic + Totales y Medias) agrupada por categorías y subcategorías colapsables.
  - Detalle interactivo por celda con acceso directo a la edición puntual o propagación de cambios en series recurrentes desde un mes concreto.
- **Resumen móvil**: modal optimizado en pantallas pequeñas para consultar los resúmenes anuales, nóminas y declaración sin saturar la navegación móvil.

### 3. Cuentas, cierres y proyecciones
- **Múltiples cuentas bancarias** (corriente/principal, ahorro, conjunta, inversión, etc.) con color, banco, saldo inicial y fecha.
- **Saldo a hoy vs. Fin de mes**: cálculo separado del saldo actual frente al saldo proyectado con movimientos pendientes hasta final de mes.
- **Cuentas conjuntas**: cálculo automático de tu parte proporcional cuando la coherencia de cuentas está activa.
- **Archivado y reactivación**: las cuentas con historial se archivan en lugar de borrarse, con filtro dedicado para consultarlas o reactivarlas.
- **Proyección de saldo total** (6, 12 o 24 meses):
  - Selección de cuentas incluidas en la proyección.
  - Coeficientes de **estacionalidad mensual** editables sobre gastos variables medios, con botón **"Calcular según tu histórico"** para estimarlos automáticamente a partir de tus datos reales.
  - Respeta movimientos recurrentes sin aplicar multiplicadores dobles.
- **Cierre de mes y análisis de desviación**: registro del saldo bancario real al cierre para detectar diferencias frente a lo apuntado.

### 4. Categorías y ejercicios fiscales
- **Categorías y subcategorías personalizables** (gastos e ingresos), con icono, color, presupuesto mensual e impacto fiscal configurable.
- Posibilidad de buscar categorías, reasignar movimientos al eliminar una categoría/subcategoría y **restaurar categorías del sistema**.
- **Multi-ejercicio fiscal**: creación, selección y clonado/herencia de configuración entre años fiscales.

### 5. Módulo de Nóminas *(opcional, activable en Configuración)*
- Dos modos de trabajo: **Mes a mes** (formulario detallado) y **Hoja anual (Ene–Dic)** tipo matriz editable.
- Cálculo automático de salario bruto, paga extra y prorrata, EPSV, dietas (nacional/extranjera, completa/media y límites exentos), kilometraje, bases de cotización (SS, AT/Desempleo, IRPF), MEI, Contingencias Comunes, Formación, Desempleo, IRPF y **líquido a percibir**.
- Soporte de sobrescrituras manuales por celda, propagación de un mes hasta diciembre, recálculo anual y **vinculación directa** con cuenta y categoría de ingreso.

### 6. Declaración IRPF Bizkaia y Simulador *(opcional, activable en Configuración)*
- Organizada en **4 pestañas claras**:
  1. **Resumen y resultado**: base imponible general y del ahorro, cuotas íntegras/líquidas, deducciones, retenciones y resultado final (a devolver / a ingresar).
  2. **Trabajo, alquiler y ahorro**: rendimientos del trabajo (desde Nóminas o manual), alquileres (reducción habitual/otras viviendas/locales y gastos deducibles), cuenta remunerada e inversiones/ganancias patrimoniales.
  3. **Deducciones**: catálogo filtrable (personal/familiar, vivienda/energía/movilidad, EPSV, mecenazgo/inversión/trabajo, internacional/otras).
  4. **Escalas y tramos**: desglose tramo a tramo de la escala general y del ahorro.
- **Ajuste de declaración por año** (con herencia al ejercicio siguiente): modalidad individual/conjunta, parámetros personales, tramos IRPF editables y límites de deducciones.
- **Simulador «¿Qué pasa si...?»**: simulación en memoria (parte de impacto combinado 0 frente a tu escenario actual) variando salario bruto, % de retención IRPF, aportación extra EPSV, amortización/inversión extra en vivienda y modalidad, con comparativa lado a lado y botón para aplicar los cambios deseados a la Declaración.

### 7. Privacidad, copias de seguridad y sincronización
- **100% local y offline-first**: todos los datos viven en **IndexedDB** en tu dispositivo; todas las dependencias de UI, fuentes, gráficos y lector PDF están alojadas en local (`vendor/`).
- **Cifrado AES-GCM opcional** con contraseña en las exportaciones JSON locales (la contraseña solo reside en la sesión actual y nunca se guarda en disco).
- **Backup automático** periódico local configurable.
- **Sincronización con Google Drive**: guarda un único archivo privado `txanpon-sync.json` en la carpeta oculta **`appDataFolder`** de tu Google Drive (sin aparecer en «Mi unidad»). Resolución automática de conflictos por marca temporal más reciente (*Last-Write-Wins*).

---

## Instalación y uso

### Ejecución local
La aplicación está construida con JavaScript vanilla y Tailwind CSS precompilado, sin paso de compilación obligatorio:

```bash
# Opción 1: Servidor Node incluido (puerto 3000 por defecto)
npm install
npm start

# Opción 2: Cualquier servidor estático
python3 -m http.server 8000
# o
npx serve .
```

### Instalación como PWA
1. Abre la aplicación en un navegador compatible (Chrome, Edge, Safari o Firefox).
2. Pulsa **Instalar** en la barra de direcciones o **Añadir a pantalla de inicio** en móvil.
3. Una vez instalada, el Service Worker cachea todos los recursos locales para trabajar sin conexión.

### Configurar sincronización con Google Drive
1. En [Google Cloud Console](https://console.cloud.google.com/), crea o selecciona un proyecto y habilita la **Google Drive API**.
2. En **Credenciales → Crear credenciales → ID de cliente de OAuth 2.0** (tipo **Aplicación web**), añade en **Orígenes de JavaScript autorizados** las URLs desde las que vayas a abrir la app (p. ej. `https://tu-usuario.github.io`, `http://localhost:3000` o la URL de vista previa correspondiente).
3. En la pantalla de consentimiento OAuth, añade tu correo como usuario de prueba si la app sigue en modo de pruebas. El único alcance utilizado es `https://www.googleapis.com/auth/drive.appdata`.
4. **En local**: edita [`js/google-config.js`](js/google-config.js) (puedes tomar de referencia [`js/google-config.example.js`](js/google-config.example.js)) y pega tu `GOOGLE_CLIENT_ID`.
5. **En GitHub Pages**: configura el secret `GOOGLE_CLIENT_ID` en **Settings → Secrets and variables → Actions**; el workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) lo inyecta automáticamente en el despliegue.
6. Dentro de la app, ve a **Configuración → Sync y Datos → Conectar Google Drive**.

> Nota: las exportaciones JSON manuales admiten cifrado AES con contraseña; el archivo de sincronización en `appDataFolder` se protege mediante tu cuenta de Google.

---

## Atajos y gestos

### Atajos de teclado (escritorio)
- `Ctrl/Cmd + S`: guardar en la vista activa.
- `Ctrl/Cmd + N`: ir a **Registro** y enfocar el campo de importe.
- `Ctrl/Cmd + Z`: deshacer la última eliminación (fuera de campos de texto).
- `Ctrl/Cmd + E`: exportar copia de seguridad JSON.
- `Ctrl/Cmd + I`: importar copia de seguridad JSON.
- `1`–`8`: cambio rápido entre las vistas visibles.
- `F1`: abrir ayuda rápida.
- `Esc`: cerrar modales y menús abiertos.

### Gestos táctiles (móvil)
- Deslizar horizontalmente para cambiar entre las vistas principales (con protección automática sobre campos interactivos, gráficos y tablas con scroll horizontal).

---

## Arquitectura del proyecto

```text
txanpon/
├── index.html                  # Estructura principal, vistas y modales
├── manifest.json               # Manifiesto PWA e iconos/accesos directos
├── sw.js                       # Service Worker offline-first
├── server.js                   # Servidor Express estático (puerto 3000)
├── package.json
├── css/
│   └── app.css                 # Estilos Tailwind compilados en local
├── data/
│   └── tolls-sample-2026.json  # Ejemplo de tarifas Interbiak
├── vendor/                     # Dependencias locales (Chart.js, Lucide, PDF.js, fuentes)
├── icons/                      # Iconos PWA
├── .github/workflows/
│   └── deploy-pages.yml        # Despliegue a GitHub Pages e inyección de GOOGLE_CLIENT_ID
└── js/
    ├── main.js                 # Arranque, atajos de teclado, gestos y SW
    ├── app.js                  # Controlador principal e interfaz de todas las vistas
    ├── ui.js                   # Modales, confirmaciones y utilidades de UI
    ├── database.js             # Persistencia local en IndexedDB
    ├── encryption.js           # Cifrado/descifrado AES-GCM (Web Crypto API)
    ├── backup.js               # Exportación e importación de copias JSON
    ├── drive-sync.js           # Sincronización LWW con Google Drive (appDataFolder)
    ├── google-config.js        # Client ID OAuth (inyectado en CI o configurado en local)
    ├── google-config.example.js
    ├── categories.js           # Gestión de categorías y subcategorías
    ├── accounts.js             # Gestión de cuentas, cierres y proyecciones
    ├── math-input.js           # Evaluador aritmético seguro (Shunting-Yard)
    ├── tolls.js                # Importador Interbiak PDF/JSON y trayectos manuales
    ├── payroll.js              # Cálculo mensual y anual de nóminas
    ├── rental.js               # Rendimientos y gastos deducibles de alquileres
    ├── tax-engine.js           # Motor fiscal IRPF Bizkaia y simulador
    └── demo-data.js            # Generador de datos de demostración
```

---

## Aviso legal y licencia

- **Aviso fiscal**: los cálculos de IRPF y nóminas ofrecen **estimaciones orientativas** basadas en los datos y parámetros configurados; no sustituyen al asesoramiento fiscal profesional ni a los modelos oficiales de la Hacienda Foral de Bizkaia.
- **Licencia**: MIT.

# Iconos PWA - Finanzas Bizkaia

Esta carpeta contiene los iconos necesarios para la PWA.

## Tamaños Requeridos

Para una PWA completa, necesitas los siguientes tamaños de iconos:

### Iconos Principales
- `icon-72x72.png` - 72x72px
- `icon-96x96.png` - 96x96px  
- `icon-128x128.png` - 128x128px
- `icon-144x144.png` - 144x144px
- `icon-152x152.png` - 152x152px
- `icon-192x192.png` - 192x192px (Android)
- `icon-384x384.png` - 384x384px
- `icon-512x512.png` - 512x512px (iOS/Android)

### Iconos de Atajos
- `shortcut-gasto.png` - 96x96px
- `shortcut-ingreso.png` - 96x96px
- `shortcut-balance.png` - 96x96px
- `shortcut-renta.png` - 96x96px

### Otros
- `favicon.ico` - 16x16, 32x32, 48x48px
- `badge-72x72.png` - 72x72px (Notificaciones Android)

## Diseño Sugerido

### Colores
- **Principal**: #1e40af (Azul)
- **Secundario**: #3b82f6 (Azul claro)
- **Acento**: #10b981 (Verde)

### Elementos
- Icono principal: Calculadora o gráfico de barras
- Estilo: Moderno, minimalista, plano
- Fondo: Transparente o blanco

## Generación de Iconos

Puedes usar estas herramientas para generar los iconos:

1. **Favicon.io**: https://favicon.io/
2. **PWA Asset Generator**: https://www.pwabuilder.com/imageGenerator
3. **Canva**: Para diseño base
4. **Figma**: Para diseño vectorial

## Pasos para Crear Iconos

1. **Diseñar el icono base** (512x512px)
2. **Exportar en PNG** con transparencia
3. **Generar diferentes tamaños** usando herramientas online
4. **Colocar todos los archivos** en esta carpeta
5. **Actualizar manifest.json** si cambias nombres

## Iconos Temporales

Mientras creas los iconos definitivos, puedes usar iconos temporales:

```bash
# Descargar iconos temporales (ejemplo)
wget https://via.placeholder.com/512x512/1e40af/ffffff?text=FB
```

## Validación

Después de añadir los iconos, valida la PWA:

1. Abre Chrome DevTools
2. Ve a "Application" → "Manifest"
3. Verifica que todos los iconos carguen correctamente
4. Prueba la instalación de la PWA

## Notas

- Los iconos deben ser cuadrados
- Usa formato PNG con transparencia
- El diseño debe ser reconocible incluso en tamaños pequeños
- Considera el contraste para buena visibilidad

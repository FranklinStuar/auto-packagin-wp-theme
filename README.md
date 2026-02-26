# WordPress Theme Packager for VS Code

Esta extensión para Visual Studio Code facilita el proceso de empaquetar y sincronizar tus temas de WordPress, automatizando la lectura de versiones y la gestión de archivos excluidos.

## Características principales

- 📦 **Empaquetado en .zip**: Genera archivos zip automáticamente usando el formato `[Nombre-del-Tema]-[Versión].zip`.
- 🔍 **Detección Automática de Versión**: Lee el `Theme Name` y la `Version` directamente de tu archivo `style.css`.
- 🚫 **Gestión de Exclusiones**: Antes de cada empaquetado, se te muestra una pantalla para confirmar qué archivos y carpetas quieres excluir (ej. `.git`, `node_modules`, `.env`).
- 🔄 **Sincronización Completa (Copy)**: Una opción para copiar todo el contenido de tu tema a una carpeta de destino sin aplicar exclusiones, ideal para pruebas rápidas.
- ⚠️ **Control de Versiones**: Te advierte si intentas generar una versión que ya existe en la carpeta de salida.
- ⚙️ **Modo "Siempre Reemplazar"**: Configurable para sobrescribir archivos existentes sin confirmación manual.
- 🚀 **Acceso Rápido**: Disponible desde la barra de estado (botón inferior) o con el atajo de teclado `Alt + W`.

## Cómo usar la extensión

### Paso único: Empaquetar

1. Abre tu tema de WordPress en VS Code.
2. Haz clic en **"WP Packager"** (abajo a la derecha) o presiona `Alt + W`.
3. Selecciona **"Package Theme (Zip)"**.
4. ¡Listo! Los archivos se guardarán automáticamente en una carpeta llamada `version` dentro de tu proyecto.

### Opciones adicionales en el menú:

- **Configure Extension**: Abre la pantalla de configuración mejorada (exclusiones, ruta personalizada, autoremplazo).
- **Open Version Folder**: Abre la carpeta `./version/` donde se guardan tus archivos.
- **Full Sync (Copy)**: Copia rápida de todo el tema a otra ubicación sin exclusiones.

## Configuración Personalizada

Si prefieres que los archivos se guarden en otro lugar que no sea `./version/`, puedes cambiarlo fácilmente en:
`Configuración` -> `WordPress Theme Packager` -> `Output Dir`.

## Cómo usar la extensión (Modo Desarrollo)

1. Abre esta carpeta (`upload-themes-wordpress`) en Visual Studio Code.
2. Presiona **F5**. Esto abrirá una **nueva ventana** de VS Code con la extensión cargada.
3. En esa nueva ventana, abre la carpeta de tu tema de WordPress.
4. Verás el botón **"WP Packager"** abajo a la derecha.

## Cómo instalarla permanentemente (.vsix)

Si quieres usarla sin tener que presionar F5 siempre, puedes generar un archivo instalable:

1. Instala la herramienta de empaquetado globalmente (si no la tienes):
   ```bash
   npm install --save-dev @vscode/vsce
   ```
2. Genera el archivo `.vsix`:
   ```bash
   npx vsce package
   ```
3. Esto generará un archivo llamado `wp-theme-packager-0.0.1.vsix`.
4. En VS Code, ve a la pestaña de Extensiones, haga clic en los tres puntos `...` (arriba a la derecha) y elija **"Install from VSIX..."**, luego selecciona el archivo generado.

## Requisitos

- La carpeta debe contener un archivo `style.css` válido con las cabeceras `Theme Name:` y `Version:`.

---

_Desarrollado para optimizar el flujo de trabajo de desarrolladores de WordPress._

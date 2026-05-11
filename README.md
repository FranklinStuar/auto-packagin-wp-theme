# WordPress Theme Packager for VS Code

Esta extensión para Visual Studio Code optimiza el flujo de trabajo de desarrolladores de WordPress, automatizando el empaquetado (.zip) y la sincronización (Backup) de temas directamente desde el editor.

## 🚀 ¿Qué hace esta extensión?

- 📦 **Empaquetado Automático**: Genera archivos `.zip` listos para subir a WordPress, nombrados automáticamente (`nombre-del-tema-v1.0.0.zip`) leyendo la versión desde el `style.css`.
- 💾 **Backups y Sincronización**: Copia automáticamente tu código a una carpeta externa (como la carpeta de temas de **LocalWP** o un servidor local) para probar cambios al instante.
- 🛠️ **Panel de Configuración Visual**: Administra exclusiones globales y por proyecto (como `.git`, `node_modules`, `.env`) desde una interfaz intuitiva dentro de VS Code.
- 🔄 **Flujo Automatizado**: Puedes configurar la extensión para que realice un backup automático cada vez que generes un archivo zip.
- ⚡ **Acceso Rápido**: Disponible mediante el botón `$(package) WP Packager` en la barra de estado o el atajo de teclado `Alt + W`.

## 📂 ¿Dónde encontrar la extensión?

Puedes descargar el código fuente, reportar errores o contribuir en el repositorio oficial:
👉 **[GitHub: WordPress Theme Packager](https://github.com/FranklinStuar/auto-packagin-wp-theme.git)**

Para instalarla manualmente, descarga el archivo `.vsix` desde las [Releases de GitHub](https://github.com/FranklinStuar/auto-packagin-wp-theme/releases) (si están disponibles) o genera tu propio paquete desde el código fuente.

## 🛠️ Cómo usarla

1. **Abre tu tema de WordPress** en VS Code. Asegúrate de que tenga un `style.css` válido con las cabeceras `Theme Name:` y `Version:`.
2. Presiona `Alt + W` o haz clic en **WP Packager** en la barra inferior (Status Bar).
3. **Selecciona una acción del menú:**
   - **Package Theme (Zip):** Crea el archivo comprimido en la carpeta de versiones.
   - **Backup Theme (Copy):** Copia los archivos a tu carpeta de desarrollo local configurada.
   - **Configure Extension:** Abre el panel de configuración avanzado.
   - **Open Backup Folder / Open Versions Folder:** Acceso directo a tus carpetas de backup y versiones.

### Trabajar con múltiples temas

La extensión detecta automáticamente todos los temas WordPress presentes en el workspace, tanto si cada tema es una carpeta raíz independiente como si están organizados como subcarpetas dentro de un mismo workspace:

```
workspace/
├── theme-one/      ← detectado automáticamente
│   └── style.css
└── theme-two/      ← detectado automáticamente
    └── style.css
```

Cuando hay más de un tema detectado, al ejecutar cualquier acción aparece un selector para elegir con cuál trabajar:

```
Multiple themes found — select which one to work with

> Theme One    v1.2.0    /path/to/theme-one
  Theme Two    v0.5.1    /path/to/theme-two
```

El panel de configuración también se puede abrir en paralelo para varios temas, cada uno en su propia tab.

## ⚙️ Configuración Avanzada

Accede al menú **Configure Extension** para ajustar:

- **Output Directory**: Define dónde se guardarán los archivos `.zip` (por defecto se crea una carpeta `version` en el nivel superior de tu proyecto).
- **Backup Directory**: Configura tu carpeta de destino para sincronización (ej. la ruta de temas en tu instalación de LocalWP).
- **Exclusiones globales**: Archivos o carpetas que se ignorarán en todos los proyectos (`.git`, `node_modules`, `.env`, etc.).
- **Auto-Backup**: Opción para activar la copia automática inmediatamente después de cada empaquetado exitoso.

### Exclusiones por proyecto — `.wppackagerignore`

Cada tema puede tener su propio archivo `.wppackagerignore` en su carpeta raíz para definir exclusiones específicas de ese proyecto, sin afectar a los demás. Funciona de forma similar a `.gitignore`: una entrada por línea.

```
# Project-specific exclusions
src
package.json
webpack.config.js
/dist/
```

Para crearlo o editarlo, abre **Configure Extension** y haz clic en **Open .wppackagerignore**. Si el archivo no existe se crea automáticamente. Las barras son opcionales: `src`, `/src` y `/src/` funcionan igual.

## 🛠️ Desarrollo e Instalación Manual

Si deseas contribuir o instalarla permanentemente:

1. Clona el repositorio:
   ```bash
   git clone https://github.com/FranklinStuar/auto-packagin-wp-theme.git
   ```
2. Instala dependencias:
   ```bash
   npm install
   ```
3. Genera el archivo instalable `.vsix`:
   ```bash
   npx vsce package
   ```
4. En VS Code, ve a la pestaña de Extensiones, haz clic en `...` (arriba a la derecha) y selecciona **"Install from VSIX..."**.

---

_Desarrollado para optimizar el desarrollo profesional de temas WordPress._

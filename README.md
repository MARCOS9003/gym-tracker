# JIM

PWA en español para registrar entrenamientos, récords y salud. La aplicación está en `docs/` y el backend en `backend/`. Los datos personales se guardan en el dispositivo y, una vez vinculada la app, en la hoja y las carpetas privadas de Google.

## Uso en iPhone

Abre la URL de GitHub Pages en Safari y elige **Compartir → Añadir a pantalla de inicio**. En JIM, toca **Conectar Google**, pega la clave `JIM_KEY` de tu archivo local `backend/Config.gs` y pulsa **Sincronizar ahora**. Conserva la clave de forma privada. JIM sincroniza al abrirse, al recuperar cobertura y periódicamente mientras está abierta.

## Backend

El proyecto enlazado a `IronLog_DB` usa cinco pestañas. El endpoint permite abrir el enlace a cualquiera y exige la clave para leer, actualizar o descargar fotos. Cada foto se guarda en Drive sin cambiar sus permisos. La URL de Drive se registra en la hoja y JIM recupera el archivo mediante su endpoint autenticado. Cada sesión y serie se sincroniza mediante su identificador, lo que permite reintentar sin duplicar filas. Cuando dos dispositivos editan el mismo registro, prevalece la última escritura sincronizada.

Para replicar el proyecto, ejecuta `clasp create --type sheets --title IronLog_DB` en `backend/` de una copia de trabajo, restaura el manifiesto de este repositorio y crea `Config.gs` con las constantes `JIM_SHEET` (ID de la hoja) y `JIM_KEY` (64 caracteres hexadecimales aleatorios). Ejecuta `clasp push` y `clasp deploy`. En el editor de Apps Script ejecuta `initialize` con la cuenta propietaria para autorizar Sheets y Drive. Usa la URL `/exec` en `docs/config.js`. Las credenciales y el archivo de vinculación de clasp están excluidos de Git.

Para probar localmente, ejecuta `python -m http.server 8781 --directory docs` desde la raíz y abre `http://localhost:8781`. Usa un servidor HTTP para que funcionen los módulos y el service worker.

## Biblioteca y rutinas

Las rutinas nuevas guardan un objeto JSON de identificadores y objetivos en `series_objetivo`. Las rutinas anteriores siguen aceptando su número global. La columna `eliminado` de `Ejercicios` y `Rutinas` se añade al sincronizar. El borrado se sincroniza como marca en la fila para conservar el detalle de sesiones anteriores y evitar que una edición offline antigua restaure el registro.

## Tipos de serie

En un entrenamiento, pulsa la insignia de la primera columna para clasificar o eliminar una serie. `Historial.tipo_serie` guarda `normal`, `calentamiento`, `fallo` o `drop`. Las filas antiguas sin valor se leen como normales. El calentamiento aporta volumen y queda fuera del recuento efectivo, los récords y la evolución de marcas.

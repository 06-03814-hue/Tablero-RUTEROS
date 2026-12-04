# Tablero de producción · RUTEROS (Owl Project)

Tablero de seguimiento de solo lectura. Todo el equipo ve los mismos datos, que viven en `tareas.json`. Solo quien tenga acceso de escritura al repositorio puede cambiarlos.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Página del tablero |
| `style.css` | Estilos |
| `script.js` | Lee `tareas.json` y dibuja estadísticas, progreso por integrante, filtros, tablero y CSV |
| `tareas.json` | **Fuente de datos compartida.** Es lo único que se edita para actualizar el tablero |
| `migrar.html` | Herramienta del administrador para convertir datos antiguos (localStorage) al formato de `tareas.json` |

Todas las rutas son relativas, así que funciona igual en `https://usuario.github.io/repositorio/` que en una carpeta local.

## Publicar en GitHub Pages (una sola vez)

1. Crea un repositorio en GitHub y sube estos cinco archivos a la raíz.
2. En GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
3. Elige la rama `main` y la carpeta `/ (root)`, y guarda.
4. Espera uno o dos minutos. El enlace aparece en esa misma pantalla: `https://TU-USUARIO.github.io/NOMBRE-DEL-REPOSITORIO/`.
5. Comparte ese enlace con el equipo.

El repositorio puede ser público o privado según tu plan de GitHub. Ten en cuenta que, en un sitio de GitHub Pages público, cualquier persona con el enlace puede ver el tablero.

## Actualizar los datos

1. Abre `tareas.json` en VS Code.
2. Cambia lo que necesites (ejemplos abajo).
3. Actualiza el campo `"actualizado"` con la fecha de hoy (`"2026-12-10"`) o con fecha y hora (`"2026-12-10T18:30"`). Es lo que muestra el indicador «Última actualización».
4. Guarda y publica:
   ```bash
   git add tareas.json
   git commit -m "Actualiza tareas"
   git push
   ```
5. En uno o dos minutos GitHub Pages publica el cambio. Si no se ve, recarga con `Ctrl+F5` o usa el botón **Recargar datos**.

### Formato de `tareas.json`

```json
{
  "actualizado": "2026-12-04",
  "equipo": [
    { "nombre": "Nombre Apellido", "rol": "Descripción breve" }
  ],
  "tareas": [
    {
      "id": "t1",
      "nombre": "Diseño de la combi",
      "descripcion": "",
      "categoria": "modelado 3D",
      "responsable": "Nombre Apellido",
      "fecha": "2026-12-17",
      "estado": "en-proceso",
      "prioridad": "alta",
      "porConfirmar": false
    }
  ]
}
```

Valores permitidos:

- `estado`: `pendiente`, `en-proceso`, `bloqueada`, `terminada`
- `categoria`: `programación`, `modelado 3D`, `ilustración`, `diseño`, `audio`, `documentación`, `producción`
- `prioridad`: `baja`, `media`, `alta`
- `fecha`: `AAAA-MM-DD`, o `""` si no hay fecha
- `responsable`: debe coincidir exactamente con un `nombre` de la lista `equipo`
- `id`: único para cada tarea
- `porConfirmar`: `true` muestra la marca «Estado por confirmar»; ponlo en `false` cuando el estado sea real

Para agregar una tarea, copia un bloque completo de `tareas`, cámbiale el `id` y los datos, y separa los bloques con comas. Para eliminarla, borra su bloque completo.

Si una tarea tiene un valor no permitido, el tablero la omite y muestra un aviso amarillo con el motivo. Si el archivo completo es inválido o falta, muestra un aviso rojo con el error.

Las tareas **atrasadas** se calculan con la fecha del dispositivo de quien abre la página: una tarea con fecha anterior a hoy que no está terminada.

## Probar en tu computadora

El navegador bloquea la lectura de `tareas.json` si abres `index.html` con doble clic. Usa un servidor local:

- **VS Code:** instala la extensión *Live Server*, clic derecho en `index.html` → *Open with Live Server*.
- **Terminal:** dentro de la carpeta, `python3 -m http.server 8000` y abre `http://localhost:8000`.

## Migrar datos que estaban en localStorage

La versión anterior guardaba los cambios solo en el navegador de quien los hizo. Para pasarlos a `tareas.json`:

1. En el tablero anterior: **Configuración → Exportar tareas.json** (descarga el archivo ya en el formato nuevo).
2. Reemplaza `tareas.json` del repositorio con ese archivo, o ábrelo para copiar solo las tareas.
3. Alternativa: abre `migrar.html` (con el servidor local), pega o elige el JSON antiguo y pulsa **Convertir**. Conserva todos los campos de cada tarea sin modificarlos y pone en `actualizado` la fecha y hora de la conversión.

`migrar.html` solo lee `localStorage` del mismo navegador y la misma dirección web donde se usó el tablero anterior; por eso el camino 1 es el más fiable. Puedes borrar `migrar.html` del repositorio cuando termines.

## Qué se quitó de la versión anterior

Crear, editar y eliminar tareas, cambiar el estado desde la tarjeta, arrastrar tarjetas y restablecer datos de ejemplo. Se conservan los indicadores, el progreso por integrante, los filtros, el tablero Kanban y la exportación a CSV.

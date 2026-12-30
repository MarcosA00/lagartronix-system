# Guía técnica de CRITLA

## Instalación

El proyecto usa Nuxt 3.21.11, Vue 3.5.48, TypeScript, Nitro y Prisma 6.19.2 con MySQL. La instalación local se verificó con Node.js 24.16 y MySQL 8.4.3. Instala las dependencias con `npm ci` para usar las versiones fijadas en el archivo de bloqueo.

### MySQL en Windows con Laragon

Sigue el [inicio rápido](../README.md#inicio-rápido-en-windows). Si los binarios están en otra ruta, indica la carpeta que contiene `mysqld.exe` y `mysqladmin.exe`.

```powershell
./scripts/local.ps1 -Bin 'C:/ruta/mysql/bin'
```

En la primera ejecución, el script crea la base `critla` en `127.0.0.1:33317`, guarda los datos en `.local/mysql` y crea el archivo `.env`. La clave inicial del juez queda en `.local/clave-juez.txt`. El archivo `.local/provisioned.sql` contiene credenciales de la instancia. Mantén estos archivos fuera del repositorio y del directorio web.

### Instancia MySQL existente

Crea una base MySQL con `utf8mb4` y un usuario con acceso a ese esquema. Configura `.env` en la raíz del proyecto con los valores de tu entorno.

```dotenv
DATABASE_URL="mysql://usuario:clave_codificada@127.0.0.1:3306/critla"
ADMIN_HASH="sal_hex:hash_hex"
```

Codifica los caracteres reservados de la contraseña en `DATABASE_URL`. Para crear `ADMIN_HASH` en PowerShell 7, elige la clave del juez cuando se solicite. Copia únicamente el valor generado a `.env` y guarda la clave en privado.

```powershell
Read-Host 'Clave del juez' -MaskInput | node -e 'const c = require("node:crypto"); const pass = require("node:fs").readFileSync(0, "utf8").trim(); const salt = c.randomBytes(16).toString("hex"); console.log(salt + ":" + c.scryptSync(pass, salt, 64).toString("hex"));'
```

Aplica las migraciones con `npm exec -- prisma migrate deploy` y ejecuta `npm run build`. Configura `HOST` y `PORT` antes de arrancar con `npm start`. Para desarrollo usa `npm run dev`. En Windows puedes invocar `npm.cmd` con los mismos argumentos.

### Importar la base inicial para despliegue

El [archivo SQL de CRITLA](../database/critla-inicial.sql) se exportó desde un esquema recién migrado en MySQL 8.4.3. Incluye las tablas, el historial de Prisma y la fila de control con revisión cero. El juez registra los eventos y robots desde el panel tras el despliegue.

1. Crea un esquema **vacío** con `utf8mb4` y asigna un usuario con permisos para importarlo. El archivo se carga en el esquema que selecciones y admite el nombre de base asignado por tu proveedor.
2. Selecciona ese esquema en phpMyAdmin y carga `database/critla-inicial.sql` con **Importar**. También puedes usar el cliente de MySQL desde la raíz del proyecto con este comando en Linux. Cambia `usuario` y `critla` por los valores del servidor.

   ```bash
   mysql --default-character-set=utf8mb4 -h 127.0.0.1 -u usuario -p critla < database/critla-inicial.sql
   ```

3. Configura `DATABASE_URL` con el esquema importado y genera `ADMIN_HASH` con una clave propia del despliegue. Ejecuta `npm exec -- prisma migrate status` para comprobar el historial. Usa `npm exec -- prisma migrate deploy` en actualizaciones posteriores para aplicar las migraciones pendientes.

### Reinicio local

Si la instancia MySQL de CRITLA está detenida, inicia primero `./scripts/local.ps1`. Ejecuta este bloque desde la raíz para usar el build existente y conservar las rutas de `.env` y `.snapshots`.

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '3177'
npm.cmd start
```

Si MySQL no inicia, revisa el archivo `.err` en `.local/mysql`. Si la API devuelve un error de base de datos, comprueba que `DATABASE_URL` corresponda a la instancia en ejecución y que el esquema tenga las migraciones aplicadas. Si el panel devuelve `403`, comprueba que la URL abierta en el navegador coincida con el origen configurado. El puerto forma parte del origen.

## Componentes y datos

| Ruta                                                    | Responsabilidad                                                                                                        |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [pages/index.vue](../pages/index.vue)                   | Clasificación pública, llaves, combates, participantes y proyección.                                                   |
| [pages/admin.vue](../pages/admin.vue)                   | Panel del juez e importación de inscripciones.                                                                         |
| [lib/engine.ts](../lib/engine.ts)                       | Valida el reglamento y calcula rondas, marcadores válidos, avances y posiciones a partir de las siembras y resultados. |
| [server/api/admin.post.ts](../server/api/admin.post.ts) | Sesión del juez, comandos validados, control de revisión y auditoría.                                                  |
| [server/utils/store.ts](../server/utils/store.ts)       | Lee MySQL, prepara el estado público y publica el JSON.                                                                |
| [prisma/schema.prisma](../prisma/schema.prisma)         | Modelo relacional y restricciones.                                                                                     |
| [prisma/migrations](../prisma/migrations)               | Migraciones aplicadas por Prisma.                                                                                      |
| [fixtures/torneo.json](../fixtures/torneo.json)         | Datos de la demostración inicial para consulta local. El sitio actual consume la publicación oficial.                  |

`Event` agrupa las categorías y fija el número de dohyos. `Category` guarda el formato y el reglamento. `Player` registra a los robots en orden de siembra. `Game` identifica un cruce iniciado por categoría y número, y guarda el dohyo, las siembras de sus participantes y el marcador cuando se confirma. `Control` lleva la revisión oficial y la publicada. `Audit` guarda los cambios y `Session` almacena las sesiones del juez.

Los números de combate y el avance se reconstruyen de forma determinista. Mantén estable el algoritmo de cruces durante un torneo iniciado, ya que los resultados se asocian al número del combate y a los participantes según su siembra.

## Escritura y publicación de resultados

1. El panel envía la acción con la revisión que conoce y un identificador único. Una transacción de MySQL guarda el cambio, incrementa la revisión y registra la auditoría.
2. Tras confirmar la transacción, la aplicación recalcula las categorías iniciadas. Escribe un archivo temporal y lo renombra como `.snapshots/current.json`. MySQL sigue siendo la fuente oficial.
3. `GET /api/snapshot` sirve ese JSON desde disco. La vista pública solicita el archivo completo cada 15 segundos y conserva la última vista cargada si se pierde la conexión.
4. Si falla la publicación tras guardar el cambio, el panel muestra la diferencia de revisiones. Con **Reintentar** se vuelve a generar el archivo desde MySQL.

### API administrativa

`POST /api/admin` recibe JSON con el encabezado `x-critla: 1` y un `Origin` que coincide con el origen permitido. El acceso usa una cookie de sesión que expira a las ocho horas. Las mutaciones auditadas también requieren `version` y un `requestId` UUID. Ante un `409`, carga la revisión actual con `read` antes de enviar un nuevo cambio.

| Acciones                             | Campos específicos                                                                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `login`, `logout`, `read`, `publish` | `login` recibe `password`. Las demás usan la sesión.                                                                                                            |
| `event`, `close`                     | `event` recibe `name` y `arenas`. `close` recibe el ID del evento como `id`.                                                                                    |
| `category`, `players`                | `category` recibe `eventId`, `name` y `rules`. `players` recibe el ID de categoría como `id` y una lista `players` con `name` y `school`.                       |
| `start`, `advance`, `resolve`        | Reciben el ID de categoría como `id`. `resolve` recibe además `priority` con las siembras desde cero y `reason`.                                                |
| `fight`, `score`                     | Reciben el ID de categoría como `id` y el número de combate como `number`. `fight` recibe `arena`. `score` recibe `x` y `y` y exige `reason` para correcciones. |

El esquema exacto del reglamento se define en [lib/engine.ts](../lib/engine.ts). Las reglas del panel se explican en el [manual del juez](../OPERACION.md#configurar-el-evento-y-las-categorías).

## Pruebas

```powershell
npm.cmd test
npm.cmd run typecheck
```

Para la integración necesitas el build de Nuxt, una base de pruebas independiente llamada `critla_test` con las migraciones aplicadas y una clave en `.local/clave-juez.txt` que corresponda a `ADMIN_HASH` en `.env`. Guarda la conexión de pruebas como `TEST_DATABASE_URL` en `.local/test.env`. La integración levanta una instancia temporal en el puerto `34192` y añade datos de prueba en ese esquema.

```powershell
npm.cmd run build
node --env-file=.env --env-file=.local/test.env tests/integration.mjs
```

Para incluir el recorrido en navegador, instala Microsoft Edge y configura `$env:BROWSER_TEST = '1'` antes del comando de integración. La prueba recorre el acceso, el registro de un resultado y su consulta pública.

## Preparación para el evento

Configura `ADMIN_ORIGIN` con el origen HTTPS exacto del sitio, incluido el puerto si corresponde y sin barra final. Usa un proxy con límite de tamaño de solicitud y mantén MySQL en una red privada. Respalda MySQL, comprueba la restauración y valida la carga del público en el servidor que alojará el evento. El JSON público es regenerable con los datos oficiales. En liga y grupos, el calendario se limita a un producto de 100,000 entre número de robots, tamaño máximo de grupo y vueltas. Para una liga, el tamaño del grupo equivale al total de robots.

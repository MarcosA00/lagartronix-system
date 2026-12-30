# Manual del juez

Abre el [panel del juez](http://127.0.0.1:3177/admin) y entra con la clave de superadministrador. En una instalación creada con el script de Windows, la clave está en `.local/clave-juez.txt`. Para preparar o reiniciar el servicio, consulta el [inicio rápido](README.md#inicio-rápido-en-windows) y la [guía técnica](docs/TECNICA.md#reinicio-local).

## Configurar el evento y las categorías

1. En **Crear evento**, escribe un nombre único e indica cuántos dohyos (áreas de combate) estarán disponibles.
2. Selecciona el evento y abre **Nueva categoría**. Define el formato, la meta de victorias y los puntos otorgados por victoria, derrota y empate. Aplica el reglamento del evento. Los valores iniciales del formulario son ejemplos.
3. Para ligas y grupos, elige el número de vueltas y el criterio que se aplica cuando dos robots tienen los mismos puntos. Puedes usar diferencia de marcador, victorias o puntos a favor. En grupos también debes definir el número de grupos. Si habrá eliminatorias, indica cuántos robots avanzan de cada grupo.
4. Para eliminación directa puedes activar el combate por el tercer puesto. En doble eliminación, al activar el reinicio se juega una segunda final si el robot de la llave inferior gana la primera.
5. Revisa los valores antes de guardar. El panel bloquea la edición de los parámetros al crear la categoría.

Una meta de `2` admite un marcador de `2–0` o `2–1`, con cualquiera de los robots como ganador. Usa una meta de `0` para puntaje libre. Con puntaje libre puedes permitir empates en liga y grupos. Una eliminatoria siempre exige un ganador.

## Importar e iniciar

La categoría requiere al menos dos robots. Los formatos con grupos exigen al menos dos robots por grupo y, si hay eliminatorias, cupos suficientes en cada uno.

- Introduce dos columnas de texto, robot e institución, sin encabezado. Puedes pegar el contenido o subir un CSV o XLSX de hasta 1 MB. CSV admite coma, punto y coma o tabulador. XLSX toma la primera hoja y requiere celdas de texto en ambas columnas.
- Usa un nombre único por robot dentro de la categoría y conserva el mismo nombre si participa en varias categorías del evento. El panel usa el nombre para detectar combates simultáneos.
- Ordena la lista por siembra. En grupos, el sistema asigna a los robots sucesivamente al grupo 1, al grupo 2 y así hasta volver al primero.

```csv
Volt-X,TecNM Tlalnepantla
Raptor,IPN
```

Pulsa **Validar y guardar lista** y confirma el reemplazo de la lista provisional. Después pulsa **Iniciar y publicar lista guardada**. El sistema utiliza la última lista guardada, cierra inscripciones y hace visible la categoría. Los pases libres avanzan al robot sin registrar un combate ni sumar puntos.

## Operar los combates

1. Selecciona un combate **Listo**, elige un dohyo y pulsa **Iniciar combate**. Un cruce **Pendiente** requiere que se resuelvan sus plazas. El panel bloquea un dohyo ocupado o un robot que ya está compitiendo dentro del evento.
2. Abre el combate **En vivo**, escribe el marcador global y pulsa **Confirmar marcador**. La confirmación muestra los robots y el resultado que se guardará.
3. Comprueba que el combate figure como **Finalizado**. El dohyo queda disponible y el motor recalcula la clasificación y los cruces siguientes.
4. Si hay un empate sin resolver tras la liga o la fase de grupos, abre **Desempate pendiente**. Pulsa **Registrar desempate**, escribe todos los números de siembra en orden de prioridad y registra el motivo. La prioridad solo se aplica a empates en puntos y en el criterio elegido.
5. Para iniciar las eliminatorias después de grupos, pulsa **Aprobar eliminatorias** cuando terminen los combates de grupo y queden definidos los puestos de avance.

## Corregir y cerrar

Selecciona el combate **Finalizado**, captura el nuevo marcador e indica el motivo. La auditoría guarda el marcador anterior y la corrección. Se recalculan los cruces pendientes y se rechaza la corrección si cambiaría los participantes de un combate ya iniciado. Corregir un resultado antes de avanzar invalida un desempate manual previo. Tras el avance, se bloquean las correcciones de la fase de grupos.

Pulsa **Cerrar evento** cuando terminen sus categorías. Si una liga termina con empate en el primer puesto, resuélvelo antes de cerrar para que el sistema pueda declarar un campeón. El evento cerrado sigue disponible para el público y queda bloqueado para cambios. El panel muestra las últimas 40 acciones de auditoría. El historial completo se conserva en MySQL.

## Resolver problemas en el panel

| Mensaje o situación                             | Acción del juez                                                                                                       |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Publicación pendiente · Reintentar**          | Pulsa **Reintentar** para volver a publicar el estado guardado en MySQL.                                              |
| **Hay una revisión más reciente**               | Pulsa **Actualizar**, revisa el estado del combate y vuelve a confirmar si corresponde.                               |
| **Dohyo ocupado** o **Robot ocupado**           | Revisa la lista de dohyos y los combates en curso.                                                                    |
| **La corrección afectaría al combate iniciado** | Revisa el número de combate indicado. La versión actual requiere conservar los participantes de los cruces iniciados. |
| **Aún no hay categorías publicadas**            | Confirma que la categoría se inició y que la revisión aparece como **Publicado** en el panel.                         |

La vista pública permite elegir evento y categoría, buscar un robot o institución y abrir el historial de un robot. Para mostrar resultados en una pantalla del recinto, usa **Proyección**.

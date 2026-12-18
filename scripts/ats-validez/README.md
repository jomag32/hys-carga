# ATS con validez (1 a 5 días corridos) y varios ATS por día y sector — preparado para revisión

Estado: **preparado, NO aplicado**. Nada se escribió en Odoo de producción, no hay deploy de hys-carga ni del tablero,
y no se envió ningún aviso a Fiama Miños.

## Definiciones de Jorge (18/12/2026)
1. El día en que se hace el ATS cuenta dentro de los días que cubre.
2. El encargado elige los días de validez, máximo 5 (ej.: lunes a viernes inclusive).
3. Días corridos.
4. Al vencer queda registrado, se muestra como vencido, se avisa a Fiama Miños y no se puede utilizar.
5. Se quita el bloqueo para que el encargado pueda cargar más de un ATS por día y por sector.

Regla: vencimiento = fecha del turno + (días elegidos − 1). Lunes 21/12 con 5 días → «Válido desde 21/12/2026 hasta 25/12/2026».
Queda vencido desde el día siguiente al vencimiento (hora de Argentina, UTC−3).

## App hys-carga (esta rama)
- `vistas/f08-ats-turno.js`: selector «¿Cuántos días vale este ATS?» (1 a 5, por defecto 1 día) con el mismo estilo de botones,
  aviso «Válido desde … hasta …», fila «Validez» en el resumen. Se quitó el bloqueo D-09 de la pantalla; si el turno ya tiene ATS
  aparece solo un aviso informativo «Podés cargar otro si hace falta». Se mantiene el aviso de reemplazo tras «No autorizado» (D-10).
- `backend/ats.js`: valida 1..5 (si no viene, app vieja = 1 día); guarda `x_dias_validez` y `x_fecha_vencimiento` solo si Odoo ya
  tiene esos campos (si no, crea el ATS como antes). Se quitó el 409 de D-09. La protección contra doble envío del mismo formulario
  sigue (clave de envío `idempotency_key`, en memoria y en Odoo). «Reemplaza al ATS» solo si el último ATS del turno quedó «No autorizado».
  `GET /api/v1/ats?sector=&fecha=` devuelve los ATS del sector que cubren esa fecha (también los cargados antes y todavía vigentes),
  con validez y si están vencidos.
- `componentes/pdf-ats.js`, `componentes/asistente.js`, `app.js`: muestran la validez y «Vencido: ya no se puede utilizar».
- `sw.js` / `componentes/version.js`: versión 2026-12-18.1.

## Odoo (scripts en `scripts/ats-validez/`, NO ejecutados en producción)
- `backup-ats-validez-antes.json`: respaldo de solo lectura (18/12/2026) de vistas 8494, 8495, 8496, 8497, 8499, 8573, 8524,
  automatizaciones y acciones del ATS y cron. `antes/` = vistas actuales; `propuesto/` = vistas con validez.
- `odoo-ats-validez.py`: dry-run por defecto. `--apply` y `--rollback` quedan bloqueados salvo `HYS_ATS_VALIDEZ_OK_JORGE=si`.
- Campos nuevos en `x_hys_ats`: `x_dias_validez`, `x_fecha_vencimiento`, `x_validez_texto` (calculado), `x_estado_validez`
  (calculado: vigente/vencido), `x_aviso_vencimiento_el`.
- Automatización «HyS · R-ATS-3 Validez del ATS»: valida 1..5 y calcula el vencimiento.
- Cron diario «HyS · R-ATS-VEN Aviso de ATS vencidos a Fiama» (se crea INACTIVO): actividad «ATS vencido …» para el usuario 33
  (FIAMA MIÑOS), una sola vez por ATS. Respeta «Pausar avisos de ATS». Solo ATS con validez cargada.
- Vistas: formulario (cinta y aviso «Vencido», campos de validez), lista (columnas y gris si vencido), kanban (etiqueta «Vencido»),
  búsqueda (filtros Vigentes / Vencidos), PDF 8524 (fila «Validez» y «VENCIDO: ya no se puede utilizar»).

## ATS anteriores (sin validez cargada)
Se leen igual que siempre. Se tratan como validez de 1 día: valen solo su «Fecha del turno» y figuran vencidos desde el día siguiente.
No se modifican ni se rellenan. No generan aviso a Fiama (el cron solo mira ATS con días cargados).

## Orden sugerido para aplicar (después del OK de Jorge)
1. Respaldo nuevo: `python3 odoo-ats-validez-backup.py`.
2. Odoo: campos, automatización, cron inactivo y vistas (`odoo-ats-validez.py --apply` con la variable de OK).
3. Backend + app hys-carga (deploy manual en Render). Si se desplegara antes que Odoo, el ATS se crea igual pero sin guardar la validez.
4. Tablero dashboard-comercial-odoo (PR aparte).
5. Probar un ATS de prueba y recién después activar el cron de avisos.

## Vuelta atrás
- Odoo: `HYS_ATS_VALIDEZ_OK_JORGE=si python3 odoo-ats-validez.py --rollback backup-ats-validez-antes.json` restaura las 5 vistas,
  desactiva la automatización R-ATS-3 y el cron de avisos. `--borrar-campos` además borra los campos nuevos (se pierden días y
  vencimientos cargados). Los ATS cargados no se tocan.
- hys-carga: volver a desplegar en Render el commit anterior de `main` (0fde63f) o revertir el merge de esta rama.
- Tablero: revertir el PR del tablero.

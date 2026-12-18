#!/usr/bin/env python3
"""HyS · ATS con validez (1 a 5 días corridos) — PREPARADO PARA REVISIÓN, NO EJECUTADO EN PRODUCCIÓN.

Por defecto solo hace --dry-run (lecturas). Para aplicar hace falta, además de --apply, la variable
HYS_ATS_VALIDEZ_OK_JORGE=si (se pondría recién cuando Jorge dé el OK).

Qué haría al aplicar (en este orden):
 1. Respaldo JSON (vistas, automatizaciones, acciones, cron) con odoo-ats-validez-backup.py.
 2. Campos nuevos en x_hys_ats:
      x_dias_validez        entero   «Días de validez» (1 a 5). Vacío en los ATS anteriores = 1 día.
      x_fecha_vencimiento   fecha    «Vence el» = fecha + (días − 1), guardada. La calcula la automatización.
      x_validez_texto       texto    calculado, no guardado: «Válido desde dd/mm/aaaa hasta dd/mm/aaaa».
      x_estado_validez      texto    calculado, no guardado: «vigente» / «vencido» (según hoy en Argentina).
      x_aviso_vencimiento_el fecha-hora «Aviso de vencimiento a Fiama» (evita avisar dos veces).
 3. Automatización «HyS · R-ATS-3 Validez del ATS» (al crear o modificar): valida 1..5 y calcula el vencimiento.
 4. Acción + cron diario «HyS · R-ATS-VEN Aviso de ATS vencidos a Fiama»: crea una actividad «ATS vencido …»
    para el usuario 33 (FIAMA MIÑOS) una sola vez por ATS. Se crea INACTIVO para revisarlo antes de encenderlo.
    Solo avisa ATS con validez cargada (x_dias_validez > 0): los 97 ATS anteriores no generan avisos atrasados.
 5. Vistas: formulario 8494, lista 8495, kanban 8496, búsqueda 8499 y PDF 8524 (archivos en propuesto/).
No toca permisos, grupos ni reglas de acceso. No borra ni modifica ATS existentes.

Uso:
  python3 odoo-ats-validez.py                      # dry-run
  HYS_ATS_VALIDEZ_OK_JORGE=si python3 odoo-ats-validez.py --apply
  HYS_ATS_VALIDEZ_OK_JORGE=si python3 odoo-ats-validez.py --rollback backup-ats-validez-antes.json [--borrar-campos]
"""
from __future__ import annotations
import json, os, sys, xmlrpc.client
from datetime import datetime

ARGS = sys.argv[1:]
APPLY = "--apply" in ARGS
ROLLBACK = next((ARGS[i + 1] for i, a in enumerate(ARGS) if a == "--rollback" and i + 1 < len(ARGS)), None)
BORRAR_CAMPOS = "--borrar-campos" in ARGS
if (APPLY or ROLLBACK) and os.environ.get("HYS_ATS_VALIDEZ_OK_JORGE") != "si":
    sys.exit("Bloqueado: falta el OK de Jorge (HYS_ATS_VALIDEZ_OK_JORGE=si). No se escribió nada.")

U = "https://cooperativa-de-trabajo-el-sol.odoo.com"; D = "cooperativa-de-trabajo-el-sol"; UID = 2
K = os.environ["ODOO_API_KEY_ADMIN_ARME"].strip()
_m = xmlrpc.client.ServerProxy(U + "/xmlrpc/2/object", allow_none=True)
ESCRITURA = {"create", "write", "unlink"}
def c(mo, me, *a, **kw):
    if me in ESCRITURA and not (APPLY or ROLLBACK):
        raise RuntimeError("dry-run: escritura bloqueada " + me)
    return _m.execute_kw(D, UID, K, mo, me, list(a), kw)

AQUI = os.path.dirname(os.path.abspath(__file__))
MODELO = "x_hys_ats"
AUTO_NOMBRE = "HyS · R-ATS-3 Validez del ATS"
CRON_NOMBRE = "HyS · R-ATS-VEN Aviso de ATS vencidos a Fiama"
FIAMA_UID = 33
VISTAS = [8494, 8495, 8496, 8499, 8524]

COMPUTE_TEXTO = """for r in self:
    desde = r.x_fecha
    if not desde:
        r['x_validez_texto'] = False
        continue
    dias = r.x_dias_validez if r.x_dias_validez and r.x_dias_validez >= 1 else 1
    hasta = r.x_fecha_vencimiento or (desde + datetime.timedelta(days=dias - 1))
    r['x_validez_texto'] = 'Válido desde %s hasta %s' % (desde.strftime('%d/%m/%Y'), hasta.strftime('%d/%m/%Y'))
"""
COMPUTE_ESTADO = """hoy = datetime.datetime.utcnow() - datetime.timedelta(hours=3)
hoy = hoy.date()
for r in self:
    desde = r.x_fecha
    if not desde:
        r['x_estado_validez'] = False
        continue
    dias = r.x_dias_validez if r.x_dias_validez and r.x_dias_validez >= 1 else 1
    hasta = r.x_fecha_vencimiento or (desde + datetime.timedelta(days=dias - 1))
    r['x_estado_validez'] = 'vencido' if hasta < hoy else 'vigente'
"""
CODE_AUTO = """# HyS · R-ATS-3 · v1 (18/12/2026) · validez del ATS: 1 a 5 días CORRIDOS contando el día de la fecha.
# Vence = fecha + (días − 1). Lunes con 5 días → vale de lunes a viernes inclusive. Sin días (ATS anteriores) = 1 día.
for a in records:
    dias = a.x_dias_validez or 0
    if dias and (dias < 1 or dias > 5):
        raise UserError('La validez del ATS tiene que ser de 1 a 5 días corridos.')
    if a.x_fecha:
        nuevo = a.x_fecha + datetime.timedelta(days=(dias if dias >= 1 else 1) - 1) if dias else False
        if (a.x_fecha_vencimiento or False) != nuevo:
            a.with_context(hys_validez_sync=True).write({'x_fecha_vencimiento': nuevo})
"""
CODE_CRON = """# HyS · R-ATS-VEN · v1 (18/12/2026) · ATS vencido: queda registrado, se muestra vencido, ya no se puede utilizar
# y se avisa UNA vez a Fiama Miños (usuario %d) con una actividad en el propio ATS. No borra ni archiva nada.
# Solo ATS con validez cargada (x_dias_validez > 0): los anteriores al cambio no generan avisos atrasados.
FIAMA = %d
hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=3)).date()
cfg = env['x_hys_config'].search([], limit=1)
if not (cfg and cfg.x_ats_avisos_pausados):
    ats = env['x_hys_ats'].search([('x_dias_validez', '>', 0), ('x_fecha_vencimiento', '!=', False),
                                   ('x_fecha_vencimiento', '<', hoy), ('x_aviso_vencimiento_el', '=', False)])
    for a in ats:
        a.activity_schedule('mail.mail_activity_data_todo', user_id=FIAMA, date_deadline=hoy,
            summary='ATS vencido %%s' %% (a.x_name or ''),
            note='[R-ATS-VEN] El ATS venció el %%s (%%s). Queda registrado pero ya no se puede utilizar: si la tarea sigue, hay que hacer un ATS nuevo.'
                 %% (a.x_fecha_vencimiento.strftime('%%d/%%m/%%Y'), a.x_validez_texto or ''))
        a.write({'x_aviso_vencimiento_el': datetime.datetime.utcnow()})
""" % (FIAMA_UID, FIAMA_UID)

def log(msg): print(("APPLY  " if APPLY else "ROLLBACK  " if ROLLBACK else "WOULD  ") + msg)

def modelo_id():
    return c("ir.model", "search_read", [["model", "=", MODELO]], fields=["id"])[0]["id"]

def campo(nombre):
    r = c("ir.model.fields", "search_read", [["model", "=", MODELO], ["name", "=", nombre]], fields=["id", "name"])
    return r[0]["id"] if r else None

def rollback(path):
    b = json.load(open(path))
    for v in b["vistas"]:
        if v["id"] in VISTAS:
            log("restaurar vista %s %s" % (v["id"], v["name"]))
            if ROLLBACK:
                c("ir.ui.view", "write", [v["id"]], {"arch_db": v["arch_db"]})
    for modelo, nombre in (("base.automation", AUTO_NOMBRE),):
        ids = [r["id"] for r in c(modelo, "search_read", [["name", "=", nombre]], fields=["id"], context={"active_test": False})]
        if ids:
            log("desactivar (o borrar) automatización %s %s" % (nombre, ids))
            if ROLLBACK:
                c(modelo, "write", ids, {"active": False})
    crons = [r["id"] for r in c("ir.cron", "search_read", [["name", "=", CRON_NOMBRE]], fields=["id"], context={"active_test": False})]
    if crons:
        log("desactivar cron %s" % crons)
        if ROLLBACK:
            c("ir.cron", "write", crons, {"active": False})
    if BORRAR_CAMPOS:
        for n in ["x_estado_validez", "x_validez_texto", "x_aviso_vencimiento_el", "x_fecha_vencimiento", "x_dias_validez"]:
            fid = campo(n)
            if fid:
                log("borrar campo %s (id %s) — se pierden los días/vencimientos cargados" % (n, fid))
                if ROLLBACK:
                    c("ir.model.fields", "unlink", [fid])
    else:
        log("los campos nuevos se dejan (no molestan con las vistas restauradas); --borrar-campos los elimina")
    # Código: volver a desplegar el commit anterior de hys-carga y de dashboard-comercial-odoo (ver ROLLBACK.md).

def main():
    if ROLLBACK:
        return rollback(ROLLBACK)
    mid = modelo_id()
    print("modelo x_hys_ats id", mid, "| ATS:", c("x_hys_ats", "search_count", [], context={"active_test": False}))
    campos = [
        {"name": "x_dias_validez", "field_description": "Días de validez", "ttype": "integer",
         "help": "Días corridos que vale el ATS, contando el día de la fecha. De 1 a 5. Vacío = 1 día."},
        {"name": "x_fecha_vencimiento", "field_description": "Vence el", "ttype": "date", "readonly": True,
         "help": "Último día en que el ATS vale (incluido)."},
        {"name": "x_validez_texto", "field_description": "Validez", "ttype": "char", "store": False, "readonly": True,
         "compute": COMPUTE_TEXTO, "depends": "x_fecha,x_dias_validez,x_fecha_vencimiento"},
        {"name": "x_estado_validez", "field_description": "Estado de validez", "ttype": "char", "store": False, "readonly": True,
         "compute": COMPUTE_ESTADO, "depends": "x_fecha,x_dias_validez,x_fecha_vencimiento"},
        {"name": "x_aviso_vencimiento_el", "field_description": "Aviso de vencimiento a Fiama", "ttype": "datetime", "readonly": True},
    ]
    for f in campos:
        existe = campo(f["name"])
        log("campo %s (%s)%s" % (f["name"], f["ttype"], " — ya existe, no se toca" if existe else ""))
        if APPLY and not existe:
            c("ir.model.fields", "create", [{**f, "model_id": mid, "model": MODELO, "state": "manual"}])
    autos = c("base.automation", "search_read", [["name", "=", AUTO_NOMBRE]], fields=["id"], context={"active_test": False})
    log("automatización «%s»%s" % (AUTO_NOMBRE, " — ya existe" if autos else ""))
    if APPLY and not autos:
        sa = c("ir.actions.server", "create", [{"name": AUTO_NOMBRE + " (código)", "model_id": mid, "state": "code", "code": CODE_AUTO}])
        aid = c("base.automation", "create", [{"name": AUTO_NOMBRE, "model_id": mid, "trigger": "on_create_or_write", "action_server_ids": [(4, sa)]}])
        c("base.automation", "write", [aid], {"trigger_field_ids": [(6, 0, [x for x in (campo("x_dias_validez"), campo("x_fecha")) if x])]})
    crons = c("ir.cron", "search_read", [["name", "=", CRON_NOMBRE]], fields=["id"], context={"active_test": False})
    log("cron diario «%s» (se crea INACTIVO)%s" % (CRON_NOMBRE, " — ya existe" if crons else ""))
    if APPLY and not crons:
        c("ir.cron", "create", [{"name": CRON_NOMBRE, "model_id": mid, "state": "code", "code": CODE_CRON,
                                 "interval_number": 1, "interval_type": "days", "active": False, "user_id": UID}])
    for vid in VISTAS:
        arch = open(os.path.join(AQUI, "propuesto", "view_%d.xml" % vid)).read()
        log("vista %d ← propuesto/view_%d.xml (%d caracteres)" % (vid, vid, len(arch)))
        if APPLY:
            c("ir.ui.view", "write", [vid], {"arch_db": arch})
    print("Fin.", "Aplicado." if APPLY else "Dry-run: no se escribió nada en Odoo.")

main()

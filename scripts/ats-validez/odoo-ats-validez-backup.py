#!/usr/bin/env python3
"""HyS · ATS con validez — RESPALDO (solo lectura).
Guarda en un JSON las vistas del ATS (form 8494, list 8495, kanban 8496, calendar 8497, search 8499, Studio 8573,
PDF 8524), las automatizaciones y acciones de servidor del modelo x_hys_ats, los cron de ATS y los campos de validez
si ya existieran. No escribe nada en Odoo.
Uso: python3 odoo-ats-validez-backup.py [archivo.json]
Entorno: ODOO_API_KEY_ADMIN_ARME (nunca se imprime)."""
import json, os, sys, xmlrpc.client
from datetime import datetime

U = "https://cooperativa-de-trabajo-el-sol.odoo.com"; D = "cooperativa-de-trabajo-el-sol"; UID = 2
K = os.environ["ODOO_API_KEY_ADMIN_ARME"].strip()
m = xmlrpc.client.ServerProxy(U + "/xmlrpc/2/object", allow_none=True)
RO = {"search_read", "read", "fields_get", "search_count"}
def c(mo, me, *a, **k):
    assert me in RO, me
    return m.execute_kw(D, UID, K, mo, me, list(a), k)

VISTAS = [8494, 8495, 8496, 8497, 8499, 8573, 8524]
CAMPOS_NUEVOS = ["x_dias_validez", "x_fecha_vencimiento", "x_validez_texto", "x_estado_validez", "x_aviso_vencimiento_el"]
modelo = c("ir.model", "search_read", [["model", "=", "x_hys_ats"]], fields=["id"])[0]["id"]
out = {
    "generado": datetime.now().isoformat(timespec="seconds"),
    "vistas": c("ir.ui.view", "read", VISTAS, fields=["id", "name", "type", "arch_db", "active", "inherit_id", "write_date"]),
    "automatizaciones": c("base.automation", "search_read", [["model_id", "=", modelo]], fields=["id", "name", "trigger", "active", "action_server_ids"], context={"active_test": False}),
    "acciones_servidor": c("ir.actions.server", "search_read", [["model_id", "=", modelo]], fields=["id", "name", "state", "code", "base_automation_id"]),
    "crons": c("ir.cron", "search_read", [["name", "ilike", "ATS"]], fields=["id", "name", "active", "interval_number", "interval_type", "nextcall", "ir_actions_server_id"], context={"active_test": False}),
    "campos_validez": c("ir.model.fields", "search_read", [["model", "=", "x_hys_ats"], ["name", "in", CAMPOS_NUEVOS]], fields=["id", "name", "ttype"]),
    "cantidad_ats": c("x_hys_ats", "search_count", [], context={"active_test": False}),
}
dest = sys.argv[1] if len(sys.argv) > 1 else "backup-ats-validez-%s.json" % datetime.now().strftime("%Y%m%d-%H%M%S")
json.dump(out, open(dest, "w"), ensure_ascii=False, indent=1)
print("backup:", dest, "| vistas:", len(out["vistas"]), "| automatizaciones:", len(out["automatizaciones"]),
      "| acciones:", len(out["acciones_servidor"]), "| crons:", len(out["crons"]), "| campos de validez existentes:", [f["name"] for f in out["campos_validez"]],
      "| ATS:", out["cantidad_ats"])

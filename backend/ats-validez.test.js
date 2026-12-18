import test from "node:test";
import assert from "node:assert/strict";
import { crearAts, validarAts, vencimientoDe, validezAts } from "./ats.js";

// Validez del ATS (Jorge, 18/12/2026): 1 a 5 días corridos, contando el día de la fecha; vencido desde el día siguiente.
const AHORA = Date.parse("2026-12-21T09:00:00-03:00"); // lunes 21/12/2026
const TURNOS = [{ id: 1, x_name: "Jornada", x_codigo: "jornada", x_sector: "deposito", x_hora_inicio: 7, x_dias: "0,1,2,3,4,5,6", x_encargado_id: [17, "E"], x_autoriza_id: [18, "A"], x_codigo_ats: "ATS-DEP-001", x_secuencia: 10 }];
const ITEMS = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, x_codigo: "F08D-" + String(i + 1).padStart(2, "0"), x_name: "Control " + (i + 1), x_formulario: "F08_DEP",
  x_bloque: "Chequeo", x_critico: false, x_secuencia: (i + 1) * 10, x_admite_na: true, x_version: "v1" }));
const K = (n) => "6f1c2a9e-1111-4222-8333-" + String(n).padStart(12, "0");
const FOTO = "data:image/jpeg;base64,AAAA";
const SES = { inspector_id: 2 };

function armar({ previos = [], ahora = AHORA, conValidez = true } = {}) {
  const db = { x_hys_ats: previos.map((a) => ({ ...a })), x_hys_ats_linea: [] };
  const val = (r, c) => (Array.isArray(r[c]) ? r[c][0] : r[c]);
  const cumple = (r, [c, op, v]) => op === "=" ? val(r, c) === v : op === "<=" ? String(val(r, c)) <= v : op === ">=" ? String(val(r, c)) >= v : op === "in" ? v.includes(val(r, c)) : (() => { throw new Error(op); })();
  const ejecutar = async (m, met, args = [], kw = {}) => {
    if (met === "message_post") return true;
    if (met === "fields_get") return { x_sector: { selection: [["deposito", "D"]], type: "selection" }, ...(conValidez ? { x_dias_validez: { type: "integer" }, x_fecha_vencimiento: { type: "date" } } : {}) };
    if (met === "create") {
      const v = args[0][0];
      if (!conValidez && ("x_dias_validez" in v || "x_fecha_vencimiento" in v)) throw new Error("campo inexistente");
      const id = 100 + db.x_hys_ats.length;
      db.x_hys_ats.push({ ...v, id, x_name: "ATS-2026-" + String(id).padStart(5, "0"), x_linea_ids: [] });
      return [id];
    }
    const base = { x_hys_turno: TURNOS, x_hys_item_plantilla: ITEMS, x_hys_config: [{ x_ats_min_justif: 10 }], "hr.employee": [],
      x_hys_inspector: [{ id: 2, x_name: "Inspector", x_rol: "inspector", x_active: true, x_acceso_hys: true }], x_hys_ats: db.x_hys_ats }[m] || [];
    const dom = (args[0] || []).filter((d) => Array.isArray(d) && !["x_active", "active"].includes(d[0]));
    const r = base.filter((x) => dom.every((d) => cumple(x, d)));
    return kw.limit ? r.slice(0, kw.limit) : r;
  };
  return { api: crearAts(() => ({ ejecutar }), { departamentos: null, ahora: () => ahora, empresasIds: [], flagObra: false }), db };
}
function cuerpo(cambios = {}, clave = K(1)) {
  return { formulario: "F08", idempotency_key: clave, odoo: { model: "x_hys_ats", method: "create", vals: {
    x_sector: "deposito", x_turno_id: 1, x_fecha: "2026-12-21", x_fecha_hora_control: "2026-12-21T11:50:00.000Z",
    x_actividades: "Carga de camión", x_encargado_id: 17, x_autoriza_id: 18, x_fuera_rutina: "no", x_tarea_ids: [],
    x_dotacion: 4, x_charla_previa: true, x_resultado: "autorizado", x_firma_encargado: FOTO, x_firma_autoriza: FOTO, x_gps_estado: "denegado",
    x_linea_ids: ITEMS.map((it) => [0, 0, { x_item_codigo: it.x_codigo, x_respuesta: "si" }]), ...cambios } } };
}

test("vencimiento = fecha + (días − 1): lunes con 5 días vale de lunes a viernes", () => {
  assert.equal(vencimientoDe("2026-12-21", 1), "2026-12-21");
  assert.equal(vencimientoDe("2026-12-21", 3), "2026-12-23");
  assert.equal(vencimientoDe("2026-12-21", 5), "2026-12-25");
  assert.equal(vencimientoDe("2026-12-30", 5), "2027-01-03"); // cruza de mes y de año
});

test("ATS viejo sin validez cargada = 1 día (solo su fecha); vencido desde el día siguiente", () => {
  const viejo = { x_fecha: "2026-12-10" };
  assert.deepEqual(validezAts(viejo, "2026-12-10"), { desde: "2026-12-10", hasta: "2026-12-10", dias: 1, vencido: false, texto_validez: "Válido desde 10/12/2026 hasta 10/12/2026", sin_validez_cargada: true });
  assert.equal(validezAts(viejo, "2026-12-11").vencido, true);
  const nuevo = { x_fecha: "2026-12-21", x_dias_validez: 5, x_fecha_vencimiento: "2026-12-25" };
  assert.equal(validezAts(nuevo, "2026-12-25").vencido, false); // el viernes todavía vale
  assert.equal(validezAts(nuevo, "2026-12-26").vencido, true);
});

test("se guardan días y vencimiento; la respuesta trae «Válido desde … hasta …»", async () => {
  const { api, db } = armar();
  const r = await api.recibir(cuerpo({ x_dias_validez: 5 }), { sesion: SES });
  assert.equal(r.estado, 201);
  assert.equal(db.x_hys_ats[0].x_dias_validez, 5);
  assert.equal(db.x_hys_ats[0].x_fecha_vencimiento, "2026-12-25");
  assert.equal(db.x_hys_ats[0].__dias_validez, undefined);
  assert.equal(r.cuerpo.texto_validez, "Válido desde 21/12/2026 hasta 25/12/2026");
  assert.equal(r.cuerpo.validez_guardada, true);
});

test("sin días (app vieja) → 1 día; días fuera de 1..5 o no enteros → 422", async () => {
  const { api, db } = armar();
  await api.recibir(cuerpo(), { sesion: SES });
  assert.equal(db.x_hys_ats[0].x_dias_validez, 1);
  assert.equal(db.x_hys_ats[0].x_fecha_vencimiento, "2026-12-21");
  for (const [i, malo] of [0, 6, 2.5, "tres", -1].entries()) {
    await assert.rejects(api.recibir(cuerpo({ x_dias_validez: malo }, K(10 + i)), { sesion: SES }), (e) => e.estado === 422 && /de 1 a 5/.test(e.message));
  }
  const r = await api.recibir(cuerpo({ x_dias_validez: "3" }, K(20)), { sesion: SES });
  assert.equal(r.cuerpo.fecha_vencimiento, "2026-12-23");
});

test("Odoo todavía sin campos de validez: el ATS se crea igual y no se mandan campos inexistentes", async () => {
  const { api, db } = armar({ conValidez: false });
  const r = await api.recibir(cuerpo({ x_dias_validez: 5 }), { sesion: SES });
  assert.equal(r.estado, 201);
  assert.equal(r.cuerpo.validez_guardada, false);
  assert.equal(db.x_hys_ats.length, 1);
});

test("GET ATS del día: incluye los cargados antes que siguen vigentes y marca los vencidos", async () => {
  const { api } = armar({ ahora: Date.parse("2026-12-26T09:00:00-03:00"), previos: [
    { id: 1, x_name: "ATS-A", x_sector: "deposito", x_fecha: "2026-12-21", x_dias_validez: 5, x_fecha_vencimiento: "2026-12-25", x_turno_id: [1, "J"], x_resultado: "autorizado" },
    { id: 2, x_name: "ATS-B", x_sector: "deposito", x_fecha: "2026-12-23", x_dias_validez: 3, x_fecha_vencimiento: "2026-12-25", x_turno_id: [1, "J"], x_resultado: "autorizado" },
    { id: 3, x_name: "ATS-VIEJO", x_sector: "deposito", x_fecha: "2026-12-23", x_turno_id: [1, "J"], x_resultado: "autorizado" },
  ] });
  const viernes = await api.delDia("deposito", "2026-12-25");
  assert.deepEqual(viernes.map((a) => a.name), ["ATS-A", "ATS-B"]);
  assert.ok(viernes.every((a) => a.vencido === true));
  const miercoles = await api.delDia("deposito", "2026-12-23");
  assert.deepEqual(miercoles.map((a) => a.name), ["ATS-A", "ATS-B", "ATS-VIEJO"]);
  assert.equal(miercoles[0].texto_validez, "Válido desde 21/12/2026 hasta 25/12/2026");
});

test("validarAts no deja pasar el campo auxiliar al crear", () => {
  const turno = TURNOS[0];
  const { errores, vals } = validarAts(cuerpo({ x_dias_validez: 2 }), { turno, items: ITEMS, ahora: AHORA });
  assert.deepEqual(errores, []);
  assert.equal(vals.__dias_validez, 2);
});

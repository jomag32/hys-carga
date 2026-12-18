// Formularios ATS editables (x_hys_formulario, 27/11/2026): el catálogo y la validación usan el formulario de cada sector.
// Odoo simulado con datos de EJEMPLO (repo público).
import test from "node:test";
import assert from "node:assert/strict";
import { crearAts, leerFormulariosOdoo, leerSectoresOdoo } from "./ats.js";

const AHORA = Date.parse("2026-10-20T06:50:00-03:00");
const FOTO = "data:image/jpeg;base64,AAAA";
const mk = (pref, form, fid, n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: fid * 100 + i, x_codigo: `${pref}-${String(i + 1).padStart(2, "0")}`,
  x_name: `Control ${pref} ${i + 1}`, x_formulario: form, x_formulario_id: fid ? [fid, "F"] : false, x_bloque: "Chequeo", x_critico: i === 0,
  x_secuencia: (i + 1) * 10, x_admite_na: i !== 0, x_version: "v1", x_active: true, x_acceso_hys: true, ...extra }));
const FORMS = [{ id: 1, x_codigo: "F08_DEP", x_tipo: "ats", x_secuencia: 10 }, { id: 2, x_codigo: "F08_LOG", x_tipo: "ats", x_secuencia: 20 },
  { id: 3, x_codigo: "F08_OBRA", x_tipo: "ats", x_secuencia: 30 }, { id: 7, x_codigo: "F08_7", x_tipo: "ats", x_secuencia: 40 },
  { id: 4, x_codigo: "F03", x_tipo: "f03", x_secuencia: 50 }];
// F08_7 = copia de Depósito con un control menos y uno nuevo (sin selection vieja).
const ITEMS = [...mk("F08D", "F08_DEP", 1, 10), ...mk("F08L", "F08_LOG", 2, 10), ...mk("F08O", "F08_OBRA", 3, 10),
  ...mk("F08_7", false, 7, 9), { ...mk("F08_7X", false, 7, 1)[0], id: 799, x_codigo: "F08_7-10", x_name: "Control láser nuevo", x_critico: false, x_admite_na: true },
  { ...mk("F08_7Z", false, 7, 1)[0], id: 798, x_codigo: "F08_7-99", x_active: false },
  ...mk("F03", "F03", 4, 3)];
const SECT = [
  { id: 1, x_name: "Depósito Central", x_codigo: "deposito", x_plantilla: "F08_DEP", x_formulario_id: [1, "ATS Depósito"], x_requiere_ot: false, x_secuencia: 10, x_ambito: "ats", x_active: true, x_acceso_hys: true },
  { id: 2, x_name: "Logística", x_codigo: "logistica", x_plantilla: "F08_LOG", x_formulario_id: [2, "ATS Log"], x_requiere_ot: false, x_secuencia: 20, x_ambito: "ats", x_active: true, x_acceso_hys: true },
  { id: 4, x_name: "Corte Laser", x_codigo: "corte_laser", x_plantilla: "F08_DEP", x_formulario_id: [7, "ATS Corte"], x_requiere_ot: false, x_secuencia: 30, x_ambito: "ats", x_active: true, x_acceso_hys: true }];
const TURNOS = [
  { id: 1, x_name: "Jornada", x_codigo: "jornada", x_sector: "deposito", x_sector_id: [1, "D"], x_hora_inicio: 7, x_dias: "0,1,2,3,4", x_encargado_id: [17, "E"], x_autoriza_id: [18, "G"], x_codigo_ats: "ATS-DEP-001", x_secuencia: 10, x_active: true, x_acceso_hys: true },
  { id: 5, x_name: "Jornada", x_codigo: "jornada", x_sector: false, x_sector_id: [4, "Corte Laser"], x_hora_inicio: 7, x_dias: "0,1,2,3,4", x_encargado_id: [17, "E"], x_autoriza_id: [18, "G"], x_codigo_ats: "ATS-LASER-001", x_secuencia: 30, x_active: true, x_acceso_hys: true }];

const val = (r, c) => (Array.isArray(r[c]) ? r[c][0] : r[c]);
function cumple(r, dom) { // notación polaca de Odoo: &, |, ! y hojas [campo, op, valor]
  const pila = [];
  for (const d of [...dom].reverse()) {
    if (d === "&" || d === "|") { const a = pila.pop(), b = pila.pop(); pila.push(d === "&" ? a && b : a || b); continue; }
    if (d === "!") { pila.push(!pila.pop()); continue; }
    const [c, op, v] = d; const x = val(r, c);
    pila.push(op === "=" ? x === v || (v === false && (x === undefined || x === null)) : op === "in" ? v.includes(x ?? false) : (() => { throw new Error(op); })());
  }
  return pila.every(Boolean);
}
function armar({ sinModelo = false, sinCampoSector = false } = {}) {
  const db = { x_hys_ats: [], x_hys_ats_linea: [] };
  const ejecutar = async (m, met, args = [], kw = {}) => {
    if (met === "message_post") return true;
    if (met === "fields_get") return { x_sector: { selection: [["deposito", "D"], ["logistica", "L"]], type: "selection" }, x_sector_id: { type: "many2one" } };
    if (m === "x_hys_formulario" && sinModelo) throw Object.assign(new Error("Odoo: KeyError"), { name: "ErrorOdoo" });
    if (m === "x_hys_sector" && sinCampoSector && kw.fields?.includes("x_formulario_id")) throw new Error("Invalid field x_formulario_id");
    if (met === "create") {
      const v = args[0][0]; const id = 100 + db.x_hys_ats.length;
      db.x_hys_ats.push({ ...v, id, x_name: `ATS-${id}`, x_turno_id: [v.x_turno_id, "Jornada"], x_linea_ids: [] });
      return [id];
    }
    const items = sinModelo ? ITEMS.map(({ x_formulario_id, ...x }) => x) : ITEMS;
    const sect = sinModelo ? SECT.map(({ x_formulario_id, ...x }) => x) : SECT;
    const base = { x_hys_formulario: FORMS, x_hys_sector: sect, x_hys_turno: TURNOS, x_hys_item_plantilla: items, x_hys_config: [{ x_ats_min_justif: 10, x_ats_horas_tardia: 24 }],
      "hr.employee": [{ id: 17, name: "Encargado Ejemplo", job_title: "E", company_id: [1, "X"], active: true }], "res.company": [{ id: 1, name: "COOP. EJEMPLO" }],
      x_hys_inspector: [{ id: 2, x_name: "Inspector Ejemplo", x_legajo: "1", x_rol: "inspector", x_active: true, x_acceso_hys: true }], x_hys_ats: db.x_hys_ats, x_hys_ats_linea: db.x_hys_ats_linea }[m] || [];
    const r = base.filter((x) => cumple(x, args[0] || []));
    return kw.limit ? r.slice(0, kw.limit) : r;
  };
  return { api: crearAts(() => ({ ejecutar }), { departamentos: null, ahora: () => AHORA, empresasIds: [1], flagObra: false }), db, ejecutar };
}
const cuerpo = (sector, turno, codigos, n = 1) => ({ formulario: "F08", idempotency_key: `6f1c2a9e-1111-4222-8333-${String(n).padStart(12, "0")}`, odoo: { model: "x_hys_ats", method: "create", vals: {
  x_sector: sector, x_turno_id: turno, x_fecha: "2026-10-20", x_fecha_hora_control: "2026-10-20T09:50:00.000Z", x_actividades: "Tarea de ejemplo", x_encargado_id: 17, x_autoriza_id: 17,
  x_fuera_rutina: "no", x_tarea_ids: [], x_dotacion: 2, x_charla_previa: true, x_resultado: "autorizado", x_firma_encargado: FOTO, x_firma_autoriza: FOTO, x_empresa_id: 1,
  x_gps_estado: "denegado", x_gps_lat: false, x_gps_lon: false, x_linea_ids: codigos.map((c) => [0, 0, { x_item_codigo: c, x_respuesta: "si" }]) } } });

test("catálogo: el sector usa el formulario que tiene asignado (copia editada de Depósito)", async () => {
  const c = await armar().api.catalogo();
  const laser = c.sectores.find((s) => s.codigo === "corte_laser");
  assert.equal(laser.plantilla, "F08_7");
  assert.equal(c.sectores.find((s) => s.codigo === "deposito").plantilla, "F08_DEP");
  assert.equal(c.controles.F08_7.length, 10, "9 copiados + 1 nuevo; el archivado no");
  assert.ok(c.controles.F08_7.some((x) => x.nombre === "Control láser nuevo"));
  assert.equal(c.controles.F08_DEP.length, 10);
  assert.equal(c.controles.F03, undefined, "F03/F04 no entran al catálogo ATS");
});

test("recibir: valida contra el formulario del sector (el control de otro formulario se rechaza)", async () => {
  const { api, db } = armar();
  const ok = [...ITEMS.filter((x) => x.x_formulario_id?.[0] === 7 && x.x_active).map((x) => x.x_codigo)];
  const r = await api.recibir(cuerpo("corte_laser", 5, ok), { sesion: { inspector_id: 2 } });
  assert.equal(r.estado, 201);
  assert.equal(db.x_hys_ats[0].x_sector_id, 4);
  const lin = db.x_hys_ats[0].x_linea_ids;
  assert.ok(Array.isArray(lin));
  await assert.rejects(armar().api.recibir(cuerpo("corte_laser", 5, ["F08D-01", ...ok.slice(1)], 2), { sesion: { inspector_id: 2 } }), (e) => e.estado === 422);
});

test("compatibilidad: sin modelo x_hys_formulario (rollback) se usa x_plantilla / x_formulario como antes", async () => {
  const c = await armar({ sinModelo: true }).api.catalogo();
  assert.equal(c.sectores.find((s) => s.codigo === "corte_laser").plantilla, "F08_DEP");
  assert.equal(c.controles.F08_DEP.length, 10);
  assert.equal(c.controles.F08_7, undefined);
});

test("leerFormulariosOdoo / leerSectoresOdoo: solo formularios ATS con código", async () => {
  const { ejecutar } = armar();
  const f = await leerFormulariosOdoo(ejecutar);
  assert.deepEqual([...f.values()], ["F08_DEP", "F08_LOG", "F08_OBRA", "F08_7"]);
  const s = await leerSectoresOdoo(ejecutar, f);
  assert.equal(s.corte_laser.plantilla, "F08_7");
  assert.equal(await leerFormulariosOdoo(armar({ sinModelo: true }).ejecutar), null);
});

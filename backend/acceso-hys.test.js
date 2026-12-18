import test from "node:test";
import assert from "node:assert/strict";
import { crearCatalogos } from "./catalogos.js";
import { crearIngreso, leerClaves } from "./ingreso.js";

const USUARIOS = [
  { id: 2, x_name: "INSPECTOR HYS", x_legajo: "0001", x_tipo: "interno", x_rol: "inspector", x_active: true, x_acceso_hys: true, x_acceso_parada_planta: false, x_hys_password: "clave-hys" },
  { id: 6, x_name: "RODRIGO AMBAS", x_legajo: "0006", x_tipo: "interno", x_rol: "encargado", x_active: true, x_acceso_hys: true, x_acceso_parada_planta: true, x_hys_password: "clave-rodrigo" },
  { id: 99, x_name: "OPERARIO PARADA", x_legajo: "0099", x_tipo: "interno", x_rol: "inspector", x_active: true, x_acceso_hys: false, x_acceso_parada_planta: true, x_hys_password: "clave-parada" },
  { id: 4, x_name: "ARCHIVADO", x_legajo: "0003", x_tipo: "interno", x_rol: "inspector", x_active: false, x_acceso_hys: true, x_acceso_parada_planta: false, x_hys_password: "clave-arch" },
];

function clienteMock(regs = USUARIOS) {
  const dominios = [];
  return {
    dominios,
    async ejecutar(modelo, metodo, args) {
      if (modelo !== "x_hys_inspector" || metodo !== "search_read") return [];
      const dom = args[0] || [];
      dominios.push(dom);
      return regs.filter((r) => dom.every(([c, op, v]) => op === "=" ? r[c] === v : false));
    },
  };
}

test("leerInspectores y buscarInspector filtran por x_active=true y x_acceso_hys=true", async () => {
  const cli = clienteMock();
  const cat = crearCatalogos(() => cli);
  const { lista } = await cat.leerInspectores();
  assert.deepEqual(lista.map((u) => u.id).sort((a, b) => a - b), [2, 6]);
  assert.ok(cli.dominios[0].some(([c, op, v]) => c === "x_acceso_hys" && op === "=" && v === true));

  assert.equal((await cat.buscarInspector(2))?.id, 2);
  assert.equal((await cat.buscarInspector(6))?.id, 6);
  assert.equal(await cat.buscarInspector(99), null);
  assert.equal(await cat.buscarInspector(4), null);
});

test("ingreso rechaza usuario solo de Parada de planta y revoca sesión si pierde x_acceso_hys", async () => {
  const regs = USUARIOS.map((u) => ({ ...u }));
  const cli = clienteMock(regs);
  const cat = crearCatalogos(() => cli);
  const ing = crearIngreso({ catalogos: cat, claves: () => leerClaves({}), secreto: "sec" });

  await assert.rejects(
    ing.ingresar({ inspector_id: 99, clave: "clave-parada" }),
    (e) => e.estado === 403 && /no está activo|acceso a HyS/.test(e.message)
  );

  const ses = await ing.ingresar({ inspector_id: 6, clave: "clave-rodrigo" });
  assert.deepEqual(await ing.verificar(ses.token), { inspector_id: 6, legajo: "6" });

  // Si en Odoo se le quita x_acceso_hys, el token deja de valer
  regs.find((u) => u.id === 6).x_acceso_hys = false;
  assert.equal(await ing.verificar(ses.token), null);
});

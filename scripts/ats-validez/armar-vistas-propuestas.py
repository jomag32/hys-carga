#!/usr/bin/env python3
"""Arma las vistas PROPUESTAS (archivos locales, no toca Odoo) a partir del respaldo antes_view_*.xml."""
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
os.makedirs("propuesto", exist_ok=True)
def rd(i): return open("antes_view_%d.xml" % i).read()
def wr(i, s): open("propuesto/view_%d.xml" % i, "w").write(s)
def rep(s, old, new):
    assert s.count(old) == 1, old[:90]
    return s.replace(old, new, 1)

# ---- Formulario 8494
s = rd(8494)
s = rep(s, '''    <widget name="web_ribbon" title="Anulado" bg_color="text-bg-danger" invisible="x_active"/>''',
'''    <widget name="web_ribbon" title="Anulado" bg_color="text-bg-danger" invisible="x_active"/>
    <widget name="web_ribbon" title="Vencido" bg_color="text-bg-warning" invisible="x_estado_validez != 'vencido' or not x_active"/>''')
s = rep(s, '''    <div class="alert alert-danger" role="alert" invisible="not x_critico_en_no">''',
'''    <div class="alert alert-warning" role="alert" invisible="x_estado_validez != 'vencido'">Vencido: este ATS ya no se puede utilizar. Queda registrado como antecedente.</div>
    <div class="alert alert-danger" role="alert" invisible="not x_critico_en_no">''')
s = rep(s, '''        <field name="x_fecha"/>''',
'''        <field name="x_fecha"/>
        <field name="x_dias_validez" widget="selection" placeholder="1 (si queda vacío)"/>
        <field name="x_fecha_vencimiento" readonly="1"/>
        <field name="x_validez_texto" readonly="1"/>
        <field name="x_estado_validez" widget="badge" readonly="1" decoration-success="x_estado_validez == 'vigente'" decoration-warning="x_estado_validez == 'vencido'"/>
        <field name="x_aviso_vencimiento_el" readonly="1" invisible="not x_aviso_vencimiento_el"/>''')
wr(8494, s)

# ---- Lista 8495
s = rd(8495)
s = rep(s, '''<list decoration-danger="x_resultado == 'no_autorizado'"''', '''<list decoration-muted="x_estado_validez == 'vencido'" decoration-danger="x_resultado == 'no_autorizado'"''')
s = rep(s, '''<field name="x_fecha"/>''', '''<field name="x_fecha"/><field name="x_dias_validez" optional="show"/><field name="x_fecha_vencimiento" optional="show"/><field name="x_validez_texto" optional="show"/><field name="x_estado_validez" widget="badge" decoration-success="x_estado_validez == 'vigente'" decoration-warning="x_estado_validez == 'vencido'"/>''')
wr(8495, s)

# ---- Kanban 8496
s = rd(8496)
s = rep(s, '''<field name="x_critico_en_no"/><field name="x_verificado_hys"/>''', '''<field name="x_critico_en_no"/><field name="x_verificado_hys"/><field name="x_estado_validez"/><field name="x_validez_texto"/>''')
s = rep(s, '''    <span t-if="!record.x_verificado_hys.raw_value" class="badge text-bg-secondary">Sin verificar</span></div>''',
'''    <span t-if="!record.x_verificado_hys.raw_value" class="badge text-bg-secondary">Sin verificar</span>
    <span t-if="record.x_estado_validez.raw_value == 'vencido'" class="badge text-bg-warning">Vencido</span></div>
    <div class="text-muted"><field name="x_validez_texto"/></div>''')
wr(8496, s)

# ---- Búsqueda 8499
s = rd(8499)
s = rep(s, '''  <filter name="sin_verificar"''', '''  <filter name="vigentes" string="Vigentes" domain="[('x_estado_validez','=','vigente')]"/>
  <filter name="vencidos" string="Vencidos" domain="[('x_estado_validez','=','vencido')]"/>
  <filter name="sin_verificar"''')
wr(8499, s)

# ---- PDF 8524
s = rd(8524)
s = rep(s, '''     <td class="hys-l">Fecha del turno</td><td><b t-field="o.x_fecha" t-options="{'widget':'date','format':'dd/MM/yyyy'}"/></td></tr>''',
'''     <td class="hys-l">Fecha del turno</td><td><b t-field="o.x_fecha" t-options="{'widget':'date','format':'dd/MM/yyyy'}"/></td></tr>
 <tr><td class="hys-l">Validez</td><td colspan="3"><b t-out="o.x_validez_texto or ''"/><t t-if="not o.x_dias_validez"> (sin validez cargada: vale solo el día de la fecha)</t><t t-if="o.x_estado_validez == 'vencido'"> · <b class="hys-no">VENCIDO: ya no se puede utilizar</b></t></td></tr>''')
wr(8524, s)
print("vistas propuestas:", sorted(os.listdir("propuesto")))

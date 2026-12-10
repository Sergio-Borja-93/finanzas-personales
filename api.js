/* api.js — lógica del sistema (antes en Apps Script), trabajando sobre DATA local */

const API = {};

const MUTACIONES = new Set([
  'crearCuenta', 'actualizarCuenta',
  'crearCategoria', 'actualizarCategoria', 'eliminarCategoria',
  'registrarMovimiento', 'eliminarMovimiento', 'actualizarMovimiento',
  'definirPresupuesto', 'eliminarPresupuesto',
  'crearMeta', 'aportarAMeta', 'cambiarEstadoMeta',
  'crearDeuda', 'crearPrestamo', 'registrarPagoDeuda', 'registrarCobroPrestamo',
  'crearGastoFijo', 'actualizarGastoFijo', 'eliminarGastoFijo',
  'marcarPagadoGastoFijo', 'desmarcarPagoGastoFijo', 'copiarGastosFijosDelMesAnterior'
]);

const TIPOS_MOVIMIENTO = ['Ingreso', 'Gasto', 'Transferencia'];
const ESTADOS_META = ['Activa', 'Cumplida', 'Cancelada'];

/* ---------- Helpers ---------- */
function _hoy() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function _mesHoy() { return _hoy().slice(0, 7); }
function _mesOffset(mes, n) {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function _num(x) { return Number(x) || 0; }
function _numId(id) { return parseInt(String(id).replace(/\D/g, ''), 10) || 0; }
function _nuevoId(arr, prefijo, largo) {
  let max = 0;
  arr.forEach(x => {
    const s = String(x.id || '');
    if (s.startsWith(prefijo)) {
      const n = parseInt(s.slice(prefijo.length), 10);
      if (!isNaN(n) && n > max) max = n;
    }
  });
  return prefijo + String(max + 1).padStart(largo, '0');
}
function _buscar(arr, id) { return arr.find(x => x.id === id); }
function _quitar(arr, pred) {
  const i = arr.findIndex(pred);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}

/* ---------- Cuentas ---------- */
function _saldoCuenta(id) {
  const c = _buscar(DATA.cuentas, id);
  let s = c ? _num(c.saldoInicial) : 0;
  DATA.movimientos.forEach(m => {
    const v = _num(m.monto);
    if (m.tipo === 'Ingreso' && m.cuentaOrigen === id) s += v;
    else if (m.tipo === 'Gasto' && m.cuentaOrigen === id) s -= v;
    else if (m.tipo === 'Transferencia') {
      if (m.cuentaDestino === id) s += v;
      if (m.cuentaOrigen === id) s -= v;
    }
  });
  DATA.pagosDP.forEach(p => {
    if (p.cuenta !== id) return;
    if (p.tipo === 'Deuda') s -= _num(p.monto);
    else if (p.tipo === 'Prestamo') s += _num(p.monto);
  });
  return s;
}

API.listarCuentas = function (soloActivas) {
  return DATA.cuentas
    .filter(c => !soloActivas || c.activa)
    .map(c => ({
      id: c.id, nombre: c.nombre, tipo: c.tipo,
      saldoInicial: _num(c.saldoInicial),
      saldoActual: _saldoCuenta(c.id),
      activa: !!c.activa
    }));
};

API.crearCuenta = function (d) {
  if (!d.nombre) return { ok: false, error: 'Falta nombre' };
  const id = _nuevoId(DATA.cuentas, 'C', 3);
  DATA.cuentas.push({ id, nombre: d.nombre, tipo: d.tipo || 'Efectivo', saldoInicial: _num(d.saldoInicial), activa: true });
  return { ok: true, id };
};

API.actualizarCuenta = function (id, c) {
  const x = _buscar(DATA.cuentas, id);
  if (!x) return { ok: false, error: 'Cuenta no encontrada' };
  if (c.nombre != null) x.nombre = c.nombre;
  if (c.tipo != null) x.tipo = c.tipo;
  if (c.saldoInicial != null) x.saldoInicial = _num(c.saldoInicial);
  if (c.activa != null) x.activa = !!c.activa;
  return { ok: true };
};

/* ---------- Categorías ---------- */
API.listarCategorias = function (tipo) {
  return DATA.categorias
    .filter(c => !tipo || c.tipo === tipo)
    .map(c => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, icono: c.icono || '' }));
};

API.crearCategoria = function (d) {
  if (!d.nombre) return { ok: false, error: 'Falta nombre' };
  const id = _nuevoId(DATA.categorias, 'CAT', 3);
  DATA.categorias.push({ id, nombre: d.nombre, tipo: d.tipo, icono: d.icono || '' });
  return { ok: true, id };
};

API.actualizarCategoria = function (id, c) {
  const x = _buscar(DATA.categorias, id);
  if (!x) return { ok: false, error: 'Categoria no encontrada' };
  if (c.nombre != null) x.nombre = c.nombre;
  if (c.tipo != null) x.tipo = c.tipo;
  if (c.icono != null) x.icono = c.icono;
  return { ok: true };
};

API.eliminarCategoria = function (id) {
  return _quitar(DATA.categorias, c => c.id === id) ? { ok: true } : { ok: false, error: 'Categoria no encontrada' };
};

/* ---------- Movimientos ---------- */
API.registrarMovimiento = function (d) {
  if (!d.tipo || !TIPOS_MOVIMIENTO.includes(d.tipo)) return { ok: false, error: 'Tipo invalido' };
  if (!d.monto || _num(d.monto) <= 0) return { ok: false, error: 'Monto debe ser mayor a cero' };
  if (d.tipo === 'Transferencia') {
    if (!d.cuentaOrigen || !d.cuentaDestino) return { ok: false, error: 'Transferencia requiere cuenta origen y destino' };
    if (d.cuentaOrigen === d.cuentaDestino) return { ok: false, error: 'Cuenta origen y destino deben ser distintas' };
  } else {
    if (!d.cuentaOrigen) return { ok: false, error: 'Falta cuenta' };
    if (!d.categoria) return { ok: false, error: 'Falta categoria' };
  }
  const id = _nuevoId(DATA.movimientos, 'M', 4);
  DATA.movimientos.push({
    id,
    fecha: String(d.fecha || _hoy()).slice(0, 10),
    tipo: d.tipo,
    cuentaOrigen: d.cuentaOrigen,
    cuentaDestino: d.tipo === 'Transferencia' ? d.cuentaDestino : '',
    categoria: d.tipo === 'Transferencia' ? '' : d.categoria,
    monto: _num(d.monto),
    descripcion: d.descripcion || ''
  });
  return { ok: true, id };
};

API.listarMovimientos = function (f) {
  let res = DATA.movimientos.map(m => ({ ...m, monto: _num(m.monto) }));
  if (f) {
    if (f.desde) res = res.filter(m => m.fecha >= f.desde);
    if (f.hasta) res = res.filter(m => m.fecha <= f.hasta);
    if (f.cuenta) res = res.filter(m => m.cuentaOrigen === f.cuenta || m.cuentaDestino === f.cuenta);
    if (f.categoria) res = res.filter(m => m.categoria === f.categoria);
    if (f.tipo) res = res.filter(m => m.tipo === f.tipo);
    if (f.texto) {
      const q = String(f.texto).toLowerCase().trim();
      if (q) res = res.filter(m => (m.descripcion || '').toLowerCase().includes(q));
    }
  }
  // Orden de creación descendente (ID secuencial)
  res.sort((a, b) => _numId(b.id) - _numId(a.id));
  if (f && f.limite) res = res.slice(0, f.limite);
  return res;
};

API.eliminarMovimiento = function (id) {
  return _quitar(DATA.movimientos, m => m.id === id) ? { ok: true } : { ok: false, error: 'Movimiento no encontrado' };
};

API.actualizarMovimiento = function (id, c) {
  const x = _buscar(DATA.movimientos, id);
  if (!x) return { ok: false, error: 'Movimiento no encontrado' };
  if (c.monto != null && _num(c.monto) <= 0) return { ok: false, error: 'Monto invalido' };
  if (c.fecha != null) x.fecha = String(c.fecha).slice(0, 10);
  if (c.cuentaOrigen != null) x.cuentaOrigen = c.cuentaOrigen;
  if (c.cuentaDestino != null) x.cuentaDestino = c.cuentaDestino;
  if (c.categoria != null) x.categoria = c.categoria;
  if (c.monto != null) x.monto = _num(c.monto);
  if (c.descripcion != null) x.descripcion = c.descripcion;
  return { ok: true };
};

API.obtenerMovimiento = function (id) {
  const m = _buscar(DATA.movimientos, id);
  return m ? { ...m, monto: _num(m.monto) } : null;
};

/* ---------- Presupuestos ---------- */
function _gastadoCategoriaMes(cat, mes) {
  return DATA.movimientos
    .filter(m => m.tipo === 'Gasto' && m.categoria === cat && String(m.fecha).startsWith(mes))
    .reduce((s, m) => s + _num(m.monto), 0);
}

API.listarPresupuestos = function (mes) {
  const mapaCat = {};
  DATA.categorias.forEach(c => { mapaCat[c.id] = c; });
  return DATA.presupuestos
    .filter(p => !mes || p.mes === mes)
    .map(p => {
      const cat = mapaCat[p.categoria];
      const presupuestado = _num(p.monto);
      const gastado = _gastadoCategoriaMes(p.categoria, p.mes);
      return {
        mes: p.mes, categoria: p.categoria,
        categoriaNombre: cat ? cat.nombre : p.categoria,
        icono: cat ? cat.icono : '',
        presupuestado, gastado,
        porcentaje: presupuestado ? gastado / presupuestado : 0
      };
    });
};

API.definirPresupuesto = function (mes, categoria, monto) {
  const x = DATA.presupuestos.find(p => p.mes === mes && p.categoria === categoria);
  if (x) { x.monto = _num(monto); return { ok: true, actualizado: true }; }
  DATA.presupuestos.push({ mes, categoria, monto: _num(monto) });
  return { ok: true, actualizado: false };
};

API.eliminarPresupuesto = function (mes, categoria) {
  return _quitar(DATA.presupuestos, p => p.mes === mes && p.categoria === categoria)
    ? { ok: true } : { ok: false, error: 'Presupuesto no encontrado' };
};

/* ---------- Metas ---------- */
API.listarMetas = function (soloActivas) {
  return DATA.metas
    .filter(m => !soloActivas || m.estado === 'Activa')
    .map(m => {
      const obj = _num(m.montoObjetivo), ah = _num(m.ahorrado);
      return {
        id: m.id, nombre: m.nombre, montoObjetivo: obj, fechaObjetivo: m.fechaObjetivo || '',
        ahorrado: ah, porcentaje: obj ? ah / obj : 0, estado: m.estado
      };
    });
};

API.crearMeta = function (d) {
  if (!d.nombre || _num(d.montoObjetivo) <= 0) return { ok: false, error: 'Datos invalidos' };
  const id = _nuevoId(DATA.metas, 'MET', 3);
  DATA.metas.push({
    id, nombre: d.nombre, montoObjetivo: _num(d.montoObjetivo),
    fechaObjetivo: d.fechaObjetivo || '', ahorrado: _num(d.ahorradoInicial), estado: 'Activa'
  });
  return { ok: true, id };
};

API.aportarAMeta = function (id, monto) {
  const m = _buscar(DATA.metas, id);
  if (!m) return { ok: false, error: 'Meta no encontrada' };
  m.ahorrado = _num(m.ahorrado) + _num(monto);
  if (m.ahorrado >= _num(m.montoObjetivo)) m.estado = 'Cumplida';
  return { ok: true, ahorradoNuevo: m.ahorrado };
};

API.cambiarEstadoMeta = function (id, estado) {
  if (!ESTADOS_META.includes(estado)) return { ok: false, error: 'Estado invalido' };
  const m = _buscar(DATA.metas, id);
  if (!m) return { ok: false, error: 'Meta no encontrada' };
  m.estado = estado;
  return { ok: true };
};

/* ---------- Deudas y préstamos ---------- */
function _listarDP(arr, campo, tipo, soloPendientes) {
  return arr
    .map(d => {
      const pagado = DATA.pagosDP
        .filter(p => p.tipo === tipo && p.idReferencia === d.id)
        .reduce((s, p) => s + _num(p.monto), 0);
      const saldo = _num(d.montoOriginal) - pagado;
      return {
        id: d.id, contraparte: d[campo], concepto: d.concepto,
        montoOriginal: _num(d.montoOriginal), fecha: d.fecha,
        pagado, saldo, estado: saldo <= 0 ? 'Pagada' : 'Pendiente'
      };
    })
    .filter(x => !soloPendientes || x.estado === 'Pendiente');
}

API.listarDeudas = s => _listarDP(DATA.deudas, 'acreedor', 'Deuda', s);
API.listarPrestamos = s => _listarDP(DATA.prestamos, 'deudor', 'Prestamo', s);

function _crearDP(arr, prefijo, campo, d) {
  const id = _nuevoId(arr, prefijo, 3);
  arr.push({
    id, [campo]: d[campo], concepto: d.concepto || '',
    montoOriginal: _num(d.montoOriginal), fecha: d.fecha || _hoy(), estado: 'Pendiente'
  });
  return { ok: true, id };
}
API.crearDeuda = d => _crearDP(DATA.deudas, 'D', 'acreedor', d);
API.crearPrestamo = d => _crearDP(DATA.prestamos, 'P', 'deudor', d);

function _registrarPago(tipo, d) {
  if (!d.idReferencia) return { ok: false, error: 'Falta ID de referencia' };
  if (!d.cuenta) return { ok: false, error: 'Falta cuenta' };
  if (_num(d.monto) <= 0) return { ok: false, error: 'Monto invalido' };
  const id = _nuevoId(DATA.pagosDP, 'P', 4);
  DATA.pagosDP.push({
    id, tipo, idReferencia: d.idReferencia, fecha: d.fecha || _hoy(),
    cuenta: d.cuenta, monto: _num(d.monto), descripcion: d.descripcion || ''
  });
  return { ok: true, id };
}
API.registrarPagoDeuda = d => _registrarPago('Deuda', d);
API.registrarCobroPrestamo = d => _registrarPago('Prestamo', d);

API.listarPagosDe = function (tipo, idRef) {
  return DATA.pagosDP
    .filter(p => p.tipo === tipo && p.idReferencia === idRef)
    .map(p => ({ id: p.id, fecha: p.fecha, cuenta: p.cuenta, monto: _num(p.monto), descripcion: p.descripcion || '' }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
};

/* ---------- Reportes ---------- */
API.obtenerDashboard = function () {
  const cuentas = API.listarCuentas(true);
  const saldoTotal = cuentas.reduce((s, c) => s + c.saldoActual, 0);
  const mes = _mesHoy();
  const movs = DATA.movimientos.filter(m => String(m.fecha).startsWith(mes));
  const ingresosMes = movs.filter(m => m.tipo === 'Ingreso').reduce((s, m) => s + _num(m.monto), 0);
  const gastosMes = movs.filter(m => m.tipo === 'Gasto').reduce((s, m) => s + _num(m.monto), 0);

  const mapaCat = {};
  DATA.categorias.filter(c => c.tipo === 'Gasto')
    .forEach(c => { mapaCat[c.id] = { id: c.id, nombre: c.nombre, icono: c.icono, total: 0 }; });
  movs.filter(m => m.tipo === 'Gasto').forEach(m => {
    if (mapaCat[m.categoria]) mapaCat[m.categoria].total += _num(m.monto);
  });
  const gastosPorCategoria = Object.values(mapaCat).filter(x => x.total > 0).sort((a, b) => b.total - a.total);

  const deudas = API.listarDeudas(true);
  const prestamos = API.listarPrestamos(true);

  return {
    saldoTotal, cuentas, ingresosMes, gastosMes,
    balanceMes: ingresosMes - gastosMes,
    presupuestos: API.listarPresupuestos(mes),
    metas: API.listarMetas(true),
    deudas: { total: deudas.reduce((s, d) => s + d.saldo, 0), items: deudas },
    prestamos: { total: prestamos.reduce((s, p) => s + p.saldo, 0), items: prestamos },
    gastosFijos: API.estadoGastosFijosMes(mes).resumen,
    gastosPorCategoria,
    ultimosMovimientos: API.listarMovimientos({ limite: 5 }),
    mes
  };
};

API.gastosPorCategoria = function (desde, hasta) {
  const movs = API.listarMovimientos({ desde, hasta, tipo: 'Gasto' });
  const mapa = {};
  DATA.categorias.filter(c => c.tipo === 'Gasto')
    .forEach(c => { mapa[c.id] = { id: c.id, nombre: c.nombre, icono: c.icono, total: 0 }; });
  movs.forEach(m => { if (mapa[m.categoria]) mapa[m.categoria].total += m.monto; });
  return Object.values(mapa).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
};

API.evolucionMensual = function (n) {
  n = n || 6;
  const hoy = _mesHoy();
  const res = [];
  for (let i = n - 1; i >= 0; i--) {
    const mes = _mesOffset(hoy, -i);
    const movs = DATA.movimientos.filter(m => String(m.fecha).startsWith(mes));
    res.push({
      mes,
      ingresos: movs.filter(m => m.tipo === 'Ingreso').reduce((s, m) => s + _num(m.monto), 0),
      gastos: movs.filter(m => m.tipo === 'Gasto').reduce((s, m) => s + _num(m.monto), 0)
    });
  }
  return res;
};

/* ---------- Gastos fijos (checklist por mes) ---------- */
API.listarGastosFijos = function (soloActivos, mes) {
  const mapaCat = {}, mapaCta = {};
  DATA.categorias.forEach(c => { mapaCat[c.id] = c; });
  DATA.cuentas.forEach(c => { mapaCta[c.id] = c; });
  return DATA.gastosFijos
    .filter(g => !soloActivos || g.activo)
    .filter(g => !mes || g.mes === mes)
    .map(g => ({
      id: g.id, nombre: g.nombre, categoria: g.categoria,
      categoriaNombre: mapaCat[g.categoria] ? mapaCat[g.categoria].nombre : g.categoria,
      icono: mapaCat[g.categoria] ? mapaCat[g.categoria].icono : '',
      cuentaDefecto: g.cuentaDefecto,
      cuentaNombre: mapaCta[g.cuentaDefecto] ? mapaCta[g.cuentaDefecto].nombre : g.cuentaDefecto,
      montoEstimado: _num(g.montoEstimado), diaEsperado: _num(g.diaEsperado),
      activo: !!g.activo, mes: g.mes
    }))
    .sort((a, b) => (a.diaEsperado || 99) - (b.diaEsperado || 99));
};

API.crearGastoFijo = function (d) {
  if (!d.nombre) return { ok: false, error: 'Falta nombre' };
  if (!d.categoria) return { ok: false, error: 'Falta categoria' };
  if (!d.cuentaDefecto) return { ok: false, error: 'Falta cuenta por defecto' };
  if (_num(d.montoEstimado) <= 0) return { ok: false, error: 'Monto estimado invalido' };
  const id = _nuevoId(DATA.gastosFijos, 'GF', 3);
  DATA.gastosFijos.push({
    id, nombre: d.nombre, categoria: d.categoria, cuentaDefecto: d.cuentaDefecto,
    montoEstimado: _num(d.montoEstimado), diaEsperado: _num(d.diaEsperado),
    activo: true, mes: d.mes || _mesHoy()
  });
  return { ok: true, id };
};

API.actualizarGastoFijo = function (id, c) {
  const g = _buscar(DATA.gastosFijos, id);
  if (!g) return { ok: false, error: 'Gasto fijo no encontrado' };
  if (c.nombre != null) g.nombre = c.nombre;
  if (c.categoria != null) g.categoria = c.categoria;
  if (c.cuentaDefecto != null) g.cuentaDefecto = c.cuentaDefecto;
  if (c.montoEstimado != null) g.montoEstimado = _num(c.montoEstimado);
  if (c.diaEsperado != null) g.diaEsperado = _num(c.diaEsperado);
  if (c.activo != null) g.activo = !!c.activo;
  if (c.mes != null) g.mes = c.mes;
  return { ok: true };
};

API.eliminarGastoFijo = function (id) {
  return _quitar(DATA.gastosFijos, g => g.id === id) ? { ok: true } : { ok: false, error: 'Gasto fijo no encontrado' };
};

API.estadoGastosFijosMes = function (mes) {
  mes = mes || _mesHoy();
  const gf = API.listarGastosFijos(true, mes);
  const mapaPagos = {};
  DATA.pagosGF.forEach(p => { mapaPagos[p.idGastoFijo] = p; });
  const mapaMov = {};
  DATA.movimientos.forEach(m => { mapaMov[m.id] = _num(m.monto); });

  const items = gf.map(g => {
    const p = mapaPagos[g.id];
    return {
      ...g,
      pagado: !!p,
      fechaPago: p ? p.fechaPago : null,
      idMovimiento: p ? p.idMovimiento : null,
      montoReal: p ? (mapaMov[p.idMovimiento] || 0) : 0
    };
  });

  const pagados = items.filter(x => x.pagado).length;
  return {
    mes, items,
    resumen: {
      total: items.length,
      pagados,
      pendientes: items.length - pagados,
      totalEstimado: items.reduce((s, x) => s + x.montoEstimado, 0),
      totalPagado: items.reduce((s, x) => s + (x.pagado ? x.montoReal : 0), 0),
      totalPendienteEstimado: items.filter(x => !x.pagado).reduce((s, x) => s + x.montoEstimado, 0)
    }
  };
};

API.marcarPagadoGastoFijo = function (d) {
  if (!d.idGastoFijo) return { ok: false, error: 'Falta ID de gasto fijo' };
  const g = _buscar(DATA.gastosFijos, d.idGastoFijo);
  if (!g) return { ok: false, error: 'Gasto fijo no encontrado' };
  if (DATA.pagosGF.some(p => p.idGastoFijo === g.id)) return { ok: false, error: 'Ya esta marcado como pagado' };

  const fecha = d.fecha || _hoy();
  const res = API.registrarMovimiento({
    tipo: 'Gasto', fecha,
    cuentaOrigen: d.cuenta || g.cuentaDefecto,
    categoria: g.categoria,
    monto: _num(d.monto) || _num(g.montoEstimado),
    descripcion: d.descripcion || ('Gasto fijo: ' + g.nombre)
  });
  if (!res.ok) return res;

  const id = _nuevoId(DATA.pagosGF, 'PGF', 4);
  DATA.pagosGF.push({ id, idGastoFijo: g.id, mes: g.mes || _mesHoy(), fechaPago: fecha, idMovimiento: res.id });
  return { ok: true, id, idMovimiento: res.id };
};

API.desmarcarPagoGastoFijo = function (idGastoFijo) {
  const p = DATA.pagosGF.find(x => x.idGastoFijo === idGastoFijo);
  if (!p) return { ok: false, error: 'Pago no encontrado' };
  if (p.idMovimiento) _quitar(DATA.movimientos, m => m.id === p.idMovimiento);
  _quitar(DATA.pagosGF, x => x === p);
  return { ok: true };
};

API.copiarGastosFijosDelMesAnterior = function (mesDestino) {
  mesDestino = mesDestino || _mesHoy();
  const mesAnterior = _mesOffset(mesDestino, -1);
  const anteriores = API.listarGastosFijos(true, mesAnterior);
  if (!anteriores.length) {
    return { ok: true, copiados: 0, omitidos: 0, mesAnterior, mensaje: 'No hay gastos fijos en ' + mesAnterior };
  }
  const existentes = {};
  API.listarGastosFijos(false, mesDestino).forEach(f => { existentes[f.nombre.toLowerCase().trim()] = true; });

  let copiados = 0, omitidos = 0;
  anteriores.forEach(g => {
    if (existentes[g.nombre.toLowerCase().trim()]) { omitidos++; return; }
    const r = API.crearGastoFijo({
      nombre: g.nombre, categoria: g.categoria, cuentaDefecto: g.cuentaDefecto,
      montoEstimado: g.montoEstimado, diaEsperado: g.diaEsperado, mes: mesDestino
    });
    if (r.ok) copiados++;
  });
  return { ok: true, copiados, omitidos, mesAnterior };
};

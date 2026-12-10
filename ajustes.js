/* ajustes.js — respaldo en Google Sheets, restaurar, exportar/importar archivo */

const DIAS_AUTO_RESPALDO = 7;
let CONFIG = { url: '', token: '', ultimoRespaldo: null, pendiente: false };

const configReady = dbReady.then(async () => {
  CONFIG = Object.assign(CONFIG, (await idbGet('config')) || {});
});

function guardarConfig() { return idbSet('config', CONFIG); }

function marcarCambioPendiente() {
  if (!CONFIG.pendiente) { CONFIG.pendiente = true; guardarConfig(); }
}

function fmtFechaHora(ts) {
  if (!ts) return 'nunca';
  const d = new Date(ts);
  return d.toLocaleDateString('es-PY') + ' ' + d.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit' });
}

async function cargarAjustes() {
  await configReady;
  document.getElementById('ajUrl').value = CONFIG.url || '';
  document.getElementById('ajToken').value = CONFIG.token || '';
  const t = DATA;
  document.getElementById('ajEstado').innerHTML = `
    <div class="card-label">Datos en este celular</div>
    <div style="font-size:13px;margin-top:6px;line-height:1.6">
      ${t.movimientos.length} movimientos · ${t.cuentas.length} cuentas · ${t.categorias.length} categorías<br>
      ${t.gastosFijos.length} gastos fijos · ${t.pagosGF.length} pagos de fijos<br>
      Último respaldo: <strong>${fmtFechaHora(CONFIG.ultimoRespaldo)}</strong>
      ${CONFIG.pendiente ? '<br><span class="gasto">Hay cambios sin respaldar</span>' : ''}
    </div>`;
}

async function guardarAjustes() {
  CONFIG.url = document.getElementById('ajUrl').value.trim();
  CONFIG.token = document.getElementById('ajToken').value.trim();
  await guardarConfig();
  toast('Ajustes guardados', 'ok');
}

function _respaldoConfigurado(avisar) {
  if (CONFIG.url && CONFIG.token) return true;
  if (avisar) toast('Primero cargá la URL y la clave del respaldo', 'error');
  return false;
}

async function respaldarAhora(manual) {
  await configReady;
  if (!_respaldoConfigurado(manual)) return false;
  if (!DATA.movimientos.length && !DATA.cuentas.length) {
    if (manual) toast('No hay datos para respaldar. Primero tocá "Restaurar desde respaldo".', 'error');
    return false;
  }
  if (manual) toast('Respaldando...');
  try {
    const r = await fetch(CONFIG.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: CONFIG.token, data: DATA })
    });
    const res = await r.json();
    if (!res.ok) throw new Error(res.error || 'Error en el respaldo');
    CONFIG.ultimoRespaldo = Date.now();
    CONFIG.pendiente = false;
    await guardarConfig();
    if (manual) toast('Respaldo guardado en Google Sheets', 'ok');
    if (!document.getElementById('view-ajustes').classList.contains('hidden')) cargarAjustes();
    return true;
  } catch (e) {
    if (manual) toast('No se pudo respaldar: ' + e.message, 'error');
    return false;
  }
}

async function reemplazarDatos(nuevos) {
  DATA = normalizarDatos(nuevos);
  await guardarDatos();
  CATEGORIAS = [];
  CUENTAS = [];
}

async function restaurarDesdeRespaldo() {
  await configReady;
  if (!_respaldoConfigurado(true)) return;
  let aviso = 'Esto reemplaza los datos de este celular por los del respaldo en Google Sheets. ¿Continuar?';
  if (CONFIG.pendiente && DATA.movimientos.length) {
    aviso = 'ATENCIÓN: hay cambios en este celular que todavía no se respaldaron y se van a perder.\n\n' + aviso;
  }
  if (!confirm(aviso)) return;
  toast('Descargando respaldo...');
  try {
    const r = await fetch(CONFIG.url + '?token=' + encodeURIComponent(CONFIG.token));
    const res = await r.json();
    if (!res.ok) throw new Error(res.error || 'Respaldo inválido');
    await reemplazarDatos(res.data);
    CONFIG.ultimoRespaldo = Date.now();
    CONFIG.pendiente = false;
    await guardarConfig();
    toast(`Restaurado: ${DATA.movimientos.length} movimientos`, 'ok');
    cambiarVista('dashboard');
  } catch (e) {
    toast('No se pudo restaurar: ' + e.message, 'error');
  }
}

async function exportarArchivo() {
  const nombre = 'finanzas-respaldo-' + new Date().toISOString().slice(0, 10) + '.json';
  const blob = new Blob([JSON.stringify({ app: 'finanzas-personales', version: 1, fecha: new Date().toISOString(), data: DATA })],
    { type: 'application/json' });
  const archivo = new File([blob], nombre, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      await navigator.share({ files: [archivo], title: nombre });
      return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function importarArchivo(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  const lector = new FileReader();
  lector.onload = async () => {
    try {
      const json = JSON.parse(lector.result);
      const datos = json.data || json;
      if (!Array.isArray(datos.movimientos)) throw new Error('El archivo no es un respaldo válido');
      if (!confirm(`El archivo tiene ${datos.movimientos.length} movimientos. Esto reemplaza los datos de este celular. ¿Continuar?`)) return;
      await reemplazarDatos(datos);
      marcarCambioPendiente();
      toast('Datos importados', 'ok');
      cambiarVista('dashboard');
    } catch (e) {
      toast('No se pudo importar: ' + e.message, 'error');
    }
  };
  lector.readAsText(f);
}

/* Al abrir la app: si hay cambios sin respaldar y pasaron 7 días, respalda solo */
async function revisarAutoRespaldo() {
  await configReady;
  if (!_respaldoConfigurado(false) || !CONFIG.pendiente) return;
  const dias = CONFIG.ultimoRespaldo ? (Date.now() - CONFIG.ultimoRespaldo) / 86400000 : Infinity;
  if (dias >= DIAS_AUTO_RESPALDO && await respaldarAhora(false)) toast('Respaldo semanal realizado', 'ok');
}

/* Primera vez: sin datos → llevar a Ajustes */
configReady.then(() => {
  if (!DATA.movimientos.length && !DATA.cuentas.length) {
    setTimeout(() => {
      cambiarVista('ajustes');
      toast('Configurá el respaldo y tocá "Restaurar" para traer tus datos');
    }, 400);
  } else {
    setTimeout(revisarAutoRespaldo, 2000);
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

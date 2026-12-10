/* db.js — almacenamiento local (IndexedDB) + puente compatible con google.script.run */

const DB_NAME = 'finanzas-personales';
const DB_STORE = 'kv';

const TABLAS = ['cuentas', 'categorias', 'movimientos', 'gastosFijos', 'pagosGF',
  'presupuestos', 'metas', 'deudas', 'prestamos', 'pagosDP'];

function datosVacios() {
  const d = {};
  TABLAS.forEach(t => { d[t] = []; });
  return d;
}

let DATA = datosVacios();

function idbAbrir() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(DB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function idbGet(clave) {
  const db = await idbAbrir();
  return new Promise((res, rej) => {
    const q = db.transaction(DB_STORE).objectStore(DB_STORE).get(clave);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}

async function idbSet(clave, valor) {
  const db = await idbAbrir();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(valor, clave);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

const dbReady = (async () => {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
  const guardado = await idbGet('data');
  if (guardado) {
    DATA = guardado;
    TABLAS.forEach(t => { if (!Array.isArray(DATA[t])) DATA[t] = []; });
  }
})();

let colaGuardado = Promise.resolve();
function guardarDatos() {
  colaGuardado = colaGuardado.then(() => idbSet('data', DATA));
  return colaGuardado;
}

/** Convierte datos venidos de un respaldo/archivo (todo texto) a los tipos correctos */
function normalizarDatos(src) {
  const NUM = ['saldoInicial', 'monto', 'montoEstimado', 'diaEsperado', 'montoObjetivo', 'ahorrado', 'montoOriginal'];
  const BOOL = ['activa', 'activo'];
  const d = datosVacios();
  TABLAS.forEach(t => {
    d[t] = (src && Array.isArray(src[t]) ? src[t] : []).map(o => {
      const r = {};
      Object.keys(o).forEach(k => {
        const v = o[k];
        if (NUM.includes(k)) r[k] = Number(String(v).replace(/[^\d.-]/g, '')) || 0;
        else if (BOOL.includes(k)) r[k] = v === true || /^(true|si|sí|1)$/i.test(String(v));
        else r[k] = v == null ? '' : String(v);
      });
      return r;
    });
  });
  return d;
}

/* Puente: el código de pantallas usa google.script.run como en la versión de Google Sheets.
   Acá cada llamada ejecuta la función local de API y guarda si hubo cambios. */
function crearRunner() {
  let alExito = null, alFallar = null;
  const runner = new Proxy({}, {
    get(_, nombre) {
      if (nombre === 'withSuccessHandler') return f => { alExito = f; return runner; };
      if (nombre === 'withFailureHandler') return f => { alFallar = f; return runner; };
      return (...args) => {
        dbReady
          .then(async () => {
            const fn = API[nombre];
            if (!fn) throw new Error('Función no encontrada: ' + nombre);
            const r = fn(...args);
            if (MUTACIONES.has(nombre) && !(r && r.ok === false)) {
              await guardarDatos();
              if (typeof marcarCambioPendiente === 'function') marcarCambioPendiente();
            }
            return r === undefined ? null : JSON.parse(JSON.stringify(r));
          })
          .then(r => { if (alExito) alExito(r); })
          .catch(e => {
            console.error(e);
            if (alFallar) alFallar(e); else alert('Error: ' + e.message);
          });
      };
    }
  });
  return runner;
}

window.google = { script: { get run() { return crearRunner(); } } };

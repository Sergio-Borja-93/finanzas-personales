/* feedback.js — confirmaciones visuales:
   B) aviso desde arriba con detalle (movimientos y pagos)
   C) el botón tocado se transforma en "✓ ..." (resto de acciones) */

function vibrar() { try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) {} }

function _esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function avisoGuardado(titulo, detalle) {
  let a = document.getElementById('avisoB');
  if (!a) {
    a = document.createElement('div');
    a.id = 'avisoB';
    a.className = 'aviso-b';
    document.body.appendChild(a);
  }
  a.innerHTML = `<div class="aviso-ico">✓</div><div class="aviso-txt">${_esc(titulo)}${detalle ? `<small>${_esc(detalle)}</small>` : ''}</div>`;
  a.classList.remove('ver');
  void a.offsetWidth;
  a.classList.add('ver');
  vibrar();
  clearTimeout(a._h);
  a._h = setTimeout(() => a.classList.remove('ver'), 1600);
}

/* Recordamos el último botón tocado para animarlo cuando la acción termine */
let _ultimoBoton = null;
let _animando = null;
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) _ultimoBoton = { el: b, t: Date.now() };
}, true);

function botonListo(b, msg) {
  if (b._enAnimacion) return;
  b._enAnimacion = true;
  const original = b.innerHTML;
  b.style.minHeight = b.offsetHeight + 'px';
  b.classList.add('c-cargando');
  b.innerHTML = '<span class="c-spin"></span>';
  _animando = new Promise(res => {
    setTimeout(() => {
      b.classList.remove('c-cargando');
      b.classList.add('c-ok');
      b.innerHTML = '✓ ' + _esc(msg || 'Listo');
      vibrar();
      setTimeout(() => {
        res();
        setTimeout(() => {
          b.classList.remove('c-ok');
          b.innerHTML = original;
          b.style.minHeight = '';
          b._enAnimacion = false;
        }, 60);
      }, 700);
    }, 300);
  });
  _animando.then(() => { _animando = null; });
}

/* Las confirmaciones 'ok' pasan a ser: botón transformado (si se tocó un botón
   dentro de un formulario/modal o en Ajustes) o el aviso desde arriba. */
const _toastBase = toast;
toast = function (msg, tipo) {
  if (tipo !== 'ok') return _toastBase(msg, tipo);
  const u = _ultimoBoton;
  const b = u && Date.now() - u.t < 8000 ? u.el : null;
  if (b && b.isConnected && b.closest('#modal, #view-ajustes')) {
    botonListo(b, msg);
  } else {
    avisoGuardado(msg);
  }
};

/* Si el botón se está animando, el modal se cierra recién al terminar */
const _cerrarModalBase = cerrarModal;
cerrarModal = function (ev) {
  if (!ev && _animando) { _animando.then(() => _cerrarModalBase()); return; }
  return _cerrarModalBase(ev);
};

/* montos.js — los campos de monto muestran separador de miles (50.000) mientras se escribe.
   Se aplica solo a todos los <input type="number"> (salvo los de "día"), también a los que
   aparecen después en ventanas. Al leer .value el resto del código recibe el número limpio ("50000"). */
(function () {
  const nativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

  const formatear = s => {
    const negativo = /^\s*-/.test(s);
    const digitos = String(s).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    if (!digitos) return negativo ? '-' : '';
    return (negativo ? '-' : '') + digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  };
  const limpio = s => {
    const digitos = String(s).replace(/\D/g, '');
    return digitos ? (/^\s*-/.test(s) ? '-' : '') + digitos : '';
  };

  function preparar(el) {
    if (el._monto || /dia/i.test(el.id)) return;
    el._monto = true;
    const inicial = nativo.get.call(el);
    el.type = 'text';
    el.setAttribute('inputmode', 'numeric');
    el.setAttribute('autocomplete', 'off');
    Object.defineProperty(el, 'value', {
      configurable: true,
      get() { return limpio(nativo.get.call(this)); },
      set(v) { nativo.set.call(this, formatear(v == null ? '' : String(v))); }
    });
    el.value = inicial;
    el.addEventListener('input', () => {
      const antes = nativo.get.call(el);
      const nuevo = formatear(antes);
      if (nuevo !== antes) {
        nativo.set.call(el, nuevo);
        try { el.setSelectionRange(nuevo.length, nuevo.length); } catch (e) {}
      }
    });
  }

  function revisar(raiz) {
    if (raiz.matches && raiz.matches('input[type="number"]')) preparar(raiz);
    if (raiz.querySelectorAll) raiz.querySelectorAll('input[type="number"]').forEach(preparar);
  }

  revisar(document);
  new MutationObserver(cambios => cambios.forEach(c => c.addedNodes.forEach(n => {
    if (n.nodeType === 1) revisar(n);
  }))).observe(document.body, { childList: true, subtree: true });
})();

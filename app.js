/* ========== Estado ========== */
  let CUENTAS = [];
  let CATEGORIAS = [];
  let tabDeudasActual = 'deudas';
  let tabCategoriasActual = 'Gasto';
  let tipoMovActual = 'Gasto';
  let iconoSeleccionado = '';

  // Paleta para gráficos (accesible en light/dark, contrastes probados)
  const COLORES_CHART = [
    '#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444',
    '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#84cc16',
    '#06b6d4', '#a855f7', '#e11d48', '#22c55e'
  ];

  let debounceBusqueda = null;

  const ICONOS_DISPONIBLES = [
    '💼','💻','💰','🍔','🚗','🏠','💡','💊','📚','🎮','👕','🛒','📦',
    '☕','🍺','🍕','🎬','🎁','✈️','🏥','⛽','📱','🚕','🚌','🎓','💳',
    '🐶','🐱','🌱','🎵','⚽','🏋️','💇','🔧','🎨','📷','🖥️','🎯','🧾',
    '🏦','💸','💵','📊','🧴','🚿','🍎','🧀','🥗','🍜','🍣','🎂','🍷',
    '👶','👴','🎉','💐','🌍','🚲','⚡','🔥','💧','🌡️','🩹','🔑','📮'
  ];

  /* ========== Helpers ========== */
  function fmtGs(n) {
    if (n == null || isNaN(n)) return 'Gs 0';
    return 'Gs ' + Number(n).toLocaleString('es-PY', { maximumFractionDigits: 0 });
  }

  /** ISO YYYY-MM-DD → d/m/yyyy (ej: 2026-07-08 → 8/7/2026) */
  function fmtFecha(iso) {
    if (!iso) return '';
    const parts = String(iso).split('-');
    if (parts.length < 3) return iso;
    return `${Number(parts[2])}/${Number(parts[1])}/${parts[0]}`;
  }

  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
    'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  /** 'YYYY-MM' → 'Diciembre 2026' */
  function fmtMesNombre(mes) {
    const [y, m] = String(mes || '').split('-');
    return MESES[Number(m) - 1] ? `${MESES[Number(m) - 1]} ${y}` : mes;
  }

  function fechaHoy() {
    // NO usar toISOString() → devuelve UTC y a la noche adelanta un día
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function mesActual() {
    return fechaHoy().slice(0, 7);
  }

  function toast(msg, tipo) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast ' + (tipo || '');
    setTimeout(() => t.classList.add('hidden'), 2500);
  }

  function mostrarLoading(sel) {
    const el = document.querySelector(sel);
    if (el) el.innerHTML = '<div class="empty-state">Cargando...</div>';
  }

  /* ========== Gráficos SVG ========== */

  function svgArcoDonut(cx, cy, r, r2, inicio, fin) {
    const x1 = cx + r * Math.cos(inicio),  y1 = cy + r * Math.sin(inicio);
    const x2 = cx + r * Math.cos(fin),     y2 = cy + r * Math.sin(fin);
    const x3 = cx + r2 * Math.cos(fin),    y3 = cy + r2 * Math.sin(fin);
    const x4 = cx + r2 * Math.cos(inicio), y4 = cy + r2 * Math.sin(inicio);
    const largeArc = (fin - inicio) > Math.PI ? 1 : 0;
    return `M${x1},${y1} A${r},${r} 0 ${largeArc} 1 ${x2},${y2} L${x3},${y3} A${r2},${r2} 0 ${largeArc} 0 ${x4},${y4} Z`;
  }

  function renderDonutGastos(items, totalMes) {
    const cont = document.getElementById('graficoGastosCat');
    if (!items || !items.length) {
      cont.innerHTML = '';
      return;
    }

    // Agrupar cola larga en "Otros" si hay >6 categorías
    let visibles = items;
    if (items.length > 6) {
      const primeros = items.slice(0, 5);
      const resto = items.slice(5);
      const otros = { nombre: 'Otros', icono: '📦', total: resto.reduce((s, x) => s + x.total, 0) };
      visibles = [...primeros, otros];
    }

    const total = visibles.reduce((s, x) => s + x.total, 0);
    const size = 140, cx = size/2, cy = size/2;
    const r = 60, r2 = 38;

    let angulo = -Math.PI / 2;
    const paths = visibles.map((item, idx) => {
      const pct = item.total / total;
      const fin = angulo + Math.max(pct * 2 * Math.PI, 0.001);
      const color = COLORES_CHART[idx % COLORES_CHART.length];
      const d = svgArcoDonut(cx, cy, r, r2, angulo, fin);
      angulo = fin;
      return `<path d="${d}" fill="${color}"/>`;
    }).join('');

    const leyenda = visibles.map((item, idx) => {
      const pct = ((item.total / total) * 100).toFixed(0);
      const color = COLORES_CHART[idx % COLORES_CHART.length];
      return `
        <div class="legend-row">
          <span class="legend-dot" style="background:${color}"></span>
          <span class="legend-nombre">${item.icono || ''} ${item.nombre}</span>
          <span class="legend-monto">${fmtGs(item.total)}</span>
          <span class="legend-pct">${pct}%</span>
        </div>
      `;
    }).join('');

    cont.innerHTML = `
      <div class="chart-card">
        <div class="chart-title">Gastos por categoría</div>
        <div class="chart-subtitle">Total: ${fmtGs(total)}</div>
        <div class="donut-wrap">
          <svg class="donut-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
            ${paths}
            <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="donut-center-total">Este mes</text>
            <text x="${cx}" y="${cy + 12}" text-anchor="middle" class="donut-center-monto">${fmtGs(total)}</text>
          </svg>
          <div class="donut-legend">${leyenda}</div>
        </div>
      </div>
    `;
  }

  function renderBarrasEvolucion(data) {
    const cont = document.getElementById('graficoEvolucion');
    if (!data || !data.length) { cont.innerHTML = ''; return; }

    const maxV = Math.max(...data.map(d => Math.max(d.ingresos, d.gastos))) || 1;
    const W = 320, H = 160, padTop = 8, padBot = 28, padL = 6, padR = 6;
    const chartH = H - padTop - padBot;
    const groupW = (W - padL - padR) / data.length;
    const barW = Math.max(6, Math.min(14, groupW * 0.35));
    const gap = 3;

    const barras = data.map((d, i) => {
      const gx = padL + i * groupW + groupW / 2;
      const hIng = (d.ingresos / maxV) * chartH;
      const hGas = (d.gastos / maxV) * chartH;
      const xIng = gx - barW - gap/2;
      const xGas = gx + gap/2;
      const yIng = padTop + chartH - hIng;
      const yGas = padTop + chartH - hGas;
      const mesCorto = d.mes.slice(5) + '/' + d.mes.slice(2, 4);
      return `
        <rect x="${xIng}" y="${yIng}" width="${barW}" height="${hIng}" fill="#10b981" rx="2"/>
        <rect x="${xGas}" y="${yGas}" width="${barW}" height="${hGas}" fill="#ef4444" rx="2"/>
        <text x="${gx}" y="${H - 14}" text-anchor="middle" font-size="10" fill="#6b7280">${mesCorto}</text>
      `;
    }).join('');

    cont.innerHTML = `
      <div class="chart-card">
        <div class="chart-title">Ingresos vs Gastos (últimos 6 meses)</div>
        <svg class="barras-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
          ${barras}
        </svg>
        <div class="barras-leyenda">
          <span><span class="legend-dot" style="background:#10b981"></span> Ingresos</span>
          <span><span class="legend-dot" style="background:#ef4444"></span> Gastos</span>
        </div>
      </div>
    `;
  }

  /* ========== Navegacion ========== */
  document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
    btn.addEventListener('click', () => cambiarVista(btn.dataset.view));
  });

  function cambiarVista(vista) {
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    document.getElementById('view-' + vista).classList.remove('hidden');
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('activo', b.dataset.view === vista));
    window.scrollTo(0, 0);

    if (vista === 'dashboard')     cargarDashboard();
    if (vista === 'nuevo')         prepararNuevo();
    if (vista === 'historial')     cargarHistorial();
    if (vista === 'presupuestos')  { document.getElementById('presMes').value = mesActual(); cargarPresupuestos(); }
    if (vista === 'metas')         cargarMetas();
    if (vista === 'deudas')        cargarDeudasPrestamos();
    if (vista === 'gastosfijos')   { document.getElementById('gfMes').value = mesActual(); cargarGastosFijos(); }
    if (vista === 'cuentas')       cargarCuentasGestion();
    if (vista === 'categorias')    cargarCategoriasGestion();
    if (vista === 'ajustes')       cargarAjustes();
  }

  /* ========== Menú "Más" ========== */
  function toggleMenuMas(ev) {
    if (ev && ev.target !== ev.currentTarget) return;
    document.getElementById('menuMas').classList.toggle('hidden');
  }

  function irA(vista) {
    toggleMenuMas();
    cambiarVista(vista);
  }

  /* ========== Dashboard ========== */
  function cargarDashboard() {
    mostrarLoading('#listaCuentas');
    google.script.run
      .withSuccessHandler(renderDashboard)
      .withFailureHandler(e => toast('Error: ' + e.message, 'error'))
      .obtenerDashboard();
  }

  function renderDashboard(d) {
    document.getElementById('saldoTotal').textContent = fmtGs(d.saldoTotal);
    document.getElementById('mesActual').textContent = fmtMesNombre(d.mes);
    document.getElementById('ingresosMes').textContent = fmtGs(d.ingresosMes);
    document.getElementById('gastosMes').textContent = fmtGs(d.gastosMes);
    document.getElementById('balanceMes').textContent = 'Balance: ' + fmtGs(d.balanceMes);

    // Cuentas
    const cont = document.getElementById('listaCuentas');
    if (!d.cuentas.length) {
      cont.innerHTML = '<div class="empty-state">No hay cuentas cargadas</div>';
    } else {
      cont.innerHTML = d.cuentas.map(c => `
        <div class="cuenta-item">
          <div>
            <div class="cuenta-nombre">${c.nombre}</div>
            <div class="cuenta-tipo">${c.tipo}</div>
          </div>
          <div class="cuenta-saldo">${fmtGs(c.saldoActual)}</div>
        </div>
      `).join('');
    }

    // Donut de gastos por categoría del mes
    renderDonutGastos(d.gastosPorCategoria || [], d.gastosMes);

    // Barras evolución: se carga en background para no bloquear el dashboard
    cargarEvolucionMensual();

    // Ultimos movimientos
    const movsCont = document.getElementById('ultimosMovs');
    if (!d.ultimosMovimientos.length) {
      movsCont.innerHTML = '<div class="empty-state">Sin movimientos aun</div>';
    } else {
      movsCont.innerHTML = d.ultimosMovimientos.map(m => renderMovItem(m)).join('');
    }

    // Gastos fijos, deudas y prestamos resumen
    const extra = document.getElementById('resumenExtra');
    let html = '';

    if (d.gastosFijos && d.gastosFijos.total > 0) {
      const gf = d.gastosFijos;
      html += `<div class="gf-card" onclick="cambiarVista('gastosfijos')">
        <div class="gf-card-title">
          <strong>🧾 Gastos fijos del mes</strong>
          <span>${gf.pagados} de ${gf.total} pagados</span>
        </div>
        <div class="gf-card-info">
          ${gf.pendientes > 0
            ? `Pendiente: ${fmtGs(gf.totalPendienteEstimado)} · Tap para ver`
            : '¡Todos pagados este mes! 🎉'}
        </div>
      </div>`;
    } else {
      html += `<div class="gf-card" onclick="cambiarVista('gastosfijos')">
        <div class="gf-card-title">
          <strong>🧾 Gastos fijos</strong>
          <span>Configurar</span>
        </div>
        <div class="gf-card-info">Cargá tus gastos recurrentes (alquiler, servicios, etc.)</div>
      </div>`;
    }

    if (d.deudas.total > 0) {
      html += `<div class="card" style="margin-top:12px" onclick="cambiarVista('deudas')">
        <div class="card-label">Debo en total</div>
        <div class="card-value gasto">${fmtGs(d.deudas.total)}</div>
      </div>`;
    }
    if (d.prestamos.total > 0) {
      html += `<div class="card" style="margin-top:12px" onclick="cambiarVista('deudas')">
        <div class="card-label">Me deben en total</div>
        <div class="card-value ingreso">${fmtGs(d.prestamos.total)}</div>
      </div>`;
    }
    extra.innerHTML = html;
  }

  function renderMovItem(m) {
    let signo = '';
    let color = '';
    if (m.tipo === 'Ingreso') { signo = '+'; color = 'ingreso'; }
    if (m.tipo === 'Gasto') { signo = '−'; color = 'gasto'; }
    const cat = CATEGORIAS.find(c => c.id === m.categoria);
    const nombreCat = cat ? (cat.icono + ' ' + cat.nombre) : (m.tipo === 'Transferencia' ? '↔ Transferencia' : m.categoria);
    return `
      <div class="mov-item" onclick="modalDetalleMovimiento('${m.id}')">
        <div class="mov-info">
          <div class="mov-cat">${nombreCat}</div>
          <div class="mov-fecha">${fmtFecha(m.fecha)}</div>
          ${m.descripcion ? `<div class="mov-desc">${m.descripcion}</div>` : ''}
        </div>
        <div class="mov-monto ${color}">${signo}${fmtGs(m.monto)}</div>
      </div>
    `;
  }

  /* ========== Nuevo movimiento ========== */
  document.querySelectorAll('.tipo-btn').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.tipo-btn').forEach(x => x.classList.remove('activo'));
      b.classList.add('activo');
      tipoMovActual = b.dataset.tipo;
      ajustarFormNuevo();
    });
  });

  function prepararNuevo() {
    document.getElementById('mFecha').value = fechaHoy();
    document.getElementById('mMonto').value = '';
    document.getElementById('mDesc').value = '';
    cargarSelectoresNuevo();
    ajustarFormNuevo();
  }

  function cargarSelectoresNuevo() {
    google.script.run
      .withSuccessHandler(cs => {
        CUENTAS = cs;
        const opts = cs.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
        document.getElementById('mCuentaOrigen').innerHTML = opts;
        document.getElementById('mCuentaDestino').innerHTML = opts;
      })
      .listarCuentas(true);

    google.script.run
      .withSuccessHandler(cats => {
        CATEGORIAS = cats;
        ajustarFormNuevo();
      })
      .listarCategorias();
  }

  function ajustarFormNuevo() {
    const gr = document.getElementById('grupoCategoria');
    const grDest = document.getElementById('grupoCuentaDestino');
    const lbl = document.getElementById('lblCuentaOrigen');

    if (tipoMovActual === 'Transferencia') {
      gr.classList.add('hidden');
      grDest.classList.remove('hidden');
      lbl.textContent = 'Cuenta origen';
    } else {
      gr.classList.remove('hidden');
      grDest.classList.add('hidden');
      lbl.textContent = 'Cuenta';
      const catSel = document.getElementById('mCategoria');
      catSel.innerHTML = CATEGORIAS
        .filter(c => c.tipo === tipoMovActual)
        .map(c => `<option value="${c.id}">${c.icono} ${c.nombre}</option>`)
        .join('');
    }
  }

  function guardarMovimiento() {
    const monto = document.getElementById('mMonto').value;
    if (!monto || Number(monto) <= 0) {
      toast('Ingresa un monto valido', 'error');
      return;
    }
    const datos = {
      tipo: tipoMovActual,
      fecha: document.getElementById('mFecha').value,
      cuentaOrigen: document.getElementById('mCuentaOrigen').value,
      cuentaDestino: tipoMovActual === 'Transferencia' ? document.getElementById('mCuentaDestino').value : '',
      categoria: tipoMovActual !== 'Transferencia' ? document.getElementById('mCategoria').value : '',
      monto: Number(monto),
      descripcion: document.getElementById('mDesc').value
    };

    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          const cat = CATEGORIAS.find(c => c.id === datos.categoria);
          const cta = id => (CUENTAS.find(c => c.id === id) || {}).nombre || '';
          const detalle = datos.tipo === 'Transferencia'
            ? `${fmtGs(datos.monto)} · ${cta(datos.cuentaOrigen)} → ${cta(datos.cuentaDestino)}`
            : `${fmtGs(datos.monto)}${cat ? ' · ' + cat.icono + ' ' + cat.nombre : ''}`;
          const titulo = { Gasto: 'Gasto guardado', Ingreso: 'Ingreso guardado', Transferencia: 'Transferencia guardada' }[datos.tipo];
          avisoGuardado(titulo, detalle);
          cambiarVista('dashboard');
        } else {
          toast(res.error, 'error');
        }
      })
      .withFailureHandler(e => toast(e.message, 'error'))
      .registrarMovimiento(datos);
  }

  /* ========== Evolución mensual (dashboard) ========== */
  function cargarEvolucionMensual() {
    google.script.run
      .withSuccessHandler(data => renderBarrasEvolucion(data))
      .withFailureHandler(() => { /* silent */ })
      .evolucionMensual(6);
  }

  /* ========== Historial ========== */
  function cargarHistorial() {
    if (!CATEGORIAS.length) {
      google.script.run.withSuccessHandler(cs => { CATEGORIAS = cs; popularFiltroCategoria(); cargarHistorial(); }).listarCategorias();
      return;
    }
    if (!CUENTAS.length) {
      google.script.run.withSuccessHandler(cs => {
        CUENTAS = cs;
        const sel = document.getElementById('filtroCuenta');
        sel.innerHTML = '<option value="">Todas las cuentas</option>' +
          cs.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
        cargarHistorial();
      }).listarCuentas(true);
      return;
    }

    // Si el select de categoría está vacío (primera carga), poblarlo
    const selCat = document.getElementById('filtroCategoria');
    if (selCat && selCat.options.length <= 1) popularFiltroCategoria();

    mostrarLoading('#historial');
    const filtros = {
      tipo: document.getElementById('filtroTipo').value,
      cuenta: document.getElementById('filtroCuenta').value,
      categoria: document.getElementById('filtroCategoria').value,
      texto: document.getElementById('filtroTexto').value,
      desde: document.getElementById('filtroDesde').value,
      hasta: document.getElementById('filtroHasta').value,
      limite: 500
    };
    google.script.run
      .withSuccessHandler(movs => {
        const cont = document.getElementById('historial');
        const resumen = document.getElementById('historialResumen');
        if (!movs.length) {
          cont.innerHTML = '<div class="empty-state">Sin movimientos que coincidan</div>';
          resumen.innerHTML = '';
        } else {
          const totalIng = movs.filter(m => m.tipo === 'Ingreso').reduce((s, m) => s + m.monto, 0);
          const totalGas = movs.filter(m => m.tipo === 'Gasto').reduce((s, m) => s + m.monto, 0);
          resumen.innerHTML = `
            <span>${movs.length} movimiento${movs.length === 1 ? '' : 's'}</span>
            <span>Ingresos: <strong class="ingreso">${fmtGs(totalIng)}</strong> · Gastos: <strong class="gasto">${fmtGs(totalGas)}</strong></span>
          `;
          cont.innerHTML = movs.map(m => renderMovItem(m)).join('');
        }
      })
      .listarMovimientos(filtros);
  }

  /** Búsqueda con debounce para no llamar en cada tecla */
  function onBuscarTexto() {
    if (debounceBusqueda) clearTimeout(debounceBusqueda);
    debounceBusqueda = setTimeout(cargarHistorial, 400);
  }

  function limpiarFiltros() {
    document.getElementById('filtroTipo').value = '';
    document.getElementById('filtroCuenta').value = '';
    document.getElementById('filtroCategoria').value = '';
    document.getElementById('filtroTexto').value = '';
    document.getElementById('filtroDesde').value = '';
    document.getElementById('filtroHasta').value = '';
    popularFiltroCategoria();
    cargarHistorial();
  }

  /** Puebla el select de categoría según el tipo seleccionado */
  function popularFiltroCategoria() {
    const tipo = document.getElementById('filtroTipo').value;
    const sel = document.getElementById('filtroCategoria');
    if (!sel) return;
    const valorActual = sel.value;
    // Si tipo es Transferencia o vacío, mostrar todas las categorías
    const cats = (!tipo || tipo === 'Transferencia')
      ? CATEGORIAS
      : CATEGORIAS.filter(c => c.tipo === tipo);
    sel.innerHTML = '<option value="">Todas las categorías</option>' +
      cats.map(c => `<option value="${c.id}">${c.icono || ''} ${c.nombre}</option>`).join('');
    // Preservar la selección si sigue disponible
    if (valorActual && cats.find(c => c.id === valorActual)) {
      sel.value = valorActual;
    }
  }

  /** Handler cuando cambia el tipo: repuebla categorías y recarga */
  function onCambiarTipoFiltro() {
    popularFiltroCategoria();
    cargarHistorial();
  }

  /* ========== Presupuestos ========== */
  function cargarPresupuestos() {
    const mes = document.getElementById('presMes').value || mesActual();
    mostrarLoading('#listaPresupuestos');
    google.script.run
      .withSuccessHandler(ps => {
        const cont = document.getElementById('listaPresupuestos');
        if (!ps.length) {
          cont.innerHTML = '<div class="empty-state">Sin presupuestos para este mes</div>';
        } else {
          cont.innerHTML = ps.map(p => {
            const pct = Math.min(p.porcentaje * 100, 100);
            const clase = pct > 90 ? 'alto' : (pct > 70 ? 'medio' : '');
            return `
              <div class="presupuesto-item">
                <div class="presupuesto-header">
                  <div class="presupuesto-cat">${p.icono} ${p.categoriaNombre}</div>
                  <div class="presupuesto-monto">${fmtGs(p.gastado)} / ${fmtGs(p.presupuestado)}</div>
                </div>
                <div class="progress-bar">
                  <div class="progress-fill ${clase}" style="width:${pct}%"></div>
                </div>
              </div>
            `;
          }).join('');
        }
      })
      .listarPresupuestos(mes);
  }

  function mostrarModalPresupuesto() {
    google.script.run.withSuccessHandler(cats => {
      const opts = cats.filter(c => c.tipo === 'Gasto').map(c => `<option value="${c.id}">${c.icono} ${c.nombre}</option>`).join('');
      const body = `
        <h3>Definir presupuesto</h3>
        <label>Mes</label>
        <input type="month" id="pMes" value="${document.getElementById('presMes').value || mesActual()}">
        <label>Categoria</label>
        <select id="pCat">${opts}</select>
        <label>Monto</label>
        <input type="number" id="pMonto" min="1" placeholder="0">
        <button class="btn-primary" onclick="guardarPresupuesto()">Guardar</button>
      `;
      document.getElementById('modalBody').innerHTML = body;
      document.getElementById('modal').classList.remove('hidden');
    }).listarCategorias('Gasto');
  }

  function guardarPresupuesto() {
    const mes = document.getElementById('pMes').value;
    const cat = document.getElementById('pCat').value;
    const monto = document.getElementById('pMonto').value;
    if (!monto || Number(monto) <= 0) { toast('Monto invalido', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Presupuesto guardado', 'ok');
          cerrarModal();
          cargarPresupuestos();
        }
      })
      .definirPresupuesto(mes, cat, Number(monto));
  }

  /* ========== Metas ========== */
  function cargarMetas() {
    mostrarLoading('#listaMetas');
    google.script.run
      .withSuccessHandler(metas => {
        const cont = document.getElementById('listaMetas');
        if (!metas.length) {
          cont.innerHTML = '<div class="empty-state">Sin metas cargadas</div>';
        } else {
          cont.innerHTML = metas.map(m => {
            const pct = Math.min(m.porcentaje * 100, 100).toFixed(1);
            return `
              <div class="meta-card">
                <div class="meta-nombre">${m.nombre}</div>
                <div class="meta-fecha">Objetivo: ${m.fechaObjetivo ? fmtFecha(m.fechaObjetivo) : 'sin fecha'}</div>
                <div class="meta-monto">
                  <span>${fmtGs(m.ahorrado)}</span>
                  <span>${fmtGs(m.montoObjetivo)}</span>
                </div>
                <div class="progress-bar">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
                <div class="meta-porcentaje">${pct}% completado</div>
                <div class="deuda-acciones">
                  <button onclick="modalAportarMeta('${m.id}')">+ Aportar</button>
                </div>
              </div>
            `;
          }).join('');
        }
      })
      .listarMetas(true);
  }

  function mostrarModalMeta() {
    const body = `
      <h3>Nueva meta</h3>
      <label>Nombre</label>
      <input type="text" id="metNombre" placeholder="Ej: Vacaciones">
      <label>Monto objetivo</label>
      <input type="number" id="metMonto" min="1" placeholder="0">
      <label>Fecha objetivo</label>
      <input type="date" id="metFecha">
      <label>Ahorrado inicial (opcional)</label>
      <input type="number" id="metInicial" min="0" value="0">
      <button class="btn-primary" onclick="guardarMeta()">Crear meta</button>
    `;
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modal').classList.remove('hidden');
  }

  function guardarMeta() {
    const datos = {
      nombre: document.getElementById('metNombre').value,
      montoObjetivo: Number(document.getElementById('metMonto').value),
      fechaObjetivo: document.getElementById('metFecha').value,
      ahorradoInicial: Number(document.getElementById('metInicial').value)
    };
    if (!datos.nombre || datos.montoObjetivo <= 0) { toast('Datos invalidos', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Meta creada', 'ok');
          cerrarModal();
          cargarMetas();
        }
      })
      .crearMeta(datos);
  }

  function modalAportarMeta(id) {
    const body = `
      <h3>Aportar a meta</h3>
      <label>Monto a aportar</label>
      <input type="number" id="aporteMonto" min="1" placeholder="0">
      <button class="btn-primary" onclick="confirmarAporte('${id}')">Aportar</button>
    `;
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modal').classList.remove('hidden');
  }

  function confirmarAporte(id) {
    const monto = Number(document.getElementById('aporteMonto').value);
    if (monto <= 0) { toast('Monto invalido', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Aporte registrado', 'ok');
          cerrarModal();
          cargarMetas();
        }
      })
      .aportarAMeta(id, monto);
  }

  /* ========== Deudas y Prestamos ========== */
  function cambiarTabDeudas(tab) {
    tabDeudasActual = tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('activo', t.dataset.tab === tab));
    cargarDeudasPrestamos();
  }

  function cargarDeudasPrestamos() {
    mostrarLoading('#listaDeudas');
    const fn = tabDeudasActual === 'deudas' ? 'listarDeudas' : 'listarPrestamos';
    google.script.run
      .withSuccessHandler(items => {
        const cont = document.getElementById('listaDeudas');
        if (!items.length) {
          cont.innerHTML = '<div class="empty-state">Sin registros</div>';
        } else {
          cont.innerHTML = items.map(d => `
            <div class="deuda-item">
              <div class="deuda-header">
                <div class="deuda-nombre">${d.contraparte}</div>
                <div class="deuda-saldo">${fmtGs(d.saldo)}</div>
              </div>
              <div class="deuda-info">${d.concepto || ''} · Original ${fmtGs(d.montoOriginal)} · Desde ${fmtFecha(d.fecha)}</div>
              <div class="deuda-acciones">
                <button onclick="modalRegistrarPago('${d.id}', '${tabDeudasActual}')">
                  ${tabDeudasActual === 'deudas' ? 'Registrar pago' : 'Registrar cobro'}
                </button>
              </div>
            </div>
          `).join('');
        }
      })[fn](true);
  }

  function mostrarModalDeuda() {
    const esDeuda = tabDeudasActual === 'deudas';
    const body = `
      <h3>${esDeuda ? 'Nueva deuda (le debo)' : 'Nuevo prestamo (me deben)'}</h3>
      <label>${esDeuda ? 'Acreedor' : 'Deudor'}</label>
      <input type="text" id="dContra" placeholder="Nombre">
      <label>Concepto</label>
      <input type="text" id="dConcepto" placeholder="Ej: Prestamo personal">
      <label>Monto</label>
      <input type="number" id="dMonto" min="1" placeholder="0">
      <label>Fecha</label>
      <input type="date" id="dFecha" value="${fechaHoy()}">
      <button class="btn-primary" onclick="guardarDeudaPrestamo()">Guardar</button>
    `;
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modal').classList.remove('hidden');
  }

  function guardarDeudaPrestamo() {
    const esDeuda = tabDeudasActual === 'deudas';
    const datos = {
      concepto: document.getElementById('dConcepto').value,
      montoOriginal: Number(document.getElementById('dMonto').value),
      fecha: document.getElementById('dFecha').value
    };
    if (esDeuda) datos.acreedor = document.getElementById('dContra').value;
    else datos.deudor = document.getElementById('dContra').value;

    if (!datos[esDeuda ? 'acreedor' : 'deudor'] || datos.montoOriginal <= 0) {
      toast('Datos invalidos', 'error');
      return;
    }

    const fn = esDeuda ? 'crearDeuda' : 'crearPrestamo';
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Guardado', 'ok');
          cerrarModal();
          cargarDeudasPrestamos();
        }
      })[fn](datos);
  }

  function modalRegistrarPago(idRef, tab) {
    google.script.run
      .withSuccessHandler(cs => {
        const opts = cs.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
        const body = `
          <h3>${tab === 'deudas' ? 'Registrar pago' : 'Registrar cobro'}</h3>
          <label>Monto</label>
          <input type="number" id="pgMonto" min="1" placeholder="0">
          <label>Fecha</label>
          <input type="date" id="pgFecha" value="${fechaHoy()}">
          <label>Cuenta</label>
          <select id="pgCuenta">${opts}</select>
          <label>Descripcion (opcional)</label>
          <input type="text" id="pgDesc">
          <button class="btn-primary" onclick="confirmarPago('${idRef}', '${tab}')">Guardar</button>
        `;
        document.getElementById('modalBody').innerHTML = body;
        document.getElementById('modal').classList.remove('hidden');
      })
      .listarCuentas(true);
  }

  function confirmarPago(idRef, tab) {
    const datos = {
      idReferencia: idRef,
      monto: Number(document.getElementById('pgMonto').value),
      fecha: document.getElementById('pgFecha').value,
      cuenta: document.getElementById('pgCuenta').value,
      descripcion: document.getElementById('pgDesc').value
    };
    if (datos.monto <= 0) { toast('Monto invalido', 'error'); return; }

    const fn = tab === 'deudas' ? 'registrarPagoDeuda' : 'registrarCobroPrestamo';
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          avisoGuardado(tab === 'deudas' ? 'Pago registrado' : 'Cobro registrado', fmtGs(datos.monto));
          cerrarModal();
          cargarDeudasPrestamos();
        } else {
          toast(res.error, 'error');
        }
      })[fn](datos);
  }

  /* ========== Gastos Fijos ========== */
  function cargarGastosFijos() {
    const mes = document.getElementById('gfMes').value || mesActual();
    mostrarLoading('#listaGastosFijos');
    google.script.run
      .withSuccessHandler(data => renderGastosFijos(data, mes))
      .withFailureHandler(e => toast('Error: ' + (e.message || e), 'error'))
      .estadoGastosFijosMes(mes);
  }

  function renderGastosFijos(data, mes) {
    // Resumen
    const r = data.resumen || {};
    document.getElementById('gfResumen').innerHTML = `
      <div class="card">
        <div class="card-label">Pagados</div>
        <div class="card-value ingreso">${r.pagados || 0} / ${r.total || 0}</div>
      </div>
      <div class="card">
        <div class="card-label">Pendiente estimado</div>
        <div class="card-value gasto">${fmtGs(r.totalPendienteEstimado || 0)}</div>
      </div>
    `;

    // Lista
    const cont = document.getElementById('listaGastosFijos');
    if (!data.items || !data.items.length) {
      cont.innerHTML = '<div class="empty-state">Sin gastos fijos cargados.<br>Toca "+ Nuevo gasto fijo" para empezar.</div>';
      return;
    }

    cont.innerHTML = data.items.map(g => {
      const claseEstado = g.pagado ? 'pagado' : 'pendiente';
      const diaTxt = g.diaEsperado ? `Día ${g.diaEsperado} del mes` : 'Sin día fijo';
      let acciones = '';
      if (g.pagado) {
        acciones = `
          <div class="gf-item-pagado-info">✅ Pagado ${fmtFecha(g.fechaPago)} · ${fmtGs(g.montoReal)}</div>
          <div class="gf-item-acciones">
            <button class="btn-editar" onclick="modalEditarGastoFijo('${g.id}')">Editar</button>
            <button class="btn-desmarcar" onclick="confirmarDesmarcar('${g.id}', '${g.nombre.replace(/'/g, "\\'")}')">Desmarcar</button>
          </div>
        `;
      } else {
        acciones = `
          <div class="gf-item-acciones">
            <button class="btn-pagar" onclick="modalMarcarPagado('${g.id}')">Marcar pagado</button>
            <button class="btn-editar" onclick="modalEditarGastoFijo('${g.id}')">Editar</button>
          </div>
        `;
      }
      return `
        <div class="gf-item ${claseEstado}">
          <div class="gf-item-header">
            <div>
              <div class="gf-item-nombre">${g.icono || '🧾'} ${g.nombre}</div>
              <div class="gf-item-dia">${diaTxt} · ${g.cuentaNombre}</div>
            </div>
            <div class="gf-item-estimado">${fmtGs(g.montoEstimado)}</div>
          </div>
          ${acciones}
        </div>
      `;
    }).join('');
  }

  function mostrarModalGastoFijo() {
    // Cargar cuentas y categorias, luego mostrar
    google.script.run.withSuccessHandler(cs => {
      google.script.run.withSuccessHandler(cats => {
        const optsCta = cs.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
        const optsCat = cats.filter(c => c.tipo === 'Gasto')
          .map(c => `<option value="${c.id}">${c.icono} ${c.nombre}</option>`).join('');
        const mesSel = document.getElementById('gfMes').value || mesActual();
        const body = `
          <h3>Nuevo gasto fijo</h3>
          <label>Nombre</label>
          <input type="text" id="gfNombre" placeholder="Ej: Alquiler, Netflix">
          <label>Categoria</label>
          <select id="gfCat">${optsCat}</select>
          <label>Cuenta por defecto</label>
          <select id="gfCuenta">${optsCta}</select>
          <label>Monto estimado</label>
          <input type="number" id="gfMonto" min="1" placeholder="0">
          <label>Día esperado del mes (opcional)</label>
          <input type="number" id="gfDia" min="1" max="31" placeholder="1-31">
          <label>Mes</label>
          <input type="month" id="gfMesFijo" value="${mesSel}">
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px">
            Este gasto fijo pertenece solo a este mes. Para armar otros meses usá el botón "Copiar del mes anterior".
          </div>
          <button class="btn-primary" onclick="guardarGastoFijo()">Guardar</button>
        `;
        document.getElementById('modalBody').innerHTML = body;
        document.getElementById('modal').classList.remove('hidden');
      }).listarCategorias('Gasto');
    }).listarCuentas(true);
  }

  function guardarGastoFijo() {
    const datos = {
      nombre: document.getElementById('gfNombre').value.trim(),
      categoria: document.getElementById('gfCat').value,
      cuentaDefecto: document.getElementById('gfCuenta').value,
      montoEstimado: Number(document.getElementById('gfMonto').value),
      diaEsperado: Number(document.getElementById('gfDia').value) || 0,
      mes: document.getElementById('gfMesFijo').value || mesActual()
    };
    if (!datos.nombre || datos.montoEstimado <= 0) {
      toast('Nombre y monto son obligatorios', 'error');
      return;
    }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Gasto fijo creado', 'ok');
          cerrarModal();
          cargarGastosFijos();
        } else toast(res.error, 'error');
      })
      .crearGastoFijo(datos);
  }

  function modalEditarGastoFijo(id) {
    google.script.run.withSuccessHandler(items => {
      const g = items.find(x => x.id === id);
      if (!g) { toast('No encontrado', 'error'); return; }
      google.script.run.withSuccessHandler(cs => {
        google.script.run.withSuccessHandler(cats => {
          const optsCta = cs.map(c => `<option value="${c.id}" ${c.id === g.cuentaDefecto ? 'selected' : ''}>${c.nombre}</option>`).join('');
          const optsCat = cats.filter(c => c.tipo === 'Gasto')
            .map(c => `<option value="${c.id}" ${c.id === g.categoria ? 'selected' : ''}>${c.icono} ${c.nombre}</option>`).join('');
          const mesVal = g.mes || mesActual();
          const body = `
            <h3>Editar gasto fijo</h3>
            <label>Nombre</label>
            <input type="text" id="gfeNombre" value="${g.nombre}">
            <label>Categoria</label>
            <select id="gfeCat">${optsCat}</select>
            <label>Cuenta por defecto</label>
            <select id="gfeCuenta">${optsCta}</select>
            <label>Monto estimado</label>
            <input type="number" id="gfeMonto" min="1" value="${g.montoEstimado}">
            <label>Día esperado del mes</label>
            <input type="number" id="gfeDia" min="1" max="31" value="${g.diaEsperado || ''}">
            <label>Mes al que pertenece</label>
            <input type="month" id="gfeMes" value="${mesVal}">
            <div style="font-size:11px;color:var(--text-muted);margin-top:4px">
              Cambiar el mes mueve este gasto fijo a otro mes.
            </div>
            <button class="btn-primary" onclick="guardarEdicionGastoFijo('${id}')">Guardar</button>
            <button class="btn-secundario" style="border-color:var(--danger);color:var(--danger)" onclick="confirmarEliminarGastoFijo('${id}')">Eliminar</button>
          `;
          document.getElementById('modalBody').innerHTML = body;
          document.getElementById('modal').classList.remove('hidden');
        }).listarCategorias('Gasto');
      }).listarCuentas(false);
    }).listarGastosFijos(false);
  }

  function guardarEdicionGastoFijo(id) {
    const cambios = {
      nombre: document.getElementById('gfeNombre').value.trim(),
      categoria: document.getElementById('gfeCat').value,
      cuentaDefecto: document.getElementById('gfeCuenta').value,
      montoEstimado: Number(document.getElementById('gfeMonto').value),
      diaEsperado: Number(document.getElementById('gfeDia').value) || 0,
      mes: document.getElementById('gfeMes').value || mesActual()
    };
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Actualizado', 'ok');
          cerrarModal();
          cargarGastosFijos();
        } else toast(res.error, 'error');
      })
      .actualizarGastoFijo(id, cambios);
  }

  function confirmarEliminarGastoFijo(id) {
    if (!confirm('¿Eliminar este gasto fijo? Los pagos ya registrados se mantienen.')) return;
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Eliminado', 'ok');
          cerrarModal();
          cargarGastosFijos();
        }
      })
      .eliminarGastoFijo(id);
  }

  function modalMarcarPagado(idGF) {
    google.script.run.withSuccessHandler(items => {
      const g = items.find(x => x.id === idGF);
      if (!g) return;
      google.script.run.withSuccessHandler(cs => {
        const optsCta = cs.map(c => `<option value="${c.id}" ${c.id === g.cuentaDefecto ? 'selected' : ''}>${c.nombre}</option>`).join('');
        const body = `
          <h3>Marcar como pagado</h3>
          <div style="font-size:13px;color:var(--text-muted);margin-bottom:8px">${g.icono || ''} ${g.nombre}</div>
          <label>Monto real</label>
          <input type="number" id="mpMonto" min="1" value="${g.montoEstimado}">
          <label>Fecha</label>
          <input type="date" id="mpFecha" value="${fechaHoy()}">
          <label>Cuenta</label>
          <select id="mpCuenta">${optsCta}</select>
          <label>Descripción (opcional)</label>
          <input type="text" id="mpDesc" placeholder="Nota">
          <button class="btn-primary" onclick="confirmarMarcarPagado('${idGF}')">Confirmar pago</button>
        `;
        document.getElementById('modalBody').innerHTML = body;
        document.getElementById('modal').classList.remove('hidden');
      }).listarCuentas(true);
    }).listarGastosFijos(false);
  }

  function confirmarMarcarPagado(idGF) {
    const datos = {
      idGastoFijo: idGF,
      monto: Number(document.getElementById('mpMonto').value),
      fecha: document.getElementById('mpFecha').value,
      cuenta: document.getElementById('mpCuenta').value,
      descripcion: document.getElementById('mpDesc').value
    };
    if (datos.monto <= 0) { toast('Monto invalido', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          avisoGuardado('Gasto fijo pagado', fmtGs(datos.monto));
          cerrarModal();
          cargarGastosFijos();
        } else toast(res.error, 'error');
      })
      .marcarPagadoGastoFijo(datos);
  }

  function confirmarDesmarcar(idGF, nombre) {
    if (!confirm(`Deshacer el pago de "${nombre}"? Se eliminará el movimiento asociado.`)) return;
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Pago deshecho', 'ok');
          cargarGastosFijos();
        } else toast(res.error, 'error');
      })
      .desmarcarPagoGastoFijo(idGF);
  }

  function confirmarCopiarMesAnterior() {
    const mesDestino = document.getElementById('gfMes').value || mesActual();
    if (!confirm(`Copiar los gastos fijos del mes anterior a ${mesDestino}? Los duplicados por nombre se omiten. Los copiados quedarán como pendientes.`)) return;
    google.script.run
      .withSuccessHandler(res => {
        if (!res.ok) { toast(res.error || 'Error', 'error'); return; }
        if (res.copiados === 0 && res.omitidos === 0) {
          toast(res.mensaje || `Sin gastos fijos en ${res.mesAnterior}`, 'error');
        } else {
          let msg = `${res.copiados} copiado(s)`;
          if (res.omitidos > 0) msg += `, ${res.omitidos} omitido(s) (ya existían)`;
          toast(msg, 'ok');
        }
        cargarGastosFijos();
      })
      .withFailureHandler(e => toast(e.message || 'Error', 'error'))
      .copiarGastosFijosDelMesAnterior(mesDestino);
  }

  /* ========== Gestión de Cuentas ========== */
  const TIPOS_CUENTA_UI = ['Efectivo', 'Banco', 'Tarjeta Credito', 'Billetera Digital', 'Ahorro'];

  function cargarCuentasGestion() {
    mostrarLoading('#listaCuentasGestion');
    google.script.run
      .withSuccessHandler(cs => {
        CUENTAS = cs.filter(c => c.activa);
        const cont = document.getElementById('listaCuentasGestion');
        if (!cs.length) {
          cont.innerHTML = '<div class="empty-state">Sin cuentas. Toca "+ Nueva cuenta".</div>';
          return;
        }
        cont.innerHTML = cs.map(c => `
          <div class="cuenta-gestion-item ${c.activa ? '' : 'inactiva'}" onclick="modalEditarCuenta('${c.id}')">
            <div class="cuenta-gestion-info">
              <div class="cuenta-gestion-nombre">${c.nombre} ${c.activa ? '' : '· inactiva'}</div>
              <div class="cuenta-gestion-tipo">${c.tipo}</div>
            </div>
            <div>
              <div class="cuenta-gestion-saldo">${fmtGs(c.saldoActual)}</div>
              <div class="cuenta-gestion-inicial">Inicial: ${fmtGs(c.saldoInicial)}</div>
            </div>
          </div>
        `).join('');
      })
      .listarCuentas(false);
  }

  function mostrarModalCuenta() {
    const opts = TIPOS_CUENTA_UI.map(t => `<option value="${t}">${t}</option>`).join('');
    const body = `
      <h3>Nueva cuenta</h3>
      <label>Nombre</label>
      <input type="text" id="cNombre" placeholder="Ej: Banco Itaú">
      <label>Tipo</label>
      <select id="cTipo">${opts}</select>
      <label>Saldo inicial</label>
      <input type="number" id="cSaldo" value="0" step="1">
      <button class="btn-primary" onclick="guardarCuenta()">Crear cuenta</button>
    `;
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modal').classList.remove('hidden');
  }

  function guardarCuenta() {
    const datos = {
      nombre: document.getElementById('cNombre').value.trim(),
      tipo: document.getElementById('cTipo').value,
      saldoInicial: Number(document.getElementById('cSaldo').value) || 0
    };
    if (!datos.nombre) { toast('Falta el nombre', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Cuenta creada', 'ok');
          cerrarModal();
          cargarCuentasGestion();
        } else toast(res.error, 'error');
      })
      .crearCuenta(datos);
  }

  function modalEditarCuenta(id) {
    google.script.run.withSuccessHandler(cs => {
      const c = cs.find(x => x.id === id);
      if (!c) return;
      const opts = TIPOS_CUENTA_UI.map(t => `<option value="${t}" ${t === c.tipo ? 'selected' : ''}>${t}</option>`).join('');
      const body = `
        <h3>Editar cuenta</h3>
        <label>Nombre</label>
        <input type="text" id="ceNombre" value="${c.nombre}">
        <label>Tipo</label>
        <select id="ceTipo">${opts}</select>
        <label>Saldo inicial</label>
        <input type="number" id="ceSaldo" value="${c.saldoInicial}" step="1">
        <div class="form-row">
          <label>Cuenta activa</label>
          <label class="switch">
            <input type="checkbox" id="ceActiva" ${c.activa ? 'checked' : ''}>
            <span class="switch-slider"></span>
          </label>
        </div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:4px">
          Desactivar oculta la cuenta en formularios pero conserva los movimientos históricos.
        </div>
        <button class="btn-primary" onclick="guardarEdicionCuenta('${id}')">Guardar</button>
      `;
      document.getElementById('modalBody').innerHTML = body;
      document.getElementById('modal').classList.remove('hidden');
    }).listarCuentas(false);
  }

  function guardarEdicionCuenta(id) {
    const cambios = {
      nombre: document.getElementById('ceNombre').value.trim(),
      tipo: document.getElementById('ceTipo').value,
      saldoInicial: Number(document.getElementById('ceSaldo').value) || 0,
      activa: document.getElementById('ceActiva').checked
    };
    if (!cambios.nombre) { toast('Falta el nombre', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Guardado', 'ok');
          cerrarModal();
          cargarCuentasGestion();
        } else toast(res.error, 'error');
      })
      .actualizarCuenta(id, cambios);
  }

  /* ========== Gestión de Categorías ========== */
  function cambiarTabCategorias(tipo) {
    tabCategoriasActual = tipo;
    document.querySelectorAll('#view-categorias .tab').forEach(t =>
      t.classList.toggle('activo', t.dataset.tab === tipo));
    cargarCategoriasGestion();
  }

  function cargarCategoriasGestion() {
    mostrarLoading('#listaCategoriasGestion');
    google.script.run
      .withSuccessHandler(cats => {
        const cont = document.getElementById('listaCategoriasGestion');
        if (!cats.length) {
          cont.innerHTML = '<div class="empty-state">Sin categorías. Toca "+ Nueva categoría".</div>';
          return;
        }
        cont.innerHTML = cats.map(c => `
          <div class="cat-gestion-item" onclick="modalEditarCategoria('${c.id}')">
            <div class="cat-gestion-info">
              <div class="cat-gestion-icono">${c.icono || '📦'}</div>
              <div class="cat-gestion-nombre">${c.nombre}</div>
            </div>
            <div class="cat-gestion-arrow">›</div>
          </div>
        `).join('');
      })
      .listarCategorias(tabCategoriasActual);
  }

  function renderIconoSelector(seleccionado) {
    iconoSeleccionado = seleccionado || ICONOS_DISPONIBLES[0];
    return `<div class="icono-selector" id="iconoSelector">${
      ICONOS_DISPONIBLES.map(ic => `
        <button class="icono-btn ${ic === iconoSeleccionado ? 'selected' : ''}"
                onclick="seleccionarIcono('${ic}')" type="button">${ic}</button>
      `).join('')
    }</div>`;
  }

  function seleccionarIcono(ic) {
    iconoSeleccionado = ic;
    document.querySelectorAll('.icono-btn').forEach(b => {
      b.classList.toggle('selected', b.textContent === ic);
    });
  }

  function mostrarModalCategoria() {
    const body = `
      <h3>Nueva categoría</h3>
      <label>Nombre</label>
      <input type="text" id="catNombre" placeholder="Ej: Combustible">
      <label>Tipo</label>
      <select id="catTipo">
        <option value="Gasto" ${tabCategoriasActual === 'Gasto' ? 'selected' : ''}>Gasto</option>
        <option value="Ingreso" ${tabCategoriasActual === 'Ingreso' ? 'selected' : ''}>Ingreso</option>
      </select>
      <label>Ícono</label>
      ${renderIconoSelector('')}
      <button class="btn-primary" onclick="guardarCategoria()">Crear</button>
    `;
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modal').classList.remove('hidden');
  }

  function guardarCategoria() {
    const datos = {
      nombre: document.getElementById('catNombre').value.trim(),
      tipo: document.getElementById('catTipo').value,
      icono: iconoSeleccionado
    };
    if (!datos.nombre) { toast('Falta el nombre', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Categoría creada', 'ok');
          cerrarModal();
          tabCategoriasActual = datos.tipo;
          document.querySelectorAll('#view-categorias .tab').forEach(t =>
            t.classList.toggle('activo', t.dataset.tab === datos.tipo));
          cargarCategoriasGestion();
        }
      })
      .crearCategoria(datos);
  }

  function modalEditarCategoria(id) {
    google.script.run.withSuccessHandler(cats => {
      const c = cats.find(x => x.id === id);
      if (!c) return;
      const body = `
        <h3>Editar categoría</h3>
        <label>Nombre</label>
        <input type="text" id="ceCatNombre" value="${c.nombre}">
        <label>Ícono</label>
        ${renderIconoSelector(c.icono)}
        <button class="btn-primary" onclick="guardarEdicionCategoria('${id}')">Guardar</button>
        <button class="btn-secundario" style="border-color:var(--danger);color:var(--danger)" onclick="confirmarEliminarCategoria('${id}', '${c.nombre.replace(/'/g, "\\'")}')">Eliminar</button>
      `;
      document.getElementById('modalBody').innerHTML = body;
      document.getElementById('modal').classList.remove('hidden');
    }).listarCategorias();
  }

  function guardarEdicionCategoria(id) {
    const cambios = {
      nombre: document.getElementById('ceCatNombre').value.trim(),
      icono: iconoSeleccionado
    };
    if (!cambios.nombre) { toast('Falta el nombre', 'error'); return; }
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Guardado', 'ok');
          cerrarModal();
          cargarCategoriasGestion();
        }
      })
      .actualizarCategoria(id, cambios);
  }

  function confirmarEliminarCategoria(id, nombre) {
    if (!confirm(`¿Eliminar la categoría "${nombre}"? Los movimientos que la usaban seguirán existiendo pero quedarán sin categoría visible.`)) return;
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Categoría eliminada', 'ok');
          cerrarModal();
          cargarCategoriasGestion();
        }
      })
      .eliminarCategoria(id);
  }

  /* ========== Edición y eliminación de movimientos ========== */
  function modalDetalleMovimiento(id) {
    google.script.run
      .withSuccessHandler(m => {
        if (!m) { toast('No encontrado', 'error'); return; }
        // Cargar cuentas y categorias en paralelo
        google.script.run.withSuccessHandler(cs => {
          google.script.run.withSuccessHandler(cats => {
            renderModalDetalleMov(m, cs, cats);
          }).listarCategorias();
        }).listarCuentas(false);
      })
      .obtenerMovimiento(id);
  }

  function renderModalDetalleMov(m, cuentas, categorias) {
    const optsCta = cuentas.map(c => `<option value="${c.id}" ${c.id === m.cuentaOrigen ? 'selected' : ''}>${c.nombre}${c.activa ? '' : ' (inactiva)'}</option>`).join('');
    const optsCtaDest = cuentas.map(c => `<option value="${c.id}" ${c.id === m.cuentaDestino ? 'selected' : ''}>${c.nombre}${c.activa ? '' : ' (inactiva)'}</option>`).join('');
    const catsFiltradas = categorias.filter(c => c.tipo === m.tipo);
    const optsCat = catsFiltradas.map(c => `<option value="${c.id}" ${c.id === m.categoria ? 'selected' : ''}>${c.icono} ${c.nombre}</option>`).join('');

    const bloqueCategoria = (m.tipo !== 'Transferencia')
      ? `<label>Categoría</label><select id="emCat">${optsCat}</select>`
      : '';
    const bloqueDestino = (m.tipo === 'Transferencia')
      ? `<label>Cuenta destino</label><select id="emCuentaDest">${optsCtaDest}</select>`
      : '';
    const lblOrigen = (m.tipo === 'Transferencia') ? 'Cuenta origen' : 'Cuenta';

    const body = `
      <h3>Editar movimiento</h3>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">Tipo: <strong>${m.tipo}</strong> (no editable)</div>
      <label>Monto</label>
      <input type="number" id="emMonto" min="1" step="1" value="${m.monto}">
      <label>Fecha</label>
      <input type="date" id="emFecha" value="${m.fecha}">
      ${bloqueCategoria}
      <label>${lblOrigen}</label>
      <select id="emCuentaOri">${optsCta}</select>
      ${bloqueDestino}
      <label>Descripción</label>
      <input type="text" id="emDesc" value="${(m.descripcion || '').replace(/"/g, '&quot;')}">
      <button class="btn-primary" onclick="guardarEdicionMov('${m.id}', '${m.tipo}')">Guardar cambios</button>
      <button class="btn-secundario" style="border-color:var(--danger);color:var(--danger)" onclick="confirmarEliminarMov('${m.id}')">Eliminar movimiento</button>
    `;
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modal').classList.remove('hidden');
  }

  function guardarEdicionMov(id, tipo) {
    const monto = Number(document.getElementById('emMonto').value);
    if (!monto || monto <= 0) { toast('Monto inválido', 'error'); return; }
    const cambios = {
      monto: monto,
      fecha: document.getElementById('emFecha').value,
      cuentaOrigen: document.getElementById('emCuentaOri').value,
      descripcion: document.getElementById('emDesc').value
    };
    if (tipo === 'Transferencia') {
      cambios.cuentaDestino = document.getElementById('emCuentaDest').value;
      if (cambios.cuentaOrigen === cambios.cuentaDestino) {
        toast('Origen y destino deben ser distintos', 'error');
        return;
      }
    } else {
      cambios.categoria = document.getElementById('emCat').value;
    }

    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Movimiento actualizado', 'ok');
          cerrarModal();
          // Refrescar la vista actual
          if (!document.getElementById('view-historial').classList.contains('hidden')) cargarHistorial();
          else cargarDashboard();
        } else toast(res.error, 'error');
      })
      .actualizarMovimiento(id, cambios);
  }

  function confirmarEliminarMov(id) {
    if (!confirm('¿Eliminar este movimiento? Esta acción no se puede deshacer.')) return;
    google.script.run
      .withSuccessHandler(res => {
        if (res.ok) {
          toast('Movimiento eliminado', 'ok');
          cerrarModal();
          if (!document.getElementById('view-historial').classList.contains('hidden')) cargarHistorial();
          else cargarDashboard();
        }
      })
      .eliminarMovimiento(id);
  }

  /* ========== Modal ========== */
  function cerrarModal(ev) {
    if (ev && ev.target !== ev.currentTarget) return;
    document.getElementById('modal').classList.add('hidden');
  }

  /* ========== Init ========== */
  document.addEventListener('DOMContentLoaded', () => {
    google.script.run
      .withSuccessHandler(cs => { CATEGORIAS = cs; cargarDashboard(); })
      .listarCategorias();
  });

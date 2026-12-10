/* Shortcuts change the editor only. Saving a jornada remains a separate action. */
(() => {
  'use strict';
  const mount = document.getElementById('shiftFavorites');
  const dialog = document.getElementById('dayDialog');
  const entry = document.getElementById('dayEntry');
  const exit = document.getElementById('dayExit');
  const pause = document.getElementById('dayLunch');
  const nextDay = document.getElementById('dayOvernight');
  const dayPicker = document.getElementById('dayPicker');
  const store = window.NufriStore;
  const rules = window.NufriRules;
  if (!mount || !dialog || !entry || !exit || !pause || !nextDay || !store || !rules) return;

  const slots = {
    last: {label: 'Último turno'},
    day: {label: 'Turno de día', example: {start: '08:00', end: '16:00', minutes: 30, overnight: false}},
    night: {label: 'Turno de noche', example: {start: '22:00', end: '06:00', minutes: 30, overnight: true}},
  };
  const key = name => 'nufri-settings-v1-shift-' + name;
  const make = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    if (tag === 'button') element.type = 'button';
    return element;
  };
  function normalize(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const {start, end, overnight} = value;
    const minutes = value.minutes;
    if (typeof start !== 'string' || typeof end !== 'string' || typeof overnight !== 'boolean') return null;
    if (minutes !== '' && (typeof minutes !== 'number' && !(typeof minutes === 'string' && /^\d+$/.test(minutes))
      || !Number.isInteger(Number(minutes)) || Number(minutes) < 0 || Number(minutes) > 1439)) return null;
    const converted = minutes === '' ? '' : Number(minutes);
    if (rules.evaluateShift(start, end, converted === '' ? '' : String(converted / 60), overnight).status !== 'valid') return null;
    return {start, end, minutes: converted, overnight};
  }
  function read(name) {
    try { return normalize(JSON.parse(store.getItem(key(name)))); }
    catch { return null; }
  }
  const editorValues = () => ({start: entry.value, end: exit.value, minutes: pause.value, overnight: nextDay.checked});
  function same(a, b) {
    return a && b && a.start === b.start && a.end === b.end
      && Number(a.minutes || 0) === Number(b.minutes || 0) && a.overnight === b.overnight;
  }
  const describe = value => value.start + '–' + value.end + (value.overnight ? ' (+1 día)' : '')
    + ' · pausa ' + Number(value.minutes || 0) + ' min';

  const shortcuts = make('div', '', 'shift-favorites-shortcuts');
  const title = make('p', 'Turnos rápidos', 'shift-favorites-heading');
  title.id = 'shiftFavoritesTitle';
  const status = make('p', '', 'shift-favorites-status');
  status.setAttribute('role', 'status');
  const settings = make('details', '', 'shift-favorites-settings');
  settings.append(make('summary', 'Configurar favoritos'));
  const body = make('div', '', 'shift-favorites-settings-body');
  body.append(make('p', 'Para guardar un favorito, escribe o ajusta las horas y la pausa. La fecha y la nota no se copian.'));
  const edits = make('div', '', 'shift-favorites-edits');
  settings.append(body);
  body.append(edits);
  const cards = {}, resetButtons = {};
  for (const [name, slot] of Object.entries(slots)) {
    const button = make('button', '', 'shift-favorites-card');
    button.dataset.shiftTemplate = name;
    const label = make('strong', name === 'last' ? 'Usar último turno' : slot.label);
    const meta = make('span');
    button.append(label, meta);
    button.addEventListener('click', () => use(name));
    shortcuts.append(button);
    cards[name] = {button, meta};
    if (name !== 'last') {
      const smallLabel = name === 'day' ? 'día' : 'noche';
      const save = make('button', 'Guardar como ' + smallLabel);
      save.dataset.shiftFavoriteSave = name;
      save.addEventListener('click', () => saveFavorite(name));
      edits.append(save);
      const reset = make('button', 'Restaurar ejemplo de ' + smallLabel);
      reset.dataset.shiftFavoriteReset = name;
      reset.addEventListener('click', () => resetFavorite(name));
      edits.append(reset);
      resetButtons[name] = reset;
    }
  }
  mount.classList.add('shift-favorites');
  mount.setAttribute('role', 'group');
  mount.setAttribute('aria-labelledby', title.id);
  mount.append(title, shortcuts, status, settings);

  function setStatus(message = '', failed = false) {
    status.textContent = message;
    status.classList.toggle('shift-favorites-error', failed);
  }
  function render() {
    for (const [name, slot] of Object.entries(slots)) {
      const saved = read(name);
      const {button, meta} = cards[name];
      button.disabled = !saved && !slot.example;
      meta.textContent = saved ? describe(saved) : slot.example ? 'Ejemplo · ' + describe(slot.example) : 'Aún no hay turnos guardados';
      if (resetButtons[name]) resetButtons[name].hidden = !saved;
    }
  }
  function use(name) {
    if (!dialog.open) return;
    const value = read(name) || slots[name].example;
    if (!value) return;
    const old = editorValues();
    if (same(old, value)) { setStatus('Estas horas ya están en el formulario.'); return; }
    if ((old.start || old.end || old.minutes !== '' || old.overnight)
      && !window.confirm('¿Cambiar las horas que ves en el formulario? El registro no se modifica hasta que pulses «Guardar jornada».')) return;
    entry.value = value.start;
    exit.value = value.end;
    pause.value = String(value.minutes);
    nextDay.checked = value.overnight;
    for (const input of [entry, exit, pause, nextDay]) input.dispatchEvent(new Event('input', {bubbles: true}));
    setStatus('Horario copiado al formulario. Revisa los datos y pulsa «Guardar jornada».');
  }
  function saveFavorite(name) {
    if (!dialog.open) return;
    const value = normalize(editorValues());
    if (!value) { setStatus('Completa una entrada, una salida y una pausa válidas para guardar el favorito.', true); return; }
    const prior = read(name);
    if (same(prior, value)) { setStatus('Ese horario ya es tu favorito.'); return; }
    if (prior && !window.confirm('¿Reemplazar tu favorito «' + slots[name].label + '»? Esto no cambia ninguna jornada.')) return;
    try {
      store.setItem(key(name), JSON.stringify(value));
      render();
      setStatus('Favorito «' + slots[name].label + '» guardado en este dispositivo.');
    } catch { setStatus('No se pudo guardar el favorito. La jornada no cambió.', true); }
  }
  function resetFavorite(name) {
    if (!dialog.open || !read(name)) return;
    if (!window.confirm('¿Volver al ejemplo de «' + slots[name].label + '»? Las jornadas no cambiarán.')) return;
    try {
      store.removeItem(key(name));
      render();
      settings.querySelector('summary').focus();
      setStatus('Restaurado el ejemplo de «' + slots[name].label + '».');
    } catch { setStatus('No se pudo restaurar el ejemplo. La jornada no cambió.', true); }
  }
  let lastWriteFailed = false;
  window.addEventListener('nufri:shift-saved', ({detail}) => {
    const value = normalize(detail);
    if (!value) return;
    try {
      if (!same(read('last'), value)) store.setItem(key('last'), JSON.stringify(value));
      lastWriteFailed = false;
    } catch { lastWriteFailed = true; }
    render();
  });
  window.addEventListener('nufri:data', render);
  window.addEventListener('nufri:scope', () => {
    lastWriteFailed = false;
    setStatus();
    settings.open = false;
    render();
  });
  const showLastWriteStatus = () => {
    setStatus(lastWriteFailed ? 'La jornada se guardó, pero no se pudo recordar como último turno.' : '', lastWriteFailed);
  };
  dayPicker?.addEventListener('change', showLastWriteStatus);
  new MutationObserver(() => {
    if (dialog.open) {
      showLastWriteStatus();
      render();
    } else {
      settings.open = false;
    }
  }).observe(dialog, {attributes: true, attributeFilter: ['open']});
  render();
})();

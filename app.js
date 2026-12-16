/* App: state, panels and wiring for the First-Person Pack Previewer. */
(function () {
  const FPP = window.FPP;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  const state = {
    pack: null,
    item: null,
    items: [],
    anims: [],            // [{name, id, def, path}]
    active: new Set(),    // animation ids applied
    time: 0,
    playing: false,
    speed: 1,
    loop: true,
    duration: 1,
    hand: 'right',
    mount: 'hand',
    instant: false,
    offset: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    vars: {},
    modified: new Map(),  // path -> object
    originals: new Map(), // path -> original text
    editing: null,
    itemStates: new Map(),
    ref: { url: (window.FPP_REFERENCE || 'reference-fp.jpg'), aspect: 2392 / 1080, on: true, opacity: 1 }
  };

  let viewer = null;
  const ui = {};

  // ------------------------------------------------------------------ helpers
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function download(filename, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  function copyText(text, label) {
    const done = () => toast(label || 'Copied');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallback());
    } else fallback();
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed'); }
      ta.remove();
    }
  }

  const fmt = (n, d) => {
    const v = Number(n);
    if (!isFinite(v)) return '0';
    const s = v.toFixed(d == null ? 2 : d);
    return s.replace(/\.?0+$/, '') || '0';
  };

  // ------------------------------------------------------------------ sliders
  function makeSlider(parent, opts) {
    const wrap = document.createElement('div');
    wrap.className = 'slider';
    const axis = document.createElement('span');
    axis.className = 'axis';
    axis.textContent = opts.label || '';
    const range = document.createElement('input');
    range.type = 'range';
    range.min = opts.min; range.max = opts.max; range.step = opts.step;
    const num = document.createElement('input');
    num.type = 'number';
    num.min = opts.min; num.max = opts.max; num.step = opts.step;
    const set = (v, silent) => {
      const val = Math.min(opts.max, Math.max(opts.min, Number(v) || 0));
      range.value = val;
      num.value = fmt(val, opts.decimals == null ? 2 : opts.decimals);
      if (!silent && opts.onInput) opts.onInput(val);
    };
    range.addEventListener('input', () => set(range.value));
    num.addEventListener('input', () => set(num.value));
    num.addEventListener('change', () => set(num.value));
    wrap.appendChild(axis); wrap.appendChild(range); wrap.appendChild(num);
    parent.appendChild(wrap);
    set(opts.value == null ? 0 : opts.value, true);
    return { set, el: wrap };
  }

  function axisSliders(parent, opts) {
    const out = [];
    ['X', 'Y', 'Z'].forEach((ax, i) => {
      out.push(makeSlider(parent, Object.assign({}, opts, {
        label: ax,
        value: (opts.value || [0, 0, 0])[i],
        onInput: (v) => {
          opts.values[i] = v;
          opts.onChange(opts.values.slice());
        }
      })));
    });
    return out;
  }

  // ------------------------------------------------------------------ viewer setup
  function initViewer() {
    viewer = new FPP.Viewer($('#vp-frame'));
    viewer.setBackground('sky');
    viewer.setFov(75);
    viewer.setMount('hand');
    const ro = new ResizeObserver(() => layoutFrame());
    ro.observe($('#viewport'));
    window.addEventListener('resize', () => layoutFrame());
    applyRefOverlay();

    // restore calibration
    try {
      const saved = JSON.parse(localStorage.getItem('fpp.calib3') || 'null');
      if (saved) {
        viewer.setHandBase(saved.handPos, saved.handRot);
        viewer.setArmBase(saved.armPos, saved.armRot);
      }
      const savedFov = localStorage.getItem('fpp.fov2');
      if (savedFov) { viewer.setFov(Number(savedFov)); $('#fov').value = savedFov; $('#fov-label').textContent = savedFov + '°'; }
    } catch (e) { /* ignore */ }
  }

  function saveCalibration() {
    try {
      const h = viewer.getHandBase(), a = viewer.getArmBase();
      localStorage.setItem('fpp.calib3', JSON.stringify({ handPos: h.position, handRot: h.rotation, armPos: a.position, armRot: a.rotation }));
      localStorage.setItem('fpp.fov2', String(viewer.fov));
    } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------------ pack load
  async function loadPack(pack, label) {
    state.pack = pack;
    state.modified.clear();
    state.originals.clear();
    state.items = pack.items || [];
    $('#pack-name').textContent = pack.name || label || 'pack';
    $('#pack-chip').classList.add('live');
    $('#item-count').textContent = String(state.items.length);
    // raw model variants are noise in a pack that ships attachables: hide them by default
    const hasAttach = state.items.some((i) => i.kind === 'attachable');
    const rawBox = $('#filter-geo');
    if (rawBox) rawBox.checked = !hasAttach;
    renderItemList();
    renderFileSelect();
    renderMods();
    renderOffHandOptions();
    const first = state.items.find((i) => i.kind === 'attachable') || state.items[0];
    if (first) await selectItem(first);
    else toast('No items found in this pack');
    if (pack.warnings && pack.warnings.length) console.warn(pack.warnings.join('\n'));
  }

  async function openPackFile(file) {
    // only resource packs: this tool previews first-person resource packs, nothing else
    if (!/\.mcpack$/i.test(file.name || '')) {
      toast('Only .mcpack resource packs load here. "' + (file.name || 'that file') + '" is not one.');
      return;
    }
    try {
      const pack = await FPP.Pack.loadFile(file);
      await loadPack(pack, file.name);
      toast('Loaded ' + file.name);
    } catch (e) {
      console.error(e);
      /* A damaged or empty file used to surface the zip library's own wording, which reads like
       * a stack trace. Say what the person can act on instead. */
      const msg = String((e && e.message) || '');
      if (!file.size) {
        toast('"' + file.name + '" is empty. Choose the .mcpack you want to preview.');
      } else if (/end of central directory|corrupted zip|end of data|zip file/i.test(msg)) {
        toast('"' + file.name + '" is not a readable pack. The file looks damaged or is not a zip, so try downloading the .mcpack again.');
      } else {
        toast('Could not read "' + file.name + '": ' + msg);
      }
    }
  }

  // Nothing loaded: the item list is the seven vanilla entries and nothing else.
  async function loadVanillaOnly() {
    const pack = await FPP.Pack.packFromObject({ name: 'No pack loaded', files: {} });
    await pack.index();
    await loadPack(pack, 'No pack loaded');
    $('#pack-chip').classList.remove('live');
    $('#pack-name').textContent = 'No pack loaded';
  }

  // ------------------------------------------------------------------ item list
  function iconFor(item) {
    return item.texturePath || null;
  }

  function renderItemList() {
    const list = $('#item-list');
    const q = ($('#item-search').value || '').toLowerCase().trim();
    const showAttach = $('#filter-attach').checked;
    const showGeo = $('#filter-geo').checked;
    list.innerHTML = '';
    const items = state.items.filter((it) => {
      if (it.kind === 'attachable' && !showAttach) return false;
      if (it.kind === 'geometry' && !showGeo) return false;
      if (!q) return true;
      return (it.label + ' ' + it.identifier + ' ' + (it.geometryId || '')).toLowerCase().indexOf(q) >= 0;
    });
    if (!items.length) {
      list.innerHTML = '<div class="empty-note">No items match. Load a pack or clear the search.</div>';
      return;
    }
    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'item' + (state.item && state.item.id === it.id ? ' active' : '');
      row.dataset.id = it.id;
      const ico = document.createElement('div');
      ico.className = 'ico';
      row.appendChild(ico);
      const meta = document.createElement('div');
      meta.className = 'meta';
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = it.label;
      const id = document.createElement('div'); id.className = 'id'; id.textContent = it.identifier;
      meta.appendChild(nm); meta.appendChild(id);
      row.appendChild(meta);
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = it.kind === 'attachable' ? 'att' : 'geo';
      row.appendChild(tag);
      row.addEventListener('click', () => selectItem(it));
      list.appendChild(row);
      if (it.texturePath && state.pack) {
        state.pack.texture(it.texturePath).then((tex) => {
          if (!tex || !tex.image) return;
          try {
            const c = document.createElement('canvas');
            c.width = tex.image.width; c.height = tex.image.height;
            c.getContext('2d').drawImage(tex.image, 0, 0);
            ico.style.backgroundImage = 'url(' + c.toDataURL() + ')';
          } catch (e) { /* ignore */ }
        });
      }
    });
  }

  // ------------------------------------------------------------------ hotbar
  // ------------------------------------------------------------------ off hand
  function renderOffHandOptions() {
    const sel = $('#off-select');
    if (!sel) return;
    const keep = sel.value;
    sel.innerHTML = '<option value="">None</option>';
    state.items.forEach((it) => {
      const o = document.createElement('option');
      o.value = it.id;
      o.textContent = it.label + '  ·  ' + it.identifier;
      sel.appendChild(o);
    });
    if (keep) sel.value = keep;
  }

  async function setOffHand(id) {
    const it = id ? state.items.find((x) => x.id === id) : null;
    await viewer.setOffItem(it, state.pack);
    const note = $('#off-note');
    if (note) {
      const drew = !!(it && viewer.offDrawn);
      note.textContent = it && !drew
        ? 'Off hand: ' + it.label + '. No pack ships an off-hand animation, so this is the vanilla mirrored hold: the item in the left hand, the same size and angle as the right, dropped a little.'
        : it
        ? (it.animations && Object.keys(it.animations).length
            ? 'Off hand: ' + it.label + '. The pack declares animations for it; the off hand still uses the vanilla mirrored hold.'
            : 'Off hand: ' + it.label + '. The pack ships no off-hand animation, so the vanilla mirrored hold is used, which is expected.')
        : 'No off-hand item.';
    }
    updateReadout();
  }

  function renderHotbar() {
    const bar = $('#hotbar');
    if (!bar || !FPP.Vanilla) return;
    bar.innerHTML = '';
    /* The hotbar follows the same order as the item list, so the slots are not shuffled
     * relative to the list the person is clicking. */
    const listed = (state.items || []).filter((x) => x.kind === 'vanilla');
    const entries = listed.length
      ? listed.map((x) => ({ identifier: x.identifier, label: x.label, vanilla: x.vanilla }))
      : FPP.Vanilla.items.map((v) => ({ identifier: v.identifier, label: v.label, vanilla: v }));
    entries.forEach((v, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.id = v.identifier;
      slot.title = v.label;
      slot.style.backgroundImage = 'url(' + FPP.Vanilla.textureUrl(v.vanilla || v) + ')';
      const num = document.createElement('span');
      num.textContent = String(i + 1);
      slot.appendChild(num);
      slot.addEventListener('click', () => {
        const item = state.items.find((x) => String(x.identifier).toLowerCase() === v.identifier.toLowerCase());
        if (item) selectItem(item);
      });
      bar.appendChild(slot);
    });
    updateHotbar();
  }

  function updateHotbar() {
    const bar = $('#hotbar');
    if (!bar) return;
    const id = state.item ? String(state.item.identifier).toLowerCase() : '';
    Array.prototype.forEach.call(bar.children, (slot) => {
      slot.classList.toggle('active', String(slot.dataset.id).toLowerCase() === id);
    });
  }

  // ------------------------------------------------------------------ select item
  function snapshotItemState() {
    if (!state.item) return;
    state.itemStates.set(state.item.id, {
      offset: JSON.parse(JSON.stringify(state.offset)),
      active: new Set(state.active),
      time: state.time,
      hand: state.hand,
      mount: state.mount
    });
  }

  /* Where each item's base placement comes from. A pack item's placement belongs to the pack:
   * if the pack ships numbers the preview uses them as they are, and if it ships none the preview
   * says so instead of inventing a base. Only the vanilla items we measured are called measured. */
  const PLACEMENT_SOURCE = {
    'minecraft:iron_sword': 'calibrated',
    'minecraft:netherite_sword': 'calibrated',
    'minecraft:trident': 'calibrated'
  };

  function placementTrust(item) {
    if (item && item.kind === 'attachable') {
      const v = (typeof viewer !== 'undefined' && viewer) ? viewer : null;
      if (v && v.wieldPose) return 'placement: from this pack';
      if (v && v.wieldDeclared) return 'placement: this pack names an animation we cannot read';
      return 'placement: not defined in this pack';
    }
    const src = PLACEMENT_SOURCE[String(item && item.identifier).toLowerCase()];
    return src === 'calibrated'
      ? 'preview placement: measured from your screenshot'
      : 'preview placement: approximate, not measured';
  }

  /* What is actually drawn: a zero-depth item is a flat quad, not a box. */
  function sizeLabel(s) {
    if (!s) return '';
    if (!s.d) return 'flat sprite ' + fmt(s.w, 1) + ' × ' + fmt(s.h, 1) + ' units';
    return 'model ' + fmt(s.w, 1) + ' × ' + fmt(s.h, 1) + ' × ' + fmt(s.d, 1) + ' units';
  }

  async function selectItem(item) {
    snapshotItemState();
    state.item = item;
    const saved = state.itemStates.get(item.id);
    state.offset = saved ? JSON.parse(JSON.stringify(saved.offset)) : { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
    state.time = saved ? saved.time : 0;
    state.hand = saved ? saved.hand : state.hand;
    state.mount = saved ? saved.mount : state.mount;
    state.playing = false;
    syncOffsetSliders();
    $$('#seg-hand button').forEach((x) => x.classList.toggle('active', x.dataset.hand === state.hand));
    $$('#seg-mount button').forEach((x) => x.classList.toggle('active', x.dataset.mount === state.mount));
    viewer.setHand(state.hand);
    viewer.setMount(state.mount);
    $('#vp-item').textContent = item.label + (item.kind === 'attachable' ? '  ·  ' + item.identifier : '');
    $('#btn-play').textContent = '▶';

    await viewer.setItem(item, state.pack);
    const size = viewer.getSize();
    $('#vp-size').textContent = sizeLabel(size);
    const trustChip = $('#vp-trust');
    if (trustChip) trustChip.textContent = placementTrust(item);

    buildAnimList(item);
    renderItemList();
    renderHotbar();
    renderCodeForItem();
    viewer.setUserOffset(state.offset);
    renderVariants(item);
    updateHotbar();
    updateReadout();
    updateSnippet();
    applyPoseNow();
    writeUrlState();
  }

  function renderVariants(item) {
    const gSel = $('#geo-variant'), tSel = $('#tex-variant'), note = $('#variant-note');
    if (!gSel || !tSel) return;
    const desc = item.attachable ? item.attachable.desc : null;
    const geoMap = (desc && desc.geometry) || {};
    const texMap = (desc && desc.textures) || {};
    const gKeys = Object.keys(geoMap);
    const tKeys = Object.keys(texMap);
    gSel.innerHTML = gKeys.length ? gKeys.map((k) => '<option value="' + k + '">' + k + ' · ' + geoMap[k] + '</option>').join('') : '<option value="default">default</option>';
    tSel.innerHTML = tKeys.length ? tKeys.map((k) => '<option value="' + k + '">' + k + ' · ' + texMap[k] + '</option>').join('') : '<option value="default">default</option>';
    gSel.value = item._geoKey && gKeys.indexOf(item._geoKey) >= 0 ? item._geoKey : (gKeys[0] || 'default');
    tSel.value = item._texKey && tKeys.indexOf(item._texKey) >= 0 ? item._texKey : (tKeys[0] || 'default');
    note.textContent = gKeys.length ? 'The pack lists ' + gKeys.length + ' geometry variant(s); render controllers pick one by state, here you pick it yourself.' : '';
    if (note.textContent) applyVariant(true);
  }

  async function applyVariant(silent) {
    const item = state.item;
    if (!item || !item.attachable) return;
    const desc = item.attachable.desc;
    const gk = $('#geo-variant').value, tk = $('#tex-variant').value;
    const geoMap = desc.geometry || {}, texMap = desc.textures || {};
    if (geoMap[gk]) {
      const rec = state.pack.geometries.get(String(geoMap[gk]).toLowerCase());
      if (rec) { item.geometry = rec; item.geometryId = rec.id; item._geoKey = gk; }
    }
    if (texMap[tk]) { item.texturePath = state.pack.resolvePath(texMap[tk]); item._texKey = tk; }
    await viewer.setItem(item, state.pack);
    const s = viewer.getSize();
    $('#vp-size').textContent = sizeLabel(s);
    const trustChip2 = $('#vp-trust');
    if (trustChip2) trustChip2.textContent = placementTrust(item);
    const cubes = item.geometry && item.geometry.def && item.geometry.def.bones
      ? item.geometry.def.bones.reduce((n, b) => n + ((b.cubes || []).length), 0) : 0;
    const missingTex = !item.texturePath;
    $('#variant-note').textContent = (cubes ? cubes + ' cubes in this geometry' : 'this geometry has no cubes, so nothing is drawn') +
      (missingTex ? ' · texture not found in the pack: ' + ((desc.textures && (desc.textures.default || Object.values(desc.textures)[0])) || 'no texture declared') : '');
    if (!silent) applyPoseNow();
  }

  // ------------------------------------------------------------------ animations
  function animationRelevant(id) {
    return /first_person|firstperson|(^|[._])fp([._]|$)|hold|idle|attack|use|place|break|mine|select|swing|equip|wield|charge|block/i.test(id);
  }

  function buildAnimList(item) {
    const out = [];
    const seen = new Set();
    const map = item.animations || {};
    Object.keys(map).forEach((name) => {
      const id = map[name];
      if (typeof id !== 'string') return;
      const rec = state.pack.animations.get(id.toLowerCase());
      if (!rec) return;
      seen.add(id.toLowerCase());
      out.push({ name: name, id: rec.id, def: rec.def, path: rec.path, source: 'attachable' });
    });
    if (state.pack) {
      const tokens = String(item.identifier || '').toLowerCase().replace(/^[a-z0-9_]+:/, '').split(/[_\-\.]/).filter((t) => t.length > 2);
      state.pack.animations.forEach((rec) => {
        if (seen.has(rec.id.toLowerCase())) return;
        const idl = rec.id.toLowerCase();
        const named = tokens.some((t) => idl.indexOf(t) >= 0);
        const generic = /first_person|firstperson|(^|[._])fp([._]|$)|player\.attack|player\.holding|player\.bob/i.test(idl);
        if (!named && !generic) return;
        if (!animationRelevant(rec.id)) return;
        seen.add(rec.id.toLowerCase());
        out.push({ name: rec.id.replace(/^animation\./, ''), id: rec.id, def: rec.def, path: rec.path, source: 'pack' });
      });
    }
    state.anims = out;

    // default active: whatever scripts.animate asks for
    const animate = (item.scripts && item.scripts.animate) || [];
    let active = new Set();
    const ctx = makeContext();
    (Array.isArray(animate) ? animate : [animate]).forEach((entry) => {
      if (typeof entry === 'string') {
        const rec = out.find((a) => a.name === entry || a.id === entry || a.id.toLowerCase() === ('animation.' + entry).toLowerCase());
        if (rec) active.add(rec.id);
      } else if (entry && typeof entry === 'object') {
        Object.keys(entry).forEach((name) => {
          const cond = entry[name];
          let on = true;
          if (typeof cond === 'string' && cond.trim()) on = !!FPP.Molang.evaluate(cond, ctx);
          if (on) {
            const rec = out.find((a) => a.name === name || a.id === name || a.id.toLowerCase() === ('animation.' + name).toLowerCase());
            if (rec) active.add(rec.id);
          }
        });
      }
    });
    // a pack that animates nothing stays unanimated: never invent a pose the pack did not ask for
    const savedState = state.itemStates.get(item.id);
    if (savedState && savedState.active && savedState.active.size) {
      const keep = new Set();
      savedState.active.forEach((id) => { if (out.some((a) => a.id === id)) keep.add(id); });
      if (keep.size) active = keep;
    }
    state.active = active;
    recomputeDuration();
    renderAnimList();
    renderVarSliders();
    renderControllers(item);
  }

  function recomputeDuration() {
    let d = 0;
    state.active.forEach((id) => {
      const a = state.anims.find((x) => x.id === id);
      if (a && a.def && a.def.animation_length) d = Math.max(d, a.def.animation_length);
    });
    state.duration = d || 1;
    const tl = $('#time');
    tl.max = String(state.duration);
    if (state.time > state.duration) state.time = 0;
  }

  function renderAnimList() {
    const box = $('#anim-list');
    box.innerHTML = '';
    $('#anim-count').textContent = String(state.anims.length);
    if (!state.anims.length) {
      box.innerHTML = '<div class="hint">No animations found for this item. It is drawn exactly as its geometry and attachable say.</div>';
      $('#anim-label').textContent = 'no animation';
      return;
    }
    state.anims.forEach((a) => {
      const row = document.createElement('div');
      row.className = 'anim-row' + (state.active.has(a.id) ? ' active' : '');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.active.has(a.id);
      cb.addEventListener('change', () => {
        if (cb.checked) state.active.add(a.id); else state.active.delete(a.id);
        recomputeDuration();
        renderAnimList();
        applyPoseNow();
      });
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = a.name;
      nm.title = a.id;
      const len = document.createElement('span');
      len.className = 'len';
      len.textContent = a.def && a.def.animation_length ? fmt(a.def.animation_length, 2) + 's' : (a.def && a.def.loop ? 'loop' : 'static');
      row.appendChild(cb); row.appendChild(nm); row.appendChild(len);
      row.addEventListener('click', (e) => {
        if (e.target === cb) return;
        state.active = new Set([a.id]);
        state.time = 0;
        recomputeDuration();
        renderAnimList();
        applyPoseNow();
      });
      box.appendChild(row);
    });
    const primary = state.anims.find((a) => state.active.has(a.id));
    $('#anim-label').textContent = primary ? primary.name : 'no animation';
  }

  function renderControllers(item) {
    const box = $('#ctrl-list');
    box.innerHTML = '';
    const list = [];
    const desc = item.attachable ? item.attachable.desc : null;
    const ids = (desc && desc.animations) ? Object.values(desc.animations) : [];
    ids.forEach((id) => {
      const rec = state.pack.animControllers.get(String(id).toLowerCase());
      if (rec) list.push(rec);
    });
    if (!list.length) {
      box.innerHTML = '<div class="hint">None in this pack.</div>';
      return;
    }
    list.forEach((rec) => {
      const states = Object.keys((rec.def && rec.def.states) || {});
      const sel = document.createElement('select');
      sel.className = 'select';
      sel.innerHTML = '<option value="">— state —</option>' + states.map((s) => '<option>' + s + '</option>').join('');
      sel.addEventListener('change', () => {
        const st = rec.def.states[sel.value];
        if (!st) return;
        const anims = (st.animations || []).map((a) => (typeof a === 'string' ? a : Object.keys(a)[0]));
        const found = [];
        anims.forEach((n) => {
          const match = state.anims.find((x) => x.name === n || x.id === n || x.id.toLowerCase() === ('animation.' + n).toLowerCase());
          if (match) found.push(match.id);
        });
        if (found.length) {
          state.active = new Set(found);
          recomputeDuration();
          renderAnimList();
          applyPoseNow();
          toast('Controller state: ' + sel.value);
        } else {
          toast('State has no animation this item knows');
        }
      });
      const label = document.createElement('div');
      label.className = 'hint';
      label.textContent = rec.id + ' · ' + states.length + ' states';
      box.appendChild(label);
      box.appendChild(sel);
    });
  }

  function renderVarSliders() {
    const box = $('#var-sliders');
    box.innerHTML = '';
    const defs = state.anims.filter((a) => state.active.has(a.id) || true).map((a) => a.def);
    const names = FPP.Anim.collectVariables(defs);
    if (!names.length) {
      box.innerHTML = '<div class="hint">This pack\'s animations do not read any variables.</div>';
      return;
    }
    names.forEach((n) => {
      if (state.vars[n] == null) state.vars[n] = 0;
      makeSlider(box, {
        label: n.length > 9 ? n.slice(0, 8) + '…' : n,
        min: 0, max: 1, step: 0.01, value: state.vars[n], decimals: 2,
        onInput: (v) => { state.vars[n] = v; applyPoseNow(); }
      });
    });
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = 'Swing attack_time 0 → 1';
    btn.addEventListener('click', () => swingVar('attack_time'));
    box.appendChild(btn);
  }

  function swingVar(name) {
    const start = performance.now();
    const dur = 420;
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / dur);
      state.vars[name] = k;
      const box = $('#var-sliders');
      const idx = Object.keys(state.vars).indexOf(name);
      const sl = box.children[idx];
      if (sl) {
        const r = sl.querySelector('input[type=range]');
        const n = sl.querySelector('input[type=number]');
        if (r) r.value = k;
        if (n) n.value = fmt(k, 2);
      }
      applyPoseNow();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ attack / use
  /* A click on the item (or the Attack / Use buttons) plays the pack's own animation for that
   * action when the pack defines one; otherwise it falls back to a vanilla-style swing, which is
   * labelled as approximate because the game's first-person swing values are not published. */
  const ITEM_WORDS = /sword|axe|pickaxe|shovel|hoe|bow|crossbow|trident|spear|rod|shield|torch|helmet|chestplate|leggings|boots/i;

  function findActionAnim(kind) {
    const pat = kind === 'attack'
      ? /attack|swing|hit|slash|stab|melee|punch/i
      : /use|place|interact|consume|charge|shoot|ignite|throw/i;
    const mine = String((state.item && state.item.identifier) || '').toLowerCase();
    return state.anims.find((a) => {
      if (!a.def || !pat.test(a.id)) return false;
      // never hand a sword the bow's animation: if the animation names another item type, skip it
      const m = String(a.id).match(ITEM_WORDS);
      return !m || mine.indexOf(m[0].toLowerCase()) >= 0;
    }) || null;
  }

  function triggerAction(kind) {
    const anim = findActionAnim(kind);
    if (anim) {
      state.active = new Set([anim.id]);
      state.instant = false;
      const inst = $('#instant');
      if (inst) inst.checked = false;
      state.loop = false;
      const lp = $('#loop');
      if (lp) lp.checked = false;
      state.time = 0;
      recomputeDuration();
      state.playing = true;
      $('#btn-play').textContent = '❚❚';
      $('#time').value = '0';
      renderAnimList();
      applyPoseNow();
      toast('Pack animation: ' + String(anim.id).replace(/^animation\./, ''));
    } else {
      if (kind === 'attack') viewer.playAttack();
      else viewer.playSwing('use');
      toast(kind === 'attack'
        ? 'This pack has no attack animation: playing the vanilla first-person attack'
        : 'This pack has no use / place animation: vanilla use motion (approximate)');
    }
  }

  // ------------------------------------------------------------------ pose
  function makeContext() {
    const vars = {
      'query.life_time': performance.now() / 1000,
      'life_time': performance.now() / 1000,
      'query.anim_time': state.time,
      'anim_time': state.time,
      'query.time_stamp': performance.now() / 1000,
      'time_stamp': performance.now() / 1000,
      'query.frame_alpha': 1,
      'frame_alpha': 1,
      'query.modified_distance_moved': 0,
      'modified_distance_moved': 0,
      'query.item_remaining_use_duration': 0,
      'item_remaining_use_duration': 0,
      'query.main_hand_item_use_duration': 0,
      'main_hand_item_use_duration': 0,
      'query.main_hand_item_max_duration': 0,
      'main_hand_item_max_duration': 0,
      'query.item_is_charged': 0,
      'context.is_first_person': 1,
      'is_first_person': 1,
      'variable.attack_time': state.vars.attack_time || 0,
      'attack_time': state.vars.attack_time || 0,
      'variable.attack_body_rot_y': 0,
      'attack_body_rot_y': 0
    };
    Object.keys(state.vars).forEach((k) => {
      vars['variable.' + k] = state.vars[k];
      vars[k] = state.vars[k];
    });
    return new FPP.Molang.Context(vars);
  }

  function computePose() {
    const ctx = makeContext();
    if (state.item && state.item.scripts && state.item.scripts.pre_animation) {
      FPP.Anim.runScripts(state.item.scripts.pre_animation, ctx);
    }
    let pose = {};
    const instant = state.instant;
    state.active.forEach((id) => {
      const a = state.anims.find((x) => x.id === id);
      if (!a || !a.def) return;
      // Instant: keep only the held pose, drop equip / raise / swing timing
      if (instant && !/hold|idle|wield|first_person|firstperson|(^|[._])fp([._]|$)/i.test(a.id)) return;
      pose = FPP.Anim.merge(pose, FPP.Anim.sample(a.def, instant ? 0 : state.time, ctx));
    });
    return pose;
  }

  function applyPoseNow() {
    if (!viewer) return;
    viewer.setUserOffset(state.offset);
    viewer.applyPose(computePose());
    $('#time-label').textContent = fmt(state.time, 2) + ' s';
  }

  // ------------------------------------------------------------------ frame loop
  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    if (state.playing) {
      state.time += dt * state.speed;
      if (state.time >= state.duration) {
        if (state.loop) state.time = state.time % state.duration;
        else { state.time = state.duration; state.playing = false; $('#btn-play').textContent = '▶'; }
      }
      $('#time').value = String(state.time);
      applyPoseNow();
    }
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ transform panel
  const offsetCtl = {};
  function buildOffsetSliders() {
    offsetCtl.position = axisSliders($('#sliders-position'), {
      min: -32, max: 32, step: 0.5, values: state.offset.position, decimals: 1,
      onChange: (v) => { state.offset.position = v; viewer.setUserOffset(state.offset); updateReadout(); updateSnippet(); recordPlacement(); writeUrlState(); }
    });
    offsetCtl.rotation = axisSliders($('#sliders-rotation'), {
      min: -180, max: 180, step: 1, values: state.offset.rotation, decimals: 0,
      onChange: (v) => { state.offset.rotation = v; viewer.setUserOffset(state.offset); updateReadout(); updateSnippet(); recordPlacement(); writeUrlState(); }
    });
    // push forward / pull back: its own control, straight onto the item's z offset
    offsetCtl.push = makeSlider($('#sliders-push'), {
      label: 'Z', min: -24, max: 24, step: 0.5, value: state.offset.position[2], decimals: 1,
      onInput: (v) => {
        state.offset.position[2] = v;
        viewer.setUserOffset(state.offset);
        updateReadout(); updateSnippet();
      }
    });
    offsetCtl.scale = makeSlider($('#sliders-scale'), {
      label: '×', min: 0.05, max: 3, step: 0.01, value: 1, decimals: 2,
      onInput: (v) => { state.offset.scale = v; viewer.setUserOffset(state.offset); updateReadout(); updateSnippet(); recordPlacement(); writeUrlState(); }
    });
  }

  function syncOffsetSliders() {
    const o = state.offset;
    ['position', 'rotation'].forEach((k) => {
      (offsetCtl[k] || []).forEach((c, i) => c.set(o[k][i], true));
    });
    if (offsetCtl.push) offsetCtl.push.set(o.position[2], true);
    if (offsetCtl.scale) offsetCtl.scale.set(o.scale, true);
  }

  const handCtl = { position: [], rotation: [], scale: null };

  function buildCalibrationSliders() {
    const h = viewer.getHandBase();
    const a = viewer.getArmBase();
    const handPos = h.position.slice(), handRot = h.rotation.slice();
    const armPos = a.position.slice(), armRot = a.rotation.slice();
    handCtl.position = axisSliders($('#sliders-handpos'), {
      min: -48, max: 48, step: 0.5, values: handPos, decimals: 1,
      onChange: (v) => { viewer.setHandBase(v, null, null); saveCalibration(); }
    });
    handCtl.rotation = axisSliders($('#sliders-handrot'), {
      min: -180, max: 180, step: 1, values: handRot, decimals: 0,
      onChange: (v) => { viewer.setHandBase(null, v, null); saveCalibration(); }
    });
    handCtl.scale = makeSlider($('#sliders-handscale'), {
      label: 'x', min: 0.2, max: 3, step: 0.01, value: h.scale == null ? 1 : h.scale, decimals: 2,
      onInput: (v) => { viewer.setHandBase(null, null, v); saveCalibration(); }
    });
    axisSliders($('#sliders-arm'), {
      min: -180, max: 180, step: 1, values: armRot, decimals: 0,
      onChange: (v) => { viewer.setArmBase(null, v); saveCalibration(); }
    });
    axisSliders($('#sliders-arm'), {
      min: -48, max: 48, step: 0.5, values: armPos, decimals: 1,
      onChange: (v) => { viewer.setArmBase(v, null); saveCalibration(); }
    });
  }

  function syncHandSliders() {
    const h = viewer.getHandBase();
    (handCtl.position || []).forEach((c, i) => c.set(h.position[i], true));
    (handCtl.rotation || []).forEach((c, i) => c.set(h.rotation[i], true));
    if (handCtl.scale) handCtl.scale.set(h.scale == null ? 1 : h.scale, true);
  }

  function setHandSource(msg) {
    const el = $('#hand-source');
    if (el) el.textContent = msg;
  }

  /* First-person hand animations, the way packs do it: the player's first-person base pose,
   * an animation on the rightArm bone, or a root-level hand animation. */
  function findHandAnimations() {
    const out = [];
    if (!state.pack) return out;
    state.pack.animations.forEach((rec) => {
      const id = rec.id.toLowerCase();
      if (!/first_person|firstperson|player\.holding|hand/.test(id)) return;
      const bones = Object.keys((rec.def && rec.def.bones) || {}).map((b) => b.toLowerCase());
      if (bones.indexOf('rightarm') >= 0 || bones.indexOf('rightitem') >= 0) out.push(rec);
    });
    return out;
  }

  function loadHandFromPack() {
    const list = findHandAnimations();
    if (!list.length) {
      setHandSource('No first-person hand animation in this pack, so the calibrated hand is used.');
      toast('This pack has no hand animation');
      return;
    }
    const rec = list[0];
    const pose = FPP.Anim.sample(rec.def, 0, makeContext());
    const arm = pose.rightarm;
    if (!arm) {
      setHandSource('Found ' + rec.id + ' but it does not move the arm bone.');
      return;
    }
    const p = arm.position || [0, 0, 0];
    const r = arm.rotation || [0, 0, 0];
    const sc = arm.scale || [1, 1, 1];
    viewer.setHandBase([p[0], p[1], p[2]], [r[0], r[1], r[2]], sc[0]);
    viewer.setArmBase([p[0], p[1], p[2]], [r[0], r[1], r[2]]);
    syncHandSliders();
    saveCalibration();
    setHandSource('Hand loaded from ' + rec.id);
    toast('Hand values loaded from the pack');
  }

  // ------------------------------------------------------------------ readout
  function baseAnimValues() {
    // the pose the active animations give the item bone at the current time
    const pose = computePose();
    const key = state.hand === 'left' ? 'leftitem' : 'rightitem';
    const p = pose[key];
    return {
      position: p && p.position ? p.position : [0, 0, 0],
      rotation: p && p.rotation ? p.rotation : [0, 0, 0],
      scale: p && p.scale ? p.scale : [1, 1, 1]
    };
  }

  function totalValues() {
    const b = baseAnimValues();
    const o = state.offset;
    return {
      position: [b.position[0] + o.position[0], b.position[1] + o.position[1], b.position[2] + o.position[2]],
      rotation: [b.rotation[0] + o.rotation[0], b.rotation[1] + o.rotation[1], b.rotation[2] + o.rotation[2]],
      scale: [b.scale[0] * o.scale, b.scale[1] * o.scale, b.scale[2] * o.scale]
    };
  }

  function updateReadout() {
    if (!state.item) { $('#readout').textContent = '—'; return; }
    const t = totalValues();
    const bone = state.hand === 'left' ? 'leftitem' : 'rightitem';
    const obj = {};
    obj[bone] = {
      position: t.position.map((v) => Number(fmt(v, 2))),
      rotation: t.rotation.map((v) => Number(fmt(v, 2))),
      scale: Number(fmt(t.scale[0], 3))
    };
    $('#readout').textContent = JSON.stringify(obj, null, 2);
    const anim = state.anims.find((a) => state.active.has(a.id));
    const b = baseAnimValues();
    $('#readout-source').textContent = anim
      ? anim.id + ' at ' + fmt(state.time, 2) + 's gives ' + JSON.stringify(b.position.map((v) => Number(fmt(v, 2)))) + ' / ' + JSON.stringify(b.rotation.map((v) => Number(fmt(v, 2)))) + ', your offset adds the rest.'
      : 'No animation is applied; the values are your offset alone.';
  }

  function animationSnippet() {
    const t = totalValues();
    const bone = state.hand === 'left' ? 'leftitem' : 'rightitem';
    const id = 'animation.' + (state.item ? state.item.identifier.replace(/[^a-z0-9_]/gi, '_') : 'item') + '.hold';
    const obj = {};
    obj[id] = {
      loop: true,
      bones: (function () {
        const b = {};
        b[bone] = {
          position: t.position.map((v) => Number(fmt(v, 2))),
          rotation: t.rotation.map((v) => Number(fmt(v, 2))),
          scale: Number(fmt(t.scale[0], 3))
        };
        return b;
      })()
    };
    return JSON.stringify(obj, null, 2);
  }

  function updateSnippet() {
    $('#snippet').textContent = state.item ? animationSnippet() : '—';
  }

  // ------------------------------------------------------------------ code panel
  function editableFiles() {
    if (!state.pack) return [];
    const paths = Array.from(state.pack.files.keys())
      .filter((p) => /\.json$/.test(p))
      .map((p) => state.pack.files.get(p).path);
    const score = (p) => {
      if (/^attachables\//i.test(p)) return 0;
      if (/^animations\//i.test(p)) return 1;
      if (/^models\//i.test(p)) return 2;
      if (/render_controllers|animation_controllers/i.test(p)) return 3;
      return 4;
    };
    paths.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
    return paths;
  }

  function renderFileSelect(preferred) {
    const sel = $('#file-select');
    const files = editableFiles();
    sel.innerHTML = files.map((f) => '<option value="' + f + '">' + f + '</option>').join('');
    if (preferred && files.indexOf(preferred) >= 0) sel.value = preferred;
    else if (state.item && state.item.attachable) sel.value = state.item.attachable.path;
  }

  function renderCodeForItem() {
    if (!state.pack) return;
    const preferred = state.item && state.item.attachable ? state.item.attachable.path : null;
    renderFileSelect(preferred);
    if ($('#file-select').value) loadEditorFile($('#file-select').value);
  }

  async function loadEditorFile(path) {
    state.editing = path;
    let text = null;
    if (state.modified.has(path)) {
      text = JSON.stringify(state.modified.get(path), null, 2);
    } else {
      if (!state.originals.has(path)) {
        const t = await state.pack.text(path);
        state.originals.set(path, t);
      }
      text = state.originals.get(path);
    }
    $('#editor').value = text || '';
    updateGutter();
    setStatus('Loaded ' + path);
  }

  function updateGutter() {
    const lines = ($('#editor').value.match(/\n/g) || []).length + 1;
    let s = '';
    for (let i = 1; i <= lines; i++) s += i + '\n';
    $('#gutter').textContent = s;
    $('#gutter').scrollTop = $('#editor').scrollTop;
  }

  function setStatus(msg, kind) {
    const el = $('#code-status');
    el.textContent = msg;
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  function validateEditor() {
    const text = $('#editor').value;
    try {
      const obj = FPP.Pack.parseJson(text);
      setStatus('✓ valid JSON', 'ok');
      return { ok: true, obj };
    } catch (e) {
      const m = /position (\d+)/.exec(e.message);
      let detail = e.message;
      if (m) {
        const line = Number(m[1]);
        const lines = text.split('\n');
        detail += '  →  line ' + line + ': ' + (lines[line - 1] || '').slice(0, 80);
      }
      setStatus('✗ ' + detail, 'err');
      return { ok: false };
    }
  }

  async function applyEditor() {
    const res = validateEditor();
    if (!res.ok) { toast('Fix the JSON first'); return; }
    const path = state.editing;
    if (!path) return;
    state.pack.setJson(path, res.obj);
    state.modified.set(path, res.obj);
    renderMods();
    await reindexAndRefresh();
    setStatus('✓ applied to the scene and queued for download', 'ok');
    toast('Applied ' + path.split('/').pop());
  }

  async function reindexAndRefresh() {
    if (!state.pack) return;
    const keepId = state.item ? state.item.id : null;
    const keepTime = state.time;
    await state.pack.index();
    state.items = state.pack.items;
    $('#item-count').textContent = String(state.items.length);
    const again = state.items.find((i) => i.id === keepId) || state.items[0];
    if (again) {
      await selectItem(again);
      state.time = Math.min(keepTime, state.duration);
      $('#time').value = String(state.time);
      applyPoseNow();
    }
    renderMods();
    updateSnippet();
  }

  function renderMods() {
    const box = $('#mod-list');
    const placementCount = state.placements ? state.placements.size : 0;
    $('#mod-count').textContent = String(state.modified.size + placementCount);
    /* Nothing to download until a change is queued: a disabled button is clearer than a toast
     * that says "Nothing changed yet" after the click. */
    const dlJson = $('#btn-dl-json');
    if (dlJson) {
      const anyChange = state.modified.size + (state.placements ? state.placements.size : 0);
      dlJson.disabled = !anyChange;
      dlJson.title = anyChange ? 'Download the files you changed as a zip'
        : 'Nothing to download yet: apply a change in the Code tab first';
    }
    box.innerHTML = '';
    if (!state.modified.size && !(state.placements && state.placements.size)) {
      box.innerHTML = '<div class="hint">Nothing changed yet. Item placements you move and edits you Apply in the Code tab show up here.</div>';
      return;
    }
    if (state.placements) {
      state.placements.forEach((rec, id) => {
        const row = document.createElement('div');
        row.className = 'mod';
        const where = (rec.item.attachable && rec.item.attachable.path)
          || ('attachables/' + String(rec.item.identifier).split(':').pop() + '.json');
        row.textContent = 'placement  ·  ' + id + '  →  ' + where + ' + animation';
        box.appendChild(row);
      });
    }
    state.modified.forEach((obj, path) => {
      const row = document.createElement('div');
      row.className = 'mod-row';
      const p = document.createElement('span'); p.className = 'p'; p.textContent = path;
      const dl = document.createElement('button');
      dl.className = 'btn small'; dl.textContent = 'JSON';
      dl.addEventListener('click', () => download(path.split('/').pop(), JSON.stringify(obj, null, 2), 'application/json'));
      row.appendChild(p); row.appendChild(dl);
      box.appendChild(row);
    });
  }

  // ------------------------------------------------------------------ export
  /* ---- writing a placement back into a pack --------------------------------
   * A resource pack cannot set an item's first-person transform directly: the engine owns that.
   * What a pack CAN do - and what vanilla itself does for the bow and the trident - is ship an
   * attachable for the item whose scripts.animate runs an animation that moves the rightitem
   * bone. So an edited placement is written as exactly that pair:
   *   attachables/<item>.json          names geometry.item_sprite, the item texture, and the anim
   *   animations/<item>.fp.animation.json  carries position / rotation / scale on rightitem
   * A pack that already ships an attachable for the item has our animation merged into it.
   */
  function recordPlacement() {
    if (!state.item) return;
    if (!state.placements) state.placements = new Map();
    state.placements.set(state.item.id, { item: state.item, offset: JSON.parse(JSON.stringify(state.offset)) });
    const box = $('#mod-list');
    if (box) renderMods();
  }

  const placementAnimName = (identifier) => 'animation.fppreview.' + String(identifier).split(':').pop();

  function placementFiles(item, offset) {
    const short = String(item.identifier).split(':').pop();
    const animName = placementAnimName(item.identifier);
    const o = offset || {};
    const pos = o.position || [0, 0, 0];
    const rot = o.rotation || [0, 0, 0];
    const sc = o.scale == null ? 1 : o.scale;
    const ownGeoId = (item.attachable && item.attachable.desc && item.attachable.desc.geometry
      && (item.attachable.desc.geometry.default || Object.values(item.attachable.desc.geometry)[0]))
      || (item.geometry && item.geometry.id);
    const hasOwnModel = !!ownGeoId && ownGeoId !== 'geometry.item_sprite';
    if (!pos.some((n) => n) && !rot.some((n) => n) && sc === 1) return null;

    const bones = { rightitem: {} };
    if (pos.some((n) => n)) bones.rightitem.position = pos.slice();
    if (rot.some((n) => n)) bones.rightitem.rotation = rot.slice();

    let geometryFile = null;
    if (!hasOwnModel) {
      /* The size is carried by an embedded geometry, not by the animation: the vanilla item
       * sprite is a 16x16 plane, so the scaled size is written straight into the cube. The
       * animation format does support bone scale (104 uses in the vanilla archive, scalar and
       * vector), but nothing in the vanilla data scales the item bone, so relying on it for the
       * one bone we care about would be a guess. A geometry cannot be ignored. */
      const geomId = 'geometry.fppreview.' + short;
      geometryFile = {
        path: 'models/fppreview/' + short + '.geo.json',
        body: {
          format_version: '1.12.0',
          'minecraft:geometry': [{
            description: { identifier: geomId, texture_width: 16, texture_height: 16 },
            bones: [{
              name: 'body',
              pivot: [0, 0, 0],
              cubes: [{
                origin: [-8 * sc, -8 * sc, 0],
                size: [16 * sc, 16 * sc, 0],
                uv: [0, 0]
              }]
            }]
          }]
        }
      };
    } else if (sc !== 1) {
      /* an item that already has a real model keeps its geometry, so its size can only come from
       * the animation; written in the scalar form the vanilla archive also uses */
      bones.rightitem.scale = sc;
    }

    const anim = { format_version: '1.8.0', animations: {} };
    anim.animations[animName] = { loop: true, bones };

    let attachable;
    if (hasOwnModel) {
      /* the pack's own attachable if the pack ships one, otherwise one built around the model the
       * game already gives this item, so its geometry and texture stay untouched */
      if (item.attachable && item.attachable.desc) {
        /* the pack reader keeps the attachable's description under .desc, so the file has to be
           rebuilt in the standard shape before d (below) can resolve. Copy the pack's own file
           and merge into its description: the placement lands in the attachable the pack already
           ships, instead of adding a second one for the same item */
        attachable = JSON.parse(JSON.stringify(item.attachable.json || {}));
        if (!attachable['minecraft:attachable']) attachable['minecraft:attachable'] = {};
        if (!attachable['minecraft:attachable'].description) {
          attachable['minecraft:attachable'].description = JSON.parse(JSON.stringify(item.attachable.desc));
        }
      } else {
        /* the game's own texture for this model, from the vanilla attachable baked into the site */
        const v3 = (window.FPP && FPP.Vanilla3D && FPP.Vanilla3D.for) ? FPP.Vanilla3D.for(item.identifier) : null;
        const v3a = v3 && v3.attachable;
        const v3d = v3a && (v3a.description || (v3a['minecraft:attachable'] || {}).description);
        const v3tex = v3d && v3d.textures && (v3d.textures.default || Object.values(v3d.textures)[0]);
        const tex = item.texturePath || v3tex || (item.vanilla && item.vanilla.texture) || ('textures/items/' + short);
        attachable = {
          format_version: '1.10.0',
          'minecraft:attachable': {
            description: {
              identifier: item.identifier,
              materials: { default: 'entity_alphatest' },
              textures: { default: tex },
              geometry: { default: ownGeoId },
              animations: {},
              scripts: { animate: [] },
              render_controllers: ['controller.render.item_default']
            }
          }
        };
      }
      const d = attachable.description
        || (attachable['minecraft:attachable'] && attachable['minecraft:attachable'].description);
      d.animations = d.animations || {};
      d.animations.fppreview = animName;
      d.scripts = d.scripts || {};
      d.scripts.animate = d.scripts.animate || [];
      if (d.scripts.animate.indexOf('fppreview') < 0) d.scripts.animate.push('fppreview');
    } else {
      const tex = item.texturePath || (item.vanilla && item.vanilla.texture) || ('textures/items/' + short);
      attachable = {
        format_version: '1.10.0',
        'minecraft:attachable': {
          description: {
            identifier: item.identifier,
            materials: { default: 'entity_alphatest' },
            textures: { default: tex },
            geometry: { default: geometryFile.body['minecraft:geometry'][0].description.identifier },
            animations: { fppreview: animName },
            scripts: { animate: ['fppreview'] },
            render_controllers: ['controller.render.item_default']
          }
        }
      };
    }
    return {
      attachablePath: (item.attachable && item.attachable.path) || ('attachables/' + short + '.json'),
      attachable,
      animPath: 'animations/' + short + '.fp.animation.json',
      anim,
      geometryFile
    };
  }

  async function downloadPack() {
    if (!state.pack) return;
    const zip = new JSZip();
    const entries = Array.from(state.pack.files.values());
    for (const f of entries) {
      const mod = state.modified.get(f.path);
      if (mod) zip.file(f.path, JSON.stringify(mod, null, 2));
      else {
        const bytes = await f.bytes();
        if (bytes && bytes.length) zip.file(f.path, bytes);
      }
    }
    /* a pack built from placements alone still needs a manifest to load in Minecraft */
    const hasManifest = entries.some((f) => f.path === 'manifest.json');
    if (!hasManifest && state.placements && state.placements.size) {
      const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : ((r & 0x3) | 0x8)).toString(16);
      });
      zip.file('manifest.json', JSON.stringify({
        format_version: 2,
        header: {
          name: 'First-Person Placement',
          description: 'Built in the First-Person Pack Previewer',
          uuid: uuid(), version: [1, 0, 0], min_engine_version: [1, 20, 0]
        },
        modules: [{ type: 'resources', uuid: uuid(), version: [1, 0, 0] }]
      }, null, 2));
    }
    /* the placements edited in the tool, written where Minecraft reads them */
    for (const rec of state.placements.values()) {
      const files = placementFiles(rec.item, rec.offset);
      if (!files) continue;
      zip.file(files.attachablePath, JSON.stringify(files.attachable, null, 2));
      zip.file(files.animPath, JSON.stringify(files.anim, null, 2));
      if (files.geometryFile) zip.file(files.geometryFile.path, JSON.stringify(files.geometryFile.body, null, 2));
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    download((state.pack.name || 'pack').replace(/\.(mcpack|mcaddon|zip)$/i, '') + '.mcpack', blob);
    toast('Pack downloaded');
  }

  async function downloadChangedJson() {
    if (!state.modified.size && !(state.placements && state.placements.size)) { toast('Nothing changed yet'); return; }
    const zip = new JSZip();
    state.modified.forEach((obj, path) => zip.file(path, JSON.stringify(obj, null, 2)));
    if (state.placements) {
      state.placements.forEach((rec) => {
        const files = placementFiles(rec.item, rec.offset);
        if (!files) return;
        zip.file(files.attachablePath, JSON.stringify(files.attachable, null, 2));
        zip.file(files.animPath, JSON.stringify(files.anim, null, 2));
        if (files.geometryFile) zip.file(files.geometryFile.path, JSON.stringify(files.geometryFile.body, null, 2));
      });
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    download('changed-json.zip', blob);
  }

  // ------------------------------------------------------------------ reference background
  /* The viewport takes the reference image's aspect ratio, so the 3D frame and the
   * screenshot share one coordinate space: the item sits exactly where it would on that screen. */
  function layoutFrame() {
    const vp = $('#viewport'), f = $('#vp-frame');
    if (!vp || !f) return;
    const vw = vp.clientWidth, vh = vp.clientHeight;
    let w = vw, h = vh;
    if (state.ref.on && state.ref.aspect) {
      const ar = state.ref.aspect;
      w = vw; h = w / ar;
      if (h > vh) { h = vh; w = h * ar; }
    }
    f.style.width = Math.round(w) + 'px';
    f.style.height = Math.round(h) + 'px';
    f.style.left = Math.round((vw - w) / 2) + 'px';
    f.style.top = Math.round((vh - h) / 2) + 'px';
    if (viewer) viewer.resize();
  }

  function applyRefOverlay() {
    const frame = $('#vp-frame'), veil = $('#ref-overlay');
    const on = state.ref.on && !!state.ref.url;
    frame.style.backgroundImage = on ? 'url(' + state.ref.url + ')' : 'none';
    veil.style.background = on ? '#0b0d11' : 'none';
    veil.style.opacity = on ? String(Math.max(0, 1 - state.ref.opacity)) : '0';
    const box = $('#ref-on');
    if (box) box.checked = !!state.ref.on;
    const btn = $('#btn-ref');
    if (btn) btn.classList.toggle('primary', !!state.ref.on);
    const vp = $('#viewport');
    vp.classList.toggle('bg-dark', on);
    vp.classList.toggle('bg-sky', !on);
    layoutFrame();
  }

  function buildRefSliders() {
    const box = $('#sliders-ref');
    box.innerHTML = '';
    makeSlider(box, {
      label: 'show', min: 0, max: 1, step: 0.01, value: state.ref.opacity, decimals: 2,
      onInput: (v) => { state.ref.opacity = v; applyRefOverlay(); }
    });
  }

  // ------------------------------------------------------------------ wiring
  function wire() {
    $('#btn-open').addEventListener('click', () => $('#file-input').click());
    $('#file-input').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) openPackFile(f);
      e.target.value = '';
    });
    $('#btn-attack').addEventListener('click', () => triggerAction('attack'));
    $('#btn-use').addEventListener('click', () => triggerAction('use'));
    $('#vp-frame').addEventListener('pointerdown', (e) => {
      if (e.button === 0) triggerAction('attack');
    });
    $('#item-search').addEventListener('input', renderItemList);
    $('#filter-attach').addEventListener('change', renderItemList);
    $('#filter-geo').addEventListener('change', renderItemList);

    // hand / mount / arm
    $$('#seg-hand button').forEach((b) => b.addEventListener('click', () => {
      $$('#seg-hand button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      state.hand = b.dataset.hand;
      viewer.setHand(state.hand);
      updateReadout();
      updateSnippet();
      writeUrlState();
    }));
    $$('#seg-mount button').forEach((b) => b.addEventListener('click', () => {
      $$('#seg-mount button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      state.mount = b.dataset.mount;
      viewer.setMount(state.mount);
      writeUrlState();
    }));
    $('#arm-visible').addEventListener('change', (e) => viewer.setArmVisible(e.target.checked));
    $('#glint-visible').addEventListener('change', (e) => viewer.setGlintVisible(e.target.checked));
    $('#off-select').addEventListener('change', (e) => { setOffHand(e.target.value); writeUrlState(); });
    $('#geo-variant').addEventListener('change', () => applyVariant());
    $('#tex-variant').addEventListener('change', () => applyVariant());

    // transport
    $('#btn-play').addEventListener('click', () => {
      state.playing = !state.playing;
      $('#btn-play').textContent = state.playing ? '❚❚' : '▶';
      if (state.playing && state.time >= state.duration) state.time = 0;
    });
    $('#time').addEventListener('input', (e) => {
      state.time = Number(e.target.value);
      state.playing = false;
      $('#btn-play').textContent = '▶';
      applyPoseNow();
      updateReadout();
    });
    $('#speed').addEventListener('input', (e) => {
      state.speed = Number(e.target.value);
      $('#speed-label').textContent = state.speed.toFixed(1) + '×';
    });
    $('#fov').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      viewer.setFov(v);
      $('#fov-label').textContent = v + '°';
      saveCalibration();
    });
    $('#loop').addEventListener('change', (e) => { state.loop = e.target.checked; });
    $('#instant').addEventListener('change', (e) => { state.instant = e.target.checked; applyPoseNow(); updateReadout(); });

    // tabs
    $$('.tab').forEach((t) => t.addEventListener('click', () => {
      $$('.tab').forEach((x) => x.classList.remove('active'));
      $$('.pane').forEach((p) => p.classList.remove('active'));
      t.classList.add('active');
      const pane = $('.pane[data-pane="' + t.dataset.tab + '"]');
      if (pane) pane.classList.add('active');
    }));

    // transform actions
    $('#btn-reset-item').addEventListener('click', () => {
      state.offset = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
      syncOffsetSliders();
      viewer.setUserOffset(state.offset);
      updateReadout();
      updateSnippet();
    });
    $('#btn-copy-values').addEventListener('click', () => copyText($('#readout').textContent, 'Values copied'));
    $('#btn-copy-json').addEventListener('click', () => copyText(animationSnippet(), 'Animation snippet copied'));
    $('#btn-hand-load').addEventListener('click', loadHandFromPack);
    $('#btn-hand-reset').addEventListener('click', () => {
      /* The default hand scale is 1.146, not 1: passing 1 shrank every held item when the hand
       * was reset. Use the recorded default. */
      viewer.setHandBase(FPP.Viewer.DEFAULTS.handPosition, FPP.Viewer.DEFAULTS.handRotation,
        FPP.Viewer.DEFAULTS.handScale == null ? 1 : FPP.Viewer.DEFAULTS.handScale);
      syncHandSliders();
      saveCalibration();
      setHandSource('Hand reset to the calibrated default.');
    });

    // code
    $('#file-select').addEventListener('change', (e) => loadEditorFile(e.target.value));
    $('#editor').addEventListener('input', updateGutter);
    $('#editor').addEventListener('scroll', () => { $('#gutter').scrollTop = $('#editor').scrollTop; });
    $('#editor').addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const ta = e.target;
        const s = ta.selectionStart;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd);
        ta.selectionStart = ta.selectionEnd = s + 2;
        updateGutter();
      }
    });
    $('#btn-validate').addEventListener('click', validateEditor);
    $('#btn-apply').addEventListener('click', applyEditor);
    $('#btn-revert').addEventListener('click', async () => {
      if (!state.editing) return;
      state.modified.delete(state.editing);
      state.originals.delete(state.editing);
      await state.pack.index();
      await loadEditorFile(state.editing);
      await reindexAndRefresh();
      renderMods();
      toast('Reverted');
    });
    $('#btn-format').addEventListener('click', () => {
      const res = validateEditor();
      if (!res.ok) return;
      $('#editor').value = JSON.stringify(res.obj, null, 2);
      updateGutter();
      setStatus('✓ formatted', 'ok');
    });

    // export
    $('#btn-dl-pack').addEventListener('click', downloadPack);
    $('#btn-dl-json').addEventListener('click', downloadChangedJson);
    $('#btn-dl-snippet').addEventListener('click', () => copyText(animationSnippet(), 'Snippet copied'));

    // screenshot
    $('#btn-shot').addEventListener('click', () => {
      const url = viewer.screenshot();
      const a = document.createElement('a');
      a.href = url;
      a.download = 'first-person-preview.png';
      a.click();
    });

    // reference
    $('#btn-ref').addEventListener('click', () => {
      state.ref.on = !state.ref.on;
      if (state.ref.on && !state.ref.url) state.ref.url = (window.FPP_REFERENCE || 'reference-fp.jpg');
      applyRefOverlay();
      toast(state.ref.on ? 'Reference background on' : 'Reference background off');
    });
    $('#btn-ref-set').addEventListener('click', () => { $('#ref-sheet').hidden = !$('#ref-sheet').hidden; });
    $('#ref-on').addEventListener('change', (e) => {
      state.ref.on = e.target.checked;
      if (state.ref.on && !state.ref.url) state.ref.url = (window.FPP_REFERENCE || 'reference-fp.jpg');
      applyRefOverlay();
    });
    $('#ref-close').addEventListener('click', () => { $('#ref-sheet').hidden = true; });
    $('#ref-file').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          state.ref.url = fr.result;
          state.ref.aspect = img.naturalWidth / img.naturalHeight;
          state.ref.on = true;
          applyRefOverlay();
          toast('Reference loaded');
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(f);
    });
    $('#ref-clear').addEventListener('click', () => { state.ref.url = null; state.ref.on = false; applyRefOverlay(); });

    // help
    $('#btn-help').addEventListener('click', () => { $('#help-sheet').hidden = !$('#help-sheet').hidden; });
    $('#help-close').addEventListener('click', () => { $('#help-sheet').hidden = true; });

    // mobile tabs
    $$('.mobile-tabs button').forEach((b) => b.addEventListener('click', () => {
      $$('.mobile-tabs button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      document.body.dataset.view = b.dataset.view;
      setTimeout(() => viewer.resize(), 30);
    }));

    // keyboard
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); $('#btn-play').click(); }
      if (e.key === 'ArrowRight') { state.time = Math.min(state.duration, state.time + 0.02); $('#time').value = state.time; applyPoseNow(); }
      if (e.key === 'ArrowLeft') { state.time = Math.max(0, state.time - 0.02); $('#time').value = state.time; applyPoseNow(); }
    });
  }

  // ------------------------------------------------------------------ boot
  /* ---- URL state -----------------------------------------------------------
   * The hash carries what the editor is showing, so a link reopens the same item
   * with the same offsets, hand side, mount and off-hand. Written with
   * replaceState so it never piles up history entries.
   *   #item=minecraft:netherite_sword&o=9,0,0&r=0,0,0&s=1&hand=right&mount=hand&off=minecraft:bow
   */
  const urlEnc = (v) => String(v).replace(/&/g, '%26').replace(/=/g, '%3D').replace(/\s/g, '%20');

  function writeUrlState() {
    if (!state.item) return;
    const o = state.offset || {};
    const parts = [
      'item=' + urlEnc(state.item.identifier),
      'o=' + (o.position || [0, 0, 0]).join(','),
      'r=' + (o.rotation || [0, 0, 0]).join(','),
      's=' + (o.scale == null ? 1 : o.scale),
      'hand=' + state.hand,
      'mount=' + state.mount
    ];
    const off = $('#off-select');
    if (off && off.value) parts.push('off=' + urlEnc(off.value));
    try { history.replaceState(null, '', '#' + parts.join('&')); } catch (e) { /* file:// blocks this */ }
  }

  function readUrlHash() {
    const h = String(location.hash || '').replace(/^#/, '');
    if (!h) return null;
    const q = {};
    h.split('&').forEach((kv) => {
      const i = kv.indexOf('=');
      if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
    return q;
  }

  async function restoreUrlState() {
    const q = readUrlHash();
    if (!q || !q.item) return false;
    const item = state.items.find((x) => String(x.identifier).toLowerCase() === String(q.item).toLowerCase());
    if (!item) return false;
    await selectItem(item);
    const vec = (str, fallback) => {
      const n = String(str || '').split(',').map(Number);
      return fallback.map((d, i) => (isFinite(n[i]) ? n[i] : d));
    };
    state.offset = {
      position: vec(q.o, [0, 0, 0]),
      rotation: vec(q.r, [0, 0, 0]),
      scale: isFinite(Number(q.s)) && q.s !== '' ? Number(q.s) : 1
    };
    if (q.hand === 'left' || q.hand === 'right') state.hand = q.hand;
    if (q.mount === 'hand' || q.mount === 'free') state.mount = q.mount;
    viewer.setHand(state.hand);
    viewer.setMount(state.mount);
    viewer.setUserOffset(state.offset);
    syncOffsetSliders();
    $$('#seg-hand button').forEach((x) => x.classList.toggle('active', x.dataset.hand === state.hand));
    $$('#seg-mount button').forEach((x) => x.classList.toggle('active', x.dataset.mount === state.mount));
    if (q.off) {
      const sel = $('#off-select');
      if (sel) { sel.value = q.off; await setOffHand(q.off); }
    }
    return true;
  }

  /* ---- one-item test pack from the URL -------------------------------------
   * #testpack=minecraft:iron_sword&x=8&y=0&z=0&rx=20&ry=0&rz=0&s=1.3 builds and downloads
   * <item>-test.mcpack from those numbers, with no clicking.
   */
  async function maybeBuildTestPack(bootHash) {
    const raw = String(bootHash != null ? bootHash : (location.hash || '')).replace(/^#/, '');
    if (!raw) return false;
    const q = {};
    raw.split('&').forEach((kv) => { const i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    if (!q.testpack) return false;
    const item = state.items.find((x) => String(x.identifier).toLowerCase() === String(q.testpack).toLowerCase());
    if (!item) return false;
    await selectItem(item);
    const num = (v, d) => (v !== undefined && v !== '' && isFinite(Number(v)) ? Number(v) : d);
    const offset = {
      position: [num(q.x, 0), num(q.y, 0), num(q.z, 0)],
      rotation: [num(q.rx, 0), num(q.ry, 0), num(q.rz, 0)],
      scale: num(q.s, 1)
    };
    state.offset = offset;
    viewer.setUserOffset(offset);
    syncOffsetSliders();
    recordPlacement();
    const files = placementFiles(item, offset);
    if (!files) { toast('Those numbers change nothing, so there is no pack to build'); return false; }
    const zip = new JSZip();
    const short = String(item.identifier).split(':').pop();
    const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : ((r & 0x3) | 0x8)).toString(16);
    });
    zip.file('manifest.json', JSON.stringify({
      format_version: 2,
      header: {
        name: 'FP TEST - ' + short,
        description: 'One item test: offset ' + offset.position.join(',') +
          ' rotation ' + offset.rotation.join(',') + ' scale ' + offset.scale,
        uuid: uuid(), version: [1, 0, 0], min_engine_version: [1, 20, 0]
      },
      modules: [{ type: 'resources', uuid: uuid(), version: [1, 0, 0] }]
    }, null, 2));
    zip.file(files.attachablePath, JSON.stringify(files.attachable, null, 2));
    zip.file(files.animPath, JSON.stringify(files.anim, null, 2));
    if (files.geometryFile) zip.file(files.geometryFile.path, JSON.stringify(files.geometryFile.body, null, 2));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    download(short + '-test.mcpack', blob);
    toast('Test pack downloaded: ' + short + '-test.mcpack');
    return true;
  }

  async function boot() {
    /* the hash has to be read before the first selectItem writes the editor state into it */
    const bootHash = String(location.hash || '');
    initViewer();
    buildOffsetSliders();
    buildCalibrationSliders();
    buildRefSliders();
    wire();
    viewer.setUserOffset(state.offset);
    renderHotbar();
    await loadVanillaOnly();
    if (!(await maybeBuildTestPack(bootHash))) await restoreUrlState();
    requestAnimationFrame(frame);
    // expose a tiny test hook for automated checks
    window.FPP_APP = { state: state, viewer: viewer, selectItem: selectItem, loadPack: loadPack };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

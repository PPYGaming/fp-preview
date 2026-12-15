/* Pack: reads .mcpack / .mcaddon / .zip, indexes resource-pack content,
 * resolves textures and models, and exposes a list of previewable items. */
(function () {
  const FPP = (window.FPP = window.FPP || {});

  const JSON_RE = /\.json$/i;

  function stripJsonLoose(text) {
    let s = String(text);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    // remove // and /* */ comments (naive but fine outside strings for pack files)
    let out = '';
    let inStr = false, esc = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i], n = s[i + 1];
      if (inStr) {
        out += c;
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; out += c; continue; }
      if (c === '/' && n === '/') { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue; }
      if (c === '/' && n === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i++; continue; }
      out += c;
    }
    out = out.replace(/,(\s*[}\]])/g, '$1');
    return out;
  }

  function parseJson(text) {
    const clean = stripJsonLoose(text);
    return JSON.parse(clean);
  }

  function norm(p) {
    return String(p || '').replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();
  }

  function dirOf(p) {
    const i = p.lastIndexOf('/');
    return i < 0 ? '' : p.slice(0, i + 1);
  }

  function baseName(p) {
    const i = p.lastIndexOf('/');
    return i < 0 ? p : p.slice(i + 1);
  }

  // ---------------------------------------------------------------- Pack
  function Pack() {
    this.name = 'Untitled pack';
    this.packs = [];          // {root, name, uuid}
    this.files = new Map();   // lower path -> {path, size, text(), bytes()}
    this.jsonCache = new Map();
    this.textureCache = new Map();
    this.geometries = new Map();      // identifier(lower) -> {id, def, path}
    this.animations = new Map();      // identifier(lower) -> {id, def, path}
    this.animControllers = new Map();
    this.renderControllers = new Map();
    this.attachables = [];
    this.itemTextures = new Map();
    this.items = [];
    this.warnings = [];
    this._textureBase = null;
  }

  Pack.prototype.resolvePath = function (ref) {
    if (!ref) return null;
    if (Array.isArray(ref)) return this.resolvePath(ref[0]);
    if (typeof ref === 'object') {
      const keys = Object.keys(ref);
      return keys.length ? this.resolvePath(ref[keys[0]]) : null;
    }
    let p = String(ref).replace(/\\/g, '/');
    const cands = [];
    if (/\.(png|jpg|jpeg|tga)$/i.test(p)) cands.push(p);
    else { cands.push(p + '.png', p + '.tga', p); }
    for (const c of cands) {
      const k = norm(c);
      if (this.files.has(k)) return this.files.get(k).path;
    }
    // maybe stored with a pack-root prefix; try suffix match
    const want = norm(cands[0]);
    for (const k of this.files.keys()) {
      if (k.endsWith('/' + want)) return this.files.get(k).path;
    }
    return null;
  };

  Pack.prototype.text = async function (path) {
    const f = this.files.get(norm(path));
    if (!f) return null;
    return f.text();
  };

  Pack.prototype.json = async function (path) {
    const k = norm(path);
    if (this.jsonCache.has(k)) return this.jsonCache.get(k);
    const t = await this.text(path);
    if (t == null) return null;
    let v;
    try { v = parseJson(t); }
    catch (e) {
      this.warnings.push('Could not parse ' + path + ': ' + e.message);
      v = null;
    }
    this.jsonCache.set(k, v);
    return v;
  };

  Pack.prototype.setJson = function (path, obj) {
    this.jsonCache.set(norm(path), obj);
  };

  // textures: returns THREE.Texture or null (cached promise)
  Pack.prototype.texture = function (path) {
    const k = norm(path);
    if (this.textureCache.has(k)) return this.textureCache.get(k);
    const f = this.files.get(k);
    const promise = new Promise((resolve) => {
      if (!f) { resolve(null); return; }
      const finish = (url) => {
        const img = new Image();
        img.onload = () => {
          const tex = new THREE.Texture(img);
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          tex.image = img;
          resolve(tex);
        };
        img.onerror = () => resolve(null);
        img.src = url;
      };
      if (f.dataUrl) { finish(f.dataUrl); return; }
      f.bytes().then((buf) => {
        const blob = new Blob([buf], { type: 'image/png' });
        finish(URL.createObjectURL(blob));
      }).catch(() => resolve(null));
    });
    this.textureCache.set(k, promise);
    return promise;
  };

  // ---------------------------------------------------------------- indexing
  Pack.prototype.index = async function () {
    const paths = Array.from(this.files.keys());
    // geometries
    for (const p of paths) {
      if (!JSON_RE.test(p)) continue;
      const path = this.files.get(p).path;
      const lower = norm(path);
      if (!(lower.indexOf('models/') >= 0 || lower.indexOf('geometry') >= 0)) continue;
      const j = await this.json(path);
      if (!j) continue;
      if (j['minecraft:geometry']) {
        const arr = j['minecraft:geometry'];
        (Array.isArray(arr) ? arr : [arr]).forEach((g) => {
          const id = (g.description && g.description.identifier) || null;
          if (id) this.geometries.set(id.toLowerCase(), { id, def: g, path });
        });
      } else {
        Object.keys(j).forEach((k) => {
          if (k === 'format_version') return;
          const g = j[k];
          if (g && g.bones) {
            this.geometries.set(k.toLowerCase(), { id: k, def: g, path });
          }
        });
      }
    }
    // animations + controllers
    for (const p of paths) {
      if (!JSON_RE.test(p)) continue;
      const path = this.files.get(p).path;
      const lower = norm(path);
      const j = await this.json(path);
      if (!j) continue;
      const put = (map, prefix, obj) => {
        Object.keys(obj).forEach((k) => {
          if (k === 'format_version') return;
          const def = obj[k];
          if (def && typeof def === 'object') map.set(k.toLowerCase(), { id: k, def, path });
        });
      };
      if (j.animations) put(this.animations, 'animation', j.animations);
      else if (lower.indexOf('animations/') >= 0 && lower.indexOf('controllers') < 0) put(this.animations, 'animation', j);
      if (j.animation_controllers) put(this.animControllers, 'controller', j.animation_controllers);
      else if (lower.indexOf('animation_controllers/') >= 0) put(this.animControllers, 'controller', j);
      if (j.render_controllers) put(this.renderControllers, 'controller', j.render_controllers);
      else if (lower.indexOf('render_controllers/') >= 0) put(this.renderControllers, 'controller', j);
    }
    // attachables
    for (const p of paths) {
      const path = this.files.get(p).path;
      const lower = norm(path);
      if (!JSON_RE.test(lower)) continue;
      if (lower.indexOf('attachables/') < 0) continue;
      const j = await this.json(path);
      if (!j || !j['minecraft:attachable']) continue;
      const desc = j['minecraft:attachable'].description || {};
      this.attachables.push({
        path,
        identifier: desc.identifier || baseName(path).replace(/\.json$/i, ''),
        desc,
        json: j
      });
    }
    // item_texture.json
    const it = this.resolvePath('textures/item_texture.json');
    if (it) {
      const j = await this.json(it);
      if (j && j.texture_data) {
        Object.keys(j.texture_data).forEach((k) => {
          const t = j.texture_data[k];
          const path2 = this.resolvePath(t && t.textures ? t.textures : t);
          if (path2) this.itemTextures.set(k.toLowerCase(), path2);
        });
      }
    }
    this.buildItems();
    return this;
  };

  Pack.prototype.buildItems = function () {
    const items = [];
    const seen = new Set();
    this.attachables.forEach((a) => {
      const desc = a.desc;
      const geo = desc.geometry && (desc.geometry.default || Object.values(desc.geometry)[0]);
      let geoDef = geo ? this.geometries.get(String(geo).toLowerCase()) : null;
      if (!geoDef && geo && FPP.Vanilla3D && FPP.Vanilla3D.entries) {
        // a pack may name a vanilla geometry it does not ship: use the game's own
        const k = Object.keys(FPP.Vanilla3D.entries).find(
          (id) => FPP.Vanilla3D.entries[id].geometry.id.toLowerCase() === String(geo).toLowerCase());
        if (k) geoDef = FPP.Vanilla3D.entries[k].geometry;
      }
      const texDecl = desc.textures && (desc.textures.default || Object.values(desc.textures)[0]);
      let tex = this.resolvePath(texDecl);
      let vanillaTex = null;
      if (!tex && FPP.Vanilla3D && FPP.Vanilla3D.textureForPath) {
        // the pack names a vanilla texture it does not ship: draw the game's own art for it
        vanillaTex = FPP.Vanilla3D.textureForPath(texDecl);
      }
      const id = a.identifier;
      seen.add(String(geo || '').toLowerCase());
      items.push({
        kind: 'attachable',
        id: 'attachable:' + id,
        label: prettyName(id),
        identifier: id,
        attachable: a,
        geometryId: geoDef ? geoDef.id : (geo || null),
        geometry: geoDef,
        texturePath: tex,
        vanillaTexture: vanillaTex,
        textureMissing: !tex && !vanillaTex ? (texDecl || null) : null,
        animations: desc.animations || {},
        scripts: desc.scripts || {},
        renderControllers: desc.render_controllers || []
      });
    });
    // raw geometries (models with no attachable) so packs without attachables still preview
    this.geometries.forEach((g) => {
      const idl = g.id.toLowerCase();
      if (seen.has(idl)) return;
      const isItem = /item|held|attach/i.test(g.id) || /items?\//i.test(g.path) || /attachables?\//i.test(g.path);
      items.push({
        kind: 'geometry',
        id: 'geometry:' + g.id,
        label: prettyName(g.id),
        identifier: g.id,
        geometry: g,
        geometryId: g.id,
        texturePath: guessTexture(this, g),
        animations: {},
        scripts: {},
        renderControllers: [],
        lowConfidence: !isItem
      });
    });
    // vanilla base layer: the game's own item art, so packs that only add an overlay still render
    if (FPP.Vanilla) {
      const vanillaOnly = [];
      FPP.Vanilla.items.forEach((v) => {
        const match = items.find((i) => String(i.identifier).toLowerCase() === v.identifier.toLowerCase());
        if (match) {
          match.vanilla = v; match.label = v.label;
          /* A pack that ships only item art - no attachable, no geometry - still replaces the
           * vanilla sprite: item_texture.json is where that art is declared. The attachable path
           * above already wins when a pack ships one, because those items never reach here. */
          const short = v.identifier.split(':')[1].toLowerCase();
          const art = this.itemTextures.get(short) || this.itemTextures.get(v.identifier.toLowerCase());
          if (art && !match.texturePath && !(match.geometry && match.geometry.def)) match.texturePath = art;
        }
        else {
          /* The vanilla default for this item: the game's own attachable, geometry and texture,
           * baked in (js/vanilla3d.js). A pack's own attachable for the same item overrides it,
           * because that path never reaches here. */
          const v3 = FPP.Vanilla3D && FPP.Vanilla3D.for(v.identifier);
          const short2 = v.identifier.split(':')[1].toLowerCase();
          const art2 = this.itemTextures.get(short2) || this.itemTextures.get(v.identifier.toLowerCase());
          vanillaOnly.push({
            kind: 'vanilla', id: 'vanilla:' + v.identifier, label: v.label, identifier: v.identifier,
            vanilla: v, geometry: v3 ? v3.geometry : null, geometryId: v3 ? v3.geometry.id : null,
            texturePath: art2 || null, vanillaTexture: v3 ? v3.texture : null,
            animations: {}, scripts: {}, renderControllers: []
          });
        }
      });
      vanillaOnly.reverse().forEach((i) => items.unshift(i));
    }

    // sort: attachables first, then by name
    const rank = (i) => (i.kind === 'attachable' ? 0 : i.kind === 'vanilla' ? 1 : 2);
    items.sort((a, b) => (rank(a) - rank(b)) || a.label.localeCompare(b.label));
    this.items = items;
  };

  function guessTexture(pack, geo) {
    const desc = geo.def && geo.def.description;
    if (desc && desc.texture) return pack.resolvePath(desc.texture);
    const base = baseName(geo.path).replace(/\.json$/i, '');
    const cands = [
      'textures/entity/' + base,
      'textures/items/' + base,
      'textures/models/' + base,
      'textures/' + base
    ];
    for (const c of cands) {
      const r = pack.resolvePath(c);
      if (r) return r;
    }
    return null;
  }

  function prettyName(id) {
    let s = String(id || '').replace(/^geometry\./, '').replace(/^minecraft:/, '');
    s = s.replace(/[_\-\.]+/g, ' ').trim();
    return s.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // ---------------------------------------------------------------- loaders
  async function packFromZip(zip, fileName) {
    const pack = new Pack();
    pack.name = fileName || 'pack';
    const entries = [];
    zip.forEach((relPath, entry) => { if (!entry.dir) entries.push([relPath, entry]); });

    // find pack roots (dirs with manifest.json)
    const manifests = entries.filter(([p]) => /(^|\/)manifest\.json$/i.test(p));
    const roots = [];
    for (const [p] of manifests) {
      const root = dirOf(p);
      const entry = zip.file(p);
      let text = '';
      try { text = await entry.async('string'); } catch (e) { /* ignore */ }
      let j = null;
      try { j = parseJson(text); } catch (e) { /* ignore */ }
      const modules = (j && j.modules) || [];
      const isResources = modules.some((m) => m && m.type === 'resources');
      const header = (j && j.header) || {};
      const looksResource = entries.some(([q]) => q.toLowerCase().indexOf(norm(root) + 'attachables/') === 0 || q.toLowerCase().indexOf(norm(root) + 'textures/') === 0 || q.toLowerCase().indexOf(norm(root) + 'models/') === 0);
      roots.push({ root, name: header.name || root || fileName, uuid: header.uuid, isResources, looksResource, manifestPath: p });
    }
    let use = roots.filter((r) => r.isResources || r.looksResource);
    if (!use.length) use = roots;
    if (!use.length) {
      // no manifest at all: find shallowest dir holding pack content
      const candidate = entries.map(([p]) => p).find((p) => /(^|\/)(attachables|models|textures|animations)\//i.test(p));
      const root = candidate ? candidate.slice(0, candidate.toLowerCase().indexOf(candidate.match(/(attachables|models|textures|animations)\//i)[0])) : '';
      use = [{ root, name: fileName, isResources: true, looksResource: true }];
    }
    pack.packs = use.map((r) => ({ root: r.root, name: r.name }));

    // merge files from resource packs (later packs override earlier)
    for (const r of use) {
      const prefix = norm(r.root);
      for (const [p, entry] of entries) {
        const lp = norm(p);
        if (prefix && !lp.startsWith(prefix)) continue;
        const rel = prefix ? p.slice(r.root.length) : p;
        if (!rel) continue;
        const key = norm(rel);
        pack.files.set(key, {
          path: rel,
          size: entry._data ? entry._data.uncompressedSize : 0,
          text: () => entry.async('string'),
          bytes: () => entry.async('uint8array')
        });
      }
    }
    return pack;
  }

  async function packFromObject(obj) {
    // obj: {name, files: {"path": {text} | {base64}}}
    const pack = new Pack();
    pack.name = obj.name || 'sample';
    pack.packs = [{ root: '', name: obj.name || 'sample' }];
    Object.keys(obj.files).forEach((path) => {
      const f = obj.files[path];
      const dataUrl = f.base64 ? 'data:image/png;base64,' + f.base64 : null;
      pack.files.set(norm(path), {
        path,
        dataUrl,
        size: f.text ? f.text.length : 0,
        text: async () => (f.text != null ? f.text : ''),
        bytes: async () => {
          if (!f.base64) return new Uint8Array();
          const bin = atob(f.base64);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          return arr;
        }
      });
    });
    return pack;
  }

  async function loadFile(file) {
    const buf = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buf);
    const pack = await packFromZip(zip, file.name);
    await pack.index();
    return pack;
  }

  FPP.Pack = { Pack, loadFile, packFromZip, packFromObject, parseJson, stripJsonLoose, norm, prettyName };
})();

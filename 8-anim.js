/* Anim: samples Bedrock animation JSON (keyframes + Molang) into a bone pose. */
(function () {
  const FPP = (window.FPP = window.FPP || {});

  const ZERO3 = [0, 0, 0];

  function toVec3(v, ctx) {
    if (v == null) return [0, 0, 0];
    if (typeof v === 'number') return [v, v, v];
    if (typeof v === 'string') { const n = FPP.Molang.evaluate(v, ctx); return [n, n, n]; }
    if (Array.isArray(v)) {
      const out = [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        const c = v[i];
        out[i] = typeof c === 'number' ? c : (typeof c === 'string' ? FPP.Molang.evaluate(c, ctx) : 0);
      }
      return out;
    }
    return [0, 0, 0];
  }

  function isKeyframeObject(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const keys = Object.keys(v);
    if (!keys.length) return false;
    return keys.some((k) => k !== 'pre' && k !== 'post' && k !== 'lerp_mode' && !isNaN(parseFloat(k)));
  }

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  function sampleChannelValue(v, t, ctx, mode) {
    if (!isKeyframeObject(v)) {
      // constant
      return toVec3(v, ctx);
    }
    const times = Object.keys(v)
      .filter((k) => k !== 'pre' && k !== 'post' && k !== 'lerp_mode')
      .map((k) => parseFloat(k))
      .filter((n) => !isNaN(n))
      .sort((a, b) => a - b);
    if (!times.length) return [0, 0, 0];
    const key = (n) => {
      const k = String(n);
      return v[k] != null ? v[k] : v[k + '.0'] != null ? v[k + '.0'] : v[times.find((x) => Math.abs(x - n) < 1e-9)];
    };
    if (t <= times[0]) {
      if (v.pre != null && t < times[0]) return toVec3(v.pre, ctx);
      return toVec3(key(times[0]), ctx);
    }
    if (t >= times[times.length - 1]) {
      if (v.post != null && t > times[times.length - 1]) return toVec3(v.post, ctx);
      return toVec3(key(times[times.length - 1]), ctx);
    }
    let i = 0;
    while (i < times.length - 1 && times[i + 1] <= t) i++;
    const t0 = times[i], t1 = times[i + 1];
    const a = toVec3(key(t0), ctx);
    const b = toVec3(key(t1), ctx);
    const local = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
    const lm = (v.lerp_mode || mode || 'linear');
    if (lm === 'catmullrom' && times.length > 2) {
      const tPrev = times[Math.max(0, i - 1)];
      const tNext = times[Math.min(times.length - 1, i + 2)];
      const p0 = toVec3(key(tPrev), ctx);
      const p3 = toVec3(key(tNext), ctx);
      return [0, 1, 2].map((c) => catmull(p0[c], a[c], b[c], p3[c], local));
    }
    return [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * local);
  }

  function channelTime(channel, t) {
    return t;
  }

  /* sample(animDef, time, ctx) -> {boneLower: {position:[], rotation:[], scale:[]}} */
  function sample(animDef, time, ctx) {
    const pose = {};
    if (!animDef || !animDef.bones) return pose;
    let t = time;
    const len = animDef.animation_length;
    if (len && len > 0) {
      if (animDef.loop === true) t = ((t % len) + len) % len;
      else if (animDef.loop === 'hold_on_last_frame') t = Math.min(t, len);
      else t = Math.min(t, len);
    }
    Object.keys(animDef.bones).forEach((boneName) => {
      const ch = animDef.bones[boneName] || {};
      const key = String(boneName).toLowerCase();
      const out = pose[key] || (pose[key] = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
      if (ch.position != null) out.position = sampleChannelValue(ch.position, channelTime(ch.position, t), ctx);
      if (ch.rotation != null) out.rotation = sampleChannelValue(ch.rotation, channelTime(ch.rotation, t), ctx);
      if (ch.scale != null) {
        const s = sampleChannelValue(ch.scale, channelTime(ch.scale, t), ctx);
        out.scale = s;
      }
    });
    return pose;
  }

  /* Merge poses additively: positions/rotations add, scales multiply. */
  function merge(base, add) {
    const out = base || {};
    if (!add) return out;
    Object.keys(add).forEach((k) => {
      const a = add[k];
      const b = out[k];
      if (!b) {
        out[k] = { position: a.position.slice(), rotation: a.rotation.slice(), scale: a.scale.slice() };
        return;
      }
      for (let i = 0; i < 3; i++) {
        b.position[i] += a.position[i];
        b.rotation[i] += a.rotation[i];
        b.scale[i] *= a.scale[i];
      }
    });
    return out;
  }

  /* Run pre_animation statements (Molang) to fill variables. */
  function runScripts(scripts, ctx) {
    if (!scripts) return;
    const list = Array.isArray(scripts) ? scripts : [scripts];
    list.forEach((s) => {
      if (typeof s === 'string') { try { FPP.Molang.compile(s)(ctx); } catch (e) { /* ignore */ } }
    });
  }

  /* Collect variable names used by a set of animation definitions (for the Variables panel). */
  function collectVariables(defs) {
    const set = new Set();
    const re = /\b(?:variable|v)\.([A-Za-z_][A-Za-z0-9_]*)/g;
    JSON.stringify(defs, function (k, val) {
      if (typeof val === 'string') {
        let m;
        while ((m = re.exec(val))) set.add(m[1]);
      }
      return val;
    });
    return Array.from(set).sort();
  }

  FPP.Anim = { sample, merge, runScripts, collectVariables, sampleChannelValue, toVec3, isKeyframeObject };
})();

/* Geometry: turns a Bedrock geometry definition into a Three.js skeleton + meshes,
 * with Minecraft box-UV and per-face UV support. Units are 1/16 block (Bedrock model units). */
(function () {
  const FPP = (window.FPP = window.FPP || {});

  const D2R = Math.PI / 180;

  // Each face: 4 vertices as [x, y, z, fu, fv] with fu/fv measured from the texture's top-left.
  function faceDefs(w, h, d) {
    return [
      { name: 'north', n: [0, 0, -1], rect: 'side', verts: [
        [w, 0, 0, 0, 1], [0, 0, 0, 1, 1], [0, h, 0, 1, 0], [w, h, 0, 0, 0]
      ] },
      { name: 'east', n: [1, 0, 0], rect: 'east', verts: [
        [w, 0, d, 0, 1], [w, 0, 0, 1, 1], [w, h, 0, 1, 0], [w, h, d, 0, 0]
      ] },
      { name: 'south', n: [0, 0, 1], rect: 'side', verts: [
        [0, 0, d, 0, 1], [w, 0, d, 1, 1], [w, h, d, 1, 0], [0, h, d, 0, 0]
      ] },
      { name: 'west', n: [-1, 0, 0], rect: 'east', verts: [
        [0, 0, 0, 0, 1], [0, 0, d, 1, 1], [0, h, d, 1, 0], [0, h, 0, 0, 0]
      ] },
      { name: 'up', n: [0, 1, 0], rect: 'top', verts: [
        [0, h, d, 0, 1], [w, h, d, 1, 1], [w, h, 0, 1, 0], [0, h, 0, 0, 0]
      ] },
      { name: 'down', n: [0, -1, 0], rect: 'down', verts: [
        [0, 0, 0, 0, 0], [w, 0, 0, 1, 0], [w, 0, d, 1, 1], [0, 0, d, 0, 1]
      ] }
    ];
  }

  function boxUvRect(uv, w, h, d, which) {
    const u = uv[0], v = uv[1];
    switch (which) {
      case 'side': return [u + d, v + d, w, h];        // north / south
      case 'east': return [u, v + d, d, h];            // east / west
      case 'top': return [u + d, v, w, d];             // up
      case 'down': return [u + d + w, v, w, d];        // down
      default: return [u, v, w, h];
    }
  }

  function buildCube(size, uvSpec, texW, texH, mirror) {
    const w = size[0], h = size[1], d = size[2];
    const pos = [], nor = [], uvs = [], idx = [];
    const defs = faceDefs(w, h, d);
    let vi = 0;
    for (const f of defs) {
      // a zero-thickness cube has its two flat faces on top of each other; drawing both would
      // show the sprite twice (mirrored), so keep one face and let the material draw both sides
      if (d <= 0.0001 && (f.name === 'south' || f.name === 'east' || f.name === 'west' || f.name === 'up' || f.name === 'down')) continue;
      let rect;
      const perFace = uvSpec && typeof uvSpec === 'object' && !Array.isArray(uvSpec);
      if (perFace) {
        const fe = uvSpec[f.name] || uvSpec[f.name.toUpperCase()] || null;
        if (fe) {
          const u0 = Array.isArray(fe) ? fe[0] : fe.uv[0];
          const v0 = Array.isArray(fe) ? fe[1] : fe.uv[1];
          const sz = Array.isArray(fe) ? [w, d] : (fe.uv_size || [w, d]);
          rect = [u0, v0, sz[0], sz[1]];
        } else {
          rect = boxUvRect([0, 0], w, h, d, f.rect);
        }
      } else {
        const uv = Array.isArray(uvSpec) ? uvSpec : [0, 0];
        rect = boxUvRect(uv, w, h, d, f.rect);
      }
      for (const vtx of f.verts) {
        pos.push(vtx[0], vtx[1], vtx[2]);
        nor.push(f.n[0], f.n[1], f.n[2]);
        let fu = vtx[3], fv = vtx[4];
        if (mirror) fu = 1 - fu;
        const px = rect[0] + fu * rect[2];
        const py = rect[1] + fv * rect[3];
        uvs.push(px / texW, 1 - py / texH);
      }
      idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    return g;
  }

  function inflateCube(cube) {
    const inf = Number(cube.inflate) || 0;
    if (!inf) return cube;
    const origin = [cube.origin[0] - inf, cube.origin[1] - inf, cube.origin[2] - inf];
    const size = [cube.size[0] + inf * 2, cube.size[1] + inf * 2, cube.size[2] + inf * 2];
    return Object.assign({}, cube, { origin, size, inflate: 0 });
  }

  /* build(def, opts) -> {root, bones:Map, boneList, textureWidth, textureHeight, material}
   * bone record: {group, basePos:[x,y,z], rest:{rotation, scale}, pivot, name, cubes} */
  function build(def, opts) {
    opts = opts || {};
    const desc = (def && def.description) || {};
    const texW = desc.texture_width || opts.textureWidth || 16;
    const texH = desc.texture_height || opts.textureHeight || 16;
    const bones = (def && def.bones) ? def.bones : [];
    const root = new THREE.Group();
    root.name = 'geometryRoot';
    const map = new Map();
    const boneList = [];

    const mat = opts.material || new THREE.MeshBasicMaterial({ color: 0xffffff });
    mat.alphaTest = 0.5;

    bones.forEach((b) => {
      const pivot = b.pivot || [0, 0, 0];
      const restRot = b.rotation ? b.rotation.slice() : [0, 0, 0];
      const restScale = b.scale ? (Array.isArray(b.scale) ? b.scale.slice() : [b.scale, b.scale, b.scale]) : [1, 1, 1];
      const rec = {
        name: b.name,
        group: new THREE.Group(),
        pivot,
        basePos: [0, 0, 0],
        rest: { rotation: restRot, scale: restScale },
        parentName: b.parent || null,
        cubes: b.cubes || []
      };
      rec.group.name = b.name;
      map.set(String(b.name).toLowerCase(), rec);
      boneList.push(rec);
    });

    boneList.forEach((rec) => {
      const parentRec = rec.parentName ? map.get(String(rec.parentName).toLowerCase()) : null;
      const parentPivot = parentRec ? parentRec.pivot : [0, 0, 0];
      rec.basePos = [rec.pivot[0] - parentPivot[0], rec.pivot[1] - parentPivot[1], rec.pivot[2] - parentPivot[2]];
      const g = rec.group;
      g.position.set(rec.basePos[0], rec.basePos[1], rec.basePos[2]);
      g.rotation.set(rec.rest.rotation[0] * D2R, rec.rest.rotation[1] * D2R, rec.rest.rotation[2] * D2R, 'ZYX');
      g.scale.set(rec.rest.scale[0], rec.rest.scale[1], rec.rest.scale[2]);
      if (parentRec) parentRec.group.add(g); else root.add(g);

      rec.cubes.forEach((cube0) => {
        const cube = inflateCube(cube0);
        const size = cube.size || [1, 1, 1];
        const origin = cube.origin || [0, 0, 0];
        const geo = buildCube(size, cube.uv, texW, texH, !!cube.mirror);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = (rec.name || 'bone') + '_cube';
        const center = [origin[0] + size[0] / 2, origin[1] + size[1] / 2, origin[2] + size[2] / 2];
        if (cube.rotation && (cube.rotation[0] || cube.rotation[1] || cube.rotation[2])) {
          const cp = cube.pivot || center;
          const holder = new THREE.Group();
          holder.position.set(cp[0] - rec.pivot[0], cp[1] - rec.pivot[1], cp[2] - rec.pivot[2]);
          holder.rotation.set(cube.rotation[0] * D2R, cube.rotation[1] * D2R, cube.rotation[2] * D2R, 'ZYX');
          /* buildCube() puts a cube's local origin at its MIN CORNER, so the mesh is placed at the
           * cube's origin, not its centre. Using the centre shifted every cube by half its own
           * size, which is why a long shaft drifted and small cubes did not. */
          mesh.position.set(origin[0] - cp[0], origin[1] - cp[1], origin[2] - cp[2]);
          holder.add(mesh);
          g.add(holder);
        } else {
          mesh.position.set(origin[0] - rec.pivot[0], origin[1] - rec.pivot[1], origin[2] - rec.pivot[2]);
          g.add(mesh);
        }
      });
    });

    return { root, bones: map, boneList, textureWidth: texW, textureHeight: texH, material: mat };
  }

  /* Apply a pose {boneNameLower: {position, rotation, scale}} on top of the rest pose.
   * mirrorX negates x position and y/z rotation (for the left hand). */
  function applyPose(built, pose, mirrorX) {
    if (!built) return;
    built.boneList.forEach((rec) => {
      const key = String(rec.name).toLowerCase();
      const p = (pose && pose[key]) || null;
      const g = rec.group;
      const rot = rec.rest.rotation, sc = rec.rest.scale;
      const ax = p && p.position ? p.position[0] : 0;
      const ay = p && p.position ? p.position[1] : 0;
      const az = p && p.position ? p.position[2] : 0;
      g.position.set(
        rec.basePos[0] + (mirrorX ? -ax : ax),
        rec.basePos[1] + ay,
        rec.basePos[2] + az
      );
      const rx = rot[0] + (p && p.rotation ? p.rotation[0] : 0);
      const ry = rot[1] + (p && p.rotation ? p.rotation[1] : 0);
      const rz = rot[2] + (p && p.rotation ? p.rotation[2] : 0);
      g.rotation.set(rx * D2R, (mirrorX ? -ry : ry) * D2R, (mirrorX ? -rz : rz) * D2R, 'ZYX');
      const sx = sc[0] * (p && p.scale ? p.scale[0] : 1);
      const sy = sc[1] * (p && p.scale ? p.scale[1] : 1);
      const sz = sc[2] * (p && p.scale ? p.scale[2] : 1);
      g.scale.set(sx, sy, sz);
    });
  }

  FPP.Geometry = { build, applyPose, buildCube, inflateCube, D2R, boxUvRect };
})();

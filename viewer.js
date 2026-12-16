/* Viewer: the first-person 3D view.
 *
 * Coordinate model: Minecraft space, camera at the eye looking toward +z.
 *   scene -> handMount (FP hand base transform, units) -> itemBone ("rightitem", animation + user offset)
 *                                                       -> attachable geometry skeleton
 *   scene -> armRig (arm base pose) -> armBone ("rightarm", arm animation) -> placeholder arm mesh
 * The arm is a separate prop: in Bedrock first person the arm is hidden for most items and the
 * item is drawn from the hand transform, so the item never inherits the arm's animation. */
(function () {
  const FPP = (window.FPP = window.FPP || {});
  const D2R = Math.PI / 180;

  /* Vanilla numbers, copied from the game's own resource pack (Minecraft Bedrock 1.26.60.23,
   * assets/resource_packs/vanilla):
   *   animation.player.first_person.empty_hand  -> rightarm position [13.5,-10,12], rotation [95,-45,115]
   *   geometry.item_sprite                     -> 16x16 plane, zero thickness, box UV [0,0]
   *   controller.render.player.first_person    -> the arm is drawn only when the hand is empty or holds a map
   * The hand group sits at the end of the arm (12 units down the arm bone), so the item hangs off the
   * hand and follows it; the item's own offset stays on top of that. */
  const DEFAULTS = {
    handPosition: [-19.5, -16.5, 22],  // hand base in camera space, 1/16 block: calibrated to the game's own first-person fractions
    handRotation: [0, 0, -23.8],         // degrees
    handScale: 1.146,                  // calibrated so the item fills the game's own height fraction
    handMirror: -1,                    // the game holds the item mirrored: blade up-right, hilt down-left
    armPosition: [13.5, -10, 12],      // vanilla first_person.empty_hand, arm prop only
    armRotation: [95, -45, 115],       // vanilla first_person.empty_hand, arm prop only
    fov: 70
  };
  const HAND_AT_ARM_END = -12;
  const OFF_HAND_ITEM_DRAW = true;   // off-hand item draws in a mirrored mount, see applyPose

  /* Per-item placement. The game gives each held item its own first-person transform; these are
   * solved one item at a time against the game's own on-screen fractions. An item with no entry
   * uses the hand defaults above, which were solved on the flat sword. */
  const PLACEMENTS = {
    // identifier -> { position: [x,y,z] in 1/16 block, rotation: [x,y,z] degrees, scale: n }
    // Each of the seven vanilla items solved on its own against the game's on-screen envelope:
    // height 0.667 of the frame, horizontal centre 0.813, vertical centre 0.670, long axis 65
    // degrees, tip up-right. Re-solved after the cube-placement fix in geometry.js.
    'minecraft:iron_sword': { position: [-23.4, -7.3, 22], rotation: [0, 0, -23.6], scale: 1.121 },
    'minecraft:netherite_sword': { position: [-21.21, -7.4, 22], rotation: [0, 0, -23.6], scale: 1.319 },
    'minecraft:bow': { position: [-24.8, -8.6, 22], rotation: [0, 0, -40.5], scale: 1.459 },
    'minecraft:crossbow': { position: [-23.4, -7.7, 22], rotation: [0, 0, -13], scale: 1.504 },
    'minecraft:iron_axe': { position: [-23.6, -11, 22], rotation: [0, 0, -9.7], scale: 2.184 },
    'minecraft:iron_pickaxe': { position: [-24.2, -8.9, 22], rotation: [0, 0, -37.6], scale: 1.985 },
    'minecraft:iron_shovel': { position: [-23.6, -7.8, 22], rotation: [0, 0, -27.5], scale: 1.653 },
    'minecraft:trident': { position: [-29.0, -22.9, 22], rotation: [0, 0, -25], scale: 0.789 },
  };

  /* Off-hand placement, per item, in the same units as PLACEMENTS. The off-hand mount applies
   * rotation y and z negated (it is the mirrored side), so a value here is the mirror of the
   * main-hand convention. Solved for the trident against the reference frame: head width across
   * the shaft 0.279 of frame height (reference 0.290), prong centroid 0.185 / 0.620 (0.18 / 0.56),
   * long axis 72.8 degrees (69.6), shaft leaving the frame at the bottom edge. */
  const OFF_PLACEMENTS = {
    'minecraft:trident': { position: [11.83, -41.96, 22], rotation: [0, 0, 17.4], scale: 1.542 },
  };


  function Viewer(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(DEFAULTS.fov, 1, 0.005, 40);
    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(0, Math.PI, 0); // look toward +z

    this.ambient = new THREE.AmbientLight(0xffffff, 1.0);
    this.scene.add(this.ambient);
    this.key = new THREE.DirectionalLight(0xffffff, 0.5);
    this.key.position.set(-0.6, 1, -1);
    this.scene.add(this.key);

    // ---- hand mount + item bone
    this.handMount = new THREE.Group();
    this.handMount.scale.setScalar(1 / 16);
    this.scene.add(this.handMount);
    this.itemBone = new THREE.Group();
    this.itemBone.name = 'rightitem';
    this.handMount.add(this.itemBone);


    // ---- arm prop
    this.armRig = new THREE.Group();
    this.armRig.scale.setScalar(1 / 16);
    this.scene.add(this.armRig);
    this.armBone = new THREE.Group();
    this.armBone.name = 'rightarm';
    this.armRig.add(this.armBone);


    this.freeMount = new THREE.Group();
    this.freeMount.scale.setScalar(1 / 16);
    this.freeMount.position.set(0, 0, 0.6);
    this.scene.add(this.freeMount);

    this.attachable = null;
    this.armMesh = null;
    this.armVisible = false;   // the game draws no bare arm while an item is held
    this.mount = 'hand';
    this.hand = 'right';
    this.userOffset = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
    this.handBase = { position: DEFAULTS.handPosition.slice(), rotation: DEFAULTS.handRotation.slice(), scale: DEFAULTS.handScale == null ? 1 : DEFAULTS.handScale };
    this.armBase = { position: DEFAULTS.armPosition.slice(), rotation: DEFAULTS.armRotation.slice() };
    this.fov = DEFAULTS.fov;
    this.pose = {};
    this.size = { w: 1, h: 1, d: 1 };
    this.swing = { t: -1, dur: 0.3, kind: 'attack' };
    this.attack = { t: -1, dur: 0.3 };   // vanilla first-person attack, attack_time 1 -> 0
    this.vanillaBob = true;              // animation.player.first_person.breathing_bob

    // ---- off-hand assembly: same rig, mirrored to the other side of the screen
    this.offRig = new THREE.Group();
    this.offRig.scale.setScalar(1 / 16);
    this.scene.add(this.offRig);
    this.offBone = new THREE.Group();
    this.offBone.name = 'leftarm';
    this.offRig.add(this.offBone);
    this.offHand = new THREE.Group();
    this.offHand.position.set(0, HAND_AT_ARM_END, 0);
    this.offBone.add(this.offHand);
    /* The off-hand ITEM hangs off its own mount, a mirror of handMount, exactly like the main hand:
     * the arm rig and the item mount are siblings, both placed from the hand position. Hanging the
     * item under the arm rig put it inside the arm's rotation, which tilted the flat sprite out of
     * the screen plane and threw it across the frame. */
    this.offMount = new THREE.Group();
    this.offMount.scale.setScalar(1 / 16);
    this.scene.add(this.offMount);
    this.offItem = new THREE.Group();
    this.offItem.name = 'leftitem';
    this.offMount.add(this.offItem);
    this.offArmMesh = null;
    this.offItemObj = null;
    this.offOffset = [0, -1.5, 0];   // the off hand is a plain mirror of the main hand, dropped slightly
    this.offBase = { position: [24.9, -16.4, 22], rotation: [0, 0, -17.4], scale: 0.58 };   // its own calibration

    this.buildArm();
    this.buildOffArm();
    this.updateMounts();
    this.resize();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  Viewer.prototype.buildArm = function () {
    // Authored placeholder arm: 4 x 12 x 4 units with a simple generated skin, no Mojang texture.
    const geo = new THREE.BoxGeometry(4, 12, 4);
    const c = document.createElement('canvas');
    c.width = 16; c.height = 16;
    const g = c.getContext('2d');
    g.fillStyle = '#c98e6b'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#b87f5e'; g.fillRect(0, 0, 16, 4);
    g.fillStyle = '#8b5e43'; g.fillRect(0, 4, 16, 1);
    g.fillStyle = '#d6a07c'; g.fillRect(2, 9, 3, 4);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    this.armMesh = new THREE.Mesh(geo, mat);
    this.armMesh.position.set(0, -6, 0);
    this.armMesh.visible = true;  // the hand is part of the first-person view
    this.armBone.add(this.armMesh);
  };

  /* The game's own first-person attack, copied from animation.player.first_person.attack_rotation
   * and .attack_rotation_item in the vanilla resource pack. `a` is variable.attack_time, which runs
   * 1 -> 0 across the swing; variable.first_person_rotation_factor = sin((1 - attack_time) * 180). */
  Viewer.prototype.vanillaAttackPose = function (a) {
    const f = Math.sin((1 - a) * 180 * D2R);
    const s1 = Math.sin(f * a * 112 * D2R);
    const s2 = Math.sin(f * (1 - a) * (1 - a) * 200 * D2R);
    const s3 = Math.sin(f * a * 120 * D2R);
    const r1 = Math.sin(f * (1 - a) * (1 - a) * 280 * D2R);
    const q = Math.sqrt(a);
    return {
      arm: {
        position: [Math.max(-7, Math.min(999, -15.5 * s1)) * s1, s2 * 7.5 - f * a * 15, s3 * 1.75],
        rotation: [r1 * -60, r1 * 40, r1 * 20]
      },
      item: {
        position: [Math.sin(q * 75 * D2R) * 10, Math.sin(q * 65 * D2R) * 5, -Math.sin(q * 115 * D2R) * 5],
        rotation: [-Math.sin(q * 25 * D2R) * 70, -Math.sin(q * 75 * D2R) * 15, -Math.sin(q * 80 * D2R) * 35]
      }
    };
  };

  Viewer.prototype.playAttack = function () {
    this.attack.t = 0;
    this.attack.dur = 0.3;
  };

  /* Fallback motion for "use / place" when neither the pack nor vanilla has a first-person
   * animation for it. Clearly an approximation, and labelled as one in the UI. */
  Viewer.prototype.swingDelta = function () {
    const s = this.swing;
    if (s.t < 0) return null;
    const p = Math.min(1, s.t / s.dur);
    const e = Math.sin(Math.PI * p);
    if (s.kind === 'use') return { rx: -34 * e, pz: -1.2 * e, py: 0.6 * e };
    return { rx: -72 * e, pz: -2.4 * e, py: -1.4 * e };
  };

  Viewer.prototype.playSwing = function (kind) {
    this.swing.kind = kind === 'use' ? 'use' : 'attack';
    this.swing.dur = this.swing.kind === 'use' ? 0.34 : 0.28;
    this.swing.t = 0;
  };

  Viewer.prototype.buildOffArm = function () {
    if (!this.armMesh) return;
    const m = new THREE.Mesh(this.armMesh.geometry, this.armMesh.material);
    m.position.set(0, -6, 0);
    /* First person in vanilla draws no off-hand arm at all: an empty off hand shows nothing and a
     * full one shows only the item. So this mesh stays hidden; it is kept only so the rig keeps
     * its shape for anything that positions against it. */
    m.visible = false;
    this.offArmMesh = m;
    this.offBone.add(m);
  };

  /* Off hand: the pack's own off-hand item when it has one, otherwise the vanilla behaviour, which
   * for the off hand is simply the mirrored first-person hold (the game ships no off-hand hold
   * animation, only the crossbow and map ones). */
  /* Put the hand where this item's own entry says, or back to the solved default. */
  /* opts.fromPack: the item comes from the loaded pack, so the pack's own numbers decide the
   * placement. Our per-item table is never applied on top of a pack that defines its own. */
  Viewer.prototype.applyPlacement = function (identifier, opts) {
    const fromPack = !!(opts && opts.fromPack);
    const pl = fromPack ? null : PLACEMENTS[String(identifier || '').toLowerCase()];
    const base = DEFAULTS;
    this.handBase = {
      position: (pl && pl.position ? pl.position : base.handPosition).slice(),
      rotation: (pl && pl.rotation ? pl.rotation : base.handRotation).slice(),
      scale: pl && pl.scale != null ? pl.scale : (base.handScale == null ? 1 : base.handScale)
    };
    this.placementFromPack = fromPack;
    this.updateMounts();
    this.applyPose(this.pose);
  };

  Viewer.prototype.setOffItem = async function (item, pack) {
    this.offIdentifier = String((item && item.identifier) || '').toLowerCase();
    this.offPlacement = OFF_PLACEMENTS[this.offIdentifier] || null;
    while (this.offItem.children.length) this.offItem.remove(this.offItem.children[0]);
    this.offItemObj = null;
    this.offDrawn = false;
    if (!item) { if (this.offArmMesh) this.offArmMesh.visible = this.armVisible; return; }
    /* The game shows no arm while an item is held: hide the off-hand arm mesh too. */
    if (this.offArmMesh) this.offArmMesh.visible = false;
    /* Off-hand ITEM drawing is switched off until its transform is right: the mirrored assembly
     * currently draws the item sprite far too large and clipped at the frame edge. The selector and
     * the note stay, so the UI is honest instead of showing a broken shape. */
    if (OFF_HAND_ITEM_DRAW !== true) { this.offDrawn = false; return; }

    let tex = null;
    if (item.vanillaTexture && FPP.Vanilla) {
      tex = FPP.Vanilla.textureFor(String(item.vanillaTexture).replace(/^data:image\/png;base64,/, ''));
    }
    if (!tex && item.texturePath && pack) { try { tex = await pack.texture(item.texturePath); } catch (e) { tex = null; } }
    const usable = !!(tex && tex.image && tex.image.width > 2);
    const cubes = item.geometry ? (item.geometry.def.bones || []).reduce((n, b) => n + ((b.cubes || []).length), 0) : 0;

    // the seven vanilla items keep their game sprite in the off hand, exactly as in the main hand
    const vanillaRec = item.vanilla || (FPP.Vanilla && FPP.Vanilla.items.find(
      (v) => String(v.identifier).toLowerCase() === String(item.identifier || '').toLowerCase()));
    if (vanillaRec && FPP.Vanilla && cubes === 0) {
      // the pack texture may still be loading; the vanilla loader sets its own image callback, so
      // only use the pack texture when it is already decoded
      /* Use the game's own 16x16 sprite. A pack that models items in 3D ships a texture atlas
       * instead, and drawing that as a sprite shows fragments of the atlas. */
      const map = FPP.Vanilla.textureFor(vanillaRec.png);
      const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
      const built = FPP.Geometry.build(FPP.Vanilla.spriteGeo(1, 16, true), { material: mat, textureWidth: 16, textureHeight: 16 });
      this.offItem.add(built.root);
      this.offItemObj = built;
      // the sprite texture decodes asynchronously; keep the mesh, then drop it only if the image
      // never arrives, so a missing texture never shows as a blank shape
      const rootRef = built.root;
      setTimeout(() => {
        if (map && map.image) { this.offDrawn = true; return; }
        if (rootRef.parent === this.offItem) this.offItem.remove(rootRef);
      }, 700);
      return;
    }
    if (cubes > 0 && item.geometry && (usable || tex)) {
      const desc = (item.geometry.def && item.geometry.def.description) || {};
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide });
      mat.map = tex;   // assigned even before the image decodes; three re-uploads it on load
      const built = FPP.Geometry.build(item.geometry.def, {
        material: mat,
        textureWidth: desc.texture_width || (tex && tex.image && tex.image.width) || 16,
        textureHeight: desc.texture_height || (tex && tex.image && tex.image.height) || 16
      });
      this.offItem.add(built.root);
      this.offItemObj = built;
      const anims2 = (item.attachable && item.attachable.desc && item.attachable.desc.animations) || {};
      const fpName2 = anims2.wield_first_person || anims2.wield
        || (FPP.Vanilla3D && FPP.Vanilla3D.firstPersonAnimFor ? FPP.Vanilla3D.firstPersonAnimFor(item.identifier) : null);
      this.offWieldPose = fpName2 && FPP.Vanilla3D && FPP.Vanilla3D.animations
        ? FPP.Vanilla3D.animations[fpName2] : null;
      // apply it now: the render loop only re-poses when something is animating
      /* The off-hand mount carries a mirrored (negative X) scale, so the same animation would
       * come out flipped: negate its X rotation and X position to read the same way round. */
      if (this.offWieldPose) {
        const flipped = {};
        Object.keys(this.offWieldPose).forEach((b) => {
          const a = this.offWieldPose[b];
          flipped[b] = {
            position: a.position ? [-a.position[0], a.position[1], a.position[2]] : null,
            rotation: a.rotation ? [-a.rotation[0], a.rotation[1], a.rotation[2]] : null,
            scale: a.scale || null
          };
        });
        FPP.Geometry.applyPose(this.offItemObj, flipped, false);
      }
      /* A per-item off-hand placement is applied here directly: updateMounts can run before the
       * off item exists, and the mount would then keep the previous item's placement. */
      if (this.offPlacement) {
        const q = this.offPlacement, qs = q.scale == null ? 1 : q.scale;
        this.offMount.position.set(q.position[0] / 16, q.position[1] / 16, q.position[2] / 16);
        this.offMount.rotation.set(q.rotation[0] * D2R, -q.rotation[1] * D2R, -q.rotation[2] * D2R, 'ZYX');
        this.offMount.scale.set(-qs / 16, qs / 16, qs / 16);
      }
      this.offDrawn = true;
    }
  };

  Viewer.prototype.setGlintVisible = function (on) {
    this.glintVisible = !!on;
    if (this.glintLayer) this.glintLayer.root.visible = this.glintVisible;
  };

  Viewer.prototype.updateMounts = function () {
    const hp = this.handBase.position, hr = this.handBase.rotation;
    const hs = this.handBase.scale == null ? 1 : this.handBase.scale;
    this.handMount.position.set(hp[0] / 16, hp[1] / 16, hp[2] / 16);
    this.handMount.rotation.set(hr[0] * D2R, hr[1] * D2R, hr[2] * D2R, 'ZYX');
    const hmir = DEFAULTS.handMirror == null ? 1 : DEFAULTS.handMirror;
    this.handMount.scale.set((this.hand === 'left' ? -1 : 1) * hmir * hs / 16, hs / 16, hs / 16);
    /* Arm: the rig lives in the game's own model space (origin at the feet, +z forward, the right
     * arm pivot at shoulder). The camera sits at the eye, so the rig is offset by shoulder - eye and
     * scaled to blocks; the vanilla numbers are then applied untouched. x is mirrored because the
     * camera looks down +z with its own +x pointing left. */
    /* The arm is placed from the hand, not the other way round: its far end is pinned to the hand
     * position, and only its orientation comes from the vanilla rightarm pose. That keeps the arm
     * and the item one assembly - the item sits in the hand at the end of the arm. */
    /* Vanilla rightarm pose, converted into camera space: the camera looks down +z with its own
     * +x to the left, so the model is yawed 180 degrees and y/z are mirrored. The numbers stay the
     * game's own; only the frame changes. The arm's far end is pinned to the hand, so the arm and
     * the item are one assembly whatever the pose is. */
    const ar = this.armBase.rotation;
    const armEuler = new THREE.Euler(ar[0] * D2R, -ar[1] * D2R, -ar[2] * D2R, 'ZYX');
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
      .multiply(new THREE.Quaternion().setFromEuler(armEuler));
    this.armRig.quaternion.copy(q);
    this.armRig.scale.set((this.hand === 'left' ? -1 : 1) / 16, 1 / 16, 1 / 16);
    // the arm bone is 12 units long; its end sits at the hand
    const endLocal = new THREE.Vector3(0, HAND_AT_ARM_END / 16, 0).applyQuaternion(q);
    const handWorld = new THREE.Vector3(hp[0] / 16, hp[1] / 16, hp[2] / 16);
    this.armRig.position.copy(handWorld).sub(endLocal);
  };

  Viewer.prototype.setHand = function (hand) {
    this.hand = hand === 'left' ? 'left' : 'right';
    this.updateMounts();
    this.applyPose(this.pose);
  };

  Viewer.prototype.setHandBase = function (position, rotation, scale) {
    if (position) this.handBase.position = position.slice();
    if (rotation) this.handBase.rotation = rotation.slice();
    if (scale != null) this.handBase.scale = scale;
    this.updateMounts();
  };

  Viewer.prototype.setArmBase = function (position, rotation) {
    if (position) this.armBase.position = position.slice();
    if (rotation) this.armBase.rotation = rotation.slice();
    this.updateMounts();
  };

  Viewer.prototype.setFov = function (deg) {
    this.fov = deg;
    this.camera.fov = deg;
    this.camera.updateProjectionMatrix();
  };

  Viewer.prototype.setArmVisible = function (on) {
    this.armVisible = !!on;
    if (this.armMesh) this.armMesh.visible = !!on && !this.armHiddenByItem;
  };

  Viewer.prototype.setMount = function (mode) {
    this.mount = mode === 'free' ? 'free' : 'hand';
    if (this.mount === 'free') this.freeMount.add(this.itemBone);
    else this.handMount.add(this.itemBone);
    this.applyPose(this.pose);
  };

  Viewer.prototype.setBackground = function (name) {
    const el = this.container.parentElement || this.container;
    ['sky', 'dark', 'checker', 'green', 'none'].forEach((n) => el.classList.remove('bg-' + n));
    el.classList.add('bg-' + name);
  };

  Viewer.prototype.clearLayers = function () {
    this.wieldPose = null;   // the off hand's wield pose belongs to the off item, not this one
    this.wieldDeclared = null;
    this.wieldFromPack = false;
    this.armHiddenByItem = false;
    if (this.armMesh) this.armMesh.visible = this.armVisible;
    while (this.itemBone.children.length) this.itemBone.remove(this.itemBone.children[0]);
    this.attachable = null;
    this.baseLayer = null;
    this.outlineLayer = null;
  };

  /* Layers, bottom to top:
   *   1. vanilla base  - the game's own item sprite, always shown for the seven hotbar items
   *   2. pack geometry - cubes from the attachable, if it has any
   *   3. outline layer - a pack texture with no geometry (outline packs) drawn on a slightly
   *                      larger copy of the vanilla shape, which is how those packs read in game */
  Viewer.prototype.setItem = async function (item, pack) {
    this.clearLayers();
    if (item) this.applyPlacement(item.identifier, { fromPack: item.kind === 'attachable' });
    if (!item) return null;

    /* A pack that ships its own item art replaces the vanilla sprite; the vanilla art is only the
     * base when the pack has no usable texture of its own (or ships a 1x1 outline swatch). */
    let packTex = null;
    if (item.texturePath && pack) {
      try { packTex = await pack.texture(item.texturePath); } catch (e) { packTex = null; }
    }
    const packTexUsable = !!(packTex && packTex.image && packTex.image.width > 2);

    const hasCubes = !!(item.geometry && (item.geometry.def.bones || []).reduce(
      (n, b) => n + ((b.cubes || []).length) + ((b.texture_meshes || []).length), 0));
    if (item.vanilla && FPP.Vanilla && !hasCubes) {
      const tex = packTexUsable ? packTex : FPP.Vanilla.textureFor(item.vanilla.png);
      const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
      /* A single flat quad, not a one-unit-thick box: with thickness the builder emits a north and
       * a south face, both carrying the same artwork, and the two copies read as a doubled, shaky
       * item. Vanilla draws these as one plane, and the material is double sided, so the art still
       * shows from behind. */
      const built = FPP.Geometry.build(FPP.Vanilla.spriteGeo(0, 16, true), { material: mat, textureWidth: 16, textureHeight: 16 });
      this.baseLayer = built;
      this.size = { w: 16, h: 16, d: 0 };   // one flat quad, no depth
      this.itemBone.add(built.root);
      /* Enchanted glint: vanilla's own glint texture over the same sprite, additive and slightly
       * proud of the surface so it does not z-fight. The engine owns the real blend and scroll;
       * this is the simplest correct overlay of the data the pack gives us. */
      if ((item.glint || (item.vanilla && item.vanilla.glint)) && FPP.Vanilla.glintTexture) {
        const gm = new THREE.MeshBasicMaterial({
          map: FPP.Vanilla.glintTexture(), alphaMap: tex, alphaTest: 0.5,
          transparent: true, opacity: 0.5,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        });
        const gb = FPP.Geometry.build(FPP.Vanilla.spriteGeo(1.4, 16, true),
          { material: gm, textureWidth: 16, textureHeight: 16 });
        gb.root.renderOrder = 2;
        gb.root.visible = this.glintVisible !== false;
        this.glintLayer = gb;
        this.itemBone.add(gb.root);
        /* The item texture loads asynchronously, so the mask is attached once its image exists;
         * without it the glint would paint the sprite's transparent corners. */
        const maskOnce = () => {
          if (!gm.alphaMap || !gm.alphaMap.image) { setTimeout(maskOnce, 120); return; }
          gm.alphaMap = FPP.Vanilla.maskTexture(item.vanilla.png); gm.needsUpdate = true;
        };
        maskOnce();
      }
    }

    if (item.geometry) {
      const desc = (item.geometry.def && item.geometry.def.description) || {};
      const cubes = (item.geometry.def.bones || []).reduce(
        (n, b) => n + ((b.cubes || []).length) + ((b.texture_meshes || []).length), 0);
      const matName = (item.attachable && item.attachable.desc.materials
        ? (item.attachable.desc.materials.default || Object.values(item.attachable.desc.materials)[0])
        : 'entity_alphatest') || 'entity_alphatest';
      let texture = null;
      if (item.vanillaTexture && FPP.Vanilla) {
        // the game's own texture for a vanilla attachable, baked into js/vanilla3d.js
        texture = FPP.Vanilla.textureFor(String(item.vanillaTexture).replace(/^data:image\/png;base64,/, ''));
      }
      if (!texture && item.texturePath && pack) {
        try { texture = await pack.texture(item.texturePath); } catch (e) { texture = null; }
      }
      if (cubes > 0) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          alphaTest: /alpha|mask/i.test(String(matName)) ? 0.5 : 0.0
        });
        if (texture) mat.map = texture;    // assigned before the image decodes; three uploads it on load
        else mat.color.setHex(0x8a8f99);   // neutral grey, never a magenta placeholder
        const built = FPP.Geometry.build(item.geometry.def, {
          material: mat,
          textureWidth: desc.texture_width || (texture && texture.image && texture.image.width) || 16,
          textureHeight: desc.texture_height || (texture && texture.image && texture.image.height) || 16
        });
        this.attachable = built;
        this.itemBone.add(built.root);
        /* The game places a held item with the attachable's first-person wield animation, applied
         * to the model's own bones. If the attachable names one and we have its values, apply it
         * here rather than inventing an offset. */
        const anims = (item.attachable && item.attachable.desc && item.attachable.desc.animations) || {};
        const VAN = (FPP.Vanilla3D && FPP.Vanilla3D.animations) || {};
        /* What the pack itself names for the first-person hold. Packs name it differently:
         * wield / wield_first_person, or held_first_person, viewmodel, e3d_hold. */
        let declared = anims.wield_first_person || anims.wield || null;
        if (!declared) {
          const k = Object.keys(anims).find((n) => typeof anims[n] === 'string'
            && /^animation\./.test(anims[n])
            && /wield|held_first_person|first_person|viewmodel|hold/i.test(n));
          if (k) declared = anims[k];
        }
        /* the game's own hold stays the visual base when the pack's values are not readable here */
        const fallback = (FPP.Vanilla3D && FPP.Vanilla3D.firstPersonAnimFor) ? FPP.Vanilla3D.firstPersonAnimFor(item.identifier) : null;
        const fromPackPose = declared && VAN[declared] ? VAN[declared] : null;
        const fp = fromPackPose || (fallback && VAN[fallback] ? VAN[fallback] : null);
        this.wieldPose = fp || null;      // applied with every pose update, see applyPose
        this.wieldFromPack = !!fromPackPose;   // true only when the numbers we apply are the pack's own
        this.wieldDeclared = declared || null; // named by the pack, readable here or not
        this.wieldAnimation = fp ? (fromPackPose ? declared : fallback) : null;
      } else if (texture && texture.image && texture.image.width > 2 && !item.vanilla && FPP.Vanilla) {
        const mat = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.35, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        const built = FPP.Geometry.build(FPP.Vanilla.spriteGeo(0, 16), { material: mat, textureWidth: 16, textureHeight: 16 });
        built.root.scale.setScalar(1.14);
        built.root.position.z = -0.6;
        this.outlineLayer = built;
        this.itemBone.add(built.root);
      }

      if (cubes > 0) {
        const box = new THREE.Box3().setFromObject(this.attachable.root);
        const size = new THREE.Vector3();
        box.getSize(size);
        this.size = { w: size.x, h: size.y, d: size.z };
      } else {
        /* a flat sprite has no depth: reporting 1 unit made the label claim a box that is not drawn */
        this.size = { w: 16, h: 16, d: 0 };
      }
    } else {
      /* the vanilla sprite path: one flat quad, so there is no depth to report */
      this.size = { w: 16, h: 16, d: this.baseLayer ? 0 : 1 };
    }

    /* The game hides the hand while an item is held: the reference screenshot shows no arm at all.
     * The arm only shows when the hand is empty. */
    this.armHiddenByItem = true;
    if (this.armMesh) this.armMesh.visible = false;
    this.applyPose(this.pose);
    return this.attachable || this.baseLayer;
  };

  Viewer.prototype.setUserOffset = function (off) {
    this.userOffset = {
      position: (off.position || [0, 0, 0]).slice(),
      rotation: (off.rotation || [0, 0, 0]).slice(),
      scale: off.scale == null ? 1 : off.scale
    };
    this.applyPose(this.pose);
  };

  Viewer.prototype.applyPose = function (pose) {
    this.pose = pose || {};
    const mirror = this.hand === 'left';
    const handKey = mirror ? 'leftitem' : 'rightitem';
    const armKey = mirror ? 'leftarm' : 'rightarm';

    /* Arm = the vanilla first-person base (first_person.empty_hand) plus whatever the pack's
     * animation adds on rightarm/leftarm. The hand hangs off the end of the arm, so it follows. */
    const armPose = this.pose[armKey];
    const ap0 = armPose && armPose.position ? armPose.position : [0, 0, 0];
    const ar0 = armPose && armPose.rotation ? armPose.rotation : [0, 0, 0];
    this.armBone.position.set(ap0[0], ap0[1], ap0[2]);
    this.armBone.rotation.set(ar0[0] * D2R, ar0[1] * D2R, ar0[2] * D2R, 'ZYX');

    // item bone = animation on rightitem/leftitem + the user's slider offset
    const ip = this.pose[handKey];
    const ap = ip && ip.position ? ip.position : [0, 0, 0];
    const ar = ip && ip.rotation ? ip.rotation : [0, 0, 0];
    const asc = ip && ip.scale ? ip.scale : [1, 1, 1];
    const uo = this.userOffset;
    this.itemBone.position.set(ap[0] + uo.position[0], ap[1] + uo.position[1], ap[2] + uo.position[2]);
    this.itemBone.rotation.set(
      (ar[0] + uo.rotation[0]) * D2R,
      (ar[1] + uo.rotation[1]) * D2R,
      (ar[2] + uo.rotation[2]) * D2R,
      'ZYX'
    );
    const s = uo.scale == null ? 1 : uo.scale;
    this.itemBone.scale.set(asc[0] * s, asc[1] * s, asc[2] * s);

    // vanilla first-person attack: arm and item deltas from the game's own animation
    if (this.attack.t >= 0) {
      const a = Math.max(0, 1 - this.attack.t / this.attack.dur);
      const v = this.vanillaAttackPose(a);
      this.armBone.position.x += v.arm.position[0];
      this.armBone.position.y += v.arm.position[1];
      this.armBone.position.z += v.arm.position[2];
      this.armBone.rotation.x += v.arm.rotation[0] * D2R;
      this.armBone.rotation.y += v.arm.rotation[1] * D2R;
      this.armBone.rotation.z += v.arm.rotation[2] * D2R;
      this.itemBone.position.x += v.item.position[0];
      this.itemBone.position.y += v.item.position[1];
      this.itemBone.position.z += v.item.position[2];
      this.itemBone.rotation.x += v.item.rotation[0] * D2R;
      this.itemBone.rotation.y += v.item.rotation[1] * D2R;
      this.itemBone.rotation.z += v.item.rotation[2] * D2R;
    } else if (this.vanillaBob) {
      // animation.player.first_person.breathing_bob: rightitem y = sin(life_time * 45) * 0.5
      this.itemBone.position.y += Math.sin((performance.now() / 1000) * 45) * 0.5;
    }

    // off hand: the same transform mirrored to the other side of the frame
    if (this.offRig) {
      const hp2 = this.handBase.position, hr2 = this.handBase.rotation;
      const side2 = mirror ? 1 : -1;      // opposite side to the main hand
      const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
        .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
          this.armBase.rotation[0] * D2R, -this.armBase.rotation[1] * D2R, -this.armBase.rotation[2] * D2R, 'ZYX')));
      this.offRig.quaternion.copy(q2);
      this.offRig.scale.set(side2 / 16, 1 / 16, 1 / 16);
      const end2 = new THREE.Vector3(0, HAND_AT_ARM_END / 16, 0).applyQuaternion(q2);
      const off = this.offOffset || [0, 0, 0];
      const hand2 = new THREE.Vector3(-hp2[0] / 16 + off[0] / 16, hp2[1] / 16 + off[1] / 16, hp2[2] / 16 + off[2] / 16);
      this.offRig.position.copy(hand2).sub(end2);
      this.offItem.rotation.set(0, 0, 0);
      this.offItem.position.set(0, 0, 0);

      /* The item mount is the main hand's mount mirrored: same hand position, same hand rotation
       * with y and z negated, and x flipped. The item stays a flat sprite facing the eye. */
      /* The off hand carries its own calibrated transform: the same placement values as the main
       * hand, mirrored to the other side of the frame, but solved on its own so it can match the
       * game's left-hand fractions instead of inheriting the right hand's. */
      const ob = this.offPlacement || this.offBase || { position: [24.9, -16.4, 22], rotation: [0, 0, -17.4], scale: 0.58 };
      const obs = ob.scale == null ? 1 : ob.scale;
      const obp = ob.position || [19.7, -23.6, 22];
      this.offMount.position.set((obp[0] + off[0]) / 16, (obp[1] + off[1]) / 16, (obp[2] + off[2]) / 16);
      this.offMount.rotation.set(ob.rotation[0] * D2R, -ob.rotation[1] * D2R, -ob.rotation[2] * D2R, 'ZYX');
      this.offMount.scale.set(-obs / 16, obs / 16, obs / 16);
      if (this.offItemObj && this.offWieldPose) {
        const fl = {};
        Object.keys(this.offWieldPose).forEach((b) => {
          const a = this.offWieldPose[b];
          fl[b] = { position: a.position ? [-a.position[0], a.position[1], a.position[2]] : null,
                    rotation: a.rotation ? [-a.rotation[0], a.rotation[1], a.rotation[2]] : null,
                    scale: a.scale || null };
        });
        FPP.Geometry.applyPose(this.offItemObj, fl, false);
      }
    }

    if (this.attachable) {
      /* The vanilla first-person wield animation (e.g. the trident's) is the base; any animation
       * the user or the pack plays on the same bone stacks on top of it, as the game does. */
      const base = this.wieldPose || null;
      let merged = this.pose;
      if (base) {
        merged = {};
        const keys = Object.keys(base).concat(Object.keys(this.pose || {}));
        keys.forEach((k) => {
          const a = base[k] || {}, b = (this.pose || {})[k] || {};
          const add = (p, q) => {
            if (!p && !q) return null;
            const x = p || [0, 0, 0], y = q || [0, 0, 0];
            return [x[0] + y[0], x[1] + y[1], x[2] + y[2]];
          };
          merged[k] = { position: add(a.position, b.position), rotation: add(a.rotation, b.rotation),
                        scale: b.scale || a.scale || null };
        });
      }
      FPP.Geometry.applyPose(this.attachable, merged, mirror);
    }
  };

  /* The preview renders at the reference frame's aspect and is letterboxed inside whatever space
   * the layout gives it. The per-item placements are solved in fractions of that frame, so a
   * canvas of a different shape would move and resize every item: on a portrait phone the shovel
   * came out small and high. Fixed aspect makes the fractions mean the same thing everywhere. */
  const REF_ASPECT = 2392 / 1080;
  Viewer.prototype.resize = function () {
    const el = this.container;
    const cw = el.clientWidth || 1, ch = el.clientHeight || 1;
    let w = cw, h = cw / REF_ASPECT;
    if (h > ch) { h = ch; w = ch * REF_ASPECT; }
    this.renderer.setSize(Math.round(w), Math.round(h), false);
    this.camera.aspect = REF_ASPECT;
    this.camera.updateProjectionMatrix();
    const c = this.renderer.domElement;
    c.style.position = 'absolute';
    c.style.left = '50%';
    c.style.top = '50%';
    c.style.transform = 'translate(-50%, -50%)';
    c.style.display = 'block';
  };

  Viewer.prototype._loop = function () {
    this._raf = requestAnimationFrame(this._loop);
    const now = performance.now();
    const dt = this._lastT ? Math.min(0.1, (now - this._lastT) / 1000) : 0;
    this._lastT = now;
    if (this.swing.t >= 0) {
      this.swing.t += dt;
      if (this.swing.t >= this.swing.dur) { this.swing.t = -1; }
      this.updateMounts();
    }
    if (this.attack.t >= 0) {
      this.attack.t += dt;
      if (this.attack.t >= this.attack.dur) this.attack.t = -1;
      this.applyPose(this.pose);
    } else if (this.vanillaBob) {
      this.applyPose(this.pose);
    }
    this.renderer.render(this.scene, this.camera);
  };

  Viewer.prototype.screenshot = function () {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  };

  Viewer.prototype.getSize = function () { return this.size; };
  Viewer.prototype.getHandBase = function () { return { position: this.handBase.position.slice(), rotation: this.handBase.rotation.slice(), scale: this.handBase.scale }; };
  Viewer.prototype.getArmBase = function () { return { position: this.armBase.position.slice(), rotation: this.armBase.rotation.slice() }; };
  Viewer.DEFAULTS = DEFAULTS;

  FPP.Viewer = Viewer;
})();

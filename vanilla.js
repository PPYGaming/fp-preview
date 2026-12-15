/* Vanilla base layer: Bedrock's default item art, so a pack that only adds an outline
 * still renders as the real Minecraft item. Textures are the vanilla Bedrock item sprites
 * (Mojang assets, bundled at the owner's request).
 *
 * Geometry is the game's own geometry.item_sprite, copied from the vanilla resource pack
 * (1.26.60.23): a single 16x16 cube with size [16,16,0] - zero thickness, box UV [0,0].
 * Vanilla held items are flat planes, which is why they show no side faces at all. */
(function () {
  const FPP = (window.FPP = window.FPP || {});

  const ITEMS = [
 {
  "identifier": "minecraft:iron_sword",
  "texture": "textures/items/iron_sword",
  "label": "Iron Sword",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAACLSURBVDjLY2AgA7i4uPyHYbI0w4CEhMR/sjTv27ePdAOopvnGjRs00owtVEF8kCaibAYpzs7OhhtCkmZkQ6ZNmwZWDNIEYpPkZ5gBIAxyDckBhu4VkjV7mon+z/CTA2uEBSrRhoA0d6ar/9eQ4wZrAGmEGUQw9EEYZDNMMzKAGUTQzyT7F90Gcg0AAD6TuZ57IzT4AAAAAElFTkSuQmCC"
 },
 {
  "identifier": "minecraft:trident",
  "texture": "textures/items/trident",
  "label": "Trident",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAvUlEQVQ4jdXSMQqCcBTH8a/RCRyEcA2EBgm3TuDqEjR5gb9nafNPSwepC9QkTvKgDqBd4jXZUEmmEPTWx+f3eI8HvyhrraqqjsIiogAi0j+sC1tr+wcMxgDGGA3TRJ9x7zXCNNHNfqthmrxgY4wCTD6F1NcLrj9jdz4iIhoEAVmWkee5A+B0QS9e6SJaUhUlAOt59Oi1uDMgTBN1/RlVUXI7nDqHvK12by9eff84/4mdUQcDpnXTUDfNIAxwByy8puZy9gfsAAAAAElFTkSuQmCC"
 },
 {
  "identifier": "minecraft:bow",
  "texture": "textures/items/bow_standby",
  "label": "Bow",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAABqSURBVDjLY2CgJ/A0E/2PjEnW1Jmu/j/DTw6MQWwNOe7/BDXCNME0IGO8mrOzs8EasWlwcXEhrHnatGlgGl2edpphBoCcTbZmXCFLUDOy7egGEKUZlwvooxmb80nSjG4AyZoJxQDRgFzNANUaeLWnPAiFAAAAAElFTkSuQmCC"
 },
 {
  "identifier": "minecraft:crossbow",
  "texture": "textures/items/crossbow_standby",
  "label": "Crossbow",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAACHklEQVQ4jYWSwUuaYRzHP4+YQqFTEW0VKBUyO7wrdpCdPPQaBNPDrtt92m3ngYHQ/gE7bMed2thpHrYd3u5tDAqH70bTYcMim7yRUes14dlB3ndqbftef8/nw+/58hNSSqwUCgVevnrLvzLr3JXVbkwA6JUtRCTg4u7SfeLxOPl8HoBUKsX+wakNWHCtdcHirRvUWybVbkzolS2c1nB1dZVQKCR1XUfTNJFW/HJxzgt4qR2ZAESDbuotc2Aj5+j4AhsbGySTSZnL5QSAqqoye/snT998tx8en3eRPkVMTnjk/sGpsAV6ZQsAXdcBSCt+G24YJoAYHV8AFwzDACI+l2BywoOmaaiqKu8Fv/H6k0FgtPe7cuMMQGQePJLa5scBeKCDtOKXi0NwNOgGYDm7JovrLwZgKw6A/YNTokE37z+fWGvbhS1n13j37Annh9vy/HD7esGsc1fOhNz8ODZ5vHRTlBtnA3A06EaZGgO4InEMG5+Xx1GmxkQ/XG+Zf5XYgtqRifQp4ov+gWjyoVxZWbE36ZeEvSNk5gNYEgf0Lmwm1CtMVVVZLBYFwJ7RuSJJTHso7Rj2dYq04pfW8FfoDpqmXWk7EnDJsHeExLSHesuk2e7QbF8CCEe1GxObX0+otS4YPhIre0ZHJKY9orRj0Gx3CHtdZOYDANIBIH2KkD7lWrg/mfmAaLYviQbdlHYMgD+H9L9ohxGrONHXgfgNyVUEE118B2YAAAAASUVORK5CYII="
 },
 {
  "identifier": "minecraft:iron_axe",
  "texture": "textures/items/iron_axe",
  "label": "Iron Axe",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAAB5SURBVDjLY2CgB3BxcfkPwmRrhgGSDYFpPnjw4P8bN26QZgCyZhj2NBP9n+EnR5whEhISYANANoM0T5s2DUxryHET7wqQISAMshnZEJAY0YbAnA2yGeYVog0Aae5MV4c7G+Yikm0mOe4p1ozs7CFiMwiANJKtmRIAAHHlgTueu/8VAAAAAElFTkSuQmCC"
 },
 {
  "identifier": "minecraft:iron_pickaxe",
  "texture": "textures/items/iron_pickaxe",
  "label": "Iron Pickaxe",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAACCSURBVDjLY2AYtMDFxeU/OiZJMwjcuHHj/8GDB8EYxAaJe5qJ/s/wk/tPlCESEhJwDDOoM139v4Yc93+SvQSyGeYikIEkawY5G2QzzDtEGwLSjOxsmHeIMgDZZpgY0Qag24xsAEEvYLMZ2QAQwGkALpvRDSHZZpJDm2QA0ki2ZkoAAHM7haFaNxXaAAAAAElFTkSuQmCC"
 },
 {
  "identifier": "minecraft:netherite_sword",
  "texture": "textures/items/netherite_sword",
  "label": "Netherite Sword",
  "glint": true,
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAmUlEQVQ4y2NgIAN4aTr8h2GyNLdVt4GxsoDQf7I0F6QXkG4ATHOgix95mkG2gjSDaJI1x4bFgjWDaJyasYUqiA/SaKSu/t/fxg6/zTCbYIaQpBndryAapIkkzcgGgDDJmrEFGsma9RWV/ieYGIE1wrxAtCEgzcWuznANIBqECRoCiz5rS2usCmEG4TWAJKeiAzEOkf8EbcEDACzTjmxkA+/EAAAAAElFTkSuQmCC"
 },
 {
  "identifier": "minecraft:iron_shovel",
  "texture": "textures/items/iron_shovel",
  "label": "Iron Shovel",
  "png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAABiSURBVDjLY2AYUsDFxeU/CEtISPwnSzMMHDx4kDRDYJpv3LgB1gwCRBuArhlEk2QACHiaiVKmuTNd/b+GHDdlmkF8kjVn+MnBNZME0G0mWTNZNoM0Umwz2ZphAKSZIgPIAQBPLnT8ludFRQAAAABJRU5ErkJggg=="
 }
];

  // Bedrock draws sword/axe/pickaxe/shovel/bow/crossbow/trident as a flat sprite with thickness.
  function spriteGeo(thickness, size, mirror) {
    const s = size || 16;
    const t = (thickness == null ? 1 : thickness);   // 0 is a real value: vanilla items are flat
    return ({
        description: { identifier: 'geometry.vanilla.sprite', texture_width: s, texture_height: s },
        bones: [{
          name: 'root',
          pivot: [0, 0, 0],
          cubes: [{
            origin: [-s / 2, -s / 2, -t / 2],
            size: [s, s, t],
            mirror: !!mirror,
            uv: {
              north: { uv: [0, 0], uv_size: [s, s] },
              south: { uv: [0, 0], uv_size: [s, s] },
              // The four thin edges sample one texel (the sprite's empty corner) instead of a
              // stretched slice of the artwork: that slice is what shows as pixels sticking out
              // at the sides once the item is rotated. With alphaTest on, these faces vanish.
              east: { uv: [0, 0], uv_size: [0, 0] },
              west: { uv: [0, 0], uv_size: [0, 0] },
              up: { uv: [0, 0], uv_size: [0, 0] },
              down: { uv: [0, 0], uv_size: [0, 0] }
            }
          }]
        }]
      });
  }

  /* An alpha mask for the glint: three reads alphaMap from the green channel, and the item PNGs
   * carry colour in their transparent pixels, so the mask is rebuilt from the alpha channel. */
  const maskCache = {};
  function maskTexture(png) {
    if (maskCache[png]) return maskCache[png];
    const tex = new THREE.Texture();
    const img = new Image();
    img.onload = function () {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const a = d.data[i + 3];
        d.data[i] = a; d.data[i + 1] = a; d.data[i + 2] = a; d.data[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      tex.image = c;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    };
    img.src = 'data:image/png;base64,' + png;
    maskCache[png] = tex;
    return tex;
  }

  const cache = {};
  function textureFor(png) {
    if (cache[png]) return cache[png];
    const img = new Image();
    const tex = new THREE.Texture();
    img.onload = function () {
      tex.image = img;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    };
    img.src = 'data:image/png;base64,' + png;
    cache[png] = tex;
    return tex;
  }

  const byId = {};
  ITEMS.forEach(function (it) { byId[it.identifier] = it; });

  /* The glint: vanilla's own enchanted_item_glint.png, declared by every held-item attachable as
   * the texture behind the entity_alphatest_glint material. The pack data names the texture and
   * the material but not the blend or the scroll; those live in the engine, so this draws it as
   * the simplest correct overlay: the same sprite geometry, additive, no depth write. */
  const GLINT_PNG = "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAIAAABMXPacAAAABGdBTUEAALGPC/xhBQAAAZRJREFUeNrt0VtygzAQBEAbE8B35P43SPCDR6a0sctHyEfPhwqklbTQ53met2273+/ruu77fjqdzi1d110ul77vM3avvOcrWf1qqZqsZvtxHFtLHvJaNcMwTNN0bRnHMZNHy9ryfD7TwO12W5alxuSnJa9Zyml1dTbWUTkkY56rn7q9GkhqMve+OxxaxpbpIzWTsmypzh+PR/Xw/Ur1k/n0mV+Usr0lxRnTfy0l9dVVkGb6j7z/W9qrXX/fBQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/gPALwEPn8CpRswIAAAAAElFTkSuQmCC";
  const glintCache = {};
  function glintTexture() {
    if (glintCache.t) return glintCache.t;
    const tex = textureFor(GLINT_PNG);
    glintCache.t = tex;
    return tex;
  }

  FPP.Vanilla = {
    items: ITEMS,
    glintPng: GLINT_PNG,
    glintTexture: glintTexture,
    maskTexture: maskTexture,
    byId: byId,
    spriteGeo: spriteGeo,
    textureFor: textureFor,
    textureUrl: function (it) { return 'data:image/png;base64,' + it.png; }
  };
})();

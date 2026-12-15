/* Vanilla Bedrock first-person attachables, baked in from the game files so the site shows
   the real 3D vanilla item with no pack loaded. Source: Minecraft PE 1.26.60.23 arm64.apk,
   assets/assets/definitions/attachables/*.json (attachable) and the vanilla resource pack
   __brarchive models/entity.brarchive + textures/entity.brarchive (geometry and texture).
   A pack that defines its own attachable for an item replaces these. */
(function () {
  const V = {"minecraft:trident":{"attachable":{"format_version":"1.10","description":{"identifier":"minecraft:trident","materials":{"default":"entity_alphatest","enchanted":"entity_alphatest_glint"},"textures":{"default":"textures/entity/trident","enchanted":"textures/misc/enchanted_item_glint"},"geometry":{"default":"geometry.trident"},"animations":{"wield":"controller.animation.trident.wield","wield_first_person":"animation.trident.wield_first_person","wield_first_person_raise":"animation.trident.wield_first_person_raise","wield_first_person_raise_shake":"animation.trident.wield_first_person_raise_shake","wield_first_person_riptide":"animation.trident.wield_first_person_riptide","wield_third_person":"animation.trident.wield_third_person","wield_third_person_raise":"animation.trident.wield_third_person_raise"},"scripts":{"pre_animation":["variable.charge_amount = math.clamp((query.main_hand_item_max_duration - (query.main_hand_item_use_duration - query.frame_alpha + 1.0)) / 10.0, 0.0, 1.0f);"],"animate":["wield"]},"render_controllers":["controller.render.item_default"]}},"geometry":{"id":"geometry.trident","def":{"description":{"identifier":"geometry.trident","texture_width":32,"texture_height":32},"bones":[{"name":"pole","binding":"q.item_slot_to_bone_name(c.item_slot)","pivot":[0.0,24.0,0.0],"cubes":[{"origin":[-0.5,-3.0,-0.5],"size":[1.0,31.0,1.0],"inflate":0.01,"uv":[0,0]},{"origin":[-1.5,22.0,-0.5],"size":[3.0,2.0,1.0],"uv":[4,0]},{"origin":[-2.5,23.0,-0.5],"size":[1.0,4.0,1.0],"uv":[4,3]},{"origin":[1.5,23.0,-0.5],"size":[1.0,4.0,1.0],"uv":[4,3]}]}]}},"texture":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAB0klEQVRYhe1XP0gCURj/3XFDpFYgyBE4lZtEBNEqQrRGRLg0GUHgFC2tQbg1JkROLeYkDkHQcJAE4VZqwx0OlnIECqkXTb2Wnpz3z7vuQAJ/8Ph4H/fe9/t97/vu3jEAUHurk5PbAnLJQwYA4qdH5DK5j73sBb77CiiEdIaBx2DzjwKRPtrYiq6gWC2T+OkRCfHzuHmuIcTPg/X7wC9GsB3fQCJ7RkZtWKyWdc/kHwXTdSwARIOzoPa7r0CWRJQadciSqJuPCkz3MiJiBE7rENIZplgtk/uXJ+QcpJwGNpubgQWASvsD1NJ0rYYXbKvQ7qG2tghQNFpNTPl9iAZnB9YuGq0mEtkzorZ2wF093A05dmfmUAHw1VdQsR0eSK1vMrHjA1ICIEsiUr8dBQDnhWvTdWzvvQ31oGrU1i6EdIZRuh1duwZCQdM1XGRpecixsxZz1etUxCgfBdv7VKAebqEVZOYbEHAdUQMjEVbCPCfgFFxg2jdWAp5nwEiQlUjOi8JzA8+PwGkRcrL86ikBx0fA82FPCRgJshLpeQ0YCbISOfYamLTh5FswITB2ApzS7YyXgNV97S8wEmQlUncpFVwS+H+XUvrDKUuiZarswumL6Ad+6wh1TJLmewAAAABJRU5ErkJggg=="},"minecraft:shield":{"attachable":{"format_version":"1.10.0","description":{"identifier":"minecraft:shield","materials":{"default":"entity_alphatest","enchanted":"entity_alphatest_glint"},"textures":{"default":"textures/entity/shield","enchanted":"textures/misc/enchanted_item_glint"},"geometry":{"default":"geometry.shield"},"animations":{"wield":"controller.animation.shield.wield","wield_main_hand_first_person":"animation.shield.wield_main_hand_first_person","wield_off_hand_first_person":"animation.shield.wield_off_hand_first_person","wield_first_person_block":"animation.shield.wield_first_person_blocking","wield_main_hand_first_person_block":"animation.shield.wield_main_hand_first_person_blocking","wield_off_hand_first_person_block":"animation.shield.wield_off_hand_first_person_blocking","wield_third_person":"animation.shield.wield_third_person"},"scripts":{"initialize":["variable.main_hand_first_person_pos_x =  5.3;","variable.main_hand_first_person_pos_y = 26.0;","variable.main_hand_first_person_pos_z = 0.4;","variable.main_hand_first_person_rot_x = 91.0;","variable.main_hand_first_person_rot_y = 65.0;","variable.main_hand_first_person_rot_z = -43.0;","variable.off_hand_first_person_pos_x = -13.5;","variable.off_hand_first_person_pos_y = -5.8;","variable.off_hand_first_person_pos_z = 5.1;","variable.off_hand_first_person_with_bow_pos_z = -25.0;","variable.off_hand_first_person_rot_x = 1.0;","variable.off_hand_first_person_rot_y = 176.0;","variable.off_hand_first_person_rot_z = -2.5;"],"pre_animation":["variable.is_blocking_main_hand = query.blocking && !query.is_item_name_any('slot.weapon.offhand', 'minecraft:shield') && query.is_item_name_any('slot.weapon.mainhand', 'minecraft:shield');","variable.is_blocking_off_hand = query.blocking && query.is_item_name_any('slot.weapon.offhand', 'minecraft:shield');","variable.is_using_bow = (query.get_equipped_item_name == 'bow') && (query.main_hand_item_use_duration > 0.0f);"],"animate":["wield"]},"render_controllers":["controller.render.item_default"]}},"geometry":{"id":"geometry.shield","def":{"description":{"identifier":"geometry.shield","texture_width":64,"texture_height":64},"bones":[{"name":"shield","binding":"q.item_slot_to_bone_name(c.item_slot)","pivot":[1.0,15.5,3.0],"cubes":[{"origin":[0.0,25.0,0.0],"size":[2.0,6.0,6.0],"uv":[26,0]},{"origin":[-5.0,17.0,-1.0],"size":[12.0,22.0,1.0],"uv":[0,0]}]}]}},"texture":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAQPSURBVHhe7ZjJT1NRFMZPW1tt0ZZaDSAOKDhBYmKU4BQXLkx0YTRxwUp3ujPuHBZGN+LOoLgQ2OhKt8YY/wE1cYgjurB1CmAMKbVFCq2l1XN6z+O+56vFofDIvb/k5bvDYzjfPffc956r8JNLXb3wJ8RiUdGaGp0XL4jWr7S3HxatIjduXBOt6cHVebmngI2F4RANlGM4kSR99fIFqT8QIA34A1C3ZAm1Pw8OQnosTe2xdFG7r14itXLk6DHRKlLqvkpBBmDwn+51iSGAr8kUVIeCtrph72kyAQ0YfX8Hvmez4PX5SMPBACRSaaPPWr12v2MNcAslPvZ/oSCTI2PUlxXHB4ZGqI/gys+fN0f0gIJlMGiE5zlLnIgb05UJr9oFHwbi1MaAZbx1243ASoGrj1kwmzBlwLtntyGbzVEbU/7beM4w4sOLu8YcmoZ7HucROROsYGbgvaVIJZOma7pxnTx1rtDSsp5qQF90AOoXL6BUb2mqpy0RWuCnLbBiaQ3N7zncAX19b+iHPz2+bux9NGP0Wxqq5geMTOFtsXzzIXj86CFEIhEIhorFFoONx+M0hnC71HylTgdTBiC48oi8BXilrfDKW+c5UxC+BwO5efM69HRfpgvbHDBe5eYrhZuPq3JYa0I5+ARg7IKQx8rNVwpTBixr3g3PXr8XvUlwFb21k0WQTbPLDDloOROcimEArrBcBBE5wLdPbtkGxGNy4DL8O+wKnDxWbr5SeNq27Djr91dBqv8RjGYmYGNzAwwNj0Ahn4dsLg/BqrkQT43D8tpqGM8VILKiFRKJYfB6vZAcfP4z8O/gAnqYhImJPHg8blKfz0tzeC1u2AyxaBRaW7fCtu07YdOmNljdtI6KnMfthkwmQ+3fzR88eID+xv/Gdez4iUJjYxP0P7hiVH+s9pj2uHp4KuApgKcBzrftO0nvAni0xe73UgZg5UfwFPD55tAYK87hKdBx/gzd4zTc1jOaix0GzNjt9XLIT4ZOxqgBePxhEeQnQUR+wJGLIGMXpHVM/h1OxPZJ0PpPY/9tiSKIlCqAswGTAbh6a1bWiJ459RvqI8Zel7cN73WrCdz/m+0znbj5Hf53OD2If8GUAZz6GDC/ClvBFyE2bTanPkMG8CtxuHHyddiKtQhaH6G5Pththak+bs8E5iL41PwkiHAmlCqC1jHu293rRAwD8PzHIlizqPg2KINbA1955Tn81jeVIPEe/i7oROibIG+BcqnK1R9rwP/6KDrT0Gdx0VYSUw1QEW2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGXRBghVFm2AUGVR3ACAH29IK23wNRHPAAAAAElFTkSuQmCC"}};
  const byId = {};
  Object.keys(V).forEach(function (k) { byId[k.toLowerCase()] = V[k]; });
  /* Vanilla textures by the path a pack's attachable names. A pack may point at a vanilla
   * texture it does not ship (Xnova's trident names textures/entity/trident but only ships its
   * own gi_items art), so the game falls back to the vanilla art and so do we. */
  const byPath = {};
  Object.keys(V).forEach(function (k) {
    const t = (V[k].attachable && V[k].attachable.description && V[k].attachable.description.textures) || {};
    Object.keys(t).forEach(function (name) { if (name === 'default' && t[name]) byPath[String(t[name]).toLowerCase()] = V[k].texture; });
  });
  /* The vanilla first-person wield animations. A held item's first-person placement in the game is
   * an animation on the model's bones, not a static offset: the trident's attachable names
   * animation.trident.wield_first_person, chosen by controller.animation.trident.wield on
   * c.is_first_person. Values read from the vanilla pack's animations.brarchive (1.26.60.23). */
  const ANIMS = {
    'animation.trident.wield_first_person': { pole: { position: [-4.0, -10.0, -2.0], rotation: [155.0, -15.0, 15.0] } },
    'animation.trident.wield_first_person_riptide': { pole: { position: [-2.0, -7.0, -10.0], rotation: [180.0, 60.0, -36.0] } },
    'animation.trident.wield_third_person': { pole: { position: [0.0, 0.0, -12.0], rotation: [90.0, 0.0, 0.0] } }
  };
  /* Item -> the first-person wield animation the game uses for it. 1.26.60.23's attachables do not
   * name these (1.26.70.3's do), but the animations themselves are present, so the mapping is by
   * item identifier. */
  /* Disabled for now: applied as the game's bone rotation it puts the head at the hand end, which
   * does not match the game's own first-person frames. The values are kept for when we have the
   * 1.26.70.3 renderer definitions to combine them with. */
  const FP_ANIM = {};
  FPP.Vanilla3D = {
    animations: ANIMS,
    firstPersonAnimFor: function (id) { return FP_ANIM[String(id || '').toLowerCase()] || null; },
    entries: V,
    byId: byId,
    textureByPath: byPath,
    textureForPath: function (path) {
      if (!path) return null;
      const key = String(path).toLowerCase().replace(/\.png$/, '');
      return byPath[key] || null;
    },
    for: function (identifier) { return byId[String(identifier || '').toLowerCase()] || null; }
  };
})();

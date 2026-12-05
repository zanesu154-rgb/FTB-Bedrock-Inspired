// Wu Po V1.8.81 skips tagged entities on spawn and in its nearby-entity scan.
const REALM_SKIP = "ms_realm_skip";
const REALM_ASSIGNED = "ms_realm_set";

export function protectChestTitle(entity, title) {
  if (!entity.hasTag(REALM_SKIP)) entity.addTag(REALM_SKIP);
  // A realm assignment may already have been queued before the skip tag was added.
  if (entity.hasTag(REALM_ASSIGNED)) entity.removeTag(REALM_ASSIGNED);
  if (entity.nameTag !== title) entity.nameTag = title;
}

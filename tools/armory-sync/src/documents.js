"use strict";

// Profile sub-documents that answer on profile-forever. Nested collection,
// quest, encounter, and achievement paths are included because the summary
// documents are often only links. hunter-pets is 404 for every class except
// hunter. soulbinds is omitted: public notes say that route is a 404.
export const CHARACTER_DOCUMENTS = Object.freeze([
  "equipment",
  "statistics",
  "specializations",
  "professions",
  "achievements",
  "achievements/statistics",
  "titles",
  "reputations",
  "quests",
  "quests/completed",
  "collections",
  "collections/mounts",
  "collections/pets",
  "collections/toys",
  "collections/heirlooms",
  "encounters",
  "encounters/dungeons",
  "encounters/raids",
  "pvp-summary",
  "appearance",
  "status",
  "character-media",
  "hunter-pets",
]);

export function documentFileName(documentPath) {
  return `${documentPath.replaceAll("/", "-")}.json`;
}

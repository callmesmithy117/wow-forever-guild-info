/** Shared parameterized SQL. Both drivers execute these strings unchanged. */
export const SQL = {
  listPublicRaiders: `
    SELECT id, character_name, class_name, primary_role, preferred_spec,
           off_spec, spec_notes, level, time_zone
    FROM raiders
    ORDER BY character_name COLLATE NOCASE, id
  `,
  listAdminRaiders: `
    SELECT r.id, r.character_name, r.class_name, r.primary_role, r.preferred_spec,
           r.off_spec, r.spec_notes, r.level, r.time_zone, r.notes, r.owner_discord_id,
           r.created_at, r.updated_at,
           u.username AS owner_username, u.global_name AS owner_global_name
    FROM raiders r
    JOIN users u ON u.discord_id = r.owner_discord_id
    ORDER BY r.character_name COLLATE NOCASE, r.id
  `,
  listRaidersByOwner: `
    SELECT id, character_name, class_name, primary_role, preferred_spec,
           off_spec, spec_notes, level, time_zone, notes, owner_discord_id,
           created_at, updated_at
    FROM raiders
    WHERE owner_discord_id = ?
    ORDER BY character_name COLLATE NOCASE, id
  `,
  getRaider: `
    SELECT id, character_name, class_name, primary_role, preferred_spec,
           off_spec, spec_notes, level, time_zone, notes, owner_discord_id,
           created_at, updated_at
    FROM raiders
    WHERE id = ?
  `,
  findRaiderByName: `
    SELECT id, owner_discord_id
    FROM raiders
    WHERE character_name = ?
  `,
  raiderExists: `SELECT id FROM raiders WHERE id = ?`,
  insertRaider: `
    INSERT INTO raiders (
      owner_discord_id, character_name, class_name, primary_role, preferred_spec,
      off_spec, spec_notes, level, time_zone, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `,
  updateRaider: `
    UPDATE raiders SET
      character_name = ?,
      class_name = ?,
      primary_role = ?,
      preferred_spec = ?,
      off_spec = ?,
      spec_notes = ?,
      level = ?,
      time_zone = ?,
      notes = ?,
      updated_at = ?
    WHERE id = ?
  `,
  deleteRaider: `DELETE FROM raiders WHERE id = ?`,
  deleteAvailability: `DELETE FROM raider_availability WHERE raider_id = ?`,
  insertAvailability: `
    INSERT INTO raider_availability (raider_id, day_of_week, status, start_min, end_min)
    VALUES (?, ?, ?, ?, ?)
  `,
  listAllAvailability: `
    SELECT raider_id, day_of_week, status, start_min, end_min
    FROM raider_availability
    ORDER BY raider_id, day_of_week
  `,
  listAvailabilityForRaider: `
    SELECT raider_id, day_of_week, status, start_min, end_min
    FROM raider_availability
    WHERE raider_id = ?
    ORDER BY day_of_week
  `,
  upsertUser: `
    INSERT INTO users (discord_id, username, global_name, avatar, is_officer, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(discord_id) DO UPDATE SET
      username = excluded.username,
      global_name = excluded.global_name,
      avatar = excluded.avatar,
      is_officer = CASE WHEN ? = 1 THEN excluded.is_officer ELSE users.is_officer END,
      updated_at = excluded.updated_at
    RETURNING discord_id, username, global_name, avatar, is_officer, created_at, updated_at
  `,
  getUser: `
    SELECT discord_id, username, global_name, avatar, is_officer, created_at, updated_at
    FROM users
    WHERE discord_id = ?
  `,
  getSetting: `SELECT value FROM guild_settings WHERE key = ?`,
  setSetting: `
    INSERT INTO guild_settings (key, value, updated_by, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `,
} as const;

export function splitSqlScript(script: string): string[] {
  const withoutComments = script
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  return withoutComments
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

import { ConflictError, NotFoundError } from "../core/errors.js";
import type { RaiderInput } from "../core/validate.js";
import type { Executor, SqlValue } from "./executor.js";
import { SQL, splitSqlScript } from "./sql.js";
import type {
  AdminRaider,
  OwnedRaider,
  PublicRaider,
  RosterRepository,
  UserRecord,
  UserUpsert,
} from "./types.js";

interface AvailabilityRow {
  raider_id: number | bigint;
  day_of_week: number | bigint;
  status: string;
  start_min: number | bigint | null;
  end_min: number | bigint | null;
}

interface PublicRow {
  id: number | bigint;
  character_name: string;
  class_name: string;
  primary_role: string;
  preferred_spec: string;
  off_spec: string | null;
  spec_notes: string | null;
  level: number | bigint;
  time_zone: string;
}

interface OwnedRow extends PublicRow {
  notes: string | null;
  owner_discord_id: string;
  created_at: string;
  updated_at: string;
}

interface AdminRow extends OwnedRow {
  owner_username: string;
  owner_global_name: string | null;
}

interface UserRow {
  discord_id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  is_officer: number | bigint | boolean;
  created_at: string;
  updated_at: string;
}

function asNumber(value: number | bigint | null | undefined): number | null {
  if (value == null) return null;
  return Number(value);
}

function asBool(value: number | bigint | boolean): boolean {
  return value === true || value === 1 || value === 1n;
}

function textOrNull(value: string | null | undefined): string | null {
  return value == null ? null : value;
}

function mapAvailability(rows: AvailabilityRow[]) {
  return rows.map((row) => ({
    day_of_week: Number(row.day_of_week),
    status: row.status as PublicRaider["availability"][number]["status"],
    start_min: asNumber(row.start_min),
    end_min: asNumber(row.end_min),
  }));
}

function mapPublic(row: PublicRow, availability: PublicRaider["availability"]): PublicRaider {
  return {
    id: Number(row.id),
    character_name: row.character_name,
    class_name: row.class_name,
    primary_role: row.primary_role,
    preferred_spec: row.preferred_spec,
    off_spec: textOrNull(row.off_spec),
    spec_notes: textOrNull(row.spec_notes),
    level: Number(row.level),
    time_zone: row.time_zone,
    availability,
  };
}

function mapOwned(row: OwnedRow, availability: PublicRaider["availability"]): OwnedRaider {
  return {
    ...mapPublic(row, availability),
    owner_discord_id: row.owner_discord_id,
    notes: textOrNull(row.notes),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapAdmin(row: AdminRow, availability: PublicRaider["availability"]): AdminRaider {
  return {
    ...mapOwned(row, availability),
    owner_username: row.owner_username,
    owner_global_name: textOrNull(row.owner_global_name),
  };
}

function mapUser(row: UserRow): UserRecord {
  return {
    discord_id: row.discord_id,
    username: row.username,
    global_name: textOrNull(row.global_name),
    avatar: textOrNull(row.avatar),
    is_officer: asBool(row.is_officer),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function isCharacterConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const maybe = error as { message?: string; cause?: unknown };
  if (typeof maybe.message === "string" && /UNIQUE constraint failed: raiders\.character_name/i.test(maybe.message)) return true;
  return isCharacterConflict(maybe.cause);
}

function stamp(now?: Date): string {
  return (now ?? new Date()).toISOString();
}

function raiderParams(input: RaiderInput, updatedAt: string): SqlValue[] {
  return [
    input.character_name,
    input.class_name,
    input.primary_role,
    input.preferred_spec,
    input.off_spec,
    input.spec_notes,
    input.level,
    input.time_zone,
    input.notes,
    updatedAt,
  ];
}

export function createRosterRepository(db: Executor): RosterRepository {
  async function availabilityFor(ids: number[]): Promise<Map<number, PublicRaider["availability"]>> {
    const rows = await db.all<AvailabilityRow>(SQL.listAllAvailability);
    const grouped = new Map<number, PublicRaider["availability"]>();
    for (const id of ids) grouped.set(id, []);
    for (const row of rows) {
      const id = Number(row.raider_id);
      if (!grouped.has(id)) continue;
      grouped.get(id)?.push(...mapAvailability([row]));
    }
    return grouped;
  }

  async function writeAvailability(tx: Executor, raiderId: number, input: RaiderInput): Promise<void> {
    await tx.run(SQL.deleteAvailability, [raiderId]);
    for (const day of input.availability) {
      await tx.run(SQL.insertAvailability, [raiderId, day.day_of_week, day.status, day.start_min, day.end_min]);
    }
  }

  async function loadOwned(tx: Executor, id: number): Promise<OwnedRaider> {
    const row = await tx.get<OwnedRow>(SQL.getRaider, [id]);
    if (!row) throw new NotFoundError("Raider not found");
    const availability = mapAvailability(await tx.all<AvailabilityRow>(SQL.listAvailabilityForRaider, [id]));
    return mapOwned(row, availability);
  }

  return {
    async migrate(script: string): Promise<void> {
      for (const statement of splitSqlScript(script)) {
        await db.exec(statement);
      }
    },

    async upsertUser(user: UserUpsert, now?: Date): Promise<UserRecord> {
      const at = stamp(now);
      const officer = user.is_officer ? 1 : 0;
      const overwrite = user.is_officer == null ? 0 : 1;
      const row = await db.get<UserRow>(SQL.upsertUser, [
        user.discord_id,
        user.username,
        user.global_name,
        user.avatar,
        officer,
        at,
        at,
        overwrite,
      ]);
      if (!row) throw new Error("User upsert did not return a row");
      return mapUser(row);
    },

    async getUser(discordId: string): Promise<UserRecord | null> {
      const row = await db.get<UserRow>(SQL.getUser, [discordId]);
      return row ? mapUser(row) : null;
    },

    async listPublicRaiders(): Promise<PublicRaider[]> {
      const rows = await db.all<PublicRow>(SQL.listPublicRaiders);
      const grouped = await availabilityFor(rows.map((row) => Number(row.id)));
      return rows.map((row) => mapPublic(row, grouped.get(Number(row.id)) ?? []));
    },

    async listAdminRaiders(): Promise<AdminRaider[]> {
      const rows = await db.all<AdminRow>(SQL.listAdminRaiders);
      const grouped = await availabilityFor(rows.map((row) => Number(row.id)));
      return rows.map((row) => mapAdmin(row, grouped.get(Number(row.id)) ?? []));
    },

    async listRaidersByOwner(discordId: string): Promise<OwnedRaider[]> {
      const rows = await db.all<OwnedRow>(SQL.listRaidersByOwner, [discordId]);
      const grouped = await availabilityFor(rows.map((row) => Number(row.id)));
      return rows.map((row) => mapOwned(row, grouped.get(Number(row.id)) ?? []));
    },

    async getRaider(id: number): Promise<OwnedRaider | null> {
      const row = await db.get<OwnedRow>(SQL.getRaider, [id]);
      if (!row) return null;
      const availability = mapAvailability(await db.all<AvailabilityRow>(SQL.listAvailabilityForRaider, [id]));
      return mapOwned(row, availability);
    },

    async findRaiderByName(characterName: string): Promise<{ id: number; owner_discord_id: string } | null> {
      const row = await db.get<{ id: number | bigint; owner_discord_id: string }>(SQL.findRaiderByName, [characterName]);
      if (!row) return null;
      return { id: Number(row.id), owner_discord_id: row.owner_discord_id };
    },

    async createRaider(ownerDiscordId: string, input: RaiderInput, now?: Date): Promise<OwnedRaider> {
      const at = stamp(now);
      try {
        return await db.transaction(async (tx) => {
          const inserted = await tx.get<{ id: number | bigint }>(SQL.insertRaider, [
            ownerDiscordId,
            input.character_name,
            input.class_name,
            input.primary_role,
            input.preferred_spec,
            input.off_spec,
            input.spec_notes,
            input.level,
            input.time_zone,
            input.notes,
            at,
            at,
          ]);
          if (!inserted) throw new Error("Insert did not return an id");
          const id = Number(inserted.id);
          await writeAvailability(tx, id, input);
          return loadOwned(tx, id);
        });
      } catch (error) {
        if (isCharacterConflict(error)) throw new ConflictError("A raider with that character name already exists.");
        throw error;
      }
    },

    async updateRaider(id: number, input: RaiderInput, now?: Date): Promise<OwnedRaider> {
      const existing = await db.get<{ id: number | bigint }>(SQL.raiderExists, [id]);
      if (!existing) throw new NotFoundError("Raider not found");
      const at = stamp(now);
      try {
        return await db.transaction(async (tx) => {
          await tx.run(SQL.updateRaider, [...raiderParams(input, at), id]);
          await writeAvailability(tx, id, input);
          return loadOwned(tx, id);
        });
      } catch (error) {
        if (isCharacterConflict(error)) throw new ConflictError("A raider with that character name already exists.");
        throw error;
      }
    },

    async deleteRaider(id: number): Promise<void> {
      const existing = await db.get<{ id: number | bigint }>(SQL.raiderExists, [id]);
      if (!existing) throw new NotFoundError("Raider not found");
      await db.run(SQL.deleteRaider, [id]);
    },

    async getSetting(key: string): Promise<string | null> {
      const row = await db.get<{ value: string }>(SQL.getSetting, [key]);
      return row ? row.value : null;
    },

    async setSetting(key: string, value: string, updatedBy: string | null, now?: Date): Promise<void> {
      await db.run(SQL.setSetting, [key, value, updatedBy, stamp(now)]);
    },
  };
}

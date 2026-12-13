import type { AvailabilityInput } from "../core/validate.js";

export interface UserRecord {
  discord_id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  is_officer: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserUpsert {
  discord_id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  /** Null keeps the stored flag (and defaults new users to false). */
  is_officer: boolean | null;
}

export interface PublicRaider {
  id: number;
  character_name: string;
  class_name: string;
  primary_role: string;
  preferred_spec: string;
  off_spec: string | null;
  spec_notes: string | null;
  level: number;
  time_zone: string;
  availability: AvailabilityInput[];
}

export interface OwnedRaider extends PublicRaider {
  owner_discord_id: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminRaider extends OwnedRaider {
  owner_username: string;
  owner_global_name: string | null;
}

export interface RosterRepository {
  migrate(script: string): Promise<void>;
  upsertUser(user: UserUpsert, now?: Date): Promise<UserRecord>;
  getUser(discordId: string): Promise<UserRecord | null>;
  listPublicRaiders(): Promise<PublicRaider[]>;
  listAdminRaiders(): Promise<AdminRaider[]>;
  listRaidersByOwner(discordId: string): Promise<OwnedRaider[]>;
  getRaider(id: number): Promise<OwnedRaider | null>;
  findRaiderByName(characterName: string): Promise<{ id: number; owner_discord_id: string } | null>;
  createRaider(ownerDiscordId: string, input: import("../core/validate.js").RaiderInput, now?: Date): Promise<OwnedRaider>;
  updateRaider(id: number, input: import("../core/validate.js").RaiderInput, now?: Date): Promise<OwnedRaider>;
  deleteRaider(id: number): Promise<void>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string, updatedBy: string | null, now?: Date): Promise<void>;
}

import { ConflictError, NotFoundError } from "./errors";
import type { SonderRepository } from "./repository";
import type { CreatorProfile } from "./types";

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class MemoryRepository implements SonderRepository {
  private readonly profiles = new Map<string, CreatorProfile>();

  async getProfile(creatorId: string): Promise<CreatorProfile | null> {
    const profile = this.profiles.get(creatorId);
    return profile ? clone(profile) : null;
  }

  async createProfile(profile: CreatorProfile): Promise<CreatorProfile> {
    if (this.profiles.has(profile.id)) {
      throw new ConflictError("A profile already exists for this Creator.");
    }
    this.profiles.set(profile.id, clone(profile));
    return clone(profile);
  }

  async updateProfile(profile: CreatorProfile): Promise<CreatorProfile> {
    if (!this.profiles.has(profile.id)) {
      throw new NotFoundError("Profile not found.");
    }
    this.profiles.set(profile.id, clone(profile));
    return clone(profile);
  }

  async listProfiles(): Promise<CreatorProfile[]> {
    return [...this.profiles.values()]
      .map(clone)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  clear(): void {
    this.profiles.clear();
  }
}

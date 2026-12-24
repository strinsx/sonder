import { ConflictError, NotFoundError } from "./errors";
import type {
  ListContentDirectionsOptions,
  SonderRepository,
} from "./repository";
import type { ContentDirection, CreatorProfile } from "./types";

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class MemoryRepository implements SonderRepository {
  private readonly profiles = new Map<string, CreatorProfile>();
  private readonly contentDirections = new Map<string, ContentDirection>();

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

  async listContentDirections(
    creatorId: string,
    options: ListContentDirectionsOptions = {},
  ): Promise<ContentDirection[]> {
    return [...this.contentDirections.values()]
      .filter(
        (direction) =>
          direction.creatorId === creatorId &&
          (options.status === undefined || direction.status === options.status),
      )
      .map(clone);
  }

  async insertContentDirection(
    direction: ContentDirection,
  ): Promise<ContentDirection> {
    if (this.contentDirections.has(direction.id)) {
      throw new ConflictError("A Content Direction with this id already exists.");
    }
    this.contentDirections.set(direction.id, clone(direction));
    return clone(direction);
  }

  async updateContentDirection(
    direction: ContentDirection,
  ): Promise<ContentDirection> {
    const existing = this.contentDirections.get(direction.id);
    if (!existing || existing.creatorId !== direction.creatorId) {
      throw new NotFoundError("Content Direction not found.");
    }
    this.contentDirections.set(direction.id, clone(direction));
    return clone(direction);
  }

  async retireContentDirection(
    creatorId: string,
    directionId: string,
    retiredAt: string,
  ): Promise<ContentDirection> {
    const existing = this.contentDirections.get(directionId);
    if (!existing || existing.creatorId !== creatorId) {
      throw new NotFoundError("Content Direction not found.");
    }
    const retired: ContentDirection = {
      ...existing,
      status: "retired",
      retiredAt,
      updatedAt: retiredAt,
    };
    this.contentDirections.set(directionId, clone(retired));
    return clone(retired);
  }

  clear(): void {
    this.profiles.clear();
    this.contentDirections.clear();
  }
}

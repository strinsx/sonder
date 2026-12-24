import type { CreatorProfile } from "./types";

/**
 * Persistence boundary for Sonder. Profile methods cover auth/onboarding
 * gating; later tickets extend this interface with the remaining domain
 * collections (Content Directions, Decks, Commitments, Journal, push).
 */
export interface SonderRepository {
  getProfile(creatorId: string): Promise<CreatorProfile | null>;
  createProfile(profile: CreatorProfile): Promise<CreatorProfile>;
  updateProfile(profile: CreatorProfile): Promise<CreatorProfile>;
  listProfiles(): Promise<CreatorProfile[]>;
}

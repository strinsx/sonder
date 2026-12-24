import type {
  ContentDirection,
  ContentDirectionStatus,
  CreatorProfile,
} from "./types";

export type ListContentDirectionsOptions = {
  status?: ContentDirectionStatus;
};

/**
 * Persistence boundary for Sonder. Later tickets extend this interface with the
 * remaining domain collections (Decks, Commitments, Journal, push).
 */
export interface SonderRepository {
  getProfile(creatorId: string): Promise<CreatorProfile | null>;
  createProfile(profile: CreatorProfile): Promise<CreatorProfile>;
  updateProfile(profile: CreatorProfile): Promise<CreatorProfile>;
  listProfiles(): Promise<CreatorProfile[]>;

  listContentDirections(
    creatorId: string,
    options?: ListContentDirectionsOptions,
  ): Promise<ContentDirection[]>;
  insertContentDirection(
    direction: ContentDirection,
  ): Promise<ContentDirection>;
  updateContentDirection(
    direction: ContentDirection,
  ): Promise<ContentDirection>;
  retireContentDirection(
    creatorId: string,
    directionId: string,
    retiredAt: string,
  ): Promise<ContentDirection>;
}

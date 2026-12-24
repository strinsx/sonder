import type {
  Commitment,
  ContentDirection,
  ContentDirectionStatus,
  CreatorProfile,
  DayOutcome,
  Deck,
  IdeaCard,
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

  getDeckForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Deck | null>;
  getDeck(creatorId: string, deckId: string): Promise<Deck | null>;
  updateDeckLastViewedIndex(
    creatorId: string,
    deckId: string,
    lastViewedIndex: number,
  ): Promise<Deck>;
  listIdeaCards(creatorId: string, deckId: string): Promise<IdeaCard[]>;
  /**
   * Persists a Deck and all of its Content Ideas atomically. If any card
   * cannot be persisted, no partial Deck is left behind.
   */
  insertDeckWithCards(deck: Deck, cards: IdeaCard[]): Promise<void>;
  /**
   * Replaces an expired Deck for the same Creator and Local Day with a fresh
   * Deck and cards, leaving no trace of the previous Deck.
   */
  replaceDeckWithCards(
    previousDeckId: string,
    deck: Deck,
    cards: IdeaCard[],
  ): Promise<void>;

  getCommitmentForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Commitment | null>;
  getDayOutcomeForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<DayOutcome | null>;
}

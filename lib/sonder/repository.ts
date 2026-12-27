import type {
  Commitment,
  CommitmentReminder,
  CommitmentReminderStatus,
  CommitmentStatus,
  ContentDirection,
  ContentDirectionStatus,
  CreatorProfile,
  DayOutcome,
  Deck,
  IdeaCard,
  IdeaCardState,
  PushReminderKind,
  PushSubscription,
  RejectionEvent,
} from "./types";

export type ListContentDirectionsOptions = {
  status?: ContentDirectionStatus;
};

export type ListRejectionEventsOptions = {
  commitmentId?: string;
  localDay?: string;
  fromLocalDay?: string;
  toLocalDay?: string;
};

export type ListIdeaCardsForCreatorOptions = {
  states?: IdeaCardState[];
};

export type ListCommitmentsOptions = {
  status?: CommitmentStatus;
  fromLocalDay?: string;
  toLocalDay?: string;
};

export type ListDayOutcomesOptions = {
  fromLocalDay?: string;
  toLocalDay?: string;
};

export type ListCommitmentRemindersOptions = {
  commitmentId?: string;
  status?: CommitmentReminderStatus;
  kind?: PushReminderKind;
};

export type CommitmentCondition = {
  status?: CommitmentStatus;
  ideaCardId?: string;
  resolvedAt?: string | null;
  threeHourReminderSentAtIsNull?: boolean;
};

export type CommitmentPatch = Partial<
  Pick<
    Commitment,
    | "ideaCardId"
    | "ideaSnapshot"
    | "status"
    | "resolvedAt"
    | "publishNoteOrLink"
    | "threeHourReminderSentAt"
    | "updatedAt"
  >
>;

export type IdeaCardCondition = {
  state?: IdeaCardState;
  updatedAt?: string;
};

export type CommitmentReminderPatch = Partial<
  Pick<
    CommitmentReminder,
    "dueAt" | "status" | "sentAt" | "cancelledAt" | "updatedAt"
  >
>;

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
  /** Removes a never-committed Content Direction during refresh rollback. */
  deleteContentDirection(
    creatorId: string,
    directionId: string,
  ): Promise<void>;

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
  /** Lists a Creator's Content Ideas across every Deck, optionally by state. */
  listIdeaCardsForCreator(
    creatorId: string,
    options?: ListIdeaCardsForCreatorOptions,
  ): Promise<IdeaCard[]>;
  insertIdeaCard(card: IdeaCard): Promise<IdeaCard>;
  updateIdeaCard(card: IdeaCard): Promise<IdeaCard>;
  /**
   * Updates a Content Idea only when its persisted state still matches the
   * caller's expected state/timestamp. Returns null when another request won.
   */
  updateIdeaCardConditional(
    card: IdeaCard,
    expected: IdeaCardCondition,
  ): Promise<IdeaCard | null>;
  deleteIdeaCard(creatorId: string, cardId: string): Promise<void>;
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

  getCommitment(creatorId: string, commitmentId: string): Promise<Commitment | null>;
  getCommitmentForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Commitment | null>;
  listCommitments(
    creatorId: string,
    options?: ListCommitmentsOptions,
  ): Promise<Commitment[]>;
  insertCommitment(commitment: Commitment): Promise<Commitment>;
  updateCommitment(commitment: Commitment): Promise<Commitment>;
  /**
   * Applies only the supplied Commitment fields when the persisted row still
   * matches every condition. Returns null when the condition no longer holds.
   */
  updateCommitmentConditional(
    creatorId: string,
    commitmentId: string,
    condition: CommitmentCondition,
    patch: CommitmentPatch,
  ): Promise<Commitment | null>;
  getDayOutcomeForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<DayOutcome | null>;
  listDayOutcomes(
    creatorId: string,
    options?: ListDayOutcomesOptions,
  ): Promise<DayOutcome[]>;
  insertDayOutcome(outcome: DayOutcome): Promise<DayOutcome>;
  upsertDayOutcome(outcome: DayOutcome): Promise<DayOutcome>;

  insertRejectionEvent(event: RejectionEvent): Promise<RejectionEvent>;
  listRejectionEvents(
    creatorId: string,
    options?: ListRejectionEventsOptions,
  ): Promise<RejectionEvent[]>;

  listPushSubscriptions(creatorId: string): Promise<PushSubscription[]>;
  upsertPushSubscription(
    subscription: PushSubscription,
  ): Promise<PushSubscription>;
  deletePushSubscription(
    creatorId: string,
    endpoint: string,
  ): Promise<boolean>;

  listCommitmentReminders(
    creatorId: string,
    options?: ListCommitmentRemindersOptions,
  ): Promise<CommitmentReminder[]>;
  upsertCommitmentReminder(
    reminder: CommitmentReminder,
  ): Promise<CommitmentReminder>;
  updateCommitmentReminder(
    reminder: CommitmentReminder,
  ): Promise<CommitmentReminder>;
  /**
   * Applies only the supplied reminder fields when its status is one of the
   * expected statuses. Returns null when another worker owns the transition.
   */
  updateCommitmentReminderConditional(
    creatorId: string,
    reminderId: string,
    expectedStatuses: CommitmentReminderStatus[],
    patch: CommitmentReminderPatch,
  ): Promise<CommitmentReminder | null>;
}

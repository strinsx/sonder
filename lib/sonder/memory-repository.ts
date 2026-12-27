import { ConflictError, NotFoundError } from "./errors";
import type {
  CommitmentCondition,
  CommitmentPatch,
  CommitmentReminderPatch,
  IdeaCardCondition,
  ListCommitmentRemindersOptions,
  ListCommitmentsOptions,
  ListContentDirectionsOptions,
  ListDayOutcomesOptions,
  ListIdeaCardsForCreatorOptions,
  ListRejectionEventsOptions,
  SonderRepository,
} from "./repository";
import type {
  Commitment,
  CommitmentReminder,
  CommitmentReminderStatus,
  ContentDirection,
  CreatorProfile,
  DayOutcome,
  Deck,
  IdeaCard,
  PushSubscription,
  RejectionEvent,
} from "./types";

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class MemoryRepository implements SonderRepository {
  private readonly profiles = new Map<string, CreatorProfile>();
  private readonly contentDirections = new Map<string, ContentDirection>();
  private readonly decks = new Map<string, Deck>();
  private readonly ideaCards = new Map<string, IdeaCard>();
  private readonly commitments = new Map<string, Commitment>();
  private readonly dayOutcomes = new Map<string, DayOutcome>();
  private readonly rejectionEvents = new Map<string, RejectionEvent>();
  private readonly pushSubscriptions = new Map<string, PushSubscription>();
  private readonly commitmentReminders = new Map<string, CommitmentReminder>();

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

  async deleteContentDirection(
    creatorId: string,
    directionId: string,
  ): Promise<void> {
    const existing = this.contentDirections.get(directionId);
    if (!existing || existing.creatorId !== creatorId) {
      throw new NotFoundError("Content Direction not found.");
    }
    this.contentDirections.delete(directionId);
  }

  async getDeckForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Deck | null> {
    for (const deck of this.decks.values()) {
      if (deck.creatorId === creatorId && deck.localDay === localDay) {
        return clone(deck);
      }
    }
    return null;
  }

  async getDeck(creatorId: string, deckId: string): Promise<Deck | null> {
    const deck = this.decks.get(deckId);
    if (!deck || deck.creatorId !== creatorId) return null;
    return clone(deck);
  }

  async updateDeckLastViewedIndex(
    creatorId: string,
    deckId: string,
    lastViewedIndex: number,
  ): Promise<Deck> {
    const deck = this.decks.get(deckId);
    if (!deck || deck.creatorId !== creatorId) {
      throw new NotFoundError("Deck not found.");
    }
    const updated: Deck = { ...deck, lastViewedIndex };
    this.decks.set(deckId, clone(updated));
    return clone(updated);
  }

  async listIdeaCards(
    creatorId: string,
    deckId: string,
  ): Promise<IdeaCard[]> {
    return [...this.ideaCards.values()]
      .filter(
        (card) => card.creatorId === creatorId && card.deckId === deckId,
      )
      .sort((a, b) => a.position - b.position)
      .map(clone);
  }

  async listIdeaCardsForCreator(
    creatorId: string,
    options: ListIdeaCardsForCreatorOptions = {},
  ): Promise<IdeaCard[]> {
    const states = options.states ? new Set(options.states) : null;
    return [...this.ideaCards.values()]
      .filter(
        (card) =>
          card.creatorId === creatorId &&
          (states === null || states.has(card.state)),
      )
      .sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) ||
          a.deckId.localeCompare(b.deckId) ||
          a.position - b.position ||
          a.id.localeCompare(b.id),
      )
      .map(clone);
  }

  async insertIdeaCard(card: IdeaCard): Promise<IdeaCard> {
    const deck = this.decks.get(card.deckId);
    if (!deck || deck.creatorId !== card.creatorId) {
      throw new NotFoundError("Deck not found.");
    }
    if (this.ideaCards.has(card.id)) {
      throw new ConflictError(
        "Content Ideas must have unique ids within a Deck.",
      );
    }
    for (const other of this.ideaCards.values()) {
      if (other.deckId === card.deckId && other.position === card.position) {
        throw new ConflictError(
          "Content Ideas must have unique positions within a Deck.",
        );
      }
    }
    this.ideaCards.set(card.id, clone(card));
    return clone(card);
  }

  async updateIdeaCard(card: IdeaCard): Promise<IdeaCard> {
    const existing = this.ideaCards.get(card.id);
    if (!existing || existing.creatorId !== card.creatorId) {
      throw new NotFoundError("Content Idea not found.");
    }
    for (const other of this.ideaCards.values()) {
      if (
        other.id !== card.id &&
        other.deckId === card.deckId &&
        other.position === card.position
      ) {
        throw new ConflictError(
          "Content Ideas must have unique positions within a Deck.",
        );
      }
    }
    this.ideaCards.set(card.id, clone(card));
    return clone(card);
  }

  async updateIdeaCardConditional(
    card: IdeaCard,
    expected: IdeaCardCondition,
  ): Promise<IdeaCard | null> {
    const existing = this.ideaCards.get(card.id);
    if (!existing || existing.creatorId !== card.creatorId) {
      return null;
    }
    if (
      expected.state !== undefined &&
      existing.state !== expected.state
    ) {
      return null;
    }
    if (
      expected.updatedAt !== undefined &&
      existing.updatedAt !== expected.updatedAt
    ) {
      return null;
    }
    for (const other of this.ideaCards.values()) {
      if (
        other.id !== card.id &&
        other.deckId === card.deckId &&
        other.position === card.position
      ) {
        throw new ConflictError(
          "Content Ideas must have unique positions within a Deck.",
        );
      }
    }
    // Mutate synchronously before returning so concurrent callers cannot both
    // pass the condition.
    this.ideaCards.set(card.id, clone(card));
    return clone(card);
  }

  async deleteIdeaCard(creatorId: string, cardId: string): Promise<void> {
    const existing = this.ideaCards.get(cardId);
    if (!existing || existing.creatorId !== creatorId) {
      throw new NotFoundError("Content Idea not found.");
    }
    this.ideaCards.delete(cardId);
  }

  async insertDeckWithCards(deck: Deck, cards: IdeaCard[]): Promise<void> {
    this.validateDeckWithCards(deck, cards);

    // Validate everything before mutating so the in-memory write is atomic.
    this.decks.set(deck.id, clone(deck));
    for (const card of cards) {
      this.ideaCards.set(card.id, clone(card));
    }
  }

  async replaceDeckWithCards(
    previousDeckId: string,
    deck: Deck,
    cards: IdeaCard[],
  ): Promise<void> {
    const previous = this.decks.get(previousDeckId);
    if (!previous || previous.creatorId !== deck.creatorId) {
      throw new NotFoundError("Deck not found.");
    }
    this.validateDeckWithCards(deck, cards, previousDeckId);
    for (const commitment of this.commitments.values()) {
      if (commitment.deckId === previousDeckId) {
        throw new ConflictError(
          "A Deck with a Commitment cannot be replaced.",
        );
      }
    }

    // Validate everything before mutating so the in-memory write is atomic.
    this.decks.delete(previousDeckId);
    for (const [cardId, card] of this.ideaCards) {
      if (card.deckId === previousDeckId) {
        this.ideaCards.delete(cardId);
      }
    }
    this.decks.set(deck.id, clone(deck));
    for (const card of cards) {
      this.ideaCards.set(card.id, clone(card));
    }
  }

  private validateDeckWithCards(
    deck: Deck,
    cards: IdeaCard[],
    ignoredDeckId?: string,
  ): void {
    if (this.decks.has(deck.id) && deck.id !== ignoredDeckId) {
      throw new ConflictError("A Deck with this id already exists.");
    }
    for (const existing of this.decks.values()) {
      if (
        existing.id !== ignoredDeckId &&
        existing.creatorId === deck.creatorId &&
        existing.localDay === deck.localDay
      ) {
        throw new ConflictError(
          "A Deck already exists for this Creator and Local Day.",
        );
      }
    }
    const cardIds = new Set<string>();
    const positions = new Set<number>();
    for (const card of cards) {
      if (card.deckId !== deck.id || card.creatorId !== deck.creatorId) {
        throw new ConflictError(
          "Every Content Idea must belong to the Deck's Creator.",
        );
      }
      if (this.ideaCards.has(card.id) || cardIds.has(card.id)) {
        throw new ConflictError(
          "Content Ideas must have unique ids within a Deck.",
        );
      }
      if (positions.has(card.position)) {
        throw new ConflictError(
          "Content Ideas must have unique positions within a Deck.",
        );
      }
      cardIds.add(card.id);
      positions.add(card.position);
    }
  }

  async getCommitment(
    creatorId: string,
    commitmentId: string,
  ): Promise<Commitment | null> {
    const commitment = this.commitments.get(commitmentId);
    if (!commitment || commitment.creatorId !== creatorId) return null;
    return clone(commitment);
  }

  async getCommitmentForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Commitment | null> {
    for (const commitment of this.commitments.values()) {
      if (
        commitment.creatorId === creatorId &&
        commitment.localDay === localDay
      ) {
        return clone(commitment);
      }
    }
    return null;
  }

  async listCommitments(
    creatorId: string,
    options: ListCommitmentsOptions = {},
  ): Promise<Commitment[]> {
    return [...this.commitments.values()]
      .filter(
        (commitment) =>
          commitment.creatorId === creatorId &&
          (options.status === undefined ||
            commitment.status === options.status) &&
          (options.fromLocalDay === undefined ||
            commitment.localDay >= options.fromLocalDay) &&
          (options.toLocalDay === undefined ||
            commitment.localDay <= options.toLocalDay),
      )
      .sort(
        (a, b) =>
          a.localDay.localeCompare(b.localDay) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      )
      .map(clone);
  }

  async insertCommitment(commitment: Commitment): Promise<Commitment> {
    if (this.commitments.has(commitment.id)) {
      throw new ConflictError("A Commitment with this id already exists.");
    }
    for (const existing of this.commitments.values()) {
      if (
        existing.creatorId === commitment.creatorId &&
        existing.localDay === commitment.localDay
      ) {
        throw new ConflictError(
          "A Commitment already exists for this Creator and Local Day.",
        );
      }
    }
    for (const outcome of this.dayOutcomes.values()) {
      if (
        outcome.creatorId === commitment.creatorId &&
        outcome.localDay === commitment.localDay
      ) {
        throw new ConflictError("This Local Day is already resolved.");
      }
    }
    this.commitments.set(commitment.id, clone(commitment));
    return clone(commitment);
  }

  async updateCommitment(commitment: Commitment): Promise<Commitment> {
    const existing = this.commitments.get(commitment.id);
    if (!existing || existing.creatorId !== commitment.creatorId) {
      throw new NotFoundError("Commitment not found.");
    }
    for (const other of this.commitments.values()) {
      if (
        other.id !== commitment.id &&
        other.creatorId === commitment.creatorId &&
        other.localDay === commitment.localDay
      ) {
        throw new ConflictError(
          "A Commitment already exists for this Creator and Local Day.",
        );
      }
    }
    this.commitments.set(commitment.id, clone(commitment));
    return clone(commitment);
  }

  async updateCommitmentConditional(
    creatorId: string,
    commitmentId: string,
    condition: CommitmentCondition,
    patch: CommitmentPatch,
  ): Promise<Commitment | null> {
    const existing = this.commitments.get(commitmentId);
    if (!existing || existing.creatorId !== creatorId) {
      return null;
    }
    if (condition.status !== undefined && existing.status !== condition.status) {
      return null;
    }
    if (
      condition.ideaCardId !== undefined &&
      existing.ideaCardId !== condition.ideaCardId
    ) {
      return null;
    }
    if (
      condition.resolvedAt !== undefined &&
      existing.resolvedAt !== condition.resolvedAt
    ) {
      return null;
    }
    if (
      condition.threeHourReminderSentAtIsNull === true &&
      existing.threeHourReminderSentAt !== null
    ) {
      return null;
    }
    if (
      patch.updatedAt === undefined &&
      Object.keys(patch).length === 0
    ) {
      return clone(existing);
    }
    const updated: Commitment = { ...existing, ...patch };
    if (updated.localDay !== existing.localDay) {
      for (const other of this.commitments.values()) {
        if (
          other.id !== updated.id &&
          other.creatorId === updated.creatorId &&
          other.localDay === updated.localDay
        ) {
          throw new ConflictError(
            "A Commitment already exists for this Creator and Local Day.",
          );
        }
      }
    }
    // Mutate synchronously before returning so a raced transition cannot win.
    this.commitments.set(commitmentId, clone(updated));
    return clone(updated);
  }

  async getDayOutcomeForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<DayOutcome | null> {
    for (const outcome of this.dayOutcomes.values()) {
      if (outcome.creatorId === creatorId && outcome.localDay === localDay) {
        return clone(outcome);
      }
    }
    return null;
  }

  async listDayOutcomes(
    creatorId: string,
    options: ListDayOutcomesOptions = {},
  ): Promise<DayOutcome[]> {
    return [...this.dayOutcomes.values()]
      .filter(
        (outcome) =>
          outcome.creatorId === creatorId &&
          (options.fromLocalDay === undefined ||
            outcome.localDay >= options.fromLocalDay) &&
          (options.toLocalDay === undefined ||
            outcome.localDay <= options.toLocalDay),
      )
      .sort(
        (a, b) =>
          a.localDay.localeCompare(b.localDay) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      )
      .map(clone);
  }

  async insertDayOutcome(outcome: DayOutcome): Promise<DayOutcome> {
    if (this.dayOutcomes.has(outcome.id)) {
      throw new ConflictError("A Day Outcome with this id already exists.");
    }
    for (const existing of this.dayOutcomes.values()) {
      if (
        existing.creatorId === outcome.creatorId &&
        existing.localDay === outcome.localDay
      ) {
        throw new ConflictError(
          "A Day Outcome already exists for this Creator and Local Day.",
        );
      }
    }
    for (const commitment of this.commitments.values()) {
      if (
        commitment.creatorId === outcome.creatorId &&
        commitment.localDay === outcome.localDay &&
        (commitment.id !== outcome.commitmentId ||
          commitment.status === "active")
      ) {
        throw new ConflictError(
          "This Local Day has an open Commitment or conflicting Commitment.",
        );
      }
    }
    this.dayOutcomes.set(outcome.id, clone(outcome));
    return clone(outcome);
  }

  async upsertDayOutcome(outcome: DayOutcome): Promise<DayOutcome> {
    const existing = await this.getDayOutcomeForLocalDay(
      outcome.creatorId,
      outcome.localDay,
    );
    if (existing) {
      const updated: DayOutcome = {
        ...existing,
        outcome: outcome.outcome,
        outcomeAt: outcome.outcomeAt,
        commitmentId: outcome.commitmentId,
      };
      this.dayOutcomes.set(existing.id, clone(updated));
      return clone(updated);
    }
    if (this.dayOutcomes.has(outcome.id)) {
      throw new ConflictError("A Day Outcome with this id already exists.");
    }
    this.dayOutcomes.set(outcome.id, clone(outcome));
    return clone(outcome);
  }

  async insertRejectionEvent(
    event: RejectionEvent,
  ): Promise<RejectionEvent> {
    if (this.rejectionEvents.has(event.id)) {
      throw new ConflictError("A Rejection event with this id already exists.");
    }
    this.rejectionEvents.set(event.id, clone(event));
    return clone(event);
  }

  async listRejectionEvents(
    creatorId: string,
    options: ListRejectionEventsOptions = {},
  ): Promise<RejectionEvent[]> {
    const events = [...this.rejectionEvents.values()].filter((event) => {
      if (event.creatorId !== creatorId) return false;
      if (
        options.commitmentId !== undefined &&
        event.commitmentId !== options.commitmentId
      ) {
        return false;
      }
      if (
        options.localDay !== undefined ||
        options.fromLocalDay !== undefined ||
        options.toLocalDay !== undefined
      ) {
        const commitment = this.commitments.get(event.commitmentId);
        if (!commitment) return false;
        if (
          options.localDay !== undefined &&
          commitment.localDay !== options.localDay
        ) {
          return false;
        }
        if (
          options.fromLocalDay !== undefined &&
          commitment.localDay < options.fromLocalDay
        ) {
          return false;
        }
        if (
          options.toLocalDay !== undefined &&
          commitment.localDay > options.toLocalDay
        ) {
          return false;
        }
      }
      return true;
    });
    return events
      .sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      )
      .map(clone);
  }

  async listPushSubscriptions(
    creatorId: string,
  ): Promise<PushSubscription[]> {
    return [...this.pushSubscriptions.values()]
      .filter((subscription) => subscription.creatorId === creatorId)
      .sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      )
      .map(clone);
  }

  async upsertPushSubscription(
    subscription: PushSubscription,
  ): Promise<PushSubscription> {
    const existing = [...this.pushSubscriptions.values()].find(
      (candidate) =>
        candidate.creatorId === subscription.creatorId &&
        candidate.endpoint === subscription.endpoint,
    );
    if (existing) {
      const updated: PushSubscription = {
        ...existing,
        keys: clone(subscription.keys),
      };
      this.pushSubscriptions.set(existing.id, clone(updated));
      return clone(updated);
    }
    if (this.pushSubscriptions.has(subscription.id)) {
      throw new ConflictError(
        "A push subscription with this id already exists.",
      );
    }
    this.pushSubscriptions.set(subscription.id, clone(subscription));
    return clone(subscription);
  }

  async deletePushSubscription(
    creatorId: string,
    endpoint: string,
  ): Promise<boolean> {
    let removed = false;
    for (const [id, subscription] of this.pushSubscriptions) {
      if (
        subscription.creatorId === creatorId &&
        subscription.endpoint === endpoint
      ) {
        this.pushSubscriptions.delete(id);
        removed = true;
      }
    }
    return removed;
  }

  async listCommitmentReminders(
    creatorId: string,
    options: ListCommitmentRemindersOptions = {},
  ): Promise<CommitmentReminder[]> {
    return [...this.commitmentReminders.values()]
      .filter(
        (reminder) =>
          reminder.creatorId === creatorId &&
          (options.commitmentId === undefined ||
            reminder.commitmentId === options.commitmentId) &&
          (options.status === undefined ||
            reminder.status === options.status) &&
          (options.kind === undefined || reminder.kind === options.kind),
      )
      .sort(
        (a, b) =>
          a.dueAt.localeCompare(b.dueAt) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      )
      .map(clone);
  }

  async upsertCommitmentReminder(
    reminder: CommitmentReminder,
  ): Promise<CommitmentReminder> {
    const existing = [...this.commitmentReminders.values()].find(
      (candidate) =>
        candidate.creatorId === reminder.creatorId &&
        candidate.commitmentId === reminder.commitmentId &&
        candidate.kind === reminder.kind,
    );
    if (existing) {
      const updated: CommitmentReminder = {
        ...existing,
        dueAt: reminder.dueAt,
        status: reminder.status,
        sentAt: reminder.sentAt,
        cancelledAt: reminder.cancelledAt,
        updatedAt: reminder.updatedAt,
      };
      this.commitmentReminders.set(existing.id, clone(updated));
      return clone(updated);
    }
    if (this.commitmentReminders.has(reminder.id)) {
      throw new ConflictError(
        "A Commitment reminder with this id already exists.",
      );
    }
    this.commitmentReminders.set(reminder.id, clone(reminder));
    return clone(reminder);
  }

  async updateCommitmentReminder(
    reminder: CommitmentReminder,
  ): Promise<CommitmentReminder> {
    const existing = this.commitmentReminders.get(reminder.id);
    if (!existing || existing.creatorId !== reminder.creatorId) {
      throw new NotFoundError("Commitment reminder not found.");
    }
    this.commitmentReminders.set(reminder.id, clone(reminder));
    return clone(reminder);
  }

  async updateCommitmentReminderConditional(
    creatorId: string,
    reminderId: string,
    expectedStatuses: CommitmentReminderStatus[],
    patch: CommitmentReminderPatch,
  ): Promise<CommitmentReminder | null> {
    const existing = this.commitmentReminders.get(reminderId);
    if (!existing || existing.creatorId !== creatorId) {
      return null;
    }
    if (!expectedStatuses.includes(existing.status)) {
      return null;
    }
    const updated: CommitmentReminder = { ...existing, ...patch };
    // Mutate synchronously before returning so the claim is atomic.
    this.commitmentReminders.set(reminderId, clone(updated));
    return clone(updated);
  }

  clear(): void {
    this.profiles.clear();
    this.contentDirections.clear();
    this.decks.clear();
    this.ideaCards.clear();
    this.commitments.clear();
    this.dayOutcomes.clear();
    this.rejectionEvents.clear();
    this.pushSubscriptions.clear();
    this.commitmentReminders.clear();
  }
}

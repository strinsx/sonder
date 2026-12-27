import type { SupabaseClient } from "@supabase/supabase-js";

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
import {
  createEmptyAnswers,
  normalizeAnswers,
} from "./validation";
import type {
  Commitment,
  CommitmentReminder,
  CommitmentReminderStatus,
  CommitmentStatus,
  ContentDirection,
  ContentDirectionStatus,
  ContentFormat,
  CreatorProfile,
  DayOutcome,
  DayOutcomeValue,
  Deck,
  DirectionSnapshot,
  IdeaCard,
  IdeaCardState,
  IdeaSnapshot,
  LanguagePreference,
  OnboardingAnswers,
  PushReminderKind,
  PushSubscription,
  RejectionEvent,
} from "./types";

export type ProfileRow = {
  id: string;
  email: string;
  name: string | null;
  language: string;
  answers: unknown;
  weekly_quota: number | null;
  onboarded_at: string | null;
  onboarded_local_day: string | null;
  timezone: string | null;
  reminders_enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type ContentDirectionRow = {
  id: string;
  creator_id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  retired_at: string | null;
};

export type DeckRow = {
  id: string;
  creator_id: string;
  local_day: string;
  timezone: string;
  last_viewed_index: number;
  generated_at: string;
  expires_at: string;
};

export type IdeaCardRow = {
  id: string;
  deck_id: string;
  creator_id: string;
  direction_id: string;
  direction_name: string;
  hook: string;
  angle: string;
  format: string;
  platform: string;
  position: number;
  embedding: number[] | string | null;
  state: string;
  is_fresh: boolean;
  created_at: string;
  updated_at: string;
};

export type CommitmentRow = {
  id: string;
  creator_id: string;
  deck_id: string;
  local_day: string;
  idea_card_id: string;
  direction_id: string;
  idea_snapshot: unknown;
  direction_snapshot: unknown;
  locked_at: string;
  deadline_at: string;
  status: string;
  resolved_at: string | null;
  publish_note_or_link: string | null;
  three_hour_reminder_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export type DayOutcomeRow = {
  id: string;
  creator_id: string;
  local_day: string;
  outcome: string;
  outcome_at: string;
  commitment_id: string | null;
  created_at: string;
};

export type RejectionEventRow = {
  id: string;
  creator_id: string;
  commitment_id: string;
  rejected_card_id: string;
  replacement_card_id: string;
  rejected_idea_snapshot: unknown;
  created_at: string;
};

export type PushSubscriptionRow = {
  id: string;
  creator_id: string;
  endpoint: string;
  keys: unknown;
  created_at: string;
};

export type CommitmentReminderRow = {
  id: string;
  creator_id: string;
  commitment_id: string;
  kind: string;
  due_at: string;
  status: string;
  sent_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export class SupabaseRepository implements SonderRepository {
  constructor(protected readonly client: SupabaseClient) {}

  async getProfile(creatorId: string): Promise<CreatorProfile | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select("*")
      .eq("id", creatorId)
      .maybeSingle<ProfileRow>();
    if (error) throw error;
    return data ? profileFromRow(data) : null;
  }

  async createProfile(profile: CreatorProfile): Promise<CreatorProfile> {
    const { data, error } = await this.client
      .from("profiles")
      .insert(profileToRow(profile))
      .select("*")
      .single<ProfileRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError("A profile already exists for this Creator.");
      }
      throw error;
    }
    return profileFromRow(data);
  }

  async updateProfile(profile: CreatorProfile): Promise<CreatorProfile> {
    const { data, error } = await this.client
      .from("profiles")
      .update({
        email: profile.email,
        name: profile.name,
        language: profile.language,
        answers: profile.answers,
        weekly_quota: profile.weeklyQuota,
        onboarded_at: profile.onboardedAt,
        onboarded_local_day: profile.onboardedLocalDay,
        timezone: profile.timezone,
        reminders_enabled: profile.remindersEnabled,
        updated_at: profile.updatedAt,
      })
      .eq("id", profile.id)
      .select("*")
      .maybeSingle<ProfileRow>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Profile not found.");
    return profileFromRow(data);
  }

  async listProfiles(): Promise<CreatorProfile[]> {
    const { data, error } = await this.client
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => profileFromRow(row as ProfileRow));
  }

  async listContentDirections(
    creatorId: string,
    options: ListContentDirectionsOptions = {},
  ): Promise<ContentDirection[]> {
    let query = this.client
      .from("content_directions")
      .select("*")
      .eq("creator_id", creatorId);
    if (options.status) {
      query = query.eq("status", options.status);
    }
    const { data, error } = await query
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as ContentDirectionRow[]).map(
      contentDirectionFromRow,
    );
  }

  async insertContentDirection(
    direction: ContentDirection,
  ): Promise<ContentDirection> {
    const { data, error } = await this.client
      .from("content_directions")
      .insert(contentDirectionToRow(direction))
      .select("*")
      .single<ContentDirectionRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "A Content Direction with this id already exists.",
        );
      }
      throw error;
    }
    return contentDirectionFromRow(data);
  }

  async updateContentDirection(
    direction: ContentDirection,
  ): Promise<ContentDirection> {
    const { data, error } = await this.client
      .from("content_directions")
      .update({
        name: direction.name,
        description: direction.description,
        status: direction.status,
        retired_at: direction.retiredAt,
        updated_at: direction.updatedAt,
      })
      .eq("id", direction.id)
      .eq("creator_id", direction.creatorId)
      .select("*")
      .maybeSingle<ContentDirectionRow>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Content Direction not found.");
    return contentDirectionFromRow(data);
  }

  async retireContentDirection(
    creatorId: string,
    directionId: string,
    retiredAt: string,
  ): Promise<ContentDirection> {
    const { data, error } = await this.client
      .from("content_directions")
      .update({
        status: "retired",
        retired_at: retiredAt,
        updated_at: retiredAt,
      })
      .eq("id", directionId)
      .eq("creator_id", creatorId)
      .select("*")
      .maybeSingle<ContentDirectionRow>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Content Direction not found.");
    return contentDirectionFromRow(data);
  }

  async deleteContentDirection(
    creatorId: string,
    directionId: string,
  ): Promise<void> {
    const { data, error } = await this.client
      .from("content_directions")
      .delete()
      .eq("id", directionId)
      .eq("creator_id", creatorId)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Content Direction not found.");
  }

  async getDeckForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Deck | null> {
    const { data, error } = await this.client
      .from("decks")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("local_day", localDay)
      .maybeSingle<DeckRow>();
    if (error) throw error;
    return data ? deckFromRow(data) : null;
  }

  async getDeck(creatorId: string, deckId: string): Promise<Deck | null> {
    const { data, error } = await this.client
      .from("decks")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("id", deckId)
      .maybeSingle<DeckRow>();
    if (error) throw error;
    return data ? deckFromRow(data) : null;
  }

  async updateDeckLastViewedIndex(
    creatorId: string,
    deckId: string,
    lastViewedIndex: number,
  ): Promise<Deck> {
    const { data, error } = await this.client
      .from("decks")
      .update({ last_viewed_index: lastViewedIndex })
      .eq("id", deckId)
      .eq("creator_id", creatorId)
      .select("*")
      .maybeSingle<DeckRow>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Deck not found.");
    return deckFromRow(data);
  }

  async listIdeaCards(
    creatorId: string,
    deckId: string,
  ): Promise<IdeaCard[]> {
    const { data, error } = await this.client
      .from("idea_cards")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("deck_id", deckId)
      .order("position", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as IdeaCardRow[]).map(ideaCardFromRow);
  }

  async listIdeaCardsForCreator(
    creatorId: string,
    options: ListIdeaCardsForCreatorOptions = {},
  ): Promise<IdeaCard[]> {
    let query = this.client
      .from("idea_cards")
      .select("*")
      .eq("creator_id", creatorId);
    if (options.states && options.states.length > 0) {
      query = query.in("state", options.states);
    }
    const { data, error } = await query
      .order("created_at", { ascending: true })
      .order("deck_id", { ascending: true })
      .order("position", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as IdeaCardRow[]).map(ideaCardFromRow);
  }

  async insertIdeaCard(card: IdeaCard): Promise<IdeaCard> {
    const { data, error } = await this.client
      .from("idea_cards")
      .insert(ideaCardToRow(card))
      .select("*")
      .single<IdeaCardRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "Content Ideas must have unique ids and positions within a Deck.",
        );
      }
      throw error;
    }
    return ideaCardFromRow(data);
  }

  async updateIdeaCard(card: IdeaCard): Promise<IdeaCard> {
    const { data, error } = await this.client
      .from("idea_cards")
      .update(ideaCardPatchToRow(card))
      .eq("id", card.id)
      .eq("creator_id", card.creatorId)
      .select("*")
      .maybeSingle<IdeaCardRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "Content Ideas must have unique positions within a Deck.",
        );
      }
      throw error;
    }
    if (!data) throw new NotFoundError("Content Idea not found.");
    return ideaCardFromRow(data);
  }

  async updateIdeaCardConditional(
    card: IdeaCard,
    expected: IdeaCardCondition,
  ): Promise<IdeaCard | null> {
    let query = this.client
      .from("idea_cards")
      .update(ideaCardPatchToRow(card))
      .eq("id", card.id)
      .eq("creator_id", card.creatorId);
    if (expected.state !== undefined) {
      query = query.eq("state", expected.state);
    }
    if (expected.updatedAt !== undefined) {
      query = query.eq("updated_at", expected.updatedAt);
    }
    const { data, error } = await query
      .select("*")
      .maybeSingle<IdeaCardRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "Content Ideas must have unique positions within a Deck.",
        );
      }
      throw error;
    }
    return data ? ideaCardFromRow(data) : null;
  }

  async deleteIdeaCard(creatorId: string, cardId: string): Promise<void> {
    const { error } = await this.client
      .from("idea_cards")
      .delete()
      .eq("id", cardId)
      .eq("creator_id", creatorId);
    if (error) throw error;
  }

  async insertDeckWithCards(deck: Deck, cards: IdeaCard[]): Promise<void> {
    const { data, error } = await this.client
      .from("decks")
      .insert(deckToRow(deck))
      .select("*")
      .single<DeckRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "A Deck already exists for this Creator and Local Day.",
        );
      }
      throw error;
    }

    if (cards.length === 0) return;

    const { error: cardsError } = await this.client
      .from("idea_cards")
      .insert(cards.map(ideaCardToRow));
    if (cardsError) {
      // Roll back the parent Deck; idea_cards cascades on deck deletion.
      const { error: cleanupError } = await this.client
        .from("decks")
        .delete()
        .eq("id", data?.id ?? deck.id)
        .eq("creator_id", deck.creatorId);
      if (cleanupError) {
        console.error("Failed to roll back Deck after card insert error", {
          deckId: deck.id,
          cleanupError,
        });
      }
      if (cardsError.code === "23505") {
        throw new ConflictError(
          "Content Ideas must have unique ids and positions within a Deck.",
        );
      }
      throw cardsError;
    }
  }

  async replaceDeckWithCards(
    previousDeckId: string,
    deck: Deck,
    cards: IdeaCard[],
  ): Promise<void> {
    const { data: previous, error: previousError } = await this.client
      .from("decks")
      .select("*")
      .eq("id", previousDeckId)
      .eq("creator_id", deck.creatorId)
      .maybeSingle<DeckRow>();
    if (previousError) throw previousError;
    if (!previous) throw new NotFoundError("Deck not found.");

    const { data: existingCommitment, error: commitmentError } =
      await this.client
        .from("commitments")
        .select("id")
        .eq("creator_id", deck.creatorId)
        .eq("deck_id", previousDeckId)
        .limit(1)
        .maybeSingle<{ id: string }>();
    if (commitmentError) throw commitmentError;
    if (existingCommitment) {
      throw new ConflictError(
        "A Deck with a Commitment cannot be replaced.",
      );
    }

    const { error: deleteError } = await this.client
      .from("decks")
      .delete()
      .eq("id", previousDeckId)
      .eq("creator_id", deck.creatorId);
    if (deleteError) throw deleteError;

    await this.insertDeckWithCards(deck, cards);
  }

  async getCommitment(
    creatorId: string,
    commitmentId: string,
  ): Promise<Commitment | null> {
    const { data, error } = await this.client
      .from("commitments")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("id", commitmentId)
      .maybeSingle<CommitmentRow>();
    if (error) throw error;
    return data ? commitmentFromRow(data) : null;
  }

  async getCommitmentForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<Commitment | null> {
    const { data, error } = await this.client
      .from("commitments")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("local_day", localDay)
      .maybeSingle<CommitmentRow>();
    if (error) throw error;
    return data ? commitmentFromRow(data) : null;
  }

  async listCommitments(
    creatorId: string,
    options: ListCommitmentsOptions = {},
  ): Promise<Commitment[]> {
    let query = this.client
      .from("commitments")
      .select("*")
      .eq("creator_id", creatorId);
    if (options.status) {
      query = query.eq("status", options.status);
    }
    if (options.fromLocalDay !== undefined) {
      query = query.gte("local_day", options.fromLocalDay);
    }
    if (options.toLocalDay !== undefined) {
      query = query.lte("local_day", options.toLocalDay);
    }
    const { data, error } = await query
      .order("local_day", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as CommitmentRow[]).map(commitmentFromRow);
  }

  async insertCommitment(commitment: Commitment): Promise<Commitment> {
    const { data, error } = await this.client
      .from("commitments")
      .insert(commitmentToRow(commitment))
      .select("*")
      .single<CommitmentRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "A Commitment already exists for this Creator and Local Day.",
        );
      }
      throw error;
    }
    return commitmentFromRow(data);
  }

  async updateCommitment(commitment: Commitment): Promise<Commitment> {
    const { data, error } = await this.client
      .from("commitments")
      .update(commitmentPatchToRow(commitment))
      .eq("id", commitment.id)
      .eq("creator_id", commitment.creatorId)
      .select("*")
      .maybeSingle<CommitmentRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "A Commitment already exists for this Creator and Local Day.",
        );
      }
      throw error;
    }
    if (!data) throw new NotFoundError("Commitment not found.");
    return commitmentFromRow(data);
  }

  async updateCommitmentConditional(
    creatorId: string,
    commitmentId: string,
    condition: CommitmentCondition,
    patch: CommitmentPatch,
  ): Promise<Commitment | null> {
    let query = this.client
      .from("commitments")
      .update(commitmentPatchToRow(patch))
      .eq("id", commitmentId)
      .eq("creator_id", creatorId);
    if (condition.status !== undefined) {
      query = query.eq("status", condition.status);
    }
    if (condition.ideaCardId !== undefined) {
      query = query.eq("idea_card_id", condition.ideaCardId);
    }
    if (condition.resolvedAt === null) {
      query = query.is("resolved_at", null);
    } else if (condition.resolvedAt !== undefined) {
      query = query.eq("resolved_at", condition.resolvedAt);
    }
    if (condition.threeHourReminderSentAtIsNull === true) {
      query = query.is("three_hour_reminder_sent_at", null);
    }
    const { data, error } = await query
      .select("*")
      .maybeSingle<CommitmentRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "A Commitment already exists for this Creator and Local Day.",
        );
      }
      throw error;
    }
    return data ? commitmentFromRow(data) : null;
  }

  async getDayOutcomeForLocalDay(
    creatorId: string,
    localDay: string,
  ): Promise<DayOutcome | null> {
    const { data, error } = await this.client
      .from("day_outcomes")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("local_day", localDay)
      .maybeSingle<DayOutcomeRow>();
    if (error) throw error;
    return data ? dayOutcomeFromRow(data) : null;
  }

  async listDayOutcomes(
    creatorId: string,
    options: ListDayOutcomesOptions = {},
  ): Promise<DayOutcome[]> {
    let query = this.client
      .from("day_outcomes")
      .select("*")
      .eq("creator_id", creatorId);
    if (options.fromLocalDay !== undefined) {
      query = query.gte("local_day", options.fromLocalDay);
    }
    if (options.toLocalDay !== undefined) {
      query = query.lte("local_day", options.toLocalDay);
    }
    const { data, error } = await query
      .order("local_day", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as DayOutcomeRow[]).map(dayOutcomeFromRow);
  }

  async insertDayOutcome(outcome: DayOutcome): Promise<DayOutcome> {
    const { data, error } = await this.client
      .from("day_outcomes")
      .insert(dayOutcomeToRow(outcome))
      .select("*")
      .single<DayOutcomeRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError(
          "A Day Outcome already exists for this Creator and Local Day.",
        );
      }
      throw error;
    }
    return dayOutcomeFromRow(data);
  }

  async upsertDayOutcome(outcome: DayOutcome): Promise<DayOutcome> {
    const existing = await this.getDayOutcomeForLocalDay(
      outcome.creatorId,
      outcome.localDay,
    );
    if (!existing) {
      return this.insertDayOutcome(outcome);
    }
    const { data, error } = await this.client
      .from("day_outcomes")
      .update({
        outcome: outcome.outcome,
        outcome_at: outcome.outcomeAt,
        commitment_id: outcome.commitmentId,
      })
      .eq("id", existing.id)
      .eq("creator_id", outcome.creatorId)
      .select("*")
      .maybeSingle<DayOutcomeRow>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Day Outcome not found.");
    return dayOutcomeFromRow(data);
  }

  async insertRejectionEvent(
    event: RejectionEvent,
  ): Promise<RejectionEvent> {
    const { data, error } = await this.client
      .from("rejection_events")
      .insert(rejectionEventToRow(event))
      .select("*")
      .single<RejectionEventRow>();
    if (error) {
      if (error.code === "23505") {
        throw new ConflictError("A Rejection event with this id already exists.");
      }
      throw error;
    }
    return rejectionEventFromRow(data);
  }

  async listRejectionEvents(
    creatorId: string,
    options: ListRejectionEventsOptions = {},
  ): Promise<RejectionEvent[]> {
    const hasDayFilter =
      options.localDay !== undefined ||
      options.fromLocalDay !== undefined ||
      options.toLocalDay !== undefined;
    if (hasDayFilter) {
      let query = this.client
        .from("rejection_events")
        .select("*, commitments!inner(local_day)")
        .eq("creator_id", creatorId);
      if (options.localDay !== undefined) {
        query = query.eq("commitments.local_day", options.localDay);
      }
      if (options.fromLocalDay !== undefined) {
        query = query.gte("commitments.local_day", options.fromLocalDay);
      }
      if (options.toLocalDay !== undefined) {
        query = query.lte("commitments.local_day", options.toLocalDay);
      }
      if (options.commitmentId !== undefined) {
        query = query.eq("commitment_id", options.commitmentId);
      }
      const { data, error } = await query
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      if (error) throw error;
      return (
        (data ?? []) as unknown as RejectionEventRow[]
      ).map(rejectionEventFromRow);
    }
    let query = this.client
      .from("rejection_events")
      .select("*")
      .eq("creator_id", creatorId);
    if (options.commitmentId !== undefined) {
      query = query.eq("commitment_id", options.commitmentId);
    }
    const { data, error } = await query
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as RejectionEventRow[]).map(rejectionEventFromRow);
  }

  async listPushSubscriptions(
    creatorId: string,
  ): Promise<PushSubscription[]> {
    const { data, error } = await this.client
      .from("push_subscriptions")
      .select("*")
      .eq("creator_id", creatorId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as PushSubscriptionRow[]).map(
      pushSubscriptionFromRow,
    );
  }

  async upsertPushSubscription(
    subscription: PushSubscription,
  ): Promise<PushSubscription> {
    const { data: existing, error: existingError } = await this.client
      .from("push_subscriptions")
      .select("*")
      .eq("creator_id", subscription.creatorId)
      .eq("endpoint", subscription.endpoint)
      .maybeSingle<PushSubscriptionRow>();
    if (existingError) throw existingError;

    if (existing) {
      const { data, error } = await this.client
        .from("push_subscriptions")
        .update({ keys: subscription.keys })
        .eq("id", existing.id)
        .eq("creator_id", subscription.creatorId)
        .select("*")
        .maybeSingle<PushSubscriptionRow>();
      if (error) throw error;
      if (!data) throw new NotFoundError("Push subscription not found.");
      return pushSubscriptionFromRow(data);
    }

    const { data, error } = await this.client
      .from("push_subscriptions")
      .insert(pushSubscriptionToRow(subscription))
      .select("*")
      .single<PushSubscriptionRow>();
    if (error) {
      if (error.code === "23505") {
        const raced = await this.listPushSubscriptions(subscription.creatorId);
        const match = raced.find(
          (candidate) => candidate.endpoint === subscription.endpoint,
        );
        if (match) {
          return this.upsertPushSubscription({
            ...subscription,
            id: match.id,
            createdAt: match.createdAt,
          });
        }
      }
      throw error;
    }
    return pushSubscriptionFromRow(data);
  }

  async deletePushSubscription(
    creatorId: string,
    endpoint: string,
  ): Promise<boolean> {
    const { data, error } = await this.client
      .from("push_subscriptions")
      .delete()
      .eq("creator_id", creatorId)
      .eq("endpoint", endpoint)
      .select("id");
    if (error) throw error;
    return (data ?? []).length > 0;
  }

  async listCommitmentReminders(
    creatorId: string,
    options: ListCommitmentRemindersOptions = {},
  ): Promise<CommitmentReminder[]> {
    let query = this.client
      .from("commitment_reminders")
      .select("*")
      .eq("creator_id", creatorId);
    if (options.commitmentId !== undefined) {
      query = query.eq("commitment_id", options.commitmentId);
    }
    if (options.status !== undefined) {
      query = query.eq("status", options.status);
    }
    if (options.kind !== undefined) {
      query = query.eq("kind", options.kind);
    }
    const { data, error } = await query
      .order("due_at", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as CommitmentReminderRow[]).map(
      commitmentReminderFromRow,
    );
  }

  async upsertCommitmentReminder(
    reminder: CommitmentReminder,
  ): Promise<CommitmentReminder> {
    const { data: existing, error: existingError } = await this.client
      .from("commitment_reminders")
      .select("*")
      .eq("creator_id", reminder.creatorId)
      .eq("commitment_id", reminder.commitmentId)
      .eq("kind", reminder.kind)
      .maybeSingle<CommitmentReminderRow>();
    if (existingError) throw existingError;

    if (existing) {
      const { data, error } = await this.client
        .from("commitment_reminders")
        .update({
          due_at: reminder.dueAt,
          status: reminder.status,
          sent_at: reminder.sentAt,
          cancelled_at: reminder.cancelledAt,
          updated_at: reminder.updatedAt,
        })
        .eq("id", existing.id)
        .eq("creator_id", reminder.creatorId)
        .select("*")
        .maybeSingle<CommitmentReminderRow>();
      if (error) throw error;
      if (!data) throw new NotFoundError("Commitment reminder not found.");
      return commitmentReminderFromRow(data);
    }

    const { data, error } = await this.client
      .from("commitment_reminders")
      .insert(commitmentReminderToRow(reminder))
      .select("*")
      .single<CommitmentReminderRow>();
    if (error) {
      if (error.code === "23505") {
        const raced = await this.listCommitmentReminders(reminder.creatorId, {
          commitmentId: reminder.commitmentId,
          kind: reminder.kind,
        });
        const match = raced[0];
        if (match) {
          return this.upsertCommitmentReminder({ ...reminder, id: match.id });
        }
      }
      throw error;
    }
    return commitmentReminderFromRow(data);
  }

  async updateCommitmentReminder(
    reminder: CommitmentReminder,
  ): Promise<CommitmentReminder> {
    const { data, error } = await this.client
      .from("commitment_reminders")
      .update(commitmentReminderPatchToRow(reminder))
      .eq("id", reminder.id)
      .eq("creator_id", reminder.creatorId)
      .select("*")
      .maybeSingle<CommitmentReminderRow>();
    if (error) throw error;
    if (!data) throw new NotFoundError("Commitment reminder not found.");
    return commitmentReminderFromRow(data);
  }

  async updateCommitmentReminderConditional(
    creatorId: string,
    reminderId: string,
    expectedStatuses: CommitmentReminderStatus[],
    patch: CommitmentReminderPatch,
  ): Promise<CommitmentReminder | null> {
    if (expectedStatuses.length === 0) return null;
    const { data, error } = await this.client
      .from("commitment_reminders")
      .update(commitmentReminderPatchToRow(patch))
      .eq("id", reminderId)
      .eq("creator_id", creatorId)
      .in("status", expectedStatuses)
      .select("*")
      .maybeSingle<CommitmentReminderRow>();
    if (error) throw error;
    return data ? commitmentReminderFromRow(data) : null;
  }
}

function deckToRow(deck: Deck): DeckRow {
  return {
    id: deck.id,
    creator_id: deck.creatorId,
    local_day: deck.localDay,
    timezone: deck.timezone,
    last_viewed_index: deck.lastViewedIndex,
    generated_at: deck.generatedAt,
    expires_at: deck.expiresAt,
  };
}

function deckFromRow(row: DeckRow): Deck {
  return {
    id: row.id,
    creatorId: row.creator_id,
    localDay: row.local_day,
    timezone: row.timezone,
    lastViewedIndex: row.last_viewed_index,
    generatedAt: row.generated_at,
    expiresAt: row.expires_at,
  };
}

function ideaCardToRow(card: IdeaCard): IdeaCardRow {
  return {
    id: card.id,
    deck_id: card.deckId,
    creator_id: card.creatorId,
    direction_id: card.directionId,
    direction_name: card.directionName,
    hook: card.hook,
    angle: card.angle,
    format: card.format,
    platform: card.platform,
    position: card.position,
    embedding: card.embedding,
    state: card.state,
    is_fresh: card.isFresh,
    created_at: card.createdAt,
    updated_at: card.updatedAt,
  };
}

function ideaCardPatchToRow(card: IdeaCard): Record<string, unknown> {
  return {
    direction_id: card.directionId,
    direction_name: card.directionName,
    hook: card.hook,
    angle: card.angle,
    format: card.format,
    platform: card.platform,
    position: card.position,
    embedding: card.embedding,
    state: card.state,
    is_fresh: card.isFresh,
    updated_at: card.updatedAt,
  };
}

function embeddingFromRow(value: IdeaCardRow["embedding"]): number[] | null {
  if (Array.isArray(value)) {
    return value.every((item) => typeof item === "number") ? value : null;
  }
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) &&
        parsed.every((item) => typeof item === "number")
        ? parsed
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function ideaCardFromRow(row: IdeaCardRow): IdeaCard {
  return {
    id: row.id,
    deckId: row.deck_id,
    creatorId: row.creator_id,
    directionId: row.direction_id,
    directionName: row.direction_name,
    hook: row.hook,
    angle: row.angle,
    format: row.format as ContentFormat,
    platform: row.platform,
    position: row.position,
    embedding: embeddingFromRow(row.embedding),
    state: row.state as IdeaCardState,
    isFresh: row.is_fresh,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function commitmentToRow(commitment: Commitment): CommitmentRow {
  return {
    id: commitment.id,
    creator_id: commitment.creatorId,
    deck_id: commitment.deckId,
    local_day: commitment.localDay,
    idea_card_id: commitment.ideaCardId,
    direction_id: commitment.directionId,
    idea_snapshot: commitment.ideaSnapshot,
    direction_snapshot: commitment.directionSnapshot,
    locked_at: commitment.lockedAt,
    deadline_at: commitment.deadlineAt,
    status: commitment.status,
    resolved_at: commitment.resolvedAt,
    publish_note_or_link: commitment.publishNoteOrLink,
    three_hour_reminder_sent_at: commitment.threeHourReminderSentAt,
    created_at: commitment.createdAt,
    updated_at: commitment.updatedAt,
  };
}

function commitmentPatchToRow(
  patch: CommitmentPatch | Commitment,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if ("deckId" in patch) row.deck_id = patch.deckId;
  if ("localDay" in patch) row.local_day = patch.localDay;
  if ("ideaCardId" in patch) row.idea_card_id = patch.ideaCardId;
  if ("directionId" in patch) row.direction_id = patch.directionId;
  if ("ideaSnapshot" in patch) row.idea_snapshot = patch.ideaSnapshot;
  if ("directionSnapshot" in patch) row.direction_snapshot = patch.directionSnapshot;
  if ("lockedAt" in patch) row.locked_at = patch.lockedAt;
  if ("deadlineAt" in patch) row.deadline_at = patch.deadlineAt;
  if ("status" in patch) row.status = patch.status;
  if ("resolvedAt" in patch) row.resolved_at = patch.resolvedAt;
  if ("publishNoteOrLink" in patch) {
    row.publish_note_or_link = patch.publishNoteOrLink;
  }
  if ("threeHourReminderSentAt" in patch) {
    row.three_hour_reminder_sent_at = patch.threeHourReminderSentAt;
  }
  if ("updatedAt" in patch) row.updated_at = patch.updatedAt;
  return row;
}

function snapshotObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function commitmentFromRow(row: CommitmentRow): Commitment {
  const idea = snapshotObject(row.idea_snapshot);
  const direction = snapshotObject(row.direction_snapshot);
  const ideaSnapshot: IdeaSnapshot = {
    directionName:
      typeof idea.directionName === "string" ? idea.directionName : "",
    hook: typeof idea.hook === "string" ? idea.hook : "",
    angle: typeof idea.angle === "string" ? idea.angle : "",
    format: (typeof idea.format === "string"
      ? idea.format
      : "Short video") as ContentFormat,
    platform: typeof idea.platform === "string" ? idea.platform : "",
  };
  const directionSnapshot: DirectionSnapshot = {
    id: typeof direction.id === "string" ? direction.id : row.direction_id,
    name: typeof direction.name === "string" ? direction.name : "",
  };
  return {
    id: row.id,
    creatorId: row.creator_id,
    deckId: row.deck_id,
    localDay: row.local_day,
    ideaCardId: row.idea_card_id,
    directionId: row.direction_id,
    ideaSnapshot,
    directionSnapshot,
    lockedAt: row.locked_at,
    deadlineAt: row.deadline_at,
    status: row.status as CommitmentStatus,
    resolvedAt: row.resolved_at,
    publishNoteOrLink: row.publish_note_or_link,
    threeHourReminderSentAt: row.three_hour_reminder_sent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function dayOutcomeToRow(outcome: DayOutcome): DayOutcomeRow {
  return {
    id: outcome.id,
    creator_id: outcome.creatorId,
    local_day: outcome.localDay,
    outcome: outcome.outcome,
    outcome_at: outcome.outcomeAt,
    commitment_id: outcome.commitmentId,
    created_at: outcome.createdAt,
  };
}

function dayOutcomeFromRow(row: DayOutcomeRow): DayOutcome {
  return {
    id: row.id,
    creatorId: row.creator_id,
    localDay: row.local_day,
    outcome: row.outcome as DayOutcomeValue,
    outcomeAt: row.outcome_at,
    commitmentId: row.commitment_id,
    createdAt: row.created_at,
  };
}

function ideaSnapshotFromValue(value: unknown): IdeaSnapshot {
  const idea = snapshotObject(value);
  return {
    directionName:
      typeof idea.directionName === "string" ? idea.directionName : "",
    hook: typeof idea.hook === "string" ? idea.hook : "",
    angle: typeof idea.angle === "string" ? idea.angle : "",
    format: (typeof idea.format === "string"
      ? idea.format
      : "Short video") as ContentFormat,
    platform: typeof idea.platform === "string" ? idea.platform : "",
  };
}

function rejectionEventToRow(event: RejectionEvent): RejectionEventRow {
  return {
    id: event.id,
    creator_id: event.creatorId,
    commitment_id: event.commitmentId,
    rejected_card_id: event.rejectedCardId,
    replacement_card_id: event.replacementCardId,
    rejected_idea_snapshot: event.rejectedIdeaSnapshot,
    created_at: event.createdAt,
  };
}

function rejectionEventFromRow(row: RejectionEventRow): RejectionEvent {
  return {
    id: row.id,
    creatorId: row.creator_id,
    commitmentId: row.commitment_id,
    rejectedCardId: row.rejected_card_id,
    replacementCardId: row.replacement_card_id,
    rejectedIdeaSnapshot: ideaSnapshotFromValue(row.rejected_idea_snapshot),
    createdAt: row.created_at,
  };
}

function pushSubscriptionToRow(
  subscription: PushSubscription,
): PushSubscriptionRow {
  return {
    id: subscription.id,
    creator_id: subscription.creatorId,
    endpoint: subscription.endpoint,
    keys: subscription.keys,
    created_at: subscription.createdAt,
  };
}

function pushSubscriptionFromRow(row: PushSubscriptionRow): PushSubscription {
  const keys = snapshotObject(row.keys);
  return {
    id: row.id,
    creatorId: row.creator_id,
    endpoint: row.endpoint,
    keys: {
      p256dh: typeof keys.p256dh === "string" ? keys.p256dh : "",
      auth: typeof keys.auth === "string" ? keys.auth : "",
    },
    createdAt: row.created_at,
  };
}

function commitmentReminderToRow(
  reminder: CommitmentReminder,
): CommitmentReminderRow {
  return {
    id: reminder.id,
    creator_id: reminder.creatorId,
    commitment_id: reminder.commitmentId,
    kind: reminder.kind,
    due_at: reminder.dueAt,
    status: reminder.status,
    sent_at: reminder.sentAt,
    cancelled_at: reminder.cancelledAt,
    created_at: reminder.createdAt,
    updated_at: reminder.updatedAt,
  };
}

function commitmentReminderPatchToRow(
  patch: CommitmentReminderPatch | CommitmentReminder,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if ("dueAt" in patch) row.due_at = patch.dueAt;
  if ("status" in patch) row.status = patch.status;
  if ("sentAt" in patch) row.sent_at = patch.sentAt;
  if ("cancelledAt" in patch) row.cancelled_at = patch.cancelledAt;
  if ("updatedAt" in patch) row.updated_at = patch.updatedAt;
  return row;
}

function commitmentReminderFromRow(
  row: CommitmentReminderRow,
): CommitmentReminder {
  const status: CommitmentReminderStatus =
    row.status === "processing" ||
    row.status === "sent" ||
    row.status === "cancelled" ||
    row.status === "failed"
      ? row.status
      : "pending";
  return {
    id: row.id,
    creatorId: row.creator_id,
    commitmentId: row.commitment_id,
    kind: (row.kind === "three_hour" ? "three_hour" : "start") as
      PushReminderKind,
    dueAt: row.due_at,
    status,
    sentAt: row.sent_at,
    cancelledAt: row.cancelled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function contentDirectionToRow(
  direction: ContentDirection,
): ContentDirectionRow {
  return {
    id: direction.id,
    creator_id: direction.creatorId,
    name: direction.name,
    description: direction.description,
    status: direction.status,
    created_at: direction.createdAt,
    updated_at: direction.updatedAt,
    retired_at: direction.retiredAt,
  };
}

function contentDirectionFromRow(
  row: ContentDirectionRow,
): ContentDirection {
  return {
    id: row.id,
    creatorId: row.creator_id,
    name: row.name,
    description: row.description,
    status: (row.status === "retired" ? "retired" : "active") as
      ContentDirectionStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    retiredAt: row.retired_at,
  };
}

function profileToRow(profile: CreatorProfile): ProfileRow {
  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    language: profile.language,
    answers: profile.answers,
    weekly_quota: profile.weeklyQuota,
    onboarded_at: profile.onboardedAt,
    onboarded_local_day: profile.onboardedLocalDay,
    timezone: profile.timezone,
    reminders_enabled: profile.remindersEnabled,
    created_at: profile.createdAt,
    updated_at: profile.updatedAt,
  };
}

function profileFromRow(row: ProfileRow): CreatorProfile {
  let answers: OnboardingAnswers = createEmptyAnswers();
  try {
    answers = normalizeAnswers(row.answers, createEmptyAnswers());
  } catch {
    answers = createEmptyAnswers();
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    language: row.language as LanguagePreference,
    answers,
    weeklyQuota: row.weekly_quota,
    onboardedAt: row.onboarded_at,
    onboardedLocalDay: row.onboarded_local_day,
    timezone: row.timezone,
    remindersEnabled: row.reminders_enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

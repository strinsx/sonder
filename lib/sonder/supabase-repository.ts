import type { SupabaseClient } from "@supabase/supabase-js";

import { ConflictError, NotFoundError } from "./errors";
import type {
  ListContentDirectionsOptions,
  SonderRepository,
} from "./repository";
import {
  createEmptyAnswers,
  normalizeAnswers,
} from "./validation";
import type {
  ContentDirection,
  ContentDirectionStatus,
  CreatorProfile,
  LanguagePreference,
  OnboardingAnswers,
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

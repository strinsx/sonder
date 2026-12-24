import type { SupabaseClient } from "@supabase/supabase-js";

import { ConflictError, NotFoundError } from "./errors";
import type { SonderRepository } from "./repository";
import {
  createEmptyAnswers,
  normalizeAnswers,
} from "./validation";
import type {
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

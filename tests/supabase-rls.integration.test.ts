import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { NotFoundError } from "@/lib/sonder/errors";
import { createSonderService } from "@/lib/sonder/service";
import { SupabaseRepository } from "@/lib/sonder/supabase-repository";

/**
 * Optional integration test against a real local Supabase Postgres instance.
 *
 * It is skipped by default so `npm test` stays offline. To run it:
 *
 *   SUPABASE_TEST_URL=http://127.0.0.1:54321 \
 *   SUPABASE_TEST_ANON_KEY=... \
 *   SUPABASE_TEST_SERVICE_ROLE_KEY=... \
 *   npx vitest run tests/supabase-rls.integration.test.ts
 *
 * Apply `supabase/migrations/0001_initial_schema.sql` to that database first.
 */

const url = process.env.SUPABASE_TEST_URL;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY;

const hasLocalSupabase = Boolean(url && anonKey && serviceRoleKey);

describe.skipIf(!hasLocalSupabase)(
  "Creator isolation through Supabase RLS",
  () => {
    it("prevents one Creator from reading or writing another Creator's data through the server use-case boundary", async () => {
      const admin = createClient(url!, serviceRoleKey!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const password = `sonder-test-${randomUUID()}`;
      const suffix = randomUUID();
      const aliceEmail = `alice-${suffix}@example.com`;
      const bobEmail = `bob-${suffix}@example.com`;

      const createdIds: string[] = [];
      try {
        const alice = await createTestCreator(admin, aliceEmail, password);
        const bob = await createTestCreator(admin, bobEmail, password);
        createdIds.push(alice.id, bob.id);

        const aliceClient = await signIn(url!, anonKey!, aliceEmail, password);
        const bobClient = await signIn(url!, anonKey!, bobEmail, password);

        const aliceService = createSonderService({
          repo: new SupabaseRepository(aliceClient),
        });
        const bobService = createSonderService({
          repo: new SupabaseRepository(bobClient),
        });

        // Profiles are created through the same use-case seam as production.
        const aliceProfile = await aliceService.ensureProfile({
          id: alice.id,
          email: aliceEmail,
          name: "Alice",
        });
        const bobProfile = await bobService.ensureProfile({
          id: bob.id,
          email: bobEmail,
          name: "Bob",
        });
        expect(aliceProfile.id).toBe(alice.id);
        expect(bobProfile.id).toBe(bob.id);

        // Bob only ever sees his own profile.
        expect(await bobService.getProfile(bob.id)).toEqual(bobProfile);
        expect(await bobService.getProfile(alice.id)).toBeNull();

        // Bob cannot update Alice's profile through the service seam.
        await expect(
          bobService.updateAnswers(alice.id, {
            language: "French",
            answers: { q1: "Intrusion" },
          }),
        ).rejects.toBeInstanceOf(NotFoundError);

        // Alice's profile is untouched.
        const aliceAfterAttempt = await aliceService.getProfile(alice.id);
        expect(aliceAfterAttempt?.language).toBe("match_answers");
        expect(aliceAfterAttempt?.answers.q1).toBe("");

        // Alice can update her own profile.
        const updated = await aliceService.updateAnswers(alice.id, {
          language: "Spanish",
          answers: { q1: "Alice's work" },
        });
        expect(updated.language).toBe("Spanish");
        expect(updated.answers.q1).toBe("Alice's work");

        // Direct table access is also scoped: Bob cannot insert a Content
        // Direction owned by Alice, and cannot read Alice's rows.
        const bobForbiddenInsert = await bobClient
          .from("content_directions")
          .insert({
            creator_id: alice.id,
            name: "Intrusion",
            description: "Should be rejected by RLS.",
          })
          .select("id");
        expect(bobForbiddenInsert.error).not.toBeNull();

        const aliceDirection = await aliceClient
          .from("content_directions")
          .insert({
            creator_id: alice.id,
            name: "Alice's lane",
            description: "Alice owns this Content Direction.",
          })
          .select("id")
          .single();
        expect(aliceDirection.error).toBeNull();

        const bobVisibleDirections = await bobClient
          .from("content_directions")
          .select("id");
        expect(bobVisibleDirections.error).toBeNull();
        expect(bobVisibleDirections.data ?? []).toEqual([]);

        const bobVisibleProfiles = await bobClient
          .from("profiles")
          .select("id");
        expect(bobVisibleProfiles.error).toBeNull();
        expect(bobVisibleProfiles.data).toEqual([{ id: bob.id }]);
      } finally {
        for (const id of createdIds) {
          await admin.auth.admin.deleteUser(id);
        }
      }
    });
  },
);

async function createTestCreator(
  admin: SupabaseClient,
  email: string,
  password: string,
) {
  const result = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (result.error || !result.data.user) {
    throw result.error ?? new Error("Failed to create test Creator.");
  }
  return result.data.user;
}

async function signIn(
  supabaseUrl: string,
  supabaseAnonKey: string,
  email: string,
  password: string,
) {
  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

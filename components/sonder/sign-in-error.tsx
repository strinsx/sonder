"use client";

import { useSearchParams } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";

const MESSAGES: Record<string, string> = {
  oauth_denied: "Google sign-in was cancelled. Try again when you are ready.",
  oauth_start: "We could not reach Google. Check your connection and try again.",
  callback_failed: "We could not finish signing you in. Please try again.",
  missing_code: "The sign-in response was incomplete. Please try again.",
  missing_email: "Your Google account did not share an email address.",
  profile_failed: "We could not prepare your Creator profile. Please try again.",
  local_mode: "This sign-in link is for production Google sign-in.",
};

export function SignInError() {
  const searchParams = useSearchParams();
  const code = searchParams.get("error");
  if (!code) return null;

  return (
    <Alert className="mt-3 border-destructive/20 bg-destructive/5">
      <AlertDescription className="text-sm text-foreground">
        {MESSAGES[code] ??
          "We could not sign you in with Google. Please try again."}
      </AlertDescription>
    </Alert>
  );
}

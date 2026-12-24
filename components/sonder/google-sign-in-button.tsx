"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";

import { GoogleIcon } from "@/components/sonder/google-icon";
import { Button } from "@/components/ui/button";

export function GoogleSignInButton() {
  const [connecting, setConnecting] = useState(false);

  return (
    <form
      action="/auth/sign-in"
      method="get"
      className="w-full"
      onSubmit={() => {
        if (!connecting) setConnecting(true);
      }}
    >
      <Button
        type="submit"
        size="lg"
        disabled={connecting}
        aria-busy={connecting}
        className="h-12 w-full rounded-xl bg-foreground px-4 text-sm font-semibold text-background shadow-[0_14px_28px_-16px_rgba(43,36,55,0.8)] hover:bg-foreground/90"
      >
        {connecting ? (
          <LoaderCircle className="size-[18px] animate-spin" />
        ) : (
          <GoogleIcon className="size-[18px]" />
        )}
        {connecting ? "Connecting to Google..." : "Continue with Google"}
      </Button>
    </form>
  );
}

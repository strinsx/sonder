import { redirect } from "next/navigation";

import { postAuthPath } from "@/lib/auth-routing";
import { getSessionUser } from "@/lib/auth";
import { getSonderService } from "@/lib/sonder/runtime";

export const instant = false;

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/sign-in");
  }

  const service = await getSonderService();
  const profile = await service.ensureProfile(user);
  redirect(postAuthPath(profile));
}

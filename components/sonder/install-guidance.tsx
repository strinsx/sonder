import { cn } from "@/lib/utils";
import {
  getInstallGuidance,
  type InstallPlatform,
} from "@/lib/sonder/install";

export function InstallGuidance({
  platform,
  showSteps = false,
  className,
}: {
  platform: InstallPlatform;
  showSteps?: boolean;
  className?: string;
}) {
  const guidance = getInstallGuidance(platform);

  return (
    <div
      data-testid="install-guidance"
      data-platform={platform}
      className={cn("text-xs leading-relaxed text-muted-foreground", className)}
    >
      <p>{guidance.summary}</p>
      {showSteps ? (
        <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 marker:text-primary">
          {guidance.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

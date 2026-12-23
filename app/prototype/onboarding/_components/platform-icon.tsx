import type { IconType } from "react-icons";
import {
  SiFacebook,
  SiInstagram,
  SiPinterest,
  SiThreads,
  SiTiktok,
  SiX,
  SiYoutube,
} from "react-icons/si";
import { FaLinkedin } from "react-icons/fa6";
import { Globe, Mail, PenLine } from "lucide-react";
import { cn } from "@/lib/utils";

const PLATFORM_ICONS: Record<string, IconType | typeof Globe> = {
  instagram: SiInstagram,
  tiktok: SiTiktok,
  youtube: SiYoutube,
  linkedin: FaLinkedin,
  x: SiX,
  facebook: SiFacebook,
  threads: SiThreads,
  pinterest: SiPinterest,
  newsletter: Mail,
  blog: PenLine,
};

export function PlatformIcon({
  platform,
  className,
}: {
  platform: string;
  className?: string;
}) {
  const Icon = PLATFORM_ICONS[platform.trim().toLowerCase()] ?? Globe;
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden="true" />;
}

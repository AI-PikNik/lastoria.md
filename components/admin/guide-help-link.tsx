"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp } from "lucide-react";
import { guideAnchorFor } from "@/lib/guide";
import { useAdminLocale, useAdminT } from "./admin-i18n";

/** «?» в шапке: руководство, открытое на разделе о текущей странице */
export function GuideHelpLink() {
  const pathname = usePathname();
  const locale = useAdminLocale();
  const tt = useAdminT();
  const anchor = guideAnchorFor(pathname, locale);
  return (
    <Link
      href={`/admin/guide${anchor ? `#${anchor}` : ""}`}
      className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
      title={tt("Руководство: как работать на этой странице")}
      aria-label={tt("Руководство: как работать на этой странице")}
    >
      <CircleHelp className="size-5" />
    </Link>
  );
}

import { requireModule } from "@/lib/auth-guard";
import { getSettings } from "@/lib/settings";
import { parseEffects } from "@/lib/effects";
import { getAdminT } from "@/lib/admin-i18n/server";
import { EffectsForm } from "@/components/admin/effects-form";

export const metadata = { title: "Оформление" };

/** Модули оформления сайта: каждый включается отдельно (сейчас — снежинки) */
export default async function AppearancePage() {
  await requireModule("appearance");
  const tt = await getAdminT();
  const settings = await getSettings();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Оформление сайта")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {tt("Сезонные модули оформления. Каждый включается отдельно и работает только в своём периоде — после праздников выключать вручную не нужно.")}
        </p>
      </div>
      <EffectsForm initial={parseEffects(settings.effects)} />
    </div>
  );
}

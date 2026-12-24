import { requireModule } from "@/lib/auth-guard";
import { BackButton } from "@/components/admin/back-button";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCategoryOptions, getProductOptions } from "@/lib/admin-data";
import { toNumber } from "@/lib/format";
import { PromoForm } from "@/components/admin/promo-form";
import { getAdminT } from "@/lib/admin-i18n/server";

export default async function EditPromoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireModule("promos");
  const tt = await getAdminT();
  const { id } = await params;
  const [promo, products, categories] = await Promise.all([
    prisma.promo.findUnique({ where: { id } }),
    getProductOptions(),
    getCategoryOptions(),
  ]);

  if (!promo) notFound();

  return (
    <div className="space-y-6">
      <BackButton fallback="/admin/promos" label={tt("Все промо")} />
      <h1 className="font-display text-2xl font-bold">{tt("Редактирование промо")}</h1>
      <PromoForm
        products={products}
        categories={categories}
        promo={{
          id: promo.id,
          name: promo.name,
          publicNames: promo.publicNames,
          code: promo.code,
          type: promo.type,
          value: toNumber(promo.value),
          scope: promo.scope,
          targetIds: Array.isArray(promo.targetIds) ? (promo.targetIds as unknown as string[]) : [],
          bundleQty: promo.bundleQty,
          minOrderAmount: promo.minOrderAmount ? toNumber(promo.minOrderAmount) : null,
          startsAt: promo.startsAt.toISOString(),
          endsAt: promo.endsAt.toISOString(),
          isActive: promo.isActive,
          stackable: promo.stackable,
          channel: promo.channel,
          staffRoles: Array.isArray(promo.staffRoles) ? (promo.staffRoles as string[]) : [],
          maxUses: promo.maxUses,
          onePerPhone: promo.onePerPhone,
          linkOnly: promo.linkOnly,
          showOnSite: promo.showOnSite,
          descriptions: promo.descriptions,
          imageUrl: promo.imageUrl,
        }}
      />
    </div>
  );
}

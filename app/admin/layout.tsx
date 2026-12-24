import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getIconSources, iconMetadata } from "@/lib/favicon";
import { Toaster } from "sonner";
import "../globals.css";
import { fontVariables } from "@/theme/fonts";
import { ConfirmHost } from "@/components/admin/confirm-dialog";
import { AdminI18nProvider } from "@/components/admin/admin-i18n";
import { adminDictionary, getAdminLocale } from "@/lib/admin-i18n/server";

/**
 * resizes-content: на телефоне клавиатура уменьшает область страницы — окна (диалоги)
 * помещаются над клавиатурой, а не уходят под неё
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { default: "Админ-панель La Storia", template: "%s | Админка La Storia" },
    robots: { index: false, follow: false },
    icons: iconMetadata(await getIconSources()),
  };
}

/** Корневой лейаут админки: язык сотрудника (русский или английский), нейтральная плотная тема */
export default async function AdminRootLayout({ children }: { children: ReactNode }) {
  const locale = await getAdminLocale();
  return (
    <html lang={locale} className={`${fontVariables} h-full antialiased`}>
      <body data-theme="admin" className="min-h-full bg-background font-sans text-[0.9375rem] text-foreground">
        <AdminI18nProvider locale={locale} dictionary={adminDictionary(locale)}>
          {children}
          <Toaster richColors position="top-center" closeButton />
          <ConfirmHost />
        </AdminI18nProvider>
      </body>
    </html>
  );
}

"use client";

import * as React from "react";
import { OrderHoursEditor } from "@/components/admin/order-hours-editor";
import type { OrderHours } from "@/lib/order-hours";
import type { FooterLayout } from "@/lib/footer-layout";
import { FooterLayoutEditor } from "@/components/admin/footer-layout-editor";
import Image from "@/components/ui/safe-image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Loader2, X } from "lucide-react";
import { updateSettings, uploadBrandAsset } from "@/lib/actions/settings";
import { countWords } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { LocalizedFields, type LocalizedValue } from "./localized-fields";
import { ConnectBotButton, GroupTestButton } from "./staff-notify-form";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface SettingsFormValues {
  restaurantName: string;
  restaurantPhone: string;
  restaurantAddress: string;
  restaurantEmail: string;
  workingHours: LocalizedValue;
  minOrderAmount: string;
  orderHours: OrderHours;
  footerLayout: FooterLayout;
  seoTitles: LocalizedValue;
  seoDescriptions: LocalizedValue;
  shortAnswers: LocalizedValue;
  telegramChatId: string;
  telegramThreadId: string;
  telegramStockThreadId: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  faviconSmallUrl: string | null;
  heroImageUrl: string | null;
  geoLat: string;
  geoLng: string;
  cookieBannerEnabled: boolean;
  ageGateOnEnter: boolean;
  homeShowShortAnswer: boolean;
  homeShowStory: boolean;
  homeShowInfo: boolean;
  receiptWidth: number;
  receiptFooter: string;
  receiptShiftMm: string;
  receiptClientCopy: boolean;
  analyticsId: string;
  returnPolicy: "NONE" | "NOT_PERMITTED";
  copyright: LocalizedValue;
}

export function SettingsForm({ initial }: { initial: SettingsFormValues }) {
  const tt = useAdminT();
  const router = useRouter();
  const [v, setV] = React.useState(initial);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  const set = <K extends keyof SettingsFormValues>(key: K, value: SettingsFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    const result = await updateSettings({
      ...v,
      geoLat: v.geoLat === "" ? null : v.geoLat,
      geoLng: v.geoLng === "" ? null : v.geoLng,
    });
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(tt(result.error ?? "Проверьте форму"));
      return;
    }
    setErrors({});
    toast.success(tt("Настройки сохранены — сайт обновлён"));
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Section title={tt("Ресторан")} description={tt("Название, телефон и адрес показываются в шапке, подвале, на странице «Контакты» и в разметке для поисковиков.")}>
        <div className="grid gap-4 md:grid-cols-2">
          <Text label={tt("Название")} value={v.restaurantName} onChange={(x) => set("restaurantName", x)} error={errors.restaurantName} />
          <Text label={tt("Телефон")} value={v.restaurantPhone} onChange={(x) => set("restaurantPhone", x)} error={errors.restaurantPhone} placeholder="+373 22 000 000" />
          <Text label={tt("Адрес (для самовывоза и контактов)")} value={v.restaurantAddress} onChange={(x) => set("restaurantAddress", x)} error={errors.restaurantAddress} />
          <Text label={tt("Email (необязательно)")} value={v.restaurantEmail} onChange={(x) => set("restaurantEmail", x)} error={errors.restaurantEmail} />
          <Text label={tt("Минимальная сумма заказа, MDL")} type="number" value={v.minOrderAmount} onChange={(x) => set("minOrderAmount", x)} />
          <div className="grid grid-cols-2 gap-3">
            <Text label={tt("Широта (карта)")} value={v.geoLat} onChange={(x) => set("geoLat", x)} placeholder="47.0245" />
            <Text label={tt("Долгота (карта)")} value={v.geoLng} onChange={(x) => set("geoLng", x)} placeholder="28.8322" />
          </div>
        </div>
        <LocalizedFields id="hours" label={tt("Часы работы")} value={v.workingHours} onChange={(x) => set("workingHours", x)} placeholder="Zilnic, 10:00–22:00" />
      </Section>

      <Section title={tt("Приём заказов на сайте")} description={tt("Ночью и в выходные сайт может не принимать заказы — чтобы к открытию не копились заказы, которые некому готовить.")}>
        <OrderHoursEditor value={v.orderHours} onChange={(x) => set("orderHours", x)} />
      </Section>

      <Section title={tt("Бренд: логотип, иконка, главная картинка")} description={tt("Если логотип не загружен — в шапке показывается текстовый логотип темы.")}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <BrandUpload
            label={tt("Логотип (PNG/SVG, прозрачный фон)")}
            hint={tt("Показывается в шапке сайта вместо текстового логотипа. Лучше горизонтальный PNG или SVG с прозрачным фоном, шириной от 400 px.")}
            kind="logo"
            value={v.logoUrl}
            onChange={(x) => set("logoUrl", x)}
          />
          <BrandUpload
            label={tt("Иконка сайта (квадрат от 512×512, PNG/SVG)")}
            hint={tt("Из неё сайт сам делает все размеры: iPhone (180), Android и приложение (192, 512), а если нет упрощённой иконки — и вкладку (16, 32, 48, favicon.ico).")}
            kind="favicon"
            value={v.faviconUrl}
            onChange={(x) => set("faviconUrl", x)}
          />
          <BrandUpload
            label={tt("Упрощённая иконка вкладки (необязательно)")}
            hint={tt("Простой знак без мелкого текста — буква, монограмма, лимон: во вкладке он 16×16 px, и полный логотип там не читается. Квадрат от 32×32, лучше 64×64 и больше.")}
            kind="faviconSmall"
            value={v.faviconSmallUrl}
            onChange={(x) => set("faviconSmallUrl", x)}
          />
          <BrandUpload
            label={tt("Картинка на главной (по умолчанию — постер)")}
            hint={tt("Большая картинка на первом экране главной страницы. JPG, PNG или WEBP шириной от 1200 px — сайт сам уменьшит её для телефонов.")}
            kind="hero"
            value={v.heroImageUrl}
            onChange={(x) => set("heroImageUrl", x)}
          />
        </div>
        <IconPreview main={v.faviconUrl} small={v.faviconSmallUrl} />
      </Section>

      <Section title={tt("SEO по умолчанию")} description={tt("Заголовок и описание главной страницы на каждом языке. Пустой язык → румынский.")}>
        <LocalizedFields id="seoTitles" label={tt("SEO-заголовок главной (до 60 символов)")} value={v.seoTitles} onChange={(x) => set("seoTitles", x)} maxLength={200} />
        <LocalizedFields id="seoDescriptions" label={tt("SEO-описание (70–160 символов)")} value={v.seoDescriptions} onChange={(x) => set("seoDescriptions", x)} multiline rows={3} maxLength={500} />
        <LocalizedFields
          id="shortAnswers"
          label={tt("«Короткий ответ» на главной (40–80 слов)")}
          hint={tt("Кто вы, что продаёте, где, часы, как заказать — без выдумок. Пусто — собирается автоматически из настроек. Сейчас: {0}", { 0: (["ro", "ru", "en", "it"] as const)
            .map((l) => `${l.toUpperCase()} ${countWords(v.shortAnswers[l])} сл.`)
            .join(" · ") })}
          value={v.shortAnswers}
          onChange={(x) => set("shortAnswers", x)}
          multiline
          rows={4}
          maxLength={1500}
        />
      </Section>

      <Section
        title={tt("Подвал сайта")}
        description={tt("Две колонки ссылок под контактами: на компьютере — рядом с контактами, на телефоне — рядом друг с другом. Здесь — порядок страниц, в какой колонке каждая, какие показывать и заголовки колонок.")}
      >
        <FooterLayoutEditor value={v.footerLayout} onChange={(x) => set("footerLayout", x)} />
      </Section>

      <Section
        title={tt("Подвал: копирайт")}
        description={tt("Строка в самом низу каждой страницы. {year} заменяется текущим годом, {name} — названием ресторана. Пустое поле — стандартный текст «© {year} {name}. Все права защищены.» на языке страницы.")}
      >
        <LocalizedFields
          id="copyright"
          label={tt("Текст копирайта")}
          value={v.copyright}
          onChange={(x) => set("copyright", x)}
          maxLength={300}
          placeholder="© {year} {name}. Toate drepturile rezervate."
        />
      </Section>

      <Section
        title={tt("Служебный чек")}
        description={tt("Бланк для кухни и курьера (не фискальный чек). Автопечать после подтверждения включается на каждом устройстве отдельно: значок 🖨 в шапке админки.")}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm font-medium">
            {tt("Ширина ленты принтера")}
            <NativeSelect value={String(v.receiptWidth)} onChange={(e) => set("receiptWidth", Number(e.target.value))}>
              <option value="80">{tt("80 мм (стандарт)")}</option>
              <option value="58">{tt("58 мм (узкая)")}</option>
            </NativeSelect>
          </label>
          <Text label={tt("Строка внизу чека (необязательно)")} value={v.receiptFooter} onChange={(x) => set("receiptFooter", x)} placeholder={tt("Спасибо! Wi-Fi: LaStoria / пароль…")} />
          <Text
            label={tt("Сдвиг печати вправо, мм (0 — без сдвига)")}
            type="number"
            value={v.receiptShiftMm}
            onChange={(x) => set("receiptShiftMm", x)}
            placeholder="0"
            error={errors.receiptShiftMm}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {tt("Если справа на чеке поле заметно шире, чем слева, — головка принтера смещена: впишите половину разницы (например, слева 2 мм, справа 7 мм → 2.5). Действует на всех устройствах.")}
        </p>
        <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3 text-sm">
          <span>
            <span className="font-medium">{tt("Печатать копию для клиента")}</span>
            <span className="block text-xs text-muted-foreground">
              {tt("Вторая копия чека: без комментария для кухни, с QR-кодом на страницу заказа (статус, состав). Первая копия — «КУХНЯ», с комментарием. Каждая копия отрезается отдельно.")}
            </span>
          </span>
          <Switch checked={v.receiptClientCopy} onCheckedChange={(x) => set("receiptClientCopy", x)} />
        </label>
      </Section>

      <Section
        title={tt("Уведомления")}
        description={tt("Токен Telegram-бота и SMTP-почта задаются в файле .env (см. README). Здесь — общий чат для всех. Личные уведомления каждый сотрудник настраивает в «Мои уведомления».")}
      >
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/50 p-3 text-sm">
          <ConnectBotButton />
          <span className="text-muted-foreground">{tt("Один раз после установки токена: тогда сотрудники смогут подключать Telegram кнопкой.")}</span>
        </div>
        {/* items-end: подписи разной длины переносятся, а поля стоят на одной линии */}
        <div className="grid items-end gap-4 md:grid-cols-3">
          <Text label={tt("Общий чат: chat ID (пусто — из .env)")} value={v.telegramChatId} onChange={(x) => set("telegramChatId", x)} placeholder="-1001234567890" error={errors.telegramChatId} />
          <Text label={tt("Тема для заказов (номер)")} value={v.telegramThreadId} onChange={(x) => set("telegramThreadId", x)} placeholder={tt("пусто — общая лента")} error={errors.telegramThreadId} />
          <Text label={tt("Тема для «Пора закупить» (номер)")} value={v.telegramStockThreadId} onChange={(x) => set("telegramStockThreadId", x)} placeholder={tt("пусто — как для заказов")} error={errors.telegramStockThreadId} />
        </div>
        <div className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
          <p>
            <b>{tt("Группа с темами:")}</b> {tt("добавьте бота в группу, откройте нужную тему и отправьте команду")}{" "}<code>/chatid</code> {tt("— бот ответит chat ID группы и номер темы. Впишите их сюда, сохраните и нажмите «Проверить общий чат».")}
          </p>
          <GroupTestButton chatId={v.telegramChatId} threadId={v.telegramThreadId} stockThreadId={v.telegramStockThreadId} />
          <p className="text-xs text-muted-foreground">{tt("Отправитель писем —")}{" "}<code>EMAIL_FROM</code> {tt("в .env (README, раздел 2).")}</p>
        </div>
      </Section>

      <Section
        title={tt("Главная страница: блоки")}
        description={tt("Какие дополнительные блоки показывать на главной. Тексты блоков меняются в «Тексты страниц → Главная», группы меню — в «Группы товаров» (переключатель «На главной»).")}
      >
        {(
          [
            ["homeShowShortAnswer", "«Короткий ответ» под первым экраном", "Абзац о ресторане, доставке и оплате (текст — выше, в блоке SEO). Те же сведения есть на странице «Доставка» и в /llms.txt"],
            ["homeShowStory", "«История La Storia»", "Блок с историей после «Акций»; про ресторан подробнее — на странице «О нас»"],
            ["homeShowInfo", "Карточки «Доставка / Самовывоз / Оплата» внизу", "Три карточки со ссылкой на страницу доставки"],
          ] as const
        ).map(([key, title, hint]) => (
          <label key={key} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
            <span>
              <span className="font-medium">{tt(title)}</span>
              <span className="block text-xs text-muted-foreground">{tt(hint)}</span>
            </span>
            <Switch checked={v[key]} onCheckedChange={(x) => set(key, x)} />
          </label>
        ))}
      </Section>

      <Section
        title={tt("Алкоголь 18+")}
        description={tt("При оформлении заказа с алкоголем покупатель всегда отмечает «Мне есть 18 лет» (без этого заказ не создаётся), а оператор видит пометку 18+ в заказе.")}
      >
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
          <span>
            <span className="font-medium">{tt("Дополнительно спрашивать возраст при входе в раздел «Алкоголь»")}</span>
            <span className="block text-xs text-muted-foreground">{tt("Окно «Вам есть 18 лет?» на страницах группы и товаров 18+")}</span>
          </span>
          <Switch checked={v.ageGateOnEnter} onCheckedChange={(x) => set("ageGateOnEnter", x)} />
        </label>
      </Section>

      <Section title={tt("Cookies и аналитика")} description={tt("Аналитика подключается только после того, как посетитель нажал «Принять» в cookie-баннере.")}>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
          <span>
            <span className="font-medium">{tt("Показывать cookie-баннер")}</span>
            <span className="block text-xs text-muted-foreground">{tt("Без баннера аналитика не включится ни у кого")}</span>
          </span>
          <Switch checked={v.cookieBannerEnabled} onCheckedChange={(x) => set("cookieBannerEnabled", x)} />
        </label>
        <Text label={tt("Google Analytics ID (необязательно)")} value={v.analyticsId} onChange={(x) => set("analyticsId", x.toUpperCase())} error={errors.analyticsId} placeholder="G-XXXXXXXXXX" />
      </Section>

      <Section
        title={tt("Google: описания товаров")}
        description={tt("Разметка товаров для поиска Google. Стоимость доставки берётся из «Доставки» (самый дешёвый район). Политику возврата укажите, только если она действительно такая — это заявление для покупателей.")}
      >
        <label className="block space-y-1 text-sm font-medium">
          {tt("Возврат товара")}
          <NativeSelect value={v.returnPolicy} onChange={(e) => set("returnPolicy", e.target.value as SettingsFormValues["returnPolicy"])}>
            <option value="NONE">{tt("Не указывать")}</option>
            <option value="NOT_PERMITTED">{tt("Возврат не принимается (продукты питания)")}</option>
          </NativeSelect>
        </label>
      </Section>

      <div className="sticky bottom-0 z-10 flex justify-end border-t border-border bg-background/95 py-3 backdrop-blur">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? tt("Сохранение…") : tt("Сохранить настройки")}
        </Button>
      </div>
    </form>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Text({
  label,
  value,
  onChange,
  error,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  placeholder?: string;
}) {
  const tt = useAdminT();
  return (
    <label className="block space-y-1 text-sm font-medium">
      {label}
      <Input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {error && <span className="block text-xs text-destructive">{tt(error)}</span>}
    </label>
  );
}

/**
 * Как иконка будет выглядеть во вкладке и на телефоне. Показывает уменьшенные
 * копии прямо из загруженных файлов (браузер уменьшает так же, как сервер).
 */
function IconPreview({ main, small }: { main: string | null; small: string | null }) {
  const tt = useAdminT();
  const tab = small ?? main;
  if (!main && !small) return null;
  return (
    <div className="flex flex-wrap items-end gap-4 rounded-lg border border-dashed border-border-strong p-3 text-xs text-muted-foreground">
      <span className="w-full font-medium text-foreground">{tt("Как будет выглядеть")}</span>
      {tab &&
        [16, 32, 48].map((size) => (
          <span key={size} className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- точный размер без оптимизации */}
            <img src={tab} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: "contain" }} />
            {size}
          </span>
        ))}
      {main &&
        [180, 192].map((size) => (
          <span key={size} className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- точный размер без оптимизации */}
            <img src={main} alt="" width={64} height={64} className="rounded-xl bg-[#f6ebd8]" style={{ width: 64, height: 64, objectFit: "contain" }} />
            {size === 180 ? "iPhone" : "Android"}
          </span>
        ))}
    </div>
  );
}

function BrandUpload({
  label,
  hint,
  kind,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  kind: "logo" | "favicon" | "faviconSmall" | "hero";
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const tt = useAdminT();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [pending, setPending] = React.useState(false);

  const upload = async (file: File) => {
    setPending(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", kind);
    const result = await uploadBrandAsset(formData);
    setPending(false);
    if (!result.ok || !result.url) {
      toast.error(tt(result.error ?? "Не удалось загрузить"));
      return;
    }
    onChange(result.url);
    toast.success(tt("Файл загружен. Нажмите «Сохранить настройки»."));
  };

  return (
    // Подписи разной длины — картинка и кнопки прижаты к низу, чтобы карточки в ряду совпадали
    <div className="flex h-full flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex-1 space-y-1">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="relative flex h-28 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
        {value ? (
          <Image src={value} alt="" fill sizes="300px" className={kind === "hero" ? "object-cover" : "object-contain p-2"} unoptimized={value.endsWith(".svg") || value.endsWith(".ico")} />
        ) : (
          <span className="text-xs text-muted-foreground">{tt("не загружено")}</span>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {value ? tt("Заменить") : tt("Загрузить")}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            <X /> {tt("Сбросить")}
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={
          kind === "hero"
            ? "image/jpeg,image/png,image/webp"
            : kind === "logo"
              ? "image/jpeg,image/png,image/webp,image/svg+xml,image/x-icon,.ico"
              : "image/jpeg,image/png,image/webp,image/svg+xml"
        }
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

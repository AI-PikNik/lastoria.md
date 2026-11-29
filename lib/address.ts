/**
 * Адрес доставки по частям: улица и дом обязательны, остальное — по желанию.
 * Код домофона виден только сотрудникам: в письмах и на странице заказа
 * для клиента его нет.
 */
export const ADDRESS_FIELDS = ["street", "house", "apartment", "entrance", "floor", "intercom"] as const;
export type AddressField = (typeof ADDRESS_FIELDS)[number];
export type AddressParts = Partial<Record<AddressField, string | null>>;
/** Все части строками — для форм */
export type AddressValue = Record<AddressField, string>;

export const emptyAddress = (): AddressValue => ({ street: "", house: "", apartment: "", entrance: "", floor: "", intercom: "" });

/** Короткие подписи для строки адреса на разных языках */
export interface AddressLabels {
  apartment: string;
  entrance: string;
  floor: string;
  intercom: string;
}

export const ADDRESS_LABELS_RU: AddressLabels = { apartment: "кв.", entrance: "подъезд", floor: "этаж", intercom: "домофон" };

const clean = (v: string | null | undefined) => (v ?? "").trim();

/** «ул. Штефан чел Маре 1, кв. 12, подъезд 2, этаж 3[, домофон 12К]» — пустые части пропускаются */
export function formatAddress(
  parts: AddressParts,
  labels: AddressLabels = ADDRESS_LABELS_RU,
  options: { intercom?: boolean } = {}
): string {
  const head = [clean(parts.street), clean(parts.house)].filter(Boolean).join(" ");
  const tail: string[] = [];
  if (clean(parts.apartment)) tail.push(`${labels.apartment} ${clean(parts.apartment)}`);
  if (clean(parts.entrance)) tail.push(`${labels.entrance} ${clean(parts.entrance)}`);
  if (clean(parts.floor)) tail.push(`${labels.floor} ${clean(parts.floor)}`);
  if (options.intercom && clean(parts.intercom)) tail.push(`${labels.intercom} ${clean(parts.intercom)}`);
  return [head, ...tail].filter(Boolean).join(", ");
}

/** Поля заказа ↔ части адреса */
export interface OrderAddressColumns {
  address: string | null;
  addressStreet: string | null;
  addressHouse: string | null;
  addressApartment: string | null;
  addressEntrance: string | null;
  addressFloor: string | null;
  addressIntercom: string | null;
}

export function addressColumns(parts: AddressParts | null): OrderAddressColumns {
  const v = (key: AddressField) => (parts && clean(parts[key])) || null;
  return {
    address: parts ? formatAddress(parts) || null : null,
    addressStreet: v("street"),
    addressHouse: v("house"),
    addressApartment: v("apartment"),
    addressEntrance: v("entrance"),
    addressFloor: v("floor"),
    addressIntercom: v("intercom"),
  };
}

export function addressPartsOf(order: Partial<OrderAddressColumns>): AddressParts {
  return {
    street: order.addressStreet ?? "",
    house: order.addressHouse ?? "",
    apartment: order.addressApartment ?? "",
    entrance: order.addressEntrance ?? "",
    floor: order.addressFloor ?? "",
    intercom: order.addressIntercom ?? "",
  };
}

/** Адрес заказа для показа: по частям, а у старых заказов — строкой как была */
export function orderAddressText(
  order: Partial<OrderAddressColumns>,
  labels: AddressLabels = ADDRESS_LABELS_RU,
  options: { intercom?: boolean } = {}
): string {
  if (order.addressStreet || order.addressHouse) return formatAddress(addressPartsOf(order), labels, options);
  return order.address ?? "";
}

import type { MessageKey } from "../i18n/messages";
import {
  apiFetch,
  listQuery,
  type ApiItemResponse,
  type ApiListResponse,
  type Condition,
  type ConditionGroup,
} from "./client";
import type {
  BodyType,
  Brand,
  Car,
  CarFile,
  CarModel,
  Location,
} from "./types";

const NEWEST = [{ selector: "listed_at", desc: true }];

export interface CarSearch {
  brandIds?: number[];
  modelId?: number;
  bodyTypeId?: number;
  bodyTypeIds?: number[];
  locationId?: number;
  dealerId?: number;
  yearFrom?: number;
  yearTo?: number;
  importedFrom?: number;
  importedTo?: number;
  /** In MNT. */
  priceMin?: number;
  priceMax?: number;
  fuelTypes?: string[];
  transmissions?: string[];
  /** In km. */
  mileageMin?: number;
  mileageMax?: number;
  steering?: string;
  /** Matched against brand and model names. */
  text?: string;
  sort?: CarSort;
  /** Featured ads ahead of the rest, each group in `sort` order. */
  featuredFirst?: boolean;
  page?: number;
  pageSize?: number;
}

export function searchConditions(s: CarSearch): (Condition | ConditionGroup)[] {
  const c: (Condition | ConditionGroup)[] = [["status", "=", "active"]];
  if (s.brandIds?.length) c.push(["brand_id", "in", s.brandIds]);
  if (s.modelId) c.push(["car_model_id", "=", s.modelId]);
  if (s.bodyTypeId) c.push(["body_type_id", "=", s.bodyTypeId]);
  if (s.bodyTypeIds?.length) c.push(["body_type_id", "in", s.bodyTypeIds]);
  if (s.locationId) c.push(["location_id", "=", s.locationId]);
  if (s.dealerId) c.push(["dealer_id", "=", s.dealerId]);
  if (s.yearFrom) c.push(["manufactured_year", ">=", s.yearFrom]);
  if (s.yearTo) c.push(["manufactured_year", "<=", s.yearTo]);
  if (s.importedFrom) c.push(["imported_year", ">=", s.importedFrom]);
  if (s.importedTo) c.push(["imported_year", "<=", s.importedTo]);
  if (s.priceMin) c.push(["price", ">=", s.priceMin]);
  if (s.priceMax) c.push(["price", "<=", s.priceMax]);
  if (s.fuelTypes?.length) c.push(["fuel_type", "in", s.fuelTypes]);
  if (s.transmissions?.length) c.push(["transmission", "in", s.transmissions]);
  if (s.mileageMin) c.push(["mileage", ">=", s.mileageMin]);
  if (s.mileageMax) c.push(["mileage", "<=", s.mileageMax]);
  if (s.steering) c.push(["steering", "=", s.steering]);
  const text = s.text?.trim();
  if (text)
    c.push([
      ["brand_name", "contains", text],
      "or",
      ["model_name", "contains", text],
    ]);
  return c;
}

export type CarSort = "new" | "old" | "priceAsc" | "priceDesc" | "views";

/** Sort menu on /cars, in display order. */
export const CAR_SORTS: { value: CarSort; label: MessageKey }[] = [
  { value: "new", label: "Шинэ нь эхэндээ" },
  { value: "old", label: "Хуучин нь эхэндээ" },
  { value: "priceAsc", label: "Үнэ өсөхөөр" },
  { value: "priceDesc", label: "Үнэ буурахаар" },
  { value: "views", label: "Их үзсэн" },
];

// `id` breaks ties so paging stays stable when values repeat.
const SORTS: Record<CarSort, { selector: string; desc: boolean }[]> = {
  // listed_at: a renewed ad counts as new again.
  new: [
    { selector: "listed_at", desc: true },
    { selector: "id", desc: true },
  ],
  old: [
    { selector: "listed_at", desc: false },
    { selector: "id", desc: false },
  ],
  priceAsc: [
    { selector: "price", desc: false },
    { selector: "id", desc: true },
  ],
  priceDesc: [
    { selector: "price", desc: true },
    { selector: "id", desc: true },
  ],
  views: [
    { selector: "view_count", desc: true },
    { selector: "id", desc: true },
  ],
};

export async function searchCars(s: CarSearch) {
  const pageSize = s.pageSize ?? 12;
  const res = await apiFetch<ApiListResponse<Car>>(
    `/web/base/vwCars${listQuery({
      filter: searchConditions(s),
      sort: s.featuredFirst
        ? [{ selector: "is_featured", desc: true }, ...SORTS[s.sort ?? "new"]]
        : SORTS[s.sort ?? "new"],
      take: pageSize,
      skip: ((s.page ?? 1) - 1) * pageSize,
    })}`,
  );
  return res.data;
}

export async function featuredCars(take = 6) {
  const res = await apiFetch<ApiListResponse<Car>>(
    `/web/base/vwCars${listQuery({
      filter: [
        ["status", "=", "active"],
        ["is_featured", "=", 1],
      ],
      sort: NEWEST,
      take,
    })}`,
  );
  if (res.data.rows.length) return res.data.rows;
  // No featured ads yet — show the newest instead so the section isn't empty.
  return (await searchCars({ pageSize: take })).rows;
}

/** Signed-in visitors' token lets the backend count their view once across devices and networks. */
const authHeaders = (token?: string | null) =>
  token ? { Authorization: `Bearer ${token}` } : undefined;

export async function getCar(id: number | string, token?: string | null) {
  const res = await apiFetch<ApiItemResponse<Car | null>>(
    `/web/base/vwCars/${id}`,
    { headers: authHeaders(token) },
  );
  return res.data;
}

/** Reveals the ad's phone number; the backend counts each visitor once per 6 hours. */
export async function revealPhone(carId: number, token?: string | null) {
  const res = await apiFetch<
    ApiItemResponse<{ phone: string | null; phone_view_count: number }>
  >(`/web/cars/${carId}/phone-view`, {
    method: "POST",
    headers: authHeaders(token),
  });
  return res.data;
}

export async function getCarFiles(carId: number) {
  const res = await apiFetch<ApiListResponse<CarFile>>(
    `/web/base/allFiles${listQuery({ filter: [["data_id", "=", carId]] })}`,
  );
  return [...res.data.rows].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id,
  );
}

export async function getBrands() {
  const res = await apiFetch<ApiListResponse<Brand>>("/web/base/vwBrands");
  return [...res.data.rows].sort(
    (a, b) =>
      (a.sort_order ?? 999) - (b.sort_order ?? 999) ||
      a.name.localeCompare(b.name),
  );
}

/** Alphabetical, with the "Other" catch-all model last. */
const byModelName = (a: { name: string }, b: { name: string }) =>
  Number(a.name === "Other") - Number(b.name === "Other") ||
  a.name.localeCompare(b.name);

export async function getModels(brandId?: number) {
  const q = brandId ? listQuery({ filter: [["brand_id", "=", brandId]] }) : "";
  const res = await apiFetch<ApiListResponse<CarModel>>(
    `/web/base/carModels${q}`,
  );
  return [...res.data.rows].sort(byModelName);
}

/** Улаанбаатар first, then the aimags. */
export async function getLocations() {
  const res = await apiFetch<ApiListResponse<Location>>("/web/base/locations");
  return [...res.data.rows].sort(
    (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999),
  );
}

export async function getBodyTypes() {
  const res = await apiFetch<ApiListResponse<BodyType>>(
    "/web/base/vwBodyTypes",
  );
  return [...res.data.rows].sort(
    (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999),
  );
}

/** Active ads by id (the visitor's saved list), newest first. */
export async function getCarsByIds(ids: number[]) {
  if (!ids.length) return [];
  const res = await apiFetch<ApiListResponse<Car>>(
    `/web/base/vwCars${listQuery({ filter: [["id", "in", ids]], sort: NEWEST, take: ids.length })}`,
  );
  return res.data.rows;
}

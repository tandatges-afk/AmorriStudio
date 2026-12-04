/** Server-side Geoapify autocomplete. No persistent cache or customer database access. */
export type PlaceItem = {id: string; label: string; source: 'geoapify'};
type Result = {items: PlaceItem[]; code?: string; error?: string; status: number};
type Cached = {items: PlaceItem[]; expiresAt: number};
const TTL = 10 * 60_000;
const EMPTY_TTL = 60_000;
const MAX_CACHE = 256;
const DAY = 24 * 60 * 60_000;
const MAX_DAY = 2500;
const MAX_SECOND = 4;
const MAX_CONCURRENT = 4;
const URL_BASE = 'https://api.geoapify.com/v1/geocode/autocomplete';
const fail = (code: string, error: string, status: number): Result => ({items: [], code, error, status});
const manual = ' Bạn vẫn có thể nhập địa chỉ hoặc dán link Maps.';

export function normalizePlaceInput(raw: string) {
 return raw.trim().replace(/\s+/g, ' ').normalize('NFC');
}

export function parseGeoapifyResults(payload: unknown): PlaceItem[] {
 if (!payload || typeof payload !== 'object' || !('results' in payload) || !Array.isArray(payload.results)) {
  throw new Error('INVALID_RESPONSE');
 }
 const items: PlaceItem[] = [];
 const labels = new Set<string>(), ids = new Set<string>();
 for (const row of payload.results.slice(0, 30)) {
  if (!row || typeof row !== 'object' || typeof row.country_code !== 'string' || row.country_code.toLowerCase() !== 'vn') continue;
  if (typeof row.formatted !== 'string' || typeof row.place_id !== 'string') continue;
  const label = normalizePlaceInput(row.formatted), id = row.place_id.trim();
  if (!label || label.length > 500 || !id || id.length > 500 || /[\u0000-\u001f\u007f]/.test(label + id)) continue;
  const normalized = label.toLocaleLowerCase('vi');
  if (labels.has(normalized) || ids.has(id)) continue;
  labels.add(normalized); ids.add(id);
  items.push({id, label, source: 'geoapify'});
  if (items.length === 6) break;
 }
 return items;
}

/** Limits/cache are shared only within this Node process. Not a durable account quota. */
export function createPlacesProvider({fetcher = fetch, now = Date.now}: {fetcher?: typeof fetch; now?: () => number} = {}) {
 const cache = new Map<string, Cached>();
 const pending = new Map<string, Promise<Result>>();
 const calls: number[] = [];
 let active = 0;
 async function upstream(input: string, key: string): Promise<Result> {
  try {
   const url = new URL(URL_BASE);
   url.search = new URLSearchParams({text: input, lang: 'vi', filter: 'countrycode:vn', limit: '6', format: 'json', apiKey: key}).toString();
   const response = await fetcher(url, {method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5500), cache: 'no-store', headers: {Accept: 'application/json'}});
   if (!response.ok) {
    // Do not read/log the upstream body or URL: either could contain a key/address.
    if (response.status === 401 || response.status === 403) return fail('PLACES_INVALID_KEY', 'Geoapify từ chối API key.' + manual, 502);
    if (response.status === 429) return fail('PLACES_QUOTA', 'Geoapify đang giới hạn lượt tìm kiếm.' + manual, 429);
    if (response.status === 400) return fail('PLACES_INVALID_REQUEST', 'Geoapify không chấp nhận truy vấn.' + manual, 502);
    return fail('PLACES_UPSTREAM_ERROR', 'Dịch vụ gợi ý địa điểm tạm thời không khả dụng.' + manual, 502);
   }
   const items = parseGeoapifyResults(await response.json());
   return {items, status: 200};
  } catch (error) {
   const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
   return fail(timedOut ? 'PLACES_TIMEOUT' : 'PLACES_NETWORK_ERROR', 'Không thể tải gợi ý địa điểm.' + manual, 502);
  }
 }
 async function search(raw: string, apiKey: string): Promise<Result> {
  const input = normalizePlaceInput(raw), key = apiKey.trim();
  if (input.length < 3 || input.length > 160 || /https?:\/\/|[\u0000-\u001f\u007f]/i.test(input)) return {items: [], status: 200};
  if (!key) return fail('PLACES_MISSING_KEY', 'Chưa cấu hình dịch vụ gợi ý địa điểm.' + manual, 503);
  const at = now();
  // Keep only exact searches (case-insensitive, accent-preserving). No cross-query history exposed.
  const cacheKey = input.toLocaleLowerCase('vi');
  for (const [id, entry] of cache) if (entry.expiresAt <= at) cache.delete(id);
  const hit = cache.get(cacheKey);
  if (hit) {cache.delete(cacheKey); cache.set(cacheKey, hit); return {items: hit.items, status: 200};}
  const existing = pending.get(cacheKey);
  if (existing) return existing;
  while (calls.length && calls[0] <= at - DAY) calls.shift();
  if (calls.length >= MAX_DAY) return fail('PLACES_DAILY_LIMIT', 'Đã đạt giới hạn tìm kiếm trong 24 giờ.' + manual, 429);
  if (active >= MAX_CONCURRENT || calls.slice(-MAX_SECOND).filter(time => time > at - 1000).length >= MAX_SECOND) {
   return fail('PLACES_RATE_LIMIT', 'Đang có nhiều lượt tìm kiếm. Thử lại sau ít giây.' + manual, 429);
  }
  calls.push(at); active++;
  const job = upstream(input, key).then(result => {
   if (result.status === 200) {
    while (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, {items: result.items, expiresAt: now() + (result.items.length ? TTL : EMPTY_TTL)});
   }
   return result;
  }).finally(() => {active--; pending.delete(cacheKey);});
  pending.set(cacheKey, job);
  return job;
 }
 return {search};
}

export const geoapifyPlaces = createPlacesProvider();

/** Memory-only recent selections scoped to the current User object. Never stores typed addresses or booking records. */
export type LocationSuggestion = {id: string; label: string; source: 'geoapify'};
const recent = new WeakMap<object, LocationSuggestion[]>();
export function foldPlaceText(text: string) {
 return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi').trim().replace(/\s+/g, ' ');
}
export function rememberPlace(user: object, item: LocationSuggestion) {
 if (item.source !== 'geoapify' || !item.id || !item.label) return;
 const list = recent.get(user) || [];
 recent.set(user, [item, ...list.filter(old => old.id !== item.id && foldPlaceText(old.label) !== foldPlaceText(item.label))].slice(0, 20));
}
export function recentPlaces(user: object, query: string): LocationSuggestion[] {
 const normalized = foldPlaceText(query);
 if (normalized.length < 3) return [];
 const words = normalized.split(' ');
 return (recent.get(user) || []).filter(item => {
  const label = foldPlaceText(item.label);
  return words.every(word => label.includes(word));
 }).slice(0, 6);
}
export function mergePlaceSuggestions(local: LocationSuggestion[], remote: LocationSuggestion[]) {
 const labels = new Set<string>(), ids = new Set<string>();
 return [...local, ...remote].filter(item => {
  const label = foldPlaceText(item.label);
  if (ids.has(item.id) || labels.has(label)) return false;
  ids.add(item.id); labels.add(label); return true;
 }).slice(0, 6);
}

/** Display only. Product identity and stored base names never change. */
export function versionedDeliveryName(name, label) {
 const original=String(name??'').trim();
 const version=/^v([1-9]\d*)(?: \(bản gốc\))?$/i.exec(String(label??'').trim());
 if(!version)return original;
 const base=original.replace(/(?:\s+(?:[·–—-]\s*)?v[1-9]\d*)+$/i,'').trim()||original;
 return `${base} v${version[1]}`.trim();
}

import type {M5MediaScope} from './premiere-review-m5.mjs';
export type SeriesVersion={videoVersionId:string;versionLabel:string;totalFrames:number;previewFps:{numerator:number;denominator:number};publishedAt:number;storageObjectKey:string;mediaBytes:number;legacyOriginal?:boolean};
export function publishedSeries(values:unknown,scope:M5MediaScope):{legacy:boolean;rows:SeriesVersion[]};
export function publicSeries(values:unknown,scope:M5MediaScope):{legacyOriginal:boolean;versions:Omit<SeriesVersion,'storageObjectKey'|'mediaBytes'|'legacyOriginal'>[]};
export const ORIGINAL:string;

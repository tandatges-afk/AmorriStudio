import {projection} from '@/lib/domain/universe.mjs';import {json,readUniverse} from '@/lib/server/universe-store';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){try{return json(projection((await readUniverse()).state))}catch{return json({error:'Portfolio đang được cập nhật.'},503)}}

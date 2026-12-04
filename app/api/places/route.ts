import {NextResponse} from 'next/server';
import {authenticatedAdmin} from '@/lib/server/firebase-admin';
import {geoapifyPlaces} from '@/lib/server/geoapify-places';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: object, status = 200) => NextResponse.json(body, {
 status,
 headers: {'Cache-Control': 'private, no-store'},
});

/** Admin only. Never disclose the key, upstream body or search text in logs. */
export async function GET(request: Request) {
 const admin = await authenticatedAdmin(request).catch(() => null);
 if (!admin) return json({error: 'Chỉ Admin được tìm địa điểm'}, 403);
 return search(new URL(request.url).searchParams.get('input') || '');
}

/** New clients use a JSON body to keep search text out of typical URL access logs. */
export async function POST(request: Request) {
 const admin = await authenticatedAdmin(request).catch(() => null);
 if (!admin) return json({error: 'Chỉ Admin được tìm địa điểm'}, 403);
 const payload: unknown = await request.json().catch(() => null);
 if (!payload || typeof payload !== 'object' || !('input' in payload) || typeof payload.input !== 'string') return json({items: [], error: 'Truy vấn không hợp lệ'}, 400);
 return search(payload.input);
}

async function search(input: string) {
 const {status, ...body} = await geoapifyPlaces.search(input, process.env.GEOAPIFY_API_KEY || '');
 return json(body, status);
}

import { NextResponse } from 'next/server';

const API_BASE_URL =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('query') ?? '';
    const roomName = searchParams.get('room_name') ?? '';

    const target = new URL(`${API_BASE_URL}/memory/browse`);
    if (query) target.searchParams.set('query', query);
    if (roomName) target.searchParams.set('room_name', roomName);

    const response = await fetch(target, { cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      return NextResponse.json(
        { error: payload.detail || payload.error || 'Unable to load memory.' },
        { status: response.status }
      );
    }

    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load memory.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

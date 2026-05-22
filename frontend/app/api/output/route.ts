import { NextResponse } from 'next/server';

const API_BASE_URL =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const response = await fetch(`${API_BASE_URL}/generate-task-output-stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: body?.transcript || '',
        agent_response: body?.agent_response || '',
      }),
      cache: 'no-store',
    });

    if (!response.ok || !response.body) {
      const payload = await response.json().catch(() => ({}));
      return NextResponse.json(
        { error: payload.detail || payload.error || 'Unable to generate output.' },
        { status: response.status }
      );
    }

    return new Response(response.body, {
      status: response.status,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/event-stream',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to generate output.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

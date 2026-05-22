import { NextResponse } from 'next/server';

type FastApiTokenResponse = {
  token: string;
  url: string;
  room_name?: string;
  participant_name?: string;
};

type ConnectionDetails = {
  serverUrl: string;
  roomName: string;
  participantName: string;
  participantToken: string;
};

const API_BASE_URL =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const roomName = `voice_assistant_room_${crypto.randomUUID()}`;
    const participantName = `voice_assistant_user_${crypto.randomUUID()}`;

    const response = await fetch(`${API_BASE_URL}/get-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room_name: roomName,
        participant_name: participantName,
        agent_name: process.env.AGENT_NAME || process.env.NEXT_PUBLIC_AGENT_NAME || 'Sarah',
        room_config: body?.room_config,
      }),
      cache: 'no-store',
    });

    const payload = (await response.json().catch(() => ({}))) as Partial<FastApiTokenResponse> & {
      detail?: string;
    };

    if (!response.ok || !payload.token || !payload.url) {
      return NextResponse.json(
        { error: payload.detail || 'Unable to create LiveKit connection details.' },
        { status: response.status || 500 }
      );
    }

    const data: ConnectionDetails = {
      serverUrl: payload.url,
      roomName: payload.room_name || roomName,
      participantName: payload.participant_name || participantName,
      participantToken: payload.token,
    };

    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to create token.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

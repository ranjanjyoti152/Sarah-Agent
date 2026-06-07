'use client';

/**
 * Reads a Server-Sent Events stream from a fetch Response and invokes `onToken`
 * for each `event: token` payload. Throws on `event: error`. Shared by the notes
 * and task-output panels, which both proxy Gemini SSE through the FastAPI backend.
 */
export async function readSseTokens(response: Response, onToken: (token: string) => void) {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const event = chunk.match(/^event:\s*(.+)$/m)?.[1]?.trim();
      const data = chunk
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.replace(/^data:\s?/, ''))
        .join('\n');

      if (!data) continue;

      const payload = JSON.parse(data) as string | { detail?: string };
      if (event === 'error') {
        throw new Error(
          typeof payload === 'object' && payload?.detail ? payload.detail : 'Stream failed.'
        );
      }
      if (event === 'token' && typeof payload === 'string') {
        onToken(payload);
      }
    }
  }
}

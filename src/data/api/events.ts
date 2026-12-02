export interface WorkspaceChangeEvent {
  clinicId: string;
  collections: string[];
  revision: string;
}

export interface SubscribeOptions {
  token: string;
  clinicId: string;
  signal: AbortSignal;
  onEvent: (event: WorkspaceChangeEvent) => void;
  onError?: (error: Error) => void;
}

function authHeaders(token: string, clinicId: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Clinic-Id': clinicId,
    Accept: 'text/event-stream'
  };
}

/**
 * Suscripción a los eventos del workspace vía Server-Sent Events.
 *
 * Se usa `fetch` + `ReadableStream` en lugar de `EventSource` porque este último
 * no permite enviar el header `Authorization`, y el token de sesión vive solo en
 * memoria React (nunca en una cookie).
 */
export async function subscribeWorkspaceEvents(options: SubscribeOptions): Promise<void> {
  const { token, clinicId, signal, onEvent, onError } = options;

  const response = await fetch('/api/workspace/events', {
    headers: authHeaders(token, clinicId),
    signal
  });

  if (!response.ok || !response.body) {
    throw new Error(`No se pudo abrir el canal de eventos (HTTP ${response.status}).`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Los eventos SSE se separan por una línea en blanco.
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleRawEvent(rawEvent, onEvent);
        boundary = buffer.indexOf('\n\n');
      }
    }
  } catch (error) {
    if (signal.aborted) return;
    onError?.(error instanceof Error ? error : new Error('Canal de eventos interrumpido.'));
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // El stream ya pudo cerrarse; no es un error recuperable.
    }
  }
}

function handleRawEvent(raw: string, onEvent: (event: WorkspaceChangeEvent) => void): void {
  const lines = raw.split('\n');
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice('event:'.length).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trim());
    }
  }

  if (eventName !== 'workspace' || dataLines.length === 0) return;
  try {
    const parsed = JSON.parse(dataLines.join('\n')) as WorkspaceChangeEvent;
    if (parsed && Array.isArray(parsed.collections)) onEvent(parsed);
  } catch {
    // Un frame incompleto se descarta; el siguiente evento vuelve a intentarlo.
  }
}

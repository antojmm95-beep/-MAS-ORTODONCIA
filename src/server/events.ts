import { EventEmitter } from 'node:events';

export interface WorkspaceEvent {
  clinicId: string;
  collections: string[];
  revision: string;
}

/**
 * Bus de eventos en proceso para Server-Sent Events.
 *
 * Un solo contenedor `app` atiende a todos los navegadores de la clínica, así que
 * un emisor en memoria basta. Si en el futuro se levantan varias réplicas, este
 * mismo contrato se implementa con `LISTEN/NOTIFY` de PostgreSQL sin cambiar el
 * cliente.
 */
const emitter = new EventEmitter();
emitter.setMaxListeners(0);

function channelFor(clinicId: string): string {
  return `workspace:${clinicId}`;
}

export function publishWorkspaceEvent(event: WorkspaceEvent): void {
  if (event.collections.length === 0) return;
  emitter.emit(channelFor(event.clinicId), event);
}

export function subscribeWorkspaceEvents(
  clinicId: string,
  listener: (event: WorkspaceEvent) => void
): () => void {
  const channel = channelFor(clinicId);
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}

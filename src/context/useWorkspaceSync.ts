import { useEffect, useRef } from 'react';
import {
  syncWorkspace,
  type SyncResult
} from '../data/api/workspace';
import { persistRecordAssets } from '../utils/assetStorage';
import { beginWorkspaceWrite, endWorkspaceWrite } from './syncActivity';

export interface CollectionSyncOptions<T extends Record<string, unknown>> {
  collection: string;
  value: T[];
  token: string | null;
  clinicId: string;
  enabled: boolean;
  hydrateVersion: number;
  /** Datos que el servidor entregó para esta colección (undefined = no existía). */
  remote: T[] | undefined;
  setValue: (next: T[]) => void;
  onError?: (message: string) => void;
  onStatus?: (message: string) => void;
}

type ArrayUpdater<T> = (prev: T[]) => T[];

function recordId(record: Record<string, unknown>): string | null {
  return typeof record.id === 'string' && record.id.trim() ? record.id : null;
}

function sameRecord(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function toMap<T extends Record<string, unknown>>(records: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const record of records) {
    const id = recordId(record);
    if (id) map.set(id, record);
  }
  return map;
}

/**
 * Los setters que se pasan son los de `useState`, por lo que aceptan un updater
 * funcional. Usarlo evita que la subida (asíncrona) de una imagen pise una
 * edición concurrente que haya ocurrido mientras se subía el archivo.
 */
function updateArray<T>(setValue: (next: T[]) => void, updater: ArrayUpdater<T>): void {
  (setValue as unknown as (value: ArrayUpdater<T>) => void)(updater);
}

/**
 * Sincroniza una colección con PostgreSQL (vía /api/workspace/sync).
 *
 * - En la primera carga, si el servidor no tenía la colección, empuja lo local
 *   (migración transparente del navegador a la base central).
 * - Si el servidor ya tiene datos, esos datos mandan y reemplazan el estado.
 * - Cada cambio posterior se envía como diff (altas/ediciones/bajas).
 * - Los binarios se suben antes a MinIO/S3 y el registro en memoria se sustituye
 *   por la referencia firmada: el base64 nunca se queda en el navegador.
 */
export function useCollectionSync<T extends Record<string, unknown>>(
  options: CollectionSyncOptions<T>
) {
  const {
    collection,
    value,
    token,
    clinicId,
    enabled,
    hydrateVersion,
    remote,
    setValue,
    onError,
    onStatus
  } = options;

  const lastRef = useRef<Map<string, T>>(new Map());
  const hydratedRef = useRef(false);
  const skipNextRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const retryRef = useRef(0);

  // Hidratación: fija la referencia de lo que ya vive en el servidor.
  useEffect(() => {
    if (!token) return;
    lastRef.current = toMap(remote || []);
    hydratedRef.current = true;
    retryRef.current = 0;
    if (remote !== undefined) {
      skipNextRef.current = true;
      queueMicrotask(() => {
        skipNextRef.current = false;
      });
    }
    // `remote` cambia junto con hydrateVersion al cargar el workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrateVersion, token]);

  useEffect(() => {
    if (!enabled || !token || !hydratedRef.current) return;
    if (skipNextRef.current) {
      skipNextRef.current = false;
      return;
    }

    const current = toMap(value);
    const upserts: T[] = [];
    const deletedIds: string[] = [];

    current.forEach((record, id) => {
      if (!lastRef.current.has(id) || !sameRecord(lastRef.current.get(id), record)) {
        upserts.push(record);
      }
    });
    lastRef.current.forEach((_record, id) => {
      if (!current.has(id)) deletedIds.push(id);
    });

    if (upserts.length === 0 && deletedIds.length === 0) return;

    const previous = lastRef.current;
    lastRef.current = current;

    const flush = async () => {
      beginWorkspaceWrite();
      try {
        const sanitized = (await Promise.all(
          upserts.map((record) => persistRecordAssets(collection, record, token, clinicId))
        )) as T[];
        const result = await syncWorkspace(token, clinicId, {
          changes: [{ collection, upserts: sanitized, deletedIds }]
        });
        retryRef.current = 0;
        onStatus?.(`Sincronizado ${collection}`);
        applyServerState(sanitized, result);
      } catch (error) {
        lastRef.current = previous;
        if (retryRef.current < 5) {
          retryRef.current += 1;
          timerRef.current = setTimeout(() => {
            void flush();
          }, 1500 * retryRef.current);
        } else {
          onError?.(
            error instanceof Error
              ? `No se pudo guardar ${collection}: ${error.message}`
              : `No se pudo guardar ${collection}.`
          );
        }
      } finally {
        endWorkspaceWrite();
      }
    };

    /**
     * Devuelve al estado React los registros ya saneados (sin base64) y resuelve
     * los conflictos de clave natural que reportó el servidor.
     */
    const applyServerState = (sanitized: T[], result: SyncResult) => {
      const sanitizedById = new Map<string, T>();
      for (const record of sanitized) {
        const id = recordId(record);
        if (id) sanitizedById.set(id, record);
      }
      for (const [id, record] of sanitizedById) lastRef.current.set(id, record);

      const skippedIds = new Set(result.skipped.map((entry) => entry.id));
      const conflictById = new Map<string, T>();
      for (const canonical of result.conflicts) {
        const id = recordId(canonical);
        if (id) conflictById.set(id, canonical as T);
      }

      if (sanitizedById.size === 0 && skippedIds.size === 0 && conflictById.size === 0) return;

      // `lastRef` queda con el estado final, así el siguiente ciclo del efecto
      // no detecta diferencias y no reenvía nada. No hace falta una bandera de
      // "saltar una vez", que dependía del orden de los microtasks.
      updateArray<T>(setValue, (prev) => {
        const merged = prev
          .filter((record) => {
            const id = recordId(record);
            return !id || !skippedIds.has(id);
          })
          .map((record) => {
            const id = recordId(record);
            if (!id) return record;
            return sanitizedById.get(id) ?? record;
          });

        const existingIds = new Set(
          merged.map((record) => recordId(record)).filter((id): id is string => Boolean(id))
        );
        for (const [id, canonical] of conflictById) {
          const index = merged.findIndex((record) => recordId(record) === id);
          if (index >= 0) merged[index] = canonical;
          else if (!existingIds.has(id)) merged.unshift(canonical);
        }

        lastRef.current = toMap(merged);
        return merged;
      });
    };

    void queueRef.current.then(flush);
  }, [value, enabled, token, clinicId, collection, setValue, onError, onStatus]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);
}

export interface SingletonSyncOptions {
  keyName: string;
  value: unknown;
  token: string | null;
  clinicId: string;
  enabled: boolean;
  hydrateVersion: number;
  remote: unknown;
  setValue: (next: unknown) => void;
  onError?: (message: string) => void;
}

/** Componente puente: permite declarar N colecciones sin violar las reglas de hooks. */
export function CollectionSyncItem<T extends Record<string, unknown>>(
  props: CollectionSyncOptions<T>
) {
  useCollectionSync(props);
  return null;
}

export function SingletonSyncItem(props: SingletonSyncOptions) {
  useSingletonSync(props);
  return null;
}

/** Sincroniza un objeto único (configuración, permisos, odontogramas). */
export function useSingletonSync(options: SingletonSyncOptions) {
  const { keyName, value, token, clinicId, enabled, hydrateVersion, remote, setValue, onError } = options;
  const lastRef = useRef<string>('');
  const hydratedRef = useRef(false);
  const skipNextRef = useRef(false);
  const retryRef = useRef(0);

  useEffect(() => {
    if (!token) return;
    if (remote === undefined || remote === null) {
      lastRef.current = JSON.stringify(value);
      hydratedRef.current = true;
      skipNextRef.current = false;
      return;
    }
    lastRef.current = JSON.stringify(remote);
    hydratedRef.current = true;
    skipNextRef.current = true;
    queueMicrotask(() => {
      skipNextRef.current = false;
    });
    setValue(remote);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrateVersion, token]);

  useEffect(() => {
    if (!enabled || !token || !hydratedRef.current) return;
    if (skipNextRef.current) {
      skipNextRef.current = false;
      return;
    }
    const serialized = JSON.stringify(value);
    if (serialized === lastRef.current) return;
    lastRef.current = serialized;

    const flush = async () => {
      beginWorkspaceWrite();
      try {
        const sanitized = await persistRecordAssets(keyName, value as Record<string, unknown>, token, clinicId);
        await syncWorkspace(token, clinicId, { singletons: { [keyName]: sanitized } });
        retryRef.current = 0;

        // Si el logo/adjunto se subió, el estado conserva la URL y no el base64.
        if (JSON.stringify(sanitized) !== serialized) {
          lastRef.current = JSON.stringify(sanitized);
          skipNextRef.current = true;
          queueMicrotask(() => {
            skipNextRef.current = false;
          });
          setValue(sanitized);
        }
      } catch (error) {
        if (retryRef.current < 5) {
          retryRef.current += 1;
          setTimeout(() => void flush(), 1500 * retryRef.current);
        } else {
          onError?.(error instanceof Error ? error.message : `No se pudo guardar ${keyName}.`);
        }
      } finally {
        endWorkspaceWrite();
      }
    };
    void flush();
  }, [value, enabled, token, clinicId, keyName, setValue, onError]);
}

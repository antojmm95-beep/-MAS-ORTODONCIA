import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { serverConfig } from './config.ts';

let client: S3Client | null = null;
let bucketReady = false;

function getClient(): S3Client | null {
  if (!serverConfig.storage.enabled) return null;
  if (!client) {
    client = new S3Client({
      endpoint: serverConfig.storage.endpoint,
      region: serverConfig.storage.region,
      forcePathStyle: serverConfig.storage.forcePathStyle,
      credentials: {
        accessKeyId: serverConfig.storage.accessKeyId,
        secretAccessKey: serverConfig.storage.secretAccessKey
      }
    });
  }
  return client;
}

export function storageKind(): 's3' | 'local-dev' {
  return serverConfig.storage.enabled ? 's3' : 'local-dev';
}

export async function initStorage(): Promise<boolean> {
  if (!serverConfig.storage.enabled) {
    await fsp.mkdir(serverConfig.uploadDir, { recursive: true });
    console.warn(
      '[storage] S3/MinIO no configurado: los archivos se guardarán en disco local ' +
        `(${serverConfig.uploadDir}). En producción configure S3_ENDPOINT, S3_BUCKET y credenciales.`
    );
    return false;
  }
  if (bucketReady) return true;
  const s3 = getClient();
  if (!s3) return false;
  try {
    await s3.send(new HeadBucketCommand({ Bucket: serverConfig.storage.bucket }));
  } catch {
    try {
      await s3.send(new CreateBucketCommand({ Bucket: serverConfig.storage.bucket }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconocido';
      throw new Error(`No se pudo crear/verificar el bucket "${serverConfig.storage.bucket}": ${message}`);
    }
  }
  bucketReady = true;
  console.log(
    `[storage] MinIO/S3 conectado (${serverConfig.storage.endpoint}/${serverConfig.storage.bucket}).`
  );
  return true;
}

export async function putObject(params: {
  key: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}): Promise<void> {
  const s3 = getClient();
  if (s3) {
    await s3.send(
      new PutObjectCommand({
        Bucket: serverConfig.storage.bucket,
        Key: params.key,
        Body: params.body,
        ContentType: params.contentType,
        Metadata: params.metadata
      })
    );
    return;
  }

  const target = path.resolve(serverConfig.uploadDir, params.key);
  const root = path.resolve(serverConfig.uploadDir);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Ruta de archivo inválida.');
  }
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, params.body, { mode: 0o600 });
  await fsp.writeFile(
    `${target}.meta.json`,
    JSON.stringify({
      contentType: params.contentType,
      byteSize: params.body.byteLength,
      updatedAt: new Date().toISOString()
    }),
    { encoding: 'utf8', mode: 0o600 }
  );
}

export async function getObject(params: {
  key: string;
  contentType?: string;
  byteSize?: number;
}): Promise<{ body: Readable; contentType: string; contentLength?: number }> {
  const s3 = getClient();
  if (s3) {
    const result = await s3.send(
      new GetObjectCommand({ Bucket: serverConfig.storage.bucket, Key: params.key })
    );
    const body = result.Body;
    if (!body) throw new Error('Objeto vacío o inexistente.');
    // En Node, el SDK devuelve un Readable.
    const stream = body instanceof Readable ? body : Readable.from(body as AsyncIterable<Uint8Array>);
    return {
      body: stream,
      contentType: result.ContentType || params.contentType || 'application/octet-stream',
      contentLength: result.ContentLength ?? params.byteSize
    };
  }

  const target = path.resolve(serverConfig.uploadDir, params.key);
  const root = path.resolve(serverConfig.uploadDir);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Ruta de archivo inválida.');
  }
  const stat = await fsp.stat(target);
  let contentType = params.contentType || 'application/octet-stream';
  let byteSize = stat.size;
  try {
    const metaRaw = await fsp.readFile(`${target}.meta.json`, 'utf8');
    const meta = JSON.parse(metaRaw) as { contentType?: string; byteSize?: number };
    if (meta.contentType) contentType = meta.contentType;
    if (typeof meta.byteSize === 'number') byteSize = meta.byteSize;
  } catch {
    // Sin sidecar se usa el tipo por defecto y el tamaño real del archivo.
  }
  return {
    body: fs.createReadStream(target),
    contentType,
    contentLength: byteSize
  };
}

export async function deleteObject(key: string): Promise<void> {
  const s3 = getClient();
  if (s3) {
    await s3.send(new DeleteObjectCommand({ Bucket: serverConfig.storage.bucket, Key: key }));
    return;
  }
  const target = path.resolve(serverConfig.uploadDir, key);
  const root = path.resolve(serverConfig.uploadDir);
  if (!target.startsWith(root + path.sep)) return;
  await fsp.rm(target, { force: true });
}

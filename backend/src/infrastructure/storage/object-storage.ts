import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface ObjectStorage {
  put(key: string, data: Buffer, contentType: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

class LocalDiskStorage implements ObjectStorage {
  constructor(private dir: string) {
    fs.mkdirSync(dir, { recursive: true });
  }
  private path(key: string) {
    return path.join(this.dir, key.replace(/[^a-zA-Z0-9._-]/g, '_'));
  }
  async put(key: string, data: Buffer): Promise<string> {
    fs.writeFileSync(this.path(key), data);
    return key;
  }
  async get(key: string): Promise<Buffer> {
    return fs.readFileSync(this.path(key));
  }
  async delete(key: string): Promise<void> {
    fs.rmSync(this.path(key), { force: true });
  }
}

export class S3Storage implements ObjectStorage {
  constructor(
    private bucket: string,
    private region: string,
    private accessKey: string,
    private secretKey: string,
    private endpoint?: string,
  ) {}
  private url(key: string) {
    const base = this.endpoint ?? `https://${this.bucket}.s3.${this.region}.amazonaws.com`;
    const encodedKey = key.split('/').map((segment) => encodeURIComponent(segment)).join('/');
    return `${base.replace(/\/$/, '')}/${encodedKey}`;
  }

  private hmac(key: Buffer | string, value: string): Buffer {
    return crypto.createHmac('sha256', key).update(value, 'utf8').digest();
  }

  private signedHeaders(method: string, key: string, payload: Buffer, contentType?: string): Record<string, string> {
    const url = new URL(this.url(key));
    const now = new Date();
    const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = crypto.createHash('sha256').update(payload).digest('hex');
    const headers: Record<string, string> = {
      host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) headers['content-type'] = contentType;

    const headerNames = Object.keys(headers).sort();
    const canonicalHeaders = headerNames.map((name) => `${name}:${headers[name].trim()}\n`).join('');
    const signedHeaderNames = headerNames.join(';');
    const canonicalRequest = [
      method,
      url.pathname,
      url.searchParams.toString(),
      canonicalHeaders,
      signedHeaderNames,
      payloadHash,
    ].join('\n');
    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
    ].join('\n');
    const signingKey = this.hmac(
      this.hmac(
        this.hmac(this.hmac(`AWS4${this.secretKey}`, dateStamp), this.region),
        's3',
      ),
      'aws4_request',
    );
    const signature = this.hmac(signingKey, stringToSign).toString('hex');
    return {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${credentialScope}, SignedHeaders=${signedHeaderNames}, Signature=${signature}`,
    };
  }

  async put(key: string, data: Buffer, contentType: string): Promise<string> {
    const res = await fetch(this.url(key), {
      method: 'PUT',
      headers: this.signedHeaders('PUT', key, data, contentType),
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`S3 put failed: ${res.status}`);
    return key;
  }
  async get(key: string): Promise<Buffer> {
    const res = await fetch(this.url(key), { headers: this.signedHeaders('GET', key, Buffer.alloc(0)) });
    if (!res.ok) throw new Error(`S3 get failed: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  async delete(key: string): Promise<void> {
    const res = await fetch(this.url(key), { method: 'DELETE', headers: this.signedHeaders('DELETE', key, Buffer.alloc(0)) });
    if (!res.ok) throw new Error(`S3 delete failed: ${res.status}`);
  }
}

/** In-memory Map stub replacing @vercel/blob for AI Studio runtime compatibility. */
class InMemoryBlobStorage implements ObjectStorage {
  private readonly objects = new Map<string, Buffer>();

  async put(key: string, data: Buffer): Promise<string> {
    this.objects.set(key, Buffer.from(data));
    return key;
  }

  async get(key: string): Promise<Buffer> {
    const value = this.objects.get(key);
    if (!value) throw new Error('Stored object not found.');
    return Buffer.from(value);
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

let storage: ObjectStorage | null = null;

export function getStorage(): ObjectStorage | null {
  if (storage) return storage;
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
    storage = new InMemoryBlobStorage();
    return storage;
  }
  if (process.env.S3_BUCKET) {
    storage = new S3Storage(
      process.env.S3_BUCKET,
      process.env.S3_REGION ?? 'us-east-1',
      process.env.S3_ACCESS_KEY ?? '',
      process.env.S3_SECRET_KEY ?? '',
      process.env.S3_ENDPOINT,
    );
    return storage;
  }
  if (process.env.STORAGE_DIR) {
    storage = new LocalDiskStorage(process.env.STORAGE_DIR);
    return storage;
  }
  return null;
}

export function newStorageKey(prefix: string, name: string): string {
  const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
  return `${prefix}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
}

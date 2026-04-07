// src/cachebadger.ts
const BASE_URL = process.env.CACHEBADGER_URL ?? "http://localhost:5050";

export interface StoreRecord {
  uri: string;
  content: Record<string, unknown> | null;
  metadata: {
    type: string;
    content_summary: string;
    created_at: string;
    updated_at: string;
    ttl: number | null;
    blob_ref: string | null;
  };
}

export async function putRecord(
  path: string,
  content: Record<string, unknown>,
  type: string,
  summary: string
): Promise<StoreRecord> {
  const res = await fetch(`${BASE_URL}/records/${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content,
      metadata: { type, content_summary: summary },
    }),
  });
  if (!res.ok) {
    throw new Error(`CacheBadger PUT ${path} failed: ${res.status} ${await res.text()}`);
  }
  return res.json() as Promise<StoreRecord>;
}

export async function getRecord(path: string): Promise<StoreRecord | null> {
  const res = await fetch(`${BASE_URL}/records/${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`CacheBadger GET ${path} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<StoreRecord>;
}

export async function listRecords(pathPrefix: string): Promise<StoreRecord[]> {
  const res = await fetch(`${BASE_URL}/records/${pathPrefix}?prefix=true`);
  if (!res.ok) throw new Error(`CacheBadger LIST ${pathPrefix} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<StoreRecord[]>;
}

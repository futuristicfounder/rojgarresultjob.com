// Minimal Cloudflare Workers types for the server files (worker, api, cron).
// Full @cloudflare/workers-types clashes with the DOM types used by browser scripts,
// so only what this project touches is declared here.
interface Fetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}
interface R2Object { key: string; size: number; uploaded: Date; customMetadata?: Record<string, string> }
interface R2ObjectBody extends R2Object {
  body: ReadableStream;
  json<T = unknown>(): Promise<T>;
  text(): Promise<string>;
}
interface R2ListOptions { prefix?: string; limit?: number; cursor?: string; include?: ('httpMetadata' | 'customMetadata')[] }
interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string }; customMetadata?: Record<string, string> },
  ): Promise<R2Object | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: R2ListOptions): Promise<{ objects: R2Object[]; truncated: boolean; cursor?: string }>;
}
interface ExecutionContext { waitUntil(p: Promise<unknown>): void; passThroughOnException(): void }
interface ScheduledController { cron: string; scheduledTime: number }
interface ExportedHandler<E = unknown> {
  fetch?(request: Request, env: E, ctx: ExecutionContext): Response | Promise<Response>;
  scheduled?(controller: ScheduledController, env: E, ctx: ExecutionContext): void | Promise<void>;
}
interface HTMLRewriterElement { tagName: string; getAttribute(name: string): string | null; onEndTag(fn: () => void): void }
interface HTMLRewriterText { text: string; lastInTextNode: boolean }
interface HTMLRewriterHandlers { element?(el: HTMLRewriterElement): void; text?(t: HTMLRewriterText): void }
declare class HTMLRewriter {
  on(selector: string, handlers: HTMLRewriterHandlers): HTMLRewriter;
  onDocument(handlers: { text?(t: HTMLRewriterText): void }): HTMLRewriter;
  transform(response: Response): Response;
}
declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}

type Sub = ReadableStreamDefaultController<Uint8Array>;

export class SSEBroadcaster {
  private subs = new Set<Sub>();
  private encoder = new TextEncoder();

  subscribe(): Response {
    const self = this;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        self.subs.add(controller);
      },
      cancel(controller) {
        self.subs.delete(controller as Sub);
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  broadcast(payload: unknown): void {
    const data = `data: ${JSON.stringify(payload)}\n\n`;
    const bytes = this.encoder.encode(data);
    for (const sub of [...this.subs]) {
      try {
        sub.enqueue(bytes);
      } catch {
        this.subs.delete(sub);
      }
    }
  }
}

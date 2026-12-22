export function createMemoryStore(): {
  get(id: string): Promise<{ value: unknown; version: string } | null>;
  put(id: string, value: unknown, version: string | null): Promise<boolean>;
};
export function createGameHandler(store: ReturnType<typeof createMemoryStore>): (request: Request) => Promise<Response>;

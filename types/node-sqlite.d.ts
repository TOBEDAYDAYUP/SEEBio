// Node v22.13+ built-in API used by the read-only research providers.
declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string, options: { readOnly: boolean });
    prepare(sql: string): {
      all(...params: string[]): Record<string, string | number | null>[];
      get(...params: string[]): Record<string, string | number | null> | undefined;
    };
    close(): void;
  }
}

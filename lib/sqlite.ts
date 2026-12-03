import { DatabaseSync } from "node:sqlite";
import path from "node:path";
export function openResearchDatabase(file: string) {
  return new DatabaseSync(path.join(process.cwd(), "database", file), {
    readOnly: true,
  });
}

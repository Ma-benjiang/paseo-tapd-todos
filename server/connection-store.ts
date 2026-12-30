import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { tapdTaskIdSchema, tapdTokenSchema } from "../shared/tapd-contracts.ts";

export const tapdSessionSchema = z.object({
  id: tapdTaskIdSchema,
  author: z.string().min(1).max(200),
  token: tapdTokenSchema,
});

export type TapdSession = z.infer<typeof tapdSessionSchema>;

export interface TapdConnectionStore {
  get(): Promise<TapdSession | null>;
  set(session: TapdSession): Promise<void>;
  delete(): Promise<void>;
}

export function createFileConnectionStore(dataDir: string): TapdConnectionStore {
  const filePath = path.join(dataDir, "tapd-connection.json");

  return {
    async get() {
      try {
        const raw = await readFile(filePath, "utf8");
        const parsed = JSON.parse(raw);
        const result = tapdSessionSchema.safeParse(parsed);
        return result.success ? result.data : null;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException)?.code;
        if (code === "ENOENT") {
          return null;
        }
        return null;
      }
    },

    async set(session) {
      const validated = tapdSessionSchema.parse(session);
      await mkdir(dataDir, { recursive: true, mode: 0o700 });
      const tmpPath = `${filePath}.${randomUUID()}.tmp`;
      try {
        await writeFile(tmpPath, JSON.stringify(validated), {
          encoding: "utf8",
          mode: 0o600,
        });
        await chmod(tmpPath, 0o600);
        await rename(tmpPath, filePath);
      } catch (error) {
        await rm(tmpPath, { force: true }).catch(() => {});
        throw error;
      }
    },

    async delete() {
      await rm(filePath, { force: true });
    },
  };
}

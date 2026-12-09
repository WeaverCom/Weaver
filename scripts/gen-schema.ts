// Writes schema/pack.schema.json so pack authors get editor validation.
// Run with: npm run schema
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { Pack } from "../src/core/schema.ts";

const schema = z.toJSONSchema(Pack, { io: "input" });
writeFileSync(new URL("../schema/pack.schema.json", import.meta.url), `${JSON.stringify(schema, null, 2)}\n`);
console.log("wrote schema/pack.schema.json");

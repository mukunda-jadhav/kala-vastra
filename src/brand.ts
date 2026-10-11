import { readFileSync } from "node:fs";
export const brand = JSON.parse(
  readFileSync(new URL("../STORE-UI.json", import.meta.url), "utf8"),
).brand as { name: string; tagline: string; supportEmail: string };

import { createJsonStore } from "../../core/storage.js";
import type { StudioDocument } from "./web.payload.js";

export interface StudioTemplate {
  name: string;
  savedAt: string;
  document: StudioDocument;
}

export const templateStore = createJsonStore<StudioTemplate>("embed-templates");

export function sanitizeTemplateName(raw: unknown): string {
  return typeof raw === "string"
    ? raw.trim().replace(/\s+/g, " ").slice(0, 60)
    : "";
}

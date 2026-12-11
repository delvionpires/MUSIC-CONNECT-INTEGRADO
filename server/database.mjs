import { Firestore, FieldValue } from "@google-cloud/firestore";
import { environment } from "./environment.mjs";
export const config = environment();
// O cliente oficial usa transporte local sem TLS e identidade de emulador nesse host.
export const sqlite = process.env.MC_STORE === "sqlite";
export const db = sqlite
  ? (await import("./sqlite.mjs")).localDatabase(config.project)
  : new Firestore({
      projectId: config.project,
      host: config.firestore,
      ssl: false,
    });
export const timestamp = () =>
  sqlite ? Date.now() : FieldValue.serverTimestamp();

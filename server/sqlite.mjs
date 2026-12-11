import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

// Adaptador local para o subconjunto transacional usado pela MC-02.
export function localDatabase(project) {
  const sql = new DatabaseSync(
    project.endsWith("-test") ? ":memory:" : ".firebase/" + project + ".sqlite",
  );
  sql.exec(
    "PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS records (bucket TEXT, id TEXT, body TEXT, PRIMARY KEY(bucket,id))",
  );
  const read = sql.prepare("SELECT body FROM records WHERE bucket=? AND id=?");
  const snapshot = (id, row) => ({
    id,
    exists: !!row,
    data: () => row && JSON.parse(row.body),
  });
  function get({ bucket, id, filter }) {
    if (id) return snapshot(id, read.get(bucket, id));
    const docs = sql
      .prepare("SELECT id,body FROM records WHERE bucket=?")
      .all(bucket)
      .map((row) => snapshot(row.id, row))
      .filter((doc) => !filter || filter(doc.data()));
    return { docs };
  }
  const tx = {
    get,
    set({ bucket, id }, body) {
      sql
        .prepare("INSERT OR REPLACE INTO records VALUES (?,?,?)")
        .run(bucket, id, JSON.stringify(body));
    },
    create({ bucket, id }, body) {
      sql
        .prepare("INSERT INTO records VALUES (?,?,?)")
        .run(bucket, id, JSON.stringify(body));
    },
    update(ref, patch) {
      const row = get(ref);
      if (!row.exists) throw Error("Registro ausente");
      tx.set(ref, { ...row.data(), ...patch });
    },
    delete({ bucket, id }) {
      sql
        .prepare("DELETE FROM records WHERE bucket=? AND id=?")
        .run(bucket, id);
    },
  };
  let pending = Promise.resolve();
  function runTransaction(work) {
    const result = pending.then(async () => {
      sql.exec("BEGIN IMMEDIATE");
      try {
        const value = await work(tx);
        sql.exec("COMMIT");
        return value;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    });
    pending = result.catch(() => {});
    return result;
  }
  function collection(bucket) {
    return {
      bucket,
      where(field, op, value) {
        if (!["==", "array-contains"].includes(op))
          throw Error("Consulta inválida");
        return {
          bucket,
          filter: (row) =>
            op === "==" ? row[field] === value : row[field]?.includes(value),
        };
      },
      doc(id = randomUUID()) {
        const ref = { bucket, id };
        for (const method of ["get", "set", "create", "update"])
          ref[method] = (body) => runTransaction((t) => t[method](ref, body));
        return ref;
      },
    };
  }
  return { collection, runTransaction, terminate: () => sql.close() };
}

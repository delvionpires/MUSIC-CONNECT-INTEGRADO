import { call } from "./api";
type Row = Record<string, any>;
type Filter = (rows: Row[]) => Row[];
type Ref = { bucket: string; id?: string; filters?: Filter[] };
export const collection = (_: unknown, bucket: string): Ref => ({ bucket });
export const doc = (_: unknown, bucket: string, id: string): Ref => ({
  bucket,
  id,
});
export const where =
  (field: string, op: string, value: any): Filter =>
  (rows) =>
    rows.filter((row) =>
      op === "==" ? row[field] === value : row[field] >= value,
    );
export const orderBy =
  (field: string, dir = "asc"): Filter =>
  (rows) =>
    rows.sort(
      (a, b) =>
        (dir === "asc" ? 1 : -1) *
        String(a[field]).localeCompare(String(b[field])),
    );
export const limit =
  (count: number): Filter =>
  (rows) =>
    rows.slice(0, count);
export const query = (ref: Ref, ...filters: Filter[]) => ({ ...ref, filters });
export const serverTimestamp = () => Date.now();
let session = "";
const listeners = new EventTarget();
const demo = new Map<string, Row[]>();
export function connect(key: string) {
  session = key;
  demo.clear();
  if (key) return;
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  demo.set("users", [
    {
      id: "demo",
      uid: "demo",
      displayName: "Ana Silva",
      email: "ana@example.test",
      status: "aprovado",
      role: "admin",
      musicalRoles: ["Violão"],
    },
  ]);
  demo.set("events", [
    {
      id: "ensaio",
      date,
      title: "Ensaio de domingo",
      type: "Ensaio Geral",
      startTime: "18:00",
      location: "Auditório",
    },
  ]);
  demo.set("schedules", [
    {
      id: "escala",
      eventId: "ensaio",
      memberId: "demo",
      memberName: "Ana Silva",
      roleName: "Violão",
      status: "Aguardando confirmação",
    },
  ]);
  demo.set("songs", [
    {
      id: "musica",
      title: "Luz da manhã",
      key: "G",
      bpm: 82,
      chordsContent: "G   D   Em   C",
    },
  ]);
  demo.set("repertoires", [
    {
      id: "lista",
      title: "Ensaio de domingo",
      eventId: "ensaio",
      date,
      template: "domingo",
      songs: [
        { position: 1, songId: "musica", title: "Luz da manhã", key: "G" },
      ],
    },
  ]);
  demo.set("tasks", [
    {
      id: "som",
      eventId: "ensaio",
      title: "Conferir os microfones",
      assigneeId: "demo",
      assigneeName: "Ana Silva",
      status: "Pendente",
      dueDate: date,
    },
  ]);
}
async function mutate(
  { bucket, id = crypto.randomUUID() }: Ref,
  action: string,
  body?: Row,
) {
  const key = session;
  if (key) await call("musica", { bucket, id, action, body }, key);
  else {
    const rows = demo.get(bucket) ?? [];
    const next = rows.filter((row) => row.id !== id);
    if (action !== "delete")
      next.push({ ...rows.find((row) => row.id === id), ...body, id });
    demo.set(bucket, next);
  }
  if (bucket === "events" && action === "delete") {
    if (!key)
      demo.set(
        "schedules",
        (demo.get("schedules") ?? []).filter((s) => s.eventId !== id),
      );
    if (key === session) listeners.dispatchEvent(new Event("schedules"));
  }
  if (key === session) listeners.dispatchEvent(new Event(bucket));
  return { id };
}
export const addDoc = (ref: Ref, data: Row) => mutate(ref, "create", data);
export const updateDoc = (ref: Ref, data: Row) => mutate(ref, "update", data);
export const deleteDoc = (ref: Ref) => mutate(ref, "delete");
export const setDoc = (ref: Ref, data: Row, _options?: unknown) =>
  mutate(ref, "set", data);
export async function getDocs({ bucket, filters = [] }: Ref) {
  const key = session;
  const rows: Row[] = key
    ? (await call("musica", { bucket, action: "list" }, key)).docs
    : (demo.get(bucket) ?? []);
  if (session !== key) throw Error("Sessão alterada");
  const docs = filters
    .reduce((items, filter) => filter(items), [...rows])
    .map((row) => {
      const data = { ...row };
      for (const field of ["createdAt", "updatedAt", "readAt"])
        if (typeof row[field] === "number")
          data[field] = { toDate: () => new Date(row[field]) };
      return { id: String(row.id), data: () => data };
    });
  return {
    docs,
    empty: !docs.length,
    size: docs.length,
    forEach: docs.forEach.bind(docs) as typeof docs.forEach,
  };
}
export async function getDoc(ref: Ref) {
  const item = (await getDocs(ref)).docs.find((d) => d.id === ref.id);
  return { exists: () => !!item, data: () => item?.data() ?? {} };
}
export function onSnapshot(
  ref: Ref,
  receive: (snap: Awaited<ReturnType<typeof getDocs>>) => void,
  error: (e: unknown) => void = console.error,
) {
  let version = 0;
  async function read() {
    const request = ++version;
    try {
      const result = await getDocs(ref);
      if (request === version) receive(result);
    } catch (e) {
      if (request === version) error(e);
    }
  }
  void read();
  listeners.addEventListener(ref.bucket, read);
  const interval = session ? setInterval(read, 15000) : undefined;
  return () => {
    version++;
    clearInterval(interval);
    listeners.removeEventListener(ref.bucket, read);
  };
}

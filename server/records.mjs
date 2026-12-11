import { db, timestamp } from "./database.mjs";
import { requireThat } from "./ministry.mjs";

const collections = [
  "users",
  "events",
  "schedules",
  "availabilities",
  "tasks",
  "repertoires",
  "songs",
  "announcements",
  "notifications",
  "settings",
  "devotionals",
  "devotional_reads",
  "devotional_comments",
];
function publicFields(value) {
  if (Array.isArray(value)) return value.map(publicFields);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key]) => !["privateNotes", "swapReason", "memberEmail"].includes(key),
      )
      .map(([key, item]) => [key, publicFields(item)]),
  );
}
export async function records(
  tx,
  uid,
  general,
  actor,
  input,
  rows,
  secondFactor,
) {
  const { bucket, action, id, body = {} } = input;
  requireThat(collections.includes(bucket));
  const editorial = (right) =>
    secondFactor &&
    actor.grants.some(
      (g) => g.scope === "ministerio" && g.actions.includes(right),
    );
  const collection = db.collection("music_" + bucket);
  const ownField = {
    schedules: "memberId",
    availabilities: "userId",
    tasks: "assigneeId",
    notifications: "userId",
    devotional_reads: "userId",
  }[bucket];
  if (action === "list") {
    if (bucket === "users") {
      const people = general
        ? await rows(db.collection("members").where("status", "==", "ativa"))
        : [{ ...actor, id: uid }];
      const profiles = general
        ? await rows(collection)
        : [{ ...(await tx.get(collection.doc(uid))).data(), id: uid }];
      return people.map((person) => ({
        ...(person.id === uid
          ? profiles.find((p) => p.id === uid)
          : {
              unavailableDates:
                profiles.find((p) => p.id === person.id)?.unavailableDates ??
                [],
            }),
        musicalRoles: person.assignments.map((a) => a.function),
        id: person.id,
        uid: person.id,
        displayName:
          person.minor && person.id !== uid
            ? "Integrante menor de idade"
            : person.name,
        role: person.id === uid && general ? "admin" : "membro",
        status: "aprovado",
        email: "",
      }));
    }

    const restricted =
      ownField &&
      (!general || ["notifications", "devotional_reads"].includes(bucket));
    const items = await rows(
      restricted ? collection.where(ownField, "==", uid) : collection,
    );
    return items
      .filter((item) => {
        if (bucket === "devotionals")
          return (
            item.stage === "published" ||
            item.createdBy === uid ||
            editorial(
              item.stage === "review" ? "revisar-texto" : "publicar-texto",
            )
          );
        if (bucket === "announcements")
          return general || item.status === "Publicado";
        return true;
      })
      .map((item) => (general ? item : publicFields(item)));
  }
  requireThat(
    typeof id === "string" &&
      /^[\w-]{1,160}$/.test(id) &&
      ["create", "set", "update", "delete"].includes(action),
  );
  requireThat(
    body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      !Object.keys(body).some(
        (k) => k.includes(".") || k.startsWith("__") || k === "id",
      ),
  );
  const ref = collection.doc(id);
  const previous = (await tx.get(ref)).data();
  if (action === "create") requireThat(!previous);
  if ((action === "update" && bucket !== "users") || action === "delete")
    requireThat(previous);
  const only = (...keys) =>
    Object.keys(body).every((key) => keys.includes(key));
  const next = { ...previous, ...body };
  const text = (value) => typeof value === "string" && value.trim().length > 0;
  if (action !== "delete") {
    if (
      [
        "events",
        "songs",
        "tasks",
        "announcements",
        "repertoires",
        "devotionals",
      ].includes(bucket)
    )
      requireThat(text(next.title), "Informe o título", 400);
    if (bucket === "events")
      requireThat(
        text(next.type) && /^\d{4}-\d{2}-\d{2}$/.test(next.date),
        "Evento inválido",
        400,
      );
    if (bucket === "repertoires")
      requireThat(
        Array.isArray(next.songs) &&
          next.songs.every((song) => text(song?.title)),
      );
    if (bucket === "devotional_comments") requireThat(text(next.content));
    if (bucket === "users" && body.unavailableDates !== undefined)
      requireThat(
        Array.isArray(body.unavailableDates) &&
          body.unavailableDates.every(
            (date) =>
              typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date),
          ),
      );
    if (bucket === "schedules" && action !== "create") {
      requireThat(
        action === "update" &&
          only("present", "status", "swapReason", "updatedBy", "updatedAt"),
      );
      if ("present" in body)
        requireThat(general && typeof body.present === "boolean");
    }
  }
  if (bucket === "users") {
    requireThat(
      uid === id &&
        action === "update" &&
        only(
          "phone",
          "birthDate",
          "musicalRoles",
          "unavailableDates",
          "scheduleReminders",
          "updatedAt",
          "displayName",
          "photoURL",
        ),
    );
  } else if (bucket === "devotionals") {
    if (action === "create") {
      next.stage = "review";
      next.authorName = actor.minor ? "Integrante" : actor.name;
      next.isAiGenerated = false;
    } else if (action === "update") {
      requireThat(
        editorial(
          previous.stage === "review" ? "revisar-texto" : "publicar-texto",
        ) &&
          previous.createdBy !== uid &&
          only("stage"),
      );
      requireThat(
        (previous.stage === "review" && body.stage === "approved") ||
          (previous.stage === "approved" && body.stage === "published"),
      );
    } else requireThat(general && action === "delete");
  } else if (bucket === "devotional_comments") {
    if (action === "create") {
      requireThat(
        typeof body.devotionalId === "string" &&
          /^[\w-]+$/.test(body.devotionalId),
      );
      const dev = (
        await tx.get(db.collection("music_devotionals").doc(body.devotionalId))
      ).data();
      requireThat(dev?.stage === "published" && dev.allowComments);
      next.userId = uid;
      next.userName = actor.minor ? "Integrante" : actor.name;
    } else requireThat(general && action === "delete");
  } else if (["devotional_reads", "availabilities"].includes(bucket)) {
    requireThat((!previous || previous.userId === uid) && next.userId === uid);
    if (bucket === "availabilities") {
      requireThat(
        id === next.eventId + "_" + uid &&
          ["Disponível", "Indisponível", "Não tenho certeza"].includes(
            next.status,
          ),
      );
    } else requireThat(id === next.devotionalId + "_" + uid);
  } else if (bucket === "notifications" && action !== "create") {
    requireThat(
      action === "update" &&
        previous.userId === uid &&
        only("isRead") &&
        body.isRead === true,
    );
  } else if (!general) {
    requireThat(action === "update" && ownField && previous[ownField] === uid);
    if (bucket === "schedules")
      requireThat(
        only("status", "swapReason", "updatedBy", "updatedAt") &&
          ["Confirmado", "Solicitou Troca", "Indisponível"].includes(
            body.status,
          ),
      );
    else
      requireThat(
        bucket === "tasks" &&
          only("status", "updatedAt") &&
          ["Concluída", "Pendente"].includes(body.status),
      );
  }
  if (bucket === "schedules" && action === "create") {
    requireThat(
      [next.eventId, next.memberId].every(
        (key) => typeof key === "string" && /^[\w-]+$/.test(key),
      ),
    );
    requireThat(
      (await tx.get(db.collection("members").doc(next.memberId))).data()
        ?.status === "ativa",
    );
    requireThat(
      (await tx.get(db.collection("music_events").doc(next.eventId))).exists,
    );
    const assigned = await rows(
      collection.where("eventId", "==", next.eventId),
    );
    requireThat(
      !assigned.some(
        (s) => s.memberId === next.memberId && s.roleName === next.roleName,
      ),
      "Escala duplicada",
      409,
    );
  }
  if (bucket === "events" && action === "delete") {
    const linked = db.collection("music_schedules");
    const items = await rows(linked.where("eventId", "==", id));
    for (const item of items) tx.delete(linked.doc(item.id));
  }
  if (action === "delete") tx.delete(ref);
  else
    tx.set(ref, {
      ...next,
      updatedBy: uid,
      updatedAt: Date.now(),
      createdBy: previous?.createdBy ?? uid,
      createdAt: previous?.createdAt ?? Date.now(),
    });
  tx.create(db.collection("audit").doc(), {
    actor: uid,
    action: bucket + "." + action,
    target: id,
    scope: "ministerio",
    result: "concluida",
    time: timestamp(),
  });
  return { id };
}

export async function call(
  op: string,
  fields: Record<string, unknown>,
  session: string,
) {
  const response = await fetch("/api", {
    signal: AbortSignal.timeout(12000),
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: "Bearer " + session } : {}),
    },
    body: JSON.stringify({ ...fields, op }),
  });
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw Error("Backend local indisponível");
  const result = await response.json();
  if (!response.ok)
    throw Error(
      result.error ||
        "A prévia recusou a solicitação. Atualize a página e tente novamente.",
    );
  return result;
}

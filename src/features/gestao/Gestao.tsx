import { call } from "../../services/api";
import { useEffect, useState, type FormEvent } from "react";

type Grant = { role: string; scope: string; actions: string[] };
type Assignment = { scope: string; function: string };
type Person = {
  id: string;
  name: string;
  status?: string;
  assignments: Assignment[];
  grants?: Grant[];
};
type Unit = { id: string; name: string; kind: string; path: string[] };
type Panel = {
  own: Person;
  general: boolean;
  scopes: Grant[];
  units: Unit[];
  members: Person[];
  requests: {
    id: string;
    scope: string;
    author: string;
    status: string;
    reason: string;
  }[];
  logs: { id: string; action: string; target: string; result: string }[];
  settings: { id: string; value: string }[];
};
const actions: Record<string, string> = {
  estado: "Revisar vínculo",
  permissao: "Alterar permissão",
  unidade: "Criar núcleo ou equipe",
  funcao: "Atribuir função",
  solicitar: "Abrir solicitação",
  decidir: "Decidir solicitação",
  configurar: "Configurar apresentação",
};
const rights = [
  "organizar",
  "atribuir-funcao",
  "decidir-solicitacao",
  "consultar-historico",
  "revisar-texto",
  "publicar-texto",
];
function Changes({
  panel,
  run,
}: {
  panel: Panel;
  run: (op: string, data: Record<string, unknown>) => Promise<void>;
}) {
  const [op, setOp] = useState("solicitar");
  const permitted = (u: Unit, right: string) =>
    panel.general ||
    panel.scopes.some(
      (g) => g.actions.includes(right) && u.path.includes(g.scope),
    );
  const available = Object.keys(actions).filter(
    (a) =>
      a === "solicitar" ||
      panel.general ||
      panel.units.some((u) =>
        permitted(
          u,
          (
            {
              unidade: rights[0],
              funcao: rights[1],
              decidir: rights[2],
            } as Record<string, string>
          )[a],
        ),
      ),
  );
  const units = panel.units.filter((u) => {
    if (["estado", "configurar"].includes(op)) return u.kind === "ministerio";
    if (op === "funcao") return u.kind === "equipe" && permitted(u, rights[1]);
    if (op === "unidade") return u.kind !== "equipe" && permitted(u, rights[0]);
    if (op === "decidir") return permitted(u, rights[2]);
    return true;
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {
      scope: f.get("scope"),
      reason: f.get("reason"),
    };
    for (const k of ["name", "target", "status", "function", "role"])
      if (f.has(k)) data[k] = f.get(k);
    if (op === "funcao" || op === "permissao")
      data.remove = f.get("remove") === "on";
    if (op === "permissao") data.actions = f.getAll("actions");
    if (op === "configurar") data.key = "nome-demonstracao";
    await run(op, data);
  }
  return (
    <section>
      <h2>Administração e solicitações</h2>
      <label>
        Operação
        <select value={op} onChange={(e) => setOp(e.target.value)}>
          {available.map((a) => (
            <option value={a} key={a}>
              {actions[a]}
            </option>
          ))}
        </select>
      </label>
      <form onSubmit={submit} key={op}>
        <label>
          Escopo
          <select name="scope" required>
            {units.map((u) => (
              <option value={u.id} key={u.id}>
                {u.name} · {u.kind}
              </option>
            ))}
          </select>
        </label>
        {["estado", "permissao", "funcao"].includes(op) && (
          <label>
            Integrante
            <select name="target" required>
              {panel.members.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name} · {m.status ?? "ativa"}
                </option>
              ))}
            </select>
          </label>
        )}
        {op === "estado" && (
          <label>
            Novo estado
            <select name="status">
              {["ativa", "suspensa", "desligada", "pendente"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        {op === "decidir" && (
          <>
            <label>
              Solicitação
              <select name="target" required>
                {panel.requests
                  .filter(
                    (r) => r.status === "pendente" && r.author !== panel.own.id,
                  )
                  .map((r) => (
                    <option key={r.id}>{r.id}</option>
                  ))}
              </select>
            </label>
            <label>
              Decisão
              <select name="status">
                <option>aprovada</option>
                <option>recusada</option>
              </select>
            </label>
          </>
        )}
        {op === "permissao" && (
          <>
            <label>
              Papel
              <select name="role">
                <option>coordenador</option>
                <option>administrador</option>
              </select>
            </label>
            <fieldset>
              <legend>Ações do coordenador</legend>
              {rights.map((r) => (
                <label key={r}>
                  <input type="checkbox" name="actions" value={r} />
                  {r}
                </label>
              ))}
            </fieldset>
          </>
        )}
        {op === "funcao" && (
          <label>
            Função ministerial
            <input required maxLength={80} name="function" />
          </label>
        )}
        {["unidade", "configurar"].includes(op) && (
          <label>
            Nome de apresentação
            <input name="name" required maxLength={80} />
          </label>
        )}
        {["permissao", "funcao"].includes(op) && (
          <label>
            <input type="checkbox" name="remove" />
            Remover atribuição
          </label>
        )}
        <label>
          Justificativa
          <select name="reason">
            <option value="solicitacao-ministerial">
              Solicitação ministerial
            </option>
            <option value="vinculo-verificado">
              Verifiquei o vínculo fictício
            </option>
            <option value="revisao-administrativa">
              Revisão administrativa
            </option>
          </select>
        </label>
        <button>Confirmar operação</button>
      </form>
    </section>
  );
}
export function Gestao({
  open,
}: {
  open?: (
    panel: Panel,
    session: string,
    controls: React.ReactNode,
  ) => React.ReactNode;
}) {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let live = true;
    async function check() {
      try {
        const response = await fetch("/local-ready", { cache: "no-store" });
        const data = await response.json();
        if (live) setConnected(data.ready === true);
      } catch {
        if (live) setConnected(false);
      }
    }
    void check();
    const timer = setInterval(check, 10000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const [session, setSession] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [signup, setSignup] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, notify] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!session) return;
    let live = true;
    async function read() {
      try {
        const data = await call("painel", {}, session);
        if (live) setPanel(data);
      } catch (e) {
        if (live) {
          setPanel(null);
          notify((e as Error).message);
        }
      }
    }
    void read();
    const timer = setInterval(read, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [session, revision]);
  async function run(op: string, data: Record<string, unknown>) {
    try {
      const res = await call(op, data, session);
      if (res.session) setSession(res.session);
      refresh((r) => r + 1);
      notify("Operação concluída.");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const data: Record<string, unknown> = {
      email: form.get("email"),
      password: form.get("password"),
    };
    if (signup) {
      data.name = form.get("name");
      data.minor = form.get("minor") === "on";
    }
    if (sending) return;
    setSending(true);
    notify("");
    try {
      await run(signup ? "cadastro" : "entrar", data);
    } finally {
      setSending(false);
    }
  }
  const controls = (
    <div className="gestao">
      {session && <p role="status">{message}</p>}
      {!session ? (
        <section>
          <h2>{signup ? "Cadastro fictício" : "Acesso ao ministério"}</h2>
          <form
            onSubmit={submit}
            onInvalid={(e) => {
              const field = e.target as HTMLInputElement;
              notify(
                field.name === "email"
                  ? "Preencha o e-mail fictício completo."
                  : field.name === "password"
                    ? "Digite a senha fictícia com pelo menos 12 caracteres."
                    : "Preencha o nome fictício.",
              );
            }}
          >
            <label>
              E-mail fictício (@example.test)
              <input name="email" type="email" required autoComplete="off" />
            </label>
            <label>
              Senha fictícia (mínimo 12 caracteres)
              <input
                name="password"
                type="password"
                required
                minLength={12}
                autoComplete="off"
              />
            </label>
            {signup && (
              <>
                <label>
                  Nome fictício
                  <input required name="name" maxLength={80} />
                </label>
                <label>
                  <input name="minor" type="checkbox" defaultChecked />
                  Aplicar proteção de menor
                </label>
              </>
            )}
            <p role="status" aria-live="polite">
              {sending
                ? "Aguarde a resposta do aplicativo…"
                : message ||
                  (!connected
                    ? "Aguardando conexão com os emuladores locais."
                    : "")}
            </p>
            <button disabled={!connected || sending}>
              {sending ? "Enviando…" : signup ? "Enviar cadastro" : "Entrar"}
            </button>
          </form>
          <button
            disabled={sending}
            onClick={() => {
              setSignup(!signup);
              notify("");
            }}
          >
            {signup ? "Já tenho cadastro" : "Criar cadastro fictício"}
          </button>
        </section>
      ) : (
        <>
          <button
            onClick={async () => {
              try {
                await call("sair", {}, session);
              } finally {
                setSession("");
                setPanel(null);
                notify("Sessão encerrada.");
              }
            }}
          >
            Sair
          </button>
          {panel && (
            <>
              <section>
                <h2>{panel.own.name}</h2>
                <p>Vínculo · {panel.own.status}</p>
                {panel.own.status === "pendente" && (
                  <p>Aguardando verificação do vínculo pela administração.</p>
                )}
                {panel.own.assignments.map((a) => (
                  <p key={a.scope + a.function}>
                    {a.function} ·{" "}
                    {panel.units.find((u) => u.id === a.scope)?.name}
                  </p>
                ))}
              </section>
              {panel.own.status === "ativa" && (
                <>
                  <details>
                    <summary>Validar segundo fator administrativo</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void run("mfa", {
                          code: new FormData(e.currentTarget).get("code"),
                        });
                      }}
                    >
                      <label>
                        Código do fator local
                        <input
                          name="code"
                          required
                          pattern="[0-9]{6}"
                          inputMode="numeric"
                        />
                      </label>
                      <button>Validar</button>
                    </form>
                  </details>
                  <Changes panel={panel} run={run} />
                  {!!panel.settings.length && (
                    <section>
                      <h2>Configurações</h2>
                      {panel.settings.map((s) => (
                        <p key={s.id}>Apresentação · {s.value}</p>
                      ))}
                    </section>
                  )}
                  {!!panel.members.length && (
                    <section>
                      <h2>Vínculos e funções</h2>
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Integrante</th>
                              <th>Vínculo</th>
                              <th>Funções</th>
                              {panel.general && <th>Permissões</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {panel.members.map((m) => (
                              <tr key={m.id}>
                                <td>{m.name}</td>
                                <td>{m.status ?? "ativa"}</td>
                                <td>
                                  {m.assignments
                                    .map((a) => a.function)
                                    .join(", ") || "—"}
                                </td>
                                {panel.general && (
                                  <td>
                                    {m.grants
                                      ?.map(
                                        (g) => g.role + " (" + g.scope + ")",
                                      )
                                      .join(", ") || "—"}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                  {!!panel.requests.length && (
                    <section>
                      <h2>Solicitações</h2>
                      {panel.requests.map((r) => (
                        <p key={r.id}>
                          {r.id} · {r.reason} · {r.status}
                        </p>
                      ))}
                    </section>
                  )}
                  {!!panel.logs.length && (
                    <section>
                      <h2>Histórico administrativo</h2>
                      {panel.logs.map((l) => (
                        <p key={l.id}>
                          {l.action} · {l.target} · {l.result}
                        </p>
                      ))}
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );

  if (open && panel?.own.status === "ativa")
    return open(panel, session, controls);
  return controls;
}

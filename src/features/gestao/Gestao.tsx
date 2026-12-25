import { call } from "../../services/api";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileClock,
  KeyRound,
  LogOut,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
} from "lucide-react";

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
type RequestItem = {
  id: string;
  scope: string;
  author: string;
  status: string;
  reason: string;
};
type LogItem = { id: string; action: string; target: string; result: string };
type Panel = {
  own: Person;
  general: boolean;
  scopes: Grant[];
  units: Unit[];
  members: Person[];
  requests: RequestItem[];
  logs: LogItem[];
  settings: { id: string; value: string }[];
};

type SectionTab =
  | "geral"
  | "acoes"
  | "integrantes"
  | "estrutura"
  | "solicitacoes"
  | "auditoria";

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

const RIGHT_LABELS: Record<string, string> = {
  organizar: "Organizar núcleos e equipes",
  "atribuir-funcao": "Atribuir funções",
  "decidir-solicitacao": "Decidir solicitações",
  "consultar-historico": "Consultar histórico",
  "revisar-texto": "Revisar devocionais",
  "publicar-texto": "Publicar devocionais",
};

const KIND_LABELS: Record<string, string> = {
  ministerio: "Ministério",
  nucleo: "Núcleo",
  equipe: "Equipe",
};

const STATUS_LABELS: Record<string, string> = {
  ativa: "Ativa",
  pendente: "Pendente",
  suspensa: "Suspensa",
  desligada: "Desligada",
  aprovada: "Aprovada",
  recusada: "Recusada",
};

const ROLE_LABELS: Record<string, string> = {
  administrador: "Administrador",
  coordenador: "Coordenador",
};

function getStatusTextClass(status?: string): string {
  switch (status) {
    case "ativa":
    case "aprovada":
    case "ok":
    case "sucesso":
      return "text-emerald-700 dark:text-emerald-300";
    case "pendente":
      return "text-amber-700 dark:text-amber-300";
    case "suspensa":
    case "desligada":
    case "recusada":
    case "negado":
    case "erro":
      return "text-rose-700 dark:text-rose-300";
    default:
      return "text-slate-700 dark:text-slate-300";
  }
}

function formatStatusLabel(status?: string): string {
  if (!status) return "Ativa";
  return STATUS_LABELS[status] || status;
}

function formatRoleLabel(role: string): string {
  return ROLE_LABELS[role] || role;
}

function formatUnitKind(kind: string): string {
  return KIND_LABELS[kind] || kind;
}

function formatRightLabel(right: string): string {
  return RIGHT_LABELS[right] || right;
}

function getUnitName(units: Unit[], id: string): string {
  return units.find((u) => u.id === id)?.name || id;
}

const inputBaseClass =
  "w-full min-w-0 min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400";

const primaryBtnClass =
  "inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

const secondaryBtnClass =
  "inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 bg-white dark:bg-[#142340] border border-slate-200 dark:border-[#24395e] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1b2f56] rounded-xl text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer";

function Changes({
  panel,
  run,
  initialOp,
  initialOpSeq,
}: {
  panel: Panel;
  run: (op: string, data: Record<string, unknown>) => Promise<void>;
  initialOp?: string;
  initialOpSeq?: number;
}) {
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
  const [op, setOp] = useState(() =>
    initialOp && available.includes(initialOp) ? initialOp : "solicitar",
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialOp && available.includes(initialOp)) {
      setOp(initialOp);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOp, initialOpSeq]);

  const effectiveOp = available.includes(op) ? op : available[0] || "solicitar";

  const units = panel.units.filter((u) => {
    if (["estado", "configurar"].includes(effectiveOp))
      return u.kind === "ministerio";
    if (effectiveOp === "funcao")
      return u.kind === "equipe" && permitted(u, rights[1]);
    if (effectiveOp === "unidade")
      return u.kind !== "equipe" && permitted(u, rights[0]);
    if (effectiveOp === "decidir") return permitted(u, rights[2]);
    return true;
  });

  const decidableRequests = panel.requests.filter(
    (r) => r.status === "pendente" && r.author !== panel.own.id,
  );

  const canSubmitForm =
    units.length > 0 &&
    (!["estado", "permissao", "funcao"].includes(effectiveOp) ||
      panel.members.length > 0) &&
    (effectiveOp !== "decidir" || decidableRequests.length > 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !canSubmitForm) return;
    const f = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {
      scope: f.get("scope"),
      reason: f.get("reason"),
    };
    for (const k of ["name", "target", "status", "function", "role"])
      if (f.has(k)) data[k] = f.get(k);
    if (effectiveOp === "funcao" || effectiveOp === "permissao")
      data.remove = f.get("remove") === "on";
    if (effectiveOp === "permissao") data.actions = f.getAll("actions");
    if (effectiveOp === "configurar") data.key = "nome-demonstracao";

    setSubmitting(true);
    try {
      await run(effectiveOp, data);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Administração e solicitações"
      className="dashboard-surface p-4 sm:p-6 space-y-5"
    >
      <div className="space-y-1">
        <p className="dashboard-section-label">Operações autorizadas</p>
        <h2 className="dashboard-heading text-slate-900 dark:text-white">
          Administração e solicitações
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          Apenas as operações compatíveis com o seu nível de acesso e escopo são exibidas.
        </p>
      </div>

      {/* Operation selector buttons */}
      <div
        role="group"
        aria-label="Selecionar operação"
        className="flex flex-wrap gap-1.5"
      >
        {available.map((a) => {
          const active = effectiveOp === a;
          return (
            <button
              key={a}
              type="button"
              onClick={() => setOp(a)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border cursor-pointer ${
                active
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-slate-50 dark:bg-[#080f20] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#1f2e4a] hover:bg-slate-100 dark:hover:bg-[#142340]"
              }`}
            >
              {actions[a]}
            </button>
          );
        })}
      </div>

      <form
        onSubmit={submit}
        key={effectiveOp}
        className="space-y-4 pt-4 border-t border-slate-100 dark:border-[#1f2e4a]"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5 min-w-0">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Escopo
            </span>
            {units.length === 0 ? (
              <p className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] text-xs text-slate-500 dark:text-slate-400">
                Nenhum escopo disponível para esta operação.
              </p>
            ) : (
              <select name="scope" required className={inputBaseClass}>
                {units.map((u) => (
                  <option value={u.id} key={u.id}>
                    {u.name} · {formatUnitKind(u.kind)}
                  </option>
                ))}
              </select>
            )}
          </label>

          {["estado", "permissao", "funcao"].includes(effectiveOp) && (
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Integrante
              </span>
              {panel.members.length === 0 ? (
                <p className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] text-xs text-slate-500 dark:text-slate-400">
                  Nenhum integrante disponível no escopo.
                </p>
              ) : (
                <select name="target" required className={inputBaseClass}>
                  {panel.members.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name} · {formatStatusLabel(m.status)}
                    </option>
                  ))}
                </select>
              )}
            </label>
          )}

          {effectiveOp === "estado" && (
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Novo estado do vínculo
              </span>
              <select name="status" className={inputBaseClass}>
                {["ativa", "suspensa", "desligada", "pendente"].map((s) => (
                  <option key={s} value={s}>
                    {formatStatusLabel(s)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {effectiveOp === "decidir" && (
            <>
              <label className="block space-y-1.5 min-w-0">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Solicitação pendente
                </span>
                {decidableRequests.length === 0 ? (
                  <p className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma solicitação pendente de terceiros.
                  </p>
                ) : (
                  <select name="target" required className={inputBaseClass}>
                    {decidableRequests.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {r.reason}
                      </option>
                    ))}
                  </select>
                )}
              </label>
              <label className="block space-y-1.5 min-w-0">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Decisão
                </span>
                <select name="status" className={inputBaseClass}>
                  <option value="aprovada">aprovada</option>
                  <option value="recusada">recusada</option>
                </select>
              </label>
            </>
          )}

          {effectiveOp === "permissao" && (
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Papel de acesso
              </span>
              <select name="role" className={inputBaseClass}>
                <option value="coordenador">coordenador</option>
                <option value="administrador">administrador</option>
              </select>
            </label>
          )}

          {effectiveOp === "funcao" && (
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Função ministerial
              </span>
              <input
                required
                maxLength={80}
                name="function"
                placeholder="Ex: Teclado, Vocal, Mesa de Som"
                className={inputBaseClass}
              />
            </label>
          )}

          {["unidade", "configurar"].includes(effectiveOp) && (
            <label className="block space-y-1.5 min-w-0">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nome de apresentação
              </span>
              <input
                name="name"
                required
                maxLength={80}
                placeholder="Informe o nome"
                className={inputBaseClass}
              />
            </label>
          )}

          <label className="block space-y-1.5 min-w-0">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Justificativa
            </span>
            <select name="reason" className={inputBaseClass}>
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
        </div>

        {effectiveOp === "permissao" && (
          <fieldset className="p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-[#1f2e4a] bg-slate-50/70 dark:bg-[#080f20]/60 space-y-2.5">
            <legend className="px-1 text-xs font-bold text-slate-800 dark:text-slate-100">
              Ações do coordenador
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {rights.map((r) => (
                <label
                  key={r}
                  className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer py-1"
                >
                  <input
                    type="checkbox"
                    name="actions"
                    value={r}
                    className="mt-0.5 rounded-sm border-slate-300 dark:border-[#24395e] text-blue-600 focus:ring-blue-500"
                  />
                  <span>{formatRightLabel(r)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {["permissao", "funcao"].includes(effectiveOp) && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              name="remove"
              className="rounded-sm border-slate-300 dark:border-[#24395e] text-rose-600 focus:ring-rose-500"
            />
            <span>Remover atribuição selecionada</span>
          </label>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
          <button
            type="submit"
            disabled={!canSubmitForm || submitting}
            className={`${primaryBtnClass} w-full sm:w-auto`}
          >
            {submitting ? "Enviando…" : "Confirmar operação"}
          </button>
        </div>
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

  // Dashboard UI navigation & filters (purely client-side presentation)
  const [activeTab, setActiveTab] = useState<SectionTab>("geral");
  const [suggestedOp, setSuggestedOp] = useState<
    { op: string; seq: number } | undefined
  >(undefined);
  const openAction = (op: string) => {
    setSuggestedOp((prev) => ({ op, seq: (prev?.seq ?? 0) + 1 }));
    setActiveTab("acoes");
  };
  const [memberSearch, setMemberSearch] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState("todos");
  const [requestSearch, setRequestSearch] = useState("");
  const [requestStatusFilter, setRequestStatusFilter] = useState("todas");
  const [logSearch, setLogSearch] = useState("");
  const [unitFilterKind, setUnitFilterKind] = useState("todos");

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

  async function handleSignOut() {
    try {
      await call("sair", {}, session);
    } finally {
      setSession("");
      setPanel(null);
      setActiveTab("geral");
      notify("Sessão encerrada.");
    }
  }

  // Real derived summaries from panel data
  const summary = useMemo(() => {
    if (!panel) {
      return {
        pendingMembers: 0,
        activeMembers: 0,
        pendingRequests: 0,
        decidableRequests: 0,
        nucleosCount: 0,
        equipesCount: 0,
      };
    }
    const pendingMembers = panel.members.filter((m) => m.status === "pendente").length;
    const activeMembers = panel.members.filter(
      (m) => (m.status ?? "ativa") === "ativa",
    ).length;
    const canDecideScope = (scopeId: string) => {
      if (panel.general) return true;
      const unit = panel.units.find((u) => u.id === scopeId);
      if (!unit) return false;
      return panel.scopes.some(
        (g) => g.actions.includes(rights[2]) && unit.path.includes(g.scope),
      );
    };
    const pendingRequests = panel.requests.filter((r) => r.status === "pendente").length;
    const decidableRequests = panel.requests.filter(
      (r) =>
        r.status === "pendente" &&
        r.author !== panel.own.id &&
        canDecideScope(r.scope),
    ).length;
    const nucleosCount = panel.units.filter((u) => u.kind === "nucleo").length;
    const equipesCount = panel.units.filter((u) => u.kind === "equipe").length;
    return {
      pendingMembers,
      activeMembers,
      pendingRequests,
      decidableRequests,
      nucleosCount,
      equipesCount,
    };
  }, [panel]);

  const filteredMembers = useMemo(() => {
    if (!panel) return [];
    const q = memberSearch.trim().toLowerCase();
    return panel.members.filter((m) => {
      const statusVal = m.status ?? "ativa";
      if (memberStatusFilter !== "todos" && statusVal !== memberStatusFilter)
        return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.assignments.some((a) => a.function.toLowerCase().includes(q)) ||
        (panel.general &&
          (m.grants || []).some(
            (g) =>
              g.role.toLowerCase().includes(q) ||
              getUnitName(panel.units, g.scope).toLowerCase().includes(q),
          ))
      );
    });
  }, [panel, memberSearch, memberStatusFilter]);

  const filteredUnits = useMemo(() => {
    if (!panel) return [];
    return panel.units.filter(
      (u) => unitFilterKind === "todos" || u.kind === unitFilterKind,
    );
  }, [panel, unitFilterKind]);

  const filteredRequests = useMemo(() => {
    if (!panel) return [];
    const q = requestSearch.trim().toLowerCase();
    return panel.requests.filter((r) => {
      if (requestStatusFilter !== "todas" && r.status !== requestStatusFilter)
        return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        getUnitName(panel.units, r.scope).toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [panel, requestSearch, requestStatusFilter]);

  const filteredLogs = useMemo(() => {
    if (!panel) return [];
    const q = logSearch.trim().toLowerCase();
    return panel.logs.filter((l) => {
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.result.toLowerCase().includes(q)
      );
    });
  }, [panel, logSearch]);

  const accessLevelLabel = panel
    ? panel.general
      ? "Administração geral"
      : panel.scopes.length > 0
      ? "Coordenação por escopo"
      : "Integrante"
    : "";

  const isStatusError =
    Boolean(message) &&
    message !== "Operação concluída." &&
    message !== "Sessão encerrada.";

  const visibleTabs = panel
    ? (
        [
          { id: "geral", label: "Visão geral", show: true },
          { id: "acoes", label: "Ações", show: true },
          {
            id: "integrantes",
            label: `Integrantes (${panel.members.length})`,
            show: panel.members.length > 0,
          },
          {
            id: "estrutura",
            label: `Estrutura (${panel.units.length})`,
            show: panel.units.length > 0,
          },
          {
            id: "solicitacoes",
            label: `Solicitações (${panel.requests.length})`,
            show: panel.requests.length > 0,
          },
          {
            id: "auditoria",
            label: `Auditoria (${panel.logs.length})`,
            show: panel.logs.length > 0,
          },
        ] as const
      ).filter((tab) => tab.show)
    : [];

  const effectiveTab: SectionTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : "geral";

  const controls = !session ? (
    /* Unauthenticated Access / Signup Card (sits beneath official logo in App.tsx) */
    <div className="workspace-dashboard max-w-[31rem] mx-auto px-4 pb-12">
      <section className="dashboard-surface p-5 sm:p-7 space-y-5">
        <div className="space-y-1">
          <p className="dashboard-section-label">Acesso seguro</p>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {signup ? "Cadastro fictício" : "Acesso ao ministério"}
          </h2>
        </div>

        <form
          onSubmit={submit}
          className="space-y-3.5"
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
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              E-mail fictício (@example.test)
            </span>
            <input
              name="email"
              type="email"
              required
              autoComplete="off"
              className={inputBaseClass}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Senha fictícia (mínimo 12 caracteres)
            </span>
            <input
              name="password"
              type="password"
              required
              minLength={12}
              autoComplete="off"
              className={inputBaseClass}
            />
          </label>

          {signup && (
            <>
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Nome fictício
                </span>
                <input
                  required
                  name="name"
                  maxLength={80}
                  className={inputBaseClass}
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  name="minor"
                  type="checkbox"
                  defaultChecked
                  className="rounded-sm border-slate-300 dark:border-[#24395e] text-blue-600 focus:ring-blue-500"
                />
                <span>Aplicar proteção de menor</span>
              </label>
            </>
          )}

          {(sending || message || !connected) && (
            <p
              role="status"
              aria-live="polite"
              className={`text-xs px-3 py-2 rounded-xl border ${
                isStatusError
                  ? "bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800/70 text-rose-800 dark:text-rose-200"
                  : "bg-slate-50 dark:bg-[#080f20] border-slate-200 dark:border-[#1f2e4a] text-slate-700 dark:text-slate-200"
              }`}
            >
              {sending
                ? "Aguarde a resposta do aplicativo…"
                : message ||
                  (!connected
                    ? "Aguardando conexão com os emuladores locais."
                    : "")}
            </p>
          )}

          <button
            disabled={!connected || sending}
            className={`${primaryBtnClass} w-full`}
          >
            {sending ? "Enviando…" : signup ? "Enviar cadastro" : "Entrar"}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] text-center">
          <button
            type="button"
            disabled={sending}
            onClick={() => {
              setSignup(!signup);
              notify("");
            }}
            className="text-xs font-bold text-blue-700 dark:text-cyan-300 hover:underline disabled:opacity-50 cursor-pointer"
          >
            {signup ? "Já tenho cadastro" : "Criar cadastro fictício"}
          </button>
        </div>
      </section>
    </div>
  ) : !panel ? (
    <div className="workspace-dashboard max-w-xl mx-auto px-4 py-8">
      <div className="dashboard-surface p-8 text-center space-y-4">
        {message ? (
          <p role="status" className="text-xs text-rose-700 dark:text-rose-300">
            {message}
          </p>
        ) : (
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        )}
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Carregando painel de gestão…
        </p>
        <button type="button" onClick={handleSignOut} className={secondaryBtnClass}>
          <LogOut size={14} aria-hidden="true" />
          <span>Sair</span>
        </button>
      </div>
    </div>
  ) : panel.own.status !== "ativa" ? (
    /* Pending / Suspended / Revoked profile gate — zero admin functions exposed */
    <div className="workspace-dashboard max-w-xl mx-auto px-4 py-8">
      <section className="dashboard-surface p-6 sm:p-8 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="dashboard-section-label">Meu cadastro</p>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 break-words">
              {panel.own.name}
            </h2>
            <p
              className={`text-xs font-bold mt-1 ${getStatusTextClass(
                panel.own.status,
              )}`}
            >
              Vínculo · {formatStatusLabel(panel.own.status)}
            </p>
          </div>
          <Shield
            size={24}
            className="text-amber-600 dark:text-amber-400 shrink-0"
            aria-hidden="true"
          />
        </div>

        {panel.own.status === "pendente" && (
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Aguardando verificação do vínculo pela administração.
          </p>
        )}

        {panel.own.assignments.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] space-y-1">
            {panel.own.assignments.map((a) => (
              <p
                key={a.scope + a.function}
                className="text-xs text-slate-700 dark:text-slate-200"
              >
                {a.function} · {getUnitName(panel.units, a.scope)}
              </p>
            ))}
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={handleSignOut}
            className={`${secondaryBtnClass} w-full sm:w-auto`}
          >
            <LogOut size={14} aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </section>
    </div>
  ) : (
    /* Active Authenticated Gestão & Administração Dashboard */
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
      {/* 1. Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="dashboard-section-label">Administração do ministério</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 text-balance">
            Gestão e Administração
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 break-words">
            {panel.own.name} ·{" "}
            <span className="font-semibold text-blue-700 dark:text-cyan-300">
              {accessLevelLabel}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className={`${secondaryBtnClass} w-full sm:w-auto shrink-0`}
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sair</span>
        </button>
      </header>

      {/* Inline feedback banner */}
      {message && (
        <div
          role="status"
          aria-live="polite"
          className={`dashboard-surface px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            isStatusError
              ? "border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200"
              : "border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200"
          }`}
        >
          <span className="break-words">{message}</span>
          <button
            type="button"
            onClick={() => notify("")}
            aria-label="Fechar aviso"
            className="p-1 opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* 2. Real Indicators Spotlight */}
      <section
        aria-label="Resumo administrativo"
        className="dashboard-spotlight p-4 sm:p-6 space-y-4"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Users size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Integrantes</span>
            </span>
            <p className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
              {panel.members.length}
            </p>
            {panel.members.length > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {summary.activeMembers} ativos
                {summary.pendingMembers > 0
                  ? ` · ${summary.pendingMembers} pend.`
                  : ""}
              </span>
            )}
          </div>

          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Clock size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>Solicitações pend.</span>
            </span>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-1 ${
                summary.pendingRequests > 0
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-slate-900 dark:text-white"
              }`}
            >
              {summary.pendingRequests}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {panel.requests.length} no total
            </span>
          </div>

          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Building2 size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Estrutura</span>
            </span>
            <p className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
              {panel.units.length}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.nucleosCount} núcleos · {summary.equipesCount} equipes
            </span>
          </div>

          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              {panel.logs.length > 0 ? (
                <FileClock size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldCheck size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              )}
              <span>
                {panel.logs.length > 0 ? "Auditoria" : "Minhas funções"}
              </span>
            </span>
            <p className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
              {panel.logs.length > 0
                ? panel.logs.length
                : panel.own.assignments.length}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {panel.logs.length > 0 ? "registros visíveis" : "atribuições ativas"}
            </span>
          </div>
        </div>

        {/* Actionable pending highlights */}
        {((summary.pendingMembers > 0 && panel.general) ||
          summary.decidableRequests > 0) && (
          <div className="pt-3.5 border-t border-slate-200/70 dark:border-[#1f2e4a] flex flex-wrap items-center gap-2.5 text-xs">
            {summary.pendingMembers > 0 && panel.general && (
              <button
                type="button"
                onClick={() => {
                  setMemberStatusFilter("pendente");
                  setActiveTab("integrantes");
                }}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-300 font-bold hover:bg-amber-500/20 transition-colors text-left cursor-pointer"
              >
                <UserCheck size={13} className="shrink-0" aria-hidden="true" />
                <span>
                  {summary.pendingMembers}{" "}
                  {summary.pendingMembers === 1
                    ? "vínculo aguardando aprovação"
                    : "vínculos aguardando aprovação"}
                </span>
              </button>
            )}

            {summary.decidableRequests > 0 && (
              <button
                type="button"
                onClick={() => openAction("decidir")}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-600/12 text-blue-700 dark:text-cyan-300 font-bold hover:bg-blue-600/20 transition-colors text-left cursor-pointer"
              >
                <CheckCircle2 size={13} className="shrink-0" aria-hidden="true" />
                <span>
                  {summary.decidableRequests}{" "}
                  {summary.decidableRequests === 1
                    ? "solicitação para decidir"
                    : "solicitações para decidir"}
                </span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Section Navigation Tabs */}
      <nav
        aria-label="Seções de gestão"
        className="flex flex-wrap gap-1.5 p-1.5 dashboard-surface"
      >
        {visibleTabs.map((tab) => {
          const active = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-auto sm:flex-initial min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                active
                  ? "bg-blue-600 text-white"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#142340] hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* 4. Active Section Content */}
      {effectiveTab === "geral" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* Own profile & access level */}
          <section className="dashboard-surface p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="dashboard-section-label">Meu perfil e acesso</p>
                <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5 break-words">
                  {panel.own.name}
                </h2>
              </div>
              <ShieldCheck
                size={20}
                className="text-blue-600 dark:text-cyan-300 shrink-0"
                aria-hidden="true"
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className={`font-bold ${getStatusTextClass(panel.own.status)}`}>
                Vínculo: {formatStatusLabel(panel.own.status)}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-blue-700 dark:text-cyan-300">
                {accessLevelLabel}
              </span>
            </div>

            {panel.own.assignments.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] space-y-1.5">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Minhas funções
                </p>
                {panel.own.assignments.map((a) => (
                  <p
                    key={a.scope + a.function}
                    className="text-xs text-slate-600 dark:text-slate-300 break-words"
                  >
                    <strong className="text-slate-900 dark:text-white">
                      {a.function}
                    </strong>{" "}
                    · {getUnitName(panel.units, a.scope)}
                  </p>
                ))}
              </div>
            )}

            {panel.scopes.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] space-y-2">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Permissões concedidas
                </p>
                {panel.scopes.map((g, idx) => (
                  <div
                    key={`${g.role}-${g.scope}-${idx}`}
                    className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {formatRoleLabel(g.role)} · {getUnitName(panel.units, g.scope)}
                    </p>
                    {g.actions.length > 0 && (
                      <p className="text-slate-500 dark:text-slate-400">
                        {g.actions.map(formatRightLabel).join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* MFA & Settings */}
          <div className="space-y-4 sm:space-y-5">
            <details className="dashboard-surface p-4 sm:p-6 group">
              <summary className="flex items-center justify-between gap-2 cursor-pointer list-none">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <KeyRound
                    size={16}
                    className="text-blue-600 dark:text-cyan-300 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Validar segundo fator administrativo</span>
                </span>
                <SlidersHorizontal
                  size={15}
                  className="text-slate-400 shrink-0"
                  aria-hidden="true"
                />
              </summary>
              <form
                className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1f2e4a] space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("mfa", {
                    code: new FormData(e.currentTarget).get("code"),
                  });
                }}
              >
                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Código do fator local (6 dígitos)
                  </span>
                  <input
                    name="code"
                    required
                    maxLength={6}
                    pattern="[0-9]{6}"
                    inputMode="numeric"
                    placeholder="000000"
                    className={`${inputBaseClass} tabular-nums tracking-widest`}
                  />
                </label>
                <button type="submit" className={`${primaryBtnClass} w-full sm:w-auto`}>
                  Validar
                </button>
              </form>
            </details>

            {panel.settings.length > 0 && (
              <section className="dashboard-surface p-4 sm:p-6 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Settings2
                    size={16}
                    className="text-blue-600 dark:text-cyan-300 shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Configurações
                  </h2>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                  {panel.settings.map((s) => (
                    <p
                      key={s.id}
                      className="py-2 first:pt-0 last:pb-0 text-xs text-slate-600 dark:text-slate-300 break-words"
                    >
                      Apresentação ·{" "}
                      <strong className="text-slate-900 dark:text-white">
                        {s.value}
                      </strong>
                    </p>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {effectiveTab === "acoes" && (
        <Changes
          panel={panel}
          run={run}
          initialOp={suggestedOp?.op}
          initialOpSeq={suggestedOp?.seq}
        />
      )}

      {effectiveTab === "integrantes" && panel.members.length > 0 && (
        <section
          aria-label="Integrantes, vínculos e funções"
          className="dashboard-surface overflow-hidden"
        >
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#1f2e4a] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="dashboard-section-label">Equipe cadastrada</p>
                <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                  Vínculos e funções ({filteredMembers.length})
                </h2>
              </div>
              {panel.general && (
                <button
                  type="button"
                  onClick={() => openAction("estado")}
                  className="text-xs font-bold text-blue-700 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Revisar vínculo
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Buscar por nome, função ou permissão..."
                  aria-label="Buscar integrantes"
                  className={`${inputBaseClass} pl-10 pr-9`}
                />
                {memberSearch && (
                  <button
                    type="button"
                    onClick={() => setMemberSearch("")}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <select
                value={memberStatusFilter}
                onChange={(e) => setMemberStatusFilter(e.target.value)}
                aria-label="Filtrar por estado do vínculo"
                className={`${inputBaseClass} sm:w-44 shrink-0`}
              >
                <option value="todos">Todos os vínculos</option>
                <option value="ativa">Ativas</option>
                <option value="pendente">Pendentes</option>
                <option value="suspensa">Suspensas</option>
                <option value="desligada">Desligadas</option>
              </select>
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum integrante encontrado para os filtros atuais.
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a] md:hidden">
                {filteredMembers.map((m) => (
                  <article key={m.id} className="p-4 space-y-2 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                        {m.name}
                      </p>
                      <span
                        className={`text-xs font-bold shrink-0 ${getStatusTextClass(
                          m.status ?? "ativa",
                        )}`}
                      >
                        {formatStatusLabel(m.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                      <span className="font-semibold">Funções:</span>{" "}
                      {m.assignments.map((a) => a.function).join(", ") || "—"}
                    </p>
                    {panel.general && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                        <span className="font-semibold">Permissões:</span>{" "}
                        {m.grants && m.grants.length > 0
                          ? m.grants
                              .map(
                                (g) =>
                                  `${formatRoleLabel(g.role)} (${getUnitName(
                                    panel.units,
                                    g.scope,
                                  )})`,
                              )
                              .join(" · ")
                          : "—"}
                      </p>
                    )}
                  </article>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/90 dark:bg-[#080f20]/70 text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-[#1f2e4a] font-bold">
                      <th className="py-3.5 px-5">Integrante</th>
                      <th className="py-3.5 px-4">Vínculo</th>
                      <th className="py-3.5 px-4">Funções</th>
                      {panel.general && <th className="py-3.5 px-5">Permissões</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                    {filteredMembers.map((m) => (
                      <tr
                        key={m.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#142340]/45 transition-colors"
                      >
                        <td className="py-3.5 px-5 font-bold text-slate-900 dark:text-white">
                          {m.name}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`font-bold ${getStatusTextClass(
                              m.status ?? "ativa",
                            )}`}
                          >
                            {formatStatusLabel(m.status)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                          {m.assignments.map((a) => a.function).join(", ") || "—"}
                        </td>
                        {panel.general && (
                          <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">
                            {m.grants && m.grants.length > 0
                              ? m.grants
                                  .map(
                                    (g) =>
                                      `${formatRoleLabel(g.role)} (${getUnitName(
                                        panel.units,
                                        g.scope,
                                      )})`,
                                  )
                                  .join(" · ")
                              : "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {effectiveTab === "estrutura" && panel.units.length > 0 && (
        <section aria-label="Núcleos e equipes" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="dashboard-section-label">Organização ministerial</p>
              <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                Ministério, núcleos e equipes ({filteredUnits.length})
              </h2>
            </div>

            <select
              value={unitFilterKind}
              onChange={(e) => setUnitFilterKind(e.target.value)}
              aria-label="Filtrar tipo de unidade"
              className={`${inputBaseClass} sm:w-44 shrink-0`}
            >
              <option value="todos">Todos os tipos</option>
              <option value="ministerio">Ministério</option>
              <option value="nucleo">Núcleos</option>
              <option value="equipe">Equipes</option>
            </select>
          </div>

          {filteredUnits.length === 0 ? (
            <div className="dashboard-surface p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma unidade encontrada para o tipo selecionado.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredUnits.map((u) => {
                const assignedCount = panel.members.reduce(
                  (sum, m) =>
                    sum + m.assignments.filter((a) => a.scope === u.id).length,
                  0,
                );
                return (
                  <article
                    key={u.id}
                    className="dashboard-media-card p-4 sm:p-5 space-y-2 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-blue-700 dark:text-cyan-300">
                        {formatUnitKind(u.kind)}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {assignedCount}{" "}
                        {assignedCount === 1 ? "função" : "funções"}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white break-words">
                      {u.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                      {u.path
                        .map((pid) => getUnitName(panel.units, pid))
                        .join(" › ")}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {effectiveTab === "solicitacoes" && panel.requests.length > 0 && (
        <section aria-label="Solicitações" className="dashboard-surface overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#1f2e4a] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="dashboard-section-label">Acompanhamento</p>
                <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                  Solicitações ({filteredRequests.length})
                </h2>
              </div>
              {summary.decidableRequests > 0 && (
                <button
                  type="button"
                  onClick={() => openAction("decidir")}
                  className="text-xs font-bold text-blue-700 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Decidir pendentes
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={requestSearch}
                  onChange={(e) => setRequestSearch(e.target.value)}
                  placeholder="Buscar por código, escopo ou justificativa..."
                  aria-label="Buscar solicitações"
                  className={`${inputBaseClass} pl-10 pr-9`}
                />
                {requestSearch && (
                  <button
                    type="button"
                    onClick={() => setRequestSearch("")}
                    aria-label="Limpar busca de solicitações"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <select
                value={requestStatusFilter}
                onChange={(e) => setRequestStatusFilter(e.target.value)}
                aria-label="Filtrar solicitações por status"
                className={`${inputBaseClass} sm:w-44 shrink-0`}
              >
                <option value="todas">Todos os status</option>
                <option value="pendente">Pendentes</option>
                <option value="aprovada">Aprovadas</option>
                <option value="recusada">Recusadas</option>
              </select>
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma solicitação encontrada para os filtros atuais.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
              {filteredRequests.map((r) => (
                <article
                  key={r.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white break-all">
                        {r.id}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {getUnitName(panel.units, r.scope)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                      {r.reason}
                      {r.author === panel.own.id ? " · Enviada por você" : ""}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold shrink-0 ${getStatusTextClass(
                      r.status,
                    )}`}
                  >
                    {formatStatusLabel(r.status)}
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {effectiveTab === "auditoria" && panel.logs.length > 0 && (
        <section
          aria-label="Histórico administrativo e auditoria"
          className="dashboard-surface overflow-hidden"
        >
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#1f2e4a] space-y-3">
            <div>
              <p className="dashboard-section-label">Registro de eventos</p>
              <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                Histórico administrativo ({filteredLogs.length})
              </h2>
            </div>

            <div className="relative">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Buscar por ação, destino ou resultado..."
                aria-label="Buscar registros de auditoria"
                className={`${inputBaseClass} pl-10 pr-9`}
              />
              {logSearch && (
                <button
                  type="button"
                  onClick={() => setLogSearch("")}
                  aria-label="Limpar busca de auditoria"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum registro encontrado.
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a] md:hidden">
                {filteredLogs.map((l) => (
                  <article key={l.id} className="p-4 space-y-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white break-words">
                        {l.action}
                      </span>
                      <span
                        className={`text-xs font-bold shrink-0 ${getStatusTextClass(
                          l.result,
                        )}`}
                      >
                        {l.result}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-all">
                      {l.target}
                    </p>
                  </article>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/90 dark:bg-[#080f20]/70 text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-[#1f2e4a] font-bold">
                      <th className="py-3 px-5">Ação</th>
                      <th className="py-3 px-4">Destino</th>
                      <th className="py-3 px-5 text-right">Resultado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                    {filteredLogs.map((l) => (
                      <tr
                        key={l.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#142340]/45"
                      >
                        <td className="py-3 px-5 font-bold text-slate-900 dark:text-white">
                          {l.action}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-mono break-all">
                          {l.target}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <span
                            className={`font-bold ${getStatusTextClass(l.result)}`}
                          >
                            {l.result}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );

  if (open && panel?.own.status === "ativa")
    return open(panel, session, controls);
  return controls;
}

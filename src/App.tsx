import React, { useState } from "react";
import { NotificationProvider } from "./context/NotificationContext";
import { ThemeProvider } from "./context/ThemeContext";
import { Navbar, NavTab } from "./components/Navbar";
import { Sidebar } from "./components/Sidebar";
const HomeView = React.lazy(() =>
  import("./views/HomeView").then((module) => ({ default: module.HomeView })),
);
const SchedulesView = React.lazy(() =>
  import("./views/SchedulesView").then((module) => ({
    default: module.SchedulesView,
  })),
);
const RepertoiresView = React.lazy(() =>
  import("./views/RepertoiresView").then((module) => ({
    default: module.RepertoiresView,
  })),
);
const AnnouncementsView = React.lazy(() =>
  import("./views/AnnouncementsView").then((module) => ({
    default: module.AnnouncementsView,
  })),
);
const DevotionalsView = React.lazy(() =>
  import("./views/DevotionalsView").then((module) => ({
    default: module.DevotionalsView,
  })),
);
const SongLibraryView = React.lazy(() =>
  import("./views/SongLibraryView").then((module) => ({
    default: module.SongLibraryView,
  })),
);
const TasksView = React.lazy(() =>
  import("./views/TasksView").then((module) => ({ default: module.TasksView })),
);
const AttendanceReportView = React.lazy(() =>
  import("./views/AttendanceReportView").then((module) => ({
    default: module.AttendanceReportView,
  })),
);
const HelpView = React.lazy(() =>
  import("./views/HelpView").then((module) => ({ default: module.HelpView })),
);
import { OfflineStatusBanner } from "./components/OfflineStatusBanner";

import { AuthContext, identity, useAuth } from "./context/AuthContext";
import { call } from "./services/api";
import { Gestao } from "./features/gestao/Gestao";
import { connect, collection, onSnapshot } from "./services/records";
import { db } from "./firebase/config";
import { clearOfflineStorage } from "./services/offlineStorage";
import type { UserProfile } from "./types";

function MainApp({ controls }: { controls: React.ReactNode }) {
  const { isAdmin, isLeadership, user } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavTab>(
    user.uid === "demo" ? "home" : "admin",
  );
  const [history, setHistory] = useState<NavTab[]>(["home"]);

  // Synchronize with browser history and popstate
  React.useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      if (e.state?.tab) {
        setCurrentTab(e.state.tab);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    if (tab === currentTab) return;
    setHistory((prev) => [...prev, tab]);
    setCurrentTab(tab);
    window.history.pushState({ tab }, "", `#${tab}`);
  };

  const handleGoBack = () => {
    if (history.length > 1) {
      const nextHistory = [...history];
      nextHistory.pop(); // remove current tab
      const previousTab = nextHistory[nextHistory.length - 1];
      setHistory(nextHistory);
      setCurrentTab(previousTab);
      window.history.pushState({ tab: previousTab }, "", `#${previousTab}`);
    } else {
      handleSelectTab("home");
    }
  };

  const handleGoHome = () => {
    handleSelectTab("home");
  };

  // Approved authenticated member
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#080c15] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <OfflineStatusBanner />

      {/* Desktop Sidebar (Linear / Notion style) */}
      <div className="hidden md:block print:hidden">
        <Sidebar currentTab={currentTab} onSelectTab={handleSelectTab} />
      </div>

      {/* Main Content Area with sidebar offset on desktop */}
      <div className="md:pl-64 flex flex-col flex-1 min-w-0">
        <div className="flex justify-between items-center px-5 py-2 text-xs workspace-context print:hidden">
          <span>
            {user.uid === "demo"
              ? "Demonstração · alterações temporárias"
              : "Ambiente local · " + user.displayName}
          </span>
          <button
            className="cursor-pointer font-bold"
            onClick={() => handleSelectTab("admin")}
          >
            Gestão e acesso
          </button>
        </div>
        <Navbar
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          onGoBack={handleGoBack}
          onGoHome={handleGoHome}
          canGoBack={history.length > 1 || currentTab !== "home"}
        />

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-10 md:py-7">
          <React.Suspense fallback={<p role="status">Carregando…</p>}>
            {currentTab === "home" && <HomeView onNavigate={handleSelectTab} />}
            {currentTab === "schedules" && <SchedulesView />}
            {currentTab === "repertoires" && <RepertoiresView />}
            {currentTab === "announcements" && <AnnouncementsView />}
            {currentTab === "devotionals" && <DevotionalsView />}
            {currentTab === "songs" && <SongLibraryView />}
            {currentTab === "tasks" && <TasksView />}
            {currentTab === "attendance" && (isAdmin || isLeadership) && (
              <AttendanceReportView
                onNavigateToSchedule={() => handleSelectTab("schedules")}
              />
            )}
            {currentTab === "admin" && controls}
            {currentTab === "help" && <HelpView />}
          </React.Suspense>
        </main>

        {/* Minimal Footer */}
        <footer className="bg-white/80 dark:bg-[#070b14]/80 border-t border-slate-200/80 dark:border-slate-800/80 py-4 mt-auto print:hidden transition-colors">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                MUSIC CONNECT
              </span>
              <span>•</span>
              <span>Ministério de Louvor & Adoração</span>
            </div>

            <div className="flex items-center gap-4">
              <button
                onClick={() => handleSelectTab("help")}
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                Orientações & Suporte
              </button>
              <span>•</span>
              <span>Ambiente local</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

function Workspace({
  name,
  uid,
  admin,
  session,
  controls,
}: {
  name: string;
  uid: string;
  admin: boolean;
  session: string;
  controls: React.ReactNode;
}) {
  const [profile, setProfile] = useState<UserProfile>(() => {
    return {
      displayName: name,
      uid,
      email: "",
      role: admin ? "admin" : "membro",
      status: "aprovado",
      createdAt: "",
      updatedAt: "",
    };
  });
  React.useEffect(
    () =>
      onSnapshot(collection(db, "users"), (snapshot) => {
        const row = snapshot.docs.find((item) => item.id === uid);
        if (row)
          setProfile((current) => ({
            ...current,
            ...row.data(),
            uid,
            role: admin ? "admin" : "membro",
          }));
      }),
    [uid, admin],
  );
  const [ready, setReady] = useState(false);
  React.useLayoutEffect(() => {
    connect(session);
    setReady(true);
    return () => {
      clearOfflineStorage();
      connect("");
    };
  }, [session]);
  const auth = React.useMemo(
    () =>
      identity(profile, async () => {
        try {
          if (session) await call("sair", {}, session);
        } finally {
          history.replaceState(null, "", location.pathname + "#gestao");
          location.reload();
        }
      }),
    [profile, session],
  );
  if (!ready) return null;
  return (
    <AuthContext.Provider value={auth}>
      <NotificationProvider>
        <MainApp controls={controls} />
      </NotificationProvider>
    </AuthContext.Provider>
  );
}
export default function App() {
  const [demo, setDemo] = useState(location.hash !== "#gestao");
  const access = (
    <div className="max-w-md mx-auto pt-10 px-5 text-center text-slate-900 dark:text-white">
      <img
        width="260"
        height="158"
        className="w-60 sm:w-68 h-auto mx-auto object-contain mb-5 dark:hidden"
        src="/assets/music-connect-logo-light.png"
        alt="MUSIC CONNECT"
      />
      <img
        width="260"
        height="158"
        className="w-60 sm:w-68 h-auto mx-auto object-contain mb-5 hidden dark:block"
        src="/assets/music-connect-logo-dark.png"
        alt="MUSIC CONNECT"
      />
      <h1 className="sr-only">
        MUSIC CONNECT
      </h1>
      <p className="text-sm mb-4">
        Comunicação integrada, escalas ministeriais, repertórios de louvor e
        devocionais.
      </p>
      <button
        className="mb-4 cursor-pointer text-blue-500"
        onClick={() => {
          location.hash = "";
          setDemo(true);
        }}
      >
        Abrir demonstração com dados fictícios
      </button>
    </div>
  );
  return (
    <ThemeProvider>
      {demo ? (
        <Workspace
          name="Ana Silva"
          uid="demo"
          admin={true}
          session=""
          controls={import.meta.env.VITE_PORTABLE ? <p>Para gerenciar contas, abra o MUSIC CONNECT com o servidor local em execução.</p> :
            <button
              className="bg-blue-600 text-white p-3 rounded-xl"
              onClick={() => {
                location.hash = "gestao";
                setDemo(false);
              }}
            >
              Entrar na Gestão
            </button>
          }
        />
      ) : (
        <div className="access">
          {access}
          <Gestao
            open={(panel, session, controls) => (
              <Workspace
                key={session + panel.general + JSON.stringify(panel.scopes)}
                name={panel.own.name}
                uid={panel.own.id}
                admin={panel.general}
                session={session}
                controls={controls}
              />
            )}
          />
        </div>
      )}
    </ThemeProvider>
  );
}

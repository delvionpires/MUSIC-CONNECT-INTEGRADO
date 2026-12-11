import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Music,
  Clock,
  CheckSquare,
  UserCheck,
  Shield,
  HelpCircle,
  LayoutDashboard,
  Moon,
  Sun,
  LogOut,
  User,
  Sparkles,
  ChevronRight,
  WifiOff,
  Download,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getRoleDisplayName } from '../utils/permissions';
import { NavTab } from './Navbar';
import { UserProfileModal } from './UserProfileModal';
import { MemberUnavailabilityModal } from './MemberUnavailabilityModal';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SidebarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab }) => {
  const { userProfile, signOutUser, isAdmin, isLeadership } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { isOffline } = useOfflineSync();
  const { isInstallable, install } = usePWAInstall();

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [unavailModalOpen, setUnavailModalOpen] = useState(false);

  interface NavItem {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badge?: string;
  }

  const sections: { title: string; items: NavItem[] }[] = [
    {
      title: 'Principal',
      items: [
        { id: 'devotionals', label: 'Devocionais', icon: BookOpen },
        { id: 'home', label: 'Início', icon: LayoutDashboard },
        { id: 'announcements', label: 'Avisos da Equipe', icon: Clock },
      ],
    },
    {
      title: 'Louvor & Ministério',
      items: [
        { id: 'schedules', label: 'Escalas & Cultos', icon: Calendar },
        { id: 'repertoires', label: 'Repertórios', icon: Music },
        { id: 'songs', label: 'Biblioteca de Músicas', icon: Music },
        { id: 'tasks', label: 'Tarefas & Checklist', icon: CheckSquare },
      ],
    },
    {
      title: 'Gestão & Apoio',
      items: [
        ...(isAdmin || isLeadership
          ? [
              { id: 'attendance' as NavTab, label: 'Presenças & Frequência', icon: UserCheck },
              { id: 'admin' as NavTab, label: 'Administração Geral', icon: Shield },
            ]
          : []),
        { id: 'help', label: 'Orientações & Ajuda', icon: HelpCircle },
      ],
    },
  ];

  return (
    <>
      <aside className="w-64 bg-slate-900 dark:bg-[#070b14] border-r border-slate-800/80 text-slate-300 flex flex-col h-screen fixed inset-y-0 left-0 z-30 select-none transition-colors sidebar-watermark-glow">
        {/* Brand Lockup */}
        <div className="relative z-10 h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
          <button
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2.5 text-left group focus:outline-hidden cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform overflow-hidden p-1">
              <img
                src="/assets/Logotipo_MAVN_Music_com_Cruz_e__gua_38ae1743.png"
                alt="Logo MAVN Music"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-white tracking-tight">MAVN MUSIC</span>
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-md bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  CONNECT
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">
                Plataforma Ministerial
              </p>
            </div>
          </button>
        </div>

        {/* Offline indicator if disconnected */}
        {isOffline && (
          <div className="relative z-10 mx-3 my-2 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
            <WifiOff size={13} className="shrink-0" />
            <span className="text-[11px] font-medium truncate">Modo Offline Ativo</span>
          </div>
        )}

        {/* Navigation list */}
        <div className="relative z-10 flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {sections.map((sec) => (
            <div key={sec.title} className="space-y-1">
              <h2 className="px-3 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {sec.title}
              </h2>
              <div className="space-y-0.5 pt-1">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onSelectTab(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all group cursor-pointer ${
                        isActive
                          ? 'bg-blue-600 text-white font-semibold shadow-xs shadow-blue-600/30'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          size={16}
                          className={`shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {isActive && <ChevronRight size={13} className="text-white/80 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Quick PWA Install affordance if supported */}
          {isInstallable && (
            <div className="pt-2">
              <button
                onClick={install}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800/80 hover:bg-slate-700/80 text-blue-400 border border-blue-500/20 transition-all cursor-pointer"
              >
                <Download size={14} />
                <span>Instalar Aplicativo (PWA)</span>
              </button>
            </div>
          )}
        </div>

        {/* User profile & footer controls */}
        <div className="relative z-10 p-3 border-t border-slate-800/80 bg-slate-900/80 dark:bg-[#060910]/80 backdrop-blur-xs shrink-0">
          <div className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-slate-800/50 transition-colors">
            <button
              onClick={() => setProfileModalOpen(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
              title="Abrir Perfil e Configurações"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                {userProfile?.photoURL ? (
                  <img
                    src={userProfile.photoURL}
                    alt={userProfile.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  userProfile?.displayName?.charAt(0).toUpperCase() || 'U'
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate group-hover:text-blue-400 transition-colors">
                  {userProfile?.displayName || 'Membro do Louvor'}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {userProfile ? getRoleDisplayName(userProfile.role) : 'Voluntário'}
                </p>
              </div>
            </button>

            {/* Quick Actions */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                onClick={toggleTheme}
                title={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {isDark ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                onClick={signOutUser}
                title="Sair do sistema"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Modals triggered from sidebar */}
      {profileModalOpen && userProfile && (
        <UserProfileModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          userProfile={userProfile}
        />
      )}
      {unavailModalOpen && userProfile && (
        <MemberUnavailabilityModal
          isOpen={unavailModalOpen}
          onClose={() => setUnavailModalOpen(false)}
          targetMember={userProfile}
          canEdit={true}
        />
      )}
    </>
  );
};

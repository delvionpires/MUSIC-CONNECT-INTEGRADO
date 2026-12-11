import React, { useState } from 'react';
import {
  Calendar,
  Music,
  BookOpen,
  Bell,
  HelpCircle,
  Shield,
  Menu,
  X,
  LogOut,
  User,
  CheckCircle2,
  Clock,
  CheckSquare,
  Moon,
  Sun,
  UserCheck,
  ArrowLeft,
  Home,
  LayoutDashboard,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useTheme } from '../context/ThemeContext';
import { getRoleDisplayName } from '../utils/permissions';
import { MemberUnavailabilityModal } from './MemberUnavailabilityModal';
import { UserProfileModal } from './UserProfileModal';
import { PWAInstallButton } from './PWAInstallButton';

export type NavTab =
  | 'home'
  | 'schedules'
  | 'repertoires'
  | 'announcements'
  | 'devotionals'
  | 'songs'
  | 'tasks'
  | 'attendance'
  | 'admin'
  | 'help';

interface NavbarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onGoBack?: () => void;
  onGoHome?: () => void;
  canGoBack?: boolean;
}

const TAB_LABELS: Record<NavTab, { title: string; section: string }> = {
  home: { title: 'Início', section: 'Visão Geral' },
  devotionals: { title: 'Devocionais do Ministério', section: 'Edificação' },
  schedules: { title: 'Escalas & Cultos', section: 'Ministério' },
  repertoires: { title: 'Repertórios de Louvor', section: 'Ministério' },
  songs: { title: 'Biblioteca de Músicas & Cifras', section: 'Acervo' },
  announcements: { title: 'Avisos da Coordenação', section: 'Comunicação' },
  tasks: { title: 'Tarefas & Checklist', section: 'Ministério' },
  attendance: { title: 'Relatório de Presenças', section: 'Gestão' },
  admin: { title: 'Painel Administrativo', section: 'Gestão' },
  help: { title: 'Orientações & Suporte', section: 'Apoio' },
};

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onSelectTab,
  onGoBack,
  onGoHome,
  canGoBack = true,
}) => {
  const { userProfile, signOutUser, isAdmin, isLeadership } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const { isDark, toggleTheme } = useTheme();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [unavailabilityModalOpen, setUnavailabilityModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const activeInfo = TAB_LABELS[currentTab] || { title: 'MAVN Music', section: 'Ministério' };

  const handleNavClick = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <>
      {/* Header Container: Sticky top command bar */}
      <header className="sticky top-0 z-20 mavn-glass border-b border-slate-200/80 dark:border-slate-800/80 transition-colors">
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14 sm:h-16">
            {/* Left: Breadcrumbs & Back Navigation */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {/* Mobile Back / Brand */}
              <div className="flex md:hidden items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTab('home')}
                  className="flex items-center gap-2 text-left"
                >
                  <div className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center p-0.5 overflow-hidden">
                    <img
                      src="/assets/Logotipo_MAVN_Music_com_Cruz_e__gua_38ae1743.png"
                      alt="Logo MAVN Music"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="font-bold text-xs text-slate-900 dark:text-white tracking-tight">
                    MAVN MUSIC
                  </span>
                </button>
              </div>

              {/* Desktop Breadcrumbs (Linear style) */}
              <div className="hidden md:flex items-center gap-2 text-xs">
                <button
                  onClick={onGoHome}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors font-medium cursor-pointer"
                >
                  MAVN
                </button>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <span className="text-slate-400 font-medium">{activeInfo.section}</span>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {activeInfo.title}
                </h1>
              </div>

              {/* Quick back button */}
              {canGoBack && (
                <button
                  type="button"
                  onClick={onGoBack}
                  title="Voltar para a tela anterior"
                  className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft size={13} />
                  <span>Voltar</span>
                </button>
              )}
            </div>

            {/* Right: Actions, Theme, Notifications & User */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Unavailability quick modal shortcut (desktop) */}
              <button
                type="button"
                onClick={() => setUnavailabilityModalOpen(true)}
                className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                title="Cadastrar datas em que você não pode tocar ou cantar"
              >
                <Calendar size={14} className="text-rose-500" />
                <span>Indisponibilidade</span>
              </button>

              {/* Theme Toggle (Modo Palco) */}
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={isDark ? 'Alternar para Modo Claro' : 'Alternar para Modo Palco (Escuro)'}
                aria-label="Alternar tema"
              >
                {isDark ? (
                  <Sun size={17} className="text-amber-400" />
                ) : (
                  <Moon size={17} className="text-slate-600" />
                )}
              </button>

              {/* Notifications Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotificationsOpen(!notificationsOpen);
                    setUserDropdownOpen(false);
                  }}
                  className="relative p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label={`Notificações: ${unreadCount} não lidas`}
                >
                  <Bell size={17} />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-blue-600 text-[9px] font-bold text-white ring-2 ring-white dark:ring-slate-900">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {/* Popover */}
                {notificationsOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 z-50 animate-in fade-in zoom-in-95">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <Bell size={15} className="text-blue-600 dark:text-blue-400" />
                        <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                          Notificações do Ministério
                        </span>
                      </div>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllAsRead}
                          className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                        >
                          Marcar todas como lidas
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 mt-2">
                      {notifications.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-400">
                          Nenhuma notificação no momento.
                        </div>
                      ) : (
                        notifications.map((notif) => (
                          <div
                            key={notif.id}
                            className={`py-2.5 px-2 flex items-start justify-between gap-3 rounded-xl transition-colors ${
                              notif.isRead ? 'opacity-65' : 'bg-blue-50/50 dark:bg-blue-950/20'
                            }`}
                          >
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {notif.title}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                                {notif.message}
                              </p>
                              {notif.createdAt && (
                                <span className="text-[10px] text-slate-400 mt-1 block">
                                  {new Date(notif.createdAt).toLocaleDateString('pt-BR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              )}
                            </div>
                            {!notif.isRead && (
                              <button
                                onClick={() => markAsRead(notif.id)}
                                className="text-blue-600 hover:text-blue-700 dark:text-blue-400 p-1 shrink-0 cursor-pointer"
                                title="Marcar como lida"
                              >
                                <CheckCircle2 size={15} />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* User Avatar & Dropdown (Desktop & Mobile) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setUserDropdownOpen(!userDropdownOpen);
                    setNotificationsOpen(false);
                  }}
                  className="flex items-center gap-2 p-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-blue-600/15 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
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
                  <div className="hidden sm:flex flex-col text-left">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[110px]">
                      {userProfile?.displayName || 'Membro'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-none">
                      {userProfile ? getRoleDisplayName(userProfile.role) : 'Voluntário'}
                    </span>
                  </div>
                </button>

                {userDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-50 animate-in fade-in zoom-in-95">
                    <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {userProfile?.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {userProfile?.email}
                      </p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold border border-blue-200 dark:border-blue-900">
                        {userProfile ? getRoleDisplayName(userProfile.role) : ''}
                      </span>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          setProfileModalOpen(true);
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 font-semibold text-blue-600 dark:text-blue-400 cursor-pointer"
                      >
                        <User size={14} />
                        <span>Meu Perfil & Preferências</span>
                      </button>
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          setUnavailabilityModalOpen(true);
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Calendar size={14} className="text-rose-500" />
                        <span>Minha Indisponibilidade</span>
                      </button>
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          onSelectTab('help');
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                      >
                        <HelpCircle size={14} className="text-slate-400" />
                        <span>Ajuda & Orientações</span>
                      </button>
                    </div>

                    <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          signOutUser();
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut size={14} />
                        <span>Sair da Conta</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Drawer (Sheet) when opened */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs md:hidden flex justify-end">
          <div className="w-72 bg-white dark:bg-[#070b14] h-full shadow-2xl p-5 flex flex-col justify-between overflow-y-auto animate-in slide-in-from-right duration-200">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-600 text-white font-black text-xs flex items-center justify-center">
                    M
                  </div>
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    MAVN Music
                  </span>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {/* All Secondary Navigation items */}
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1">
                  Menu Completo
                </p>
                {[
                  { id: 'home' as NavTab, label: 'Início', icon: LayoutDashboard },
                  { id: 'devotionals' as NavTab, label: 'Devocionais', icon: BookOpen },
                  { id: 'schedules' as NavTab, label: 'Escalas & Cultos', icon: Calendar },
                  { id: 'repertoires' as NavTab, label: 'Repertórios', icon: Music },
                  { id: 'songs' as NavTab, label: 'Biblioteca de Músicas', icon: Music },
                  { id: 'announcements' as NavTab, label: 'Avisos da Equipe', icon: Clock },
                  { id: 'tasks' as NavTab, label: 'Tarefas & Checklist', icon: CheckSquare },
                  ...(isAdmin || isLeadership
                    ? [
                        { id: 'attendance' as NavTab, label: 'Relatório de Presenças', icon: UserCheck },
                        { id: 'admin' as NavTab, label: 'Painel Administrativo', icon: Shield },
                      ]
                    : []),
                  { id: 'help' as NavTab, label: 'Ajuda & Orientações', icon: HelpCircle },
                ].map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Shortcuts */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setProfileModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                >
                  <User size={15} />
                  <span>Meu Perfil & Preferências</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setUnavailabilityModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Calendar size={15} />
                  <span>Cadastrar Indisponibilidade</span>
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  signOutUser();
                }}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
              >
                <LogOut size={15} />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (Fixed thumb navigation) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#070b14]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 px-2 py-1 flex items-center justify-around shadow-lg"
        aria-label="Navegação Inferior"
      >
        {[
          { id: 'home' as NavTab, label: 'Início', icon: Home },
          { id: 'schedules' as NavTab, label: 'Agenda', icon: Calendar },
          { id: 'repertoires' as NavTab, label: 'Música', icon: Music },
          { id: 'announcements' as NavTab, label: 'Comunidade', icon: Bell },
          { id: 'admin' as NavTab, label: 'Gestão', icon: Shield },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl min-w-0 min-h-[44px] transition-all cursor-pointer ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon size={18} className={isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'} />
              <span className="text-[9px] tracking-tight mt-0.5">{tab.label}</span>
            </button>
          );
        })}

        {/* More button to toggle drawer */}
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl min-w-0 min-h-[44px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
        >
          <Menu size={18} className="stroke-[1.8]" />
          <span className="text-[9px] tracking-tight mt-0.5">Mais</span>
        </button>
      </nav>

      {/* Global Modals */}
      {profileModalOpen && userProfile && (
        <UserProfileModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          userProfile={userProfile}
        />
      )}
      {unavailabilityModalOpen && userProfile && (
        <MemberUnavailabilityModal
          isOpen={unavailabilityModalOpen}
          onClose={() => setUnavailabilityModalOpen(false)}
          targetMember={userProfile}
          canEdit={true}
        />
      )}
    </>
  );
};

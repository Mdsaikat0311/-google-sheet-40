import React from 'react';
import {
  LayoutDashboard,
  BarChart3,
  ShoppingBag,
  Settings,
  LogOut,
  X,
  Truck,
  Sun,
  Moon,
} from 'lucide-react';
import { User } from 'firebase/auth';

export type MainTabType = 'home' | 'orders' | 'steadfast' | 'reports' | 'sheet';

interface SidebarProps {
  businessName?: string;
  activeTab: MainTabType;
  setActiveTab: (tab: MainTabType) => void;
  user: User | null;
  onOpenSettings: () => void;
  onLogout?: () => void;
  ordersCount?: number;
  ordersProcessingCount?: number;
  ordersHoldCount?: number;
  steadfastCount?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  businessName,
  activeTab,
  setActiveTab,
  user,
  onOpenSettings,
  onLogout,
  ordersCount = 0,
  ordersProcessingCount,
  ordersHoldCount,
  steadfastCount = 0,
  mobileOpen = false,
  onCloseMobile,
  theme = 'dark',
  onToggleTheme,
}) => {
  const isLight = theme === 'light';
  const isDarkModeOn = theme === 'dark';

  const navItems = [
    {
      id: 'home' as const,
      label: 'হোম',
      sublabel: 'Home',
      icon: LayoutDashboard,
    },
    {
      id: 'orders' as const,
      label: 'অর্ডার',
      sublabel: 'Orders',
      icon: ShoppingBag,
      badge: (ordersProcessingCount !== undefined && ordersHoldCount !== undefined)
        ? (ordersProcessingCount + ordersHoldCount > 0 ? ordersProcessingCount + ordersHoldCount : undefined)
        : ordersCount > 0 ? ordersCount : undefined,
    },
    {
      id: 'steadfast' as const,
      label: 'কুরিয়ার',
      sublabel: 'Courier Entry',
      icon: Truck,
      badge: steadfastCount > 0 ? steadfastCount : undefined,
    },
    {
      id: 'reports' as const,
      label: 'রিপোর্ট',
      sublabel: 'Reports',
      icon: BarChart3,
    },
    {
      id: 'sheet' as const,
      label: 'প্লাগইন সেটিংস',
      sublabel: 'Website & Theme',
      icon: Settings,
    },
  ];

  const handleNavClick = (tabId: MainTabType) => {
    if (tabId === 'sheet') {
      onOpenSettings();
      if (onCloseMobile) {
        onCloseMobile();
      }
      return;
    }
    setActiveTab(tabId);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div
        className={`p-5 border-b flex items-center justify-between ${
          isLight ? 'border-slate-200' : 'border-[#1c2230]'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-lg shrink-0 ${
              isLight
                ? 'bg-gradient-to-tr from-sky-600 to-teal-500 shadow-sky-500/20'
                : 'bg-gradient-to-tr from-pink-600 via-rose-500 to-purple-600 shadow-pink-500/20'
            }`}
          >
            <div className="grid grid-cols-2 gap-1 p-1">
              <span className="w-2 h-2 rounded-sm bg-white" />
              <span className="w-2 h-2 rounded-sm bg-white/70" />
              <span className="w-2 h-2 rounded-sm bg-white/70" />
              <span className="w-2 h-2 rounded-sm bg-white" />
            </div>
          </div>
          <div>
            <h1
              className={`font-bold text-lg tracking-tight flex items-center gap-1.5 ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              {businessName || 'মাই ব্যবসা'}{' '}
              <span
                className={`text-xs px-1.5 py-0.5 rounded border ${
                  isLight
                    ? 'bg-sky-50 text-sky-700 border-sky-200 font-semibold'
                    : 'bg-pink-500/20 text-pink-400 border-pink-500/30'
                }`}
              >
                PRO
              </span>
            </h1>
            <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
              অর্ডার ও কুরিয়ার ড্যাশবোর্ড
            </p>
          </div>
        </div>

        {/* Mobile close button */}
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            className={`md:hidden p-1.5 rounded-lg transition-colors ${
              isLight
                ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                : 'text-gray-400 hover:text-white hover:bg-[#1f2536]'
            }`}
            title="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl font-medium transition-all text-sm group cursor-pointer ${
                isActive
                  ? isLight
                    ? 'bg-sky-50 text-sky-700 border border-sky-200 shadow-xs font-semibold'
                    : 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-lg shadow-pink-600/30 font-semibold'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent'
                  : 'text-gray-400 hover:text-gray-100 hover:bg-[#171b26]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 group-hover:scale-110 ${
                    isActive
                      ? isLight
                        ? 'text-sky-600'
                        : 'text-white'
                      : isLight
                      ? 'text-slate-400 group-hover:text-sky-600'
                      : 'text-gray-400 group-hover:text-pink-400'
                  }`}
                />
                <div className="text-left">
                  <div className="leading-tight">{item.label}</div>
                  <div
                    className={`text-[10px] ${
                      isActive
                        ? isLight
                          ? 'text-sky-600/80'
                          : 'text-pink-100/80'
                        : isLight
                        ? 'text-slate-400'
                        : 'text-gray-500'
                    }`}
                  >
                    {item.sublabel}
                  </div>
                </div>
              </div>

              {item.badge && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                    isActive
                      ? isLight
                        ? 'bg-sky-600 text-white'
                        : 'bg-white text-pink-600'
                      : isLight
                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                      : 'bg-[#1c2230] text-pink-400 border border-pink-500/30'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Dark Mode OFF / ON Quick Toggle */}
      {onToggleTheme && (
        <div className="px-3 mb-2.5">
          <button
            type="button"
            onClick={onToggleTheme}
            className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
              isLight
                ? 'bg-slate-50 hover:bg-sky-50/70 border-slate-200 text-slate-700'
                : 'bg-[#161a25] hover:bg-[#1b2030] border-[#232a3d] text-gray-200'
            }`}
            title={isDarkModeOn ? 'ডার্ক মোড অফ করে হোয়াইট মোড চালু করুন' : 'ডার্ক মোড অন করুন'}
          >
            <span className="flex items-center gap-2">
              {isDarkModeOn ? (
                <Moon className="w-4 h-4 text-purple-400" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
              <span>{isDarkModeOn ? 'ডার্ক মোড: চালু' : 'হোয়াইট মোড: চালু'}</span>
            </span>
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                isDarkModeOn ? 'bg-pink-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  isDarkModeOn ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        </div>
      )}

      {/* Steadfast Courier Integration Badge */}
      <div
        onClick={() => handleNavClick('steadfast')}
        className={`mx-3 mb-3 rounded-xl border p-3 text-xs cursor-pointer transition-all group ${
          isLight
            ? 'bg-teal-50/70 border-teal-200 hover:border-teal-300'
            : 'bg-gradient-to-b from-[#161a25] to-[#12151e] border-[#232a3d] hover:border-purple-500/40'
        }`}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span
            className={`font-semibold flex items-center gap-1.5 ${
              isLight
                ? 'text-slate-800 group-hover:text-teal-700'
                : 'text-gray-200 group-hover:text-purple-300'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            কুরিয়ার সার্ভিস
          </span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
              isLight ? 'bg-teal-100 text-teal-700' : 'bg-purple-500/20 text-purple-300'
            }`}
          >
            এন্ট্রি ট্যাব →
          </span>
        </div>
        <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
          অর্ডার এক ক্লিকে সিলেক্টেড কুরিয়ারে বুকিং ও ট্র্যাক করুন
        </p>
      </div>

      {/* User Profile & Settings */}
      <div
        className={`p-3 border-t flex items-center justify-between ${
          isLight ? 'border-slate-200 bg-slate-50/70' : 'border-[#1c2230] bg-[#0c0e15]'
        }`}
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt="Admin"
              className={`w-9 h-9 rounded-full border object-cover shrink-0 ${
                isLight ? 'border-sky-500/40' : 'border-pink-500/40'
              }`}
              referrerPolicy="no-referrer"
            />
          ) : (
            <div
              className={`w-9 h-9 rounded-full text-white flex items-center justify-center font-bold text-sm shrink-0 ${
                isLight
                  ? 'bg-gradient-to-tr from-sky-600 to-teal-600'
                  : 'bg-gradient-to-tr from-pink-600 to-purple-600'
              }`}
            >
              {user?.displayName ? user.displayName.charAt(0) : 'A'}
            </div>
          )}
          <div className="truncate">
            <p className={`text-xs font-semibold truncate ${isLight ? 'text-slate-800' : 'text-gray-200'}`}>
              {user?.displayName || user?.email?.split('@')[0] || 'অ্যাডমিন'}
            </p>
            <p className={`text-[10px] font-mono truncate ${isLight ? 'text-sky-600' : 'text-pink-400'}`}>
              {user?.email ? user.email : 'Firebase Connected'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {onLogout && user && (
            <button
              onClick={onLogout}
              title="লগআউট"
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                isLight
                  ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                  : 'text-gray-400 hover:text-rose-400 hover:bg-[#181c28]'
              }`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => {
              onOpenSettings();
              if (onCloseMobile) onCloseMobile();
            }}
            title="থিম, প্লাগইন ও ব্যাকআপ সেটিংস"
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isLight
                ? 'text-slate-500 hover:text-sky-600 hover:bg-sky-50'
                : 'text-gray-400 hover:text-pink-400 hover:bg-[#181c28]'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (hidden on mobile, visible from md:) */}
      <aside
        className={`hidden md:flex w-64 border-r flex-col h-screen shrink-0 sticky top-0 z-20 ${
          isLight ? 'bg-white border-slate-200' : 'bg-[#0f121a] border-[#1c2230]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer (visible on mobile when mobileOpen is true) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex animate-fadeIn">
          {/* Backdrop */}
          <div
            className={`fixed inset-0 backdrop-blur-sm transition-opacity ${
              isLight ? 'bg-slate-900/50' : 'bg-black/75'
            }`}
            onClick={onCloseMobile}
          />

          {/* Drawer Body */}
          <div
            className={`relative w-72 max-w-[85vw] border-r h-full shadow-2xl flex flex-col z-10 animate-slideRight ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#0f121a] border-[#1c2230]'
            }`}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};

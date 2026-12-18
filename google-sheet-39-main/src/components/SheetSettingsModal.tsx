import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  CheckCircle2,
  Plus,
  Trash2,
  Globe,
  KeyRound,
  Eye,
  EyeOff,
  PlugZap,
  Edit3,
  Check,
  Sun,
  Moon,
  ShieldCheck,
  AlertTriangle,
  Radio,
  Pencil,
  Store,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  PluginSiteConfig,
  SiteSyncStatus,
  PLUGIN_SITE_STATUS_EVENT,
  getPluginSites,
  savePluginSites,
  pluginTestSite,
  getLastSiteSyncStatuses,
  normalizeSiteUrl,
} from '../services/plugin';

interface SheetSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  spreadsheetId: string;
  onUpdateSpreadsheetId: (id: string) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  isAuthLoading: boolean;
  onSyncNow: () => void;
  isSyncing: boolean;
  onOpenAuthHelp?: () => void;
  selectedTab?: string;
  onUpdateSelectedTab?: (tab: string) => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onBackupNow?: () => void;
  isBackingUp?: boolean;
  businessName?: string;
  onUpdateBusinessName?: (name: string) => void;
}

const createEmptySite = (index: number): PluginSiteConfig => ({
  id: `site-${Date.now()}-${index}`,
  name: '',
  url: '',
  key: '',
});

export const SheetSettingsModal: React.FC<SheetSettingsModalProps> = ({
  isOpen,
  onClose,
  onSyncNow,
  isSyncing,
  theme = 'dark',
  onToggleTheme,
  onBackupNow,
  isBackingUp = false,
  businessName = '',
  onUpdateBusinessName,
}) => {
  const [sites, setSites] = useState<PluginSiteConfig[]>(() => getPluginSites());
  const [editingSiteIds, setEditingSiteIds] = useState<Record<string, boolean>>({});
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [siteStatuses, setSiteStatuses] = useState<Record<string, SiteSyncStatus>>(() =>
    getLastSiteSyncStatuses()
  );
  const [testingSiteIds, setTestingSiteIds] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isEditingAppName, setIsEditingAppName] = useState(false);
  const [appNameDraft, setAppNameDraft] = useState<string>(businessName || '');

  // Main webhook domain deletion warning state & post-delete notice
  const [pendingWebhookDelete, setPendingWebhookDelete] = useState<{
    site: PluginSiteConfig;
    nextSite: PluginSiteConfig | null;
  } | null>(null);
  const [webhookChangedNotice, setWebhookChangedNotice] = useState<{
    deletedUrl: string;
    nextSite: PluginSiteConfig | null;
  } | null>(null);

  const buildInitialEditingMap = (list: PluginSiteConfig[]) => {
    const map: Record<string, boolean> = {};
    list.forEach((s) => {
      const connected = !!String(s.url || '').trim() && !!String(s.key || '').trim();
      if (!connected) {
        map[s.id] = true;
      }
    });
    return map;
  };

  useEffect(() => {
    const onStatus = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SiteSyncStatus>>)?.detail;
      if (detail && typeof detail === 'object') {
        setSiteStatuses(detail);
      } else {
        setSiteStatuses(getLastSiteSyncStatuses());
      }
    };
    window.addEventListener(PLUGIN_SITE_STATUS_EVENT, onStatus);
    return () => window.removeEventListener(PLUGIN_SITE_STATUS_EVENT, onStatus);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const localSites = getPluginSites();
    const initialList = localSites.length > 0 ? localSites : [createEmptySite(1)];
    setSites(initialList);
    setEditingSiteIds(buildInitialEditingMap(initialList));
    setSiteStatuses(getLastSiteSyncStatuses());
    setPendingWebhookDelete(null);
    setWebhookChangedNotice(null);
    setAppNameDraft(businessName || '');
    setIsEditingAppName(false);

    // Merge server-saved pluginSites URLs/names if local values are empty
    fetch('/api/config')
      .then((r) => {
        if (!r.ok) return null;
        const ct = r.headers.get('content-type') || '';
        return ct.includes('application/json') ? r.json() : null;
      })
      .then((cfg) => {
        if (!cfg) return;
        const hasLocalFilled = localSites.some((s) => s.url || s.key);
        if (!hasLocalFilled && Array.isArray(cfg.pluginSites) && cfg.pluginSites.length > 0) {
          const mergedList = cfg.pluginSites.map((s: any, idx: number) => ({
            id: String(s?.id || `site-${idx + 1}`),
            name: String(s?.name || ''),
            url: String(s?.url || ''),
            key: '',
          }));
          setSites(mergedList);
          setEditingSiteIds(buildInitialEditingMap(mergedList));
        } else if (!hasLocalFilled && cfg.pluginUrl) {
          const fallbackList = [{ id: 'site-1', name: '', url: String(cfg.pluginUrl), key: '' }];
          setSites(fallbackList);
          setEditingSiteIds(buildInitialEditingMap(fallbackList));
        }
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAddSite = () => {
    const newSite = createEmptySite(sites.length + 1);
    setSites((prev) => [...prev, newSite]);
    setEditingSiteIds((prev) => ({ ...prev, [newSite.id]: true }));
  };

  const handleEditSite = (id: string) => {
    setEditingSiteIds((prev) => ({ ...prev, [id]: true }));
  };

  const handleCollapseSite = (id: string) => {
    setEditingSiteIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleUpdateSite = (id: string, field: keyof PluginSiteConfig, value: string) => {
    setSites((prev) =>
      prev.map((site) => (site.id === id ? { ...site, [field]: value } : site))
    );
  };

  const activeWebhookSite =
    sites.find((s) => !!s.url.trim() && !!s.key.trim()) ||
    sites.find((s) => !!s.url.trim()) ||
    null;

  const applySiteRemoval = (id: string, persistNow: boolean = false) => {
    let updatedList: PluginSiteConfig[] = [];
    if (sites.length <= 1) {
      const cleared = { ...sites[0], name: '', url: '', key: '' };
      updatedList = [cleared];
      setEditingSiteIds({ [cleared.id]: true });
    } else {
      updatedList = sites.filter((site) => site.id !== id);
    }
    setSites(updatedList);
    if (persistNow) {
      const cleaned = updatedList.map((s, idx) => ({
        id: s.id || `site-${idx + 1}`,
        name: (s.name || '').trim(),
        url: (s.url || '').trim().replace(/\/+$/, ''),
        key: (s.key || '').trim(),
      }));
      savePluginSites(cleaned);
    }
  };

  const handleRemoveSite = (id: string) => {
    const target = sites.find((s) => s.id === id);
    if (!target) return;

    // The active/first connected website owns the webhook URL: show an in-app warning modal before deleting
    const savedConnected = getPluginSites().filter((s) => s.url.trim() && s.key.trim());
    const isMainWebhookOwner =
      activeWebhookSite?.id === id ||
      savedConnected[0]?.id === id;

    if (isMainWebhookOwner && (target.url.trim() || target.key.trim())) {
      const nextSite =
        sites.find((s) => s.id !== id && !!s.url.trim() && !!s.key.trim()) ||
        sites.find((s) => s.id !== id && !!s.url.trim()) ||
        null;
      setPendingWebhookDelete({ site: target, nextSite });
      return;
    }

    applySiteRemoval(id, false);
  };

  const handleConfirmMainWebhookDelete = () => {
    if (!pendingWebhookDelete) return;
    const { site, nextSite } = pendingWebhookDelete;
    applySiteRemoval(site.id, true);
    setWebhookChangedNotice({
      deletedUrl: site.url.trim() || site.name?.trim() || 'মূল ওয়েবসাইট',
      nextSite,
    });
    setPendingWebhookDelete(null);
  };

  const toggleKeyVisibility = (id: string) => {
    setVisibleKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConfirmAppName = () => {
    const trimmed = appNameDraft.trim();
    if (!trimmed) {
      setAppNameDraft(businessName || '');
      setIsEditingAppName(false);
      return;
    }
    onUpdateBusinessName?.(trimmed);
    setAppNameDraft(trimmed);
    setIsEditingAppName(false);
  };

  const normalizeSitesDraft = (rawSites: PluginSiteConfig[]): PluginSiteConfig[] =>
    rawSites.map((s, idx) => ({
      id: s.id || `site-${idx + 1}`,
      name: (s.name || '').trim(),
      url: normalizeSiteUrl(s.url || ''),
      key: (s.key || '').trim(),
    }));

  const handleTestSingleSite = async (site: PluginSiteConfig) => {
    const normalized: PluginSiteConfig = {
      ...site,
      url: normalizeSiteUrl(site.url || ''),
      key: (site.key || '').trim(),
    };
    if (!normalized.url || !normalized.key) return;
    setTestingSiteIds((prev) => ({ ...prev, [site.id]: true }));
    try {
      const status = await pluginTestSite(normalized);
      setSiteStatuses((prev) => ({ ...prev, [site.id]: status }));
    } finally {
      setTestingSiteIds((prev) => ({ ...prev, [site.id]: false }));
    }
  };

  const handleSaveAndRefreshNow = async () => {
    const cleanedSites = normalizeSitesDraft(sites);
    savePluginSites(cleanedSites);
    setSites(cleanedSites);
    onSyncNow();
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const trimmedAppName = appNameDraft.trim();
      if (trimmedAppName && trimmedAppName !== (businessName || '').trim()) {
        onUpdateBusinessName?.(trimmedAppName);
      }
      setIsEditingAppName(false);

      const cleanedSites = normalizeSitesDraft(sites);

      savePluginSites(cleanedSites);
      setSites(cleanedSites);

      const activeCleaned = cleanedSites.filter((s) => s.url && s.key);
      const testResults = await Promise.all(activeCleaned.map((s) => pluginTestSite(s)));
      const nextStatusMap: Record<string, SiteSyncStatus> = {};
      testResults.forEach((st) => {
        nextStatusMap[st.siteId] = st;
      });
      setSiteStatuses((prev) => ({ ...prev, ...nextStatusMap }));

      const nextEditMap = buildInitialEditingMap(cleanedSites);
      testResults.forEach((st) => {
        if (!st.ok) {
          nextEditMap[st.siteId] = true;
        }
      });
      setEditingSiteIds(nextEditMap);

      onSyncNow();

      const anyFailed = testResults.some((st) => !st.ok);
      if (!anyFailed) {
        setSaveSuccess(true);
        setTimeout(() => {
          setSaveSuccess(false);
          onClose();
        }, 900);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const connectedCount = sites.filter((s) => s.url.trim() && s.key.trim()).length;

  const isLight = theme === 'light';
  const isDarkModeOn = theme === 'dark';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fadeIn ${
        isLight ? 'bg-slate-900/50' : 'bg-black/80'
      }`}
    >
      <div
        className={`w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] ${
          isLight
            ? 'bg-white border-slate-200 text-slate-800'
            : 'bg-[#121520] border-[#22293d]'
        }`}
      >
        {/* Header */}
        <div
          className={`p-5 border-b flex items-center justify-between ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0e111a] border-[#1c2232]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <PlugZap className={`w-5 h-5 shrink-0 ${isLight ? 'text-sky-600' : 'text-emerald-400'}`} />
            <div className="min-w-0">
              <h3 className={`text-base font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                প্লাগইন ও ওয়েবসাইট সেটিংস
              </h3>
              <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                {connectedCount > 0
                  ? `${connectedCount} টি ওয়েবসাইট সংযুক্ত`
                  : 'আপনার ওয়েবসাইট ও প্লাগইন যুক্ত করুন'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isLight
                ? 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/70'
                : 'text-gray-400 hover:text-white hover:bg-[#1c2232]'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* App / Business Name Editor Card (Syncs directly with top-corner header) */}
          <div
            className={`p-3.5 rounded-xl border ${
              isLight
                ? 'bg-slate-50 border-slate-200'
                : 'bg-[#171b28] border-[#262f44]'
            }`}
          >
            {isEditingAppName ? (
              <div className="space-y-2">
                <label className={`text-[11px] font-semibold flex items-center gap-1.5 ${isLight ? 'text-slate-600' : 'text-gray-300'}`}>
                  <Store className={`w-3.5 h-3.5 ${isLight ? 'text-sky-600' : 'text-pink-400'}`} />
                  <span>অ্যাপের নাম পরিবর্তন করুন:</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={appNameDraft}
                    onChange={(e) => setAppNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmAppName();
                      } else if (e.key === 'Escape') {
                        setAppNameDraft(businessName || '');
                        setIsEditingAppName(false);
                      }
                    }}
                    placeholder="যেমন: Gift Magic BD"
                    maxLength={60}
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-bold focus:outline-none ${
                      isLight
                        ? 'bg-white border-slate-300 text-slate-900 focus:border-sky-500'
                        : 'bg-[#0f121a] border-[#2e3852] text-white focus:border-pink-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleConfirmAppName}
                    className={`p-2 rounded-lg text-white cursor-pointer transition-colors shrink-0 ${
                      isLight
                        ? 'bg-sky-600 hover:bg-sky-500'
                        : 'bg-pink-600 hover:bg-pink-500'
                    }`}
                    title="নাম সেভ করুন"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAppNameDraft(businessName || '');
                      setIsEditingAppName(false);
                    }}
                    className={`p-2 rounded-lg border cursor-pointer transition-colors shrink-0 ${
                      isLight
                        ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                        : 'bg-[#0f121a] border-[#262f44] text-gray-300 hover:bg-[#1e2436]'
                    }`}
                    title="বাতিল"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isLight
                        ? 'bg-white text-sky-600 border border-slate-200 shadow-xs'
                        : 'bg-[#0f121a] text-pink-400 border border-[#262f44]'
                    }`}
                  >
                    <Store className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                      অ্যাপের নাম
                    </div>
                    <div className={`text-sm font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {businessName || 'মাই ব্যবসা'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAppNameDraft(businessName || '');
                    setIsEditingAppName(true);
                  }}
                  className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                    isLight
                      ? 'bg-white border-slate-200 text-slate-600 hover:text-sky-600 hover:border-sky-300 hover:bg-sky-50'
                      : 'bg-[#0f121a] border-[#262f44] text-gray-300 hover:text-pink-400 hover:border-pink-500/40 hover:bg-pink-500/10'
                  }`}
                  title="নাম পরিবর্তন করুন"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Appearance / Dark Mode OFF Toggle */}
          {onToggleTheme && (
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                isLight
                  ? 'bg-sky-50/70 border-sky-200'
                  : 'bg-[#171b28] border-[#262f44]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    isLight
                      ? 'bg-white text-sky-600 border border-sky-200 shadow-xs'
                      : 'bg-[#0f121a] text-amber-300 border border-[#262f44]'
                  }`}
                >
                  {isDarkModeOn ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className={`font-bold text-xs ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    ডার্ক মোড ({isDarkModeOn ? 'চালু' : 'বন্ধ — হোয়াইট মোড'})
                  </div>
                  <p className={`text-[11px] leading-snug ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                    বন্ধ করলে চোখে আরামদায়ক হোয়াইট ও কুল কালার চালু হবে
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isDarkModeOn}
                onClick={onToggleTheme}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none ${
                  isDarkModeOn ? 'bg-pink-600' : 'bg-slate-300'
                }`}
                title={isDarkModeOn ? 'ডার্ক মোড অফ করুন (হোয়াইট মোড)' : 'ডার্ক মোড অন করুন'}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    isDarkModeOn ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Website + Plugin List */}
          <div className="space-y-2.5">
            {sites.map((site, index) => {
              const isConnected = !!site.url.trim() && !!site.key.trim();
              const isEditing = !!editingSiteIds[site.id];
              const isKeyVisible = !!visibleKeys[site.id];
              const displayName = (site.name || '').trim() || `ওয়েবসাইট #${index + 1}`;
              const isWebhookMain = activeWebhookSite?.id === site.id && !!site.url.trim();
              const siteStatus = siteStatuses[site.id];
              const isTesting = !!testingSiteIds[site.id];
              const hasSyncError = Boolean(siteStatus && !siteStatus.ok);

              if (isConnected && !isEditing) {
                return (
                  <div
                    key={site.id}
                    className={`px-3 py-2.5 rounded-xl border space-y-1.5 ${
                      hasSyncError
                        ? isLight
                          ? 'bg-rose-50 border-rose-300'
                          : 'bg-rose-950/30 border-rose-500/50'
                        : isWebhookMain
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-300'
                          : 'bg-emerald-950/35 border-emerald-500/50'
                        : isLight
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-emerald-950/20 border-emerald-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            hasSyncError ? 'bg-rose-400' : 'bg-emerald-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-xs font-bold truncate ${isLight ? 'text-slate-900' : 'text-gray-100'}`}>
                              {displayName}
                            </span>
                            {isWebhookMain && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                                  isLight
                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                }`}
                              >
                                <Radio className="w-2.5 h-2.5" />
                                Webhook মূল ওয়েবসাইট
                              </span>
                            )}
                            {siteStatus && siteStatus.ok && (
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                                  isLight
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {siteStatus.orderCount} টি অর্ডার
                              </span>
                            )}
                          </div>
                          <div className={`text-[10px] font-mono truncate ${isLight ? 'text-slate-500' : 'text-emerald-300/80'}`}>
                            {site.url}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTestSingleSite(site)}
                          disabled={isTesting}
                          className="p-1 rounded-lg text-gray-300 hover:text-sky-300 hover:bg-sky-500/15 transition-colors cursor-pointer disabled:opacity-50"
                          title="সংযোগ ও অর্ডার চেক করুন"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditSite(site.id)}
                          className="p-1 rounded-lg text-gray-300 hover:text-emerald-300 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                          title="এডিট করুন"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSite(site.id)}
                          className="p-1 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title={
                            isWebhookMain
                              ? 'মূল Webhook ওয়েবসাইট ডিলিট করুন (সতর্কতা সহ)'
                              : sites.length > 1
                              ? 'ওয়েবসাইট মুছুন'
                              : 'তথ্য খালি করুন'
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {hasSyncError && (
                      <div
                        className={`text-[11px] font-medium px-2 py-1 rounded-lg border ${
                          isLight
                            ? 'bg-rose-100/80 border-rose-300 text-rose-800'
                            : 'bg-rose-950/60 border-rose-500/35 text-rose-300'
                        }`}
                      >
                        সংযোগ ত্রুটি: {siteStatus.error}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={site.id}
                  className={`space-y-3 p-3.5 rounded-xl border relative ${
                    hasSyncError
                      ? isLight
                        ? 'bg-rose-50/70 border-rose-300'
                        : 'bg-rose-950/25 border-rose-500/40'
                      : 'bg-emerald-950/20 border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold text-[11px]">
                        ওয়েবসাইট #{index + 1}
                      </span>
                      {isWebhookMain && (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                            isLight
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          <Radio className="w-2.5 h-2.5" />
                          Webhook মূল ওয়েবসাইট
                        </span>
                      )}
                      {isConnected && siteStatus?.ok && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          সংযুক্ত ({siteStatus.orderCount} টি অর্ডার)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isConnected && (
                        <button
                          type="button"
                          onClick={() => handleTestSingleSite(site)}
                          disabled={isTesting}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50 ${
                            isLight
                              ? 'bg-white border-slate-300 text-sky-700 hover:bg-sky-50'
                              : 'bg-[#0f121a] border-[#29334a] text-sky-300 hover:bg-sky-500/15'
                          }`}
                          title="ওয়েবসাইট সংযোগ ও অর্ডার পরীক্ষা করুন"
                        >
                          <RefreshCw className={`w-3 h-3 ${isTesting ? 'animate-spin' : ''}`} />
                          <span>{isTesting ? 'চেক হচ্ছে...' : 'টেস্ট'}</span>
                        </button>
                      )}
                      {isConnected && (
                        <button
                          type="button"
                          onClick={() => handleCollapseSite(site.id)}
                          className="p-1.5 rounded-lg text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                          title="সম্পন্ন"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveSite(site.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={
                          isWebhookMain
                            ? 'মূল Webhook ওয়েবসাইট ডিলিট করুন (সতর্কতা সহ)'
                            : sites.length > 1
                            ? 'ওয়েবসাইট মুছুন'
                            : 'তথ্য খালি করুন'
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {hasSyncError && (
                    <div
                      className={`text-[11px] font-medium px-2.5 py-1.5 rounded-lg border ${
                        isLight
                          ? 'bg-rose-100 border-rose-300 text-rose-800'
                          : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      সংযোগ ত্রুটি: {siteStatus.error}
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">
                      দোকান / ওয়েবসাইটের নাম (ঐচ্ছিক):
                    </label>
                    <input
                      type="text"
                      value={site.name || ''}
                      onChange={(e) => handleUpdateSite(site.id, 'name', e.target.value)}
                      placeholder={`যেমন: My Shop ${index + 1}`}
                      className="w-full bg-[#0f121a] border border-[#262f44] rounded-lg px-3 py-2 text-xs text-gray-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-gray-400 flex items-center gap-1 mb-1">
                      <Globe className="w-3 h-3 text-emerald-400" />
                      <span>ওয়েবসাইট URL:</span>
                    </label>
                    <input
                      type="text"
                      value={site.url}
                      onChange={(e) => handleUpdateSite(site.id, 'url', e.target.value)}
                      placeholder="https://yourshop.com"
                      className="w-full bg-[#0f121a] border border-[#262f44] rounded-lg px-3 py-2 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-gray-400 flex items-center gap-1 mb-1">
                      <KeyRound className="w-3 h-3 text-emerald-400" />
                      <span>প্লাগইন API Key / লিঙ্ক (X-AIBD-Key):</span>
                    </label>
                    <div className="relative">
                      <input
                        type={isKeyVisible ? 'text' : 'password'}
                        value={site.key}
                        onChange={(e) => handleUpdateSite(site.id, 'key', e.target.value)}
                        placeholder="X-AIBD-Key"
                        className="w-full bg-[#0f121a] border border-[#262f44] rounded-lg pl-3 pr-9 py-2 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => toggleKeyVisibility(site.id)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 cursor-pointer"
                        title={isKeyVisible ? 'লুকান' : 'দেখুন'}
                      >
                        {isKeyVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Webhook Original Website Summary & Post-Delete Notice */}
          {webhookChangedNotice && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1.5 ${
                isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-amber-950/35 border-amber-500/45 text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  আগের Webhook মূল ওয়েবসাইট ({webhookChangedNotice.deletedUrl}) ডিলিট করা হয়েছে।
                </span>
              </div>
              <p className="pl-6 leading-relaxed">
                {webhookChangedNotice.nextSite ? (
                  <>
                    এখন নতুন Webhook মূল ওয়েবসাইট:{' '}
                    <strong className="underline">
                      {webhookChangedNotice.nextSite.name?.trim() || webhookChangedNotice.nextSite.url}
                    </strong>{' '}
                    (<span className="font-mono">{webhookChangedNotice.nextSite.url}</span>)
                  </>
                ) : (
                  'এখন আর কোনো সংযুক্ত ওয়েবসাইট নেই, তাই Webhook URL নিষ্ক্রিয় আছে।'
                )}
              </p>
              <p className="pl-6 font-semibold text-rose-400">
                কুরিয়ার ড্যাশবোর্ডে (Steadfast / Pathao / RedX / Carrybee) গিয়ে অবশ্যই নতুন Webhook URL পরিবর্তন/আপডেট করুন।
              </p>
            </div>
          )}

          {/* Plus (+) Button to Add Unlimited Websites & Plugins */}
          <button
            type="button"
            onClick={handleAddSite}
            className={`w-full py-2.5 px-3 rounded-xl border border-dashed font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 ${
              isLight
                ? 'border-sky-300 bg-sky-50/70 hover:bg-sky-100/70 text-sky-700'
                : 'border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300'
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>আরও ওয়েবসাইট ও প্লাগইন যোগ করুন</span>
          </button>

          {saveSuccess && (
            <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-[11px] flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>সফলভাবে ওয়েবসাইট ও প্লাগইন সেটিংস সেভ করা হয়েছে!</span>
            </div>
          )}

          {/* Sync Trigger & Save Button */}
          <div className="flex flex-wrap items-center justify-between pt-2 border-t border-[#1c2232] gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleSaveAndRefreshNow}
                disabled={isSyncing || isSaving}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1b202e] hover:bg-[#252c3f] border border-[#29334a] text-gray-300 font-medium transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'সিঙ্ক হচ্ছে...' : 'এখনই রিফ্রেশ করুন'}</span>
              </button>

              {onBackupNow && (
                <button
                  type="button"
                  onClick={onBackupNow}
                  disabled={isBackingUp}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 font-semibold text-xs transition-all cursor-pointer disabled:opacity-50"
                  title="ক্যালেন্ডার, প্রোডাক্ট, ওয়েবসাইট ও সেটিংস এখনই Firebase ক্লাউডে সেভ করুন"
                >
                  <ShieldCheck className={`w-3.5 h-3.5 ${isBackingUp ? 'animate-pulse' : ''}`} />
                  <span>{isBackingUp ? 'ব্যাকআপ হচ্ছে...' : 'ক্লাউড ব্যাকআপ সেভ'}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                saveSuccess
                  ? 'bg-emerald-600 text-white'
                  : isLight
                  ? 'bg-sky-600 hover:bg-sky-500 text-white shadow-sm'
                  : 'bg-pink-600 hover:bg-pink-500 text-white'
              }`}
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>সেভ হচ্ছে...</span>
                </>
              ) : saveSuccess ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>সেভ হয়েছে!</span>
                </>
              ) : (
                'সংরক্ষণ করুন'
              )}
            </button>
          </div>
        </div>
      </div>

      {/* In-App Confirmation Warning Modal for Deleting Main Webhook Website */}
      {pendingWebhookDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div
            className={`w-full max-w-sm rounded-2xl border shadow-2xl overflow-hidden ${
              isLight
                ? 'bg-white border-amber-300 text-slate-800'
                : 'bg-[#141824] border-amber-500/45 text-gray-100'
            }`}
          >
            <div
              className={`p-4 border-b flex items-center gap-2.5 ${
                isLight ? 'bg-amber-50 border-amber-200' : 'bg-amber-950/35 border-amber-500/30'
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h4 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  মূল Webhook ওয়েবসাইট ডিলিট সতর্কতা!
                </h4>
                <p className={`text-[11px] ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                  এই ডোমেইনটির সাথে Webhook URL যুক্ত আছে
                </p>
              </div>
            </div>

            <div className="p-4 space-y-3 text-xs leading-relaxed">
              <div
                className={`p-2.5 rounded-xl border ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0e111a] border-[#252d44]'
                }`}
              >
                <div className="text-[10px] opacity-70">ডিলিট হতে যাওয়া মূল ওয়েবসাইট:</div>
                <div className="font-bold text-rose-400 truncate">
                  {pendingWebhookDelete.site.name?.trim() || pendingWebhookDelete.site.url}
                </div>
                {pendingWebhookDelete.site.url && (
                  <div className="font-mono text-[11px] opacity-80 truncate">
                    {pendingWebhookDelete.site.url}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p>
                  • এটি ডিলিট করলে আপনার বর্তমান <strong>Webhook URL পরিবর্তন হয়ে যাবে</strong>।
                </p>
                <p>
                  •{' '}
                  {pendingWebhookDelete.nextSite ? (
                    <>
                      ডিলিট করার পর এখন নতুন Webhook মূল ওয়েবসাইট হবে:{' '}
                      <strong className={isLight ? 'text-emerald-700' : 'text-emerald-300'}>
                        {pendingWebhookDelete.nextSite.name?.trim() || pendingWebhookDelete.nextSite.url}
                      </strong>{' '}
                      (<span className="font-mono text-[11px]">{pendingWebhookDelete.nextSite.url}</span>)
                    </>
                  ) : (
                    <>
                      ডিলিট করার পর আর কোনো সংযুক্ত ওয়েবসাইট থাকবে না, তাই{' '}
                      <strong className="text-rose-400">Webhook কাজ করা বন্ধ হয়ে যাবে</strong>।
                    </>
                  )}
                </p>
                <p className={`font-bold ${isLight ? 'text-rose-700' : 'text-amber-300'}`}>
                  • ডিলিটের পর কুরিয়ার ড্যাশবোর্ডে (Steadfast / Pathao / RedX / Carrybee) গিয়ে অবশ্যই নতুন Webhook URL পরিবর্তন করতে হবে।
                </p>
              </div>
            </div>

            <div
              className={`p-3.5 border-t flex items-center justify-end gap-2 ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0e111a] border-[#1f2639]'
              }`}
            >
              <button
                type="button"
                onClick={() => setPendingWebhookDelete(null)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                    : 'bg-[#1a1f2e] border-[#2b344d] text-gray-300 hover:bg-[#23293d]'
                }`}
              >
                বাতিল করুন
              </button>
              <button
                type="button"
                onClick={handleConfirmMainWebhookDelete}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-sm cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>হ্যাঁ, ডিলিট করুন</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

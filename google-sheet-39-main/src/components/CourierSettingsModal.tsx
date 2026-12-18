import React, { useState, useEffect } from 'react';
import { HubWebhookPanel } from './HubWebhookPanel';
import {
  X,
  Truck,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  Plus,
  Trash2,
  ShieldCheck,
  Save,
} from 'lucide-react';
import {
  SavedCourierConfig,
  CourierProvider,
  hasCourierCredentials,
} from '../services/couriers';

interface CourierSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  couriers: SavedCourierConfig[];
  initialCourierId?: string;
  onSave: (updated: SavedCourierConfig[]) => void;
}

const PROVIDER_META: Record<
  CourierProvider,
  { badge: string; hint: string; colorClass: string }
> = {
  steadfast: {
    badge: 'Steadfast (স্টেডফাস্ট)',
    hint: 'Steadfast মার্চেন্ট ড্যাশবোর্ডের API Key ও Secret Key দিন।',
    colorClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15',
  },
  carrybee: {
    badge: 'Carrybee (কারিবি)',
    hint: 'Carrybee Merchant API Integration থেকে Client ID, Client Secret, Client Context এবং Store ID দিন।',
    colorClass: 'text-amber-300 border-amber-500/40 bg-amber-500/15',
  },
  pathao: {
    badge: 'Pathao (পাঠাও)',
    hint: 'Pathao Developer API থেকে Client ID, Client Secret, মার্চেন্ট ইমেইল (Username), পাসওয়ার্ড ও Store ID দিন।',
    colorClass: 'text-rose-300 border-rose-500/40 bg-rose-500/15',
  },
  redx: {
    badge: 'RedX (রেডেক্স)',
    hint: 'RedX Merchant Dashboard → Developer API থেকে API Access Token (JWT) এবং Pickup Store ID দিন।',
    colorClass: 'text-red-300 border-red-500/40 bg-red-500/15',
  },
  custom: {
    badge: 'Custom Courier (কাস্টম)',
    hint: 'আপনার নিজস্ব কুরিয়ার কোড, API Key অথবা Webhook URL সেভ করুন।',
    colorClass: 'text-sky-300 border-sky-500/40 bg-sky-500/15',
  },
};

export const CourierSettingsModal: React.FC<CourierSettingsModalProps> = ({
  isOpen,
  onClose,
  couriers,
  initialCourierId,
  onSave,
}) => {
  const [drafts, setDrafts] = useState<SavedCourierConfig[]>(couriers);
  const [activeId, setActiveId] = useState<string>(initialCourierId || couriers[0]?.id || 'steadfast');
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDrafts(couriers.map((c) => ({ ...c, credentials: { ...c.credentials } })));
    if (initialCourierId && couriers.some((c) => c.id === initialCourierId)) {
      setActiveId(initialCourierId);
    } else if (couriers.length > 0) {
      setActiveId(couriers[0].id);
    }
    setSavedNotice(false);
  }, [isOpen, couriers, initialCourierId]);

  if (!isOpen) return null;

  const activeCourier = drafts.find((c) => c.id === activeId) || drafts[0];

  const updateField = (field: string, value: any) => {
    if (!activeCourier) return;
    setDrafts((prev) =>
      prev.map((c) => (c.id === activeCourier.id ? { ...c, [field]: value } : c))
    );
  };

  const updateCredential = (key: string, value: string) => {
    if (!activeCourier) return;
    setDrafts((prev) =>
      prev.map((c) =>
        c.id === activeCourier.id
          ? {
              ...c,
              credentials: {
                ...c.credentials,
                [key]: value,
              },
            }
          : c
      )
    );
  };

  const handleAddCustomCourier = () => {
    const newId = `custom-${Date.now()}`;
    const newItem: SavedCourierConfig = {
      id: newId,
      provider: 'custom',
      name: `নতুন কুরিয়ার ${drafts.filter((d) => d.provider === 'custom').length + 1}`,
      enabled: true,
      sandbox: false,
      credentials: {
        customCode: '',
        apiKey: '',
        secretKey: '',
        webhookUrl: '',
      },
    };
    setDrafts((prev) => [...prev, newItem]);
    setActiveId(newId);
  };

  const handleDeleteCustom = (id: string) => {
    setDrafts((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeId === id && next.length > 0) {
        setActiveId(next[0].id);
      }
      return next;
    });
  };

  const toggleSecret = (key: string) => {
    setShowSecrets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveAll = () => {
    const stamped = drafts.map((c) => ({
      ...c,
      updatedAt: new Date().toISOString(),
    }));
    onSave(stamped);
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 700);
  };

  const renderSecretInput = (
    label: string,
    credKey: keyof SavedCourierConfig['credentials'],
    placeholder: string,
    isSecret = true
  ) => {
    const val = String(activeCourier?.credentials?.[credKey] || '');
    const visible = !isSecret || Boolean(showSecrets[`${activeCourier.id}_${credKey}`]);
    return (
      <div>
        <label className="text-[11px] text-gray-400 flex items-center gap-1 mb-1">
          <KeyRound className="w-3 h-3 text-purple-400" />
          <span>{label}</span>
        </label>
        <div className="relative">
          <input
            type={visible ? 'text' : 'password'}
            value={val}
            onChange={(e) => updateCredential(credKey, e.target.value)}
            placeholder={placeholder}
            className="w-full bg-[#0d1018] border border-[#283047] rounded-lg pl-3 pr-9 py-2 text-xs font-mono text-gray-100 focus:outline-none focus:border-purple-500"
          />
          {isSecret && (
            <button
              type="button"
              onClick={() => toggleSecret(`${activeCourier.id}_${credKey}`)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 cursor-pointer"
              title={visible ? 'লুকান' : 'দেখুন'}
            >
              {visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  const meta = activeCourier ? PROVIDER_META[activeCourier.provider] : PROVIDER_META.steadfast;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg bg-[#121520] border border-[#242c42] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0d1019] border-b border-[#1e2436] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-600 flex items-center justify-center text-white shadow">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                কুরিয়ার API ও কোড সেটিংস
              </h3>
              <p className="text-[11px] text-gray-400">
                Steadfast, Carrybee, Pathao, RedX বা কাস্টম কুরিয়ারের কোড সেভ করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#1e2436] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Courier Tabs Selector */}
        <div className="px-4 py-3 bg-[#151926] border-b border-[#22293d] flex items-center gap-1.5 flex-wrap">
          {drafts.map((c) => {
            const isActive = c.id === activeCourier?.id;
            const ready = hasCourierCredentials(c);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-purple-600/25 text-white border-purple-500 shadow-sm'
                    : 'bg-[#10131e] text-gray-300 border-[#262e45] hover:bg-[#1a1f31]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    ready ? 'bg-emerald-400' : 'bg-gray-600'
                  }`}
                />
                <span>{c.name}</span>
                {c.bnLabel && (
                  <span className="text-[10px] text-gray-400">({c.bnLabel})</span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleAddCustomCourier}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-purple-500/50 text-purple-300 bg-purple-500/10 hover:bg-purple-500/20 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>নতুন কুরিয়ার</span>
          </button>
        </div>

        {/* Active Courier Form */}
        {activeCourier && (
          <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${meta.colorClass}`}>
                {meta.badge}
              </span>
              <div className="flex items-center gap-2">
                {hasCourierCredentials(activeCourier) ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    কোড সেভ করা আছে
                  </span>
                ) : (
                  <span className="text-[11px] text-amber-300/80">কোড সেভ করা নেই</span>
                )}

                {activeCourier.provider === 'custom' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustom(activeCourier.id)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    title="মুছুন"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <p className="text-[11px] text-gray-400 leading-relaxed bg-[#0f131d] border border-[#22293d] rounded-lg px-3 py-2">
              {meta.hint}
            </p>

            {/* Steadfast Fields */}
            {activeCourier.provider === 'steadfast' && (
              <div className="space-y-3">
                {renderSecretInput('API Key (Api-Key):', 'apiKey', 'Steadfast Api-Key', false)}
                {renderSecretInput('Secret Key (Secret-Key):', 'secretKey', 'Steadfast Secret-Key', true)}
              </div>
            )}

            {/* Carrybee Fields */}
            {activeCourier.provider === 'carrybee' && (
              <div className="space-y-3">
                {renderSecretInput('Client ID (Client-ID):', 'clientId', 'Carrybee Client ID', false)}
                {renderSecretInput('Client Secret (Client-Secret):', 'clientSecret', 'Carrybee Client Secret', true)}
                {renderSecretInput('Client Context (Client-Context):', 'clientContext', 'Carrybee Client Context', false)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSecretInput('Store ID (ঐচ্ছিক - অটো খুঁজে নেবে):', 'storeId', 'যেমন: store_xxx', false)}
                  {renderSecretInput(
                    'API Base URL:',
                    'baseUrl',
                    'https://developers.carrybee.com',
                    false
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {renderSecretInput('Default City ID (ঐচ্ছিক):', 'cityId', 'অটো ম্যাচ', false)}
                  {renderSecretInput('Default Zone ID (ঐচ্ছিক):', 'zoneId', 'অটো ম্যাচ', false)}
                </div>
              </div>
            )}

            {/* Pathao Fields */}
            {activeCourier.provider === 'pathao' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSecretInput('Client ID:', 'clientId', 'Pathao Client ID', false)}
                  {renderSecretInput('Client Secret:', 'clientSecret', 'Pathao Client Secret', true)}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSecretInput('Username (মার্চেন্ট ইমেইল):', 'username', 'merchant@email.com', false)}
                  {renderSecretInput('Password:', 'password', 'Pathao Password', true)}
                </div>
                {renderSecretInput('Store ID (ঐচ্ছিক - অটো খুঁজে নেবে):', 'storeId', 'যেমন: 12345', false)}
              </div>
            )}

            {/* RedX Fields */}
            {activeCourier.provider === 'redx' && (
              <div className="space-y-3">
                {renderSecretInput('API Access Token (JWT):', 'accessToken', 'RedX JWT Token', true)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSecretInput('Pickup Store ID (ঐচ্ছিক):', 'pickupStoreId', 'অটো খুঁজে নেবে', false)}
                  {renderSecretInput('Default Area ID (ঐচ্ছিক):', 'defaultAreaId', 'ঠিকানা থেকে অটো ম্যাচ', false)}
                </div>
              </div>
            )}

            {/* Custom Courier Fields */}
            {activeCourier.provider === 'custom' && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-gray-400 block mb-1">কুরিয়ার নাম:</label>
                  <input
                    type="text"
                    value={activeCourier.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="যেমন: Paperfly / Sundarban / My Carrybee"
                    className="w-full bg-[#0d1018] border border-[#283047] rounded-lg px-3 py-2 text-xs text-gray-100 focus:outline-none focus:border-purple-500"
                  />
                </div>
                {renderSecretInput('কুরিয়ার কোড / মার্চেন্ট কোড:', 'customCode', 'আপনার সেভ করা কোড', false)}
                {renderSecretInput('API / Webhook URL:', 'webhookUrl', 'https://...', false)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSecretInput('API Key / Token (ঐচ্ছিক):', 'apiKey', 'API Key', false)}
                  {renderSecretInput('Secret Key (ঐচ্ছিক):', 'secretKey', 'Secret Key', true)}
                </div>
              </div>
            )}

            {/* Sandbox toggle (for Pathao, RedX, Carrybee) */}
            {activeCourier.provider !== 'steadfast' && activeCourier.provider !== 'custom' && (
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0f131d] border border-[#22293d] cursor-pointer">
                <span className="text-xs text-gray-300">Sandbox / Test Mode ব্যবহার করুন</span>
                <input
                  type="checkbox"
                  checked={Boolean(activeCourier.sandbox)}
                  onChange={(e) => updateField('sandbox', e.target.checked)}
                  className="accent-purple-500 w-4 h-4"
                />
              </label>
            )}

            <HubWebhookPanel />

            {savedNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>কুরিয়ার সেটিংস সফলভাবে সংরক্ষণ করা হয়েছে!</span>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#0d1019] border-t border-[#1e2436] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1a1f2e] hover:bg-[#232a3e] text-gray-300 text-xs font-semibold border border-[#2a3249] cursor-pointer"
          >
            বাতিল
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-purple-600/25 cursor-pointer active:scale-95"
          >
            <Save className="w-3.5 h-3.5" />
            <span>সংরক্ষণ করুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};

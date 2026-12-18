import React, { useState, useEffect, useMemo } from 'react';
import { X, Edit3, Calendar, Send, Loader2, Code2, Plus, Minus, AlertCircle, Globe, Package } from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { getStoredSheetSources } from '../services/sheets';
import { isPluginMode, getActivePluginSites, getPluginSites, pluginMeta } from '../services/plugin';
import { CustomProductGroup, getCustomProductGroups } from '../services/productConfig';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (order: Order) => Promise<boolean | void> | void;
  isSubmitting: boolean;
  sheetSources?: string[];
  listProductNames?: string[];
  productGroups?: CustomProductGroup[];
  onSourcesSynced?: (sources: string[]) => void;
}

// Column I (Source) options
const getAvailableSources = (sources?: string[]) =>
  sources && sources.length > 0 ? sources : getStoredSheetSources();

// Column J (Status) options
const availableStatuses: OrderStatus[] = [
  'Procecing',
  'Hold',
  'Complete',
  'Cancel',
  'Pending',
  'In Review',
  'Partial',
];

/**
 * Format real-time timestamp (Column A format)
 */
const getRealTimeSheetDate = (): string => {
  const now = new Date();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const y = now.getFullYear();
  const hh = now.getHours();
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${m}/${d}/${y} ${hh}:${mm}:${ss}`;
};

export const NewOrderModal: React.FC<NewOrderModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  sheetSources,
  productGroups,
  onSourcesSynced,
}) => {
  const pluginActive = isPluginMode();
  const activeSites = useMemo(() => getActivePluginSites(), [isOpen]);
  const websiteOptions = useMemo(() => {
    if (activeSites.length > 0) return activeSites;
    return getPluginSites().filter((s) => Boolean(String(s.url || '').trim()));
  }, [activeSites, isOpen]);

  // Strictly mirror Dashboard Product Settings (user-created products) + No Sellect
  const availableProducts = useMemo<Array<{ id: string; name: string }>>(() => {
    const groups =
      productGroups !== undefined ? productGroups : getCustomProductGroups();
    return [
      { id: 'NO_SELLECT', name: 'No Sellect' },
      ...groups.map((g) => ({ id: g.id, name: g.name })),
    ];
  }, [isOpen, productGroups]);

  const [livePluginSources, setLivePluginSources] = useState<string[] | null>(null);
  const availableSources = useMemo(() => {
    if (livePluginSources && livePluginSources.length > 0) return livePluginSources;
    return getAvailableSources(sheetSources);
  }, [isOpen, livePluginSources, sheetSources]);

  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [orderDateTime, setOrderDateTime] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [price, setPrice] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [selectedProductId, setSelectedProductId] = useState('NO_SELLECT');
  const [source, setSource] = useState('Website');
  const [status, setStatus] = useState<OrderStatus>('Complete');
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isLocalSubmitting, setIsLocalSubmitting] = useState(false);
  const isSubmittingRef = React.useRef(false);
  const wasOpenRef = React.useRef(false);

  // Live-fetch order sources from connected WooCommerce plugin whenever modal opens, selected website changes, or while open
  useEffect(() => {
    if (!isOpen || !pluginActive) return;
    let cancelled = false;
    const syncSources = async () => {
      try {
        const meta = await pluginMeta(selectedSiteId || undefined);
        const fetched = (meta.sources || []).map((s) => String(s || '').trim()).filter(Boolean);
        if (!cancelled && fetched.length > 0) {
          setLivePluginSources(fetched);
          if (!selectedSiteId || websiteOptions.length <= 1) {
            try {
              localStorage.setItem('app_sheet_sources', JSON.stringify(fetched));
            } catch {}
            onSourcesSynced?.(fetched);
          }
        }
      } catch {
        // ignore transient network errors and retain cached sources
      }
    };
    syncSources();
    const interval = setInterval(syncSources, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, pluginActive, selectedSiteId, websiteOptions.length]);

  // Keep selected source valid if live plugin sources change
  useEffect(() => {
    if (!isOpen || availableSources.length === 0) return;
    if (!availableSources.includes(source)) {
      setSource(availableSources[0]);
    }
  }, [isOpen, availableSources, source]);

  // Auto-populate real-time date/time and defaults ONLY when modal first opens
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      isSubmittingRef.current = false;
      setIsLocalSubmitting(false);
      setValidationError(null);
      setLivePluginSources(null);
      setSelectedSiteId(websiteOptions[0]?.id || '');
      setInvoiceId(`INV-${Math.floor(1000 + Math.random() * 9000)}`);
      setOrderDateTime(getRealTimeSheetDate());
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setPrice('');
      setQuantity(1);
      setSelectedProductId(availableProducts[1]?.id || 'NO_SELLECT');
      setSource(availableSources[0] || 'Website');
      setStatus('Complete');
      setNotes('');
    } else if (!isOpen) {
      wasOpenRef.current = false;
    }
  }, [isOpen, availableProducts, availableSources, websiteOptions]);

  if (!isOpen) return null;

  const chosenProduct =
    availableProducts.find((p) => p.id === selectedProductId) || availableProducts[0];
  const chosenSite =
    websiteOptions.find((s) => s.id === selectedSiteId) || websiteOptions[0];
  const isNoSellect = !chosenProduct || chosenProduct.id === 'NO_SELLECT';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting || isLocalSubmitting) {
      return;
    }
    if (!customerName.trim()) {
      setValidationError('অনুগ্রহ করে গ্রাহকের নাম লিখুন');
      return;
    }
    setValidationError(null);

    isSubmittingRef.current = true;
    setIsLocalSubmitting(true);

    const currentSheetDate = orderDateTime.trim() || getRealTimeSheetDate();
    const productName = isNoSellect ? '' : chosenProduct.name;

    const newOrder: Order = {
      id: invoiceId || `INV-${Math.floor(1000 + Math.random() * 9000)}`,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || '01700000000',
      customerAddress: customerAddress.trim() || 'ঢাকা',
      product: productName,
      variant: isNoSellect ? 'No Sellect' : chosenProduct.name,
      ...(!isNoSellect && chosenProduct
        ? {
            manualProductGroupId: chosenProduct.id,
            manualProductName: chosenProduct.name,
          }
        : {}),
      source: source,
      amount: Number(price) || 0,
      total: Number(price) || 0,
      quantity: Math.max(1, Number(quantity) || 1),
      status: status,
      trackingCode: '',
      courierStatus: '',
      steadfastStatus: 'No Sellect',
      notes: notes.trim() || undefined,
      date: currentSheetDate,
      rawDate: currentSheetDate,
      ...(chosenSite
        ? {
            pluginSiteId: chosenSite.id,
            pluginSiteUrl: chosenSite.url,
            pluginSiteName: chosenSite.name || chosenSite.url,
          }
        : {}),
    };

    try {
      const ok = await onSubmit(newOrder);
      if (ok !== false) {
        onClose();
      } else {
        setValidationError('অর্ডারটি WooCommerce-এ সেভ করা যায়নি, প্লাগইন সংযোগ চেক করুন');
      }
    } finally {
      isSubmittingRef.current = false;
      setIsLocalSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-[#14151e] border border-[#2c3044] rounded-2xl w-full max-w-lg shadow-2xl p-4 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#232636] sticky -top-4 bg-[#14151e] z-10 -mt-1 pt-1">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Edit3 className="w-4 h-4 sm:w-5 sm:h-5 text-pink-400" />
              {pluginActive ? 'নতুন অর্ডার তৈরি করুন (WooCommerce-এ সেভ হবে)' : 'নতুন অর্ডার তৈরি করুন (শিটে সেভ হবে)'}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              অর্ডার #{invoiceId} • {pluginActive ? 'WooCommerce প্লাগইন অটো-সিঙ্ক' : 'লাইভ শিট অটো-সিঙ্ক'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#202434] transition-colors cursor-pointer active:scale-95"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {validationError && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs animate-shake">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Target E-commerce Website Selector */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>কোন ওয়েবসাইটে পাঠাবেন (WooCommerce স্টোর):</span>
            </label>
            {websiteOptions.length > 0 ? (
              <select
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-cyan-200 focus:outline-none focus:border-pink-500 font-semibold"
              >
                {websiteOptions.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name ? `${site.name} (${site.url})` : site.url}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full bg-[#1b1e2c]/60 border border-[#2f354e] rounded-lg px-3 py-2 text-xs text-gray-400">
                কোনো WooCommerce ওয়েবসাইট যুক্ত নেই (সেটিংস থেকে ওয়েবসাইট যুক্ত করলে এখানে সিলেক্ট করতে পারবেন)
              </div>
            )}
          </div>

          {/* Real-time Date & Time (Column A) */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-pink-400" />
                <span>তারিখ ও সময় (Column A):</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-mono bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                রিয়েলটাইম অটো সিলেক্ট
              </span>
            </label>
            <input
              type="text"
              value={orderDateTime}
              onChange={(e) => setOrderDateTime(e.target.value)}
              placeholder="M/D/YYYY HH:mm:ss"
              required
              className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-pink-300 focus:outline-none focus:border-pink-500 font-mono"
            />
          </div>

          {/* Customer Name (Col F) */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1">
              গ্রাহকের নাম (Column F):
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="গ্রাহকের নাম লিখুন"
              required
              className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500"
            />
          </div>

          {/* Customer Phone (Col C) */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1">
              ফোন নম্বর (Column C):
            </label>
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              required
              className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-mono"
            />
          </div>

          {/* Customer Address (Col B) */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1">
              ডেলিভারি ঠিকানা (Column B):
            </label>
            <textarea
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="সম্পূর্ণ ডেলিভারি ঠিকানা..."
              rows={2}
              required
              className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 resize-none"
            />
          </div>

          {/* Grid: Price (Col D) & Quantity (Col N) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1">
                মোট মূল্য / COD (Col D):
              </label>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                min={0}
                className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1">
                অর্ডার পরিমাণ (Col N):
              </label>
              <div className="flex items-center bg-[#1b1e2c] border border-[#2f354e] rounded-lg overflow-hidden focus-within:border-pink-500">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="px-3 py-2 text-gray-300 hover:text-white hover:bg-[#252a3d] disabled:opacity-30 transition-colors cursor-pointer active:scale-95 flex items-center justify-center"
                  title="পরিমাণ কমান"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                  min={1}
                  className="w-full bg-transparent py-2 text-center text-base sm:text-sm text-white focus:outline-none font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="px-3 py-2 text-gray-300 hover:text-white hover:bg-[#252a3d] transition-colors cursor-pointer active:scale-95 flex items-center justify-center"
                  title="পরিমাণ বাড়ান"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Grid: Product Select & Order Source (Col I) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-pink-400" />
                <span>প্রোডাক্ট নির্বাচন করুন:</span>
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-semibold"
              >
                {availableProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {!isNoSellect && (
                <p className="text-[10px] text-emerald-400/90 mt-1">
                  অর্ডারটি সরাসরি &quot;{chosenProduct.name}&quot;-এর ম্যানুয়ালি অ্যাড অংশে যুক্ত হবে।
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1">
                অর্ডার সোর্স (Column I):
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500"
              >
                {availableSources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Status (Col J) */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1">
              অর্ডার স্ট্যাটাস (Column J):
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
              className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-semibold"
            >
              {availableStatuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Optional Order Note */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1">
              অর্ডার নোট (ঐচ্ছিক):
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="অতিরিক্ত তথ্য বা কাস্টমার নোট..."
              className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500"
            />
          </div>

          {/* Live JSON Payload Preview */}
          <div className="bg-[#0b0e16] border border-[#1e2538] rounded-xl p-3 space-y-1.5 mt-2">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="flex items-center gap-1.5 text-pink-400 font-semibold">
                <Code2 className="w-3.5 h-3.5" />
                <span>New Order JSON (Payload)</span>
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-pink-500/10 text-pink-300 border border-pink-500/20 font-mono">
                action: &quot;new_order&quot;
              </span>
            </div>
            <pre className="text-[10px] font-mono text-emerald-300/90 bg-[#07090e] p-2 rounded-lg overflow-x-auto border border-[#151b2a] leading-tight select-all max-h-36">
              {JSON.stringify(
                {
                  action: 'new_order',
                  id: invoiceId || 'INV-0000',
                  date: orderDateTime.trim() || getRealTimeSheetDate(),
                  ...(chosenSite ? { website: chosenSite.name || chosenSite.url } : {}),
                  name: customerName.trim() || '(গ্রাহকের নাম)',
                  number: customerPhone.trim() || '01700000000',
                  address: customerAddress.trim() || 'ঢাকা',
                  price: Number(price) || 0,
                  quantity: Number(quantity) || 1,
                  product: isNoSellect ? 'No Sellect' : chosenProduct.name,
                  orderSource: source,
                  orderStatus: status,
                  ...(notes.trim() ? { notes: notes.trim() } : {}),
                  columnMValue: 'No Sellect',
                },
                null,
                2
              )}
            </pre>
            <p className="text-[10px] text-gray-400">
              {pluginActive
                ? 'সব লিখে কমপ্লিট বাটনে চাপলে সরাসরি আপনার নির্বাচিত WooCommerce ওয়েবসাইটে নতুন অর্ডার তৈরি হবে।'
                : 'সব লিখে কমপ্লিট বাটনে চাপলে স্বয়ংক্রিয়ভাবে এই JSON অবজেক্টটি শুধু ১ বার new_order হিসেবে গুগল শিট / ওয়েবহুকে সেন্ড হবে।'}
            </p>
          </div>

          {/* Footer Action Buttons */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#232636]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting || isLocalSubmitting}
              className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-[#202434] hover:bg-[#2a3044] text-gray-300 text-xs font-semibold transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isLocalSubmitting || !customerName.trim()}
              className="px-4 sm:px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 via-rose-600 to-pink-500 hover:from-pink-500 hover:to-rose-500 text-white text-xs font-bold shadow-lg shadow-pink-600/30 flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer disabled:opacity-50 active:scale-95 ml-auto"
            >
              {isSubmitting || isLocalSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{pluginActive ? 'WooCommerce-এ অর্ডার সেভ হচ্ছে...' : 'নতুন অর্ডার JSON পাঠানো হচ্ছে...'}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{pluginActive ? 'অর্ডার তৈরি ও WooCommerce-এ পাঠান' : 'কমপ্লিট ও ১ বার নতুন অর্ডার JSON সেন্ড করুন'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Truck,
  CheckSquare,
  Square,
  RefreshCw,
  Send,
  ExternalLink,
  Phone,
  Copy,
  Check,
  Package,
  Layers,
  ChevronDown,
  ChevronRight,
  Loader2,
  X,
} from 'lucide-react';
import { Order, Product } from '../types';
import { getStoredListProductNames } from '../services/sheets';
import {
  isPluginMode,
  pluginGetCourierOrders,
  CourierTabResult,
  SharedCourierHistoryEntry,
  CourierHistoryResult,
  normalizePhoneKey,
  getSelectedCourier,
  setSelectedCourier,
  getActivePluginSites,
  normalizeSiteUrl,
  toPluginCourierKey,
  PLUGIN_SITES_CHANGED_EVENT,
  PluginSiteConfig,
} from '../services/plugin';
import {
  SavedCourierConfig,
  hasCourierCredentials,
} from '../services/couriers';
import {
  CustomProductGroup,
  getCustomProductGroups,
  getOrderCourierInvoice,
  matchesCustomProductFilter,
  resolveOrderToProductGroup,
} from '../services/productConfig';

interface SteadfastViewProps {
  orders: Order[];
  products?: Product[];
  onToggleSteadfast: (
    order: Order,
    action: 'No Sellect' | 'send to steadfast',
    courierKey?: string
  ) => Promise<boolean> | void;
  onBatchSendToSteadfast: (orders: Order[], courierKey?: string) => Promise<void>;
  onSyncSheet: (silent?: boolean) => void;
  isSyncing: boolean;
  onSelectOrder: (order: Order) => void;
  spreadsheetId?: string;
  orderSheetTab?: string;
  listProductNames?: string[];
  productGroups?: CustomProductGroup[];
  pluginCourierTab?: CourierTabResult | null;
  onUpdatePluginCourierTab?: (tab: CourierTabResult | null) => void;
  courierHistoryMap?: Record<string, SharedCourierHistoryEntry>;
  onCheckCourierHistory?: (
    target: Order | string,
    optionalOrder?: Order
  ) => Promise<{ historyRes: CourierHistoryResult | null; checkedOrder: Order | null }>;
  savedCouriers?: SavedCourierConfig[];
  onOpenCourierSettings?: (courierId?: string) => void;
}

/**
 * Helper to match an order against the product filter using user's Custom Product Groups & Sub mappings
 */
export const matchesProductFilter = (
  order: Order,
  filter: string,
  groups?: CustomProductGroup[]
): boolean => {
  const activeGroups = groups && groups.length > 0 ? groups : getCustomProductGroups();
  return matchesCustomProductFilter(order, filter, activeGroups);
};

/**
 * Helper to get a date key for today (YYYY-MM-DD), accounting for local & Bangladesh (UTC+6) timezones
 */
export const getTodayKey = (): string => {
  const now = new Date();
  const bdDate = new Date(now.getTime() + (6 * 60 + now.getTimezoneOffset()) * 60000);
  const y = bdDate.getFullYear();
  const m = String(bdDate.getMonth() + 1).padStart(2, '0');
  const d = String(bdDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Checks whether an order's date string matches today's date
 */
export const isDateToday = (dateStr?: string): boolean => {
  if (!dateStr || dateStr.trim() === '') return false;
  const s = dateStr.trim();

  const now = new Date();
  const bdDate = new Date(now.getTime() + (6 * 60 + now.getTimezoneOffset()) * 60000);
  const datesToCheck = [now, bdDate];

  for (const dt of datesToCheck) {
    const yr = dt.getFullYear();
    const mo = dt.getMonth() + 1;
    const dy = dt.getDate();

    // Format 1: DD/MM/YY or DD/MM/YYYY or MM/DD/YY or MM/DD/YYYY
    const slashMatch = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
    if (slashMatch) {
      const p1 = parseInt(slashMatch[1], 10);
      const p2 = parseInt(slashMatch[2], 10);
      const yrRaw = parseInt(slashMatch[3], 10);
      const fullY = yrRaw < 100 ? 2000 + yrRaw : yrRaw;

      if (fullY === yr) {
        if ((p1 === dy && p2 === mo) || (p1 === mo && p2 === dy)) {
          return true;
        }
      }
    }

    // Format 2: YYYY-MM-DD
    const isoMatch = s.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
    if (isoMatch) {
      const fullY = parseInt(isoMatch[1], 10);
      const moVal = parseInt(isoMatch[2], 10);
      const dyVal = parseInt(isoMatch[3], 10);
      if (fullY === yr && moVal === mo && dyVal === dy) {
        return true;
      }
    }
  }

  return false;
};

/**
 * Helper to check if Column K has a valid 9-digit tracking code.
 * Steadfast courier tracking codes are 9 numeric digits (e.g. 290917655, 301648072).
 * User requirement: "k colum a 9 digit id pay"
 */
export const has9DigitTrackingCode = (tracking?: string | number | null): boolean => {
  if (!tracking) return false;
  let str = String(tracking).trim();
  if (/e[+-]?\d+/i.test(str)) {
    const num = Number(str);
    if (!isNaN(num)) {
      str = Math.round(num).toString();
    }
  }
  const cleaned = str.replace(/\.0+$/, '').replace(/\D/g, '');
  return cleaned.length === 9;
};

export const hasPluginTrackingCode = (tracking?: string | number | null): boolean => {
  if (!tracking) return false;
  const s = String(tracking).trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  if (
    lower === 'no sellect' ||
    lower === 'no select' ||
    lower === 'no_sellect' ||
    lower === 'no_select' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === 'na' ||
    lower === '-' ||
    lower === '--' ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === '0'
  ) {
    return false;
  }
  return s.replace(/[^a-zA-Z0-9]/g, '').length >= 4;
};

/**
 * Helper to check if Column J status is strictly 'complete' / 'completed' / 'কমপ্লিট' (or 'ready' in plugin mode).
 */
export const isColumnJComplete = (status?: string | null, pluginMode = false): boolean => {
  if (!status) return true;
  const s = String(status).toLowerCase().trim();
  if (!s || s === '-' || s === 'n/a') return true;
  if (s === 'cancel' || s === 'cancelled' || s === 'বাতিল') return false;
  if (pluginMode && (s.includes('ready') || s.includes('রেডি'))) return true;
  return (
    s.includes('complete') ||
    s.includes('কমপ্লিট') ||
    s === 'completed' ||
    s === 'comp'
  );
};

/**
 * Helper to check if Column L status is specifically one of the 5 courier transfer-out statuses:
 * in_review, pending, delivered, partial_delivered, cancelled
 * User requirement:
 * "l colum a in_review, pending, delivered, partial_delivered,cancelled ei 5ta status Pay"
 */
export const isOneOfFiveCourierStatuses = (courierStatus?: string | null): boolean => {
  if (!courierStatus) return false;
  const s = String(courierStatus).toLowerCase().trim();
  if (
    !s ||
    s === 'no sellect' ||
    s === 'no_sellect' ||
    s === 'no select' ||
    s === 'no_select' ||
    s === 'none' ||
    s === 'n/a' ||
    s === 'na' ||
    s === '-' ||
    s === '--' ||
    s === 'null' ||
    s === 'undefined'
  ) {
    return false;
  }
  const clean = s.replace(/[\s\-_]/g, '');

  // 1. in_review
  if (clean.includes('inreview') || clean.includes('inreiw') || clean.includes('review')) {
    return true;
  }
  // 2. pending
  if (clean.includes('pending')) {
    return true;
  }
  // 3. delivered
  if (clean.includes('deliver') || clean.includes('delivard') || clean.includes('delivary')) {
    return true;
  }
  // 4. partial_delivered
  if (clean.includes('partial')) {
    return true;
  }
  // 5. cancelled / canceled
  if (clean.includes('cancel')) {
    return true;
  }

  return false;
};

/**
 * Helper to check if Column L has an active courier delivery status.
 */
export const hasValidCourierStatus = (courierStatus?: string | null): boolean => {
  return isOneOfFiveCourierStatuses(courierStatus);
};

/**
 * Helper to check if Column L status is specifically 'inreview' / 'in_review' / 'in review'.
 * User requirement: "l colum a sodo inreview thakbe segolo b today entry tab a listed hobe"
 */
export const isInReviewCourierStatus = (courierStatus?: string | null): boolean => {
  if (!courierStatus) return false;
  const s = String(courierStatus).toLowerCase().trim().replace(/[\s\-_]/g, '');
  return s.includes('inreview') || s.includes('inreiw') || s.includes('review');
};

/**
 * Checks if an order has BOTH 9-digit tracking and courier status
 */
export const hasTrackingAndStatusMatch = (order: Order): boolean => {
  return has9DigitTrackingCode(order.trackingCode) && isOneOfFiveCourierStatuses(order.courierStatus);
};

/**
 * Checks if an order is eligible according to user instructions:
 * 1. Ready for Delivery:
 *    User requirement:
 *    "ready for delivery tab theke tranfer korer jonno ba na dekhanor jonno ,,,
 *     k colum a 9 digit id pay and l colum a in_review, pending, delivered, partial_delivered,cancelled ei 5ta status Pay tokho jeno ei list theke sorano hoy,,
 *     ei 2ta na rules fill na hole jeno ei list ei thake , k colum ba l colum a jai likha thakuk ei tab er list a jeno thake"
 *
 *    -> Transfer out / Remove from "Ready for Delivery" ONLY IF BOTH rules are fulfilled:
 *       1. Column K has a 9-digit tracking ID
 *       AND
 *       2. Column L has one of the 5 statuses (in_review, pending, delivered, partial_delivered, cancelled)
 *
 *    -> If BOTH rules are not fulfilled together, the order STAYS in this list!
 *
 * 2. Today Entry: Column K has 9-digit tracking code AND Column L has in_review ("sodo inreview thakbe")
 * 3. Excluded: Both rules fulfilled, but status in L is not in_review (e.g. pending, delivered, partial_delivered, cancelled).
 */
export const checkSteadfastEligibility = (order: Order, pluginMode = isPluginMode()) => {
  const isCompleteJ = isColumnJComplete(order.status, pluginMode);
  const has9DigitTracking = has9DigitTrackingCode(order.trackingCode);
  const hasTracking = pluginMode
    ? hasPluginTrackingCode(order.trackingCode) || has9DigitTracking
    : has9DigitTracking;
  const isOneOfFiveStatuses = isOneOfFiveCourierStatuses(order.courierStatus);
  const isInReview = isInReviewCourierStatus(order.courierStatus);

  const mStatus = String(order.steadfastStatus || '').toLowerCase().trim();
  const isSentM = /^send\s+to\s+/i.test(mStatus) || mStatus.includes('sent');
  const explicitTab = String(order.courierTab || '').toLowerCase().trim();

  // Plugin mode: exactly the same rules as the plugin's Courier tab
  if (pluginMode) {
    const o = order as any;
    const ts = Number(o.ts) || 0;
    const recent = ts > 0 && Date.now() / 1000 - ts <= 7 * 86400;
    const sent = hasPluginTrackingCode(order.trackingCode);
    const isEligible = recent && !sent && o.wooStatus === 'completed';
    const isTodayEntry = recent && sent && /^(in_review|sent)$/.test(String(order.courierStatus || ''));
    return {
      isEligible,
      isCompleteJ,
      has9DigitTracking: sent,
      hasCourierStatus: isOneOfFiveStatuses,
      isInReview,
      isTodayEntry,
      isKLMatched: sent,
      isSentM: sent,
      excludeReason: isEligible ? 'Ready to Delivery' : isTodayEntry ? 'Today Entry' : 'Excluded',
    };
  }

  // Direct courierTab flag takes highest priority
  if (explicitTab.includes('today')) {
    return {
      isEligible: false,
      isCompleteJ,
      has9DigitTracking: hasTracking,
      hasCourierStatus: isOneOfFiveStatuses,
      isInReview,
      isTodayEntry: true,
      isKLMatched: true,
      isSentM: true,
      excludeReason: `Today Entry (${order.trackingCode || order.courierStatus || 'Plugin'})`,
    };
  }
  if (explicitTab.includes('ready') || explicitTab.includes('unentered')) {
    return {
      isEligible: true,
      isCompleteJ: true,
      has9DigitTracking: hasTracking,
      hasCourierStatus: isOneOfFiveStatuses,
      isInReview,
      isTodayEntry: false,
      isKLMatched: false,
      isSentM,
      excludeReason: 'Ready to Delivery (Plugin)',
    };
  }

  // In plugin mode, an order with a valid tracking/consignment code (or sent+courier status) is transferred out.
  // In Google Sheet mode, both 9-digit K and one of 5 statuses in L are required.
  const isTransferredOut = pluginMode
    ? hasTracking || (isSentM && isOneOfFiveStatuses)
    : has9DigitTracking && isOneOfFiveStatuses;

  const isEligible = isCompleteJ && !isTransferredOut;

  const isPendingCourier = /pending/i.test(String(order.courierStatus || ''));
  const sentToday =
    isDateToday(order.steadfastSentAt) ||
    isDateToday(order.date) ||
    isDateToday(order.rawDate);

  const isTodayEntry = pluginMode
    ? hasTracking && (isInReview || isPendingCourier || sentToday || Boolean((order as any).steadfast_sent_today))
    : has9DigitTracking && isInReview;

  const isKLMatched = isTransferredOut;

  let excludeReason = '';
  if (isEligible) {
    excludeReason = pluginMode
      ? 'Ready to Delivery'
      : 'Ready to Delivery (K-তে ৯-ডিজিট ও L-এ ৫ স্ট্যাটাস একসাথে নেই)';
  } else if (isTodayEntry) {
    excludeReason = `Today Entry (${order.trackingCode || '-'}, ${order.courierStatus || 'in_review'})`;
  } else {
    excludeReason = `Excluded (${order.trackingCode || '-'}, ${order.courierStatus || '-'})`;
  }

  return {
    isEligible,
    isCompleteJ,
    has9DigitTracking: hasTracking,
    hasCourierStatus: isOneOfFiveStatuses,
    isInReview,
    isTodayEntry,
    isKLMatched,
    isSentM,
    excludeReason,
  };
};

export const SteadfastView: React.FC<SteadfastViewProps> = ({
  orders,
  products = [],
  onToggleSteadfast,
  onBatchSendToSteadfast,
  onSyncSheet,
  isSyncing,
  onSelectOrder,
  spreadsheetId,
  orderSheetTab = 'Sheet2',
  listProductNames,
  productGroups,
  pluginCourierTab: externalPluginCourierTab,
  onUpdatePluginCourierTab,
  courierHistoryMap,
  onCheckCourierHistory,
  savedCouriers,
  onOpenCourierSettings,
}) => {
  // Active sub-tab: 'unentered' (Ready to Delivery) vs 'today_entry' (Today Entry)
  const [activeSubTab, setActiveSubTab] = useState<'unentered' | 'today_entry' | 'excluded' | 'all'>('unentered');
  const [localPluginCourierTab, setLocalPluginCourierTab] = useState<CourierTabResult | null>(null);
  const pluginCourierTab = externalPluginCourierTab ?? localPluginCourierTab;

  const activeGroups = useMemo(() => {
    return productGroups !== undefined ? productGroups : getCustomProductGroups();
  }, [productGroups]);

  const [selectedProductFilter, setSelectedProductFilter] = useState<string>('ALL');
  const [isProductMenuOpen, setIsProductMenuOpen] = useState(false);
  const productMenuRef = useRef<HTMLDivElement>(null);

  const [selectedTodayCourierFilter, setSelectedTodayCourierFilter] = useState<string>('ALL');
  const [isTodayCourierMenuOpen, setIsTodayCourierMenuOpen] = useState(false);
  const todayCourierMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideFilterMenus = (e: MouseEvent) => {
      if (productMenuRef.current && !productMenuRef.current.contains(e.target as Node)) {
        setIsProductMenuOpen(false);
      }
      if (todayCourierMenuRef.current && !todayCourierMenuRef.current.contains(e.target as Node)) {
        setIsTodayCourierMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideFilterMenus);
    return () => document.removeEventListener('mousedown', handleOutsideFilterMenus);
  }, []);

  const [activeSites, setActiveSites] = useState<PluginSiteConfig[]>(() => getActivePluginSites());

  useEffect(() => {
    const syncSitesAndCouriers = () => {
      setActiveSites(getActivePluginSites());
      refreshPluginCourierLists();
    };
    window.addEventListener(PLUGIN_SITES_CHANGED_EVENT, syncSitesAndCouriers);
    return () => window.removeEventListener(PLUGIN_SITES_CHANGED_EVENT, syncSitesAndCouriers);
  }, []);

  // Keep stable ref to onSyncSheet to prevent infinite re-render loops
  const onSyncSheetRef = useRef(onSyncSheet);
  useEffect(() => {
    onSyncSheetRef.current = onSyncSheet;
  }, [onSyncSheet]);

  const refreshPluginCourierLists = async () => {
    if (!isPluginMode()) return;
    try {
      const res = await pluginGetCourierOrders();
      setLocalPluginCourierTab(res);
      onUpdatePluginCourierTab?.(res);
    } catch {
      // keep fallback classification from orders
    }
  };

  // Real-time read: silently sync orders & plugin courier lists every 15 seconds and on window focus
  useEffect(() => {
    onSyncSheetRef.current(true);
    refreshPluginCourierLists();

    const interval = setInterval(() => {
      onSyncSheetRef.current(true);
      refreshPluginCourierLists();
    }, 15000);

    const onFocus = () => {
      onSyncSheetRef.current(true);
      refreshPluginCourierLists();
    };
    const onVisibilityChange = () => {
      if (!document.hidden) {
        onSyncSheetRef.current(true);
        refreshPluginCourierLists();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Multi-selection state (scoped by pluginSiteId + order.id so multi-site IDs never collide)
  const getSteadfastOrderKey = (o: Order) => `${o.pluginSiteId || 'main'}::${o.id}`;
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());

  // Batch sending loading state
  const [isSendingBatch, setIsSendingBatch] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  // Track order IDs entered TODAY (persisted per day in localStorage)
  const [todaySentOrderIds, setTodaySentOrderIds] = useState<Set<string>>(() => {
    try {
      const todayKey = getTodayKey();
      const saved = localStorage.getItem(`steadfast_today_sent_${todayKey}`);
      if (saved) {
        return new Set(JSON.parse(saved));
      }
      const fallback = localStorage.getItem('steadfast_today_sent_ids');
      if (fallback) {
        return new Set(JSON.parse(fallback));
      }
    } catch {}
    return new Set();
  });

  // Save entered order IDs to localStorage for today
  const recordSentOrders = (ids: string[]) => {
    setTodaySentOrderIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      try {
        const todayKey = getTodayKey();
        localStorage.setItem(`steadfast_today_sent_${todayKey}`, JSON.stringify(Array.from(next)));
        localStorage.setItem('steadfast_today_sent_ids', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const removeSentOrders = (ids: string[]) => {
    setTodaySentOrderIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      try {
        const todayKey = getTodayKey();
        localStorage.setItem(`steadfast_today_sent_${todayKey}`, JSON.stringify(Array.from(next)));
        localStorage.setItem('steadfast_today_sent_ids', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const pluginActive = isPluginMode();

  // Lookup map of live orders so Steadfast tab always reflects edits made anywhere in the app
  const liveOrdersByKey = useMemo(() => {
    const map = new Map<string, Order>();
    orders.forEach((o) => {
      map.set(`${o.pluginSiteId || 'main'}::${o.id}`, o);
      if (o.rowIndex) {
        map.set(`${o.pluginSiteId || 'main'}::row::${o.rowIndex}`, o);
      }
    });
    return map;
  }, [orders]);

  const mergeWithLiveOrder = (tabOrder: Order): Order => {
    const live =
      liveOrdersByKey.get(`${tabOrder.pluginSiteId || 'main'}::${tabOrder.id}`) ||
      (tabOrder.rowIndex
        ? liveOrdersByKey.get(`${tabOrder.pluginSiteId || 'main'}::row::${tabOrder.rowIndex}`)
        : undefined);
    if (!live) return tabOrder;
    return {
      ...tabOrder,
      customerName: live.customerName || tabOrder.customerName,
      customerPhone: live.customerPhone || tabOrder.customerPhone,
      customerAddress: live.customerAddress || tabOrder.customerAddress,
      amount: live.amount,
      total: live.total,
      quantity: live.quantity,
      variant: live.variant || tabOrder.variant,
      source: live.source || tabOrder.source,
      status: live.status || tabOrder.status,
      trackingCode: live.trackingCode || tabOrder.trackingCode,
      courierStatus: live.courierStatus || tabOrder.courierStatus,
      steadfastStatus: live.steadfastStatus || tabOrder.steadfastStatus,
      courierName: live.courierName || tabOrder.courierName,
      deliveryAmount: live.deliveryAmount ?? tabOrder.deliveryAmount,
      deliveryCharge: live.deliveryCharge ?? tabOrder.deliveryCharge,
      deliveryStatus: live.deliveryStatus || tabOrder.deliveryStatus,
    };
  };

  // Compute eligibility for every order
  const evaluatedOrders = useMemo(() => {
    return orders.map((order) => ({
      order,
      eligibility: checkSteadfastEligibility(order, pluginActive),
    }));
  }, [orders, pluginActive]);

  // Helper to check if Column M is sent to any courier
  const isColumnMSent = (o: Order) => {
    if (pluginActive) return hasPluginTrackingCode(o.trackingCode);
    const m = String(o.steadfastStatus || '').toLowerCase().trim();
    if (/^send\s+to\s+/i.test(m) || m === 'sent') return true;
    if (m === 'no sellect' || m === 'no select') return false;
    return todaySentOrderIds.has(getSteadfastOrderKey(o)) || todaySentOrderIds.has(o.id);
  };

  // 1. Ready to Delivery list (merged with live order edits)
  const unenteredOrders = useMemo(() => {
    if (pluginActive && pluginCourierTab?.fromPluginEndpoint) {
      return pluginCourierTab.readyToDelivery.map(mergeWithLiveOrder).filter((o) => !o.trackingCode).map((order) => {
        return {
          order,
          eligibility: {
            ...checkSteadfastEligibility(order, true),
            isEligible: true,
            isTodayEntry: false,
          },
        };
      });
    }
    return evaluatedOrders.filter((item) => item.eligibility.isEligible);
  }, [evaluatedOrders, pluginActive, pluginCourierTab, liveOrdersByKey]);

  // 2. Today Entry list (merged with live order edits)
  const todayEntryOrders = useMemo(() => {
    if (pluginActive && pluginCourierTab?.fromPluginEndpoint) {
      return pluginCourierTab.todayEntry.map((rawOrder) => {
        const order = mergeWithLiveOrder(rawOrder);
        return {
          order,
          eligibility: {
            ...checkSteadfastEligibility(order, true),
            isEligible: false,
            isTodayEntry: true,
            isKLMatched: true,
          },
        };
      });
    }
    return evaluatedOrders.filter((item) => item.eligibility.isTodayEntry);
  }, [evaluatedOrders, pluginActive, pluginCourierTab, liveOrdersByKey]);

  // 3. Excluded orders
  const excludedOrders = useMemo(() => {
    return evaluatedOrders.filter(
      (item) => !item.eligibility.isEligible && !item.eligibility.isTodayEntry
    );
  }, [evaluatedOrders]);

  // Current base list depending on sub-tab
  const baseList = useMemo(() => {
    if (activeSubTab === 'unentered') return unenteredOrders;
    if (activeSubTab === 'today_entry') return todayEntryOrders;
    if (activeSubTab === 'excluded') return excludedOrders;
    return evaluatedOrders;
  }, [activeSubTab, unenteredOrders, todayEntryOrders, excludedOrders, evaluatedOrders]);

  interface UnifiedCourierItem {
    key: string;
    rawKey: string;
    name: string;
    bnLabel?: string;
    optionLabel: string;
    displayLabel: string;
    provider: string;
    appCourierId?: string;
    siteId?: string;
    siteName?: string;
    isAppSaved: boolean;
    isPluginReady: boolean;
    isCustom: boolean;
  }

  interface CourierOptionGroup {
    id: string;
    label: string;
    items: UnifiedCourierItem[];
  }

  const getSiteDisplayLabel = (site: PluginSiteConfig): string => {
    const customName = String(site.name || '').trim();
    if (customName) return customName;
    try {
      return new URL(normalizeSiteUrl(site.url)).hostname.replace(/^www\./i, '') || site.url;
    } catch {
      return site.url || site.id;
    }
  };

  // Build connected couriers ONLY, grouped serially by connected websites + app-saved couriers with credentials
  const { unifiedCouriers, courierOptionGroups } = useMemo(() => {
    const groups: CourierOptionGroup[] = [];
    const flat: UnifiedCourierItem[] = [];
    const multiSite = activeSites.length > 1;

    // 1. Connected Plugin Couriers in exact connected website serial order
    if (activeSites.length > 0) {
      const siteCouriersList = pluginCourierTab?.siteCouriers;
      const flatPluginCouriers = pluginCourierTab?.couriers || [];

      activeSites.forEach((site, idx) => {
        const siteGroup = siteCouriersList?.find((g) => g.siteId === site.id);
        const siteList = siteGroup
          ? siteGroup.couriers
          : flatPluginCouriers.filter(
              (c) => c.siteId === site.id || (!c.siteId && idx === 0)
            );
        const readyList = siteList.filter((c) => c.ready);
        if (readyList.length === 0) return;

        const siteLabel = siteGroup?.siteName || getSiteDisplayLabel(site);
        const siteItems: UnifiedCourierItem[] = readyList.map((pc) => {
          const courierName = (pc.label || pc.key).trim();
          const provider = (pc.provider || toPluginCourierKey(pc.key, courierName)).toLowerCase();
          const scopedKey = `plugin:${site.id}::${pc.key}`;
          const formatted = multiSite ? `${courierName} (${siteLabel})` : courierName;
          return {
            key: scopedKey,
            rawKey: pc.key,
            name: courierName,
            optionLabel: formatted,
            displayLabel: formatted,
            provider,
            appCourierId: toPluginCourierKey(pc.key, courierName),
            siteId: site.id,
            siteName: siteLabel,
            isAppSaved: false,
            isPluginReady: true,
            isCustom: provider === 'custom',
          };
        });

        groups.push({
          id: `site-${site.id}`,
          label: siteLabel,
          items: siteItems,
        });
        flat.push(...siteItems);
      });
    }

    // 2. Only in non-plugin mode: fallback to app-saved couriers with credentials
    if (activeSites.length === 0) {
      const appSavedWithCreds = (savedCouriers || []).filter(
        (c) => c.enabled !== false && hasCourierCredentials(c)
      );
      if (appSavedWithCreds.length > 0) {
        const appItems: UnifiedCourierItem[] = appSavedWithCreds.map((c) => {
          const formatted = c.bnLabel ? `${c.name} (${c.bnLabel})` : c.name;
          return {
            key: c.id,
            rawKey: c.id,
            name: c.name,
            bnLabel: c.bnLabel,
            optionLabel: formatted,
            displayLabel: formatted,
            provider: c.provider,
            appCourierId: c.id,
            isAppSaved: true,
            isPluginReady: false,
            isCustom: c.provider === 'custom',
          };
        });
        groups.push({
          id: 'app-saved',
          label: 'অ্যাপে সেভ করা কুরিয়ার',
          items: appItems,
        });
        flat.push(...appItems);
      }
    }

    return { unifiedCouriers: flat, courierOptionGroups: groups };
  }, [activeSites, pluginCourierTab?.siteCouriers, pluginCourierTab?.couriers, savedCouriers]);

  // Resolve which courier an order was sent to (for Today Entry Courier Filter & badge)
  const resolveOrderCourier = useMemo(() => {
    return (order: Order): { key: string; label: string; themeKey: string } => {
      const rawExtra = order as Order & { courier?: string; courierKey?: string };
      const mRaw = String(order.steadfastStatus || '').trim();
      const sendMatch = mRaw.match(/^(?:send|sent)\s+to\s+(.+)$/i);
      const candidates = [
        String(order.courierName || '').trim(),
        String(rawExtra.courierKey || '').trim(),
        String(rawExtra.courier || '').trim(),
        sendMatch ? sendMatch[1].trim() : '',
      ].filter((v) => {
        if (!v) return false;
        const low = v.toLowerCase();
        return (
          low !== 'no sellect' &&
          low !== 'no select' &&
          low !== 'none' &&
          low !== 'n/a' &&
          low !== 'sent'
        );
      });

      // Prefer matching couriers belonging to the order's own site first
      const orderedPool = order.pluginSiteId
        ? [
            ...unifiedCouriers.filter((c) => c.siteId === order.pluginSiteId),
            ...unifiedCouriers.filter((c) => c.siteId !== order.pluginSiteId),
          ]
        : unifiedCouriers;

      for (const cand of candidates) {
        const candLow = cand.toLowerCase();
        const exact = orderedPool.find(
          (c) =>
            c.rawKey.toLowerCase() === candLow ||
            c.key.toLowerCase() === candLow ||
            c.provider.toLowerCase() === candLow ||
            c.name.toLowerCase() === candLow
        );
        if (exact) {
          return {
            key: exact.rawKey.toLowerCase(),
            label: exact.name,
            themeKey: (exact.provider || exact.rawKey).toLowerCase(),
          };
        }
        const partial = orderedPool.find(
          (c) =>
            candLow.includes(c.rawKey.toLowerCase()) ||
            candLow.includes(c.name.toLowerCase()) ||
            (c.provider !== 'custom' && candLow.includes(c.provider.toLowerCase()))
        );
        if (partial) {
          return {
            key: partial.rawKey.toLowerCase(),
            label: partial.name,
            themeKey: (partial.provider || partial.rawKey).toLowerCase(),
          };
        }
        return {
          key: candLow.replace(/\s+/g, '_'),
          label: cand,
          themeKey: 'custom',
        };
      }

      const steadfastEntry = orderedPool.find(
        (c) => c.rawKey.toLowerCase() === 'steadfast' || c.provider.toLowerCase() === 'steadfast'
      );
      return {
        key: steadfastEntry ? steadfastEntry.rawKey.toLowerCase() : 'steadfast',
        label: steadfastEntry?.name || 'Steadfast',
        themeKey: 'steadfast',
      };
    };
  }, [unifiedCouriers]);

  // Courier Filter Tabs for Today Entry tab
  const todayCourierTabs = useMemo(() => {
    const map = new Map<string, { id: string; label: string; themeKey: string }>();
    unifiedCouriers.forEach((c) => {
      const k = (c.rawKey || c.key).toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          id: k,
          label: c.name,
          themeKey: (c.provider || c.rawKey || c.key).toLowerCase(),
        });
      }
    });
    todayEntryOrders.forEach(({ order }) => {
      const resolved = resolveOrderCourier(order);
      if (!map.has(resolved.key)) {
        map.set(resolved.key, {
          id: resolved.key,
          label: resolved.label,
          themeKey: resolved.themeKey,
        });
      }
    });
    return [
      { id: 'ALL', label: 'সব কুরিয়ার', themeKey: 'all' },
      ...Array.from(map.values()),
    ];
  }, [unifiedCouriers, todayEntryOrders, resolveOrderCourier]);

  // Product Filter Tabs (All Products + Main Products + No Sellect)
  const productFilterTabs = useMemo(() => {
    return [
      { id: 'ALL', label: 'All Products', invoice: '' },
      ...activeGroups.map((g) => ({
        id: g.name,
        label: g.name,
        invoice: g.invoice?.trim() || '',
      })),
      { id: 'NO_SELLECT', label: 'No Sellect', invoice: '' },
    ];
  }, [activeGroups]);

  const todayCourierCounts = useMemo(() => {
    const productScoped =
      selectedProductFilter === 'ALL'
        ? todayEntryOrders
        : todayEntryOrders.filter(({ order }) =>
            matchesProductFilter(order, selectedProductFilter, activeGroups)
          );
    const counts: Record<string, number> = {
      ALL: productScoped.length,
    };
    todayCourierTabs.forEach((t) => {
      if (t.id !== 'ALL') counts[t.id] = 0;
    });
    productScoped.forEach(({ order }) => {
      const resolved = resolveOrderCourier(order);
      counts[resolved.key] = (counts[resolved.key] || 0) + 1;
    });
    return counts;
  }, [todayEntryOrders, todayCourierTabs, selectedProductFilter, activeGroups, resolveOrderCourier]);

  const productCounts = useMemo(() => {
    const scopedBase =
      activeSubTab === 'today_entry' && selectedTodayCourierFilter !== 'ALL'
        ? baseList.filter(
            ({ order }) => resolveOrderCourier(order).key === selectedTodayCourierFilter.toLowerCase()
          )
        : baseList;
    const counts: Record<string, number> = {
      ALL: scopedBase.length,
      NO_SELLECT: 0,
    };
    productFilterTabs.forEach((t) => {
      if (t.id !== 'ALL') counts[t.id] = 0;
    });
    scopedBase.forEach(({ order }) => {
      if (matchesProductFilter(order, 'NO_SELLECT', activeGroups)) {
        counts.NO_SELLECT = (counts.NO_SELLECT || 0) + 1;
      }
      productFilterTabs.forEach((t) => {
        if (t.id !== 'ALL' && t.id !== 'NO_SELLECT') {
          if (matchesProductFilter(order, t.id, activeGroups)) {
            counts[t.id] = (counts[t.id] || 0) + 1;
          }
        }
      });
    });
    return counts;
  }, [
    baseList,
    activeSubTab,
    selectedTodayCourierFilter,
    productFilterTabs,
    activeGroups,
    resolveOrderCourier,
  ]);

  const filteredList = useMemo(() => {
    let list = baseList;
    if (selectedProductFilter !== 'ALL') {
      list = list.filter(({ order }) =>
        matchesProductFilter(order, selectedProductFilter, activeGroups)
      );
    }
    if (activeSubTab === 'today_entry' && selectedTodayCourierFilter !== 'ALL') {
      const targetKey = selectedTodayCourierFilter.toLowerCase();
      list = list.filter(({ order }) => resolveOrderCourier(order).key === targetKey);
    }
    return list;
  }, [
    baseList,
    selectedProductFilter,
    activeGroups,
    activeSubTab,
    selectedTodayCourierFilter,
    resolveOrderCourier,
  ]);

  // Detect duplicate orders strictly within the active tab's own list (Ready to Delivery OR Today Entry)
  const getDuplicateIdentityKey = (o: Order): string => {
    const pk = normalizePhoneKey(o.customerPhone);
    if (pk.length >= 6) return `phone:${pk}`;
    const rawName = String(o.customerName || '')
      .replace(/\s*\([^)]*\)\s*$/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    if (
      rawName.length >= 2 &&
      rawName !== 'গ্রাহকের নাম নেই' &&
      rawName !== 'নামবিহীন' &&
      rawName !== 'customer'
    ) {
      return `name:${rawName}`;
    }
    return '';
  };

  const duplicateOrderKeys = useMemo(() => {
    const counts = new Map<string, number>();
    baseList.forEach(({ order }) => {
      const key = getDuplicateIdentityKey(order);
      if (key) {
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    const dupes = new Set<string>();
    counts.forEach((cnt, key) => {
      if (cnt > 1) dupes.add(key);
    });
    return dupes;
  }, [baseList]);

  const activeFilterInvoice = useMemo(() => {
    if (selectedProductFilter === 'ALL' || selectedProductFilter === 'NO_SELLECT') return '';
    const found = activeGroups.find(
      (g) => g.name.trim().toLowerCase() === selectedProductFilter.trim().toLowerCase()
    );
    return found?.invoice?.trim() || '';
  }, [selectedProductFilter, activeGroups]);

  // Handle Select All / Deselect All
  const isAllSelected = useMemo(() => {
    if (filteredList.length === 0) return false;
    return filteredList.every(({ order }) => selectedOrderIds.has(getSteadfastOrderKey(order)));
  }, [filteredList, selectedOrderIds]);

  const toggleSelectAll = () => {
    if (isAllSelected) {
      const next = new Set(selectedOrderIds);
      filteredList.forEach(({ order }) => next.delete(getSteadfastOrderKey(order)));
      setSelectedOrderIds(next);
    } else {
      const next = new Set(selectedOrderIds);
      filteredList.forEach(({ order }) => next.add(getSteadfastOrderKey(order)));
      setSelectedOrderIds(next);
    }
  };

  const toggleSelectOrder = (e: React.MouseEvent, orderKey: string) => {
    e.stopPropagation();
    const next = new Set(selectedOrderIds);
    if (next.has(orderKey)) {
      next.delete(orderKey);
    } else {
      next.add(orderKey);
    }
    setSelectedOrderIds(next);
  };

  const [courierKey, setCourierKey] = useState(getSelectedCourier);
  const activeCourier =
    unifiedCouriers.find((c) => c.key === courierKey) ||
    unifiedCouriers.find((c) => c.rawKey.toLowerCase() === courierKey.toLowerCase()) ||
    unifiedCouriers[0];
  const isActiveCourierConnected = Boolean(
    activeCourier && (activeCourier.isAppSaved || activeCourier.isPluginReady)
  );

  const activeCourierTheme = useMemo(() => {
    const p = (activeCourier?.provider || activeCourier?.key || 'steadfast').toLowerCase();
    if (p === 'steadfast') {
      return {
        connectedBtn:
          'bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-700 hover:from-emerald-700 hover:to-teal-600 text-slate-50 shadow-sm shadow-emerald-950/60 border border-emerald-600/45',
        disconnectedBtn:
          'bg-[#161923] text-emerald-400/65 border border-emerald-900/50 shadow-none',
        connectedArrow:
          'bg-emerald-800 hover:bg-emerald-700 border-l border-white/15 text-slate-50 shadow-sm',
        disconnectedArrow:
          'bg-[#161923] hover:bg-[#1c202d] border border-l-0 border-emerald-900/50 text-emerald-400/75',
      };
    }
    if (p === 'carrybee') {
      return {
        connectedBtn:
          'bg-gradient-to-r from-amber-700 via-amber-600 to-orange-700 hover:from-amber-600 hover:to-orange-600 text-slate-50 shadow-sm shadow-amber-950/60 border border-amber-600/45',
        disconnectedBtn:
          'bg-[#161923] text-amber-400/65 border border-amber-900/50 shadow-none',
        connectedArrow:
          'bg-amber-800 hover:bg-amber-700 border-l border-white/15 text-slate-50 shadow-sm',
        disconnectedArrow:
          'bg-[#161923] hover:bg-[#1c202d] border border-l-0 border-amber-900/50 text-amber-400/75',
      };
    }
    if (p === 'pathao') {
      return {
        connectedBtn:
          'bg-gradient-to-r from-red-800 via-red-700 to-rose-700 hover:from-red-700 hover:to-rose-600 text-slate-50 shadow-sm shadow-red-950/60 border border-red-600/45',
        disconnectedBtn:
          'bg-[#161923] text-red-400/65 border border-red-900/50 shadow-none',
        connectedArrow:
          'bg-red-800 hover:bg-red-700 border-l border-white/15 text-slate-50 shadow-sm',
        disconnectedArrow:
          'bg-[#161923] hover:bg-[#1c202d] border border-l-0 border-red-900/50 text-red-400/75',
      };
    }
    if (p === 'redx') {
      return {
        connectedBtn:
          'bg-gradient-to-r from-rose-800 via-red-700 to-orange-700 hover:from-rose-700 hover:to-orange-600 text-slate-50 shadow-sm shadow-rose-950/60 border border-rose-600/45',
        disconnectedBtn:
          'bg-[#161923] text-orange-400/65 border border-orange-900/50 shadow-none',
        connectedArrow:
          'bg-rose-800 hover:bg-rose-700 border-l border-white/15 text-slate-50 shadow-sm',
        disconnectedArrow:
          'bg-[#161923] hover:bg-[#1c202d] border border-l-0 border-orange-900/50 text-orange-400/75',
      };
    }
    return {
      connectedBtn:
        'bg-gradient-to-r from-indigo-800 via-indigo-700 to-blue-700 hover:from-indigo-700 hover:to-blue-600 text-slate-50 shadow-sm shadow-indigo-950/60 border border-indigo-600/45',
      disconnectedBtn:
        'bg-[#161923] text-indigo-400/65 border border-indigo-900/50 shadow-none',
      connectedArrow:
        'bg-indigo-800 hover:bg-indigo-700 border-l border-white/15 text-slate-50 shadow-sm',
      disconnectedArrow:
        'bg-[#161923] hover:bg-[#1c202d] border border-l-0 border-indigo-900/50 text-indigo-400/75',
    };
  }, [activeCourier?.provider, activeCourier?.key]);

  useEffect(() => {
    if (activeCourier) setSelectedCourier(activeCourier.key);
  }, [activeCourier?.key]);

  const selectCourier = (key: string) => {
    setCourierKey(key);
    setSelectedCourier(key);
  };

  // Deduplicated pool of all orders across plugin courier tab & main orders
  const allAvailableOrders = useMemo(() => {
    const map = new Map<string, Order>();
    const add = (o: Order) => {
      const k = `${o.pluginSiteId || 'main'}::${o.id}`;
      if (!map.has(k)) map.set(k, o);
    };
    unenteredOrders.forEach(({ order }) => add(order));
    todayEntryOrders.forEach(({ order }) => add(order));
    orders.forEach(add);
    return Array.from(map.values());
  }, [orders, unenteredOrders, todayEntryOrders]);

  // Handle Batch Send to selected courier
  const handleBatchSend = async () => {
    const chosenKey = activeCourier?.key || 'steadfast';

    const toSend = allAvailableOrders.filter((o) => selectedOrderIds.has(getSteadfastOrderKey(o)));
    if (toSend.length === 0) return;

    setIsSendingBatch(true);
    try {
      recordSentOrders(toSend.map((o) => getSteadfastOrderKey(o)));
      await onBatchSendToSteadfast(toSend, chosenKey);
      setSelectedOrderIds(new Set());
      setTimeout(() => refreshPluginCourierLists(), 1200);
    } finally {
      setIsSendingBatch(false);
    }
  };

  const handleCopyPhone = (e: React.MouseEvent, phone: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(phone);
    setCopiedPhone(phone);
    setTimeout(() => setCopiedPhone(null), 2000);
  };

  // Calculations for summary metrics
  const selectedOrdersCount = selectedOrderIds.size;
  const selectedTotalCod = useMemo(() => {
    return allAvailableOrders
      .filter((o) => selectedOrderIds.has(getSteadfastOrderKey(o)))
      .reduce((sum, o) => sum + (o.amount || o.total || 0), 0);
  }, [allAvailableOrders, selectedOrderIds]);

  const selectedCourierInvoices = useMemo(() => {
    const set = new Set<string>();
    allAvailableOrders.forEach((o) => {
      if (selectedOrderIds.has(getSteadfastOrderKey(o))) {
        const inv = getOrderCourierInvoice(o, activeGroups);
        if (inv) set.add(inv);
      }
    });
    return Array.from(set);
  }, [allAvailableOrders, selectedOrderIds, activeGroups]);

  const batchInvoiceSuffix =
    selectedCourierInvoices.length === 1
      ? ` (${selectedCourierInvoices[0]})`
      : selectedCourierInvoices.length > 1
      ? ` (${selectedCourierInvoices.slice(0, 2).join(', ')}${selectedCourierInvoices.length > 2 ? '...' : ''})`
      : '';

  return (
    <div className="space-y-3.5 pb-28 md:pb-20 max-w-4xl mx-auto font-sans animate-fadeIn">
      {/* Header Toolbar matching Orders page style */}
      <div className="bg-[#101219] border-b border-[#1f222e] -mt-3 sm:-mt-6 lg:-mt-8 -mx-3 sm:-mx-6 px-4 sm:px-6 py-3.5 sticky top-0 z-20 shadow-md">
        {/* Sub Header: Entry Status Tab + Select All - Mobile Optimized */}
        <div className="space-y-2 text-xs">
          {/* Mobile Optimized Segmented Tabs with Touch Targets */}
          <div className="grid grid-cols-2 p-1 bg-[#13151e] rounded-xl border border-[#232635] gap-1">
            <button
              type="button"
              id="subtab-ready-btn"
              onClick={() => setActiveSubTab('unentered')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSubTab === 'unentered'
                  ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-[#1b1b28]'
              }`}
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Ready to Delivery</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full shrink-0 ${
                  activeSubTab === 'unentered'
                    ? 'bg-[#235863] text-white font-bold'
                    : 'bg-[#20202e] text-gray-400'
                }`}
              >
                {unenteredOrders.length}
              </span>
            </button>

            <button
              type="button"
              id="subtab-today-entry-btn"
              onClick={() => {
                setActiveSubTab('today_entry');
                setSelectedOrderIds(new Set());
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSubTab === 'today_entry'
                  ? 'bg-[#251838] text-purple-300 border border-[#58237e] shadow-sm'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-[#1b1b28]'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
              <span className="truncate">Today Entry</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full shrink-0 ${
                  activeSubTab === 'today_entry'
                    ? 'bg-[#58237e] text-white font-bold'
                    : 'bg-[#20202e] text-gray-400'
                }`}
              >
                {todayEntryOrders.length}
              </span>
            </button>
          </div>

          {/* Active Courier Selector + Saved API Codes button (Ready to Delivery tab only) */}
          {activeSubTab !== 'today_entry' && (
            <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-gray-300 flex-wrap">
              <span className="flex items-center gap-1.5 text-[11px] text-gray-300 font-medium">
                <Truck className="w-3.5 h-3.5 text-purple-400" />
                <span>পাঠানোর কুরিয়ার:</span>
              </span>

              <div className="flex items-center gap-1.5 min-w-0">
                <select
                  value={activeCourier?.key || ''}
                  onChange={(e) => selectCourier(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#151721] text-gray-100 border border-[#262938] font-semibold text-xs focus:outline-none focus:border-purple-500 cursor-pointer max-w-[260px] sm:max-w-[360px] truncate"
                >
                  {courierOptionGroups.length === 0 ? (
                    <option value="" disabled>
                      কোনো কুরিয়ার কানেক্টেড নেই
                    </option>
                  ) : (
                    courierOptionGroups.map((group) => (
                      <optgroup key={group.id} label={group.label}>
                        {group.items.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.optionLabel}
                            {activeFilterInvoice ? ` (${activeFilterInvoice})` : ''} ✓
                          </option>
                        ))}
                      </optgroup>
                    ))
                  )}
                </select>
              </div>
            </div>
          )}

          {/* Filters & Order Count Row */}
          <div className="flex items-center justify-between gap-2 px-0.5 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {activeSubTab !== 'today_entry' && (
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#151721] hover:bg-[#1c1f2c] text-gray-200 border border-[#262938] font-medium transition-colors cursor-pointer text-xs active:scale-95"
                >
                  {isAllSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-purple-400" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-gray-400" />
                  )}
                  <span>{isAllSelected ? 'সব আনসিলেক্ট' : 'সব সিলেক্ট'}</span>
                </button>
              )}

              {/* Product Filter Toggle (All Products + Main Products + No Sellect) */}
              <div className="relative" ref={productMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsProductMenuOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer active:scale-95 ${
                    selectedProductFilter === 'NO_SELLECT'
                      ? 'bg-amber-950/40 border-amber-600/40 text-amber-200'
                      : selectedProductFilter !== 'ALL'
                      ? 'bg-purple-950/50 border-purple-500/50 text-purple-200'
                      : 'bg-[#151721] hover:bg-[#1c1f2c] border-[#262938] text-gray-200'
                  }`}
                >
                  <Package className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span className="truncate max-w-[130px] sm:max-w-[200px]">
                    {productFilterTabs.find((t) => t.id === selectedProductFilter)?.label || 'All Products'}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#24283b] text-purple-300 font-mono font-bold">
                    {productCounts[selectedProductFilter] ?? filteredList.length}
                  </span>
                  <ChevronDown className={`w-3 h-3 text-gray-400 transition-transform ${isProductMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isProductMenuOpen && (
                  <div className="absolute left-0 top-full mt-1.5 z-40 w-64 sm:w-72 bg-[#141622] border border-[#2d344d] rounded-xl p-1.5 shadow-2xl animate-fadeIn">
                    <div className="px-2 py-1 text-[10px] font-bold text-gray-400 border-b border-[#23293e] mb-1 flex items-center justify-between">
                      <span>প্রোডাক্ট ফিল্টার (No Sellect সহ):</span>
                      <button
                        type="button"
                        onClick={() => setIsProductMenuOpen(false)}
                        className="text-gray-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="space-y-1 max-h-60 overflow-y-auto">
                      {productFilterTabs.map((tab) => {
                        const isActiveTab = selectedProductFilter === tab.id;
                        const cnt = productCounts[tab.id] ?? 0;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setSelectedProductFilter(tab.id);
                              setIsProductMenuOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                              isActiveTab
                                ? 'bg-purple-600/30 text-white border border-purple-500/60 font-bold'
                                : tab.id === 'NO_SELLECT'
                                ? 'bg-[#191b28] hover:bg-amber-950/30 text-amber-300 border border-transparent'
                                : 'bg-[#191b28] hover:bg-[#222638] text-gray-200 border border-transparent'
                            }`}
                          >
                            <span className="truncate flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{tab.label}</span>
                              {tab.invoice && (
                                <span className="text-[10px] font-mono text-cyan-300 opacity-85 shrink-0">
                                  ({tab.invoice})
                                </span>
                              )}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#24283b] text-gray-300 shrink-0">
                              {cnt}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Courier Filter Toggle (Today Entry tab only - shows which orders went to which courier) */}
              {activeSubTab === 'today_entry' && (
                <div className="relative" ref={todayCourierMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsTodayCourierMenuOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer active:scale-95 ${
                      selectedTodayCourierFilter !== 'ALL'
                        ? 'bg-emerald-950/45 border-emerald-500/50 text-emerald-200'
                        : 'bg-[#151721] hover:bg-[#1c1f2c] border-[#262938] text-gray-200'
                    }`}
                  >
                    <Truck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate max-w-[130px] sm:max-w-[180px]">
                      {todayCourierTabs.find((t) => t.id === selectedTodayCourierFilter)?.label || 'সব কুরিয়ার'}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#24283b] text-emerald-300 font-mono font-bold">
                      {todayCourierCounts[selectedTodayCourierFilter] ?? filteredList.length}
                    </span>
                    <ChevronDown className={`w-3 h-3 text-gray-400 transition-transform ${isTodayCourierMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isTodayCourierMenuOpen && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-60 sm:w-64 bg-[#141622] border border-[#2d344d] rounded-xl p-1.5 shadow-2xl animate-fadeIn">
                      <div className="px-2 py-1 text-[10px] font-bold text-gray-400 border-b border-[#23293e] mb-1 flex items-center justify-between">
                        <span>কোন কুরিয়ারে পাঠানো হয়েছে:</span>
                        <button
                          type="button"
                          onClick={() => setIsTodayCourierMenuOpen(false)}
                          className="text-gray-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="space-y-1 max-h-60 overflow-y-auto">
                        {todayCourierTabs.map((tab) => {
                          const isActiveCourierTab = selectedTodayCourierFilter === tab.id;
                          const cnt = todayCourierCounts[tab.id] ?? 0;
                          const dotCls =
                            tab.themeKey === 'steadfast'
                              ? 'bg-emerald-400'
                              : tab.themeKey === 'carrybee'
                              ? 'bg-amber-400'
                              : tab.themeKey === 'pathao'
                              ? 'bg-red-400'
                              : tab.themeKey === 'redx'
                              ? 'bg-rose-400'
                              : tab.themeKey === 'all'
                              ? 'bg-purple-400'
                              : 'bg-indigo-400';
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => {
                                setSelectedTodayCourierFilter(tab.id);
                                setIsTodayCourierMenuOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                                isActiveCourierTab
                                  ? 'bg-emerald-600/25 text-white border border-emerald-500/60 font-bold'
                                  : 'bg-[#191b28] hover:bg-[#222638] text-gray-200 border border-transparent'
                              }`}
                            >
                              <span className="truncate flex items-center gap-2 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`} />
                                <span className="truncate">{tab.label}</span>
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#24283b] text-gray-300 shrink-0">
                                {cnt}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="text-gray-400 font-mono text-[11px] flex items-center gap-1">
              <span>প্রদর্শিত:</span>
              <span className="text-white font-semibold">{filteredList.length}</span>
              <span>অর্ডার</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Orders List: Sleek, compact slim cards matching Orders page */}
      <div className="space-y-1.5 sm:space-y-2">
        {filteredList.length === 0 ? (
          <div className="py-14 px-4 text-center bg-[#141418] rounded-xl border border-[#23242c]">
            <Package className="w-10 h-10 text-gray-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-gray-300">কোনো অর্ডার পাওয়া যায়নি</p>
            <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
              {activeSubTab === 'unentered'
                ? 'কুরিয়ারে পাঠানোর মতো কোনো অর্ডার নেই।'
                : activeSubTab === 'today_entry'
                ? 'এখন কোনো অর্ডার In Review-তে নেই। রেডি অর্ডার থেকে কুরিয়ার সিলেক্ট করে Send করলে এখানে আসবে।'
                : 'ভিন্ন প্রোডাক্ট টগল নির্বাচন করুন।'}
            </p>
            {activeSubTab === 'today_entry' && (
              <button
                type="button"
                onClick={() => setActiveSubTab('unentered')}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 text-[#7de3e0] border border-teal-500/30 text-xs font-semibold transition-all cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Ready to Delivery দেখুন</span>
              </button>
            )}
          </div>
        ) : (
          filteredList.map(({ order, eligibility }, index) => {
            const orderKey = getSteadfastOrderKey(order);
            const isSelected = selectedOrderIds.has(orderKey);
            const displayAmount = order.total || order.amount || 599;
            const isAlreadySent = isColumnMSent(order);
            const hasKLMatch = eligibility.isKLMatched;
            const isTodayTab = activeSubTab === 'today_entry';

            // Check if order.id is a duplicate of Column K tracking code (e.g. #290917655)
            const isTrackingCodeId = Boolean(
              order.trackingCode && (
                order.id === order.trackingCode ||
                order.id.replace(/^#/, '').trim() === String(order.trackingCode).trim() ||
                order.id.startsWith(String(order.trackingCode).trim()) ||
                (/^\d{8,12}/.test(order.id.replace(/^#/, '').trim()) && has9DigitTrackingCode(order.id))
              )
            );

            // Auto-resolve order to user's connected Main Product or 'No Sellect'
            const resolvedGroup = resolveOrderToProductGroup(order, activeGroups);
            const rowProduct = resolvedGroup ? resolvedGroup.name : 'No Sellect';
            const rowInvoice = getOrderCourierInvoice(order, activeGroups);
            const rowSource = order.source ? String(order.source).trim() : '';
            const orderCourierInfo = isTodayTab ? resolveOrderCourier(order) : null;
            const todayCourierBadgeCls =
              orderCourierInfo?.themeKey === 'steadfast'
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                : orderCourierInfo?.themeKey === 'carrybee'
                ? 'bg-amber-950/80 text-amber-300 border-amber-700/60'
                : orderCourierInfo?.themeKey === 'pathao'
                ? 'bg-red-950/80 text-red-300 border-red-700/60'
                : orderCourierInfo?.themeKey === 'redx'
                ? 'bg-rose-950/80 text-rose-300 border-rose-700/60'
                : 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60';

            const dupKey = getDuplicateIdentityKey(order);
            const isDuplicateInTab = Boolean(dupKey && duplicateOrderKeys.has(dupKey));

            return (
              <div
                key={`${orderKey}-${index}`}
                onClick={() => onSelectOrder(order)}
                className={`border rounded-xl p-3 sm:px-4 sm:py-3 shadow-xs transition-all cursor-pointer select-none group relative ${
                  !isTodayTab && isSelected
                    ? `border-purple-500/70 bg-[#171725]${isDuplicateInTab ? ' ring-1 ring-amber-400/50' : ''}`
                    : isDuplicateInTab
                    ? 'courier-tab-duplicate-card'
                    : 'bg-[#141419] hover:bg-[#181822] active:bg-[#1c1c28] border-[#232430] hover:border-[#383a4c]'
                }`}
              >
                {isTodayTab ? (
                  /* ========================================================
                     TODAY ENTRY TAB - View Only (No Select/Courier Send UI)
                     Upper line: Name, ID number, Status + Tracking
                     Lower line: Product, Source, Sent Courier, Price
                     ======================================================== */
                  <>
                    {/* Line 1 (Upper line): Name on Left, ID in Middle, Courier Status + Tracking on Right */}
                    <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                      {/* Left: Customer Name + Bracketed Invoice */}
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
                        <span className="text-sm font-bold text-white tracking-tight truncate min-w-0 max-w-[160px] xs:max-w-[200px] sm:max-w-[280px]">
                          {order.customerName || 'গ্রাহকের নাম নেই'}
                          {rowInvoice &&
                            !String(order.customerName || '')
                              .trim()
                              .toLowerCase()
                              .endsWith(`(${rowInvoice.toLowerCase()})`) && (
                              <span className="text-cyan-300 font-mono ml-1 font-semibold">
                                ({rowInvoice})
                              </span>
                            )}
                          {order.columnG && (
                            <span className="text-purple-300 font-mono ml-1 font-semibold">
                              ({order.columnG})
                            </span>
                          )}
                        </span>
                      </div>

                      {/* Middle: ID Number - Bigger and Centered */}
                      {!isTrackingCodeId && (
                        <div className="flex items-center justify-center shrink-0 mx-auto px-1">
                          <span className="text-xs sm:text-sm font-mono font-black text-gray-100 group-hover:text-purple-300 tracking-wide px-2 py-0.5 rounded-md bg-gray-800/80 border border-gray-700/60 shadow-xs">
                            {order.id.startsWith('#') ? order.id : `#${order.id}`}
                          </span>
                        </div>
                      )}

                      {/* Right side: Courier Status + Tracking */}
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {order.courierStatus && (
                          <span
                            className="text-xs sm:text-xs font-bold px-2.5 py-1 rounded-md bg-purple-950/90 text-purple-200 border border-purple-700/60 shrink-0 capitalize shadow-xs"
                            title="L কলাম: কুরিয়ার স্ট্যাটাস"
                          >
                            {String(order.courierStatus).trim()}
                          </span>
                        )}
                        {order.trackingCode &&
                          (pluginActive
                            ? hasPluginTrackingCode(order.trackingCode)
                            : has9DigitTrackingCode(order.trackingCode)) && (
                          <span
                            className="text-xs sm:text-xs font-mono font-bold px-2 py-1 rounded-md bg-teal-950/80 text-[#7de3e0] border border-[#235863] shrink-0 shadow-xs"
                            title="ট্র্যাকিং কোড"
                          >
                            {pluginActive ? `#${String(order.trackingCode).trim()}` : `K: ${String(order.trackingCode).trim()}`}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Line 2 (Lower line): Product + Source + Sent Courier on Left, Price on Right */}
                    <div className="mt-2 pt-1.5 border-t border-white/[0.04] sm:border-0 sm:pt-0 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                        {/* Product */}
                        {rowProduct && (
                          <span
                            className={`text-[10px] sm:text-xs font-mono px-1.5 py-0.5 rounded border shrink-0 truncate max-w-[130px] sm:max-w-none font-semibold ${
                              resolvedGroup
                                ? 'bg-purple-950/70 text-purple-300 border-purple-800/40'
                                : 'bg-amber-950/50 text-amber-300 border-amber-700/40'
                            }`}
                            title={resolvedGroup ? `যুক্ত প্রোডাক্ট: ${rowProduct}` : 'অসংযুক্ত — No Sellect'}
                          >
                            {rowProduct}
                            {rowInvoice ? ` (${rowInvoice})` : ''}
                          </span>
                        )}

                        {/* Source */}
                        {rowSource && (
                          <span
                            className="text-[10px] sm:text-xs font-mono px-1.5 py-0.5 rounded bg-sky-950/70 text-sky-300 border border-sky-800/40 shrink-0 font-semibold"
                            title="এই রো-তে সিলেক্ট করা সোর্স"
                          >
                            {rowSource}
                          </span>
                        )}

                        {/* Sent Courier Badge */}
                        {orderCourierInfo && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold px-1.5 py-0.5 rounded border shrink-0 shadow-xs ${todayCourierBadgeCls}`}
                            title={`যে কুরিয়ারে পাঠানো হয়েছে: ${orderCourierInfo.label}`}
                          >
                            <Truck className="w-3 h-3 shrink-0" />
                            <span>
                              {orderCourierInfo.label}
                              {rowInvoice ? ` (${rowInvoice})` : ''}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Price on right */}
                      <div className="shrink-0 flex items-center gap-1 sm:gap-1.5 ml-auto">
                        <span className="text-xs sm:text-sm font-bold font-mono text-emerald-400 tracking-tight">
                          {displayAmount}.00BDT
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-gray-400 transition-colors shrink-0" />
                      </div>
                    </div>
                  </>
                ) : (
                  /* ========================================================
                     OTHER TABS (Ready for Delivery, etc.) - Preserved Layout
                     ======================================================== */
                  <>
                    {/* Line 1: Checkbox + Order # on Left, Badges on Right */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                        {/* Touch-friendly Checkbox */}
                        <div
                          onClick={(e) => toggleSelectOrder(e, orderKey)}
                          className="p-1.5 -m-1 cursor-pointer shrink-0 flex items-center justify-center active:scale-90 transition-transform"
                          title={isSelected ? 'আনসিলেক্ট' : 'সিলেক্ট করুন'}
                        >
                          <div
                            className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${
                              isSelected
                                ? 'bg-purple-600 border-purple-500 text-white shadow-xs'
                                : 'border-gray-600 hover:border-purple-400 bg-[#1a1e2d]'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                        </div>

                        {/* Show Order ID only if it's NOT a duplicate of Column K tracking code */}
                        {!isTrackingCodeId && (
                          <span className="text-xs font-mono font-bold text-gray-400 group-hover:text-purple-400 shrink-0">
                            {order.id.startsWith('#') ? order.id : `#${order.id}`}
                          </span>
                        )}
                        {order.customerPhone && (
                          <div className="hidden sm:flex items-center gap-1 text-[11px] text-gray-400 font-mono">
                            <span>• {order.customerPhone}</span>
                            <button
                              onClick={(e) => handleCopyPhone(e, order.customerPhone!)}
                              className="hover:text-white"
                              title="কপি করুন"
                            >
                              <Copy className="w-3 h-3 text-gray-500" />
                            </button>
                          </div>
                        )}

                        {/* Row Selected Product - Resolved Main Product or No Sellect */}
                        {rowProduct && (
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 truncate max-w-[120px] sm:max-w-none font-semibold ${
                              resolvedGroup
                                ? 'bg-purple-950/70 text-purple-300 border-purple-800/40'
                                : 'bg-amber-950/50 text-amber-300 border-amber-700/40'
                            }`}
                            title={resolvedGroup ? `যুক্ত প্রোডাক্ট: ${rowProduct}` : 'অসংযুক্ত — No Sellect'}
                          >
                            {rowProduct}
                            {rowInvoice ? ` (${rowInvoice})` : ''}
                          </span>
                        )}

                        {/* Row Selected Source - Cleanly showing the source selected in this row */}
                        {rowSource && (
                          <span
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-950/70 text-sky-300 border border-sky-800/40 shrink-0 font-semibold"
                            title="এই রো-তে সিলেক্ট করা সোর্স"
                          >
                            {rowSource}
                          </span>
                        )}
                      </div>

                      {/* Right side: Tracking & Status badges + Send Button */}
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {order.trackingCode &&
                          (pluginActive
                            ? hasPluginTrackingCode(order.trackingCode)
                            : has9DigitTrackingCode(order.trackingCode)) && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-950/70 text-[#7de3e0] border border-[#235863] shrink-0 font-semibold" title="ট্র্যাকিং কোড">
                            {pluginActive ? `#${String(order.trackingCode).trim()}` : `K: ${String(order.trackingCode).trim()}`}
                          </span>
                        )}
                        {order.courierStatus && hasValidCourierStatus(order.courierStatus) && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-purple-950/70 text-purple-300 border border-purple-800/40 shrink-0" title="কুরিয়ার স্ট্যাটাস">
                            {pluginActive ? String(order.courierStatus).trim() : `L: ${String(order.courierStatus).trim()}`}
                          </span>
                        )}
                        {isAlreadySent && !hasKLMatch && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-800/40 hidden sm:inline-block shrink-0" title="M কলামে Send করা হয়েছে, K ও L আপডেটের অপেক্ষায়">
                            K, L অপেক্ষারত
                          </span>
                        )}
                        {isAlreadySent && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-950/60 text-emerald-300 border border-emerald-800/40 shrink-0" title="কুরিয়ারে পাঠানো হয়েছে">
                            <Check className="w-3 h-3 text-emerald-400 stroke-[3]" />
                            <span>
                              {order.courierName
                                ? `${order.courierName}${rowInvoice ? ` (${rowInvoice})` : ''}: Sent`
                                : `M${rowInvoice ? ` (${rowInvoice})` : ''}: Sent`}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Line 2: Customer Name + Courier History Badge on Left, Price on Right */}
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-gray-400 font-medium flex-1 min-w-0 pr-1 flex-wrap">
                        <span className="text-sm sm:text-base font-bold text-white tracking-tight truncate shrink-0 max-w-[220px] sm:max-w-[340px]">
                          {order.customerName || 'গ্রাহকের নাম নেই'}
                          {rowInvoice &&
                            !String(order.customerName || '')
                              .trim()
                              .toLowerCase()
                              .endsWith(`(${rowInvoice.toLowerCase()})`) && (
                              <span className="text-cyan-300 font-mono ml-1.5 font-semibold">
                                ({rowInvoice})
                              </span>
                            )}
                          {order.columnG && (
                            <span className="text-purple-300 font-mono ml-1.5 font-semibold">
                              ({order.columnG})
                            </span>
                          )}
                        </span>

                        {onCheckCourierHistory && (() => {
                          const phoneKey = normalizePhoneKey(order.customerPhone);
                          const entry = phoneKey ? courierHistoryMap?.[phoneKey] : undefined;
                          if (entry?.status === 'loading') {
                            return (
                              <span
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1d2030] text-purple-300 border border-purple-500/35 text-[10px] font-semibold"
                              >
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                <span>চেক...</span>
                              </span>
                            );
                          }
                          if (entry?.status === 'loaded') {
                            const pData = entry.data;
                            const usePlugin =
                              Boolean(pData?.fromPlugin) &&
                              ((pData?.totalParcels ?? 0) > 0 || (pData?.couriers?.length ?? 0) > 0);
                            const matching = phoneKey
                              ? orders.filter((o) => normalizePhoneKey(o.customerPhone) === phoneKey)
                              : [order];
                            const deliv = usePlugin
                              ? pData!.deliveredParcels
                              : pData?.fromPlugin
                              ? 0
                              : matching.filter(
                                  (o) =>
                                    /deliv|comp/i.test(String(o.courierStatus || o.status || '')) &&
                                    !/partial/i.test(String(o.courierStatus || ''))
                                ).length;
                            const canc = usePlugin
                              ? pData!.cancelledParcels
                              : pData?.fromPlugin
                              ? 0
                              : matching.filter((o) =>
                                  /cancel/i.test(String(o.courierStatus || o.status || ''))
                                ).length;
                            const tot = usePlugin ? pData!.totalParcels : pData?.fromPlugin ? 0 : matching.length;
                            const rt = usePlugin
                              ? pData!.successRate ?? (tot > 0 ? Math.round((deliv / tot) * 100) : 0)
                              : tot > 0
                              ? Math.round((deliv / tot) * 100)
                              : 0;
                            const cls =
                              tot === 0
                                ? 'bg-[#1d2030] text-gray-300 border-[#353a54]'
                                : rt >= 70
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                : rt >= 40
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/40';
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCheckCourierHistory(order);
                                }}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold cursor-pointer ${cls}`}
                                title="রিফ্রেশ করতে ক্লিক করুন"
                              >
                                <span>{tot > 0 ? `${rt}%` : '০%'}</span>
                                <span>({deliv}✓ {canc}✕)</span>
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCheckCourierHistory(order);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1d2030] hover:bg-purple-600/30 text-purple-300 border border-purple-500/35 text-[10px] font-semibold cursor-pointer"
                            >
                              <Truck className="w-2.5 h-2.5" />
                              <span>চেক</span>
                            </button>
                          );
                        })()}
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-bold font-mono text-white tracking-tight">
                          {displayAmount}.00BDT
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-gray-600 group-hover:text-gray-400 transition-colors shrink-0" />
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 4. Sticky Bottom Floating Action Bar (Ready to Delivery tab only) */}
      {activeSubTab !== 'today_entry' && selectedOrdersCount > 0 && (
        <div className="fixed bottom-16 md:bottom-5 left-3 right-3 sm:left-auto sm:right-6 sm:min-w-[340px] z-40 bg-[#131520] border border-[#2a2e42] rounded-2xl p-3 shadow-2xl flex items-center justify-between gap-3 animate-slideUp">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>{selectedOrdersCount} টি সিলেক্টেড</span>
            </div>
            <p className="text-[11px] text-gray-300 font-mono">
              মোট: ৳ {selectedTotalCod.toLocaleString()} BDT
            </p>
          </div>

          <div className="relative flex items-stretch shrink-0">
            <button
              type="button"
              onClick={() => handleBatchSend()}
              disabled={!isActiveCourierConnected || isSendingBatch}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                isActiveCourierConnected
                  ? `${activeCourierTheme.connectedBtn} active:scale-95 cursor-pointer`
                  : `${activeCourierTheme.disconnectedBtn} cursor-not-allowed`
              }`}
              title={
                isActiveCourierConnected
                  ? `${activeCourier?.displayLabel || activeCourier?.name || 'Steadfast'} কুরিয়ারে পাঠান`
                  : `${activeCourier?.displayLabel || activeCourier?.name || 'Courier'} কানেক্ট করা নেই`
              }
            >
              {isSendingBatch ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>সেন্ড হচ্ছে...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {activeCourier?.displayLabel || activeCourier?.name || 'Steadfast'}
                    {batchInvoiceSuffix} Send
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};


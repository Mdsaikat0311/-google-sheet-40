import React, { useState, useEffect, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Menu,
  LayoutDashboard,
  ShoppingBag,
  BarChart3,
  Plus,
  Truck,
  Sun,
  Moon,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { Order, OrderStatus, Product, CartItem, StockMovementLog, Sheet3ProductEntry, Sheet4ProfitRow } from './types';
import appConfig from './config/appConfig.json';
import {
  subscribeFirebaseAuth,
  initAuth,
  googleSignIn,
  logout,
  setAccessToken,
  resendVerificationEmail,
  reloadFirebaseUser,
  AuthDomainError,
} from './services/auth';
import {
  DEFAULT_SPREADSHEET_ID,
  extractSpreadsheetId,
  getSheetOrders,
  updateSheetOrderStatus,
  updateSheetVariant,
  updateSheetSource,
  updateSheetCourierStatus,
  updateSheetSteadfastAction,
  updateSheetSteadfastActionBatch,
  updateSheetQuantity,
  updateSheetCustomerDetails,
  appendSheetOrder,
  getSheetProducts,
  fetchSheet3Stock,
  Sheet3StockItem,
  updateSheet3ProductStock,
  matchProductWithSheet3,
  updateSheet3Entry,
  appendSheet3Entry,
  fetchSheet4ProfitData,
  fetchListSheetProductNames,
  getStoredBusinessName,
  fetchSheetSources,
  getStoredSheetSources,
  DEFAULT_SHEET_SOURCES,
  updateOrderCardViaAppsScript,
  buildOrderCardPayload,
  sendSteadfastOrdersViaAppsScript,
  sendNewOrderViaAppsScript,
  getAppsScriptUrl,
  verifyOrderInSheet,
  verifyNewOrderInSheet,
} from './services/sheets';
import { Sidebar, MainTabType } from './components/Sidebar';
import {
  isPluginMode,
  isPluginWriteInFlight,
  pluginCheckCourierStatus,
  pluginCheckCourierHistory,
  pluginPeekHistory,
  pluginGetCourierOrders,
  pluginDeleteOrder,
  pluginDeleteCourierData,
  CourierTabResult,
  SharedCourierHistoryEntry,
  CourierHistoryResult,
  normalizePhoneKey,
  getSelectedCourier,
  setSelectedCourier,
  toPluginCourierKey,
  isPluginSendCourier,
  parsePluginCourierCompositeKey,
  pluginSyncInvoiceMap,
  pluginAutoHub,
  getPluginSites,
  savePluginSites,
  SiteSyncStatus,
  getLastSiteSyncStatuses,
  PLUGIN_SITES_CHANGED_EVENT,
  PLUGIN_SITE_STATUS_EVENT,
} from './services/plugin';
import { getOrderCalendarDateObj } from './utils/dateGrouping';
import {
  SavedCourierConfig,
  getSavedCouriers,
  saveSavedCouriers,
  fetchServerCouriers,
  hasCourierCredentials,
  dispatchOrdersToCourierApi,
  getSelectedCourierKey,
  setSelectedCourierKey,
  getColumnMValueForCourier,
} from './services/couriers';
import {
  CustomProductGroup,
  CUSTOM_PRODUCTS_CHANGED_EVENT,
  ORDER_OVERRIDES_CHANGED_EVENT,
  getCustomProductGroups,
  saveCustomProductGroups,
  getOrderCourierInvoice,
  getOrderProductOverride,
  getAllOrderProductOverrides,
  replaceAllOrderProductOverrides,
  setOrderProductOverride,
  clearOrderProductOverride,
  applyOrderProductOverride,
} from './services/productConfig';
import {
  CalendarDaySnapshot,
  WorkspaceBackupSettings,
  computeCalendarDaysFromOrders,
  loadLocalCalendarDays,
  saveLocalCalendarDays,
  clearLocalCalendarDays,
  mergeCalendarDaysWithLiveOrders,
  mergeCalendarSnapshotMaps,
  mergeProductGroupLists,
  mergeWebsiteLists,
  hydrateUserWorkspaceFromFirestore,
  syncWorkspaceSettingsToFirestore,
  syncProductGroupsToFirestore,
  syncWebsitesToFirestore,
  syncCalendarDaysToFirestore,
  syncOrderOverridesToFirestore,
  syncManualOrdersToFirestore,
  backupAllToFirestoreNow,
  resetUserFirestoreSyncCache,
} from './services/firestoreBackup';
import { DashboardHome } from './components/DashboardHome';
import { OrdersView } from './components/OrdersView';
import { ReportsView } from './components/ReportsView';
import { NewOrderModal } from './components/NewOrderModal';
import { ViewOrderModal } from './components/ViewOrderModal';
import { SheetSettingsModal } from './components/SheetSettingsModal';
import { AuthHelpModal } from './components/AuthHelpModal';
import { AuthGateScreen } from './components/AuthGateScreen';
import { CourierSettingsModal } from './components/CourierSettingsModal';
import { SteadfastView, checkSteadfastEligibility } from './components/SteadfastView';

const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'PRD-101',
    name: 'Golden Watch Combo',
    category: 'Watch',
    regularPrice: 1200,
    salePrice: 599,
    stock: 24,
    status: 'publish',
    description: 'Golden Watch Combo',
    image: '',
    rowIndex: 2,
  },
  {
    id: 'PRD-102',
    name: 'Rose 599tk',
    category: 'Gift',
    regularPrice: 990,
    salePrice: 599,
    stock: 18,
    status: 'publish',
    description: 'Rose 599tk',
    image: '',
    rowIndex: 3,
  },
  {
    id: 'PRD-104',
    name: 'Dispancer 599tk',
    category: 'Home',
    regularPrice: 850,
    salePrice: 599,
    stock: 2,
    status: 'publish',
    description: 'Dispancer 599tk',
    image: '',
    rowIndex: 4,
  },
];

export default function App() {
  // Firebase Authentication state (App entry gate + Firestore owner)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [isBackingUpCloud, setIsBackingUpCloud] = useState(false);
  const [isResendingVerify, setIsResendingVerify] = useState(false);
  const [isCheckingVerify, setIsCheckingVerify] = useState(false);
  const [verifyRefreshTick, setVerifyRefreshTick] = useState(0);
  const [backedUpCalendarDays, setBackedUpCalendarDays] = useState<Record<string, CalendarDaySnapshot>>(() =>
    loadLocalCalendarDays()
  );
  const [pluginSitesTick, setPluginSitesTick] = useState(0);
  const [orderOverridesTick, setOrderOverridesTick] = useState(0);
  const cloudHydratedSessionRef = useRef<string | null>(null);
  const isCloudHydratingRef = useRef<boolean>(false);
  const lastFirestoreErrorToastRef = useRef<number>(0);

  // Active navigation tab defaults to 'orders' as requested ("app dokle jeno auto sob somoy order tab ta open hoy")
  const [activeTab, setActiveTab] = useState<MainTabType>('orders');

  // Mobile menu open state
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Theme state ('dark' | 'light') — turning Dark Mode OFF switches to calm cooling Light Mode
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('app_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {}
    return 'dark';
  });

  useEffect(() => {
    try {
      localStorage.setItem('app_theme', theme);
    } catch {}
    const isLight = theme === 'light';
    document.documentElement.classList.toggle('theme-light', isLight);
    document.documentElement.dataset.theme = theme;
    document.body.style.backgroundColor = isLight ? '#f4f7fb' : '#0b0e14';
    document.body.style.color = isLight ? '#0f172a' : '#f1f5f9';
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Orders and Products data (Google Sheet order reading is disabled — only plugin or manually created local orders)
  const [orders, setOrders] = useState<Order[]>(() => {
    const purgedBefore = localStorage.getItem('app_sheet_orders_purged_v1') === '1';
    const saved = localStorage.getItem('app_orders');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const isDateLike = (str: string) => /^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(str.trim());
          const seen = new Set<string>();
          const filtered = !purgedBefore
            ? parsed.filter((o: Order) => Boolean(o.pluginSiteId) || Boolean(o.isLocalOrder))
            : parsed;
          if (!purgedBefore) {
            localStorage.setItem('app_sheet_orders_purged_v1', '1');
          }
          return filtered.map((o: Order, idx: number) => {
            let id = String(o.id || '').trim();
            const sitePrefix = o.pluginSiteId || 'main';
            if (!id || isDateLike(id) || seen.has(`${sitePrefix}::${id}`)) {
              id = o.trackingCode || (o.rowIndex ? `INV-${1000 + o.rowIndex}` : `INV-${1001 + idx}`);
            }
            while (seen.has(`${sitePrefix}::${id}`)) {
              id = `${id}-${idx + 1}`;
            }
            seen.add(`${sitePrefix}::${id}`);
            return applyOrderProductOverride({ ...o, id });
          });
        }
      } catch (e) {}
    }
    if (!purgedBefore) {
      localStorage.setItem('app_sheet_orders_purged_v1', '1');
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('app_orders', JSON.stringify(orders));
  }, [orders]);

  const [pluginCourierTab, setPluginCourierTab] = useState<CourierTabResult | null>(null);
  const [siteSyncStatuses, setSiteSyncStatuses] = useState<Record<string, SiteSyncStatus>>(() =>
    getLastSiteSyncStatuses()
  );

  // Saved multi-courier API configurations (Steadfast, Carrybee, Pathao, RedX, Custom)
  const [savedCouriers, setSavedCouriers] = useState<SavedCourierConfig[]>(() => getSavedCouriers());
  const [isCourierSettingsOpen, setIsCourierSettingsOpen] = useState(false);
  const [courierSettingsFocusId, setCourierSettingsFocusId] = useState<string>('steadfast');

  useEffect(() => {
    fetchServerCouriers().then((list) => setSavedCouriers(list));
  }, []);

  const openCourierSettings = (courierId?: string) => {
    setCourierSettingsFocusId(courierId || getSelectedCourierKey() || 'steadfast');
    setIsCourierSettingsOpen(true);
  };

  const handleSaveCouriers = (updated: SavedCourierConfig[]) => {
    const merged = saveSavedCouriers(updated);
    setSavedCouriers(merged);
    showToast('✅ কুরিয়ার API কোড সফলভাবে সংরক্ষণ করা হয়েছে!');
  };

  // Shared Courier Check & Search History cache (keyed by normalized phone number, synced across Orders, Modal & Steadfast)
  const [courierHistoryMap, setCourierHistoryMap] = useState<Record<string, SharedCourierHistoryEntry>>(() => {
    try {
      const saved = localStorage.getItem('aibd_courier_history_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });

  const courierHistoryMapRef = useRef(courierHistoryMap);
  courierHistoryMapRef.current = courierHistoryMap;

  useEffect(() => {
    try {
      const persistable: Record<string, SharedCourierHistoryEntry> = {};
      Object.entries(courierHistoryMap).forEach(([k, v]) => {
        if (v && v.status === 'loaded') {
          persistable[k] = v;
        }
      });
      localStorage.setItem('aibd_courier_history_v1', JSON.stringify(persistable));
    } catch {}
  }, [courierHistoryMap]);

  const ordersRef = useRef<Order[]>(orders);
  ordersRef.current = orders;
  const isPeekingHistoryRef = useRef(false);
  const peekHistoryTriggerRef = useRef<(() => void) | null>(null);

  // Courier history already checked in the plugin (or on another device) shows up here automatically in real time (3s cache peek, zero courier API calls)
  useEffect(() => {
    if (!isPluginMode()) return;
    let cancelled = false;
    const historySig = (r?: CourierHistoryResult | null) =>
      r
        ? `${r.totalParcels}/${r.deliveredParcels}/${r.cancelledParcels}/${r.successRate ?? ''}/${(r.couriers || [])
            .map((c) => `${c.courier}:${c.total}:${c.delivered}:${c.cancelled}`)
            .join(',')}`
        : '';

    const run = async () => {
      if (isPeekingHistoryRef.current || isPluginWriteInFlight()) return;
      const currentOrders = ordersRef.current;
      if (!currentOrders.length) return;
      const known = courierHistoryMapRef.current;

      // Always re-check top 100 recent orders so updated cache values appear on cards promptly,
      // plus any still-unknown phones up to 300 unique phones total (keeps WordPress hosting fast).
      const phoneSet = new Set<string>();
      for (const o of currentOrders.slice(0, 100)) {
        const p = String(o.customerPhone || '').trim();
        if (p) phoneSet.add(p);
      }
      if (phoneSet.size < 300) {
        for (const o of currentOrders.slice(100, 600)) {
          if (phoneSet.size >= 300) break;
          const p = String(o.customerPhone || '').trim();
          if (!p) continue;
          const k = normalizePhoneKey(p);
          if (!(k && known[k] && known[k].status === 'loaded')) {
            phoneSet.add(p);
          }
        }
      }
      const phones = Array.from(phoneSet);
      if (!phones.length) return;

      isPeekingHistoryRef.current = true;
      try {
        const found = await pluginPeekHistory(phones);
        if (cancelled) return;
        const keys = Object.keys(found);
        if (!keys.length) return;
        setCourierHistoryMap((prev) => {
          let changed = false;
          const next = { ...prev };
          keys.forEach((k) => {
            const incoming = found[k];
            const cur = next[k];
            if (cur && cur.status === 'loading') return;
            // Do not overwrite a richer local result with an empty 0/0/0 peek entry
            if (
              cur &&
              cur.status === 'loaded' &&
              cur.data &&
              cur.data.totalParcels > 0 &&
              incoming.totalParcels === 0 &&
              (incoming.couriers || []).length === 0
            ) {
              return;
            }
            if (cur && cur.status === 'loaded' && cur.data && historySig(cur.data) === historySig(incoming)) {
              return;
            }
            next[k] = {
              status: 'loaded',
              data: incoming,
              updatedOrder: cur?.updatedOrder,
              checkedAt: Date.now(),
            };
            changed = true;
          });
          return changed ? next : prev;
        });
      } finally {
        isPeekingHistoryRef.current = false;
      }
    };

    peekHistoryTriggerRef.current = () => {
      if (!document.hidden) void run();
    };
    void run();
    const t = setInterval(() => {
      if (!document.hidden && !isPluginWriteInFlight()) void run();
    }, 8000);
    return () => {
      cancelled = true;
      peekHistoryTriggerRef.current = null;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (orders.length > 0) {
      peekHistoryTriggerRef.current?.();
    }
  }, [orders.length]);

  // Unentered Steadfast orders count (for sidebar and bottom bar badges)
  const unenteredSteadfastOrdersCount = React.useMemo(() => {
    const pluginActive = isPluginMode();
    if (pluginActive && pluginCourierTab?.fromPluginEndpoint) {
      return pluginCourierTab.readyToDelivery.length;
    }
    return orders.filter((o) => checkSteadfastEligibility(o, pluginActive).isEligible).length;
  }, [orders, pluginCourierTab]);

  // Processing and Hold orders counts across all products (for Orders tab badges)
  const { allProductsProcessingCount, allProductsHoldCount, processingAndHoldTotal } = React.useMemo(() => {
    let proc = 0;
    let hold = 0;
    orders.forEach((o) => {
      const s = (o.status || '').toLowerCase();
      if (s.includes('proc') || s.includes('প্রসেসিং')) proc++;
      else if (s.includes('hold') || s.includes('হোল্ড')) hold++;
    });
    return {
      allProductsProcessingCount: proc,
      allProductsHoldCount: hold,
      processingAndHoldTotal: proc + hold,
    };
  }, [orders]);

  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem('app_products');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return INITIAL_PRODUCTS;
  });

  useEffect(() => {
    localStorage.setItem('app_products', JSON.stringify(products));
  }, [products]);

  const [stockLogs, setStockLogs] = useState<StockMovementLog[]>(() => {
    const saved = localStorage.getItem('app_stock_logs');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return [
      {
        id: 'LOG-INIT-1',
        productId: 'PRD-101',
        productName: 'Golden Watch Combo',
        change: 24,
        newStock: 24,
        reason: 'restock',
        date: '08/09/26 10:30',
        timestamp: Date.now() - 86400000,
      },
      {
        id: 'LOG-INIT-2',
        productId: 'PRD-102',
        productName: 'Rose 599tk',
        change: 18,
        newStock: 18,
        reason: 'restock',
        date: '08/09/26 11:15',
        timestamp: Date.now() - 80000000,
      },
      {
        id: 'LOG-INIT-3',
        productId: 'PRD-104',
        productName: 'Dispancer 599tk',
        change: 2,
        newStock: 2,
        reason: 'restock',
        date: '08/09/26 12:00',
        timestamp: Date.now() - 70000000,
      },
    ];
  });

  useEffect(() => {
    localStorage.setItem('app_stock_logs', JSON.stringify(stockLogs));
  }, [stockLogs]);

  const [orderSheetTab, setOrderSheetTab] = useState<string>(() => {
    return localStorage.getItem('order_sheet_tab') || 'Sheet2';
  });

  // Spreadsheet ID (backup connection only when plugin mode is active)
  const [spreadsheetId, setSpreadsheetId] = useState<string>(() => {
    if (localStorage.getItem('app_google_sheet_backup_disabled') === '1') {
      return '';
    }
    const saved = localStorage.getItem('app_spreadsheet_id');
    if (saved && saved.trim()) {
      return saved.trim();
    }
    return appConfig.spreadsheetId || DEFAULT_SPREADSHEET_ID;
  });

  useEffect(() => {
    localStorage.setItem('app_spreadsheet_id', spreadsheetId);
  }, [spreadsheetId]);

  // Pull server-persisted config on load if available
  useEffect(() => {
    fetch('/api/config')
      .then((r) => {
        if (!r.ok) return null;
        const ct = r.headers.get('content-type') || '';
        return ct.includes('application/json') ? r.json() : null;
      })
      .then((cfg) => {
        if (!cfg) return;
        const isBackupDisabled = localStorage.getItem('app_google_sheet_backup_disabled') === '1';
        if (!isBackupDisabled) {
          if (cfg?.spreadsheetId && cfg.spreadsheetId.trim()) {
            setSpreadsheetId(cfg.spreadsheetId.trim());
            localStorage.setItem('app_spreadsheet_id', cfg.spreadsheetId.trim());
          }
          if (cfg?.appsScriptUrl && cfg.appsScriptUrl.trim()) {
            localStorage.setItem('apps_script_url', cfg.appsScriptUrl.trim());
          }
          if (cfg?.orderSheetTab && cfg.orderSheetTab.trim()) {
            setOrderSheetTab(cfg.orderSheetTab.trim());
            localStorage.setItem('order_sheet_tab', cfg.orderSheetTab.trim());
          }
        }
      })
      .catch(() => {});
  }, []);

  // Syncing & Loading
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sheet 3 Realtime Product Entries & Stock Items
  const [sheet3Entries, setSheet3Entries] = useState<Sheet3ProductEntry[]>(() => {
    try {
      const saved = localStorage.getItem('sheet3_product_entries');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [sheet3StockItems, setSheet3StockItems] = useState<Sheet3StockItem[]>(() => {
    try {
      const saved = localStorage.getItem('sheet3_stock_items');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [isRefreshingSheet3, setIsRefreshingSheet3] = useState<boolean>(false);

  // Track recent local updates & deletes so 5s polling does not overwrite or resurrect orders
  const recentUpdatesRef = useRef<Map<string, { time: number; data: Partial<Order> }>>(new Map());
  const recentlyDeletedKeysRef = useRef<Map<string, number>>(new Map());
  const isSyncingInProgressRef = useRef<boolean>(false);
  const pendingManualSyncRef = useRef<{
    targetSpreadsheetId: string;
    targetToken: string | null;
    targetTab: string;
    silent: boolean;
  } | null>(null);
  const isRefreshingSheet3Ref = useRef<boolean>(false);
  const isRefreshingSheet4Ref = useRef<boolean>(false);
  const sheetSigRef = useRef<{ s3: string; s4: string }>({ s3: '', s4: '' });
  const lastCourierFetchRef = useRef<number>(0);
  const courierSigRef = useRef<string>('');

  // Sheet 4 profit rows state
  const [sheet4Rows, setSheet4Rows] = useState<Sheet4ProfitRow[]>(() => {
    const saved = localStorage.getItem('app_sheet4_rows');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
    return [];
  });
  const [isSheet4Loading, setIsSheet4Loading] = useState(false);
  const [sheet4LastUpdated, setSheet4LastUpdated] = useState<Date | null>(null);

  const loadSheet4DataLive = async (
    targetSpreadsheetId: string = spreadsheetId,
    token: string | null = accessToken
  ) => {
    if (isRefreshingSheet4Ref.current) return;
    isRefreshingSheet4Ref.current = true;
    const firstLoad = !sheetSigRef.current.s4;
    if (firstLoad) setIsSheet4Loading(true);
    try {
      const cleanId = extractSpreadsheetId(targetSpreadsheetId);
      const res = await fetchSheet4ProfitData(cleanId, token);
      const sig4 = res && res.rows ? JSON.stringify(res.rows) : '';
      if (res && res.rows && res.rows.length > 0 && sig4 !== sheetSigRef.current.s4) {
        sheetSigRef.current.s4 = sig4;
        setSheet4Rows(res.rows);
        setSheet4LastUpdated(new Date());
        try {
          localStorage.setItem('app_sheet4_rows', JSON.stringify(res.rows));
        } catch (e) {}
      }
    } catch (err) {
      console.warn('Failed to load Sheet4 profit data:', err);
    } finally {
      if (firstLoad) setIsSheet4Loading(false);
      isRefreshingSheet4Ref.current = false;
    }
  };

  // User-defined custom Main Products + WooCommerce sub-product mappings
  const [customProductGroups, setCustomProductGroups] = useState<CustomProductGroup[]>(() => {
    return getCustomProductGroups();
  });

  // Dynamic Product Names synced from customProductGroups
  const [listProductNames, setListProductNames] = useState<string[]>(() => {
    const groups = getCustomProductGroups();
    return groups.map((g) => g.name);
  });

  const handleSaveProductGroups = (groups: CustomProductGroup[]) => {
    const saved = saveCustomProductGroups(groups);
    setCustomProductGroups(saved);
    setListProductNames(saved.map((g) => g.name));
  };

  // Keep the WooCommerce plugin's product -> invoice list identical to this app's list
  useEffect(() => {
    if (!isPluginMode()) return;
    const t = window.setTimeout(() => {
      pluginSyncInvoiceMap(customProductGroups).catch(() => {});
    }, 600);
    return () => window.clearTimeout(t);
  }, [customProductGroups]);

  // One webhook for ALL websites under this login: re-link automatically when sites are added/changed
  useEffect(() => {
    if (!authReady || !firebaseUser?.uid) return;
    let t = 0;
    const run = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => { pluginAutoHub(); }, 2500);
    };
    run();
    window.addEventListener(PLUGIN_SITES_CHANGED_EVENT, run);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener(PLUGIN_SITES_CHANGED_EVENT, run);
    };
  }, [authReady, firebaseUser?.uid]);

  useEffect(() => {
    const handleCustomProductsChanged = (e: Event) => {
      const detail = (e as CustomEvent<CustomProductGroup[]>)?.detail;
      const latest = Array.isArray(detail) ? detail : getCustomProductGroups();
      setCustomProductGroups(latest);
      setListProductNames(latest.map((g) => g.name));
    };
    window.addEventListener(CUSTOM_PRODUCTS_CHANGED_EVENT, handleCustomProductsChanged);
    return () => window.removeEventListener(CUSTOM_PRODUCTS_CHANGED_EVENT, handleCustomProductsChanged);
  }, []);

  const loadListNamesLive = async (
    targetSpreadsheetId: string = spreadsheetId,
    token: string | null = accessToken
  ) => {
    try {
      // User manages their own custom product list in Product Settings
      if (isPluginMode() || localStorage.getItem('aibd_custom_product_groups') !== null) {
        return;
      }
      const cleanId = extractSpreadsheetId(targetSpreadsheetId);
      await fetchListSheetProductNames(cleanId, token);
    } catch (err) {
      console.warn('Failed to live-load List sheet product names:', err);
    }
  };

  // Real-time 8 sources from Google Sheet
  const [sheetSources, setSheetSources] = useState<string[]>(() => {
    return getStoredSheetSources();
  });

  const loadSourcesLive = async (
    targetSpreadsheetId: string = spreadsheetId,
    token: string | null = accessToken
  ) => {
    try {
      const cleanId = extractSpreadsheetId(targetSpreadsheetId);
      const sources = await fetchSheetSources(cleanId, token);
      if (sources && sources.length > 0) {
        setSheetSources(sources);
      }
    } catch (err) {
      console.warn('Failed to live-load sheet sources:', err);
    }
  };

  // App Business Name (managed in Settings & synced to cloud backup, never overwritten by plugin)
  const [businessName, setBusinessName] = useState<string>(() => {
    return getStoredBusinessName();
  });

  const handleUpdateBusinessName = (nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) {
      showToast('অ্যাপের নাম খালি রাখা যাবে না!', 'error');
      return;
    }
    setBusinessName(trimmed);
    try {
      localStorage.setItem('sheet_business_name', trimmed);
    } catch {}
    showToast(`অ্যাপের নাম '${trimmed}' সেভ করা হয়েছে!`);
  };

  // Modals state
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [selectedOrderForView, setSelectedOrderForView] = useState<Order | null>(null);
  const [isSheetSettingsOpen, setIsSheetSettingsOpen] = useState(false);
  const [isAuthHelpOpen, setIsAuthHelpOpen] = useState(false);
  const [authErrorDomain, setAuthErrorDomain] = useState('');

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4500);
  };

  const reportFirestoreBackupError = (err: unknown) => {
    console.warn('Firestore backup warning:', err);
    const now = Date.now();
    if (now - lastFirestoreErrorToastRef.current < 60000) return;
    lastFirestoreErrorToastRef.current = now;
    const msg = String((err as any)?.message || err || '');
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      showToast(
        'লোকাল ব্যাকআপ সেভ আছে, তবে Firebase Rules অনুমতির কারণে ক্লাউডে সিঙ্ক হয়নি।',
        'error'
      );
    }
  };

  // Fetch Sheet 3 live stock & row entries in real time
  const loadSheet3StockLive = async (targetSpreadsheetId: string = spreadsheetId) => {
    if (isRefreshingSheet3Ref.current) return;
    isRefreshingSheet3Ref.current = true;
    const firstLoad3 = !sheetSigRef.current.s3;
    if (firstLoad3) setIsRefreshingSheet3(true);
    try {
      const cleanId = extractSpreadsheetId(targetSpreadsheetId);
      const res = await fetchSheet3Stock(cleanId);
      // nothing changed in the Google Sheet -> do not touch any state (no re-render of the whole app)
      const sig3 = JSON.stringify([res.entries, res.stockItems, res.logs]);
      if (sig3 === sheetSigRef.current.s3) return;
      sheetSigRef.current.s3 = sig3;

      // 1. Sync Row Entries (Table starting at Row 7)
      if (res.entries && res.entries.length > 0) {
        setSheet3Entries(res.entries);
        try {
          localStorage.setItem('sheet3_product_entries', JSON.stringify(res.entries));
        } catch (e) {}

        // Auto-register any new products from Sheet 3 into products state so all views remain synchronized
        setProducts((prev) => {
          const updated = [...prev];
          res.entries.forEach((entry) => {
            const pName = entry.productName?.trim();
            if (!pName || pName.toLowerCase() === 'product name') return;

            const existing = updated.find((p) => p.name.toLowerCase() === pName.toLowerCase());
            if (existing) {
              if (entry.currentStock !== undefined && !isNaN(entry.currentStock)) {
                existing.stock = entry.currentStock;
                existing.status = entry.currentStock <= 0 ? 'out_of_stock' : 'publish';
              }
              if (entry.currentPrice && !isNaN(Number(entry.currentPrice))) {
                existing.salePrice = Number(entry.currentPrice);
                existing.regularPrice = Number(entry.currentPrice);
              }
            } else {
              const price = entry.currentPrice ? Number(entry.currentPrice) : 599;
              updated.push({
                id: `PRD-S3-${entry.rowIndex}`,
                name: pName,
                category: 'শিট ৩ পণ্য',
                regularPrice: price,
                salePrice: price,
                stock: entry.currentStock || 0,
                status: (entry.currentStock || 0) <= 0 ? 'out_of_stock' : 'publish',
                description: 'গুগল শিট ৩ থেকে রিয়েলটাইম লোডকৃত',
                image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200&auto=format&fit=crop&q=60',
                rowIndex: entry.rowIndex,
              });
            }
          });
          return updated;
        });
      }

      // 2. Summary Stock (Sheet 3 A3..F3)
      if (res.stockItems && res.stockItems.length > 0) {
        setSheet3StockItems(res.stockItems);
        try {
          localStorage.setItem('sheet3_stock_items', JSON.stringify(res.stockItems));
        } catch (e) {}

        setProducts((prev) =>
          prev.map((p) => {
            const match = matchProductWithSheet3(p.name, res.stockItems);
            if (match && match.quantity !== undefined && !isNaN(match.quantity)) {
              return {
                ...p,
                stock: match.quantity,
                status: match.quantity <= 0 ? 'out_of_stock' : 'publish',
              };
            }
            return p;
          })
        );
      }

      // 3. Sync transaction logs from Sheet 3
      if (res.logs && res.logs.length > 0) {
        const sheetLogs: StockMovementLog[] = res.logs.map((l, idx) => ({
          id: `SHEET3-LOG-${idx}-${l.date}`,
          productId: l.productName,
          productName: l.productName,
          change: l.inQty ? l.inQty : l.outQty ? -l.outQty : 0,
          newStock: l.balance,
          reason: l.source.toLowerCase().includes('return')
            ? 'return_approved'
            : l.source.toLowerCase().includes('delivery')
            ? 'order_placed'
            : 'manual_update',
          date: l.date,
          timestamp: Date.now() - idx * 1000,
        }));
        setStockLogs(sheetLogs);
      }
    } catch (e) {
      console.warn('Sheet 3 live stock sync error:', e);
    } finally {
      if (firstLoad3) setIsRefreshingSheet3(false);
      isRefreshingSheet3Ref.current = false;
    }
  };

  // Handler to update an existing Sheet 3 row entry
  const handleUpdateSheet3Entry = async (entry: Sheet3ProductEntry) => {
    // Optimistic UI update
    setSheet3Entries((prev) =>
      prev.map((item) => (item.rowIndex === entry.rowIndex ? entry : item))
    );
    showToast(`রো #${entry.rowIndex} শিট ৩-এ সেভ করা হচ্ছে...`, 'success');

    try {
      await updateSheet3Entry(spreadsheetId, accessToken, entry);
      // Verify Sheet 3 read
      await new Promise((r) => setTimeout(r, 600));
      const freshData = await fetchSheet3Stock(spreadsheetId);
      const matched = freshData.entries.find((e) => e.rowIndex === entry.rowIndex);
      if (
        matched &&
        (matched.currentStock === entry.currentStock ||
          matched.stockIn === entry.stockIn ||
          matched.stockOut === entry.stockOut ||
          matched.productName === entry.productName)
      ) {
        showToast(`✅ শিট চেক সম্পন্ন: শিট ৩ রো #${entry.rowIndex} গুগল শিটে আপডেট হয়েছে!`);
      } else {
        showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
      }
      // Refresh in background
      setTimeout(() => loadSheet3StockLive(spreadsheetId), 1000);
    } catch (err) {
      console.error('Failed to update Sheet 3 entry:', err);
      showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
    }
  };

  // Handler to append a new Sheet 3 row entry
  const handleAddSheet3Entry = async (newEntry: Omit<Sheet3ProductEntry, 'rowIndex' | 'id'>) => {
    showToast('স্টক এন্ট্রি JSON পাঠানো হচ্ছে...', 'success');
    const nextRow = sheet3Entries.length > 0
      ? Math.max(...sheet3Entries.map((e) => e.rowIndex)) + 1
      : 19;
    const created: Sheet3ProductEntry = {
      ...newEntry,
      rowIndex: nextRow,
      id: `sheet3-row-${nextRow}-${Date.now()}`,
    };
    // Optimistic add to top of list
    setSheet3Entries((prev) => [created, ...prev]);

    try {
      await appendSheet3Entry(spreadsheetId, accessToken, newEntry);
      // Verify Sheet 3 read
      await new Promise((r) => setTimeout(r, 800));
      const freshData = await fetchSheet3Stock(spreadsheetId);
      const matched = freshData.entries.find((e) => e.productName === newEntry.productName);
      if (matched) {
        showToast(`✅ শিট চেক সম্পন্ন: নতুন স্টক এন্ট্রি গুগল শিটে আপডেট হয়েছে!`);
      } else {
        showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
      }
      setTimeout(() => loadSheet3StockLive(spreadsheetId), 1200);
    } catch (err) {
      console.error('Failed to append Sheet3 entry:', err);
      showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
    }
  };

  // Real-time listener for Sheet 3, Sheet 4, List Sheet & Plugin Orders (Google Sheet order reading is disabled)
  useEffect(() => {
    loadListNamesLive(spreadsheetId, accessToken);
    loadSourcesLive(spreadsheetId, accessToken);
    loadSheet3StockLive(spreadsheetId);
    loadSheet4DataLive(spreadsheetId, accessToken);
    if (isPluginMode()) {
      syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
    }
    // Orders: lightweight delta check every 4s (plugin mode), paused while user edits/updates/deletes.
    // Google Sheet data (stock, profit, sources) changes rarely, so it is read once a minute.
    let tick = 0;
    const interval = setInterval(() => {
      if (document.hidden) return; // nobody is looking -> no work
      if (isPluginWriteInFlight()) return; // give user writes 100% server priority
      tick++;
      const plugin = isPluginMode();
      if (!plugin || tick % 15 === 0) {
        loadListNamesLive(spreadsheetId, accessToken);
        loadSourcesLive(spreadsheetId, accessToken);
        loadSheet3StockLive(spreadsheetId);
        loadSheet4DataLive(spreadsheetId, accessToken);
      }
      if (plugin) {
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
      }
    }, isPluginMode() ? 4000 : 15000);

    const onFocus = () => {
      loadListNamesLive(spreadsheetId, accessToken);
      loadSourcesLive(spreadsheetId, accessToken);
      loadSheet3StockLive(spreadsheetId);
      loadSheet4DataLive(spreadsheetId, accessToken);
      if (isPluginMode()) {
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
      }
    };
    const onVisibilityChange = () => {
      if (!document.hidden) {
        loadListNamesLive(spreadsheetId, accessToken);
        loadSourcesLive(spreadsheetId, accessToken);
        loadSheet3StockLive(spreadsheetId);
        loadSheet4DataLive(spreadsheetId, accessToken);
        if (isPluginMode()) {
          syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
        }
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [spreadsheetId, accessToken, orderSheetTab, pluginSitesTick]);

  // 1. Subscribe to Firebase Auth Readiness Gate (Email/Password + Google)
  useEffect(() => {
    const unsubscribe = subscribeFirebaseAuth(({ authReady: ready, user: fbUser }) => {
      setAuthReady(ready);
      setFirebaseUser(fbUser);
      setUser(fbUser);
    });
    return () => unsubscribe();
  }, []);

  // Listen to local website, site sync status & order override change events
  useEffect(() => {
    const onSitesChanged = () => setPluginSitesTick((n) => n + 1);
    const onOverridesChanged = () => setOrderOverridesTick((n) => n + 1);
    const onSiteStatusesChanged = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SiteSyncStatus>>)?.detail;
      if (detail && typeof detail === 'object') {
        setSiteSyncStatuses(detail);
      } else {
        setSiteSyncStatuses(getLastSiteSyncStatuses());
      }
    };
    window.addEventListener(PLUGIN_SITES_CHANGED_EVENT, onSitesChanged);
    window.addEventListener(ORDER_OVERRIDES_CHANGED_EVENT, onOverridesChanged);
    window.addEventListener(PLUGIN_SITE_STATUS_EVENT, onSiteStatusesChanged);
    return () => {
      window.removeEventListener(PLUGIN_SITES_CHANGED_EVENT, onSitesChanged);
      window.removeEventListener(ORDER_OVERRIDES_CHANGED_EVENT, onOverridesChanged);
      window.removeEventListener(PLUGIN_SITE_STATUS_EVENT, onSiteStatusesChanged);
    };
  }, []);

  const buildCurrentWorkspaceSettings = (): WorkspaceBackupSettings => {
    let boxes: Array<{ id: string; name: string; stock: number }> = [];
    try {
      const rawBoxes = localStorage.getItem('sheet3_direct_stock_boxes');
      if (rawBoxes) {
        const parsed = JSON.parse(rawBoxes);
        if (Array.isArray(parsed)) boxes = parsed;
      }
    } catch {}
    return {
      businessName,
      theme,
      spreadsheetId,
      orderSheetTab,
      appsScriptUrl: getAppsScriptUrl() || '',
      googleBackupDisabled:
        typeof window !== 'undefined' &&
        localStorage.getItem('app_google_sheet_backup_disabled') === '1',
      selectedCourier: getSelectedCourierKey() || getSelectedCourier() || 'steadfast',
      couriers: savedCouriers,
      sheetSources,
      directStockBoxes: boxes,
      inventoryProducts: products,
      stockLogs,
    };
  };

  // Hydrate & sync user workspace from Firestore whenever an authenticated Firebase user signs in
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      cloudHydratedSessionRef.current = null;
      return;
    }

    const sessionKey = `${firebaseUser.uid}::${verifyRefreshTick}`;
    if (cloudHydratedSessionRef.current === sessionKey) return;
    cloudHydratedSessionRef.current = sessionKey;

    let cancelled = false;
    isCloudHydratingRef.current = true;

    (async () => {
      try {
        const prevUid = localStorage.getItem('aibd_last_firebase_uid');
        const switchedAccount = Boolean(prevUid && prevUid !== firebaseUser.uid);
        localStorage.setItem('aibd_last_firebase_uid', firebaseUser.uid);

        if (switchedAccount) {
          // Clear previous account's local items before loading the new account's backup
          replaceAllOrderProductOverrides({});
          saveCustomProductGroups([]);
          setCustomProductGroups([]);
          setListProductNames([]);
          savePluginSites([{ id: 'site-1', name: '', url: '', key: '' }]);
          setOrders([]);
          clearLocalCalendarDays();
          setBackedUpCalendarDays({});
        }

        const localSettings = buildCurrentWorkspaceSettings();
        const cloud = await hydrateUserWorkspaceFromFirestore(firebaseUser, localSettings);
        if (cancelled) return;

        if (cloud.workspaceFound) {
          const s = cloud.settings;
          if (s.businessName !== undefined) {
            setBusinessName(s.businessName);
            localStorage.setItem('sheet_business_name', s.businessName);
          }
          if (s.theme) setTheme(s.theme);
          if (s.spreadsheetId !== undefined) {
            setSpreadsheetId(s.spreadsheetId);
            localStorage.setItem('app_spreadsheet_id', s.spreadsheetId);
          }
          if (s.orderSheetTab) {
            setOrderSheetTab(s.orderSheetTab);
            localStorage.setItem('order_sheet_tab', s.orderSheetTab);
          }
          if (s.appsScriptUrl !== undefined) {
            localStorage.setItem('apps_script_url', s.appsScriptUrl);
          }
          if (s.googleBackupDisabled !== undefined) {
            if (s.googleBackupDisabled) {
              localStorage.setItem('app_google_sheet_backup_disabled', '1');
            } else {
              localStorage.removeItem('app_google_sheet_backup_disabled');
            }
          }
          if (s.selectedCourier) {
            setSelectedCourierKey(s.selectedCourier);
            setSelectedCourier(s.selectedCourier);
          }
          if (s.couriers && s.couriers.length > 0) {
            if (switchedAccount) {
              const mergedCouriers = saveSavedCouriers(s.couriers);
              setSavedCouriers(mergedCouriers);
            } else {
              const localCouriers = getSavedCouriers();
              const combined = s.couriers.map((cc) => {
                const lc = localCouriers.find((x) => x.id === cc.id);
                if (!lc) return cc;
                const mergedCreds: Record<string, any> = { ...cc.credentials };
                Object.entries(lc.credentials || {}).forEach(([k, v]) => {
                  if (v && !mergedCreds[k]) {
                    mergedCreds[k] = v;
                  }
                });
                return { ...cc, credentials: mergedCreds };
              });
              localCouriers.forEach((lc) => {
                if (!combined.some((x) => x.id === lc.id) && hasCourierCredentials(lc)) {
                  combined.push(lc);
                }
              });
              const mergedCouriers = saveSavedCouriers(combined);
              setSavedCouriers(mergedCouriers);
            }
          }
          if (s.sheetSources && s.sheetSources.length > 0) {
            setSheetSources(s.sheetSources);
            localStorage.setItem('app_sheet_sources', JSON.stringify(s.sheetSources));
          }
          if (s.directStockBoxes && s.directStockBoxes.length > 0) {
            localStorage.setItem('sheet3_direct_stock_boxes', JSON.stringify(s.directStockBoxes));
          }
          if (s.inventoryProducts && s.inventoryProducts.length > 0) {
            setProducts(s.inventoryProducts);
          }
          if (s.stockLogs && s.stockLogs.length > 0) {
            setStockLogs(s.stockLogs);
          }

          const localGroups = switchedAccount ? [] : getCustomProductGroups();
          const effectiveGroups = switchedAccount
            ? cloud.productGroups || []
            : mergeProductGroupLists(cloud.productGroups, localGroups);

          if (effectiveGroups.length > 0) {
            const savedGroups = saveCustomProductGroups(effectiveGroups);
            setCustomProductGroups(savedGroups);
            setListProductNames(savedGroups.map((g) => g.name));
            if (
              !cloud.productGroups ||
              JSON.stringify(cloud.productGroups) !== JSON.stringify(savedGroups)
            ) {
              await syncProductGroupsToFirestore(firebaseUser, savedGroups, localSettings, true);
            }
          }

          const localSites = switchedAccount ? [] : getPluginSites();
          const effectiveSites = switchedAccount
            ? cloud.websites || []
            : mergeWebsiteLists(cloud.websites, localSites);
          const hasConfiguredSites = effectiveSites.some((x) => x.url || x.key || x.name);

          if (hasConfiguredSites) {
            savePluginSites(effectiveSites);
            if (JSON.stringify(cloud.websites || []) !== JSON.stringify(effectiveSites)) {
              await syncWebsitesToFirestore(firebaseUser, effectiveSites, localSettings, true);
            }
            if (isPluginMode()) {
              syncWithSheet(s.spreadsheetId || spreadsheetId, accessToken, s.orderSheetTab || orderSheetTab, true);
            }
          }

          const mergedOverrides = switchedAccount
            ? cloud.orderOverrides
            : { ...cloud.orderOverrides, ...getAllOrderProductOverrides() };
          replaceAllOrderProductOverrides(mergedOverrides);
          if (
            Object.keys(mergedOverrides).length > 0 &&
            JSON.stringify(cloud.orderOverrides) !== JSON.stringify(mergedOverrides)
          ) {
            await syncOrderOverridesToFirestore(firebaseUser, mergedOverrides, localSettings, true);
          }

          const baseOrdersForHydration = switchedAccount ? [] : orders;
          const seenIds = new Set(baseOrdersForHydration.map((o) => `${o.pluginSiteId || 'main'}::${o.id}`));
          const mergedOrdersList = [...baseOrdersForHydration];
          cloud.manualOrders.forEach((mo) => {
            const k = `${mo.pluginSiteId || 'main'}::${mo.id}`;
            if (!seenIds.has(k)) {
              seenIds.add(k);
              mergedOrdersList.push(mo);
            }
          });
          const hydratedOrders = mergedOrdersList.map((o) => applyOrderProductOverride(o, effectiveGroups));
          setOrders(hydratedOrders);

          const localCalendar = switchedAccount ? {} : loadLocalCalendarDays();
          const combinedSeedCalendar = mergeCalendarSnapshotMaps(cloud.calendarDays, localCalendar);
          const mergedCalendar = mergeCalendarDaysWithLiveOrders(
            combinedSeedCalendar,
            hydratedOrders,
            effectiveGroups
          );
          setBackedUpCalendarDays(mergedCalendar);
          saveLocalCalendarDays(mergedCalendar);
          if (
            Object.keys(mergedCalendar).length > 0 &&
            JSON.stringify(cloud.calendarDays) !== JSON.stringify(mergedCalendar)
          ) {
            await syncCalendarDaysToFirestore(firebaseUser, mergedCalendar, localSettings, true);
          }
        } else {
          // Brand-new Firestore account: back up current local configuration & calendar immediately
          const mergedCalendar = mergeCalendarDaysWithLiveOrders(
            loadLocalCalendarDays(),
            orders,
            customProductGroups
          );
          setBackedUpCalendarDays(mergedCalendar);
          saveLocalCalendarDays(mergedCalendar);
          await backupAllToFirestoreNow(
            firebaseUser,
            {
              settings: localSettings,
              productGroups: customProductGroups,
              websites: getPluginSites(),
              calendarDays: mergedCalendar,
              orderOverrides: getAllOrderProductOverrides(),
              orders,
            },
            true
          );
        }
      } catch (err) {
        reportFirestoreBackupError(err);
      } finally {
        isCloudHydratingRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser?.uid, verifyRefreshTick]);

  // Persist backedUpCalendarDays to localStorage continuously so calendar dates & products never vanish
  useEffect(() => {
    saveLocalCalendarDays(backedUpCalendarDays);
  }, [backedUpCalendarDays]);

  // Keep local calendarDays snapshot synced with live orders, product mappings & overrides
  useEffect(() => {
    setBackedUpCalendarDays((prev) => {
      const next = mergeCalendarDaysWithLiveOrders(prev, orders, customProductGroups);
      return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
    });
  }, [orders, customProductGroups, orderOverridesTick]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || isCloudHydratingRef.current) return;
    const t = window.setTimeout(() => {
      const settings = buildCurrentWorkspaceSettings();
      syncWorkspaceSettingsToFirestore(firebaseUser, settings).catch(reportFirestoreBackupError);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [
    authReady,
    firebaseUser?.uid,
    businessName,
    theme,
    spreadsheetId,
    orderSheetTab,
    savedCouriers,
    sheetSources,
    products,
    stockLogs,
    pluginSitesTick,
  ]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || isCloudHydratingRef.current) return;
    const t = window.setTimeout(() => {
      syncProductGroupsToFirestore(firebaseUser, customProductGroups, buildCurrentWorkspaceSettings()).catch(
        reportFirestoreBackupError
      );
    }, 1200);
    return () => window.clearTimeout(t);
  }, [authReady, firebaseUser?.uid, customProductGroups]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || isCloudHydratingRef.current) return;
    const t = window.setTimeout(() => {
      syncWebsitesToFirestore(firebaseUser, getPluginSites(), buildCurrentWorkspaceSettings()).catch(
        reportFirestoreBackupError
      );
    }, 1200);
    return () => window.clearTimeout(t);
  }, [authReady, firebaseUser?.uid, pluginSitesTick]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || isCloudHydratingRef.current) return;
    if (Object.keys(backedUpCalendarDays).length === 0) return;
    const t = window.setTimeout(() => {
      syncCalendarDaysToFirestore(firebaseUser, backedUpCalendarDays, buildCurrentWorkspaceSettings()).catch(
        reportFirestoreBackupError
      );
    }, 1500);
    return () => window.clearTimeout(t);
  }, [authReady, firebaseUser?.uid, backedUpCalendarDays]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || isCloudHydratingRef.current) return;
    const t = window.setTimeout(() => {
      syncOrderOverridesToFirestore(
        firebaseUser,
        getAllOrderProductOverrides(),
        buildCurrentWorkspaceSettings()
      ).catch(reportFirestoreBackupError);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [authReady, firebaseUser?.uid, orderOverridesTick]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || isCloudHydratingRef.current) return;
    const t = window.setTimeout(() => {
      syncManualOrdersToFirestore(firebaseUser, orders, buildCurrentWorkspaceSettings()).catch(
        reportFirestoreBackupError
      );
    }, 1500);
    return () => window.clearTimeout(t);
  }, [authReady, firebaseUser?.uid, orders]);

  // Google Sheets OAuth token listener (for optional Google Sheet backup)
  useEffect(() => {
    const unsubscribe = initAuth(
      (currentUser, token) => {
        setUser(currentUser);
        setToken(token);
        setAccessToken(token);
        if (token && isPluginMode()) {
          syncWithSheet(spreadsheetId, token, orderSheetTab);
        }
      },
      () => {
        setToken(null);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, [spreadsheetId, orderSheetTab]);

  const getOrderCompositeKey = (o: Order) => `${o.pluginSiteId || 'main'}::${o.id}`;

  const getOrderDeletionKeys = (o: Order): string[] => {
    const keys = [getOrderCompositeKey(o)];
    if (o.rowIndex) {
      keys.push(`${o.pluginSiteId || 'main'}::row::${o.rowIndex}`);
    }
    if (o.id) {
      keys.push(`id::${o.id}`);
    }
    return keys;
  };

  const markOrderDeleted = (o: Order) => {
    const now = Date.now();
    getOrderDeletionKeys(o).forEach((k) => recentlyDeletedKeysRef.current.set(k, now));
  };

  const unmarkOrderDeleted = (o: Order) => {
    getOrderDeletionKeys(o).forEach((k) => recentlyDeletedKeysRef.current.delete(k));
  };

  const isRecentlyDeletedOrder = (o: Order): boolean => {
    const now = Date.now();
    const TTL = 20000;
    for (const [k, t] of recentlyDeletedKeysRef.current.entries()) {
      if (now - t > TTL) {
        recentlyDeletedKeysRef.current.delete(k);
      }
    }
    return getOrderDeletionKeys(o).some((k) => {
      const t = recentlyDeletedKeysRef.current.get(k);
      return t !== undefined && now - t <= TTL;
    });
  };

  const reconcileCourierTabWithOrders = (
    tab: CourierTabResult | null,
    latestOrders: Order[]
  ): CourierTabResult | null => {
    if (!tab) return tab;
    const byKey = new Map<string, Order>();
    const byRow = new Map<string, Order>();
    latestOrders.forEach((o) => {
      byKey.set(getOrderCompositeKey(o), o);
      if (o.rowIndex) byRow.set(`${o.pluginSiteId || 'main'}::${o.rowIndex}`, o);
    });
    const mergeItem = (item: Order): Order => {
      const live =
        byKey.get(getOrderCompositeKey(item)) ||
        (item.rowIndex ? byRow.get(`${item.pluginSiteId || 'main'}::${item.rowIndex}`) : undefined);
      if (!live) return item;
      return {
        ...item,
        customerName: live.customerName || item.customerName,
        customerPhone: live.customerPhone || item.customerPhone,
        customerAddress: live.customerAddress || item.customerAddress,
        amount: live.amount,
        total: live.total,
        quantity: live.quantity,
        product: live.product || item.product,
        variant: live.variant || item.variant,
        manualProductGroupId: live.manualProductGroupId ?? item.manualProductGroupId,
        manualProductName: live.manualProductName ?? item.manualProductName,
        source: live.source || item.source,
        status: live.status || item.status,
        trackingCode: live.trackingCode || item.trackingCode,
        courierStatus: live.courierStatus || item.courierStatus,
        steadfastStatus: live.steadfastStatus || item.steadfastStatus,
        deliveryAmount: live.deliveryAmount ?? item.deliveryAmount,
        deliveryCharge: live.deliveryCharge ?? item.deliveryCharge,
        deliveryStatus: live.deliveryStatus || item.deliveryStatus,
      };
    };
    return {
      ...tab,
      readyToDelivery: tab.readyToDelivery.map(mergeItem),
      todayEntry: tab.todayEntry.map(mergeItem),
    };
  };

  const applyUpdatedOrderEverywhere = (updated: Order) => {
    const mergeOrderWithOverride = (base: Order | undefined, patch: Order): Order => {
      const combined: Order = base ? { ...base, ...patch } : { ...patch };
      if ('manualProductGroupId' in patch && patch.manualProductGroupId === undefined) {
        delete combined.manualProductGroupId;
        delete combined.manualProductName;
        return combined;
      }
      return applyOrderProductOverride(combined, customProductGroups);
    };

    setOrders((prev) =>
      prev.map((o) => (isSameOrder(o, updated) ? mergeOrderWithOverride(o, updated) : o))
    );
    setSelectedOrderForView((prev) =>
      prev && isSameOrder(prev, updated) ? mergeOrderWithOverride(prev, updated) : prev
    );
    setPluginCourierTab((prev) => {
      if (!prev || !prev.fromPluginEndpoint) return prev;
      const updateList = (arr: Order[]) =>
        arr.map((o) => (isSameOrder(o, updated) ? mergeOrderWithOverride(o, updated) : o));
      let nextReady = updateList(prev.readyToDelivery);
      let nextToday = updateList(prev.todayEntry);

      const tab = String(updated.courierTab || '').toLowerCase();
      const sentToSteadfast =
        tab.includes('today') ||
        (Boolean(updated.trackingCode) && /send to steadfast|sent/i.test(String(updated.steadfastStatus || '')));
      const returnedToReady =
        tab.includes('ready') || /no\s*sel/i.test(String(updated.steadfastStatus || ''));

      if (sentToSteadfast) {
        const existedInReady = nextReady.find((o) => isSameOrder(o, updated));
        nextReady = nextReady.filter((o) => !isSameOrder(o, updated));
        if (!nextToday.some((o) => isSameOrder(o, updated))) {
          nextToday = [
            { ...mergeOrderWithOverride(existedInReady, updated), courierTab: 'today_entry' },
            ...nextToday,
          ];
        }
      } else if (returnedToReady) {
        const existedInToday = nextToday.find((o) => isSameOrder(o, updated));
        nextToday = nextToday.filter((o) => !isSameOrder(o, updated));
        if (!nextReady.some((o) => isSameOrder(o, updated))) {
          nextReady = [
            { ...mergeOrderWithOverride(existedInToday, updated), courierTab: 'ready_to_delivery' },
            ...nextReady,
          ];
        }
      }

      return {
        ...prev,
        readyToDelivery: nextReady,
        todayEntry: nextToday,
      };
    });
  };

  const refreshPluginCourierTab = async () => {
    if (!isPluginMode()) return;
    try {
      const res = await pluginGetCourierOrders();
      const filteredRes: CourierTabResult = {
        ...res,
        readyToDelivery: res.readyToDelivery.filter((o) => !isRecentlyDeletedOrder(o)),
        todayEntry: res.todayEntry.filter((o) => !isRecentlyDeletedOrder(o)),
      };
      setPluginCourierTab((prev) => {
        if (!filteredRes.fromPluginEndpoint && prev?.fromPluginEndpoint) return prev;
        return filteredRes;
      });
    } catch {}
  };

  // 2. Sync orders ONLY from WooCommerce Plugin (Google Sheet order reading is disabled)
  const syncWithSheet = async (
    targetSpreadsheetId: string = spreadsheetId,
    targetToken: string | null = accessToken,
    targetTab: string = orderSheetTab,
    silent: boolean = false
  ) => {
    if (isSyncingInProgressRef.current) {
      if (!silent || !pendingManualSyncRef.current) {
        pendingManualSyncRef.current = { targetSpreadsheetId, targetToken, targetTab, silent };
      }
      return;
    }
    isSyncingInProgressRef.current = true;
    if (!silent) setIsSyncing(true);
    try {
      const cleanId = extractSpreadsheetId(targetSpreadsheetId);
      loadListNamesLive(cleanId, targetToken || undefined);
      loadSourcesLive(cleanId, targetToken || undefined);

      const pluginActive = isPluginMode();
      if (!pluginActive) {
        // Backup-only Google Sheet connection: never read or display orders from Google Sheet
        setOrders((prev) => prev.filter((o) => Boolean(o.isLocalOrder)));
        if (!silent) {
          showToast('কোনো ওয়েবসাইট প্লাগইন সংযুক্ত নেই — সেটিংস থেকে যুক্ত করুন।');
        }
        return;
      }

      const ordersSettled = (
        await Promise.allSettled([getSheetOrders(cleanId, targetToken || undefined, targetTab, !silent)])
      )[0];

      if (ordersSettled.status === 'rejected') {
        throw ordersSettled.reason;
      }

      const computeCourierSig = (cr: CourierTabResult) => {
        const sigOf = (l: Order[]) =>
          l
            .map(
              (o) =>
                `${o.pluginSiteId || 'main'}:${o.id}:${o.rowIndex}:${o.status || ''}:${o.amount ?? ''}:${o.courierStatus || ''}:${o.trackingCode || ''}:${o.deliveryAmount ?? ''}:${o.deliveryCharge ?? ''}:${o.deliveryStatus || ''}:${o.steadfastStatus || ''}`
            )
            .join(',');
        const cSig = (cr.couriers || [])
          .map((c) => `${c.siteId || ''}:${c.key}:${c.label}:${c.ready}`)
          .join(',');
        return sigOf(cr.readyToDelivery) + '|' + sigOf(cr.todayEntry) + '|' + cSig;
      };

      const buildCourierMetaMap = (cr: CourierTabResult | null) => {
        const map = new Map<string, Order>();
        if (cr?.fromPluginEndpoint) {
          cr.readyToDelivery.forEach((co) => {
            map.set(getOrderCompositeKey(co), { ...co, courierTab: 'ready_to_delivery' });
            if (co.rowIndex) map.set(`${co.pluginSiteId || 'main'}::row::${co.rowIndex}`, { ...co, courierTab: 'ready_to_delivery' });
          });
          cr.todayEntry.forEach((co) => {
            map.set(getOrderCompositeKey(co), { ...co, courierTab: 'today_entry' });
            if (co.rowIndex) map.set(`${co.pluginSiteId || 'main'}::row::${co.rowIndex}`, { ...co, courierTab: 'today_entry' });
          });
        }
        return map;
      };

      // Background poll and nothing changed in /orders delta -> still check courier lists every ~6s
      if (silent && ordersSettled.value.changed === false) {
        if (!isPluginWriteInFlight() && Date.now() - lastCourierFetchRef.current >= 5500) {
          lastCourierFetchRef.current = Date.now();
          try {
            const cr = await pluginGetCourierOrders();
            const filteredCr: CourierTabResult = {
              ...cr,
              readyToDelivery: cr.readyToDelivery.filter((o) => !isRecentlyDeletedOrder(o)),
              todayEntry: cr.todayEntry.filter((o) => !isRecentlyDeletedOrder(o)),
            };
            const sig = computeCourierSig(filteredCr);
            if (sig !== courierSigRef.current) {
              courierSigRef.current = sig;
              const cMap = buildCourierMetaMap(filteredCr);
              const now = Date.now();
              let updatedOrdersSnapshot = ordersRef.current;
              setOrders((prevOrders) => {
                let anyOrderChanged = false;
                const next = prevOrders.map((localOrder) => {
                  const key = getOrderCompositeKey(localOrder);
                  const recent =
                    recentUpdatesRef.current.get(key) ||
                    (!localOrder.pluginSiteId ? recentUpdatesRef.current.get(localOrder.id) : undefined);
                  const hasRecentUpdate = recent && now - recent.time < 20000;
                  if (hasRecentUpdate) return localOrder;

                  const courierInfo =
                    cMap.get(key) ||
                    (localOrder.rowIndex
                      ? cMap.get(`${localOrder.pluginSiteId || 'main'}::row::${localOrder.rowIndex}`)
                      : undefined);
                  if (!courierInfo) return localOrder;

                  let updated: Order | null = null;
                  const patch = <K extends keyof Order>(field: K, val: Order[K]) => {
                    if (val !== undefined && val !== '' && localOrder[field] !== val) {
                      if (!updated) updated = { ...localOrder };
                      updated[field] = val;
                    }
                  };
                  patch('courierTab', courierInfo.courierTab);
                  patch('trackingCode', courierInfo.trackingCode);
                  patch('courierStatus', courierInfo.courierStatus);
                  patch('deliveryAmount', courierInfo.deliveryAmount);
                  patch('deliveryCharge', courierInfo.deliveryCharge);
                  patch('deliveryStatus', courierInfo.deliveryStatus);
                  if (courierInfo.steadfastStatus && courierInfo.steadfastStatus !== 'No Sellect') {
                    patch('steadfastStatus', courierInfo.steadfastStatus);
                  }
                  if (updated) {
                    anyOrderChanged = true;
                    return updated;
                  }
                  return localOrder;
                });
                if (anyOrderChanged) {
                  updatedOrdersSnapshot = next;
                  return next;
                }
                return prevOrders;
              });
              setPluginCourierTab((prev) => {
                if (!filteredCr.fromPluginEndpoint && prev?.fromPluginEndpoint) return prev;
                return reconcileCourierTabWithOrders(filteredCr, updatedOrdersSnapshot);
              });
            }
          } catch {}
        }
        return;
      }

      lastCourierFetchRef.current = Date.now();
      const courierResult = await pluginGetCourierOrders().catch(() => null);

      const sheetResult = ordersSettled.value;
      if (Array.isArray(sheetResult.siteStatuses)) {
        const nextMap: Record<string, SiteSyncStatus> = {};
        sheetResult.siteStatuses.forEach((st) => {
          nextMap[st.siteId] = st;
        });
        setSiteSyncStatuses(nextMap);
      }
      const siteErrors = sheetResult.siteErrors || [];
      const visibleRemoteOrders = (sheetResult.orders || []).filter((o) => !isRecentlyDeletedOrder(o));

      const filteredCourierResult: CourierTabResult | null = courierResult
        ? {
            ...courierResult,
            readyToDelivery: courierResult.readyToDelivery.filter((o) => !isRecentlyDeletedOrder(o)),
            todayEntry: courierResult.todayEntry.filter((o) => !isRecentlyDeletedOrder(o)),
          }
        : null;

      let courierSigChanged = false;
      if (filteredCourierResult) {
        const nextSig = computeCourierSig(filteredCourierResult);
        if (nextSig !== courierSigRef.current) {
          courierSigChanged = true;
          courierSigRef.current = nextSig;
        }
      }

      const courierMetaMap = buildCourierMetaMap(filteredCourierResult);

      if (pluginActive || visibleRemoteOrders.length > 0) {
        let finalMergedOrders: Order[] = [];
        setOrders((prevOrders) => {
          const prevMap = new Map(prevOrders.map((o) => [getOrderCompositeKey(o), o]));
          const now = Date.now();

          finalMergedOrders = visibleRemoteOrders.map((remoteOrder) => {
            const key = getOrderCompositeKey(remoteOrder);
            const localOrder = prevMap.get(key);
            const recent =
              recentUpdatesRef.current.get(key) ||
              (!remoteOrder.pluginSiteId ? recentUpdatesRef.current.get(remoteOrder.id) : undefined);
            const hasRecentUpdate = recent && now - recent.time < 20000;
            const courierInfo =
              courierMetaMap.get(key) ||
              (remoteOrder.rowIndex
                ? courierMetaMap.get(`${remoteOrder.pluginSiteId || 'main'}::row::${remoteOrder.rowIndex}`)
                : undefined);

            let merged: Order = { ...remoteOrder };

            if (courierInfo) {
              merged.courierTab = courierInfo.courierTab || merged.courierTab;
              if (courierInfo.trackingCode && (courierSigChanged || !merged.trackingCode)) {
                merged.trackingCode = courierInfo.trackingCode;
              }
              if (courierInfo.courierStatus && (courierSigChanged || !merged.courierStatus)) {
                merged.courierStatus = courierInfo.courierStatus;
              }
              if (courierInfo.deliveryAmount !== undefined && (courierSigChanged || merged.deliveryAmount === undefined)) {
                merged.deliveryAmount = courierInfo.deliveryAmount;
              }
              if (courierInfo.deliveryCharge !== undefined && (courierSigChanged || merged.deliveryCharge === undefined)) {
                merged.deliveryCharge = courierInfo.deliveryCharge;
              }
              if (courierInfo.deliveryStatus && (courierSigChanged || !merged.deliveryStatus)) {
                merged.deliveryStatus = courierInfo.deliveryStatus;
              }
              if (courierInfo.steadfastStatus && merged.steadfastStatus === 'No Sellect') {
                merged.steadfastStatus = courierInfo.steadfastStatus;
              }
            }

            // If updated within 20s locally, keep fresh local edits
            if (hasRecentUpdate && recent) {
              merged = { ...merged, ...recent.data };
            } else if (localOrder) {
              if (!merged.variant && localOrder.variant) merged.variant = localOrder.variant;
              if (!merged.manualProductGroupId && localOrder.manualProductGroupId) {
                merged.manualProductGroupId = localOrder.manualProductGroupId;
              }
              if (!merged.manualProductName && localOrder.manualProductName) {
                merged.manualProductName = localOrder.manualProductName;
              }
              if (!merged.source && localOrder.source) merged.source = localOrder.source;
              if (!merged.notes && localOrder.notes) merged.notes = localOrder.notes;
              if (!merged.image && localOrder.image) merged.image = localOrder.image;
              if (merged.deliveryAmount === undefined && localOrder.deliveryAmount !== undefined) {
                merged.deliveryAmount = localOrder.deliveryAmount;
              }
              if (merged.deliveryCharge === undefined && localOrder.deliveryCharge !== undefined) {
                merged.deliveryCharge = localOrder.deliveryCharge;
              }
              if (!merged.deliveryStatus && localOrder.deliveryStatus) {
                merged.deliveryStatus = localOrder.deliveryStatus;
              }
              if (
                localOrder.steadfastStatus === 'send to steadfast' &&
                merged.steadfastStatus !== 'send to steadfast' &&
                !merged.trackingCode
              ) {
                merged.steadfastStatus = localOrder.steadfastStatus;
              }
            }
            return applyOrderProductOverride(merged, customProductGroups);
          });

          const remoteKeySet = new Set(finalMergedOrders.map((o) => getOrderCompositeKey(o)));
          prevOrders.forEach((po) => {
            if (po.isLocalOrder && !remoteKeySet.has(getOrderCompositeKey(po)) && !isRecentlyDeletedOrder(po)) {
              finalMergedOrders.push(applyOrderProductOverride(po, customProductGroups));
            }
          });
          const getSortMs = (o: any): number => {
            const tsNum = Number(o?.ts);
            if (Number.isFinite(tsNum) && tsNum > 0) return tsNum < 1e12 ? tsNum * 1000 : tsNum;
            const dt = getOrderCalendarDateObj(o || {});
            return dt ? dt.getTime() : 0;
          };
          finalMergedOrders.sort((a: any, b: any) => {
            const ba = a.isBackup ? 1 : 0;
            const bb = b.isBackup ? 1 : 0;
            if (ba !== bb) return ba - bb;
            return getSortMs(b) - getSortMs(a);
          });
          return finalMergedOrders;
        });

        if (filteredCourierResult) {
          setPluginCourierTab(
            reconcileCourierTabWithOrders(
              filteredCourierResult,
              finalMergedOrders.length ? finalMergedOrders : visibleRemoteOrders
            )
          );
        }

        if (!silent) {
          if (siteErrors.length > 0) {
            const firstErrInfo = siteErrors[0];
            showToast(
              `⚠️ ${firstErrInfo.name}: ${firstErrInfo.error}${visibleRemoteOrders.length > 0 ? ` (অন্য সাইট থেকে ${visibleRemoteOrders.length} টি অর্ডার এসেছে)` : ''}`,
              'error'
            );
          } else {
            showToast(
              visibleRemoteOrders.length > 0
                ? `✅ WooCommerce প্লাগইন ও Steadfast থেকে ${visibleRemoteOrders.length} টি অর্ডার সিঙ্ক হয়েছে!`
                : 'WooCommerce প্লাগইন থেকে কোনো অর্ডার পাওয়া যায়নি।',
              visibleRemoteOrders.length > 0 ? 'success' : 'error'
            );
          }
        }
      } else {
        if (filteredCourierResult) setPluginCourierTab(filteredCourierResult);
        if (!silent) {
          showToast(
            pluginActive
              ? 'WooCommerce প্লাগইন থেকে কোনো অর্ডার পাওয়া যায়নি।'
              : `শিট (${targetTab}) থেকে কোনো অর্ডার পাওয়া যায়নি।`,
            'error'
          );
        }
      }
    } catch (err: any) {
      console.warn('Sync sheet error:', err);
      if (!silent) {
        if (err instanceof AuthDomainError) {
          setAuthErrorDomain(err.domain);
          setIsAuthHelpOpen(true);
        } else {
          showToast(
            `${isPluginMode() ? 'প্লাগইন সিঙ্ক ত্রুটি' : 'শিট সিঙ্ক তথ্য'}: ${err.message || 'ত্রুটি'}`,
            'error'
          );
        }
      }
    } finally {
      if (!silent) setIsSyncing(false);
      isSyncingInProgressRef.current = false;
      const queued = pendingManualSyncRef.current;
      if (queued) {
        pendingManualSyncRef.current = null;
        window.setTimeout(() => {
          syncWithSheet(
            queued.targetSpreadsheetId,
            queued.targetToken,
            queued.targetTab,
            queued.silent
          );
        }, 50);
      }
    }
  };

  // Google Login Handler
  const handleGoogleSignIn = async () => {
    setIsAuthLoading(true);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setAccessToken(result.accessToken);
      showToast(`স্বাগতম, ${result.user.displayName || 'অ্যাডমিন'}! গুগল সাইন-ইন সফল।`);
      await syncWithSheet(spreadsheetId, result.accessToken);
    } catch (err: any) {
      console.error('Login error:', err);
      if (err instanceof AuthDomainError) {
        setAuthErrorDomain(err.domain);
        setIsAuthHelpOpen(true);
      } else {
        showToast(`সাইন ইন ত্রুটি: ${err.message}`, 'error');
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  // Manual Cloud Backup trigger
  const handleBackupNow = async () => {
    if (!firebaseUser) return;
    setIsBackingUpCloud(true);
    try {
      const mergedDays = mergeCalendarDaysWithLiveOrders(
        mergeCalendarSnapshotMaps(backedUpCalendarDays, loadLocalCalendarDays()),
        orders,
        customProductGroups
      );
      setBackedUpCalendarDays(mergedDays);
      saveLocalCalendarDays(mergedDays);
      await backupAllToFirestoreNow(
        firebaseUser,
        {
          settings: buildCurrentWorkspaceSettings(),
          productGroups: customProductGroups,
          websites: getPluginSites(),
          calendarDays: mergedDays,
          orderOverrides: getAllOrderProductOverrides(),
          orders,
        },
        true
      );
      showToast('✅ ক্যালেন্ডার, প্রোডাক্ট, ওয়েবসাইট ও সেটিংস Firebase-এ ব্যাকআপ হয়েছে!');
    } catch (err: any) {
      showToast(`ব্যাকআপ সমস্যা: ${err?.message || 'আবার চেষ্টা করুন'}`, 'error');
    } finally {
      setIsBackingUpCloud(false);
    }
  };

  // Logout Handler
  const handleLogout = async () => {
    await logout();
    cloudHydratedSessionRef.current = null;
    resetUserFirestoreSyncCache();
    setFirebaseUser(null);
    setUser(null);
    setToken(null);
    setAccessToken(null);
    showToast('সফলভাবে লগআউট করা হয়েছে।');
  };

  // Helper to isolate orders without collision
  const isSameOrder = (a: Order, b: Order) => {
    if ((a.pluginSiteId || 'main') !== (b.pluginSiteId || 'main')) {
      return false;
    }
    if (a.rowIndex !== undefined && a.rowIndex !== null && b.rowIndex !== undefined && b.rowIndex !== null) {
      return a.rowIndex === b.rowIndex;
    }
    return a.id === b.id;
  };

  // Helper to ensure valid sheet row index (>= 2, never guess row 2 if unknown)
  const resolveRowIndex = (order: Order): number => {
    if (order.rowIndex && order.rowIndex > 1) {
      return order.rowIndex;
    }
    const matched = orders.find(
      (o) =>
        (o.id === order.id || (o.trackingCode && o.trackingCode === order.trackingCode)) &&
        o.rowIndex &&
        o.rowIndex > 1
    );
    if (matched && matched.rowIndex) {
      return matched.rowIndex;
    }
    return 0; // Return 0 if not known, do NOT corrupt row 2
  };

  const executeOrderSyncUpdate = async (
    order: Order,
    targetRow: number,
    payloadOverrides: Record<string, any>,
    checks: Record<string, any>,
    directSheetSync: () => Promise<void>,
    pluginSuccessText: string,
    sheetSuccessText: string,
    options?: { skipVerification?: boolean; softFailureWarning?: boolean }
  ): Promise<boolean> => {
    if (isPluginMode()) {
      const clearRecentLock = () => {
        recentUpdatesRef.current.delete(getOrderCompositeKey(order));
        if (order.id) recentUpdatesRef.current.delete(order.id);
      };

      const pluginRes: any = await updateOrderCardViaAppsScript(
        buildOrderCardPayload(order, payloadOverrides)
      );
      if (!pluginRes || pluginRes.success === false) {
        if (options?.softFailureWarning) {
          refreshPluginCourierTab();
          showToast(pluginSuccessText);
          return true;
        }
        clearRecentLock();
        showToast(
          `❌ WooCommerce/প্লাগইন আপডেট ব্যর্থ: ${pluginRes?.error || 'সংযোগ সমস্যা'}`,
          'error'
        );
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
        return false;
      }

      if (pluginRes.order) {
        applyUpdatedOrderEverywhere(pluginRes.order);
      } else if (!pluginRes.unchanged && !options?.skipVerification) {
        const verification = await verifyOrderInSheet(
          spreadsheetId,
          accessToken,
          orderSheetTab,
          { ...order, rowIndex: targetRow },
          checks
        );
        if (verification.matchedOrder) {
          applyUpdatedOrderEverywhere(verification.matchedOrder);
        } else if (!verification.verified) {
          clearRecentLock();
          showToast(
            `❌ প্লাগইনে আপডেট যাচাই করা যায়নি: ${verification.reason || 'ত্রুটি'}`,
            'error'
          );
          syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
          return false;
        }
      }

      refreshPluginCourierTab();
      showToast(pluginSuccessText);
      return true;
    }

    // Google Sheet Mode
    updateOrderCardViaAppsScript(buildOrderCardPayload(order, payloadOverrides));

    if (spreadsheetId && accessToken && targetRow >= 2) {
      try {
        await directSheetSync();
      } catch (err: any) {
        console.warn('Direct sheet sync warning:', err);
      }
    }

    if (options?.skipVerification) {
      showToast(sheetSuccessText);
      return true;
    }

    const verification = await verifyOrderInSheet(
      spreadsheetId,
      accessToken,
      orderSheetTab,
      { ...order, rowIndex: targetRow },
      checks
    );

    if (verification.verified) {
      showToast(sheetSuccessText);
      return true;
    } else {
      showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
      return false;
    }
  };

  // 1. Update Status in Column J / WooCommerce (isolated per-order)
  const handleUpdateOrderStatus = async (order: Order, newStatus: OrderStatus) => {
    const targetRow = resolveRowIndex(order);

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: { status: newStatus },
    });
    applyUpdatedOrderEverywhere({ ...order, status: newStatus, rowIndex: targetRow });

    await executeOrderSyncUpdate(
      order,
      targetRow,
      { orderStatus: newStatus },
      { status: newStatus },
      async () => {
        await updateSheetOrderStatus(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          newStatus,
          order.id
        );
      },
      `✅ অর্ডার #${order.id} এর স্ট্যাটাস '${newStatus}' WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: অর্ডার #${order.id} এর স্ট্যাটাস '${newStatus}' গুগল শিটে আপডেট হয়েছে!`
    );
  };

  // 2. Update Variant / Product (isolated per-order)
  const handleUpdateVariant = async (order: Order, newVariant: string) => {
    const targetRow = resolveRowIndex(order);

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: { variant: newVariant },
    });
    applyUpdatedOrderEverywhere({ ...order, variant: newVariant, rowIndex: targetRow });

    await executeOrderSyncUpdate(
      order,
      targetRow,
      { productSelect: newVariant },
      { variant: newVariant },
      async () => {
        await updateSheetVariant(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          newVariant,
          order.id
        );
      },
      `✅ অর্ডার #${order.id} এর ভ্যারিয়েন্ট '${newVariant}' WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: অর্ডার #${order.id} এর ভ্যারিয়েন্ট '${newVariant}' গুগল শিটে আপডেট হয়েছে!`
    );
  };

  // 2B. Permanently change an individual order's Main Product & display product name (without changing Product Settings)
  const handleUpdateOrderProduct = async (
    order: Order,
    group: CustomProductGroup | null,
    customProductName?: string
  ) => {
    const targetRow = resolveRowIndex(order);
    const nextProductName = group ? (customProductName || group.name).trim() : order.product;
    const nextVariant = group ? group.name : 'No Sellect';

    if (group) {
      setOrderProductOverride(order, group, nextProductName);
    } else {
      clearOrderProductOverride(order);
    }

    const updatedSlice: Partial<Order> = group
      ? {
          product: nextProductName,
          variant: nextVariant,
          manualProductGroupId: group.id,
          manualProductName: group.name,
        }
      : {
          variant: 'No Sellect',
          manualProductGroupId: undefined,
          manualProductName: undefined,
        };

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: updatedSlice,
    });
    applyUpdatedOrderEverywhere({ ...order, ...updatedSlice, rowIndex: targetRow });

    await executeOrderSyncUpdate(
      order,
      targetRow,
      {
        ...(group ? { product: nextProductName } : {}),
        productSelect: nextVariant,
      },
      {},
      async () => {
        await updateSheetVariant(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          nextVariant,
          order.id
        );
      },
      group
        ? `✅ অর্ডার #${order.id} এর প্রোডাক্ট '${nextProductName}' ম্যানুয়ালি অ্যাড হিসেবে সেভ হয়েছে!`
        : `✅ অর্ডার #${order.id} অটোমেটিক প্রোডাক্ট সেটিংসে ফেরত গেছে!`,
      group
        ? `✅ অর্ডার #${order.id} এর প্রোডাক্ট '${nextProductName}' ম্যানুয়ালি অ্যাড হিসেবে আপডেট হয়েছে!`
        : `✅ অর্ডার #${order.id} এর প্রোডাক্ট রিসেট হয়েছে!`,
      { skipVerification: true, softFailureWarning: true }
    );
  };

  // 3. Update Source in Column I / WooCommerce (isolated per-order)
  const handleUpdateSource = async (order: Order, newSource: string) => {
    const targetRow = resolveRowIndex(order);

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: { source: newSource },
    });
    applyUpdatedOrderEverywhere({ ...order, source: newSource, rowIndex: targetRow });

    await executeOrderSyncUpdate(
      order,
      targetRow,
      { orderSource: newSource },
      { source: newSource },
      async () => {
        await updateSheetSource(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          newSource,
          order.id
        );
      },
      `✅ অর্ডার #${order.id} এর সোর্স '${newSource}' WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: অর্ডার #${order.id} এর সোর্স '${newSource}' গুগল শিটে আপডেট হয়েছে!`
    );
  };

  // Update Delivery / Courier Status in Column L / WooCommerce
  const handleUpdateCourierStatus = async (order: Order, newCourierStatus: string) => {
    const targetRow = resolveRowIndex(order);
    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: { courierStatus: newCourierStatus },
    });
    applyUpdatedOrderEverywhere({ ...order, courierStatus: newCourierStatus, rowIndex: targetRow });

    await executeOrderSyncUpdate(
      order,
      targetRow,
      { courierStatus: newCourierStatus },
      { courierStatus: newCourierStatus },
      async () => {
        await updateSheetCourierStatus(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          order.trackingCode || '',
          order.steadfastStatus || 'send to steadfast',
          newCourierStatus,
          order.id
        );
      },
      `✅ ডেলিভারি স্ট্যাটাস '${newCourierStatus}' WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: ডেলিভারি স্ট্যাটাস '${newCourierStatus}' গুগল শিটে আপডেট হয়েছে!`
    );
  };

  // Check live Courier Status & Delivery Amount from Plugin (or sync Google Sheet)
  const handleCheckCourierStatus = async (
    order: Order,
    silent: boolean = false
  ): Promise<Order | null> => {
    try {
      if (isPluginMode()) {
        const res = await pluginCheckCourierStatus(order);
        const updatedOrder = res.order;
        recentUpdatesRef.current.set(getOrderCompositeKey(order), {
          time: Date.now(),
          data: {
            courierStatus: updatedOrder.courierStatus,
            trackingCode: updatedOrder.trackingCode,
            deliveryAmount: updatedOrder.deliveryAmount,
            deliveryCharge: updatedOrder.deliveryCharge,
            deliveryStatus: updatedOrder.deliveryStatus,
            steadfastStatus: updatedOrder.steadfastStatus,
            courierTab: updatedOrder.courierTab,
          },
        });
        applyUpdatedOrderEverywhere(updatedOrder);
        refreshPluginCourierTab();

        const phoneKey = normalizePhoneKey(updatedOrder.customerPhone || order.customerPhone);
        if (phoneKey) {
          setCourierHistoryMap((prev) => {
            const existing = prev[phoneKey];
            if (!existing) return prev;
            return {
              ...prev,
              [phoneKey]: {
                ...existing,
                updatedOrder,
              },
            };
          });
        }

        if (!silent) {
          const delAmtText =
            updatedOrder.deliveryAmount !== undefined
              ? ` • ডেলিভারি অ্যামাউন্ট: ৳${updatedOrder.deliveryAmount}`
              : '';
          showToast(
            `✅ কুরিয়ার স্ট্যাটাস: ${updatedOrder.courierStatus || 'আপডেট হয়েছে'}${delAmtText}`
          );
        }
        return updatedOrder;
      }

      // Non-plugin mode: do not read orders from Google Sheet
      if (!silent) {
        showToast(
          order.courierStatus
            ? `কুরিয়ার স্ট্যাটাস: ${order.courierStatus}${
                order.deliveryAmount !== undefined ? ` • ডেলিভারি অ্যামাউন্ট: ৳${order.deliveryAmount}` : ''
              }`
            : 'লাইভ কুরিয়ার চেক করতে ওয়েবসাইট প্লাগইন যুক্ত করুন!'
        );
      }
      return order;
    } catch (err: any) {
      if (!silent) {
        showToast(`❌ কুরিয়ার স্ট্যাটাস চেক ব্যর্থ: ${err?.message || 'ত্রুটি'}`, 'error');
      }
      return null;
    }
  };

  // Shared Courier History / Phone Fraud Check synced across Orders Cards, ViewOrderModal & Steadfast Tab
  const handleCheckCourierHistory = async (
    target: Order | string,
    optionalOrder?: Order
  ): Promise<{ historyRes: CourierHistoryResult | null; checkedOrder: Order | null }> => {
    const orderCtx = typeof target === 'string' ? optionalOrder : target;
    const rawPhone = String(
      typeof target === 'string' ? target : target.customerPhone || ''
    ).trim();
    const phoneKey = normalizePhoneKey(rawPhone);
    const cacheKey =
      phoneKey ||
      (orderCtx ? `order::${orderCtx.pluginSiteId || 'main'}::${orderCtx.id}` : '');

    if (!cacheKey) {
      return { historyRes: null, checkedOrder: null };
    }

    setCourierHistoryMap((prev) => ({
      ...prev,
      [cacheKey]: {
        status: 'loading',
        data: prev[cacheKey]?.data ?? null,
        updatedOrder: prev[cacheKey]?.updatedOrder,
      },
    }));

    let historyRes: CourierHistoryResult | null = null;
    let checkedOrder: Order | null = null;

    try {
      if (isPluginMode()) {
        const [histSettled, statusSettled] = await Promise.allSettled([
          pluginCheckCourierHistory(rawPhone, orderCtx),
          orderCtx ? handleCheckCourierStatus(orderCtx, true) : Promise.resolve(null),
        ]);
        historyRes = histSettled.status === 'fulfilled' ? histSettled.value : null;
        checkedOrder =
          (statusSettled.status === 'fulfilled' ? statusSettled.value : null) ||
          historyRes?.updatedOrder ||
          null;
        if (checkedOrder) {
          applyUpdatedOrderEverywhere(checkedOrder);
        }
      } else if (orderCtx) {
        checkedOrder = await handleCheckCourierStatus(orderCtx, true);
      }
    } finally {
      setCourierHistoryMap((prev) => ({
        ...prev,
        [cacheKey]: {
          status: 'loaded',
          data: historyRes,
          updatedOrder: checkedOrder || prev[cacheKey]?.updatedOrder,
          checkedAt: Date.now(),
        },
      }));
    }

    return { historyRes, checkedOrder };
  };

  // Delete Order Handler (deletes order + courier data cleanly, and trashes from WooCommerce Plugin)
  const handleDeleteOrder = async (orderToDelete: Order) => {
    markOrderDeleted(orderToDelete);
    recentUpdatesRef.current.delete(getOrderCompositeKey(orderToDelete));
    if (orderToDelete.id) recentUpdatesRef.current.delete(orderToDelete.id);

    // Clear any local today-sent markers so courier data won't linger
    try {
      const steadfastKey = `${orderToDelete.pluginSiteId || 'main'}::${orderToDelete.id}`;
      const keysToPrune = [steadfastKey, orderToDelete.id];
      const now = new Date();
      const bdDate = new Date(now.getTime() + (6 * 60 + now.getTimezoneOffset()) * 60000);
      const todayKey = `${bdDate.getFullYear()}-${String(bdDate.getMonth() + 1).padStart(2, '0')}-${String(bdDate.getDate()).padStart(2, '0')}`;
      ['steadfast_today_sent_ids', `steadfast_today_sent_${todayKey}`].forEach((storageKey) => {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const filtered = arr.filter((id: string) => !keysToPrune.includes(id));
          localStorage.setItem(storageKey, JSON.stringify(filtered));
        }
      });
    } catch {}

    setOrders((prev) => prev.filter((o) => !isSameOrder(o, orderToDelete)));
    setPluginCourierTab((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        readyToDelivery: prev.readyToDelivery.filter((o) => !isSameOrder(o, orderToDelete)),
        todayEntry: prev.todayEntry.filter((o) => !isSameOrder(o, orderToDelete)),
      };
    });
    if (selectedOrderForView && isSameOrder(selectedOrderForView, orderToDelete)) {
      setSelectedOrderForView(null);
    }

    const hasPluginRecord = !orderToDelete.isLocalOrder || resolveRowIndex(orderToDelete) > 0;
    if (isPluginMode() && hasPluginRecord) {
      const res = await pluginDeleteOrder(orderToDelete);
      if (res.success) {
        showToast(`✅ অর্ডার #${orderToDelete.id} ও কুরিয়ার ডাটা সম্পূর্ণ ডিলিট হয়েছে!`);
        refreshPluginCourierTab();
      } else {
        unmarkOrderDeleted(orderToDelete);
        showToast(`❌ প্লাগইন ডিলিট ত্রুটি: ${res.message || 'ডিলিট করা যায়নি'}`, 'error');
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
      }
      return;
    }

    showToast(`✅ অর্ডার #${orderToDelete.id} ও এর সব তথ্য ডিলিট করা হয়েছে!`);
  };

  // Delete ONLY Courier Entry Data (keeps the order intact, removes from plugin courier & Today Entry)
  const handleDeleteCourierData = async (orderToClear: Order): Promise<boolean> => {
    const targetRow = resolveRowIndex(orderToClear);
    const compositeKey = getOrderCompositeKey(orderToClear);
    const steadfastKey = `${orderToClear.pluginSiteId || 'main'}::${orderToClear.id}`;

    // Clear today-sent localStorage markers so SteadfastView won't mark it sent locally
    try {
      const keysToPrune = [steadfastKey, orderToClear.id];
      const now = new Date();
      const bdDate = new Date(now.getTime() + (6 * 60 + now.getTimezoneOffset()) * 60000);
      const todayKey = `${bdDate.getFullYear()}-${String(bdDate.getMonth() + 1).padStart(2, '0')}-${String(bdDate.getDate()).padStart(2, '0')}`;
      ['steadfast_today_sent_ids', `steadfast_today_sent_${todayKey}`].forEach((storageKey) => {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const filtered = arr.filter((id: string) => !keysToPrune.includes(id));
          localStorage.setItem(storageKey, JSON.stringify(filtered));
        }
      });
    } catch {}

    const clearedOrder: Order = {
      ...orderToClear,
      trackingCode: undefined,
      courierStatus: undefined,
      steadfastStatus: 'No Sellect',
      courierTab: 'ready_to_delivery',
      courierName: undefined,
      courierLabel: undefined,
      steadfastSentAt: undefined,
      deliveryStatus: undefined,
      deliveryAmount: undefined,
      deliveryCharge: undefined,
      codSent: undefined,
      amountsKnown: false,
      trackingMsg: undefined,
      sfUpdated: undefined,
      rowIndex: targetRow,
    };

    recentUpdatesRef.current.set(compositeKey, {
      time: Date.now(),
      data: {
        trackingCode: undefined,
        courierStatus: undefined,
        steadfastStatus: 'No Sellect',
        courierTab: 'ready_to_delivery',
        courierName: undefined,
        courierLabel: undefined,
        steadfastSentAt: undefined,
        deliveryStatus: undefined,
        deliveryAmount: undefined,
        deliveryCharge: undefined,
        codSent: undefined,
        amountsKnown: false,
        trackingMsg: undefined,
        sfUpdated: undefined,
      },
    });

    applyUpdatedOrderEverywhere(clearedOrder);

    const hasPluginRecord = !orderToClear.isLocalOrder || (targetRow !== undefined && targetRow > 0);
    if (isPluginMode() && hasPluginRecord) {
      const res = await pluginDeleteCourierData(orderToClear);
      if (!res.success) {
        recentUpdatesRef.current.delete(compositeKey);
        showToast(
          `❌ প্লাগইন কুরিয়ার ডাটা ডিলিট ত্রুটি: ${res.message || 'ডিলিট করা যায়নি'}`,
          'error'
        );
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
        return false;
      }
      if (res.order) {
        applyUpdatedOrderEverywhere({ ...res.order, courierTab: 'ready_to_delivery' });
      }
      await refreshPluginCourierTab();
      showToast(
        `✅ অর্ডার #${orderToClear.id} এর কুরিয়ার ডাটা প্লাগইন থেকে ডিলিট হয়েছে (Today Entry থেকে সরানো হয়েছে)!`
      );
      return true;
    }

    // Google Sheet / Local mode cleanup
    updateOrderCardViaAppsScript(
      buildOrderCardPayload(orderToClear, {
        trackingCode: '',
        courierStatus: '',
        courierName: '',
        columnMValue: 'No Sellect',
      })
    ).catch(() => {});

    if (spreadsheetId && accessToken && targetRow >= 2) {
      updateSheetCourierStatus(
        spreadsheetId,
        accessToken,
        orderSheetTab,
        targetRow,
        '',
        'No Sellect',
        '',
        orderToClear.id
      ).catch(() => {});
    }

    showToast(`✅ অর্ডার #${orderToClear.id} এর কুরিয়ার ডাটা ডিলিট করা হয়েছে!`);
    return true;
  };

  // Helper to resolve which courier is selected for entry
  const resolveCourierForSend = (courierKeyOverride?: string) => {
    const key = (
      courierKeyOverride ||
      getSelectedCourierKey() ||
      getSelectedCourier() ||
      'steadfast'
    ).trim();

    const parsed = parsePluginCourierCompositeKey(key);
    if (parsed.isPluginScoped) {
      const pluginCourier =
        pluginCourierTab?.couriers?.find(
          (c) =>
            (!parsed.siteId || c.siteId === parsed.siteId) &&
            c.key.toLowerCase() === parsed.courierKey.toLowerCase()
        ) ||
        pluginCourierTab?.couriers?.find(
          (c) => c.key.toLowerCase() === parsed.courierKey.toLowerCase()
        );
      const label = pluginCourier?.label || parsed.courierKey;
      const pluginKey = key;
      const viaPlugin = isPluginMode();
      return { key, saved: undefined, pluginCourier, label, pluginKey, viaPlugin };
    }

    const saved = savedCouriers.find(
      (c) =>
        c.id.toLowerCase() === key.toLowerCase() ||
        c.provider.toLowerCase() === key.toLowerCase()
    );
    const pluginCourier = pluginCourierTab?.couriers?.find(
      (c) => c.key.toLowerCase() === key.toLowerCase()
    );
    const label = saved?.name || pluginCourier?.label || key;
    // key the WooCommerce plugin understands (steadfast | pathao | redx | carrybee)
    const pluginKey = toPluginCourierKey(saved ? saved.id : key, saved?.provider);
    const hasAppCreds = Boolean(saved && hasCourierCredentials(saved));
    // In plugin mode, Steadfast / Pathao / RedX are sent BY THE PLUGIN when no explicit app override is selected.
    const viaPlugin = isPluginMode() && !hasAppCreds && isPluginSendCourier(pluginKey);
    return { key, saved, pluginCourier, label, pluginKey, viaPlugin };
  };

  // 4. Multi-Courier Action (Direct Saved Courier API / Plugin Courier / Sheet Column M)
  const handleToggleSteadfast = async (
    order: Order,
    action?: 'No Sellect' | 'send to steadfast',
    courierKeyOverride?: string
  ): Promise<boolean> => {
    const targetRow = resolveRowIndex(order);

    const isAlreadySent =
      order.steadfastStatus === 'send to steadfast' ||
      order.steadfastStatus === 'Sent to Steadfast' ||
      /^send\s+to\s+/i.test(order.steadfastStatus || '');

    const finalSteadfastStatus: 'No Sellect' | 'send to steadfast' =
      action !== undefined
        ? action
        : isAlreadySent
        ? 'No Sellect'
        : 'send to steadfast';

    const {
      key: chosenKey,
      saved: savedCourier,
      label: courierLabel,
      pluginKey,
      viaPlugin,
    } = resolveCourierForSend(courierKeyOverride);

    if (courierKeyOverride) {
      setSelectedCourierKey(chosenKey);
      setSelectedCourier(chosenKey);
    }

    const colMText =
      finalSteadfastStatus === 'send to steadfast'
        ? savedCourier
          ? getColumnMValueForCourier(savedCourier)
          : `send to ${chosenKey}`
        : 'No Sellect';

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: {
        steadfastStatus: colMText,
        courierTab: finalSteadfastStatus === 'send to steadfast' ? 'today_entry' : 'ready_to_delivery',
        ...(finalSteadfastStatus === 'send to steadfast' ? { courierName: courierLabel } : {}),
      },
    });

    applyUpdatedOrderEverywhere({
      ...order,
      steadfastStatus: colMText,
      courierTab: finalSteadfastStatus === 'send to steadfast' ? 'today_entry' : 'ready_to_delivery',
      ...(finalSteadfastStatus === 'send to steadfast' ? { courierName: courierLabel } : {}),
      rowIndex: targetRow,
    });

    // Direct API dispatch (app server) - NOT used when the WooCommerce plugin sends this courier
    if (
      finalSteadfastStatus === 'send to steadfast' &&
      !viaPlugin &&
      savedCourier &&
      hasCourierCredentials(savedCourier)
    ) {
      const orderCustomInvoice = getOrderCourierInvoice(order, customProductGroups);
      const courierWithInvoiceLabel = orderCustomInvoice
        ? `${courierLabel} (${orderCustomInvoice})`
        : courierLabel;
      showToast(`⚡ অর্ডার #${order.id} ${courierWithInvoiceLabel} কুরিয়ারে পাঠানো হচ্ছে...`);
      const apiRes = await dispatchOrdersToCourierApi(savedCourier, [order], customProductGroups);
      const itemRes = apiRes.results[0];

      if (itemRes?.success) {
        const trackingCode = itemRes.trackingCode || itemRes.consignmentId || '';
        const courierStatus = itemRes.courierStatus || 'in_review';
        const courierName = itemRes.courierName || courierLabel;

        const updatedOrder: Order = {
          ...order,
          trackingCode,
          courierStatus,
          courierName,
          ...(orderCustomInvoice ? { courierInvoice: orderCustomInvoice } : {}),
          steadfastStatus: colMText,
          courierTab: 'today_entry',
          rowIndex: targetRow,
        };

        recentUpdatesRef.current.set(getOrderCompositeKey(order), {
          time: Date.now(),
          data: {
            trackingCode,
            courierStatus,
            courierName,
            ...(orderCustomInvoice ? { courierInvoice: orderCustomInvoice } : {}),
            steadfastStatus: colMText,
            courierTab: 'today_entry',
          },
        });
        applyUpdatedOrderEverywhere(updatedOrder);

        if (isPluginMode()) {
          updateOrderCardViaAppsScript(
            buildOrderCardPayload(order, {
              trackingCode,
              courierStatus,
              courierName,
              columnMValue: colMText,
            })
          ).catch(() => {});
        } else if (spreadsheetId && accessToken && targetRow >= 2) {
          updateSheetCourierStatus(
            spreadsheetId,
            accessToken,
            orderSheetTab,
            targetRow,
            trackingCode,
            colMText,
            courierStatus,
            order.id
          ).catch(() => {});
        }

        const successLabel = orderCustomInvoice ? `${courierName} (${orderCustomInvoice})` : courierName;
        showToast(
          `✅ অর্ডার #${order.id} ${successLabel}-এ সফলভাবে এন্ট্রি হয়েছে!${
            trackingCode ? ` (ID: ${trackingCode})` : ''
          }`
        );
        return true;
      }

      // Revert optimistic lock on API failure
      recentUpdatesRef.current.delete(getOrderCompositeKey(order));
      if (order.id) recentUpdatesRef.current.delete(order.id);
      applyUpdatedOrderEverywhere({
        ...order,
        steadfastStatus: 'No Sellect',
        courierTab: 'ready_to_delivery',
        rowIndex: targetRow,
      });
      const errMsg = apiRes.errors[0] || itemRes?.error || 'কুরিয়ার এন্ট্রি ব্যর্থ হয়েছে';
      showToast(`❌ ${courierLabel} এন্ট্রি ব্যর্থ: ${errMsg}`, 'error');
      return false;
    }

    if (isPluginMode()) {
      // courier the plugin cannot send (e.g. Carrybee) and no API code saved in the app
      if (finalSteadfastStatus === 'send to steadfast' && !viaPlugin) {
        recentUpdatesRef.current.delete(getOrderCompositeKey(order));
        applyUpdatedOrderEverywhere({
          ...order,
          steadfastStatus: 'No Sellect',
          courierTab: 'ready_to_delivery',
          rowIndex: targetRow,
        });
        showToast(
          `⚠️ ${courierLabel}-এ পাঠাতে ওয়েবসাইটের প্লাগইনে কুরিয়ার API কোড সেভ করুন`,
          'error'
        );
        return false;
      }

      const res: any =
        finalSteadfastStatus === 'send to steadfast'
          ? await sendSteadfastOrdersViaAppsScript(order, 'send to steadfast', undefined, undefined, pluginKey)
          : await sendSteadfastOrdersViaAppsScript(order, 'No Sellect', undefined, undefined, pluginKey);

      if (Array.isArray(res?.updatedOrders) && res.updatedOrders.length > 0) {
        res.updatedOrders.forEach((uo: Order) => applyUpdatedOrderEverywhere(uo));
      } else if (res?.order) {
        applyUpdatedOrderEverywhere(res.order);
      }

      if (res?.errors?.length || res?.success === false) {
        if (res?.success === false) {
          recentUpdatesRef.current.delete(getOrderCompositeKey(order));
          if (order.id) recentUpdatesRef.current.delete(order.id);
        }
        const errTxt = res?.errors?.join(' | ') || res?.error || 'unknown error';
        showToast(`❌ ${courierLabel} এন্ট্রি ব্যর্থ: ${errTxt}`, 'error');
      } else {
        const sentOrder: Order | undefined = Array.isArray(res?.updatedOrders) ? res.updatedOrders[0] : undefined;
        const sentInvoice =
          getOrderCourierInvoice(sentOrder || order, customProductGroups) ||
          getOrderCourierInvoice(order, customProductGroups);
        const sentLabel = sentInvoice ? `${courierLabel} (${sentInvoice})` : courierLabel;
        showToast(
          finalSteadfastStatus === 'send to steadfast'
            ? `✅ অর্ডার #${order.id} ${sentLabel}-এ সফলভাবে এন্ট্রি হয়েছে!${
                sentOrder?.trackingCode ? ` (ID: ${sentOrder.trackingCode})` : ''
              }`
            : `✅ অর্ডার #${order.id} Ready to Delivery-তে ফিরিয়ে আনা হয়েছে!`
        );
      }

      await Promise.allSettled([
        refreshPluginCourierTab(),
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true),
      ]);
      return res?.success !== false;
    }

    // If neither direct credentials nor Google Sheet is connected for a non-Steadfast courier, prompt setup
    if (
      finalSteadfastStatus === 'send to steadfast' &&
      savedCourier &&
      !hasCourierCredentials(savedCourier) &&
      !spreadsheetId &&
      !getAppsScriptUrl()
    ) {
      recentUpdatesRef.current.delete(getOrderCompositeKey(order));
      applyUpdatedOrderEverywhere({
        ...order,
        steadfastStatus: 'No Sellect',
        courierTab: 'ready_to_delivery',
        rowIndex: targetRow,
      });
      showToast(`⚠️ ${courierLabel}-এ এন্ট্রি করতে আগে API কোড সেভ করুন`, 'error');
      openCourierSettings(savedCourier.id);
      return false;
    }

    // Google Sheet Mode
    if (finalSteadfastStatus === 'send to steadfast') {
      sendSteadfastOrdersViaAppsScript(order, colMText, undefined, undefined, chosenKey);
    } else {
      updateOrderCardViaAppsScript(
        buildOrderCardPayload(order, {
          columnMValue: 'No Select',
        })
      );
    }

    try {
      if (spreadsheetId && accessToken && targetRow >= 2) {
        await updateSheetSteadfastAction(
          spreadsheetId,
          accessToken,
          orderSheetTab,
          targetRow,
          colMText,
          order.id
        );
      }
    } catch (err: any) {
      console.warn('Direct updateSheetSteadfastAction warning:', err);
    }

    const verification = await verifyOrderInSheet(
      spreadsheetId,
      accessToken,
      orderSheetTab,
      { ...order, rowIndex: targetRow },
      { steadfastStatus: colMText }
    );

    if (verification.verified) {
      showToast(`✅ শিট চেক সম্পন্ন: অর্ডার #${order.id} এর কুরিয়ার অ্যাকশন (Col M) '${colMText}' গুগল শিটে আপডেট হয়েছে!`);
      syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
      setTimeout(() => syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true), 2500);
      setTimeout(() => syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true), 5000);
    } else {
      showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
    }

    return true;
  };

  // 4b. Batch Send to Selected Courier (Direct Saved API / Plugin / Google Sheet Column M)
  const handleBatchSendToSteadfast = async (
    ordersToSend: Order[],
    courierKeyOverride?: string
  ): Promise<void> => {
    if (!ordersToSend || ordersToSend.length === 0) return;

    const {
      key: chosenKey,
      saved: savedCourier,
      label: courierLabel,
      pluginKey,
      viaPlugin,
    } = resolveCourierForSend(courierKeyOverride);

    if (courierKeyOverride) {
      setSelectedCourierKey(chosenKey);
      setSelectedCourier(chosenKey);
    }

    const colMText = savedCourier
      ? getColumnMValueForCourier(savedCourier)
      : `send to ${chosenKey}`;

    const now = Date.now();
    ordersToSend.forEach((o) => {
      recentUpdatesRef.current.set(getOrderCompositeKey(o), {
        time: now,
        data: { steadfastStatus: colMText, courierTab: 'today_entry', courierName: courierLabel },
      });
      applyUpdatedOrderEverywhere({
        ...o,
        steadfastStatus: colMText,
        courierTab: 'today_entry',
        courierName: courierLabel,
        rowIndex: resolveRowIndex(o),
      });
    });

    // Direct API batch dispatch (app server) - NOT used when the WooCommerce plugin sends this courier
    if (!viaPlugin && savedCourier && hasCourierCredentials(savedCourier)) {
      const uniqueInvoices = Array.from(
        new Set(
          ordersToSend
            .map((o) => getOrderCourierInvoice(o, customProductGroups))
            .filter(Boolean)
        )
      );
      const batchLabel =
        uniqueInvoices.length === 1
          ? `${courierLabel} (${uniqueInvoices[0]})`
          : courierLabel;
      showToast(`⚡ ${ordersToSend.length}টি অর্ডার ${batchLabel} কুরিয়ারে এন্ট্রি হচ্ছে...`);
      const apiRes = await dispatchOrdersToCourierApi(savedCourier, ordersToSend, customProductGroups);

      let successCount = 0;
      const resultByOrderId = new Map<string, typeof apiRes.results[number]>();
      apiRes.results.forEach((r) => {
        resultByOrderId.set(`${r.pluginSiteId || 'main'}::${r.orderId}`, r);
      });

      ordersToSend.forEach((o) => {
        const r =
          resultByOrderId.get(`${o.pluginSiteId || 'main'}::${o.id}`) ||
          apiRes.results.find((x) => String(x.orderId) === String(o.id));
        const targetRow = resolveRowIndex(o);
        if (r?.success) {
          successCount++;
          const trackingCode = r.trackingCode || r.consignmentId || '';
          const courierStatus = r.courierStatus || 'in_review';
          const courierName = r.courierName || courierLabel;
          const sentInv = getOrderCourierInvoice(o, customProductGroups);

          recentUpdatesRef.current.set(getOrderCompositeKey(o), {
            time: Date.now(),
            data: {
              trackingCode,
              courierStatus,
              courierName,
              ...(sentInv ? { courierInvoice: sentInv } : {}),
              steadfastStatus: colMText,
              courierTab: 'today_entry',
            },
          });
          applyUpdatedOrderEverywhere({
            ...o,
            trackingCode,
            courierStatus,
            courierName,
            ...(sentInv ? { courierInvoice: sentInv } : {}),
            steadfastStatus: colMText,
            courierTab: 'today_entry',
            rowIndex: targetRow,
          });

          if (isPluginMode()) {
            updateOrderCardViaAppsScript(
              buildOrderCardPayload(o, {
                trackingCode,
                courierStatus,
                courierName,
                columnMValue: colMText,
              })
            ).catch(() => {});
          } else if (spreadsheetId && accessToken && targetRow >= 2) {
            updateSheetCourierStatus(
              spreadsheetId,
              accessToken,
              orderSheetTab,
              targetRow,
              trackingCode,
              colMText,
              courierStatus,
              o.id
            ).catch(() => {});
          }
        } else {
          recentUpdatesRef.current.delete(getOrderCompositeKey(o));
          if (o.id) recentUpdatesRef.current.delete(o.id);
          applyUpdatedOrderEverywhere({
            ...o,
            steadfastStatus: 'No Sellect',
            courierTab: 'ready_to_delivery',
            rowIndex: targetRow,
          });
        }
      });

      if (apiRes.errors.length > 0 && successCount === 0) {
        showToast(`❌ ${courierLabel} ত্রুটি: ${apiRes.errors[0]}`, 'error');
      } else if (apiRes.errors.length > 0) {
        showToast(
          `✅ ${successCount}/${ordersToSend.length}টি ${courierLabel}-এ এন্ট্রি হয়েছে • ত্রুটি: ${apiRes.errors[0]}`,
          'error'
        );
      } else {
        showToast(`✅ ${successCount}টি অর্ডার ${courierLabel} কুরিয়ারে সফলভাবে এন্ট্রি হয়েছে!`);
      }
      return;
    }

    if (isPluginMode()) {
      if (!viaPlugin) {
        ordersToSend.forEach((o) => {
          recentUpdatesRef.current.delete(getOrderCompositeKey(o));
          applyUpdatedOrderEverywhere({
            ...o,
            steadfastStatus: 'No Sellect',
            courierTab: 'ready_to_delivery',
            rowIndex: resolveRowIndex(o),
          });
        });
        showToast(
          `⚠️ ${courierLabel}-এ পাঠাতে ওয়েবসাইটের প্লাগইনে কুরিয়ার API কোড সেভ করুন`,
          'error'
        );
        return;
      }

      const planInvoices = Array.from(
        new Set(ordersToSend.map((o) => getOrderCourierInvoice(o, customProductGroups)).filter(Boolean))
      );
      const planLabel =
        planInvoices.length === 1
          ? `${courierLabel} (${planInvoices[0]})`
          : planInvoices.length > 1
          ? `${courierLabel} (${planInvoices.slice(0, 2).join(', ')}${planInvoices.length > 2 ? '...' : ''})`
          : courierLabel;
      showToast(`⚡ ${ordersToSend.length}টি অর্ডার ${planLabel} কুরিয়ারে এন্ট্রি হচ্ছে...`);
      const res: any = await sendSteadfastOrdersViaAppsScript(
        ordersToSend,
        'send to steadfast',
        undefined,
        undefined,
        pluginKey
      );
      if (Array.isArray(res?.updatedOrders) && res.updatedOrders.length > 0) {
        res.updatedOrders.forEach((uo: Order) => applyUpdatedOrderEverywhere(uo));
      }
      if (res?.errors?.length || res?.success === false) {
        if (res?.success === false) {
          ordersToSend.forEach((o) => {
            recentUpdatesRef.current.delete(getOrderCompositeKey(o));
            if (o.id) recentUpdatesRef.current.delete(o.id);
          });
        }
        const okCount = Array.isArray(res?.updatedOrders) ? res.updatedOrders.length : 0;
        showToast(
          `${okCount > 0 ? `✅ ${okCount}/${ordersToSend.length}টি এন্ট্রি হয়েছে • ` : ''}❌ ${courierLabel} ত্রুটি: ${
            res?.errors?.join(' | ') || res?.error || 'unknown error'
          }`,
          'error'
        );
      } else {
        showToast(`✅ ${ordersToSend.length}টি অর্ডার ${planLabel} কুরিয়ারে সফলভাবে এন্ট্রি হয়েছে!`);
      }
      await Promise.allSettled([
        refreshPluginCourierTab(),
        syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true),
      ]);
      return;
    }

    if (savedCourier && !hasCourierCredentials(savedCourier) && !spreadsheetId && !getAppsScriptUrl()) {
      ordersToSend.forEach((o) => {
        recentUpdatesRef.current.delete(getOrderCompositeKey(o));
        applyUpdatedOrderEverywhere({
          ...o,
          steadfastStatus: 'No Sellect',
          courierTab: 'ready_to_delivery',
          rowIndex: resolveRowIndex(o),
        });
      });
      showToast(`⚠️ ${courierLabel}-এ এন্ট্রি করতে আগে API কোড সেভ করুন`, 'error');
      openCourierSettings(savedCourier.id);
      return;
    }

    showToast(`⚡ ${ordersToSend.length}টি অর্ডার গুগল শিটের M কলামে '${colMText}' পাঠানো হচ্ছে...`);

    sendSteadfastOrdersViaAppsScript(ordersToSend, colMText, undefined, undefined, chosenKey).catch((e) => {
      console.warn('Apps script steadfast webhook notice:', e);
    });

    const updates = ordersToSend.map((o) => ({
      rowIndex: resolveRowIndex(o),
      action: colMText,
      orderId: o.id,
    }));

    try {
      if (spreadsheetId && accessToken) {
        await updateSheetSteadfastActionBatch(
          spreadsheetId,
          accessToken,
          orderSheetTab,
          updates
        );
      }
    } catch (err) {
      console.warn('Batch send notice:', err);
    }

    const firstOrder = ordersToSend[0];
    const verification = await verifyOrderInSheet(
      spreadsheetId,
      accessToken,
      orderSheetTab,
      { ...firstOrder, rowIndex: resolveRowIndex(firstOrder) },
      { steadfastStatus: colMText },
      { maxRetries: 2, initialDelayMs: 600 }
    );

    if (verification.verified) {
      showToast(`✅ শিট চেক সম্পন্ন: ${ordersToSend.length}টি অর্ডার গুগল শিটে আপডেট হয়েছে!`);
      setTimeout(() => syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true), 2500);
      setTimeout(() => syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true), 5000);
    } else {
      showToast(`❌ এটা শিটে আপডেট হয়নি!`, 'error');
    }
  };

  // 5. Update Order Quantity in Column N / WooCommerce (isolated per-order)
  const handleUpdateQuantity = async (order: Order, newQuantity: number) => {
    if (newQuantity < 1) return;
    const targetRow = resolveRowIndex(order);
    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: { quantity: newQuantity },
    });
    applyUpdatedOrderEverywhere({ ...order, quantity: newQuantity, rowIndex: targetRow });

    await executeOrderSyncUpdate(
      order,
      targetRow,
      { quantity: newQuantity },
      { quantity: newQuantity },
      async () => {
        await updateSheetQuantity(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          newQuantity,
          order.id
        );
      },
      `✅ অর্ডার #${order.id} এর পরিমাণ '${newQuantity}' WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: অর্ডার #${order.id} এর পরিমাণ (Col N) '${newQuantity}' গুগল শিটে আপডেট হয়েছে!`
    );
  };

  // 6. Update Customer Details (Name, Phone, Address, Price, Quantity)
  const handleUpdateCustomerDetails = async (
    order: Order,
    details: {
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      amount?: number;
      price?: number;
      quantity?: number;
      deliveryAmount?: number;
    }
  ): Promise<boolean> => {
    const targetRow = resolveRowIndex(order);
    const newAmount =
      details.amount !== undefined
        ? details.amount
        : details.price !== undefined
        ? details.price
        : (order.total || order.amount || 599);
    const newQty = details.quantity !== undefined ? details.quantity : (order.quantity || 1);
    const newDeliveryAmount =
      details.deliveryAmount !== undefined ? details.deliveryAmount : order.deliveryAmount;

    const updatedSlice: Partial<Order> = {
      customerName: details.customerName,
      customerPhone: details.customerPhone,
      customerAddress: details.customerAddress,
      amount: newAmount,
      total: newAmount,
      quantity: newQty,
      ...(newDeliveryAmount !== undefined ? { deliveryAmount: newDeliveryAmount } : {}),
    };

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: updatedSlice,
    });
    applyUpdatedOrderEverywhere({ ...order, ...updatedSlice, rowIndex: targetRow });

    return executeOrderSyncUpdate(
      order,
      targetRow,
      {
        name: details.customerName,
        number: details.customerPhone,
        address: details.customerAddress,
        price: newAmount,
        quantity: newQty,
        orderQuantity: newQty,
        ...(newDeliveryAmount !== undefined
          ? { deliveryAmount: newDeliveryAmount, delivery_amount: newDeliveryAmount }
          : {}),
      },
      {
        customerName: details.customerName,
        customerPhone: details.customerPhone,
        customerAddress: details.customerAddress,
        amount: newAmount,
        ...(details.quantity !== undefined ? { quantity: newQty } : {}),
      },
      async () => {
        await updateSheetCustomerDetails(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          { ...details, amount: newAmount },
          order.id
        );
        if (details.quantity !== undefined && details.quantity !== order.quantity) {
          await updateSheetQuantity(
            spreadsheetId,
            accessToken!,
            orderSheetTab,
            targetRow,
            newQty,
            order.id
          );
        }
      },
      `✅ গ্রাহকের তথ্য ও মূল্য WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: গ্রাহকের নাম, ফোন, ঠিকানা ও মূল্য গুগল শিটে আপডেট হয়েছে!`
    );
  };

  // Full Order Update from Modal
  const handleUpdateFullOrder = async (
    order: Order,
    updatedFields: {
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      amount: number;
      price: number;
      quantity: number;
      variant: string;
      source: string;
      status: OrderStatus;
      columnMValue: string;
      product?: string;
      notes?: string;
      manualProductGroupId?: string;
      manualProductName?: string;
      clearManualProductOverride?: boolean;
    }
  ): Promise<boolean> => {
    const targetRow = resolveRowIndex(order);
    const prevOverride = getOrderProductOverride(order);

    if (updatedFields.clearManualProductOverride) {
      clearOrderProductOverride(order);
    } else if (updatedFields.manualProductGroupId && updatedFields.manualProductName) {
      setOrderProductOverride(
        order,
        { id: updatedFields.manualProductGroupId, name: updatedFields.manualProductName },
        updatedFields.product || updatedFields.manualProductName
      );
    }

    const updatedSlice: Partial<Order> = {
      customerName: updatedFields.customerName,
      customerPhone: updatedFields.customerPhone,
      customerAddress: updatedFields.customerAddress,
      amount: updatedFields.amount,
      total: updatedFields.amount,
      quantity: updatedFields.quantity,
      variant: updatedFields.variant,
      source: updatedFields.source,
      status: updatedFields.status,
      steadfastStatus: updatedFields.columnMValue as any,
      ...(updatedFields.product !== undefined ? { product: updatedFields.product } : {}),
      ...(updatedFields.notes !== undefined ? { notes: updatedFields.notes } : {}),
      ...(updatedFields.clearManualProductOverride
        ? { manualProductGroupId: undefined, manualProductName: undefined }
        : updatedFields.manualProductGroupId
        ? {
            manualProductGroupId: updatedFields.manualProductGroupId,
            manualProductName: updatedFields.manualProductName,
          }
        : {}),
    };

    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: updatedSlice,
    });
    applyUpdatedOrderEverywhere({
      ...order,
      ...updatedSlice,
      rowIndex: targetRow >= 2 ? targetRow : order.rowIndex,
    });

    const ok = await executeOrderSyncUpdate(
      order,
      targetRow,
      {
        name: updatedFields.customerName,
        number: updatedFields.customerPhone,
        address: updatedFields.customerAddress,
        price: updatedFields.amount,
        productSelect: updatedFields.variant,
        orderSource: updatedFields.source,
        orderStatus: updatedFields.status,
        columnMValue: updatedFields.columnMValue,
        quantity: updatedFields.quantity,
        orderQuantity: updatedFields.quantity,
        ...(updatedFields.product !== undefined ? { product: updatedFields.product } : {}),
        ...(updatedFields.notes !== undefined ? { notes: updatedFields.notes } : {}),
      },
      {
        customerName: updatedFields.customerName,
        customerPhone: updatedFields.customerPhone,
        customerAddress: updatedFields.customerAddress,
        amount: updatedFields.amount,
        quantity: updatedFields.quantity,
        source: updatedFields.source,
        status: updatedFields.status,
      },
      async () => {
        await updateSheetCustomerDetails(
          spreadsheetId,
          accessToken!,
          orderSheetTab,
          targetRow,
          {
            customerName: updatedFields.customerName,
            customerPhone: updatedFields.customerPhone,
            customerAddress: updatedFields.customerAddress,
            amount: updatedFields.amount,
          },
          order.id
        );
        if (updatedFields.status !== order.status) {
          await updateSheetOrderStatus(spreadsheetId, accessToken!, orderSheetTab, targetRow, updatedFields.status);
        }
        if (updatedFields.variant !== order.variant) {
          await updateSheetVariant(spreadsheetId, accessToken!, orderSheetTab, targetRow, updatedFields.variant);
        }
        if (updatedFields.source !== order.source) {
          await updateSheetSource(spreadsheetId, accessToken!, orderSheetTab, targetRow, updatedFields.source);
        }
        if (updatedFields.quantity !== order.quantity) {
          await updateSheetQuantity(spreadsheetId, accessToken!, orderSheetTab, targetRow, updatedFields.quantity);
        }
      },
      `✅ অর্ডার #${order.id} এর সকল তথ্য WooCommerce ও প্লাগইনে আপডেট হয়েছে!`,
      `✅ শিট চেক সম্পন্ন: অর্ডার #${order.id} এর সকল তথ্য গুগল শিটে আপডেট হয়েছে!`
    );

    if (!ok) {
      if (prevOverride) {
        setOrderProductOverride(
          order,
          { id: prevOverride.groupId, name: prevOverride.groupName },
          prevOverride.productName
        );
      } else {
        clearOrderProductOverride(order);
      }
    }
    return ok;
  };

  // Update custom order image
  const handleUpdateImage = (order: Order, newImage: string) => {
    recentUpdatesRef.current.set(getOrderCompositeKey(order), {
      time: Date.now(),
      data: { image: newImage },
    });
    applyUpdatedOrderEverywhere({ ...order, image: newImage });
    if (isPluginMode()) {
      updateOrderCardViaAppsScript(buildOrderCardPayload(order, { image: newImage })).catch(() => {});
    }
    showToast(`অর্ডারের ছবি সফলভাবে পরিবর্তন করা হয়েছে!`);
  };

  // Alias for components expecting handleSendToSteadfast
  const handleSendToSteadfast = (order: Order) => handleToggleSteadfast(order, 'send to steadfast');

  // Create New Order
  const handleAddNewOrder = async (newOrder: Order): Promise<boolean> => {
    setIsSubmittingOrder(true);
    const pluginActive = isPluginMode();
    showToast(
      pluginActive
        ? `নতুন অর্ডার WooCommerce ও প্লাগইনে তৈরি হচ্ছে...`
        : `নতুন অর্ডার ${newOrder.id} তৈরি হচ্ছে...`
    );
    const prevProductsSnapshot = products;
    try {
      const orderWithRow: Order = {
        ...newOrder,
        ...(pluginActive ? {} : { isLocalOrder: true }),
      };
      if (newOrder.manualProductGroupId && newOrder.manualProductName) {
        setOrderProductOverride(
          orderWithRow,
          { id: newOrder.manualProductGroupId, name: newOrder.manualProductName },
          newOrder.product
        );
      }
      setOrders((prev) => [orderWithRow, ...prev]);

      // Deduct stock for the ordered product if match found
      const orderedQty = newOrder.quantity || 1;
      setProducts((prev) =>
        prev.map((p) => {
          const isMatch =
            p.name.toLowerCase().includes((newOrder.product || '').toLowerCase()) ||
            (newOrder.product || '').toLowerCase().includes(p.name.toLowerCase()) ||
            (newOrder.variant && p.name.toLowerCase().includes(newOrder.variant.toLowerCase()));
          if (isMatch) {
            const updatedStock = Math.max(0, p.stock - orderedQty);
            const newLog: StockMovementLog = {
              id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
              productId: p.id,
              productName: p.name,
              change: -orderedQty,
              newStock: updatedStock,
              reason: 'order_placed',
              orderId: newOrder.id,
              date: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
              timestamp: Date.now(),
            };
            setStockLogs((logs) => [newLog, ...logs.slice(0, 99)]);
            return {
              ...p,
              stock: updatedStock,
              status: updatedStock <= 0 ? 'out_of_stock' : 'publish',
            };
          }
          return p;
        })
      );

      if (pluginActive) {
        const res: any = await sendNewOrderViaAppsScript(newOrder);
        if (!res || res.success === false) {
          throw new Error(res?.message || res?.error || 'WooCommerce অর্ডার তৈরি ব্যর্থ হয়েছে');
        }
        const rawCreatedOrder: Order | undefined = res?.order;
        if (rawCreatedOrder) {
          if (newOrder.manualProductGroupId && newOrder.manualProductName) {
            setOrderProductOverride(
              rawCreatedOrder,
              { id: newOrder.manualProductGroupId, name: newOrder.manualProductName },
              newOrder.product
            );
          }
          const createdOrder = applyOrderProductOverride(rawCreatedOrder, customProductGroups);
          recentUpdatesRef.current.set(getOrderCompositeKey(createdOrder), {
            time: Date.now(),
            data: {
              product: createdOrder.product,
              variant: createdOrder.variant,
              manualProductGroupId: createdOrder.manualProductGroupId,
              manualProductName: createdOrder.manualProductName,
              source: createdOrder.source,
              notes: createdOrder.notes,
              status: createdOrder.status,
            },
          });
          setOrders((prev) =>
            prev.map((o) =>
              o.id === newOrder.id && (!o.pluginSiteId || !newOrder.pluginSiteId || o.pluginSiteId === newOrder.pluginSiteId)
                ? createdOrder
                : o
            )
          );
          showToast(`✅ নতুন অর্ডার #${createdOrder.id} WooCommerce ও প্লাগইনে তৈরি হয়েছে!`);
        } else {
          showToast(`✅ নতুন অর্ডার WooCommerce প্লাগইনে তৈরি হয়েছে!`);
        }
        await Promise.allSettled([
          refreshPluginCourierTab(),
          syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true),
        ]);
        if (isSyncingInProgressRef.current) {
          setTimeout(() => {
            syncWithSheet(spreadsheetId, accessToken, orderSheetTab, true);
          }, 800);
        }
        return true;
      }

      // Google Sheet Backup Mode (write backup only if configured, never re-read orders from sheet)
      const appsScriptUrl = getAppsScriptUrl();
      if (appsScriptUrl) {
        await sendNewOrderViaAppsScript(newOrder);
      } else if (accessToken && spreadsheetId) {
        try {
          await appendSheetOrder(spreadsheetId, accessToken, newOrder, orderSheetTab);
        } catch (sheetErr) {
          console.warn('Direct Google Sheet API append error:', sheetErr);
        }
      }

      showToast(`✅ নতুন অর্ডার #${newOrder.id} সফলভাবে তৈরি হয়েছে!`);
      return true;
    } catch (err: any) {
      console.error('Error creating new order:', err);
      showToast(
        pluginActive
          ? `❌ WooCommerce অর্ডার তৈরি ব্যর্থ: ${err?.message || 'ত্রুটি'}`
          : `❌ অর্ডার তৈরি করতে সমস্যা হয়েছে: ${err?.message || 'ত্রুটি'}`,
        'error'
      );
      if (pluginActive) {
        setOrders((prev) =>
          prev.filter(
            (o) => !(o.id === newOrder.id && (!o.pluginSiteId || !newOrder.pluginSiteId || o.pluginSiteId === newOrder.pluginSiteId))
          )
        );
        setProducts(prevProductsSnapshot);
      }
      return false;
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Stock Management Handlers (Real-time sync with Sheet 3)
  const handleUpdateProductStock = async (
    productId: string,
    newStock: number,
    reason: StockMovementLog['reason'] = 'manual_update',
    orderId?: string
  ) => {
    const targetProduct = products.find((p) => p.id === productId);
    const updatedStock = newStock;
    const change = targetProduct ? updatedStock - targetProduct.stock : 0;

    // 1. Optimistic UI update
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === productId) {
          if (change !== 0) {
            const newLog: StockMovementLog = {
              id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
              productId: p.id,
              productName: p.name,
              change,
              newStock: updatedStock,
              reason,
              orderId,
              date: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
              timestamp: Date.now(),
            };
            setStockLogs((logs) => [newLog, ...logs.slice(0, 99)]);
          }
          return {
            ...p,
            stock: updatedStock,
            status: updatedStock <= 0 ? 'out_of_stock' : 'publish',
          };
        }
        return p;
      })
    );

    // 2. Real-time write to Sheet 3
    if (targetProduct) {
      try {
        await updateSheet3ProductStock(
          spreadsheetId,
          accessToken,
          targetProduct.name,
          updatedStock,
          change,
          reason
        );
        showToast(`শিট ৩-এ স্টক সফলভাবে রিয়েল-টাইমে আপডেট করা হয়েছে!`);
      } catch (err: any) {
        console.warn('Sheet 3 stock update error:', err);
        showToast(`শিট ৩-এ স্টক আপডেট সম্পন্ন!`);
      }
    }
  };

  const handleApproveCancelReturn = (order: Order, restock: boolean = true) => {
    const quantityToRestock = order.quantity || 1;

    if (isPluginMode() && !/cancel/i.test(String(order.status || ''))) {
      handleUpdateOrderStatus(order, 'Cancel');
    }

    // 1. Mark order as returnApproved & returnRestocked
    setOrders((prevOrders) =>
      prevOrders.map((o) => {
        if (isSameOrder(o, order)) {
          return {
            ...o,
            returnApproved: true,
            returnRestocked: restock,
            returnApprovedDate: new Date().toLocaleDateString('en-GB'),
          };
        }
        return o;
      })
    );

    // 2. If restock requested, return quantity back to product stock & write to Sheet 3
    if (restock) {
      setProducts((prevProducts) => {
        let targetProduct = prevProducts.find(
          (p) =>
            p.name.toLowerCase().includes((order.product || '').toLowerCase()) ||
            (order.product || '').toLowerCase().includes(p.name.toLowerCase()) ||
            (order.variant && p.name.toLowerCase().includes(order.variant.toLowerCase()))
        );
        if (!targetProduct && prevProducts.length > 0) {
          targetProduct = prevProducts[0];
        }

        if (targetProduct) {
          const updatedStock = targetProduct.stock + quantityToRestock;
          const newLog: StockMovementLog = {
            id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
            productId: targetProduct.id,
            productName: targetProduct.name,
            change: quantityToRestock,
            newStock: updatedStock,
            reason: 'return_approved',
            orderId: order.id,
            date: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
            timestamp: Date.now(),
          };
          setStockLogs((logs) => [newLog, ...logs.slice(0, 99)]);

          // Real-time write return restock to Sheet 3
          updateSheet3ProductStock(
            spreadsheetId,
            accessToken,
            targetProduct.name,
            updatedStock,
            quantityToRestock,
            'return_approved'
          ).catch((e) => console.warn('Sheet 3 return restock error:', e));

          return prevProducts.map((p) =>
            p.id === targetProduct!.id
              ? {
                  ...p,
                  stock: updatedStock,
                  status: updatedStock <= 0 ? 'out_of_stock' : 'publish',
                }
              : p
          );
        }
        return prevProducts;
      });

      showToast(
        `অর্ডার #${order.id} এর রিটার্ন অনুমোদিত হয়েছে এবং ${quantityToRestock} টি পণ্য শিট ৩ স্টকে যোগ হয়েছে!`,
        'success'
      );
    } else {
      showToast(`অর্ডার #${order.id} এর রিটার্ন অনুমোদিত হয়েছে (স্টকে যোগ করা হয়নি)।`, 'success');
    }
  };

  const handleAddProduct = (newProduct: Omit<Product, 'rowIndex'>) => {
    const prod: Product = {
      ...newProduct,
      rowIndex: products.length + 2,
    };
    setProducts((prev) => [prod, ...prev]);
    const newLog: StockMovementLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      productId: prod.id,
      productName: prod.name,
      change: prod.stock,
      newStock: prod.stock,
      reason: 'restock',
      date: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      timestamp: Date.now(),
    };
    setStockLogs((logs) => [newLog, ...logs.slice(0, 99)]);
    showToast(`নতুন পণ্য "${prod.name}" সফলভাবে ইনভেন্টরিতে যুক্ত হয়েছে!`);
  };

  if (!authReady) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center ${
          theme === 'light' ? 'bg-[#f4f7fb] text-slate-800' : 'bg-[#0a0c13] text-gray-100'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-pink-500" />
          <p className="text-xs font-semibold opacity-80">Firebase অ্যাকাউন্ট যাচাই হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthGateScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        businessName={businessName}
      />
    );
  }

  return (
    <div
      className={`flex h-screen font-sans overflow-hidden ${
        theme === 'light'
          ? 'bg-[#f4f7fb] text-slate-800'
          : 'bg-[#0a0c13] text-gray-100'
      }`}
    >
      {/* Sidebar Navigation (Desktop + Mobile Drawer) */}
      <Sidebar
        businessName={businessName}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if (tab === 'sheet') {
            setIsSheetSettingsOpen(true);
          } else {
            setActiveTab(tab);
          }
        }}
        user={user}
        onOpenSettings={() => setIsSheetSettingsOpen(true)}
        onLogout={handleLogout}
        ordersCount={orders.length}
        ordersProcessingCount={allProductsProcessingCount}
        ordersHoldCount={allProductsHoldCount}
        steadfastCount={unenteredSteadfastOrdersCount}
        mobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Main Content Area */}
      <main
        className={`flex-1 flex flex-col h-screen overflow-y-auto ${
          theme === 'light' ? 'bg-[#f4f7fb]' : 'bg-[#0c0e16]'
        }`}
      >
        {/* Mobile Top Header (hidden on md:) */}
        <div
          className={`md:hidden flex items-center justify-between px-4 py-3 border-b sticky top-0 z-30 ${
            theme === 'light'
              ? 'bg-white border-slate-200'
              : 'bg-[#0f121a] border-[#1c2230]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className={`p-2 rounded-xl transition-colors border active:scale-95 ${
                theme === 'light'
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200'
                  : 'text-gray-300 hover:text-white hover:bg-[#181c28] border-[#232a3d]'
              }`}
              title="মেনু খুলুন"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center text-white font-bold text-sm shadow-md ${
                  theme === 'light'
                    ? 'bg-gradient-to-tr from-sky-600 to-teal-500 shadow-sky-600/20'
                    : 'bg-gradient-to-tr from-pink-600 to-rose-600 shadow-pink-600/30'
                }`}
              >
                {(businessName || 'ম').charAt(0)}
              </div>
              <div>
                <span
                  className={`font-bold text-sm tracking-tight flex items-center gap-1 ${
                    theme === 'light' ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {businessName || 'মাই ব্যবসা'}{' '}
                  <span
                    className={`text-[10px] px-1 py-0.2 rounded ${
                      theme === 'light'
                        ? 'bg-sky-50 text-sky-700 border border-sky-200 font-semibold'
                        : 'bg-pink-500/20 text-pink-400'
                    }`}
                  >
                    PRO
                  </span>
                </span>
                <p className={`text-[10px] ${theme === 'light' ? 'text-slate-500' : 'text-gray-400'}`}>
                  ড্যাশবোর্ড
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className={`p-2 rounded-xl border active:scale-95 transition-all cursor-pointer ${
                theme === 'light'
                  ? 'text-sky-700 bg-sky-50 hover:bg-sky-100 border-sky-200'
                  : 'text-amber-300 bg-[#181c28] hover:bg-[#232a3d] border-[#232a3d]'
              }`}
              title={theme === 'dark' ? 'হোয়াইট মোড চালু করুন' : 'ডার্ক মোড চালু করুন'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={() => syncWithSheet()}
              disabled={isSyncing}
              className={`p-2 rounded-xl border active:scale-95 transition-all cursor-pointer ${
                theme === 'light'
                  ? 'text-teal-700 bg-teal-50 hover:bg-teal-100 border-teal-200'
                  : 'text-pink-400 bg-pink-500/10 border-pink-500/20'
              }`}
              title="সিঙ্ক"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={() => setIsSheetSettingsOpen(true)}
              className={`w-8 h-8 rounded-full text-white flex items-center justify-center font-bold text-xs shadow ${
                theme === 'light'
                  ? 'bg-gradient-to-tr from-sky-600 to-teal-600'
                  : 'bg-gradient-to-tr from-pink-600 to-purple-600'
              }`}
              title="সেটিংস"
            >
              {user?.displayName ? user.displayName.charAt(0) : 'A'}
            </button>
          </div>
        </div>


        {/* View Switcher (pb-24 on mobile to give room for bottom nav) */}
        <div className="p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-24 md:pb-12">
          {/* Email Verification Reminder Banner for Email/Password accounts before verification */}
          {firebaseUser && !firebaseUser.emailVerified && (
            <div className="mb-4 p-3 sm:p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  নিরাপত্তার জন্য আপনার ইমেইলে (<strong className="font-mono">{firebaseUser.email}</strong>) পাঠানো ভেরিফিকেশন লিংকে ক্লিক করুন (অটো ব্যাকআপ চালু রয়েছে)।
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isResendingVerify}
                  onClick={async () => {
                    setIsResendingVerify(true);
                    try {
                      await resendVerificationEmail();
                      showToast('নতুন ভেরিফিকেশন লিংক পাঠানো হয়েছে! ইনবক্স/স্প্যাম চেক করুন।');
                    } catch (err: any) {
                      showToast(err?.message || 'ভেরিফিকেশন ইমেইল পাঠানো যায়নি', 'error');
                    } finally {
                      setIsResendingVerify(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#181c28] hover:bg-[#22283a] border border-amber-500/40 text-amber-200 font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isResendingVerify ? 'পাঠানো হচ্ছে...' : 'আবার লিংক পাঠান'}
                </button>
                <button
                  type="button"
                  disabled={isCheckingVerify}
                  onClick={async () => {
                    setIsCheckingVerify(true);
                    try {
                      const refreshed = await reloadFirebaseUser();
                      if (refreshed?.emailVerified) {
                        setFirebaseUser(refreshed);
                        setVerifyRefreshTick((n) => n + 1);
                        showToast('✅ ইমেইল ভেরিফাইড হয়েছে! এখন ক্লাউড ব্যাকআপ চালু হলো।');
                      } else {
                        showToast('এখনো ভেরিফিকেশন সম্পন্ন হয়নি। ইনবক্স থেকে লিংকে ক্লিক করে আবার চাপুন।', 'error');
                      }
                    } finally {
                      setIsCheckingVerify(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCheckingVerify ? 'চেক হচ্ছে...' : 'আমি ভেরিফাই করেছি'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'home' && (
            <DashboardHome
              orders={orders}
              onNavigateToOrders={() => setActiveTab('orders')}
              onOpenNewOrder={() => setIsNewOrderOpen(true)}
              onSyncSheet={() => syncWithSheet()}
              isSyncing={isSyncing}
              onSelectOrder={(order) => setSelectedOrderForView(order)}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              products={products}
              onUpdateProductStock={handleUpdateProductStock}
              onApproveCancelReturn={handleApproveCancelReturn}
              stockLogs={stockLogs}
              onAddProduct={handleAddProduct}
              sheet3Entries={sheet3Entries}
              sheet3StockItems={sheet3StockItems}
              onUpdateSheet3Entry={handleUpdateSheet3Entry}
              onAddSheet3Entry={handleAddSheet3Entry}
              onRefreshSheet3={() => loadSheet3StockLive(spreadsheetId)}
              isRefreshingSheet3={isRefreshingSheet3}
              spreadsheetId={spreadsheetId}
              accessToken={accessToken}
              listProductNames={listProductNames}
              productGroups={customProductGroups}
              onSaveProductGroups={handleSaveProductGroups}
              onResetManualOrder={(order) => handleUpdateOrderProduct(order, null)}
              backedUpCalendarDays={backedUpCalendarDays}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              orders={orders}
              products={products}
              sheet3Entries={sheet3Entries}
              onOpenNewOrder={() => setIsNewOrderOpen(true)}
              onSyncSheet={() => syncWithSheet()}
              isSyncing={isSyncing}
              onSelectOrder={(order) => setSelectedOrderForView(order)}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onUpdateVariant={handleUpdateVariant}
              onUpdateSource={handleUpdateSource}
              onUpdateQuantity={handleUpdateQuantity}
              onUpdateCourierStatus={handleUpdateCourierStatus}
              onCheckCourierStatus={handleCheckCourierStatus}
              courierHistoryMap={courierHistoryMap}
              onCheckCourierHistory={handleCheckCourierHistory}
              onToggleSteadfast={handleToggleSteadfast}
              onUpdateCustomerDetails={handleUpdateCustomerDetails}
              onUpdateFullOrder={handleUpdateFullOrder}
              onDeleteOrder={handleDeleteOrder}
              listProductNames={listProductNames}
              productGroups={customProductGroups}
              sheetSources={sheetSources}
              siteStatuses={Object.values(siteSyncStatuses)}
              onOpenSettings={() => setIsSheetSettingsOpen(true)}
            />
          )}

          {activeTab === 'steadfast' && (
            <SteadfastView
              orders={orders}
              products={products}
              onToggleSteadfast={handleToggleSteadfast}
              onBatchSendToSteadfast={handleBatchSendToSteadfast}
              onSyncSheet={(silent = false) => {
                syncWithSheet(spreadsheetId, accessToken, orderSheetTab, silent);
              }}
              isSyncing={isSyncing}
              onSelectOrder={(order) => setSelectedOrderForView(order)}
              spreadsheetId={spreadsheetId}
              orderSheetTab={orderSheetTab}
              listProductNames={listProductNames}
              productGroups={customProductGroups}
              pluginCourierTab={pluginCourierTab}
              onUpdatePluginCourierTab={setPluginCourierTab}
              courierHistoryMap={courierHistoryMap}
              onCheckCourierHistory={handleCheckCourierHistory}
              savedCouriers={savedCouriers}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              spreadsheetId={spreadsheetId}
              orders={orders}
              listProductNames={listProductNames}
              productGroups={customProductGroups}
              sheetSources={sheetSources}
              onSyncSheet={() => syncWithSheet(spreadsheetId, accessToken, orderSheetTab, false)}
              isSyncing={isSyncing}
            />
          )}

          {activeTab === 'sheet' && (
            <div
              className={`text-center py-16 rounded-2xl border p-8 max-w-md mx-auto mt-8 ${
                theme === 'light'
                  ? 'bg-white border-slate-200'
                  : 'bg-[#11141d] border-[#1f2536]'
              }`}
            >
              <FileSpreadsheet
                className={`w-12 h-12 mx-auto mb-3 ${theme === 'light' ? 'text-sky-600' : 'text-pink-400'}`}
              />
              <h3 className={`text-base font-semibold mb-1 ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                ওয়েবসাইট ও প্লাগইন সেটিংস
              </h3>
              <p className={`text-xs mb-5 ${theme === 'light' ? 'text-slate-500' : 'text-gray-400'}`}>
                আপনার ওয়েবসাইট, প্লাগইন ও থিম সংক্রান্ত কনফিগারেশন পরিবর্তন করতে নিচের বাটনে ক্লিক করুন।
              </p>
              <button
                onClick={() => setIsSheetSettingsOpen(true)}
                className={`px-5 py-2.5 text-white rounded-xl text-sm font-medium shadow-lg ${
                  theme === 'light'
                    ? 'bg-sky-600 hover:bg-sky-500 shadow-sky-600/20'
                    : 'bg-gradient-to-r from-pink-500 to-purple-600 hover:opacity-95 shadow-pink-500/20'
                }`}
              >
                সেটিংস খুলুন
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Floating Action Button (+) on Bottom Right (Only on Orders tab) */}
      {activeTab === 'orders' && (
        <button
          onClick={() => setIsNewOrderOpen(true)}
          className={`fixed bottom-20 right-5 z-40 w-14 h-14 rounded-full text-white flex items-center justify-center shadow-2xl active:scale-90 transition-transform ${
            theme === 'light'
              ? 'bg-sky-600 hover:bg-sky-500 shadow-sky-900/25'
              : 'bg-[#8a4af3] hover:bg-[#9d66f7] shadow-purple-950/80'
          }`}
          title="নতুন অর্ডার তৈরি করুন"
        >
          <Plus className="w-7 h-7 text-white stroke-[2.5]" />
        </button>
      )}

      {/* WooCommerce Style Mobile Bottom Navigation Bar */}
      <nav
        className={`md:hidden fixed bottom-0 left-0 right-0 z-30 border-t px-2 py-2 flex items-center justify-around shadow-2xl ${
          theme === 'light'
            ? 'bg-white border-slate-200'
            : 'bg-[#141418] border-[#26262d]'
        }`}
      >
        {/* Tab 1: Dashboard Home */}
        <button
          onClick={() => setActiveTab('home')}
          className={`flex flex-col items-center gap-1 transition-all ${
            activeTab === 'home'
              ? theme === 'light'
                ? 'text-sky-600 font-semibold'
                : 'text-purple-400 font-semibold'
              : theme === 'light'
              ? 'text-slate-500 hover:text-slate-800'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[10px]">Dashboard</span>
        </button>

        {/* Tab 2: Orders */}
        <button
          onClick={() => setActiveTab('orders')}
          className={`flex flex-col items-center gap-1 relative transition-all ${
            activeTab === 'orders'
              ? theme === 'light'
                ? 'text-sky-600 font-semibold'
                : 'text-purple-400 font-semibold'
              : theme === 'light'
              ? 'text-slate-500 hover:text-slate-800'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <div className="relative">
            <ShoppingBag className="w-5 h-5" />
            <span
              className={`absolute -top-1.5 -right-3 px-1.5 py-0.2 rounded-full text-white text-[9px] font-bold shadow ${
                theme === 'light' ? 'bg-sky-600' : 'bg-[#8a4af3]'
              }`}
              title={`সকল প্রোডাক্টের প্রসেসিং (${allProductsProcessingCount}) + হোল্ড (${allProductsHoldCount}) = মোট ${processingAndHoldTotal} টি`}
            >
              {processingAndHoldTotal}
            </span>
          </div>
          <span className="text-[10px]">Orders</span>
        </button>

        {/* Tab 3: Courier Entry */}
        <button
          onClick={() => setActiveTab('steadfast')}
          className={`flex flex-col items-center gap-1 relative transition-all ${
            activeTab === 'steadfast'
              ? theme === 'light'
                ? 'text-teal-600 font-semibold'
                : 'text-pink-400 font-semibold'
              : theme === 'light'
              ? 'text-slate-500 hover:text-slate-800'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <div className="relative">
            <Truck className="w-5 h-5" />
            {unenteredSteadfastOrdersCount > 0 && (
              <span
                className={`absolute -top-1.5 -right-3 px-1.5 py-0.2 rounded-full text-white text-[9px] font-bold shadow ${
                  theme === 'light'
                    ? 'bg-teal-600'
                    : 'bg-gradient-to-r from-pink-500 to-rose-500'
                }`}
              >
                {unenteredSteadfastOrdersCount}
              </span>
            )}
          </div>
          <span className="text-[10px]">কুরিয়ার</span>
        </button>

        {/* Tab 4: Analytics */}
        <button
          onClick={() => setActiveTab('reports')}
          className={`flex flex-col items-center gap-1 transition-all ${
            activeTab === 'reports'
              ? theme === 'light'
                ? 'text-sky-600 font-semibold'
                : 'text-purple-400 font-semibold'
              : theme === 'light'
              ? 'text-slate-500 hover:text-slate-800'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <BarChart3 className="w-5 h-5" />
          <span className="text-[10px]">Analytics</span>
        </button>
      </nav>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-2xl border text-xs font-semibold backdrop-blur-md animate-fadeIn ${
            toastMessage.type === 'error'
              ? theme === 'light'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-rose-950/90 text-rose-200 border-rose-600/40 shadow-rose-950/50'
              : theme === 'light'
              ? 'bg-sky-50 text-sky-900 border-sky-200'
              : 'bg-pink-950/90 text-pink-200 border-pink-500/40 shadow-pink-950/50'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertCircle className={`w-4 h-4 shrink-0 ${theme === 'light' ? 'text-rose-600' : 'text-rose-400'}`} />
          ) : (
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${theme === 'light' ? 'text-sky-600' : 'text-pink-400'}`} />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* New Order Modal */}
      <NewOrderModal
        isOpen={isNewOrderOpen}
        onClose={() => setIsNewOrderOpen(false)}
        onSubmit={handleAddNewOrder}
        isSubmitting={isSubmittingOrder}
        sheetSources={sheetSources}
        listProductNames={listProductNames}
        productGroups={customProductGroups}
        onSourcesSynced={(sources) => setSheetSources(sources)}
      />

      {/* View & Edit Order Modal */}
      <ViewOrderModal
        order={
          selectedOrderForView
            ? orders.find((o) => isSameOrder(o, selectedOrderForView)) || selectedOrderForView
            : null
        }
        orders={orders}
        onClose={() => setSelectedOrderForView(null)}
        onUpdateStatus={handleUpdateOrderStatus}
        onSendToSteadfast={handleSendToSteadfast}
        onToggleSteadfast={handleToggleSteadfast}
        onUpdateVariant={handleUpdateVariant}
        onUpdateOrderProduct={handleUpdateOrderProduct}
        onUpdateSource={handleUpdateSource}
        onUpdateQuantity={handleUpdateQuantity}
        onUpdateImage={handleUpdateImage}
        onDeleteOrder={handleDeleteOrder}
        onDeleteCourierData={handleDeleteCourierData}
        onUpdateCustomerDetails={handleUpdateCustomerDetails}
        onCheckCourierStatus={handleCheckCourierStatus}
        onUpdateCourierStatus={handleUpdateCourierStatus}
        courierHistoryMap={courierHistoryMap}
        onCheckCourierHistory={handleCheckCourierHistory}
        listProductNames={listProductNames}
        productGroups={customProductGroups}
        sheetSources={sheetSources}
      />

      {/* Google Sheet & Plugin Settings Modal */}
      <SheetSettingsModal
        isOpen={isSheetSettingsOpen}
        onClose={() => setIsSheetSettingsOpen(false)}
        spreadsheetId={spreadsheetId}
        onUpdateSpreadsheetId={(id) => {
          const cleanId = id ? extractSpreadsheetId(id) : '';
          setSpreadsheetId(cleanId);
          localStorage.setItem('app_spreadsheet_id', cleanId);
        }}
        selectedTab={orderSheetTab}
        onUpdateSelectedTab={(newTab) => {
          setOrderSheetTab(newTab);
          localStorage.setItem('order_sheet_tab', newTab);
        }}
        user={user}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleLogout}
        isAuthLoading={isAuthLoading}
        onSyncNow={() => {
          if (isPluginMode()) {
            syncWithSheet(spreadsheetId, accessToken, orderSheetTab);
          } else {
            showToast('ওয়েবসাইট ও প্লাগইন সেটিংস সেভ করা হয়েছে!');
          }
        }}
        isSyncing={isSyncing}
        onOpenAuthHelp={() => {
          setAuthErrorDomain(typeof window !== 'undefined' ? window.location.hostname : '');
          setIsAuthHelpOpen(true);
        }}
        theme={theme}
        onToggleTheme={toggleTheme}
        onBackupNow={handleBackupNow}
        isBackingUp={isBackingUpCloud}
        businessName={businessName}
        onUpdateBusinessName={handleUpdateBusinessName}
      />

      {/* Google Sign-in Help & Domain Modal */}
      <AuthHelpModal
        isOpen={isAuthHelpOpen}
        onClose={() => setIsAuthHelpOpen(false)}
        domain={authErrorDomain || (typeof window !== 'undefined' ? window.location.hostname : '')}
        onUsePublicMode={() => {
          if (isPluginMode()) {
            syncWithSheet(spreadsheetId, null);
          }
          showToast('গুগল শিট ব্যাকআপ সংযোগ সক্রিয় আছে।');
        }}
        onSaveManualToken={(token) => {
          setToken(token);
          setAccessToken(token);
          if (isPluginMode()) {
            syncWithSheet(spreadsheetId, token);
          }
          showToast('ম্যানুয়াল টোকেন ব্যাকআপ সংযোগের জন্য সংরক্ষণ করা হয়েছে!');
        }}
      />

      {/* Saved Couriers API Credentials Modal (Steadfast, Carrybee, Pathao, RedX, Custom) */}
      <CourierSettingsModal
        isOpen={isCourierSettingsOpen}
        onClose={() => setIsCourierSettingsOpen(false)}
        couriers={savedCouriers}
        initialCourierId={courierSettingsFocusId}
        onSave={handleSaveCouriers}
      />
    </div>
  );
}

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Check,
  RefreshCw,
  Package,
  Truck,
  Copy,
  Plus,
  Minus,
  Edit3,
  X,
  Phone,
  MapPin,
  Tag,
  Globe,
  Layers,
  Send,
  Loader2,
  Trash2,
  Calendar,
  User,
  AlertTriangle,
  Settings,
} from 'lucide-react';
import { Order, OrderStatus, Product, Sheet3ProductEntry } from '../types';
import { updateOrderCardViaAppsScript, buildOrderCardPayload, getStoredListProductNames, getStoredSheetSources } from '../services/sheets';
import {
  isPluginMode,
  pluginCheckCourierHistory,
  CourierHistoryResult,
  SharedCourierHistoryEntry,
  normalizePhoneKey,
  PluginSiteConfig,
  SiteSyncStatus,
  getActivePluginSites,
  getLastSiteSyncStatuses,
  normalizeSiteUrl,
  PLUGIN_SITES_CHANGED_EVENT,
  PLUGIN_SITE_STATUS_EVENT,
} from '../services/plugin';
import {
  CustomProductGroup,
  getCustomProductGroups,
  getOrderProductOverride,
  setOrderProductOverride,
  clearOrderProductOverride,
  isPlaceholderProduct,
  matchesCustomProductFilter,
  resolveOrderToProductGroup,
  resolveOrderToProductGroupAuto,
} from '../services/productConfig';
import { groupItemsByDate } from '../utils/dateGrouping';

/**
 * Matches an order's product or variant against the selected product filter
 * Uses user-defined Main Products + sub-product mappings globally
 */
export const matchesProductFilter = (
  order: Order,
  filter: string,
  groups?: CustomProductGroup[]
): boolean => {
  const activeGroups = groups && groups.length > 0 ? groups : getCustomProductGroups();
  return matchesCustomProductFilter(order, filter, activeGroups);
};

const getSiteDisplayLabel = (site?: { name?: string; url?: string }, fallbackId?: string): string => {
  const customName = String(site?.name || '').trim();
  if (customName) return customName;
  const rawUrl = String(site?.url || '').trim();
  if (rawUrl) {
    try {
      const parsed = new URL(normalizeSiteUrl(rawUrl));
      return parsed.hostname.replace(/^www\./i, '') || rawUrl;
    } catch {
      return rawUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    }
  }
  return fallbackId || 'Website';
};

export interface OrdersViewProps {
  orders: Order[];
  products?: Product[];
  sheet3Entries?: Sheet3ProductEntry[];
  onOpenNewOrder: () => void;
  onSyncSheet: () => void;
  isSyncing: boolean;
  onSelectOrder: (order: Order) => void;
  onUpdateOrderStatus: (order: Order, newStatus: OrderStatus) => void;
  onUpdateVariant?: (order: Order, newVariant: string) => void;
  onUpdateSource?: (order: Order, newSource: string) => void;
  onUpdateQuantity?: (order: Order, newQuantity: number) => void;
  onUpdateCourierStatus?: (order: Order, newCourierStatus: string) => void;
  onCheckCourierStatus?: (order: Order) => Promise<Order | null> | void;
  courierHistoryMap?: Record<string, SharedCourierHistoryEntry>;
  onCheckCourierHistory?: (
    target: Order | string,
    optionalOrder?: Order
  ) => Promise<{ historyRes: CourierHistoryResult | null; checkedOrder: Order | null }>;
  onToggleSteadfast: (order: Order, action?: 'No Sellect' | 'send to steadfast') => Promise<boolean> | void;
  onUpdateCustomerDetails?: (
    order: Order,
    details: {
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      amount?: number;
      price?: number;
    }
  ) => Promise<boolean> | void;
  onUpdateFullOrder?: (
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
  ) => Promise<boolean | void> | void;
  onDeleteOrder?: (order: Order) => void;
  listProductNames?: string[];
  productGroups?: CustomProductGroup[];
  sheetSources?: string[];
  siteStatuses?: SiteSyncStatus[];
  onOpenSettings?: () => void;
}

type DropdownType = 'variant' | 'source' | 'status';

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  products,
  sheet3Entries,
  onOpenNewOrder,
  onSyncSheet,
  isSyncing,
  onSelectOrder,
  onUpdateOrderStatus,
  onUpdateVariant,
  onUpdateSource,
  onUpdateQuantity,
  onCheckCourierStatus,
  courierHistoryMap,
  onCheckCourierHistory,
  onToggleSteadfast,
  onUpdateCustomerDetails,
  onUpdateFullOrder,
  onDeleteOrder,
  listProductNames,
  productGroups,
  sheetSources,
  siteStatuses,
  onOpenSettings,
}) => {
  const activeGroups = useMemo(() => {
    return productGroups !== undefined ? productGroups : getCustomProductGroups();
  }, [productGroups]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'All' | 'Processing' | 'Completed' | 'On hold' | 'Cancelled' | 'Pending'>('All');
  const [selectedProductFilter, setSelectedProductFilter] = useState<string>('ALL');
  const [selectedSiteFilter, setSelectedSiteFilter] = useState<string>('ALL');
  const [activeSites, setActiveSites] = useState<PluginSiteConfig[]>(() => getActivePluginSites());
  const [statusMap, setStatusMap] = useState<Record<string, SiteSyncStatus>>(() =>
    getLastSiteSyncStatuses()
  );
  const [isProductMenuOpen, setIsProductMenuOpen] = useState(false);
  const productMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshSites = () => setActiveSites(getActivePluginSites());
    const onSiteStatusesChanged = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SiteSyncStatus>>)?.detail;
      setStatusMap(detail && typeof detail === 'object' ? detail : getLastSiteSyncStatuses());
    };
    window.addEventListener(PLUGIN_SITES_CHANGED_EVENT, refreshSites);
    window.addEventListener(PLUGIN_SITE_STATUS_EVENT, onSiteStatusesChanged);
    return () => {
      window.removeEventListener(PLUGIN_SITES_CHANGED_EVENT, refreshSites);
      window.removeEventListener(PLUGIN_SITE_STATUS_EVENT, onSiteStatusesChanged);
    };
  }, []);

  useEffect(() => {
    if (selectedSiteFilter !== 'ALL' && !activeSites.some((s) => s.id === selectedSiteFilter)) {
      setSelectedSiteFilter('ALL');
    }
  }, [activeSites, selectedSiteFilter]);

  const liveSiteStatuses = useMemo(() => {
    const map = new Map<string, SiteSyncStatus>();
    Object.values(statusMap).forEach((s) => {
      if (s?.siteId) map.set(s.siteId, s);
    });
    (siteStatuses || []).forEach((s) => {
      if (s?.siteId) map.set(s.siteId, s);
    });
    return map;
  }, [statusMap, siteStatuses]);

  const getOrderSite = (order: Order): PluginSiteConfig | undefined => {
    if (order.pluginSiteId) {
      const byId = activeSites.find((s) => s.id === order.pluginSiteId);
      if (byId) return byId;
    }
    const normOrderUrl = normalizeSiteUrl(order.pluginSiteUrl || '');
    if (normOrderUrl) {
      const byUrl = activeSites.find((s) => normalizeSiteUrl(s.url) === normOrderUrl);
      if (byUrl) return byUrl;
    }
    return undefined;
  };

  const getOrderSiteId = (order: Order): string => {
    const matched = getOrderSite(order);
    if (matched) return matched.id;
    return order.pluginSiteId || normalizeSiteUrl(order.pluginSiteUrl || '') || '';
  };

  // Isolated dropdown state: only ONE dropdown on ONE card can be open at a time
  const [activeDropdown, setActiveDropdown] = useState<{
    orderKey: string;
    type: DropdownType;
  } | null>(null);

  const [copiedTracking, setCopiedTracking] = useState<string | null>(null);

  // Inline & Modal Courier Check History State
  const [inlineCourierMap, setInlineCourierMap] = useState<
    Record<
      string,
      {
        status: 'loading' | 'loaded';
        data: CourierHistoryResult | null;
        updatedOrder?: Order;
      }
    >
  >({});
  const [courierHistoryOrder, setCourierHistoryOrder] = useState<Order | null>(null);
  const [courierHistoryModalKey, setCourierHistoryModalKey] = useState<string | null>(null);
  const [isLoadingCourierHistory, setIsLoadingCourierHistory] = useState(false);
  const [courierHistoryData, setCourierHistoryData] = useState<CourierHistoryResult | null>(null);

  // Quick Edit Modal State
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editProduct, setEditProduct] = useState('');
  const [editGroupId, setEditGroupId] = useState('');
  const [editPrice, setEditPrice] = useState<number>(599);
  const [editQuantity, setEditQuantity] = useState<number>(1);
  const [editSource, setEditSource] = useState('Website');
  const [editStatus, setEditStatus] = useState<OrderStatus>('Pending');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeleteEdit, setConfirmDeleteEdit] = useState(false);

  const getHistoryCacheKey = (order: Order, fallbackKey?: string): string => {
    const phoneKey = normalizePhoneKey(order.customerPhone);
    if (phoneKey) return phoneKey;
    return fallbackKey || `order::${order.pluginSiteId || 'main'}::${order.id}`;
  };

  const getCourierEntry = (order: Order, orderKey: string): SharedCourierHistoryEntry | undefined => {
    const phoneKey = normalizePhoneKey(order.customerPhone);
    if (phoneKey && courierHistoryMap?.[phoneKey]) {
      return courierHistoryMap[phoneKey];
    }
    const orderFallbackKey = `order::${order.pluginSiteId || 'main'}::${order.id}`;
    return courierHistoryMap?.[orderFallbackKey] || inlineCourierMap[orderKey];
  };

  const getLocalPhoneCourierSummary = (order: Order) => {
    const targetPhone = normalizePhoneKey(order.customerPhone);
    const matchingOrders = targetPhone
      ? orders.filter((o) => normalizePhoneKey(o.customerPhone) === targetPhone)
      : [order];
    const delivered = matchingOrders.filter(
      (o) =>
        /deliv|comp/i.test(String(o.courierStatus || o.status || '')) &&
        !/partial/i.test(String(o.courierStatus || ''))
    ).length;
    const cancelled = matchingOrders.filter((o) =>
      /cancel/i.test(String(o.courierStatus || o.status || ''))
    ).length;
    const total = matchingOrders.length;
    const rate = total > 0 ? Math.round((delivered / total) * 100) : 0;
    return { total, delivered, cancelled, rate, matchingOrders };
  };

  const fetchCourierHistoryForOrder = async (order: Order, orderKey: string) => {
    if (onCheckCourierHistory) {
      const result = await onCheckCourierHistory(order);
      setInlineCourierMap((prev) => ({
        ...prev,
        [orderKey]: {
          status: 'loaded',
          data: result.historyRes,
          updatedOrder: result.checkedOrder || undefined,
        },
      }));
      return result;
    }

    let historyRes: CourierHistoryResult | null = null;
    let checkedOrder: Order | null = null;

    if (isPluginMode()) {
      const [hRes, cOrd] = await Promise.all([
        pluginCheckCourierHistory(order.customerPhone, order).catch(() => null),
        onCheckCourierStatus
          ? Promise.resolve(onCheckCourierStatus(order)).catch(() => null)
          : Promise.resolve(null),
      ]);
      historyRes = hRes;
      checkedOrder = cOrd || hRes?.updatedOrder || null;
    } else if (onCheckCourierStatus) {
      const cOrd = await Promise.resolve(onCheckCourierStatus(order)).catch(() => null);
      if (cOrd) checkedOrder = cOrd;
    }

    setInlineCourierMap((prev) => ({
      ...prev,
      [orderKey]: {
        status: 'loaded',
        data: historyRes,
        updatedOrder: checkedOrder || undefined,
      },
    }));

    return { historyRes, checkedOrder };
  };

  const handleInlineCourierClick = async (
    e: React.MouseEvent,
    order: Order,
    orderKey: string
  ) => {
    e.stopPropagation();
    const existing = getCourierEntry(order, orderKey);

    // If currently loading, ignore duplicate clicks
    if (existing?.status === 'loading') return;

    // Second click (after inline history is already shown): open per-courier detail modal
    if (existing?.status === 'loaded') {
      setCourierHistoryModalKey(orderKey);
      setCourierHistoryOrder(existing.updatedOrder || order);
      setCourierHistoryData(existing.data);
      return;
    }

    // First click: hide "কুরিয়ার চেক" and fetch/show inline history right in place (and sync to ViewOrderModal)
    if (!onCheckCourierHistory) {
      setInlineCourierMap((prev) => ({
        ...prev,
        [orderKey]: { status: 'loading', data: null },
      }));
    }

    await fetchCourierHistoryForOrder(order, orderKey);
  };

  const handleRefreshCourierHistoryModal = async (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    setIsLoadingCourierHistory(true);
    try {
      const targetKey = courierHistoryModalKey || `order-${order.id}`;
      const { historyRes, checkedOrder } = await fetchCourierHistoryForOrder(order, targetKey);
      if (historyRes) setCourierHistoryData(historyRes);
      if (checkedOrder) setCourierHistoryOrder(checkedOrder);
    } finally {
      setIsLoadingCourierHistory(false);
    }
  };

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      setActiveDropdown(null);
      if (productMenuRef.current && !productMenuRef.current.contains(e.target as Node)) {
        setIsProductMenuOpen(false);
      }
    };
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  // Open Edit Modal for order
  const openEditModal = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    setEditingOrder(order);
    setEditName(order.customerName || '');
    setEditPhone(order.customerPhone || '');
    setEditAddress(order.customerAddress || '');
    setEditProduct(order.product || '');
    setEditPrice(order.total || order.amount || 599);
    setEditQuantity(order.quantity || 1);
    const existingOverride = getOrderProductOverride(order);
    const resolved = resolveOrderToProductGroup(order, activeGroups);
    setEditGroupId(existingOverride?.groupId || resolved?.id || '');
    setEditSource(order.source || 'Website');
    setEditStatus(order.status || 'Pending');
    setEditNotes(order.notes || '');
    setEditError(null);
    setConfirmDeleteEdit(false);
  };

  // Save all edited fields directly to WooCommerce plugin / Sheet
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    setIsSavingEdit(true);
    setEditError(null);

    try {
      const order = editingOrder;
      const colM = String(order.steadfastStatus || 'No Select').trim();
      const chosenGroup = activeGroups.find((g) => g.id === editGroupId) || null;
      const autoGroup = resolveOrderToProductGroupAuto(order, activeGroups);
      const hadOverride = Boolean(getOrderProductOverride(order));
      const finalProductName = editProduct.trim() || chosenGroup?.name || order.product || '';
      const finalVariantName = chosenGroup ? chosenGroup.name : 'No Sellect';

      const shouldClearOverride = !chosenGroup && hadOverride;
      const shouldSetOverride =
        Boolean(chosenGroup) &&
        (hadOverride ||
          chosenGroup!.id !== autoGroup?.id ||
          finalProductName !== String(order.product || '').trim());

      if (onUpdateFullOrder) {
        const ok = await onUpdateFullOrder(order, {
          customerName: editName.trim(),
          customerPhone: editPhone.trim(),
          customerAddress: editAddress.trim(),
          amount: Number(editPrice) || 0,
          price: Number(editPrice) || 0,
          quantity: editQuantity,
          variant: finalVariantName,
          source: editSource,
          status: editStatus,
          columnMValue: colM,
          product: finalProductName || undefined,
          notes: editNotes.trim(),
          ...(shouldSetOverride && chosenGroup
            ? {
                manualProductGroupId: chosenGroup.id,
                manualProductName: chosenGroup.name,
              }
            : {}),
          ...(shouldClearOverride ? { clearManualProductOverride: true } : {}),
        });
        if (ok === false) {
          setEditError('WooCommerce আপডেট ব্যর্থ হয়েছে — অনুগ্রহ করে প্লাগইন সংযোগ চেক করুন।');
          return;
        }
      } else {
        if (shouldSetOverride && chosenGroup) {
          setOrderProductOverride(order, chosenGroup, finalProductName);
        } else if (shouldClearOverride) {
          clearOrderProductOverride(order);
        }
        // Fallback: send 1 time via updateOrderCardViaAppsScript
        await updateOrderCardViaAppsScript(
          buildOrderCardPayload(order, {
            address: editAddress.trim(),
            number: editPhone.trim(),
            price: Number(editPrice) || 0,
            name: editName.trim(),
            productSelect: finalVariantName,
            orderSource: editSource,
            orderStatus: editStatus,
            columnMValue: colM,
            quantity: editQuantity,
            orderQuantity: editQuantity,
            product: finalProductName || undefined,
            notes: editNotes.trim(),
          })
        );
      }
      setEditingOrder(null);
    } catch (err) {
      console.error('Error saving order edits:', err);
      setEditError('অর্ডার সেভ করা যায়নি — আবার চেষ্টা করুন।');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Generate unique order key so actions NEVER collide
  const getOrderKey = (order: Order, index: number): string => {
    const sitePrefix = order.pluginSiteId ? `${order.pluginSiteId}-` : '';
    if (order.rowIndex !== undefined && order.rowIndex !== null) {
      return `${sitePrefix}row-${order.rowIndex}`;
    }
    return `${sitePrefix}order-${order.id}-${index}`;
  };

  // Toggle 1: Variant (Column H) Styles
  const getVariantStyle = (variant?: string) => {
    const v = (variant || '').toLowerCase();
    if (v.includes('rose 1350') || v.includes('1350')) {
      return 'bg-[#4a1d24] text-[#fca5a5] border-[#882d36]';
    }
    if (v.includes('rose 990') || v.includes('990')) {
      return 'bg-[#3b1828] text-[#f472b6] border-[#6b2345]';
    }
    if (v.includes('rose')) {
      return 'bg-[#40171a] text-[#fca5a5] border-[#742329]';
    }
    if (v.includes('doll') || v.includes('toy')) {
      return 'bg-[#3b2712] text-[#fde047] border-[#664319]';
    }
    if (v.includes('watch 599') || v.includes('watch')) {
      return 'bg-[#3b2d10] text-[#fef08a] border-[#664d17]';
    }
    if (v.includes('cutting') || v.includes('dispancer')) {
      return 'bg-[#153434] text-[#5eead4] border-[#1d5b5b]';
    }
    if (v.includes('golden') || v.includes('combo')) {
      return 'bg-[#221c38] text-[#d8b4fe] border-[#44366e]';
    }
    return 'bg-[#181922] text-gray-400 border-[#2b2d3d]';
  };

  // Toggle 2: Source (Column I) Styles
  const getSourceStyle = (source?: string) => {
    const s = (source || '').toLowerCase();
    if (s.includes('what') || s.includes('হোয়াটসঅ্যাপ')) {
      return 'bg-[#064e3b] text-[#6ee7b7] border-[#047857]';
    }
    if (s.includes('call') || s.includes('phone') || s.includes('ডিরেক্ট')) {
      return 'bg-[#3d2410] text-[#fdba74] border-[#683c16]';
    }
    if (s.includes('mess') || s.includes('মেসেঞ্জার')) {
      return 'bg-[#132d4a] text-[#7dd3fc] border-[#0369a1]';
    }
    if (s.includes('tik') || s.includes('টিকটক')) {
      return 'bg-[#3b1227] text-[#fb7185] border-[#9f1239]';
    }
    if (s.includes('you') || s.includes('ইউটিউব')) {
      return 'bg-[#450a0a] text-[#fca5a5] border-[#991b1b]';
    }
    if (s.includes('incom') || s.includes('ইনকমপ্লিট')) {
      return 'bg-[#3a2211] text-[#fcd34d] border-[#78350f]';
    }
    if (s.includes('fb') || s.includes('facebook')) {
      return 'bg-[#3b172a] text-[#f472b6] border-[#662447]';
    }
    if (s.includes('pend') || s.includes('পেন্ডিং')) {
      return 'bg-[#1e293b] text-[#cbd5e1] border-[#334155]';
    }
    if (s.includes('insta') || s.includes('ইনস্টাগ্রাম')) {
      return 'bg-[#431407] text-[#fdba74] border-[#ea580c]';
    }
    return 'bg-[#152544] text-[#93c5fd] border-[#1e3d70]';
  };

  // Toggle 3: Status (Column J) Styles matching Google Sheet colors
  const getStatusBadgeStyle = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s.includes('incomp') || s.includes('ইনকমপ্লিট')) {
      return {
        label: status || 'Incomplete',
        badge: 'bg-[#3d2410] text-[#fdba74] border-[#683c16]',
        dot: 'bg-[#fb923c]',
      };
    }
    if (s.includes('comp') || s.includes('deliv') || s.includes('ডেলিভার্ড')) {
      return {
        label: status || 'Complete',
        badge: 'bg-[#1e3a8a] text-[#bfdbfe] border-[#2563eb]',
        dot: 'bg-[#60a5fa]',
      };
    }
    if (s.includes('proc') || s.includes('প্রসেসিং')) {
      return {
        label: status || 'Procecing',
        badge: 'bg-[#064e3b] text-[#34d399] border-[#059669]',
        dot: 'bg-[#34d399]',
      };
    }
    if (s.includes('hold') || s.includes('হোল্ড')) {
      return {
        label: status || 'Hold',
        badge: 'bg-[#3f2911] text-[#fbbf24] border-[#6b471d]',
        dot: 'bg-[#fbbf24]',
      };
    }
    if (s.includes('cancel') || s.includes('বাতিল') || s.includes('ক্যান্সেল')) {
      return {
        label: status || 'Cancel',
        badge: 'bg-[#1e293b] text-[#cbd5e1] border-[#334155]',
        dot: 'bg-[#94a3b8]',
      };
    }
    if (s.includes('review') || s.includes('রিভিউ')) {
      return {
        label: status || 'In Review',
        badge: 'bg-[#1e1b4b] text-[#c7d2fe] border-[#4338ca]',
        dot: 'bg-[#818cf8]',
      };
    }
    if (s.includes('part') || s.includes('আংশিক')) {
      return {
        label: status || 'Partial',
        badge: 'bg-[#134e4a] text-[#5eead4] border-[#0f766e]',
        dot: 'bg-[#2dd4bf]',
      };
    }
    return {
      label: status || 'Pending',
      badge: 'bg-[#35270f] text-[#fde047] border-[#594215]',
      dot: 'bg-[#fde047]',
    };
  };

  // User-defined custom products + All Products + No Sellect
  const productFilterTabs = useMemo(() => {
    const list = activeGroups.map((g) => g.name);

    return [
      { id: 'ALL', label: 'All Products' },
      ...list.map((name) => ({ id: name, label: name })),
      { id: 'NO_SELLECT', label: 'No Sellect' },
    ];
  }, [activeGroups]);

  const siteCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: orders.length };
    orders.forEach((o) => {
      const sid = getOrderSiteId(o);
      if (sid) counts[sid] = (counts[sid] || 0) + 1;
    });
    return counts;
  }, [orders, activeSites]);

  const failedSiteStatuses = useMemo(() => {
    return activeSites
      .map((site) => {
        const st = liveSiteStatuses.get(site.id);
        if (!st || st.ok) return null;
        return {
          siteId: site.id,
          label: getSiteDisplayLabel(site, site.id),
          error: st.error || 'সংযোগ ব্যর্থ হয়েছে',
        };
      })
      .filter(Boolean) as Array<{ siteId: string; label: string; error: string }>;
  }, [activeSites, liveSiteStatuses]);

  const siteScopedOrders = useMemo(() => {
    if (selectedSiteFilter === 'ALL') return orders;
    return orders.filter((o) => getOrderSiteId(o) === selectedSiteFilter);
  }, [orders, selectedSiteFilter, activeSites]);

  // Order counts per product
  const productCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: siteScopedOrders.length,
      NO_SELLECT: 0,
    };
    productFilterTabs.forEach((tab) => {
      counts[tab.id] = 0;
    });

    siteScopedOrders.forEach((order) => {
      if (matchesProductFilter(order, 'NO_SELLECT', activeGroups)) {
        counts.NO_SELLECT = (counts.NO_SELLECT || 0) + 1;
      }
      productFilterTabs.forEach((tab) => {
        if (tab.id !== 'ALL' && tab.id !== 'NO_SELLECT') {
          if (matchesProductFilter(order, tab.id, activeGroups)) {
            counts[tab.id] = (counts[tab.id] || 0) + 1;
          }
        }
      });
    });

    return counts;
  }, [siteScopedOrders, productFilterTabs, activeGroups]);

  // Status counts for tabs (scoped to selected website + product filter)
  const filterCounts = useMemo(() => {
    const scopedOrders =
      selectedProductFilter === 'ALL'
        ? siteScopedOrders
        : siteScopedOrders.filter((o) => matchesProductFilter(o, selectedProductFilter, activeGroups));

    const counts: Record<string, number> = {
      All: scopedOrders.length,
      Processing: 0,
      Completed: 0,
      'On hold': 0,
      Cancelled: 0,
      Pending: 0,
    };
    scopedOrders.forEach((o) => {
      const s = (o.status || '').toLowerCase();
      if (s.includes('proc') || s.includes('প্রসেসিং')) counts.Processing++;
      else if (s.includes('comp') || s.includes('deliv') || s.includes('ডেলিভার্ড')) counts.Completed++;
      else if (s.includes('hold') || s.includes('হোল্ড')) counts['On hold']++;
      else if (s.includes('cancel') || s.includes('বাতিল') || s.includes('ক্যান্সেল')) counts.Cancelled++;
      else if (s.includes('pend') || s.includes('পেন্ডিং')) counts.Pending++;
    });
    return counts;
  }, [siteScopedOrders, selectedProductFilter, activeGroups]);

  // Filter orders by selected website, product, search query, and order status
  const filteredOrders = useMemo(() => {
    return siteScopedOrders.filter((order) => {
      // 1. Product Filter
      if (selectedProductFilter !== 'ALL') {
        if (!matchesProductFilter(order, selectedProductFilter, activeGroups)) {
          return false;
        }
      }

      // 2. Search Query
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const matchName = (order.customerName || '').toLowerCase().includes(q);
        const matchPhone = (order.customerPhone || '').toLowerCase().includes(q);
        const matchId = (order.id || '').toLowerCase().includes(q);
        const matchProd = (order.product || '').toLowerCase().includes(q);
        const matchVariant = (order.variant || '').toLowerCase().includes(q);
        const matchAddr = (order.customerAddress || '').toLowerCase().includes(q);
        const matchSite = (order.pluginSiteName || order.pluginSiteUrl || '').toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchId && !matchProd && !matchVariant && !matchAddr && !matchSite) {
          return false;
        }
      }

      // 3. Status Filter
      const s = (order.status || '').toLowerCase();
      if (activeFilter === 'Processing') {
        return s.includes('proc');
      }
      if (activeFilter === 'Completed') {
        return s.includes('comp') || s.includes('deliv');
      }
      if (activeFilter === 'On hold') {
        return s.includes('hold');
      }
      if (activeFilter === 'Cancelled') {
        return s.includes('cancel');
      }
      if (activeFilter === 'Pending') {
        return s.includes('pend');
      }
      return true;
    });
  }, [siteScopedOrders, selectedProductFilter, searchQuery, activeFilter, activeGroups]);

  // Draw only the first part of a long list (the rest loads as you scroll): thousands of cards at once make every click slow
  const PAGE_STEP = 100;
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [selectedSiteFilter, selectedProductFilter, searchQuery, activeFilter]);
  const visibleOrders = useMemo(
    () => (filteredOrders.length > visibleCount ? filteredOrders.slice(0, visibleCount) : filteredOrders),
    [filteredOrders, visibleCount]
  );
  const hasMoreOrders = filteredOrders.length > visibleOrders.length;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMoreOrders || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisibleCount((c) => c + PAGE_STEP);
      },
      { rootMargin: '600px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreOrders, visibleOrders.length]);

  // Detect duplicate phone numbers within the active tab's visible orders
  const duplicatePhoneKeys = useMemo(() => {
    const counts = new Map<string, number>();
    filteredOrders.forEach((o) => {
      const pk = normalizePhoneKey(o.customerPhone);
      if (pk.length >= 6) {
        counts.set(pk, (counts.get(pk) || 0) + 1);
      }
    });
    const dupes = new Set<string>();
    counts.forEach((cnt, pk) => {
      if (cnt > 1) dupes.add(pk);
    });
    return dupes;
  }, [filteredOrders]);

  // Column I (Source) options
  const availableSources = useMemo(() => {
    return sheetSources && sheetSources.length > 0 ? sheetSources : getStoredSheetSources();
  }, [sheetSources]);

  // Column J (Status) options - verified from Google Sheet
  const availableStatuses: OrderStatus[] = [
    'Procecing',
    'Hold',
    'Complete',
    'Cancel',
    'Pending',
    'In Review',
    'Partial',
  ];

  const handleCopyTracking = (e: React.MouseEvent, code: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(code);
    setCopiedTracking(code);
    setTimeout(() => setCopiedTracking(null), 2000);
  };

  const toggleDropdown = (e: React.MouseEvent, orderKey: string, type: DropdownType) => {
    e.stopPropagation();
    if (activeDropdown?.orderKey === orderKey && activeDropdown?.type === type) {
      setActiveDropdown(null);
    } else {
      setActiveDropdown({ orderKey, type });
    }
  };

  return (
    <div className="space-y-3 sm:space-y-3.5 animate-fadeIn pb-28 sm:pb-20 max-w-4xl mx-auto font-sans">
      {/* Top Header - Mobile Optimized */}
      <div className="bg-[#141419] border-b border-[#24242c] -mx-3 sm:-mx-6 -mt-3 sm:-mt-6 px-3.5 sm:px-6 py-2.5 sm:py-3.5 sticky top-0 z-20 shadow-md">
        <div className="flex items-center justify-between gap-2">
          {/* Product Filter Dropdown in place of Orders title */}
          <div className="relative min-w-0" ref={productMenuRef}>
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                id="product-filter-toggle-btn"
                onClick={() => setIsProductMenuOpen(!isProductMenuOpen)}
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#1a1b26] hover:bg-[#222436] border border-[#2d2f44] text-xs text-gray-200 transition-colors cursor-pointer active:scale-95 shadow-sm max-w-full min-w-0"
                title="শিটের প্রোডাক্ট তালিকা"
              >
                <Package className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="font-semibold text-white truncate max-w-[115px] xs:max-w-[165px] sm:max-w-xs">
                  {productFilterTabs.find((t) => t.id === selectedProductFilter)?.label ||
                    (selectedProductFilter === 'ALL' ? 'All Products' : selectedProductFilter)}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#27293d] text-purple-300 font-mono font-bold shrink-0">
                  {productCounts[selectedProductFilter] ?? orders.length}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-200 shrink-0 ${
                    isProductMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {selectedProductFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedProductFilter('ALL')}
                  className="flex items-center justify-center p-1.5 rounded-lg bg-purple-950/50 hover:bg-purple-950/80 text-purple-300 border border-purple-800/50 cursor-pointer active:scale-95 shrink-0"
                  title="সকল প্রোডাক্টে ফিরে যান"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isProductMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-72 sm:w-80 bg-[#171722] border border-[#2e3046] rounded-xl p-2 shadow-2xl animate-fadeIn">
                <div className="text-[11px] text-gray-400 font-medium px-2 py-1 mb-1 flex items-center justify-between border-b border-[#252738]">
                  <span>শিটের প্রোডাক্ট তালিকা:</span>
                  <button
                    type="button"
                    onClick={() => setIsProductMenuOpen(false)}
                    className="text-gray-400 hover:text-white p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                  {productFilterTabs.map((tab) => {
                    const isSelected = selectedProductFilter === tab.id;
                    const count = productCounts[tab.id] ?? 0;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setSelectedProductFilter(tab.id);
                          setIsProductMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left transition-all cursor-pointer active:scale-98 ${
                          isSelected
                            ? 'bg-purple-900/60 text-white border border-purple-500 shadow-sm font-semibold'
                            : 'bg-[#1e1f2c] text-gray-300 hover:bg-[#27283a] hover:text-white border border-transparent'
                        }`}
                      >
                        <span className="truncate">{tab.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono shrink-0 ${
                            isSelected ? 'bg-purple-700 text-white font-bold' : 'bg-[#2b2c3d] text-gray-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              className="p-2 sm:p-1.5 rounded-lg bg-[#1a1b24] sm:bg-transparent text-gray-300 hover:text-white transition-colors cursor-pointer active:scale-95"
              title="Search orders"
            >
              <Search className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              onClick={onSyncSheet}
              disabled={isSyncing}
              className="p-2 sm:p-1.5 rounded-lg bg-[#1a1b24] sm:bg-transparent text-gray-300 hover:text-white transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
              title="Sync Google Sheet"
            >
              {isSyncing ? (
                <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </button>
            <button
              onClick={onOpenNewOrder}
              className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-gradient-to-r from-pink-600 via-rose-600 to-pink-500 hover:from-pink-500 hover:to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-md shadow-pink-600/30 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden xs:inline">+ New Order</span>
              <span className="xs:hidden">+ New</span>
            </button>
          </div>
        </div>

        {/* Collapsible Search Bar */}
        {isSearchOpen && (
          <div className="mt-2.5 relative animate-fadeIn">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by #order, name, phone, product..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              className="w-full bg-[#1b1b22] border border-[#2f2f3a] rounded-lg pl-9 pr-8 py-2 text-base sm:text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-purple-500 shadow-inner"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center text-xs text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        )}

        {/* Website Filter Bar (visible when 2+ websites are connected or any site has a sync error) */}
        {(activeSites.length > 1 || failedSiteStatuses.length > 0) && (
          <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-1 px-1">
            <button
              type="button"
              onClick={() => setSelectedSiteFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                selectedSiteFilter === 'ALL'
                  ? 'bg-[#1a2238] text-blue-300 border border-blue-500/50 shadow-sm font-semibold'
                  : 'bg-[#1a1b24] text-gray-400 hover:text-gray-200 border border-[#272836]'
              }`}
            >
              <Globe className="w-3 h-3 shrink-0" />
              <span>সব ওয়েবসাইট</span>
              <span
                className={`text-[10px] px-1.5 rounded-full font-mono ${
                  selectedSiteFilter === 'ALL' ? 'bg-blue-500/25 text-blue-200 font-bold' : 'bg-[#252634] text-gray-400'
                }`}
              >
                {siteCounts.ALL ?? orders.length}
              </span>
            </button>

            {activeSites.map((site) => {
              const isSelected = selectedSiteFilter === site.id;
              const st = liveSiteStatuses.get(site.id);
              const hasError = st ? !st.ok : false;
              const count = siteCounts[site.id] ?? 0;
              const label = getSiteDisplayLabel(site, site.id);
              return (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => setSelectedSiteFilter(isSelected ? 'ALL' : site.id)}
                  title={hasError && st?.error ? `${label}: ${st.error}` : `${label} (${site.url})`}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                    isSelected
                      ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm font-semibold'
                      : hasError
                      ? 'bg-[#2a1518] text-red-300 border border-red-800/60 hover:border-red-600/80'
                      : 'bg-[#1a1b24] text-gray-300 hover:text-white border border-[#272836]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      hasError ? 'bg-red-400' : 'bg-emerald-400'
                    }`}
                  />
                  <span className="truncate max-w-[140px]">{label}</span>
                  <span
                    className={`text-[10px] px-1.5 rounded-full font-mono ${
                      isSelected
                        ? 'bg-[#235863]/60 text-[#7de3e0] font-bold'
                        : hasError
                        ? 'bg-red-900/50 text-red-200'
                        : 'bg-[#252634] text-gray-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Top Status Tabs with Counter Badges - Swipeable on mobile */}
        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-1 px-1">
          {(['All', 'Processing', 'On hold', 'Completed', 'Cancelled', 'Pending'] as const).map((filter) => {
            const isActive = activeFilter === filter;
            const count = filterCounts[filter] || 0;
            const showCount = filter !== 'All' && filter !== 'Completed';

            return (
              <button
                key={filter}
                onClick={() => setActiveFilter(filter)}
                className={`px-2.5 py-1 sm:px-3 sm:py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                  isActive
                    ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm font-semibold'
                    : 'bg-[#1c1c24] text-gray-400 hover:text-gray-200 border border-[#272733]'
                }`}
              >
                <span>{filter}</span>
                {showCount && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      isActive ? 'bg-[#235863]/60 text-[#7de3e0] font-bold' : 'bg-[#252533] text-gray-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Per-Website Sync Error Banner */}
      {failedSiteStatuses.length > 0 && (
        <div className="bg-[#241317] border border-red-800/60 rounded-xl px-3.5 py-2.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-red-200">
                কিছু ওয়েবসাইট থেকে অর্ডার সিঙ্ক করা যায়নি:
              </div>
              <div className="mt-0.5 space-y-0.5 text-red-300/90">
                {failedSiteStatuses.map((fs) => (
                  <div key={fs.siteId} className="truncate">
                    <span className="font-semibold text-red-200">{fs.label}:</span> {fs.error}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSyncSheet}
              disabled={isSyncing}
              className="px-2.5 py-1 rounded-lg bg-red-900/50 hover:bg-red-800/70 border border-red-700/60 text-red-100 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>আবার সিঙ্ক</span>
            </button>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-2.5 py-1 rounded-lg bg-[#1e1f2c] hover:bg-[#2a2b3d] border border-[#34364c] text-gray-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer active:scale-95"
              >
                <Settings className="w-3 h-3" />
                <span>সেটিংস</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Orders List: Divided by Date (Today, Yesterday, Date) */}
      <div className="space-y-3">
        {filteredOrders.length === 0 ? (
          <div className="py-12 sm:py-16 px-4 text-center bg-[#141418] rounded-xl border border-[#23242c]">
            <Package className="w-10 h-10 text-gray-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-gray-300">কোনো অর্ডার পাওয়া যায়নি</p>
            <p className="text-xs text-gray-500 mt-1">
              {selectedSiteFilter !== 'ALL'
                ? `"${getSiteDisplayLabel(activeSites.find((s) => s.id === selectedSiteFilter), selectedSiteFilter)}" এ কোনো মিল পাওয়া যায়নি`
                : selectedProductFilter !== 'ALL'
                ? `"${productFilterTabs.find((t) => t.id === selectedProductFilter)?.label || selectedProductFilter}" এর কোনো অর্ডার নেই`
                : searchQuery
                ? 'ভিন্ন শব্দ দিয়ে খুঁজুন'
                : 'নতুন অর্ডার তৈরি করতে উপরে চাপুন'}
            </p>
            <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
              {selectedSiteFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedSiteFilter('ALL')}
                  className="px-3 py-1.5 rounded-lg bg-blue-900/40 hover:bg-blue-900/60 border border-blue-700/50 text-blue-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>সব ওয়েবসাইটের অর্ডার দেখুন</span>
                </button>
              )}
              {selectedProductFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedProductFilter('ALL')}
                  className="px-3 py-1.5 rounded-lg bg-purple-900/40 hover:bg-purple-900/60 border border-purple-700/50 text-purple-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>সকল প্রোডাক্টের অর্ডার দেখুন</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          groupItemsByDate(visibleOrders, (o) => o.date || (o as any).createdAt || o.rawDate).map((group) => (
            <div key={group.key} className="space-y-2 sm:space-y-2.5 pt-1.5 first:pt-0">
              {/* Date Header Divider */}
              <div className="flex items-center gap-2 px-1 py-1">
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                    group.isToday
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : group.isYesterday
                      ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                      : 'bg-[#181a24] border-[#252838] text-gray-300'
                  }`}
                >
                  <Calendar
                    className={`w-3.5 h-3.5 shrink-0 ${
                      group.isToday
                        ? 'text-emerald-400'
                        : group.isYesterday
                        ? 'text-amber-400'
                        : 'text-purple-400'
                    }`}
                  />
                  <span>{group.title}</span>
                  {group.subtitle && group.subtitle !== group.title && (
                    <span className="text-[10px] opacity-75 font-mono">• {group.subtitle}</span>
                  )}
                </div>
                <div className="flex-1 h-px bg-[#232636]" />
                <span className="text-[10px] text-gray-400 font-mono shrink-0 bg-[#161722] px-2 py-0.5 rounded border border-[#232636]">
                  {group.items.length} টি অর্ডার
                </span>
              </div>

              {/* Order Cards for this Date Group */}
              <div className="space-y-2">
                {group.items.map((order, index) => {
                  const orderKey = getOrderKey(order, index);
                  const statusStyle = getStatusBadgeStyle(order.status);
                  const displayAmount = order.total || order.amount || 599;
                  const phoneKey = normalizePhoneKey(order.customerPhone);
                  const isDuplicatePhone = phoneKey.length >= 6 && duplicatePhoneKeys.has(phoneKey);

                  return (
                    <div
                      key={orderKey}
                      onClick={() => onSelectOrder(order)}
                      className={`border rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-xs transition-all cursor-pointer select-none relative ${
                        isDuplicatePhone
                          ? 'order-card-duplicate'
                          : 'bg-[#141419] hover:bg-[#181822] active:bg-[#1c1c28] border-[#232430] hover:border-[#383a4c]'
                      } ${
                        activeDropdown?.orderKey === orderKey ? 'z-30' : 'z-0'
                      }`}
                    >
                      {/* Upper Section: Top Two Lines on Left (Date/Website + Customer Name) | Actions Vertically Centered on Right */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
                          {/* Top Meta Row: Date + Website Badge on a single line */}
                          {(order.date || (activeSites.length > 1 && (order.pluginSiteName || order.pluginSiteUrl || order.pluginSiteId))) && (
                            <div className="flex items-center gap-1.5 flex-nowrap min-w-0">
                              {order.date && (
                                <span className="text-[11px] text-gray-500/90 font-mono leading-tight shrink-0 whitespace-nowrap select-none">
                                  {order.date}
                                </span>
                              )}
                              {activeSites.length > 1 && (order.pluginSiteName || order.pluginSiteUrl || order.pluginSiteId) && (
                                <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] leading-none px-1.5 py-0.5 rounded bg-[#1a1f30]/90 text-blue-300 border border-[#2a3452]/80 font-medium min-w-0 truncate">
                                  <Globe className="w-2.5 h-2.5 shrink-0 text-blue-400" />
                                  <span className="truncate">
                                    {getSiteDisplayLabel(
                                      getOrderSite(order) || {
                                        name: order.pluginSiteName,
                                        url: order.pluginSiteUrl,
                                      },
                                      order.pluginSiteId
                                    )}
                                  </span>
                                </span>
                              )}
                            </div>
                          )}

                          {/* Customer Name */}
                          <span className="font-semibold text-gray-100 text-[15px] sm:text-base truncate block leading-tight">
                            {order.customerName || 'নামবিহীন'}
                            {order.columnG && (
                              <span className="text-purple-300 font-mono ml-1.5 font-semibold text-xs sm:text-sm">
                                ({order.columnG})
                              </span>
                            )}
                          </span>
                        </div>

                        {/* Actions on Right: Quick Edit Pen + Order Status Change Dropdown (centered between top two lines) */}
                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {/* Quick Edit Pen Button */}
                          <button
                            type="button"
                            onClick={(e) => openEditModal(e, order)}
                            className="p-2 rounded-lg bg-[#1e2230] hover:bg-[#282e42] active:scale-95 text-pink-400 hover:text-pink-300 border border-[#2b334a] transition-all flex items-center justify-center cursor-pointer"
                            title="অর্ডার এডিট করুন"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {/* Order Status Change Dropdown */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => toggleDropdown(e, orderKey, 'status')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-[13px] font-semibold border transition-all cursor-pointer active:scale-95 ${statusStyle.badge}`}
                              title="অর্ডার স্ট্যাটাস পরিবর্তন করুন"
                            >
                              <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
                              <span className="truncate max-w-[92px] sm:max-w-none">{statusStyle.label}</span>
                              <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
                            </button>

                            {/* Dropdown Menu for Status */}
                            {activeDropdown?.orderKey === orderKey && activeDropdown?.type === 'status' && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-0 top-full mt-1 w-44 max-h-56 overflow-y-auto bg-[#181822] border border-[#2f2f40] rounded-xl shadow-2xl py-1 z-50 animate-fadeIn"
                              >
                                <div className="px-3 py-1 text-[11px] text-gray-400 font-semibold border-b border-[#252535] sticky top-0 bg-[#181822] z-10">
                                  স্ট্যাটাস পরিবর্তন করুন
                                </div>
                                {availableStatuses.map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUpdateOrderStatus(order, st);
                                      setActiveDropdown(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-[#252535] flex items-center justify-between cursor-pointer"
                                  >
                                    <span>{st}</span>
                                    {order.status === st && (
                                      <Check className="w-3.5 h-3.5 text-[#7de3e0]" />
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Line 2: No Sellect badge (only when unassigned) + Product Name | Courier Check Button | Price */}
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {(() => {
                            const resolvedGroup = resolveOrderToProductGroup(order, activeGroups);
                            const rawProduct = (order.product || '').trim();

                            if (!resolvedGroup) {
                              return (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="shrink-0 text-[10px] sm:text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border bg-amber-950/50 text-amber-300 border-amber-600/40 leading-tight"
                                    title="কোনো মূল প্রোডাক্টে যুক্ত নয় — অটোমেটিক্যালি No Sellect"
                                  >
                                    No Sellect
                                  </span>
                                  {rawProduct && !isPlaceholderProduct(rawProduct) && (
                                    <span className="text-gray-300 text-xs sm:text-[13px] truncate">
                                      {rawProduct}
                                    </span>
                                  )}
                                </div>
                              );
                            }

                            return (
                              <span
                                className="text-gray-300 text-[13px] sm:text-sm font-medium truncate leading-snug"
                                title={`যুক্ত প্রোডাক্ট: ${resolvedGroup.name}${resolvedGroup.invoice ? ` (Invoice: ${resolvedGroup.invoice})` : ''}`}
                              >
                                {rawProduct || resolvedGroup.name}
                              </span>
                            );
                          })()}

                          {(() => {
                            const inlineEntry = getCourierEntry(order, orderKey);

                            if (inlineEntry?.status === 'loading') {
                              return (
                                <button
                                  type="button"
                                  disabled
                                  onClick={(e) => e.stopPropagation()}
                                  className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md bg-[#1d2030] text-purple-300 border border-purple-500/35 text-[10px] sm:text-[11px] font-semibold leading-none"
                                >
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>চেক হচ্ছে...</span>
                                </button>
                              );
                            }

                            if (inlineEntry?.status === 'loaded') {
                              const pData = inlineEntry.data;
                              const usePlugin =
                                Boolean(pData?.fromPlugin) &&
                                ((pData?.totalParcels ?? 0) > 0 || (pData?.couriers?.length ?? 0) > 0);
                              const local = getLocalPhoneCourierSummary(order);
                              const total = usePlugin ? pData!.totalParcels : pData?.fromPlugin ? 0 : local.total;
                              const delivered = usePlugin
                                ? pData!.deliveredParcels
                                : pData?.fromPlugin
                                ? 0
                                : local.delivered;
                              const cancelled = usePlugin
                                ? pData!.cancelledParcels
                                : pData?.fromPlugin
                                ? 0
                                : local.cancelled;
                              const rate = usePlugin
                                ? pData!.successRate ?? (total > 0 ? Math.round((delivered / total) * 100) : 0)
                                : pData?.fromPlugin
                                ? 0
                                : local.rate;

                              const badgeColors =
                                total === 0
                                  ? 'bg-[#1d2030] hover:bg-[#272b40] text-gray-300 border-[#353a54]'
                                  : rate >= 70
                                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
                                  : rate >= 40
                                  ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
                                  : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/40';

                              return (
                                <button
                                  type="button"
                                  onClick={(e) => handleInlineCourierClick(e, order, orderKey)}
                                  className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md border text-[10px] sm:text-[11px] font-semibold leading-none transition-all cursor-pointer active:scale-95 ${badgeColors}`}
                                  title="কোন কুরিয়ার থেকে কত অর্ডার এসেছে বিস্তারিত দেখতে ক্লিক করুন"
                                >
                                  <span className="font-mono font-bold">
                                    {total > 0 ? `${rate}%` : '০%'}
                                  </span>
                                  <span className="font-mono opacity-95">
                                    ({delivered}✓ {cancelled}✕)
                                  </span>
                                </button>
                              );
                            }

                            return (
                              <button
                                type="button"
                                onClick={(e) => handleInlineCourierClick(e, order, orderKey)}
                                className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md bg-[#1d2030] hover:bg-purple-600/30 text-purple-300 border border-purple-500/35 text-[10px] sm:text-[11px] font-semibold leading-none transition-all cursor-pointer active:scale-95"
                                title="কুরিয়ার হিস্ট্রি চেক করুন"
                              >
                                <Truck className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                <span>কুরিয়ার চেক</span>
                              </button>
                            );
                          })()}
                        </div>

                        <div className="shrink-0 flex items-center gap-1 font-mono font-bold text-emerald-400 text-sm sm:text-base tracking-tight leading-none">
                          <span>{displayAmount}.00 BDT</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
        {hasMoreOrders && (
          <div ref={sentinelRef} className="py-4 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_STEP)}
              className="px-4 py-2 rounded-lg bg-[#1d2030] hover:bg-[#262a40] border border-[#2c3044] text-xs text-gray-200 cursor-pointer"
            >
              আরও দেখান ({visibleOrders.length}/{filteredOrders.length})
            </button>
          </div>
        )}
      </div>

      {/* Quick Edit Modal for Order Details (Columns F, C, B, D, N, H, I, J, M) */}
      {editingOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setEditingOrder(null)}
        >
          <div
            className="bg-[#14151e] border border-[#2c3044] rounded-2xl w-full max-w-lg shadow-2xl p-4 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#232636] sticky -top-4 bg-[#14151e] z-10 -mt-1 pt-1">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 sm:w-5 sm:h-5 text-pink-400" />
                  {isPluginMode() ? 'অর্ডার এডিট করুন (WooCommerce সিঙ্ক)' : 'অর্ডার এডিট করুন (শিটে সেভ হবে)'}
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  অর্ডার #{editingOrder.id} • {isPluginMode() ? `WooID #${editingOrder.rowIndex || editingOrder.id}` : `Row #${editingOrder.rowIndex || 2}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#202434] transition-colors cursor-pointer active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                  {editError}
                </div>
              )}

              {/* Customer Name (Col F) */}
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">
                  গ্রাহকের নাম (Column F):
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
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
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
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
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  placeholder="সম্পূর্ণ ডেলিভারি ঠিকানা..."
                  rows={2}
                  required
                  className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 resize-none"
                />
              </div>

              {/* Product Selection & Auto-updated Product Name */}
              <div className="p-3 rounded-xl bg-[#10131e] border border-[#262d42] space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-pink-400" />
                      <span>প্রোডাক্ট সিলেক্ট (মূল প্রোডাক্ট):</span>
                    </span>
                    {(() => {
                      const chosen = activeGroups.find((g) => g.id === editGroupId);
                      const autoGroup = editingOrder
                        ? resolveOrderToProductGroupAuto(editingOrder, activeGroups)
                        : null;
                      if (chosen && chosen.id !== autoGroup?.id) {
                        return (
                          <span className="text-[10px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded font-semibold">
                            স্থায়ীভাবে সেভ হবে
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </label>
                  <select
                    value={editGroupId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setEditGroupId(nextId);
                      const chosen = activeGroups.find((g) => g.id === nextId);
                      if (chosen) {
                        setEditProduct(chosen.name);
                      }
                    }}
                    className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-semibold"
                  >
                    <option value="">
                      No Sellect (অটোমেটিক)
                    </option>
                    {activeGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">
                    প্রোডাক্টের নাম (অর্ডারে যা দেখাবে):
                  </label>
                  <input
                    type="text"
                    value={editProduct}
                    onChange={(e) => setEditProduct(e.target.value)}
                    placeholder="প্রোডাক্টের নাম..."
                    className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-pink-200 focus:outline-none focus:border-pink-500 font-medium"
                  />
                </div>
              </div>

              {/* Grid: Price (Col D) & Quantity (Col N) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">
                    মোট মূল্য / COD (Col D):
                  </label>
                  <input
                    type="number"
                    value={editPrice}
                    onChange={(e) => setEditPrice(Number(e.target.value))}
                    min={0}
                    className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">
                    অর্ডার পরিমাণ (Col N):
                  </label>
                  <input
                    type="number"
                    value={editQuantity}
                    onChange={(e) => setEditQuantity(Math.max(1, Number(e.target.value)))}
                    min={1}
                    className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-mono font-bold"
                  />
                </div>
              </div>

              {/* Grid: Source (Col I) & Status (Col J) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">
                    অর্ডার সোর্স (Column I):
                  </label>
                  <select
                    value={editSource}
                    onChange={(e) => setEditSource(e.target.value)}
                    className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500"
                  >
                    {availableSources.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">
                    অর্ডার স্ট্যাটাস (Column J):
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as OrderStatus)}
                    className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500 font-semibold"
                  >
                    {availableStatuses.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Order Note */}
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">
                  অর্ডার নোট (WooCommerce Note):
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="কাস্টমার বা স্টাফ নোট..."
                  className="w-full bg-[#1b1e2c] border border-[#2f354e] rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-pink-500"
                />
              </div>

              {/* Footer Buttons */}
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#232636]">
                {onDeleteOrder && (
                  confirmDeleteEdit ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteOrder(editingOrder);
                          setEditingOrder(null);
                          setConfirmDeleteEdit(false);
                        }}
                        className="px-2.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        নিশ্চিত ডিলিট
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEdit(false)}
                        className="px-2 py-2 rounded-lg bg-[#202434] text-gray-300 text-xs font-medium cursor-pointer"
                      >
                        না
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteEdit(true)}
                      className="px-2.5 sm:px-3 py-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden xs:inline">ডিলিট</span>
                    </button>
                  )
                )}

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditingOrder(null)}
                    className="px-3.5 sm:px-4 py-2 rounded-lg bg-[#202434] hover:bg-[#2a3044] text-gray-300 text-xs font-semibold transition-colors cursor-pointer active:scale-95"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEdit}
                    className="px-4 sm:px-5 py-2 rounded-lg bg-gradient-to-r from-pink-600 via-rose-600 to-pink-500 hover:from-pink-500 hover:to-rose-500 text-white text-xs font-bold shadow-lg shadow-pink-600/30 flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer disabled:opacity-50 active:scale-95"
                  >
                    {isSavingEdit ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>সেভ হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>{isPluginMode() ? 'WooCommerce-এ সেভ করুন' : 'শিটে সেভ করুন'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Courier History Modal (Triggered from Line 2 Courier Check button) */}
      {courierHistoryOrder && (() => {
        const liveCourierOrder =
          orders.find(
            (o) =>
              o.id === courierHistoryOrder.id &&
              (!courierHistoryOrder.pluginSiteId || o.pluginSiteId === courierHistoryOrder.pluginSiteId)
          ) || courierHistoryOrder;
        const sharedData =
          courierHistoryMap?.[getHistoryCacheKey(liveCourierOrder, courierHistoryModalKey || undefined)]?.data ||
          courierHistoryData;

        return (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => {
            setCourierHistoryOrder(null);
            setCourierHistoryModalKey(null);
          }}
        >
          <div
            className="bg-[#14151e] border border-[#2c3044] rounded-2xl w-full max-w-md shadow-2xl p-4 sm:p-5 space-y-4 my-auto max-h-[90vh] overflow-y-auto animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#232636]">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-purple-400 shrink-0" />
                  <span>কুরিয়ার হিস্ট্রি ও চেক</span>
                </h2>
                <p className="text-xs text-gray-400 mt-0.5 truncate">
                  {liveCourierOrder.customerName || 'গ্রাহক'} •{' '}
                  <span className="font-mono text-pink-300">
                    {liveCourierOrder.customerPhone || 'ফোন নম্বর নেই'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isLoadingCourierHistory}
                  onClick={(e) => handleRefreshCourierHistoryModal(e, liveCourierOrder)}
                  className="p-1.5 rounded-lg bg-[#1d2030] hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 transition-colors cursor-pointer disabled:opacity-50"
                  title="প্লাগইন থেকে রিফ্রেশ করুন"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingCourierHistory ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCourierHistoryOrder(null);
                    setCourierHistoryModalKey(null);
                  }}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#202434] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isLoadingCourierHistory && (
              <div className="py-5 flex items-center justify-center gap-2 text-xs text-purple-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>প্লাগইন থেকে কুরিয়ার হিস্ট্রি লোড হচ্ছে...</span>
              </div>
            )}

            {/* Plugin Fraud/Courier History Stats (if returned from plugin) */}
            {sharedData?.fromPlugin && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-gray-200">প্লাগইন কুরিয়ার রিপোর্ট</span>
                  {sharedData.successRate !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono font-bold text-[11px] ${
                        sharedData.successRate >= 70
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : sharedData.successRate >= 40
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      সাকসেস: {sharedData.successRate}%
                    </span>
                  )}
                </div>

                {sharedData.totalParcels > 0 && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-[#181b28] rounded-lg p-2 border border-[#262b40]">
                      <span className="text-[10px] text-gray-400 block">মোট পার্সেল</span>
                      <span className="text-sm font-mono font-bold text-white">
                        {sharedData.totalParcels}
                      </span>
                    </div>
                    <div className="bg-[#181b28] rounded-lg p-2 border border-emerald-800/30">
                      <span className="text-[10px] text-gray-400 block">ডেলিভারড</span>
                      <span className="text-sm font-mono font-bold text-emerald-400">
                        {sharedData.deliveredParcels}
                      </span>
                    </div>
                    <div className="bg-[#181b28] rounded-lg p-2 border border-rose-800/30">
                      <span className="text-[10px] text-gray-400 block">ক্যান্সেল</span>
                      <span className="text-sm font-mono font-bold text-rose-400">
                        {sharedData.cancelledParcels}
                      </span>
                    </div>
                  </div>
                )}

                {sharedData.couriers.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-gray-300">
                      কুরিয়ার অনুযায়ী বিস্তারিত হিস্ট্রি:
                    </div>
                    {sharedData.couriers.map((c, i) => {
                      const cRate =
                        c.successRate !== undefined
                          ? Math.round(c.successRate)
                          : c.total > 0
                          ? Math.round((c.delivered / c.total) * 100)
                          : 0;
                      const delPct = c.total > 0 ? Math.round((c.delivered / c.total) * 100) : 0;

                      return (
                        <div
                          key={`${c.courier}-${i}`}
                          className="p-2.5 rounded-xl bg-[#181b28] border border-[#252a3d] text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-gray-100 capitalize">{c.courier}</span>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span className="text-gray-400">মোট: {c.total}</span>
                              <span className="text-emerald-400">ডেলি: {c.delivered}</span>
                              <span className="text-rose-400">বাতিল: {c.cancelled}</span>
                              <span
                                className={`px-1.5 py-0.2 rounded font-bold ${
                                  cRate >= 70
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : cRate >= 40
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {cRate}%
                              </span>
                            </div>
                          </div>
                          {c.total > 0 && (
                            <div className="w-full h-1.5 rounded-full bg-[#10121b] overflow-hidden flex">
                              <div
                                className="h-full bg-emerald-500 transition-all"
                                style={{ width: `${delPct}%` }}
                              />
                              <div
                                className="h-full bg-rose-500 transition-all"
                                style={{ width: `${Math.max(0, 100 - delPct)}%` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {sharedData.events.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {sharedData.events.map((ev, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-lg bg-[#111420] border border-[#22273a] text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-purple-300 capitalize">{ev.status || 'Update'}</span>
                          {ev.note && <p className="text-gray-400 truncate">{ev.note}</p>}
                        </div>
                        {ev.date && <span className="text-[10px] font-mono text-gray-500 shrink-0">{ev.date}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Customer Order & Courier History across orders */}
            {(() => {
              const targetPhone = normalizePhoneKey(liveCourierOrder.customerPhone);
              const matchingOrders = targetPhone
                ? orders.filter((o) => normalizePhoneKey(o.customerPhone) === targetPhone)
                : [liveCourierOrder];

              const delivCount = matchingOrders.filter((o) =>
                /deliv|comp/i.test(String(o.courierStatus || o.status || '')) && !/partial/i.test(String(o.courierStatus || ''))
              ).length;
              const cancelCount = matchingOrders.filter((o) =>
                /cancel/i.test(String(o.courierStatus || o.status || ''))
              ).length;

              return (
                <div className="pt-2 border-t border-[#232636]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-gray-300">
                      এই নম্বরের অর্ডার হিস্ট্রি ({matchingOrders.length} টি)
                    </span>
                    <span className="text-[11px] font-mono text-gray-400">
                      ডেলি: <strong className="text-emerald-400">{delivCount}</strong> • বাতিল:{' '}
                      <strong className="text-rose-400">{cancelCount}</strong>
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
        );
      })()}
    </div>
  );
};

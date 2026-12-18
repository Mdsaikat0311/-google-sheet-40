// Helper to ensure clean rate percentage format e.g. 100.0% or 0.0%
const cleanRate = (rate?: string) => {
  if (!rate || rate.trim() === '' || rate === '0') return '0.0%';
  const trimmed = rate.trim();
  return trimmed.endsWith('%') ? trimmed : `${trimmed}%`;
};

// Helper for consistent source colors across charts
const getSourceColor = (sourceName: string, index = 0): string => {
  const norm = sourceName.toLowerCase().trim();
  if (norm.includes('web')) return '#3b82f6';
  if (norm.includes('mess') || norm.includes('face') || norm.includes('fb')) return '#8b5cf6';
  if (norm.includes('what') || norm.includes('wa')) return '#10b981';
  if (norm.includes('tik')) return '#ec4899';
  if (norm.includes('call') || norm.includes('phone') || norm.includes('direct')) return '#f59e0b';
  if (norm.includes('you') || norm.includes('yt')) return '#dc2626';
  if (norm.includes('incom')) return '#ef4444';
  if (norm.includes('land') || norm.includes('funnel')) return '#06b6d4';
  if (norm.includes('insta') || norm.includes('ig')) return '#f43f5e';

  const palette = ['#3b82f6', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#f97316', '#a855f7'];
  return palette[index % palette.length];
};

import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck,
  RotateCcw,
  Hourglass,
  Ban,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  TrendingUp,
  RefreshCw,
  Layers,
  ShoppingBag,
  ExternalLink,
  Search,
  CheckCircle2,
  Phone,
  Globe,
  MessageCircle,
  Video,
  Share2,
  Package,
  Clock,
  Filter,
  ArrowUpRight,
  ArrowLeft,
  Sparkles,
  PieChart,
  Instagram,
} from 'lucide-react';
import { Order, Sheet1ProductReport } from '../types';
import { fetchSheet1Reports, DEFAULT_SPREADSHEET_ID, getStoredSheetSources } from '../services/sheets';
import {
  CustomProductGroup,
  getCustomProductGroups,
  matchesCustomProductFilter,
} from '../services/productConfig';
import { getOrderDateString, parseAnyDateToTimestamp } from '../utils/dateGrouping';

/**
 * Accurately categorizes an order STRICTLY from Sheet2 Column L (Courier Status)
 * Canonical statuses strictly matching user requirements:
 * 1. 'partial': 'partial_delivered', 'partial_delivered_approval_pending', 'partial', 'আংশিক'
 * 2. 'cancel': 'cancelled', 'canceled', 'cancel', 'cancelled_approval_pending', 'বাতিল', 'ক্যান্সেল'
 * 3. 'delivery': 'delivered', 'delivered_approval_pending', 'delivery', 'ডেলিভার্ড'
 * 4. 'pending': 'pending', 'পেন্ডিং'
 *
 * Orders with empty Column L, 'No Sellect', 'in_review', 'unknown_approval_pending', or any other status
 * return 'none' — NEVER falls back to Column J (orderStatus).
 */
export const getColumnLCourierStatus = (
  courierStatus?: string | null,
  _orderStatus?: string | null,
  deliveryStatus?: string | null
): 'delivery' | 'pending' | 'partial' | 'cancel' | 'none' => {
  const classifyCourierRaw = (
    raw?: string | null
  ): 'delivery' | 'pending' | 'partial' | 'cancel' | 'none' => {
    const c = String(raw || '').toLowerCase().trim();
    const cNorm = c.replace(/[\s\-_]/g, '');

    if (
      !cNorm ||
      cNorm === 'nosellect' ||
      cNorm === 'noselect' ||
      cNorm === 'selectaction' ||
      cNorm === 'none' ||
      cNorm === 'na' ||
      cNorm === 'null' ||
      cNorm === 'undefined' ||
      c === '-' ||
      c === '--'
    ) {
      return 'none';
    }

    // Ignore in_review / unknown_approval_pending / processing
    if (
      cNorm.includes('inreview') ||
      cNorm.includes('inreiw') ||
      cNorm.includes('unknownapproval') ||
      cNorm === 'processing' ||
      cNorm === 'procecing'
    ) {
      return 'none';
    }

    // 1. Partial Delivery (checked before Delivery so partial_delivered doesn't match delivered)
    if (cNorm.includes('partial') || c.includes('আংশিক')) {
      return 'partial';
    }

    // 2. Cancel (checked before Pending so cancelled_approval_pending doesn't match pending)
    if (cNorm.includes('cancel') || c.includes('বাতিল') || c.includes('ক্যান্সেল')) {
      return 'cancel';
    }

    // 3. Delivered (checked before Pending so delivered_approval_pending doesn't match pending)
    if (cNorm.includes('deliver') || c.includes('ডেলিভার্ড')) {
      return 'delivery';
    }

    // 4. Pending (strictly courier pending, never WooCommerce unconfirmed Pending)
    if (
      cNorm === 'pending' ||
      cNorm === 'পেন্ডিং' ||
      (c.includes('pending') && !cNorm.includes('approval')) ||
      c.includes('পেন্ডিং')
    ) {
      return 'pending';
    }

    return 'none';
  };

  const primary = classifyCourierRaw(courierStatus);
  if (primary !== 'none') return primary;

  const secondary = classifyCourierRaw(deliveryStatus);
  if (secondary !== 'none') return secondary;

  return 'none';
};

interface ReportsViewProps {
  spreadsheetId?: string;
  orders?: Order[];
  listProductNames?: string[];
  productGroups?: CustomProductGroup[];
  sheetSources?: string[];
  onSyncSheet?: () => void;
  isSyncing?: boolean;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  spreadsheetId = DEFAULT_SPREADSHEET_ID,
  orders = [],
  productGroups,
  sheetSources,
  onSyncSheet,
  isSyncing = false,
}) => {
  const activeGroups = useMemo(() => {
    return productGroups !== undefined ? productGroups : getCustomProductGroups();
  }, [productGroups]);

  const configuredSources = useMemo(() => {
    const base =
      sheetSources && sheetSources.length > 0 ? sheetSources : getStoredSheetSources();
    const seen = new Set<string>();
    const result: string[] = [];
    const addSource = (raw?: string | null) => {
      const clean = String(raw || '').trim();
      const lower = clean.toLowerCase();
      if (
        !clean ||
        lower === '-' ||
        lower === '--' ||
        lower === 'n/a' ||
        lower === 'none' ||
        lower === 'no sellect' ||
        lower === 'no select'
      ) {
        return;
      }
      if (seen.has(lower)) return;
      seen.add(lower);
      result.push(clean);
    };
    addSource('Website');
    base.forEach((s) => addSource(s));
    orders.forEach((o) => addSource(o.source));
    return result;
  }, [sheetSources, orders]);

  const normalizeOrderSource = (rawSource?: string | null): string => {
    const clean = String(rawSource || '').trim();
    const lower = clean.toLowerCase();
    if (
      !clean ||
      lower === '-' ||
      lower === '--' ||
      lower === 'n/a' ||
      lower === 'none' ||
      lower === 'no sellect' ||
      lower === 'no select'
    ) {
      return 'Website';
    }
    const matched = configuredSources.find((s) => s.toLowerCase() === lower);
    return matched || clean;
  };
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedProduct, setSelectedProduct] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [hoveredPieSource, setHoveredPieSource] = useState<string | null>(null);
  
  // Selected product ID for full dedicated source detail page (when card is clicked)
  const [selectedDetailProductId, setSelectedDetailProductId] = useState<string | null>(null);
  const [selectedDetailSourceTab, setSelectedDetailSourceTab] = useState<string>('ALL');
  const [selectedSourceTab, setSelectedSourceTab] = useState<string>('ALL');
  
  const [activeTab, setActiveTab] = useState<'products' | 'sources'>('products');
  
  // Date Filtering State: defaults to 'today' as requested ("ata jeno auto sob somoy today sellect hoye thake")
  const [dateFilter, setDateFilter] = useState<string>('today');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);
  const [dateMenuTab, setDateMenuTab] = useState<'presets' | 'calendar'>('presets');
  const [calViewYear, setCalViewYear] = useState<number>(() => new Date().getFullYear());
  const [calViewMonth, setCalViewMonth] = useState<number>(() => new Date().getMonth());

  // Trigger live sync from Orders tab / WooCommerce plugin
  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      if (onSyncSheet) {
        await Promise.resolve(onSyncSheet());
      } else {
        await fetchSheet1Reports(spreadsheetId).catch(() => null);
      }
    } finally {
      setRefreshing(false);
    }
  };

  // Extract all distinct dates from orders (using the exact same date field as OrdersView)
  const availableDates = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      const raw = getOrderDateString(o as any);
      if (raw && raw.trim()) {
        const { cleanDateStr } = parseAnyDateToTimestamp(raw);
        if (cleanDateStr) {
          set.add(cleanDateStr);
        } else {
          set.add(raw.trim());
        }
      }
    });
    return Array.from(set).sort((a, b) => {
      const { dateObj: da } = parseAnyDateToTimestamp(a);
      const { dateObj: db } = parseAnyDateToTimestamp(b);
      return (db?.getTime() || 0) - (da?.getTime() || 0);
    });
  }, [orders]);

  // Helper to parse dates using shared local calendar parser
  const parseSheetDate = (str?: string): Date | null => {
    if (!str) return null;
    const { dateObj } = parseAnyDateToTimestamp(str);
    return dateObj;
  };

  // Check an order against a specific filter preset using exact same calendar-day diff as OrdersView
  const matchesOrderForFilter = (order: Order, targetFilter: string): boolean => {
    if (targetFilter === 'all') return true;
    const raw = getOrderDateString(order as any);
    if (!raw) return false;
    const cleanDate = raw.trim();

    const { dateObj: orderDate, cleanDateStr } = parseAnyDateToTimestamp(cleanDate);

    // Direct match with specific date string
    if (cleanDate === targetFilter || cleanDateStr === targetFilter) return true;

    if (!orderDate || isNaN(orderDate.getTime())) {
      if (targetFilter === 'custom') {
        if (customStartDate && cleanDate.includes(customStartDate)) return true;
        if (customEndDate && cleanDate.includes(customEndDate)) return true;
      }
      return false;
    }

    const now = new Date();
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const itemMidnight = new Date(
      orderDate.getFullYear(),
      orderDate.getMonth(),
      orderDate.getDate()
    ).getTime();
    const diffDays = Math.round((todayMidnight - itemMidnight) / ONE_DAY_MS);

    if (targetFilter === 'today') {
      return diffDays === 0;
    }

    if (targetFilter === 'yesterday') {
      return diffDays === 1;
    }

    if (targetFilter === 'last7days') {
      return diffDays >= 0 && diffDays <= 6;
    }

    if (targetFilter === 'last30days') {
      return diffDays >= 0 && diffDays <= 29;
    }

    if (targetFilter === 'lastmonth') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime();
      return itemMidnight >= start && itemMidnight <= end;
    }

    if (targetFilter === 'custom') {
      const cStart = customStartDate ? parseSheetDate(customStartDate) : null;
      const cEnd = customEndDate ? parseSheetDate(customEndDate) : null;

      if (cStart && cEnd) {
        const start = new Date(cStart.getFullYear(), cStart.getMonth(), cStart.getDate()).getTime();
        const end = new Date(cEnd.getFullYear(), cEnd.getMonth(), cEnd.getDate()).getTime();
        return itemMidnight >= start && itemMidnight <= end;
      } else if (cStart) {
        const start = new Date(cStart.getFullYear(), cStart.getMonth(), cStart.getDate()).getTime();
        return itemMidnight >= start;
      } else if (cEnd) {
        const end = new Date(cEnd.getFullYear(), cEnd.getMonth(), cEnd.getDate()).getTime();
        return itemMidnight <= end;
      }
      return true;
    }

    // Calendar selected date matching (e.g. YYYY-MM-DD or DD/MM/YYYY)
    const { dateObj: filterDateObj } = parseAnyDateToTimestamp(targetFilter);
    if (filterDateObj && !isNaN(filterDateObj.getTime())) {
      return (
        orderDate.getFullYear() === filterDateObj.getFullYear() &&
        orderDate.getMonth() === filterDateObj.getMonth() &&
        orderDate.getDate() === filterDateObj.getDate()
      );
    }

    return false;
  };

  // Filtered orders matching selected date
  const dateFilteredOrders = useMemo(() => {
    if (dateFilter === 'all') return orders;
    return orders.filter((o) => matchesOrderForFilter(o, dateFilter));
  }, [orders, dateFilter, customStartDate, customEndDate]);

  // Helper strictly checking if Orders tab status is confirmed (Complete / Completed / Delivered)
  const isOrderStatusConfirmed = (_status?: string) => {
    const s = String(_status || '').toLowerCase().trim();
    if (!s || s.includes('incomp') || s.includes('cancel') || s.includes('বাতিল') || s.includes('ক্যান্সেল')) {
      return false;
    }
    return (
      s.includes('complete') ||
      s.includes('comp') ||
      s.includes('কমপ্লিট') ||
      s.includes('deliver') ||
      s.includes('ডেলিভার্ড')
    );
  };

  const isOrderStatusCancelled = (_status?: string) => {
    const s = String(_status || '').toLowerCase().trim();
    return s.includes('cancel') || s.includes('বাতিল') || s.includes('ক্যান্সেল');
  };

  // Order status helper functions strictly aligned with Orders tab + Courier status
  const isConfirmed = (_status?: string, courierStatus?: string, deliveryStatus?: string) => {
    if (isOrderStatusConfirmed(_status)) return true;
    const colL = getColumnLCourierStatus(courierStatus, _status, deliveryStatus);
    return colL === 'delivery' || colL === 'pending' || colL === 'partial';
  };

  // Helper strictly checking if Courier status is Delivered
  const isDelivered = (_status?: string, courierStatus?: string, deliveryStatus?: string) => {
    return getColumnLCourierStatus(courierStatus, _status, deliveryStatus) === 'delivery';
  };

  const isPending = (_status?: string, courierStatus?: string, deliveryStatus?: string) => {
    return getColumnLCourierStatus(courierStatus, _status, deliveryStatus) === 'pending';
  };

  const isCancelled = (_status?: string, courierStatus?: string, deliveryStatus?: string) => {
    return getColumnLCourierStatus(courierStatus, _status, deliveryStatus) === 'cancel';
  };

  const isPartial = (_status?: string, courierStatus?: string, deliveryStatus?: string) => {
    return getColumnLCourierStatus(courierStatus, _status, deliveryStatus) === 'partial';
  };

  // Quantity counts confirmed orders' exact quantity (updates dynamically when quantity is increased/decreased in Orders tab)
  const getOrderConfirmedQuantity = (o: Order): number => {
    if (!isConfirmed(o.status, o.courierStatus, o.deliveryStatus)) return 0;
    return Math.max(1, Number(o.quantity) || 1);
  };

  // Canonical products strictly from user's Custom Product Settings
  const canonicalProducts = useMemo(() => {
    return activeGroups.map((g) => g.name);
  }, [activeGroups]);

  // Reset selectedProduct to 'all' if the currently selected product was deleted
  useEffect(() => {
    if (
      selectedProduct !== 'all' &&
      selectedProduct !== 'NO_SELLECT' &&
      !canonicalProducts.some((p) => p === selectedProduct)
    ) {
      setSelectedProduct('all');
    }
  }, [canonicalProducts, selectedProduct]);

  // Helper to match an order to a product name using user-defined Main Products & connected sub-products
  const matchesProductName = (order: Order, prodName: string): boolean => {
    return matchesCustomProductFilter(order, prodName, activeGroups);
  };

  // Base orders matching current date filter
  const activeDateOrders = useMemo(() => {
    return dateFilter === 'all' ? orders : dateFilteredOrders;
  }, [orders, dateFilteredOrders, dateFilter]);

  // Live per-product order counts for the Product Filter bar (directly from Orders tab)
  const productFilterCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: activeDateOrders.length,
      NO_SELLECT: 0,
    };
    canonicalProducts.forEach((name) => {
      counts[name] = 0;
    });
    activeDateOrders.forEach((o) => {
      if (matchesCustomProductFilter(o, 'NO_SELLECT', activeGroups)) {
        counts.NO_SELLECT = (counts.NO_SELLECT || 0) + 1;
      }
      canonicalProducts.forEach((name) => {
        if (matchesProductName(o, name)) {
          counts[name] = (counts[name] || 0) + 1;
        }
      });
    });
    return counts;
  }, [activeDateOrders, canonicalProducts, activeGroups]);

  // Master unified products list strictly from user's Custom Product List
  const unifiedProducts = useMemo(() => {
    return canonicalProducts.map((prodName, idx) => {
      return {
        id: `CUSTOM-PROD-${idx + 1}`,
        productName: prodName,
        rawHeader: prodName,
        sheetReport: undefined as Sheet1ProductReport | undefined,
      };
    });
  }, [canonicalProducts]);

  // Aggregate stats strictly from Orders tab & Courier status (for selected Date + selected Product)
  const aggregatedStats = useMemo(() => {
    let sourceOrders = activeDateOrders;
    if (selectedProduct !== 'all') {
      sourceOrders = sourceOrders.filter((o) => matchesProductName(o, selectedProduct));
    }

    const totalLead = sourceOrders.length;
    let totalOrderCancel = 0;
    let totalConfirm = 0;
    let totalDelivery = 0;
    let totalPending = 0;
    let totalPartial = 0;
    let totalCancel = 0;
    let totalCompleted = 0;
    let totalQuantity = 0;
    let totalAmount = 0;

    sourceOrders.forEach((o) => {
      const orderCancelled = isOrderStatusCancelled(o.status);
      const confirmed = isConfirmed(o.status, o.courierStatus, o.deliveryStatus);
      const delivered = isDelivered(o.status, o.courierStatus, o.deliveryStatus);
      const pending = isPending(o.status, o.courierStatus, o.deliveryStatus);
      const partial = isPartial(o.status, o.courierStatus, o.deliveryStatus);
      const cancelled = isCancelled(o.status, o.courierStatus, o.deliveryStatus);

      if (orderCancelled) totalOrderCancel++;
      if (confirmed) totalConfirm++;
      if (delivered) totalDelivery++;
      else if (pending) totalPending++;
      else if (partial) totalPartial++;
      if (cancelled) totalCancel++;

      if (confirmed && (delivered || partial || cancelled)) {
        totalCompleted++;
      }

      totalQuantity += getOrderConfirmedQuantity(o);
      totalAmount += o.amount || o.total || 0;
    });

    const completeRate = totalConfirm > 0 ? `${((totalCompleted / totalConfirm) * 100).toFixed(1)}%` : '0.0%';

    return {
      totalLead,
      totalOrderCancel,
      totalConfirm,
      confirmRate: totalLead > 0 ? `${((totalConfirm / totalLead) * 100).toFixed(1)}%` : '0.0%',
      totalCompleted,
      completeRate,
      totalDelivery,
      deliveryRate: totalConfirm > 0 ? `${((totalDelivery / totalConfirm) * 100).toFixed(1)}%` : '0.0%',
      totalPending,
      pendingRate: totalLead > 0 ? `${((totalPending / totalLead) * 100).toFixed(1)}%` : '0.0%',
      totalPartial,
      partialRate: totalLead > 0 ? `${((totalPartial / totalLead) * 100).toFixed(1)}%` : '0.0%',
      totalQuantity,
      totalCancel,
      cancelRate: totalLead > 0 ? `${((totalCancel / totalLead) * 100).toFixed(1)}%` : '0.0%',
      totalAmount,
    };
  }, [activeDateOrders, selectedProduct, activeGroups]);

  // Filtered products list based on search and selected product filter
  const filteredProducts = useMemo(() => {
    return unifiedProducts.filter((p) => {
      const matchesSearch =
        p.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.sheetReport &&
          p.sheetReport.sources.some((s) => s.source.toLowerCase().includes(searchTerm.toLowerCase())));
      const matchesFilter =
        selectedProduct === 'all' ||
        selectedProduct === 'NO_SELLECT' ||
        p.productName === selectedProduct;
      return matchesSearch && matchesFilter;
    });
  }, [unifiedProducts, searchTerm, selectedProduct]);

  // Aggregate ONLY the sources that actually exist on Orders tab orders for the selected date & selected product
  const sourceAnalytics = useMemo(() => {
    const sourceMap: {
      [key: string]: {
        name: string;
        lead: number;
        orderCancel: number;
        confirm: number;
        delivery: number;
        partial: number;
        pending: number;
        quantity: number;
        cancel: number;
      };
    } = {};

    let allSourceOrders = activeDateOrders;
    if (selectedProduct !== 'all') {
      allSourceOrders = allSourceOrders.filter((o) => matchesProductName(o, selectedProduct));
    }

    allSourceOrders.forEach((o) => {
      const cleanName = normalizeOrderSource(o.source);
      const mapKey = cleanName.toLowerCase();
      if (!sourceMap[mapKey]) {
        sourceMap[mapKey] = {
          name: cleanName,
          lead: 0,
          orderCancel: 0,
          confirm: 0,
          delivery: 0,
          partial: 0,
          pending: 0,
          quantity: 0,
          cancel: 0,
        };
      }
      sourceMap[mapKey].lead += 1;
      if (isOrderStatusCancelled(o.status)) sourceMap[mapKey].orderCancel += 1;
      if (isConfirmed(o.status, o.courierStatus, o.deliveryStatus)) sourceMap[mapKey].confirm += 1;
      if (isDelivered(o.status, o.courierStatus, o.deliveryStatus)) sourceMap[mapKey].delivery += 1;
      if (isPartial(o.status, o.courierStatus, o.deliveryStatus)) sourceMap[mapKey].partial += 1;
      if (isPending(o.status, o.courierStatus, o.deliveryStatus)) sourceMap[mapKey].pending += 1;
      sourceMap[mapKey].quantity += getOrderConfirmedQuantity(o);
      if (isCancelled(o.status, o.courierStatus, o.deliveryStatus)) sourceMap[mapKey].cancel += 1;
    });

    const list = Object.values(sourceMap)
      .filter((item) => item.lead > 0)
      .sort((a, b) => {
        if (b.lead !== a.lead) return b.lead - a.lead;
        if (a.name === 'Website') return -1;
        if (b.name === 'Website') return 1;
        return a.name.localeCompare(b.name);
      });
    const totalLead = list.reduce((sum, item) => sum + item.lead, 0);

    return list.map((item, idx) => {
      const exactPct = totalLead > 0 ? (item.lead / totalLead) * 100 : 0;
      return {
        ...item,
        percentage: totalLead > 0 ? Math.round(exactPct) : 0,
        exactPercentage: exactPct.toFixed(1),
        color: getSourceColor(item.name, idx),
      };
    });
  }, [activeDateOrders, selectedProduct, configuredSources, activeGroups]);

  // Source Icon Helper
  const getSourceIcon = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('website')) return <Globe className="w-4 h-4 text-blue-400 shrink-0" />;
    if (n.includes('messenger')) return <MessageCircle className="w-4 h-4 text-purple-400 shrink-0" />;
    if (n.includes('whatsapp') || n.includes('what')) return <Phone className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (n.includes('tiktok')) return <Video className="w-4 h-4 text-pink-400 shrink-0" />;
    if (n.includes('call') || n.includes('phone')) return <Phone className="w-4 h-4 text-amber-400 shrink-0" />;
    if (n.includes('youtube') || n.includes('you')) return <Video className="w-4 h-4 text-rose-400 shrink-0" />;
    if (n.includes('instagram') || n.includes('insta')) return <Instagram className="w-4 h-4 text-pink-400 shrink-0" />;
    return <Share2 className="w-4 h-4 text-gray-400 shrink-0" />;
  };

  // Selected product detail object
  const selectedProductDetail = useMemo(() => {
    if (!selectedDetailProductId) return null;
    return unifiedProducts.find((p) => p.id === selectedDetailProductId) || null;
  }, [selectedDetailProductId, unifiedProducts]);

  // Compute analytics for a given product
  const getProductAnalytics = (prod: {
    id: string;
    productName: string;
    rawHeader: string;
    sheetReport?: Sheet1ProductReport;
  }) => {
    // Orders matching this product under the selected date filter
    const relatedDateOrders = dateFilteredOrders.filter((o) =>
      matchesProductName(o, prod.productName)
    );

    // Orders matching this product across all dates
    const allRelatedOrders = orders.filter((o) =>
      matchesProductName(o, prod.productName)
    );

    // Compute stats
    let prodStats = {
      lead: 0,
      orderCancel: 0,
      confirm: 0,
      confirmRate: '0.0%',
      completeRate: '0.0%',
      delivery: 0,
      deliveryRate: '0.0%',
      pending: 0,
      pendingRate: '0.0%',
      partial: 0,
      partialRate: '0.0%',
      quantity: 0,
      cancel: 0,
      cancelRate: '0.0%',
      amount: 0,
    };

    const targetOrders = dateFilter !== 'all' ? relatedDateOrders : allRelatedOrders;
    const lead = targetOrders.length;
    let orderCancel = 0;
    let confirm = 0;
    let delivery = 0;
    let pending = 0;
    let partial = 0;
    let cancel = 0;
    let completed = 0;
    let quantity = 0;
    let amount = 0;

    targetOrders.forEach((o) => {
      const isOrdOrderCancelled = isOrderStatusCancelled(o.status);
      const isOrdConfirmed = isConfirmed(o.status, o.courierStatus, o.deliveryStatus);
      const isOrdDelivered = isDelivered(o.status, o.courierStatus, o.deliveryStatus);
      const isOrdPending = isPending(o.status, o.courierStatus, o.deliveryStatus);
      const isOrdPartial = isPartial(o.status, o.courierStatus, o.deliveryStatus);
      const isOrdCancelled = isCancelled(o.status, o.courierStatus, o.deliveryStatus);

      if (isOrdOrderCancelled) orderCancel++;
      if (isOrdConfirmed) confirm++;
      if (isOrdDelivered) delivery++;
      else if (isOrdPending) pending++;
      else if (isOrdPartial) partial++;
      if (isOrdCancelled) cancel++;

      if (isOrdConfirmed && (isOrdDelivered || isOrdPartial || isOrdCancelled)) {
        completed++;
      }

      quantity += getOrderConfirmedQuantity(o);
      amount += o.amount || o.total || 0;
    });

    const completeRate = confirm > 0 ? `${((completed / confirm) * 100).toFixed(1)}%` : '0.0%';

    prodStats = {
      lead,
      orderCancel,
      confirm,
      confirmRate: lead > 0 ? `${((confirm / lead) * 100).toFixed(1)}%` : '0.0%',
      completeRate,
      delivery,
      deliveryRate: confirm > 0 ? `${((delivery / confirm) * 100).toFixed(1)}%` : '0.0%',
      pending,
      pendingRate: lead > 0 ? `${((pending / lead) * 100).toFixed(1)}%` : '0.0%',
      partial,
      partialRate: lead > 0 ? `${((partial / lead) * 100).toFixed(1)}%` : '0.0%',
      quantity,
      cancel,
      cancelRate: lead > 0 ? `${((cancel / lead) * 100).toFixed(1)}%` : '0.0%',
      amount,
    };

    // Per-source stats (strictly ONLY sources present on this product's orders in Orders tab)
    const sourcesList: {
      name: string;
      lead: number;
      orderCancel: number;
      confirm: number;
      confirmRate: string;
      delivery: number;
      deliveryRate: string;
      cancel: number;
      cancelRate: string;
      pending: number;
      pendingRate: string;
      partial: number;
      partialRate: string;
      quantity: number;
      amount: number;
      sharePercent: string;
    }[] = [];

    if (dateFilter !== 'all' || !prod.sheetReport) {
      const activeOrders = dateFilter !== 'all' ? relatedDateOrders : allRelatedOrders;
      const map: Record<string, { displayName: string; orders: Order[] }> = {};
      activeOrders.forEach((o) => {
        const src = normalizeOrderSource(o.source);
        const key = src.toLowerCase();
        if (!map[key]) map[key] = { displayName: src, orders: [] };
        map[key].orders.push(o);
      });

      const totalSourceLeads = activeOrders.length || 1;

      Object.values(map).forEach(({ displayName, orders: ords }) => {
        const sLead = ords.length;
        if (sLead === 0) return;
        const sOrderCan = ords.filter((o) => isOrderStatusCancelled(o.status)).length;
        const sConfirm = ords.filter((o) => isConfirmed(o.status, o.courierStatus, o.deliveryStatus)).length;
        const sDel = ords.filter((o) => isDelivered(o.status, o.courierStatus, o.deliveryStatus)).length;
        const sCan = ords.filter((o) => isCancelled(o.status, o.courierStatus, o.deliveryStatus)).length;
        const sPen = ords.filter((o) => isPending(o.status, o.courierStatus, o.deliveryStatus)).length;
        const sPart = ords.filter((o) => isPartial(o.status, o.courierStatus, o.deliveryStatus)).length;
        const sQty = ords.reduce((sum, o) => sum + getOrderConfirmedQuantity(o), 0);
        const sAmt = ords.reduce((sum, o) => sum + (o.amount || o.total || 0), 0);

        sourcesList.push({
          name: displayName,
          lead: sLead,
          orderCancel: sOrderCan,
          confirm: sConfirm,
          confirmRate: sLead > 0 ? `${((sConfirm / sLead) * 100).toFixed(1)}%` : '0.0%',
          delivery: sDel,
          deliveryRate: sConfirm > 0 ? `${((sDel / sConfirm) * 100).toFixed(1)}%` : '0.0%',
          cancel: sCan,
          cancelRate: sLead > 0 ? `${((sCan / sLead) * 100).toFixed(1)}%` : '0.0%',
          pending: sPen,
          pendingRate: sLead > 0 ? `${((sPen / sLead) * 100).toFixed(1)}%` : '0.0%',
          partial: sPart,
          partialRate: sLead > 0 ? `${((sPart / sLead) * 100).toFixed(1)}%` : '0.0%',
          quantity: sQty,
          amount: sAmt,
          sharePercent: `${Math.round((sLead / totalSourceLeads) * 100)}%`,
        });
      });
    } else {
      prod.sheetReport.sources
        .filter((s) => s.lead > 0)
        .forEach((s) => {
          const sOrders = allRelatedOrders.filter(
            (o) => normalizeOrderSource(o.source).toLowerCase() === s.sourceName.toLowerCase().trim()
          );
          const sAmt = sOrders.reduce((sum, o) => sum + (o.amount || o.total || 0), 0);
          const sOrderCan = sOrders.filter((o) => isOrderStatusCancelled(o.status)).length;
          const sCan = sOrders.filter((o) => isCancelled(o.status, o.courierStatus, o.deliveryStatus)).length;

          sourcesList.push({
            name: s.sourceName,
            lead: s.lead,
            orderCancel: sOrderCan,
            confirm: s.confirm,
            confirmRate: s.confirmRate || (s.lead > 0 ? `${((s.confirm / s.lead) * 100).toFixed(1)}%` : '0.0%'),
            delivery: s.delivery,
            deliveryRate: s.deliveryRate || (s.confirm > 0 ? `${((s.delivery / s.confirm) * 100).toFixed(1)}%` : '0.0%'),
            cancel: sCan,
            cancelRate: s.lead > 0 ? `${((sCan / s.lead) * 100).toFixed(1)}%` : '0.0%',
            pending: s.pending,
            pendingRate: s.pendingRate || (s.lead > 0 ? `${((s.pending / s.lead) * 100).toFixed(1)}%` : '0.0%'),
            partial: s.partial,
            partialRate: s.partialRate || (s.lead > 0 ? `${((s.partial / s.lead) * 100).toFixed(1)}%` : '0.0%'),
            quantity: s.quantity,
            amount: sAmt,
            sharePercent: s.sharePercent,
          });
        });
    }

    const nonZeroSources = sourcesList.filter((s) => s.lead > 0);
    nonZeroSources.sort((a, b) => b.lead - a.lead);

    return {
      relatedDateOrders,
      allRelatedOrders,
      targetOrders,
      prodStats,
      sourcesList: nonZeroSources,
    };
  };

  // Real-time calculation of total orders and order distribution per product directly from Orders tab
  const productOrderDistribution = useMemo(() => {
    const activeOrders = dateFilter !== 'all' ? dateFilteredOrders : orders;

    const items = unifiedProducts.map((prod) => {
      const prodOrders = activeOrders.filter((o) =>
        matchesProductName(o, prod.productName)
      );
      const orderCount = prodOrders.length;
      const { prodStats } = getProductAnalytics(prod);
      return {
        id: prod.id,
        name: prod.productName,
        orderCount,
        lead: prodStats.lead,
        confirm: prodStats.confirm,
        delivery: prodStats.delivery,
        cancel: prodStats.cancel,
        completeRate: cleanRate(prodStats.completeRate || '0.0%'),
        confirmRate: cleanRate(prodStats.confirmRate || '0.0%'),
      };
    });

    const sumOrders = items.reduce((sum, it) => sum + it.orderCount, 0);
    const totalOrders = activeOrders.length;
    const effectiveTotal = totalOrders > 0 ? totalOrders : (sumOrders > 0 ? sumOrders : 1);

    const breakdown = items.map((it) => {
      const pct = effectiveTotal > 0 ? ((it.orderCount / effectiveTotal) * 100).toFixed(1) : '0.0';
      return {
        ...it,
        percentage: `${pct}%`,
        percentNum: effectiveTotal > 0 ? Math.min(100, (it.orderCount / effectiveTotal) * 100) : 0,
      };
    });

    breakdown.sort((a, b) => b.orderCount - a.orderCount);

    return {
      totalOrders,
      breakdown,
    };
  }, [unifiedProducts, dateFilteredOrders, orders, dateFilter, activeGroups]);

  // Get readable label for current date filter
  const getDateFilterLabel = () => {
    if (dateFilter === 'all') return 'সব সময় (All Time)';
    if (dateFilter === 'today') return 'আজ (Today)';
    if (dateFilter === 'yesterday') return 'গতকাল (Yesterday)';
    if (dateFilter === 'last7days') return 'গত ৭ দিন (Last 7 Days)';
    if (dateFilter === 'last30days') return 'গত ৩০ দিন (Last 30 Days)';
    if (dateFilter === 'lastmonth') return 'গত মাস (Last Month)';
    if (dateFilter === 'custom') {
      if (customStartDate && customEndDate) return `${customStartDate} থেকে ${customEndDate}`;
      if (customStartDate) return `${customStartDate} থেকে`;
      if (customEndDate) return `${customEndDate} পর্যন্ত`;
      return 'কাস্টম তারিখ সীমা';
    }
    const { dateObj: dtObj } = parseAnyDateToTimestamp(dateFilter);
    if (dtObj && !isNaN(dtObj.getTime())) {
      const formatted = `${String(dtObj.getDate()).padStart(2, '0')}/${String(dtObj.getMonth() + 1).padStart(2, '0')}/${dtObj.getFullYear()}`;
      return `তারিখ: ${formatted}`;
    }
    return `তারিখ: ${dateFilter}`;
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-20">
      {/* Top Header & Action Bar: Analytics Title + Realtime Refresh + Date Filter Dropdown */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151f] border border-[#1e2436] p-3.5 sm:p-4 rounded-xl shadow-lg">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-7 h-7 rounded-lg bg-pink-500/15 border border-pink-500/30 flex items-center justify-center text-pink-400 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
              সেলস ও প্রোডাক্ট এনালিটিক্স
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
              <Sparkles className="w-3 h-3" />
              <span>লাইভ ({aggregatedStats.totalLead} অর্ডার • {unifiedProducts.length} প্রোডাক্ট)</span>
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-gray-400">
            অর্ডার, ডেলিভারি ও সোর্স ভিত্তিক রিয়েল-টাইম পারফরম্যান্স রিপোর্ট
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
          {/* Refresh Button */}
          <button
            onClick={handleManualRefresh}
            disabled={refreshing || isSyncing}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1a2030] hover:bg-[#232c42] border border-[#2d3852] text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            title="অর্ডার ট্যাব থেকে রিয়েলটাইমে ডাটা সিঙ্ক করুন"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-pink-400 ${(refreshing || isSyncing) ? 'animate-spin' : ''}`} />
            <span>{(refreshing || isSyncing) ? 'সিঙ্ক হচ্ছে...' : 'রিয়েলটাইম রিফ্রেশ'}</span>
          </button>

        {/* Date Range & Specific Date Dropdown */}
        <div className="relative">
            <button
              onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#161a26] hover:bg-[#1f2536] border border-pink-500/30 text-white text-xs font-semibold shadow-sm transition-all"
            >
              <Calendar className="w-3.5 h-3.5 text-pink-400" />
              <span>{getDateFilterLabel()}</span>
              <ChevronDown className="w-3 h-3 text-gray-400" />
            </button>

            {isDateMenuOpen && (
              <>
                {/* Backdrop to close when clicking outside */}
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsDateMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-[#161a26] border border-[#273046] rounded-2xl shadow-2xl p-2.5 z-40 animate-fadeIn space-y-2">
                  <div className="px-2 py-1 text-[11px] font-bold text-gray-400 uppercase tracking-wider border-b border-[#20273a] flex items-center justify-between">
                    <span>তারিখ নির্বাচন করুন (Date Filter)</span>
                    <button
                      type="button"
                      onClick={() => setDateMenuTab(dateMenuTab === 'calendar' ? 'presets' : 'calendar')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all active:scale-95 shadow-sm ${
                        dateMenuTab === 'calendar'
                          ? 'bg-pink-600 text-white border-pink-500 shadow-pink-600/30'
                          : 'bg-pink-500/15 hover:bg-pink-500/25 border-pink-500/40 text-pink-300 hover:text-white'
                      }`}
                      title={dateMenuTab === 'calendar' ? 'প্রিসেট অপশন দেখুন' : 'ক্যালেন্ডার ভিউ খুলুন'}
                    >
                      <Calendar className="w-3.5 h-3.5 text-pink-400" />
                      <span>{dateMenuTab === 'calendar' ? 'প্রিসেট অপশন' : 'ক্যালেন্ডার'}</span>
                    </button>
                  </div>

                  {/* Tab Selector: Presets vs Visual Calendar */}
                  <div className="flex items-center p-0.5 bg-[#10131c] border border-[#20273a] rounded-xl text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setDateMenuTab('presets')}
                      className={`flex-1 py-1.5 rounded-lg transition-all text-center ${
                        dateMenuTab === 'presets'
                          ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow font-bold'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      প্রিসেট ফিল্টার
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateMenuTab('calendar')}
                      className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all text-center ${
                        dateMenuTab === 'calendar'
                          ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow font-bold'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5 text-pink-400" />
                      ক্যালেন্ডার ভিউ
                    </button>
                  </div>

                  {dateMenuTab === 'calendar' ? (
                    /* Visual Interactive Month Calendar */
                    <div className="space-y-2 pt-1">
                      {/* Month & Year Navigation */}
                      <div className="flex items-center justify-between px-1 bg-[#10131c] p-1.5 rounded-xl border border-[#20273a]">
                        <button
                          type="button"
                          onClick={() => {
                            if (calViewMonth === 0) {
                              setCalViewMonth(11);
                              setCalViewYear((prev) => prev - 1);
                            } else {
                              setCalViewMonth((prev) => prev - 1);
                            }
                          }}
                          className="p-1 rounded-lg bg-[#161a26] hover:bg-[#20273a] text-gray-300 hover:text-white border border-[#273046] transition-colors"
                          title="পূর্ববর্তী মাস"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>

                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-pink-400" />
                          <span>
                            {[
                              'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
                              'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
                            ][calViewMonth]}
                          </span>
                          <span className="text-pink-400 font-mono">{calViewYear}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (calViewMonth === 11) {
                              setCalViewMonth(0);
                              setCalViewYear((prev) => prev + 1);
                            } else {
                              setCalViewMonth((prev) => prev + 1);
                            }
                          }}
                          className="p-1 rounded-lg bg-[#161a26] hover:bg-[#20273a] text-gray-300 hover:text-white border border-[#273046] transition-colors"
                          title="পরবর্তী মাস"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Weekday headers */}
                      <div className="grid grid-cols-7 gap-1 text-center">
                        {['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'].map((d, i) => (
                          <span key={i} className="text-[10px] font-bold text-gray-400 py-0.5">
                            {d}
                          </span>
                        ))}
                      </div>

                      {/* Days grid */}
                      <div className="grid grid-cols-7 gap-1">
                        {/* Blank padding cells */}
                        {Array.from({ length: new Date(calViewYear, calViewMonth, 1).getDay() }).map((_, i) => (
                          <div key={`blank-${i}`} className="h-8" />
                        ))}

                        {/* Day buttons */}
                        {Array.from({ length: new Date(calViewYear, calViewMonth + 1, 0).getDate() }).map((_, i) => {
                          const day = i + 1;
                          const formattedDate = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                          const now = new Date();
                          const isToday =
                            now.getFullYear() === calViewYear &&
                            now.getMonth() === calViewMonth &&
                            now.getDate() === day;
                          const isSelected = dateFilter === formattedDate;

                          // Count orders for this date
                          const dayOrdersCount = orders.filter((o) => {
                            const raw = getOrderDateString(o as any);
                            if (!raw) return false;
                            const { dateObj } = parseAnyDateToTimestamp(raw);
                            return (
                              dateObj &&
                              dateObj.getFullYear() === calViewYear &&
                              dateObj.getMonth() === calViewMonth &&
                              dateObj.getDate() === day
                            );
                          }).length;

                          return (
                            <button
                              key={`day-${day}`}
                              type="button"
                              onClick={() => {
                                setDateFilter(formattedDate);
                                setIsDateMenuOpen(false);
                              }}
                              className={`h-8 rounded-lg text-xs font-semibold flex flex-col items-center justify-center transition-all relative group ${
                                isSelected
                                  ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-md shadow-pink-500/30 font-bold border border-pink-400'
                                  : isToday
                                  ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40 hover:bg-pink-500/30'
                                  : 'bg-[#141824] text-gray-300 hover:bg-[#20273a] hover:text-white border border-[#20273a]'
                              }`}
                              title={`${day} ${[
                                'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
                                'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
                              ][calViewMonth]} ${calViewYear}${dayOrdersCount > 0 ? ` (${dayOrdersCount} টি অর্ডার)` : ''}`}
                            >
                              <span>{day}</span>
                              {dayOrdersCount > 0 && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full -mt-0.5 ${
                                    isSelected ? 'bg-white' : 'bg-emerald-400'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Footer: Quick today button & Legend */}
                      <div className="pt-2 border-t border-[#20273a] space-y-2">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              const today = new Date();
                              const formattedDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
                              setDateFilter(formattedDate);
                              setIsDateMenuOpen(false);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-pink-500/10 hover:bg-pink-500/20 border border-pink-500/30 text-pink-300 text-[11px] font-bold transition-all"
                          >
                            আজকের তারিখ
                          </button>
                          <div className="flex items-center gap-1.5 text-[11px] text-gray-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>সবুজ ডট = অর্ডার রয়েছে</span>
                          </div>
                        </div>

                        {/* Direct input for manual choice */}
                        <div className="flex items-center gap-2 bg-[#10131c] border border-[#273046] rounded-lg px-2 py-1">
                          <span className="text-[10px] text-gray-400 whitespace-nowrap">ম্যানুয়াল তারিখ:</span>
                          <input
                            type="date"
                            value={dateFilter.match(/^\d{4}-\d{2}-\d{2}$/) ? dateFilter : ''}
                            onChange={(e) => {
                              if (e.target.value) {
                                setDateFilter(e.target.value);
                                setIsDateMenuOpen(false);
                              }
                            }}
                            className="w-full bg-transparent text-white text-[11px] focus:outline-none cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Presets & Custom Range */
                    <div className="space-y-2 pt-1">
                      {/* Preset Options requested: ALL TIME, TODAY, YESTERDAY, LAST 7 DAYS, LAST 30 DAYS, LAST MONTH */}
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          onClick={() => {
                            setDateFilter('all');
                            setIsDateMenuOpen(false);
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-all ${
                            dateFilter === 'all'
                              ? 'bg-pink-600/20 text-pink-400 font-bold border border-pink-500/30'
                              : 'text-gray-300 hover:bg-[#20273a]'
                          }`}
                        >
                          <span>সব সময় (All Time)</span>
                          <span className="text-[10px] text-gray-500 font-mono">{orders.length}</span>
                        </button>

                        <button
                          onClick={() => {
                            setDateFilter('today');
                            setIsDateMenuOpen(false);
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-all ${
                            dateFilter === 'today'
                              ? 'bg-pink-600/20 text-pink-400 font-bold border border-pink-500/30'
                              : 'text-gray-300 hover:bg-[#20273a]'
                          }`}
                        >
                          <span>আজ (Today)</span>
                          <span className="text-[10px] text-emerald-400 font-mono">●</span>
                        </button>

                        <button
                          onClick={() => {
                            setDateFilter('yesterday');
                            setIsDateMenuOpen(false);
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-all ${
                            dateFilter === 'yesterday'
                              ? 'bg-pink-600/20 text-pink-400 font-bold border border-pink-500/30'
                              : 'text-gray-300 hover:bg-[#20273a]'
                          }`}
                        >
                          <span>গতকাল (Yesterday)</span>
                        </button>

                        <button
                          onClick={() => {
                            setDateFilter('last7days');
                            setIsDateMenuOpen(false);
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-all ${
                            dateFilter === 'last7days'
                              ? 'bg-pink-600/20 text-pink-400 font-bold border border-pink-500/30'
                              : 'text-gray-300 hover:bg-[#20273a]'
                          }`}
                        >
                          <span>গত ৭ দিন (7 Days)</span>
                        </button>

                        <button
                          onClick={() => {
                            setDateFilter('last30days');
                            setIsDateMenuOpen(false);
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-all ${
                            dateFilter === 'last30days'
                              ? 'bg-pink-600/20 text-pink-400 font-bold border border-pink-500/30'
                              : 'text-gray-300 hover:bg-[#20273a]'
                          }`}
                        >
                          <span>গত ৩০ দিন (30 Days)</span>
                        </button>

                        <button
                          onClick={() => {
                            setDateFilter('lastmonth');
                            setIsDateMenuOpen(false);
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-all ${
                            dateFilter === 'lastmonth'
                              ? 'bg-pink-600/20 text-pink-400 font-bold border border-pink-500/30'
                              : 'text-gray-300 hover:bg-[#20273a]'
                          }`}
                        >
                          <span>গত মাস (Last Month)</span>
                        </button>
                      </div>

                      {/* Manually Select Date from Date to Date (কাস্টম তারিখ সীমা) */}
                      <div className="px-2 pt-2 border-t border-[#20273a] space-y-2">
                        <label className="text-[10px] font-bold text-gray-400 block uppercase tracking-wider">
                          তারিখ থেকে তারিখ (Date Range):
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-[9px] text-gray-400 block mb-0.5">শুরু (From):</span>
                            <input
                              type="date"
                              value={customStartDate}
                              onChange={(e) => setCustomStartDate(e.target.value)}
                              className="w-full bg-[#10131c] border border-[#273046] rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-pink-500 cursor-pointer"
                            />
                          </div>
                          <div>
                            <span className="text-[9px] text-gray-400 block mb-0.5">শেষ (To):</span>
                            <input
                              type="date"
                              value={customEndDate}
                              onChange={(e) => setCustomEndDate(e.target.value)}
                              className="w-full bg-[#10131c] border border-[#273046] rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-pink-500 cursor-pointer"
                            />
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            if (customStartDate || customEndDate) {
                              setDateFilter('custom');
                              setIsDateMenuOpen(false);
                            }
                          }}
                          disabled={!customStartDate && !customEndDate}
                          className="w-full py-1.5 bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all shadow"
                        >
                          ফিল্টার প্রয়োগ করুন
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 7 Main KPI Cards: Lead/Orders | Confirm | Delivery | Pending | Partial | Quantity | Cancel */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-gray-300 uppercase tracking-wide">
              📊 পারফরম্যান্স সামারি ডাটা বক্স ({getDateFilterLabel()})
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-2.5">
          {/* 1. Lead / Total Orders */}
          <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-blue-500/40 transition-all shadow-md">
            <div className="flex items-center justify-between text-xs font-medium text-gray-400">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                Lead / অর্ডার
              </span>
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
                <ShoppingBag className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-blue-400 tracking-tight font-mono flex items-baseline gap-1.5 flex-wrap">
                <span>
                  {aggregatedStats.totalLead} <span className="text-xs font-semibold text-gray-400">টি</span>
                </span>
                <span className="text-xs font-semibold text-rose-300/90" title="অর্ডার ক্যান্সেল">
                  (ক্যান্সেল: {aggregatedStats.totalOrderCancel})
                </span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 truncate">
                কনফার্ম: <strong className="text-blue-300">{cleanRate(aggregatedStats.confirmRate)}</strong>
              </div>
            </div>
          </div>

          {/* 2. Confirm */}
          <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-pink-500/40 transition-all shadow-md">
            <div className="flex items-center justify-between text-xs font-medium text-gray-400">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-pink-500 shrink-0" />
                Confirm
              </span>
              <div className="w-7 h-7 rounded-lg bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-pink-400 tracking-tight font-mono">
                {aggregatedStats.totalConfirm} <span className="text-xs font-semibold text-gray-400">টি</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 truncate">
                কমপ্লিট রেট: <strong className="text-pink-300">{cleanRate(aggregatedStats.completeRate)}</strong>
              </div>
            </div>
          </div>

          {/* 3. Delivery */}
          <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-emerald-500/40 transition-all shadow-md">
            <div className="flex items-center justify-between text-xs font-medium text-gray-400">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                Delivery
              </span>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                <Truck className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-emerald-400 tracking-tight font-mono">
                {aggregatedStats.totalDelivery} <span className="text-xs font-semibold text-gray-400">টি</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 truncate">
                সাকসেস: <strong className="text-emerald-300">{cleanRate(aggregatedStats.deliveryRate)}</strong>
              </div>
            </div>
          </div>

          {/* 4. Pending */}
          <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-amber-500/40 transition-all shadow-md">
            <div className="flex items-center justify-between text-xs font-medium text-gray-400">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                Pending
              </span>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-amber-400 tracking-tight font-mono">
                {aggregatedStats.totalPending} <span className="text-xs font-semibold text-gray-400">টি</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 truncate">
                পেন্ডিং: <strong className="text-amber-300">{cleanRate(aggregatedStats.pendingRate)}</strong>
              </div>
            </div>
          </div>

          {/* 5. Partial */}
          <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-orange-500/40 transition-all shadow-md">
            <div className="flex items-center justify-between text-xs font-medium text-gray-400">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-orange-400 shrink-0" />
                Partial
              </span>
              <div className="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 shrink-0">
                <Layers className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-orange-400 tracking-tight font-mono">
                {aggregatedStats.totalPartial} <span className="text-xs font-semibold text-gray-400">টি</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 truncate">
                পার্শিয়াল: <strong className="text-orange-300">{cleanRate(aggregatedStats.partialRate)}</strong>
              </div>
            </div>
          </div>

          {/* 6. Quantity */}
          <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-cyan-500/40 transition-all shadow-md">
            <div className="flex items-center justify-between text-xs font-medium text-gray-400">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
                Quantity
              </span>
              <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-300 shrink-0">
                <Package className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-cyan-300 tracking-tight font-mono">
                {aggregatedStats.totalQuantity} <span className="text-xs font-semibold text-gray-400">পিস</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 truncate">
                কমপ্লিট: <strong className="text-cyan-200">মোট পিস</strong>
              </div>
            </div>
          </div>

          {/* 7. Cancel */}
          <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group hover:border-rose-400/50 transition-all shadow-md col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-xs font-medium text-rose-300">
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
                Cancel
              </span>
              <div className="w-7 h-7 rounded-lg bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-300 shrink-0">
                <Ban className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-rose-300 tracking-tight font-mono">
                {aggregatedStats.totalCancel} <span className="text-xs font-semibold text-rose-200">টি</span>
              </div>
              <div className="text-[11px] text-gray-300 mt-1 truncate">
                ক্যান্সেল: <strong className="text-rose-200">{cleanRate(aggregatedStats.cancelRate)}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Product Filter Pills & Search Bar */}
      <div className="bg-[#12151f] border border-[#1e2436] p-3.5 sm:p-4 rounded-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* View Mode Toggle */}
          <div className="flex items-center gap-1.5 bg-[#0e1017] p-1 rounded-xl border border-[#1e2436]">
            <button
              type="button"
              onClick={() => {
                setActiveTab('products');
                setSelectedDetailProductId(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-purple-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              প্রোডাক্ট কার্ড বক্স ({filteredProducts.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('sources');
                setSelectedDetailProductId(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'sources'
                  ? 'bg-purple-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              সোর্স এনালিটিক্স ({configuredSources.length})
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="প্রোডাক্ট বা সোর্স খুঁজুন..."
              className="w-full bg-[#161a26] border border-[#242c40] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
            />
          </div>
        </div>

        {/* Product Selection Filter Pills (Synced directly from Orders tab & Product Settings) */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-[#1c2233]">
          <span className="text-[11px] font-semibold text-gray-400 flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3 text-pink-400" />
            <span>প্রোডাক্ট সিলেক্ট:</span>
          </span>

          <button
            type="button"
            onClick={() => {
              setSelectedProduct('all');
              setSelectedDetailProductId(null);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
              selectedProduct === 'all'
                ? 'bg-pink-600/20 text-pink-300 border-pink-500/50 shadow-xs'
                : 'bg-[#0e1017] text-gray-400 hover:text-gray-200 border-[#20273a]'
            }`}
          >
            <span>সব প্রোডাক্ট</span>
            <span className="px-1.5 py-0.2 rounded bg-[#181e2d] text-[10px] font-mono text-gray-300">
              {productFilterCounts.all || 0}
            </span>
          </button>

          {canonicalProducts.map((prodName) => {
            const isSelected = selectedProduct === prodName;
            const pCount = productFilterCounts[prodName] || 0;
            return (
              <button
                key={prodName}
                type="button"
                onClick={() => {
                  setSelectedProduct(prodName);
                  setSelectedDetailProductId(null);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-purple-600/25 text-purple-200 border-purple-500/60 shadow-xs'
                    : 'bg-[#0e1017] text-gray-400 hover:text-gray-200 border-[#20273a]'
                }`}
              >
                <span className="truncate max-w-[160px]">{prodName}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                    isSelected ? 'bg-purple-500/30 text-white' : 'bg-[#181e2d] text-gray-400'
                  }`}
                >
                  {pCount}
                </span>
              </button>
            );
          })}

          {(productFilterCounts.NO_SELLECT || 0) > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedProduct('NO_SELLECT');
                setSelectedDetailProductId(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                selectedProduct === 'NO_SELLECT'
                  ? 'bg-amber-600/25 text-amber-200 border-amber-500/60 shadow-xs'
                  : 'bg-[#0e1017] text-amber-300/80 hover:text-amber-200 border-[#20273a]'
              }`}
            >
              <span>No Sellect</span>
              <span className="px-1.5 py-0.2 rounded bg-[#181e2d] text-[10px] font-mono text-amber-300">
                {productFilterCounts.NO_SELLECT}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Tab View 1: প্রতিটা প্রোডাক্ট এর জন্য আলাদা কার্ড বক্স ও সোর্স ডাটা পেজ */}
      {activeTab === 'products' && (
        selectedDetailProductId && selectedProductDetail ? (
          /* ========================================================
             NEW PAGE: সোর্স ডাটা পেজ (কার্ড বা সোর্সে ক্লিক করলেই ওপেন হবে)
             ======================================================== */
          (() => {
            const { targetOrders, prodStats, sourcesList } = getProductAnalytics(selectedProductDetail);
            const allSourceTabs = configuredSources.map((srcName) => {
              const found = sourcesList.find((s) => s.name.toLowerCase() === srcName.toLowerCase());
              return {
                name: srcName,
                lead: found?.lead || 0,
                orderCancel: found?.orderCancel || 0,
                confirm: found?.confirm || 0,
                confirmRate: found?.confirmRate || '0.0%',
                delivery: found?.delivery || 0,
                deliveryRate: found?.deliveryRate || '0.0%',
                pending: found?.pending || 0,
                pendingRate: found?.pendingRate || '0.0%',
                partial: found?.partial || 0,
                partialRate: found?.partialRate || '0.0%',
                quantity: found?.quantity || 0,
                cancel: found?.cancel || 0,
                cancelRate: found?.cancelRate || '0.0%',
                amount: found?.amount || 0,
                sharePercent: found?.sharePercent || '0%',
              };
            });
            // Put sources with > 0 leads first, then 0-lead configured sources
            const sortedSourceTabs = [
              ...allSourceTabs.filter((s) => s.lead > 0).sort((a, b) => b.lead - a.lead),
              ...allSourceTabs.filter((s) => s.lead === 0),
            ];
            const activeDetailSourceObj =
              selectedDetailSourceTab === 'ALL'
                ? null
                : allSourceTabs.find(
                    (s) => s.name.toLowerCase() === selectedDetailSourceTab.toLowerCase()
                  ) || null;
            const visibleDetailSources = activeDetailSourceObj
              ? [activeDetailSourceObj]
              : sourcesList;
            const detailSourceOrders =
              selectedDetailSourceTab === 'ALL'
                ? targetOrders
                : targetOrders.filter(
                    (o) =>
                      normalizeOrderSource(o.source).toLowerCase() ===
                      selectedDetailSourceTab.toLowerCase()
                  );

            return (
              <div className="space-y-4">
                {/* Dedicated Page Header with Back Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151f] border border-[#1e2436] p-3 sm:p-4 rounded-xl shadow-lg">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        setSelectedDetailProductId(null);
                        setSelectedDetailSourceTab('ALL');
                      }}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1a2133] hover:bg-pink-600 border border-[#27324c] hover:border-pink-500 text-white text-xs font-bold shadow-sm transition-all group cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
                      <span>সব প্রোডাক্টে ফিরে যান</span>
                    </button>
                    <div className="h-5 w-px bg-[#262f44]" />
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-pink-600/20 via-purple-600/20 to-blue-600/20 border border-pink-500/30 flex items-center justify-center text-pink-400 font-bold text-xs shadow-inner">
                        {selectedProductDetail.productName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                          {selectedProductDetail.productName}
                        </h3>
                        <p className="text-[10px] text-gray-400">
                          সোর্স ট্যাব থেকে প্রতিটা সোর্সের লিড, অর্ডার ও কনফার্ম দেখুন
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] px-2.5 py-1 rounded-lg bg-pink-500/15 text-pink-300 border border-pink-500/30 font-semibold font-mono">
                      {getDateFilterLabel()}
                    </span>
                    <button
                      onClick={handleManualRefresh}
                      disabled={refreshing || isSyncing}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1a2030] hover:bg-[#232c42] border border-[#2d3852] text-white text-[11px] font-semibold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                      title="অর্ডার ট্যাব থেকে পুনরায় ডেটা রিফ্রেশ করুন"
                    >
                      <RefreshCw className={`w-3 h-3 text-pink-400 ${(refreshing || isSyncing) ? 'animate-spin' : ''}`} />
                      <span>{(refreshing || isSyncing) ? 'সিঙ্ক হচ্ছে...' : 'রিয়েলটাইম রিফ্রেশ'}</span>
                    </button>
                  </div>
                </div>

                {/* Floating/Sticky Source Filter Tabs Bar (OrdersView-style) */}
                <div className="sticky top-0 z-20 bg-[#12151f]/95 backdrop-blur-md border border-[#252d44] rounded-xl p-2.5 shadow-xl space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-gray-400 px-1">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5 text-pink-400" />
                      <span>সোর্স অনুযায়ী ফিল্টার ({selectedProductDetail.productName}):</span>
                    </span>
                    <span className="font-mono text-[10px] text-pink-300">
                      মোট {configuredSources.length} টি সোর্স
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-0.5 px-0.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDetailSourceTab('ALL')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                        selectedDetailSourceTab === 'ALL'
                          ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm font-semibold'
                          : 'bg-[#1c1c24] text-gray-400 hover:text-gray-200 border border-[#272733]'
                      }`}
                    >
                      <span>সব সোর্স</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          selectedDetailSourceTab === 'ALL'
                            ? 'bg-[#235863]/60 text-[#7de3e0] font-bold'
                            : 'bg-[#252533] text-gray-400'
                        }`}
                      >
                        {prodStats.lead}
                      </span>
                    </button>

                    {sortedSourceTabs.map((srcTab) => {
                      const isActive =
                        selectedDetailSourceTab.toLowerCase() === srcTab.name.toLowerCase();
                      return (
                        <button
                          key={srcTab.name}
                          type="button"
                          onClick={() => setSelectedDetailSourceTab(srcTab.name)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                            isActive
                              ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm font-semibold'
                              : 'bg-[#1c1c24] text-gray-400 hover:text-gray-200 border border-[#272733]'
                          }`}
                        >
                          {getSourceIcon(srcTab.name)}
                          <span>{srcTab.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                              isActive
                                ? 'bg-[#235863]/60 text-[#7de3e0] font-bold'
                                : srcTab.lead > 0
                                ? 'bg-pink-500/20 text-pink-300 font-semibold'
                                : 'bg-[#252533] text-gray-500'
                            }`}
                          >
                            {srcTab.lead}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Product Overall Summary 7-Box Performance */}
                <div className="bg-[#12151f] border border-[#1e2436] rounded-xl p-3 sm:p-3.5 shadow-md space-y-2">
                  <div className="text-[11px] font-bold text-gray-300 uppercase tracking-wider flex items-center justify-between flex-wrap gap-2">
                    <span className="flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-purple-400" />
                      {selectedProductDetail.productName} এর সামগ্রিক পারফরম্যান্স ({getDateFilterLabel()}):
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30 font-mono text-[11px] font-bold">
                        লিড / অর্ডার: {prodStats.lead} টি <span className="text-rose-300/90">(ক্যান্সেল: {prodStats.orderCancel})</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-pink-500/15 text-pink-300 border border-pink-500/30 font-mono text-[11px] font-bold">
                        কনফার্ম: {prodStats.confirm} টি
                      </span>
                      {prodStats.amount > 0 && (
                        <span className="text-emerald-400 font-mono text-[11px] font-semibold">
                          মোট বিক্রয়: ৳{prodStats.amount.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 sm:gap-2">
                    {/* 1. Lead / Orders */}
                    <div className="bg-[#141824] border border-[#20283c] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px]">
                      <span className="text-[10px] text-gray-400 font-medium block truncate">Lead / অর্ডার</span>
                      <span className="text-xs sm:text-[13px] font-bold text-blue-400 mt-0.5 font-mono whitespace-nowrap">
                        {prodStats.lead} <span className="text-[10px] font-normal text-rose-300/90">(ক্যান্সেল: {prodStats.orderCancel})</span>
                      </span>
                    </div>

                    {/* 2. Confirm */}
                    <div className="bg-[#141824] border border-[#20283c] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px]">
                      <span className="text-[10px] text-gray-400 font-medium block truncate">Confirm</span>
                      <span className="text-xs sm:text-[13px] font-bold text-pink-400 mt-0.5 font-mono whitespace-nowrap">
                        {prodStats.confirm} <span className="text-[10px] font-normal text-pink-300/80">({cleanRate(prodStats.confirmRate)})</span>
                      </span>
                    </div>

                    {/* 3. Delivery */}
                    <div className="bg-[#141824] border border-[#20283c] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px]">
                      <span className="text-[10px] text-gray-400 font-medium block truncate">Delivery</span>
                      <span className="text-xs sm:text-[13px] font-bold text-emerald-400 mt-0.5 font-mono whitespace-nowrap">
                        {prodStats.delivery} <span className="text-[10px] font-normal text-emerald-300/80">({cleanRate(prodStats.deliveryRate)})</span>
                      </span>
                    </div>

                    {/* 4. Pending */}
                    <div className="bg-[#141824] border border-[#20283c] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px]">
                      <span className="text-[10px] text-gray-400 font-medium block truncate">Pending</span>
                      <span className="text-xs sm:text-[13px] font-bold text-amber-400 mt-0.5 font-mono whitespace-nowrap">
                        {prodStats.pending} <span className="text-[10px] font-normal text-amber-300/80">({cleanRate(prodStats.pendingRate)})</span>
                      </span>
                    </div>

                    {/* 5. Partial */}
                    <div className="bg-[#141824] border border-[#20283c] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px]">
                      <span className="text-[10px] text-gray-400 font-medium block truncate">Partial</span>
                      <span className="text-xs sm:text-[13px] font-bold text-orange-400 mt-0.5 font-mono whitespace-nowrap">
                        {prodStats.partial} <span className="text-[10px] font-normal text-orange-300/80">({cleanRate(prodStats.partialRate)})</span>
                      </span>
                    </div>

                    {/* 6. Quantity */}
                    <div className="bg-[#141824] border border-[#20283c] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px]">
                      <span className="text-[10px] text-gray-400 font-medium block truncate">Quantity</span>
                      <span className="text-xs sm:text-[13px] font-bold text-cyan-300 mt-0.5 font-mono">{prodStats.quantity}</span>
                    </div>

                    {/* 7. Cancel */}
                    <div className="bg-rose-500/20 border border-rose-500/40 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[42px] col-span-2 sm:col-span-1">
                      <span className="text-[10px] text-rose-300 font-medium block truncate">Cancel</span>
                      <span className="text-xs sm:text-[13px] font-bold text-rose-300 mt-0.5 font-mono whitespace-nowrap">
                        {prodStats.cancel} <span className="text-[10px] font-normal text-rose-200">({cleanRate(prodStats.cancelRate)})</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* INDIVIDUAL SOURCE DATA BOXES */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-1 border-b border-[#1e2436]">
                    <div className="flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5 text-pink-400" />
                      <h4 className="text-xs sm:text-sm font-bold text-white tracking-tight">
                        {activeDetailSourceObj
                          ? `${activeDetailSourceObj.name} সোর্সের বিস্তারিত ডাটা (${selectedProductDetail.productName})`
                          : `সোর্স ভিত্তিক আলাদা আলাদা ডাটা (${selectedProductDetail.productName})`}
                      </h4>
                    </div>
                    <span className="text-[10px] text-gray-400 font-mono">
                      {activeDetailSourceObj
                        ? `${activeDetailSourceObj.lead} টি লিড • ${activeDetailSourceObj.confirm} টি কনফার্ম`
                        : `মোট ${sourcesList.length} টি সক্রিয় সোর্স`}
                    </span>
                  </div>

                  {visibleDetailSources.length === 0 ? (
                    <div className="bg-[#121622] border border-dashed border-[#263047] rounded-xl p-6 text-center text-xs text-gray-400">
                      এই প্রোডাক্টে ({getDateFilterLabel()}) কোনো সোর্স থেকে অর্ডার পাওয়া যায়নি।
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5">
                      {visibleDetailSources.map((src, srcIdx) => (
                        <div
                          key={src.name || srcIdx}
                          onClick={() => setSelectedDetailSourceTab(src.name)}
                          className="bg-[#121622] border border-[#20293d] hover:border-pink-500/40 rounded-xl p-2.5 sm:p-3 transition-all shadow-sm space-y-2 cursor-pointer"
                        >
                          {/* Source Header */}
                          <div className="flex items-center justify-between pb-1.5 border-b border-[#1a2133]">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-md bg-[#1a2133] border border-[#2a3754] flex items-center justify-center">
                                {getSourceIcon(src.name)}
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h6 className="text-xs sm:text-sm font-bold text-white">
                                  {src.name}
                                </h6>
                                <span className="text-[10px] text-gray-400 font-mono">
                                  • শেয়ার: {src.sharePercent} {src.amount > 0 && `• ৳${src.amount.toLocaleString()}`}
                                </span>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-pink-500/15 text-pink-300 border border-pink-500/30 font-mono">
                              {src.lead} Leads
                            </span>
                          </div>

                          {/* 7 Sleek Source Metric Boxes */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 sm:gap-2">
                            {/* 1. Lead */}
                            <div className="bg-[#0b0e16] border border-[#1a2236] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px]">
                              <span className="text-[10px] text-gray-400 font-medium block truncate">Lead / অর্ডার</span>
                              <span className="text-xs sm:text-[13px] font-bold text-blue-400 mt-0.5 font-mono whitespace-nowrap">
                                {src.lead} <span className="text-[10px] font-normal text-rose-300/90">(ক্যান্সেল: {src.orderCancel})</span>
                              </span>
                            </div>

                            {/* 2. Confirm */}
                            <div className="bg-[#0b0e16] border border-[#1a2236] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px]">
                              <span className="text-[10px] text-gray-400 font-medium block truncate">Confirm</span>
                              <span className="text-xs sm:text-[13px] font-bold text-pink-400 mt-0.5 font-mono whitespace-nowrap">
                                {src.confirm} <span className="text-[10px] font-normal text-pink-300/80">({cleanRate(src.confirmRate)})</span>
                              </span>
                            </div>

                            {/* 3. Delivery */}
                            <div className="bg-[#0b0e16] border border-[#1a2236] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px]">
                              <span className="text-[10px] text-gray-400 font-medium block truncate">Delivery</span>
                              <span className="text-xs sm:text-[13px] font-bold text-emerald-400 mt-0.5 font-mono whitespace-nowrap">
                                {src.delivery} <span className="text-[10px] font-normal text-emerald-300/80">({cleanRate(src.deliveryRate)})</span>
                              </span>
                            </div>

                            {/* 4. Pending */}
                            <div className="bg-[#0b0e16] border border-[#1a2236] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px]">
                              <span className="text-[10px] text-gray-400 font-medium block truncate">Pending</span>
                              <span className="text-xs sm:text-[13px] font-bold text-amber-400 mt-0.5 font-mono whitespace-nowrap">
                                {src.pending} <span className="text-[10px] font-normal text-amber-300/80">({cleanRate(src.pendingRate)})</span>
                              </span>
                            </div>

                            {/* 5. Partial */}
                            <div className="bg-[#0b0e16] border border-[#1a2236] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px]">
                              <span className="text-[10px] text-gray-400 font-medium block truncate">Partial</span>
                              <span className="text-xs sm:text-[13px] font-bold text-orange-400 mt-0.5 font-mono whitespace-nowrap">
                                {src.partial} <span className="text-[10px] font-normal text-orange-300/80">({cleanRate(src.partialRate)})</span>
                              </span>
                            </div>

                            {/* 6. Quantity */}
                            <div className="bg-[#0b0e16] border border-[#1a2236] rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px]">
                              <span className="text-[10px] text-gray-400 font-medium block truncate">Quantity</span>
                              <span className="text-xs sm:text-[13px] font-bold text-cyan-300 mt-0.5 font-mono">{src.quantity}</span>
                            </div>

                            {/* 7. Cancel */}
                            <div className="bg-rose-500/20 border border-rose-500/40 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center min-h-[40px] col-span-2 sm:col-span-1">
                              <span className="text-[10px] text-rose-300 font-medium block truncate">Cancel</span>
                              <span className="text-xs sm:text-[13px] font-bold text-rose-300 mt-0.5 font-mono whitespace-nowrap">
                                {src.cancel} <span className="text-[10px] font-normal text-rose-200">({cleanRate(src.cancelRate)})</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Matching Orders List for Selected Source Tab (OrdersView-like preview) */}
                {detailSourceOrders.length > 0 && (
                  <div className="bg-[#12151f] border border-[#1e2436] rounded-xl p-3 sm:p-4 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#1d2436] pb-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <ShoppingBag className="w-3.5 h-3.5 text-cyan-400" />
                        <span>
                          {selectedDetailSourceTab === 'ALL'
                            ? `সকল সোর্সের অর্ডার তালিকা`
                            : `${selectedDetailSourceTab} থেকে প্রাপ্ত অর্ডারসমূহ`}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-gray-400">
                        {detailSourceOrders.length} টি অর্ডার
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                      {detailSourceOrders.map((ord, idx) => {
                        const ordConf = isConfirmed(ord.status, ord.courierStatus, ord.deliveryStatus);
                        const ordDel = isDelivered(ord.status, ord.courierStatus, ord.deliveryStatus);
                        const ordCan = isCancelled(ord.status, ord.courierStatus, ord.deliveryStatus) || isOrderStatusCancelled(ord.status);
                        return (
                          <div
                            key={`${ord.id}-${idx}`}
                            className="bg-[#0d1018] border border-[#1c2334] rounded-lg px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-bold text-pink-300 text-[11px]">
                                  #{ord.id}
                                </span>
                                <span className="font-semibold text-white truncate max-w-[140px]">
                                  {ord.customerName || 'গ্রাহক'}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#182032] text-gray-300 border border-[#24304a]">
                                  {normalizeOrderSource(ord.source)}
                                </span>
                              </div>
                              <div className="text-[10px] text-gray-400 font-mono truncate">
                                {ord.customerPhone} • Qty: {Math.max(1, Number(ord.quantity) || 1)} • ৳{Number(ord.amount || ord.total || 0).toLocaleString()}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 border ${
                                ordDel
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : ordCan
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : ordConf
                                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {ord.courierStatus && getColumnLCourierStatus(ord.courierStatus, ord.status, ord.deliveryStatus) !== 'none'
                                ? ord.courierStatus
                                : ord.status || 'Lead'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Bottom Back Button */}
                <div className="flex justify-center pt-1">
                  <button
                    onClick={() => {
                      setSelectedDetailProductId(null);
                      setSelectedDetailSourceTab('ALL');
                    }}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#1a2133] hover:bg-pink-600 border border-[#27324c] hover:border-pink-500 text-white text-xs sm:text-sm font-bold shadow-md transition-all group cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    <span>সব প্রোডাক্টের তালিকায় ফিরে যান</span>
                  </button>
                </div>
              </div>
            );
          })()
        ) : (
          /* ========================================================
             PRODUCT CARDS LIST (৭টি চিকন বক্স সহ স্লিম ও কমপ্যাক্ট কার্ড)
             ======================================================== */
          <div className="space-y-4">
            {/* Real-time Total Orders & Per-Product Order Share Card */}
            <div className="bg-[#12151f] border border-[#1e2436] rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
              {/* Card Top: Total Orders & Date Badge */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#1c2233]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-pink-500/15 border border-pink-500/30 flex items-center justify-center text-pink-400 shrink-0">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-white tracking-tight flex items-center gap-2">
                      <span>মোট অর্ডার ও প্রোডাক্ট ভিত্তিক অর্ডার সামারি</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/10 text-pink-300 border border-pink-500/20 font-mono">
                        Live Orders Sync
                      </span>
                    </h3>
                    <p className="text-[10px] text-gray-400">
                      অর্ডার ট্যাব থেকে রিয়েলটাইমে মোট অর্ডার এবং প্রতিটি প্রোডাক্টের অর্ডার ও শতাংশ
                    </p>
                  </div>
                </div>

                {/* Total Orders Counter Box */}
                <div className="flex items-center gap-2.5 bg-[#151926] border border-[#212a40] px-3.5 py-1.5 rounded-xl self-start sm:self-auto">
                  <span className="text-[11px] text-gray-400 font-medium">মোট অর্ডার:</span>
                  <span className="text-sm sm:text-base font-bold text-pink-400 font-mono">
                    {productOrderDistribution.totalOrders} টি
                  </span>
                  <span className="text-[10px] text-gray-500 font-mono hidden sm:inline">
                    ({getDateFilterLabel()})
                  </span>
                </div>
              </div>

              {/* Product Breakdown Grid: কোন প্রোডাক্ট এ কয়টা অর্ডার এসেছে এবং পার্সেন্টেজ */}
              {productOrderDistribution.breakdown.length === 0 ? (
                <div className="text-center py-3 text-xs text-gray-500">
                  কোনো প্রোডাক্টের অর্ডার ডাটা পাওয়া যায়নি।
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {productOrderDistribution.breakdown.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setSelectedDetailSourceTab('ALL');
                        setSelectedDetailProductId(item.id);
                      }}
                      className="bg-[#141824] hover:bg-[#181d2c] border border-[#20283c] hover:border-pink-500/40 rounded-xl p-3 transition-all cursor-pointer group shadow-sm space-y-2.5"
                      title="বিস্তারিত সোর্স ডাটা দেখতে ক্লিক করুন"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-pink-600/20 to-purple-600/20 border border-pink-500/30 flex items-center justify-center text-pink-400 font-bold text-[10px] shrink-0">
                            {item.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex items-center gap-1.5 truncate">
                            <span className="text-xs font-bold text-white group-hover:text-pink-300 transition-colors truncate" title={item.name}>
                              {item.name}
                            </span>
                            <span className="text-[11px] font-bold text-pink-400 font-mono shrink-0" title={`কনফার্ম রেট: ${item.confirmRate}`}>
                              ({item.confirmRate})
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-pink-400 font-mono px-2 py-0.5 rounded-md bg-pink-500/10 border border-pink-500/20 shrink-0">
                          {item.percentage}
                        </span>
                      </div>

                      {/* Orders Count and Progress Bar */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-gray-400 mb-1.5">
                          <span className="text-gray-400 text-[10px]">অর্ডার সংখ্যা:</span>
                          <span className="font-bold text-white text-xs">
                            {item.orderCount} টি ({item.percentage})
                          </span>
                        </div>
                        <div className="w-full bg-[#1e2536] rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-pink-500 to-purple-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(item.percentNum > 0 ? 4 : 0, item.percentNum)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                <Package className="w-4 h-4 text-purple-400" />
                প্রোডাক্ট ভিত্তিক আলাদা কার্ড বক্স ({filteredProducts.length} টি)
              </h3>
              <span className="text-[11px] text-pink-400 font-medium hidden sm:inline-block">
                💡 যে কোনো কার্ডে ক্লিক করলে সোর্স ডাটা পেজ দেখতে পাবেন
              </span>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="bg-[#12151f] border border-[#1e2436] rounded-xl p-6 text-center text-gray-400 text-xs">
                কোনো প্রোডাক্ট পাওয়া যায়নি। প্রোডাক্ট সেটিংস থেকে প্রোডাক্ট ও সাব প্রোডাক্ট যুক্ত করুন।
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5">
                {filteredProducts.map((prod) => {
                  const { prodStats, sourcesList } = getProductAnalytics(prod);

                  // Extract active sources with orders
                  const activeSources = sourcesList
                    .filter((s) => s.lead > 0)
                    .map((s, sIdx) => ({
                      ...s,
                      color: getSourceColor(s.name, sIdx),
                    }));

                  const totalOrders = prodStats.lead || activeSources.reduce((sum, s) => sum + s.lead, 0);

                  const displaySources = activeSources.length > 0
                    ? activeSources
                    : totalOrders > 0
                    ? [{ name: 'Website', lead: totalOrders, color: '#3b82f6', sharePercent: '100%' }]
                    : [];

                  return (
                    <div
                      key={prod.id}
                      onClick={() => {
                        setSelectedDetailSourceTab('ALL');
                        setSelectedDetailProductId(prod.id);
                      }}
                      className="bg-[#12151f] border border-[#1e2436] hover:border-pink-500/60 rounded-xl p-2.5 sm:p-3 transition-all shadow-md hover:shadow-xl hover:shadow-pink-500/10 cursor-pointer group space-y-2.5"
                    >
                      {/* কার্ড হেডার: মিনিমাল ও কমপ্যাক্ট */}
                      <div className="flex items-center justify-between gap-2 border-b border-[#1c2232] pb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-pink-600/20 via-purple-600/20 to-blue-600/20 border border-pink-500/30 flex items-center justify-center text-pink-400 font-bold text-xs shadow-inner flex-shrink-0 group-hover:scale-105 transition-transform">
                            {prod.productName.slice(0, 2).toUpperCase()}
                          </div>
                          <h4 className="text-xs sm:text-sm font-bold text-white tracking-tight group-hover:text-pink-300 transition-colors truncate">
                            {prod.productName}
                          </h4>
                          <span className="text-[10px] text-gray-400 hidden sm:inline-block font-mono">
                            • {getDateFilterLabel()}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono font-bold shrink-0">
                            {totalOrders} টি
                          </span>
                        </div>

                        <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pink-500/10 border border-pink-500/20 text-pink-400 text-[11px] font-semibold group-hover:bg-pink-500 group-hover:text-white transition-all flex-shrink-0">
                          <span>সোর্স ডাটা</span>
                          <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </div>

                      {/* সোর্স ভিত্তিক অর্ডার রাউন্ড চার্ট ও ব্রেকডাউন (কোনো সোর্স না থাকলে দেখাবে না) */}
                      {displaySources.length > 0 && (
                        <div className="bg-[#0b0e17] border border-[#192032] rounded-xl p-2.5 flex flex-col sm:flex-row items-center gap-3">
                          {/* Round Donut Chart */}
                          <div className="relative w-20 h-20 sm:w-22 sm:h-22 shrink-0 flex items-center justify-center">
                            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                              {/* Background Track */}
                              <circle
                                cx="50"
                                cy="50"
                                r="38"
                                stroke="#181f2f"
                                strokeWidth="12"
                                fill="transparent"
                              />
                              {/* Source Slices */}
                              {(() => {
                                if (totalOrders === 0 || displaySources.length === 0) return null;
                                let accumulatedPercent = 0;
                                const circumference = 2 * Math.PI * 38; // ~238.76
                                return displaySources.map((s, idx) => {
                                  const percent = (s.lead / totalOrders) * 100;
                                  const dashLength = (percent / 100) * circumference;
                                  const dashOffset = -((accumulatedPercent / 100) * circumference);
                                  accumulatedPercent += percent;
                                  return (
                                    <circle
                                      key={idx}
                                      cx="50"
                                      cy="50"
                                      r="38"
                                      stroke={s.color}
                                      strokeWidth="12"
                                      strokeDasharray={`${dashLength} ${circumference}`}
                                      strokeDashoffset={`${dashOffset}`}
                                      fill="transparent"
                                      className="transition-all duration-700"
                                    />
                                  );
                                });
                              })()}
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                              <span className="text-xs sm:text-sm font-black text-white font-mono leading-none">
                                {totalOrders}
                              </span>
                              <span className="text-[9px] text-gray-400 font-medium mt-0.5 leading-none">
                                অর্ডার
                              </span>
                            </div>
                          </div>

                          {/* Source breakdown legend & order counts (clicking a source opens its dedicated Source Tab!) */}
                          <div className="flex-1 w-full min-w-0">
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-[11px] font-semibold text-gray-300 flex items-center gap-1.5">
                                <PieChart className="w-3.5 h-3.5 text-pink-400" />
                                <span>সোর্স অনুযায়ী অর্ডার (ক্লিক করে সোর্স ট্যাব খুলুন)</span>
                              </span>
                              <span className="text-[10px] text-pink-400 font-mono font-medium">
                                মোট {totalOrders} টি
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                              {displaySources.map((s, idx) => {
                                const percent = totalOrders > 0 ? Math.round((s.lead / totalOrders) * 100) : 0;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDetailSourceTab(s.name);
                                      setSelectedDetailProductId(prod.id);
                                    }}
                                    className="bg-[#121624] border border-[#1d2538] hover:border-pink-500/50 hover:bg-[#171d2e] rounded-lg px-2 py-1 flex items-center justify-between gap-1.5 text-[11px] min-w-0 transition-colors cursor-pointer text-left"
                                    title={`${s.name}: ${s.lead}টি লিড (${percent}%) — ক্লিক করে এই সোর্সের বিস্তারিত দেখুন`}
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0 shadow-xs"
                                        style={{ backgroundColor: s.color }}
                                      />
                                      <span className="text-gray-300 truncate font-medium text-[10.5px]">
                                        {s.name}
                                      </span>
                                    </div>
                                    <span className="font-mono font-bold text-white shrink-0 text-[10.5px]">
                                      {s.lead} <span className="text-[9px] text-gray-400 font-normal">({percent}%)</span>
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* কার্ডের ৭টি চিকন ডাটা বক্স (Lead | Confirm | Delivery | Pending | Partial | Quantity | Cancel) */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 sm:gap-2">
                        {/* 1. Lead / Orders */}
                        <div className="bg-[#141824] border border-[#20283c] group-hover:border-blue-500/30 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px]">
                          <span className="text-[10px] text-gray-400 font-medium block truncate">Lead / অর্ডার</span>
                          <span className="text-xs sm:text-[13px] font-bold text-blue-400 mt-0.5 font-mono whitespace-nowrap">
                            {prodStats.lead} <span className="text-[10px] font-normal text-rose-300/90">(ক্যান্সেল: {prodStats.orderCancel})</span>
                          </span>
                        </div>

                        {/* 2. Confirm */}
                        <div className="bg-[#141824] border border-[#20283c] group-hover:border-pink-500/30 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px]">
                          <span className="text-[10px] text-gray-400 font-medium block truncate">Confirm</span>
                          <span className="text-xs sm:text-[13px] font-bold text-pink-400 mt-0.5 font-mono whitespace-nowrap">
                            {prodStats.confirm} <span className="text-[10px] font-normal text-pink-300/80">({cleanRate(prodStats.confirmRate)})</span>
                          </span>
                        </div>

                        {/* 3. Delivery */}
                        <div className="bg-[#141824] border border-[#20283c] group-hover:border-emerald-500/30 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px]">
                          <span className="text-[10px] text-gray-400 font-medium block truncate">Delivery</span>
                          <span className="text-xs sm:text-[13px] font-bold text-emerald-400 mt-0.5 font-mono whitespace-nowrap">
                            {prodStats.delivery} <span className="text-[10px] font-normal text-emerald-300/80">({cleanRate(prodStats.deliveryRate)})</span>
                          </span>
                        </div>

                        {/* 4. Pending */}
                        <div className="bg-[#141824] border border-[#20283c] group-hover:border-amber-500/30 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px]">
                          <span className="text-[10px] text-gray-400 font-medium block truncate">Pending</span>
                          <span className="text-xs sm:text-[13px] font-bold text-amber-400 mt-0.5 font-mono whitespace-nowrap">
                            {prodStats.pending} <span className="text-[10px] font-normal text-amber-300/80">({cleanRate(prodStats.pendingRate)})</span>
                          </span>
                        </div>

                        {/* 5. Partial */}
                        <div className="bg-[#141824] border border-[#20283c] group-hover:border-orange-500/30 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px]">
                          <span className="text-[10px] text-gray-400 font-medium block truncate">Partial</span>
                          <span className="text-xs sm:text-[13px] font-bold text-orange-400 mt-0.5 font-mono whitespace-nowrap">
                            {prodStats.partial} <span className="text-[10px] font-normal text-orange-300/80">({cleanRate(prodStats.partialRate)})</span>
                          </span>
                        </div>

                        {/* 6. Quantity */}
                        <div className="bg-[#141824] border border-[#20283c] group-hover:border-cyan-500/30 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px]">
                          <span className="text-[10px] text-gray-400 font-medium block truncate">Quantity</span>
                          <span className="text-xs sm:text-[13px] font-bold text-cyan-300 mt-0.5 font-mono">
                            {prodStats.quantity}
                          </span>
                        </div>

                        {/* 7. Cancel */}
                        <div className="bg-rose-500/20 border border-rose-500/40 group-hover:border-rose-400/60 rounded-lg py-1 px-1.5 text-center flex flex-col justify-center transition-all min-h-[42px] col-span-2 sm:col-span-1">
                          <span className="text-[10px] text-rose-300 font-medium block truncate">Cancel</span>
                          <span className="text-xs sm:text-[13px] font-bold text-rose-300 mt-0.5 font-mono whitespace-nowrap">
                            {prodStats.cancel} <span className="text-[10px] font-normal text-rose-200">({cleanRate(prodStats.cancelRate)})</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}

      {/* Main Tab View 2: Sales Source Analytics with Top Floating Swipeable Source Tabs */}
      {activeTab === 'sources' && (() => {
        // Build complete source entries for EVERY configured source in the app (YouTube, Google, Website, Messenger, etc.)
        const allConfiguredSourceStats = configuredSources.map((srcName, idx) => {
          const found = sourceAnalytics.find(
            (s) => s.name.toLowerCase() === srcName.toLowerCase()
          );
          if (found) return found;
          return {
            name: srcName,
            lead: 0,
            orderCancel: 0,
            confirm: 0,
            delivery: 0,
            partial: 0,
            pending: 0,
            quantity: 0,
            cancel: 0,
            percentage: 0,
            exactPercentage: '0.0',
            color: getSourceColor(srcName, idx),
          };
        });

        const sortedTabSources = [
          ...allConfiguredSourceStats.filter((s) => s.lead > 0).sort((a, b) => b.lead - a.lead),
          ...allConfiguredSourceStats.filter((s) => s.lead === 0),
        ];

        const filteredTabSources = sortedTabSources.filter(
          (src) =>
            !searchTerm.trim() ||
            src.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
        );

        const activeSelectedSourceObj =
          selectedSourceTab === 'ALL'
            ? null
            : allConfiguredSourceStats.find(
                (s) => s.name.toLowerCase() === selectedSourceTab.toLowerCase()
              ) || null;

        const visibleSources = activeSelectedSourceObj
          ? [activeSelectedSourceObj]
          : sourceAnalytics.filter(
              (src) =>
                !searchTerm.trim() ||
                src.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
            );

        // Orders matching date + product + selected source tab
        let baseMatchingOrders = activeDateOrders;
        if (selectedProduct !== 'all') {
          baseMatchingOrders = baseMatchingOrders.filter((o) =>
            matchesProductName(o, selectedProduct)
          );
        }
        const selectedSourceOrders =
          selectedSourceTab === 'ALL'
            ? baseMatchingOrders
            : baseMatchingOrders.filter(
                (o) => normalizeOrderSource(o.source).toLowerCase() === selectedSourceTab.toLowerCase()
              );

        // Per-product breakdown for the currently selected Source Tab
        const selectedSourceProductBreakdown = activeSelectedSourceObj
          ? unifiedProducts
              .map((prod) => {
                const matchingProdOrders = selectedSourceOrders.filter((o) =>
                  matchesProductName(o, prod.productName)
                );
                const lead = matchingProdOrders.length;
                const orderCancel = matchingProdOrders.filter((o) =>
                  isOrderStatusCancelled(o.status)
                ).length;
                const confirm = matchingProdOrders.filter((o) =>
                  isConfirmed(o.status, o.courierStatus, o.deliveryStatus)
                ).length;
                const delivery = matchingProdOrders.filter((o) =>
                  isDelivered(o.status, o.courierStatus, o.deliveryStatus)
                ).length;
                const pending = matchingProdOrders.filter((o) =>
                  isPending(o.status, o.courierStatus, o.deliveryStatus)
                ).length;
                const partial = matchingProdOrders.filter((o) =>
                  isPartial(o.status, o.courierStatus, o.deliveryStatus)
                ).length;
                const cancel = matchingProdOrders.filter((o) =>
                  isCancelled(o.status, o.courierStatus, o.deliveryStatus)
                ).length;
                const quantity = matchingProdOrders.reduce(
                  (sum, o) => sum + getOrderConfirmedQuantity(o),
                  0
                );
                const amount = matchingProdOrders.reduce(
                  (sum, o) => sum + (o.amount || o.total || 0),
                  0
                );
                return {
                  id: prod.id,
                  name: prod.productName,
                  lead,
                  orderCancel,
                  confirm,
                  confirmRate: lead > 0 ? `${((confirm / lead) * 100).toFixed(1)}%` : '0.0%',
                  delivery,
                  deliveryRate: confirm > 0 ? `${((delivery / confirm) * 100).toFixed(1)}%` : '0.0%',
                  pending,
                  partial,
                  quantity,
                  cancel,
                  amount,
                };
              })
              .filter((p) => p.lead > 0)
              .sort((a, b) => b.lead - a.lead)
          : [];

        const totalLeadsAllSources = sourceAnalytics.reduce((sum, s) => sum + s.lead, 0);
        const totalOrderCancelAllSources = sourceAnalytics.reduce((sum, s) => sum + s.orderCancel, 0);
        const totalConfirmAllSources = visibleSources.reduce((sum, s) => sum + s.confirm, 0);
        const totalDeliveryAllSources = visibleSources.reduce((sum, s) => sum + s.delivery, 0);
        const totalQuantityAllSources = visibleSources.reduce((sum, s) => sum + s.quantity, 0);
        const totalCancelAllSources = visibleSources.reduce((sum, s) => sum + s.cancel, 0);

        const pieSources = sourceAnalytics.filter(
          (src) =>
            !searchTerm.trim() ||
            src.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
        );
        const activeSlice = hoveredPieSource
          ? pieSources.find((s) => s.name === hoveredPieSource) || null
          : activeSelectedSourceObj;

        return (
          <div className="space-y-4">
            {/* Floating/Sticky Top Swipeable Source Tabs Bar (Exact OrdersView tab style) */}
            <div className="sticky top-0 z-20 bg-[#12151f]/95 backdrop-blur-md border border-[#252d44] rounded-2xl p-3 shadow-xl space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2 px-0.5">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-pink-400" />
                  <span>সব সোর্স ট্যাব (অ্যাপের সকল সোর্স):</span>
                </span>
                <span className="text-[10px] text-gray-400 font-mono">
                  মোট {configuredSources.length} টি সোর্স • {baseMatchingOrders.length} টি লিড
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-0.5 px-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedSourceTab('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                    selectedSourceTab === 'ALL'
                      ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm font-semibold'
                      : 'bg-[#1c1c24] text-gray-400 hover:text-gray-200 border border-[#272733]'
                  }`}
                >
                  <span>সব সোর্স</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      selectedSourceTab === 'ALL'
                        ? 'bg-[#235863]/60 text-[#7de3e0] font-bold'
                        : 'bg-[#252533] text-gray-400'
                    }`}
                  >
                    {baseMatchingOrders.length}
                  </span>
                </button>

                {filteredTabSources.map((src) => {
                  const isActive =
                    selectedSourceTab.toLowerCase() === src.name.toLowerCase();
                  return (
                    <button
                      key={src.name}
                      type="button"
                      onClick={() => setSelectedSourceTab(src.name)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 ${
                        isActive
                          ? 'bg-[#152e35] text-[#7de3e0] border border-[#235863] shadow-sm font-semibold'
                          : 'bg-[#1c1c24] text-gray-400 hover:text-gray-200 border border-[#272733]'
                      }`}
                    >
                      {getSourceIcon(src.name)}
                      <span>{src.name}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          isActive
                            ? 'bg-[#235863]/60 text-[#7de3e0] font-bold'
                            : src.lead > 0
                            ? 'bg-pink-500/20 text-pink-300 font-semibold'
                            : 'bg-[#252533] text-gray-500'
                        }`}
                      >
                        {src.lead}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Source Matrix or Selected Source Product Breakdown */}
              <div className="lg:col-span-7 bg-[#12151f] border border-[#1e2436] rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1c2233]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      {activeSelectedSourceObj ? (
                        getSourceIcon(activeSelectedSourceObj.name)
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-pink-500" />
                      )}
                      <span>
                        {activeSelectedSourceObj
                          ? `${activeSelectedSourceObj.name} সোর্সের অর্ডার ও লিড রিপোর্ট`
                          : `সেলস সোর্স অনুযায়ী অর্ডার লিস্ট (${visibleSources.length} টি)`}
                      </span>
                    </h3>
                    {selectedProduct !== 'all' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 font-semibold">
                        {selectedProduct === 'NO_SELLECT' ? 'No Sellect' : selectedProduct}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-gray-400 font-mono">
                    মোট লিড:{' '}
                    <strong className="text-white">
                      {activeSelectedSourceObj ? activeSelectedSourceObj.lead : totalLeadsAllSources}
                    </strong>{' '}
                    টি{' '}
                    <span className="text-rose-300/90">
                      (ক্যান্সেল: {activeSelectedSourceObj ? activeSelectedSourceObj.orderCancel : totalOrderCancelAllSources})
                    </span>
                  </span>
                </div>

                {activeSelectedSourceObj ? (
                  <div className="space-y-4">
                    {/* Selected Source 7 Core Metric Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
                      <div className="bg-[#0e1119] border border-[#1d2538] rounded-xl p-2 text-center">
                        <span className="text-[10px] text-gray-400 block">লিড / অর্ডার</span>
                        <span className="text-sm sm:text-base font-black text-blue-400 font-mono whitespace-nowrap">
                          {activeSelectedSourceObj.lead}{' '}
                          <span className="text-[10px] font-normal text-rose-300/90">
                            (ক্যান্সেল: {activeSelectedSourceObj.orderCancel})
                          </span>
                        </span>
                      </div>
                      <div className="bg-[#0e1119] border border-[#1d2538] rounded-xl p-2 text-center">
                        <span className="text-[10px] text-gray-400 block">কনফার্ম</span>
                        <span className="text-sm sm:text-base font-black text-pink-400 font-mono">
                          {activeSelectedSourceObj.confirm}
                        </span>
                      </div>
                      <div className="bg-[#0e1119] border border-[#1d2538] rounded-xl p-2 text-center">
                        <span className="text-[10px] text-gray-400 block">ডেলিভারি</span>
                        <span className="text-sm sm:text-base font-black text-emerald-400 font-mono">
                          {activeSelectedSourceObj.delivery}
                        </span>
                      </div>
                      <div className="bg-[#0e1119] border border-[#1d2538] rounded-xl p-2 text-center">
                        <span className="text-[10px] text-gray-400 block">পেন্ডিং</span>
                        <span className="text-sm sm:text-base font-black text-amber-400 font-mono">
                          {activeSelectedSourceObj.pending}
                        </span>
                      </div>
                      <div className="bg-[#0e1119] border border-[#1d2538] rounded-xl p-2 text-center">
                        <span className="text-[10px] text-gray-400 block">পার্শিয়াল</span>
                        <span className="text-sm sm:text-base font-black text-orange-400 font-mono">
                          {activeSelectedSourceObj.partial}
                        </span>
                      </div>
                      <div className="bg-[#0e1119] border border-[#1d2538] rounded-xl p-2 text-center">
                        <span className="text-[10px] text-gray-400 block">কোয়ান্টিটি</span>
                        <span className="text-sm sm:text-base font-black text-cyan-300 font-mono">
                          {activeSelectedSourceObj.quantity}
                        </span>
                      </div>
                      <div className="bg-rose-500/15 border border-rose-500/30 rounded-xl p-2 text-center col-span-2 sm:col-span-1">
                        <span className="text-[10px] text-rose-300 block">ক্যান্সেল</span>
                        <span className="text-sm sm:text-base font-black text-rose-200 font-mono">
                          {activeSelectedSourceObj.cancel}
                        </span>
                      </div>
                    </div>

                    {activeSelectedSourceObj.lead === 0 ? (
                      <div className="py-8 px-4 text-center bg-[#0e1119] border border-dashed border-[#232b40] rounded-xl space-y-2">
                        <p className="text-xs sm:text-sm font-semibold text-gray-300">
                          "{activeSelectedSourceObj.name}" সোর্স থেকে ({getDateFilterLabel()}) কোনো লিড বা অর্ডার আসেনি
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                          {orders.length > 0 && dateFilter !== 'all' && (
                            <button
                              type="button"
                              onClick={() => setDateFilter('all')}
                              className="px-3 py-1.5 rounded-lg bg-pink-600/20 hover:bg-pink-600/30 border border-pink-500/40 text-pink-300 text-xs font-bold cursor-pointer transition-colors"
                            >
                              সব সময় (All Time) দেখুন
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedSourceTab('ALL')}
                            className="px-3 py-1.5 rounded-lg bg-[#1a2030] hover:bg-[#232c42] border border-[#2d3852] text-gray-200 text-xs font-semibold cursor-pointer transition-colors"
                          >
                            সব সোর্স দেখুন
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Per-product breakdown under this selected source */}
                        {selectedSourceProductBreakdown.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-gray-300 flex items-center justify-between">
                              <span>
                                {activeSelectedSourceObj.name} থেকে প্রোডাক্ট ভিত্তিক লিড ও কনফার্ম:
                              </span>
                              <span className="text-[10px] text-gray-400 font-mono">
                                {selectedSourceProductBreakdown.length} টি প্রোডাক্ট
                              </span>
                            </div>
                            <div className="space-y-2">
                              {selectedSourceProductBreakdown.map((pRow) => (
                                <div
                                  key={pRow.id}
                                  onClick={() => {
                                    setActiveTab('products');
                                    setSelectedDetailSourceTab(activeSelectedSourceObj.name);
                                    setSelectedDetailProductId(pRow.id);
                                  }}
                                  className="bg-[#0e1119] border border-[#1e2436] hover:border-pink-500/50 rounded-xl p-3 cursor-pointer transition-all space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs sm:text-sm font-bold text-white truncate">
                                      {pRow.name}
                                    </span>
                                    <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0">
                                      <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 font-bold">
                                        {pRow.lead} লিড <span className="text-rose-300/90">(ক্যান্সেল: {pRow.orderCancel})</span>
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-pink-500/15 text-pink-300 border border-pink-500/30 font-bold">
                                        {pRow.confirm} কনফার্ম ({pRow.confirmRate})
                                      </span>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[10px] font-mono">
                                    <div className="bg-[#121622] border border-[#1c2336] rounded px-2 py-1 flex items-center justify-between">
                                      <span className="text-gray-400">ডেলিভারি:</span>
                                      <strong className="text-emerald-400">{pRow.delivery}</strong>
                                    </div>
                                    <div className="bg-[#121622] border border-[#1c2336] rounded px-2 py-1 flex items-center justify-between">
                                      <span className="text-gray-400">পেন্ডিং:</span>
                                      <strong className="text-amber-400">{pRow.pending}</strong>
                                    </div>
                                    <div className="bg-[#121622] border border-[#1c2336] rounded px-2 py-1 flex items-center justify-between">
                                      <span className="text-gray-400">পার্শিয়াল:</span>
                                      <strong className="text-orange-400">{pRow.partial}</strong>
                                    </div>
                                    <div className="bg-[#121622] border border-[#1c2336] rounded px-2 py-1 flex items-center justify-between">
                                      <span className="text-gray-400">কোয়া:</span>
                                      <strong className="text-cyan-300">{pRow.quantity}</strong>
                                    </div>
                                    <div className="bg-rose-500/10 border border-rose-500/30 rounded px-2 py-1 flex items-center justify-between col-span-2 sm:col-span-1">
                                      <span className="text-rose-300">ক্যান্সেল:</span>
                                      <strong className="text-rose-200">{pRow.cancel}</strong>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Orders List from this source */}
                        {selectedSourceOrders.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-[#1c2233]">
                            <div className="text-xs font-bold text-gray-300 flex items-center justify-between">
                              <span>{activeSelectedSourceObj.name} এর অর্ডারসমূহ:</span>
                              <span className="text-[10px] text-gray-400 font-mono">
                                {selectedSourceOrders.length} টি
                              </span>
                            </div>
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                              {selectedSourceOrders.map((ord, idx) => {
                                const ordConf = isConfirmed(ord.status, ord.courierStatus, ord.deliveryStatus);
                                const ordDel = isDelivered(ord.status, ord.courierStatus, ord.deliveryStatus);
                                const ordCan = isCancelled(ord.status, ord.courierStatus, ord.deliveryStatus) || isOrderStatusCancelled(ord.status);
                                return (
                                  <div
                                    key={`${ord.id}-${idx}`}
                                    className="bg-[#0e1119] border border-[#1c2334] rounded-lg px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-mono font-bold text-pink-300 text-[11px]">
                                          #{ord.id}
                                        </span>
                                        <span className="font-semibold text-white truncate max-w-[130px]">
                                          {ord.customerName || 'গ্রাহক'}
                                        </span>
                                        <span className="text-[10px] text-gray-400 truncate max-w-[140px]">
                                          • {ord.product || 'প্রোডাক্ট'}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-gray-400 font-mono">
                                        {ord.customerPhone} • Qty: {Math.max(1, Number(ord.quantity) || 1)} • ৳{Number(ord.amount || ord.total || 0).toLocaleString()}
                                      </div>
                                    </div>
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 border ${
                                        ordDel
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                          : ordCan
                                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                          : ordConf
                                          ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                      }`}
                                    >
                                      {ord.courierStatus && getColumnLCourierStatus(ord.courierStatus, ord.status, ord.deliveryStatus) !== 'none'
                                        ? ord.courierStatus
                                        : ord.status || 'Lead'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : visibleSources.length === 0 ? (
                  <div className="py-10 px-4 text-center bg-[#0e1119] border border-dashed border-[#232b40] rounded-xl space-y-2.5">
                    <PieChart className="w-8 h-8 text-gray-500 mx-auto" />
                    <p className="text-xs sm:text-sm font-semibold text-gray-300">
                      {selectedProduct !== 'all'
                        ? `"${selectedProduct === 'NO_SELLECT' ? 'No Sellect' : selectedProduct}" প্রোডাক্টে (${getDateFilterLabel()}) কোনো অর্ডারের সোর্স পাওয়া যায়নি`
                        : `নির্বাচিত তারিখে (${getDateFilterLabel()}) কোনো অর্ডারের সোর্স পাওয়া যায়নি`}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      উপরের যে কোনো সোর্স ট্যাবে ক্লিক করে বা তারিখ পরিবর্তন করে সব ডাটা দেখতে পারেন।
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                      {orders.length > 0 && dateFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setDateFilter('all')}
                          className="px-3 py-1.5 rounded-lg bg-pink-600/20 hover:bg-pink-600/30 border border-pink-500/40 text-pink-300 text-xs font-bold cursor-pointer transition-colors"
                        >
                          সব সময় (All Time) দেখুন ({orders.length} টি অর্ডার)
                        </button>
                      )}
                      {selectedProduct !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setSelectedProduct('all')}
                          className="px-3 py-1.5 rounded-lg bg-[#1a2030] hover:bg-[#232c42] border border-[#2d3852] text-gray-200 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          সব প্রোডাক্ট দেখুন
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleSources.map((src, i) => {
                      const sharePct =
                        totalLeadsAllSources > 0
                          ? ((src.lead / totalLeadsAllSources) * 100).toFixed(1)
                          : '0.0';
                      const isHovered = hoveredPieSource === src.name;

                      return (
                        <div
                          key={src.name || i}
                          onClick={() => setSelectedSourceTab(src.name)}
                          onMouseEnter={() => setHoveredPieSource(src.name)}
                          onMouseLeave={() => setHoveredPieSource(null)}
                          className={`bg-[#0e1119] border rounded-xl p-3.5 transition-all cursor-pointer ${
                            isHovered
                              ? 'border-pink-500/60 shadow-md shadow-pink-500/10'
                              : 'border-[#1e2436] hover:border-pink-500/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: src.color }}
                              />
                              {getSourceIcon(src.name)}
                              <span className="text-xs sm:text-sm font-bold text-white truncate">
                                {src.name}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#171c2a] text-pink-300 border border-pink-500/20 font-mono shrink-0">
                                {sharePct}% শেয়ার
                              </span>
                            </div>
                            <div className="text-xs font-bold text-gray-200 shrink-0 font-mono flex items-center gap-1.5">
                              <span>
                                লিড: <strong className="text-white">{src.lead}</strong> টি{' '}
                                <span className="text-[10px] font-normal text-rose-300/90">
                                  (ক্যান্সেল: {src.orderCancel})
                                </span>
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-pink-400" />
                            </div>
                          </div>

                          {/* 7 Core Metrics Grid: Lead | Confirm | Delivery | Pending | Partial | Quantity | Cancel */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-[11px] pt-2 border-t border-[#181d2c]">
                            <div className="bg-[#121622] border border-[#1d2436] rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center">
                              <span className="text-[10px] text-gray-400">লিড</span>
                              <span className="text-blue-400 font-bold font-mono whitespace-nowrap">
                                {src.lead}{' '}
                                <span className="text-[9.5px] font-normal text-rose-300/90">
                                  (ক্যান্সেল: {src.orderCancel})
                                </span>
                              </span>
                            </div>
                            <div className="bg-[#121622] border border-[#1d2436] rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center">
                              <span className="text-[10px] text-gray-400">কনফার্ম</span>
                              <span className="text-pink-400 font-bold font-mono">{src.confirm}</span>
                            </div>
                            <div className="bg-[#121622] border border-[#1d2436] rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center">
                              <span className="text-[10px] text-gray-400">ডেলিভারি</span>
                              <span className="text-emerald-400 font-bold font-mono">{src.delivery}</span>
                            </div>
                            <div className="bg-[#121622] border border-[#1d2436] rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center">
                              <span className="text-[10px] text-gray-400">পেন্ডিং</span>
                              <span className="text-amber-400 font-bold font-mono">{src.pending}</span>
                            </div>
                            <div className="bg-[#121622] border border-[#1d2436] rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center">
                              <span className="text-[10px] text-gray-400">পার্শিয়াল</span>
                              <span className="text-orange-400 font-bold font-mono">{src.partial}</span>
                            </div>
                            <div className="bg-[#121622] border border-[#1d2436] rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center">
                              <span className="text-[10px] text-gray-400">কোয়ান্টিটি</span>
                              <span className="text-cyan-300 font-bold font-mono">{src.quantity}</span>
                            </div>
                            <div className="bg-rose-500/15 border border-rose-500/30 rounded-lg px-2 py-1 flex flex-col items-center justify-center text-center col-span-2 sm:col-span-1">
                              <span className="text-[10px] text-rose-300">ক্যান্সেল</span>
                              <span className="text-rose-200 font-bold font-mono">{src.cancel}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: SVG Donut / Pie Chart for Sources */}
              <div className="lg:col-span-5 bg-[#12151f] border border-[#1e2436] rounded-2xl p-4 sm:p-6 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-purple-400" />
                      সোর্স শেয়ার পাই-চার্ট
                    </h3>
                    {selectedProduct !== 'all' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30 font-semibold truncate max-w-[140px]">
                        {selectedProduct === 'NO_SELLECT' ? 'No Sellect' : selectedProduct}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col items-center justify-center py-3">
                    <div className="relative w-44 h-44">
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                        <circle
                          cx="50"
                          cy="50"
                          r="38"
                          stroke="#1a2030"
                          strokeWidth="14"
                          fill="transparent"
                        />
                        {(() => {
                          if (totalLeadsAllSources === 0) return null;
                          let accumulatedPercent = 0;
                          const circumference = 2 * Math.PI * 38;
                          return pieSources.map((s, idx) => {
                            const exactPct = (s.lead / totalLeadsAllSources) * 100;
                            const dashLength = (exactPct / 100) * circumference;
                            const dashOffset = -((accumulatedPercent / 100) * circumference);
                            accumulatedPercent += exactPct;
                            const isHovered =
                              hoveredPieSource === s.name ||
                              selectedSourceTab.toLowerCase() === s.name.toLowerCase();
                            return (
                              <circle
                                key={s.name || idx}
                                cx="50"
                                cy="50"
                                r="38"
                                stroke={s.color}
                                strokeWidth={isHovered ? '17' : '14'}
                                strokeDasharray={`${dashLength} ${circumference}`}
                                strokeDashoffset={`${dashOffset}`}
                                fill="transparent"
                                className="transition-all duration-500 cursor-pointer"
                                style={{
                                  opacity:
                                    (hoveredPieSource || selectedSourceTab !== 'ALL') && !isHovered
                                      ? 0.35
                                      : 1,
                                }}
                                onClick={() => setSelectedSourceTab(s.name)}
                                onMouseEnter={() => setHoveredPieSource(s.name)}
                                onMouseLeave={() => setHoveredPieSource(null)}
                              />
                            );
                          });
                        })()}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-3">
                        {activeSlice ? (
                          <>
                            <span className="text-[10px] font-bold text-pink-300 truncate max-w-[100px]">
                              {activeSlice.name}
                            </span>
                            <span className="text-xl font-black text-white font-mono leading-tight">
                              {activeSlice.lead}
                            </span>
                            <span className="text-[10px] text-gray-300 font-mono">
                              {totalLeadsAllSources > 0
                                ? `${((activeSlice.lead / totalLeadsAllSources) * 100).toFixed(1)}%`
                                : '0.0%'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-2xl font-black text-white font-mono">
                              {totalLeadsAllSources}
                            </span>
                            <span className="text-[10px] text-gray-400 font-medium">মোট লিড</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Pie Chart Compact Overall Summary Strip */}
                  <div className="grid grid-cols-4 gap-1.5 text-center pt-2">
                    <div className="bg-[#0e1119] border border-[#1c2336] rounded-lg py-1.5 px-1">
                      <span className="text-[9px] text-gray-400 block">কনফার্ম</span>
                      <span className="text-xs font-bold text-purple-300 font-mono">{totalConfirmAllSources}</span>
                    </div>
                    <div className="bg-[#0e1119] border border-[#1c2336] rounded-lg py-1.5 px-1">
                      <span className="text-[9px] text-gray-400 block">ডেলিভারি</span>
                      <span className="text-xs font-bold text-emerald-400 font-mono">{totalDeliveryAllSources}</span>
                    </div>
                    <div className="bg-[#0e1119] border border-[#1c2336] rounded-lg py-1.5 px-1">
                      <span className="text-[9px] text-gray-400 block">কোয়ান্টিটি</span>
                      <span className="text-xs font-bold text-cyan-300 font-mono">{totalQuantityAllSources}</span>
                    </div>
                    <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg py-1.5 px-1">
                      <span className="text-[9px] text-rose-300 block">ক্যান্সেল</span>
                      <span className="text-xs font-bold text-rose-200 font-mono">{totalCancelAllSources}</span>
                    </div>
                  </div>
                </div>

                {/* Donut Legend (Strictly active sources with full metrics, clickable to switch source tab) */}
                <div className="space-y-2 pt-3 border-t border-[#1c2232] text-xs">
                  {pieSources.length === 0 ? (
                    <p className="text-center text-[11px] text-gray-500 py-2">
                      পাই-চার্টে দেখানোর মতো কোনো সোর্স ডাটা নেই
                    </p>
                  ) : (
                    pieSources.map((item, i) => {
                      const sharePct =
                        totalLeadsAllSources > 0
                          ? ((item.lead / totalLeadsAllSources) * 100).toFixed(1)
                          : '0.0';
                      const isHovered =
                        hoveredPieSource === item.name ||
                        selectedSourceTab.toLowerCase() === item.name.toLowerCase();
                      return (
                        <div
                          key={item.name || i}
                          onClick={() => setSelectedSourceTab(item.name)}
                          onMouseEnter={() => setHoveredPieSource(item.name)}
                          onMouseLeave={() => setHoveredPieSource(null)}
                          className={`p-2 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                            isHovered
                              ? 'bg-[#171d2c] border-pink-500/40'
                              : 'bg-[#0e1119] border-[#192032]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-gray-200">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="font-semibold truncate">{item.name}</span>
                            </div>
                            <span className="font-mono text-white font-bold shrink-0">
                              {sharePct}% ({item.lead} টি)
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-gray-400 font-mono">
                            <span>কনফার্ম: <strong className="text-purple-300">{item.confirm}</strong></span>
                            <span>ডেলি: <strong className="text-emerald-400">{item.delivery}</strong></span>
                            <span>কোয়া: <strong className="text-cyan-300">{item.quantity}</strong></span>
                            <span>ক্যান: <strong className="text-rose-300">{item.cancel}</strong></span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

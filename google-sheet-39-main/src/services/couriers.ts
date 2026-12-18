import { Order } from '../types';
import {
  CustomProductGroup,
  getCustomProductGroups,
  getOrderCourierInvoice,
  resolveOrderToProductGroup,
} from './productConfig';

export type CourierProvider = 'steadfast' | 'pathao' | 'redx' | 'carrybee' | 'custom';

export interface CourierCredentials {
  // Steadfast
  apiKey?: string;
  secretKey?: string;
  // Pathao & Carrybee
  clientId?: string;
  clientSecret?: string;
  clientContext?: string; // Carrybee
  username?: string; // Pathao
  password?: string; // Pathao
  storeId?: string; // Pathao / Carrybee
  // RedX
  accessToken?: string;
  pickupStoreId?: string;
  defaultAreaId?: string;
  defaultAreaName?: string;
  // Carrybee / Custom
  cityId?: string;
  zoneId?: string;
  baseUrl?: string;
  webhookUrl?: string;
  customCode?: string;
}

export interface SavedCourierConfig {
  id: string;
  provider: CourierProvider;
  name: string;
  bnLabel?: string;
  enabled: boolean;
  sandbox?: boolean;
  credentials: CourierCredentials;
  updatedAt?: string;
}

export interface CourierSendItemResult {
  orderId: string;
  rowIndex?: number;
  pluginSiteId?: string;
  success: boolean;
  trackingCode?: string;
  consignmentId?: string;
  courierStatus?: string;
  courierName?: string;
  error?: string;
}

export interface CourierSendResponse {
  success: boolean;
  results: CourierSendItemResult[];
  errors: string[];
}

const COURIERS_STORAGE_KEY = 'aibd_saved_couriers_v1';
const SELECTED_COURIER_KEY = 'aibd_courier';

export const DEFAULT_COURIER_CONFIGS: SavedCourierConfig[] = [
  {
    id: 'steadfast',
    provider: 'steadfast',
    name: 'Steadfast',
    bnLabel: 'স্টেডফাস্ট',
    enabled: true,
    sandbox: false,
    credentials: {
      apiKey: '',
      secretKey: '',
    },
  },
  {
    id: 'carrybee',
    provider: 'carrybee',
    name: 'Carrybee',
    bnLabel: 'কারিবি',
    enabled: true,
    sandbox: false,
    credentials: {
      clientId: '',
      clientSecret: '',
      clientContext: '',
      storeId: '',
      baseUrl: 'https://developers.carrybee.com',
    },
  },
  {
    id: 'pathao',
    provider: 'pathao',
    name: 'Pathao',
    bnLabel: 'পাঠাও',
    enabled: true,
    sandbox: false,
    credentials: {
      clientId: '',
      clientSecret: '',
      username: '',
      password: '',
      storeId: '',
    },
  },
  {
    id: 'redx',
    provider: 'redx',
    name: 'RedX',
    bnLabel: 'রেডেক্স',
    enabled: true,
    sandbox: false,
    credentials: {
      accessToken: '',
      pickupStoreId: '',
      defaultAreaId: '',
      defaultAreaName: '',
    },
  },
];

export const hasCourierCredentials = (courier?: SavedCourierConfig | null): boolean => {
  if (!courier || !courier.credentials) return false;
  const c = courier.credentials;
  switch (courier.provider) {
    case 'steadfast':
      return Boolean(c.apiKey?.trim() && c.secretKey?.trim());
    case 'pathao':
      return Boolean(
        c.clientId?.trim() &&
          c.clientSecret?.trim() &&
          c.username?.trim() &&
          c.password?.trim()
      );
    case 'redx':
      return Boolean(c.accessToken?.trim());
    case 'carrybee':
      return Boolean(
        c.clientId?.trim() &&
          c.clientSecret?.trim() &&
          c.clientContext?.trim()
      );
    case 'custom':
      return Boolean(c.webhookUrl?.trim() || c.customCode?.trim() || c.apiKey?.trim());
    default:
      return false;
  }
};

const mergeWithDefaults = (rawList: any[]): SavedCourierConfig[] => {
  const byId = new Map<string, SavedCourierConfig>();
  DEFAULT_COURIER_CONFIGS.forEach((def) => {
    byId.set(def.id, { ...def, credentials: { ...def.credentials } });
  });

  if (Array.isArray(rawList)) {
    rawList.forEach((item: any) => {
      if (!item || !item.id) return;
      const id = String(item.id).trim();
      const existing = byId.get(id);
      if (existing) {
        byId.set(id, {
          ...existing,
          ...item,
          credentials: {
            ...existing.credentials,
            ...(item.credentials || {}),
          },
        });
      } else {
        byId.set(id, {
          id,
          provider: (item.provider as CourierProvider) || 'custom',
          name: String(item.name || id),
          bnLabel: item.bnLabel ? String(item.bnLabel) : undefined,
          enabled: item.enabled !== false,
          sandbox: Boolean(item.sandbox),
          credentials: { ...(item.credentials || {}) },
          updatedAt: item.updatedAt,
        });
      }
    });
  }

  return Array.from(byId.values());
};

export const getSavedCouriers = (): SavedCourierConfig[] => {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(COURIERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return mergeWithDefaults(parsed);
        }
      }
    } catch {}
  }
  return mergeWithDefaults([]);
};

export const saveSavedCouriers = (couriers: SavedCourierConfig[]): SavedCourierConfig[] => {
  const merged = mergeWithDefaults(couriers);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(COURIERS_STORAGE_KEY, JSON.stringify(merged));
    } catch {}
  }
  fetch('/api/couriers/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ couriers: merged }),
  }).catch(() => {});
  return merged;
};

export const fetchServerCouriers = async (): Promise<SavedCourierConfig[]> => {
  const local = getSavedCouriers();
  try {
    const res = await fetch('/api/couriers/config', { cache: 'no-store' });
    if (!res.ok) return local;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return local;
    const data = await res.json();
    if (!Array.isArray(data?.couriers)) return local;

    const serverList = mergeWithDefaults(data.couriers);
    // Prefer local entries when they already have credentials, fill missing ones from server
    const serverMap = new Map(serverList.map((s) => [s.id, s]));
    const combined = local.map((loc) => {
      const srv = serverMap.get(loc.id);
      if (srv && !hasCourierCredentials(loc) && hasCourierCredentials(srv)) {
        return srv;
      }
      return loc;
    });
    // Include any extra custom couriers from server
    const localIds = new Set(combined.map((c) => c.id));
    serverList.forEach((srv) => {
      if (!localIds.has(srv.id)) combined.push(srv);
    });

    if (typeof window !== 'undefined') {
      localStorage.setItem(COURIERS_STORAGE_KEY, JSON.stringify(combined));
    }
    return combined;
  } catch {
    return local;
  }
};

export const getSelectedCourierKey = (): string => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(SELECTED_COURIER_KEY) || 'steadfast';
  }
  return 'steadfast';
};

export const setSelectedCourierKey = (key: string) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(SELECTED_COURIER_KEY, key);
  }
};

export const getColumnMValueForCourier = (courier: Pick<SavedCourierConfig, 'id' | 'provider' | 'name'>): string => {
  if (courier.provider === 'steadfast' || courier.id === 'steadfast') {
    return 'send to steadfast';
  }
  return `send to ${courier.provider === 'custom' ? courier.name.toLowerCase().trim() : courier.provider}`;
};

export const dispatchOrdersToCourierApi = async (
  courier: SavedCourierConfig,
  orders: Order[],
  productGroups?: CustomProductGroup[]
): Promise<CourierSendResponse> => {
  const activeGroups =
    productGroups !== undefined ? productGroups : getCustomProductGroups();

  const res = await fetch('/api/courier/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      courier,
      orders: orders.map((o) => {
        const resolvedGroup = resolveOrderToProductGroup(o, activeGroups);
        const customInvoice = getOrderCourierInvoice(o, activeGroups);
        const productName =
          resolvedGroup?.name ||
          (o.variant && o.variant !== 'No Sellect' ? o.variant : o.product);
        return {
          id: o.id,
          rowIndex: o.rowIndex,
          pluginSiteId: o.pluginSiteId,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          customerAddress: o.customerAddress,
          amount: o.total || o.amount || 0,
          quantity: o.quantity || 1,
          product: productName,
          invoice: customInvoice || undefined,
          notes: o.notes || '',
        };
      }),
    }),
  });

  const rawText = await res.text();
  let data: any = null;
  try {
    data = rawText ? JSON.parse(rawText) : null;
  } catch {}

  if (!res.ok) {
    const errMsg = data?.error || data?.message || `HTTP ${res.status}`;
    return {
      success: false,
      results: [],
      errors: [errMsg],
    };
  }

  return {
    success: Boolean(data?.success),
    results: Array.isArray(data?.results) ? data.results : [],
    errors: Array.isArray(data?.errors) ? data.errors : [],
  };
};

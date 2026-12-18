import { Order } from '../types';
import { getStoredListProductNames } from './sheets';

export interface CustomProductGroup {
  id: string;
  name: string;
  invoice?: string;
  subNames: string[];
  stock?: number;
}

const CUSTOM_PRODUCTS_STORAGE_KEY = 'aibd_custom_product_groups';
const ORDER_PRODUCT_OVERRIDES_KEY = 'aibd_order_product_overrides';
export const CUSTOM_PRODUCTS_CHANGED_EVENT = 'aibd-custom-products-changed';
export const ORDER_OVERRIDES_CHANGED_EVENT = 'aibd-order-overrides-changed';

export interface OrderProductOverride {
  groupId: string;
  groupName: string;
  productName: string;
  updatedAt: number;
}

const getOrderOverrideKeys = (order: Partial<Order> | null | undefined): string[] => {
  if (!order) return [];
  const siteKey = String(order.pluginSiteId || 'main').trim() || 'main';
  const keys: string[] = [];
  const rowNum = Number(order.rowIndex);
  if (order.rowIndex !== undefined && order.rowIndex !== null && !isNaN(rowNum) && rowNum > 0) {
    keys.push(`${siteKey}::woo::${rowNum}`);
  }
  const cleanId = String(order.id || '').replace(/^#/, '').trim();
  if (cleanId) {
    keys.push(`${siteKey}::id::${cleanId}`);
  }
  return keys;
};

const readOrderOverridesMap = (): Record<string, OrderProductOverride> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ORDER_PRODUCT_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeOrderOverridesMap = (map: Record<string, OrderProductOverride>, emitEvent = true) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ORDER_PRODUCT_OVERRIDES_KEY, JSON.stringify(map));
    if (emitEvent) {
      window.dispatchEvent(new CustomEvent(ORDER_OVERRIDES_CHANGED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
};

export const getAllOrderProductOverrides = (): Record<string, OrderProductOverride> => {
  return readOrderOverridesMap();
};

export const replaceAllOrderProductOverrides = (
  map: Record<string, OrderProductOverride>
): void => {
  writeOrderOverridesMap(map, false);
};

export const getOrderProductOverride = (order: Order): OrderProductOverride | null => {
  const keys = getOrderOverrideKeys(order);
  if (keys.length > 0) {
    const map = readOrderOverridesMap();
    for (const k of keys) {
      if (map[k] && (map[k].groupId || map[k].groupName)) {
        return map[k];
      }
    }
  }
  if (order.manualProductGroupId || order.manualProductName) {
    return {
      groupId: String(order.manualProductGroupId || ''),
      groupName: String(order.manualProductName || order.product || ''),
      productName: String(order.product || order.manualProductName || ''),
      updatedAt: 0,
    };
  }
  return null;
};

export const setOrderProductOverride = (
  order: Order,
  group: Pick<CustomProductGroup, 'id' | 'name'>,
  productName?: string
): OrderProductOverride => {
  const entry: OrderProductOverride = {
    groupId: String(group.id || '').trim(),
    groupName: String(group.name || '').trim(),
    productName: String(productName || group.name || '').trim(),
    updatedAt: Date.now(),
  };
  const keys = getOrderOverrideKeys(order);
  if (keys.length > 0) {
    const map = readOrderOverridesMap();
    keys.forEach((k) => {
      map[k] = entry;
    });
    writeOrderOverridesMap(map);
  }
  return entry;
};

export const clearOrderProductOverride = (order: Order): void => {
  const keys = getOrderOverrideKeys(order);
  if (keys.length === 0) return;
  const map = readOrderOverridesMap();
  let changed = false;
  keys.forEach((k) => {
    if (map[k]) {
      delete map[k];
      changed = true;
    }
  });
  if (changed) writeOrderOverridesMap(map);
};

export const applyOrderProductOverride = (
  order: Order,
  groups?: CustomProductGroup[]
): Order => {
  const ov = getOrderProductOverride(order);
  if (!ov) return order;
  const activeGroups = groups !== undefined ? groups : getCustomProductGroups();
  const matchedGroup =
    activeGroups.find((g) => ov.groupId && g.id === ov.groupId) ||
    activeGroups.find(
      (g) =>
        ov.groupName &&
        (g.name.trim().toLowerCase() === ov.groupName.trim().toLowerCase() ||
          normalizeProductKey(g.name) === normalizeProductKey(ov.groupName))
    ) ||
    null;

  const resolvedGroupName = matchedGroup ? matchedGroup.name : ov.groupName;
  const resolvedProductName = ov.productName || resolvedGroupName || order.product;

  return {
    ...order,
    product: resolvedProductName,
    variant: resolvedGroupName || order.variant,
    manualProductGroupId: matchedGroup ? matchedGroup.id : ov.groupId,
    manualProductName: resolvedGroupName,
  };
};

export const normalizeProductKey = (s?: string | null): string =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]/g, '')
    .trim();

export const isPlaceholderProduct = (s?: string | null): boolean => {
  const raw = String(s || '').trim().toLowerCase();
  const norm = raw.replace(/[^a-z0-9]/g, '');
  return (
    !raw ||
    raw === '-' ||
    raw === '--' ||
    raw === 'n/a' ||
    norm === 'nosellect' ||
    norm === 'noselect' ||
    raw.includes('no sellect') ||
    raw.includes('no select')
  );
};

export const getDefaultCustomProductGroups = (): CustomProductGroup[] => {
  const baseNames = getStoredListProductNames();
  const names =
    baseNames && baseNames.length > 0
      ? baseNames
      : [
          'Rose 599',
          'Watch 599',
          'Doll and toys tk',
          'Cutting Dispancer tk',
          'Porbash Rose 990',
          'Porbash Rose 1350',
        ];
  return names.map((name, idx) => ({
    id: `prod-${idx + 1}`,
    name: String(name || '').trim(),
    subNames: [],
  }));
};

export const getCustomProductGroups = (): CustomProductGroup[] => {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(CUSTOM_PRODUCTS_STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((item: any) => item && String(item.name || '').trim())
            .map((item: any, idx: number) => ({
              id: String(item.id || `prod-${idx + 1}`),
              name: String(item.name).trim(),
              invoice: item.invoice ? String(item.invoice).trim() : undefined,
              subNames: Array.isArray(item.subNames)
                ? Array.from(
                    new Set(
                      item.subNames
                        .map((s: any) => String(s || '').trim())
                        .filter(Boolean)
                    )
                  )
                : [],
              stock:
                item.stock !== undefined && item.stock !== null && item.stock !== ''
                  ? Number(item.stock)
                  : undefined,
            }));
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return [];
};

export const saveCustomProductGroups = (groups: CustomProductGroup[]): CustomProductGroup[] => {
  const globallyUsedSubs = new Set<string>();
  const cleaned: CustomProductGroup[] = (groups || [])
    .filter((g) => g && String(g.name || '').trim())
    .map((g, idx) => {
      const uniqueSubsForGroup: string[] = [];
      (g.subNames || []).forEach((s) => {
        const cleanSub = String(s || '').trim();
        if (!cleanSub) return;
        const key = cleanSub.toLowerCase();
        if (globallyUsedSubs.has(key)) return;
        globallyUsedSubs.add(key);
        uniqueSubsForGroup.push(cleanSub);
      });

      return {
        id: String(g.id || `prod-${Date.now()}-${idx + 1}`),
        name: String(g.name).trim(),
        invoice: g.invoice ? String(g.invoice).trim() : undefined,
        subNames: uniqueSubsForGroup,
        stock:
          g.stock !== undefined && g.stock !== null && !isNaN(Number(g.stock))
            ? Number(g.stock)
            : undefined,
      };
    });

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_PRODUCTS_STORAGE_KEY, JSON.stringify(cleaned));
      localStorage.setItem(
        'sheet_list_product_names',
        JSON.stringify(cleaned.map((g) => g.name))
      );
      window.dispatchEvent(new CustomEvent(CUSTOM_PRODUCTS_CHANGED_EVENT, { detail: cleaned }));
    } catch {
      // ignore storage errors
    }
  }

  return cleaned;
};

export interface DistinctWooProduct {
  name: string;
  count: number;
  totalQuantity: number;
}

export const EMPTY_ORDER_PRODUCT_LABEL = 'নামবিহীন প্রোডাক্ট (No Product)';

/**
 * Extracts all unique product names from existing orders that are NOT already
 * manually assigned or matching a main product name directly, so manual orders
 * and product-changed orders never reappear as unassigned sub-products.
 */
export const extractDistinctOrderProducts = (
  orders: Order[],
  groups?: CustomProductGroup[]
): DistinctWooProduct[] => {
  const map = new Map<string, DistinctWooProduct>();
  const activeGroups = groups !== undefined ? groups : getCustomProductGroups();
  const mainNameLowerSet = new Set(
    activeGroups.map((g) => g.name.trim().toLowerCase()).filter(Boolean)
  );
  const mainNormSet = new Set(
    activeGroups.map((g) => normalizeProductKey(g.name)).filter(Boolean)
  );

  orders.forEach((order) => {
    // Skip orders that are manually created/changed or permanently overridden
    if (
      getOrderProductOverride(order) ||
      order.manualProductGroupId ||
      order.manualProductName ||
      order.isLocalOrder
    ) {
      return;
    }

    const prodClean = String(order.product || '').trim();
    const varClean = String(order.variant || '').trim();
    if (
      (prodClean &&
        (mainNameLowerSet.has(prodClean.toLowerCase()) ||
          mainNormSet.has(normalizeProductKey(prodClean)))) ||
      (varClean &&
        !isPlaceholderProduct(varClean) &&
        (mainNameLowerSet.has(varClean.toLowerCase()) ||
          mainNormSet.has(normalizeProductKey(varClean))))
    ) {
      return;
    }

    const qty = Number(order.quantity) || 1;
    const seenInOrder = new Set<string>();
    let recordedAnyForOrder = false;

    const recordName = (rawName: string | undefined, itemQty: number) => {
      const clean = String(rawName || '').trim();
      if (isPlaceholderProduct(clean)) return;
      const key = clean.toLowerCase();
      if (seenInOrder.has(key)) return;
      seenInOrder.add(key);
      recordedAnyForOrder = true;

      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalQuantity += itemQty;
      } else {
        map.set(key, {
          name: clean,
          count: 1,
          totalQuantity: itemQty,
        });
      }
    };

    if (order.product) {
      recordName(order.product, qty);
    }
    if (!recordedAnyForOrder && Array.isArray(order.items) && order.items.length > 0) {
      for (const it of order.items) {
        recordName(it.productName, Number(it.quantity) || 1);
        if (recordedAnyForOrder) break;
      }
    }
    if (!recordedAnyForOrder && order.variant) {
      recordName(order.variant, qty);
    }
    if (!recordedAnyForOrder) {
      recordName(EMPTY_ORDER_PRODUCT_LABEL, qty);
    }
  });

  return Array.from(map.values()).sort((a, b) => b.count - a.count);
};

/**
 * Finds the best matching CustomProductGroup for a raw string (subNames take priority over group.name).
 */
const matchStringToGroup = (
  rawText: string,
  groups: CustomProductGroup[],
  allowKeywordFallback: boolean
): CustomProductGroup | null => {
  if (isPlaceholderProduct(rawText) || groups.length === 0) return null;
  const rawLower = rawText.trim().toLowerCase();
  const norm = normalizeProductKey(rawText);
  if (!norm) return null;

  // 1. Exact case-insensitive match against subNames
  for (const g of groups) {
    if (g.subNames.some((sub) => sub.trim().toLowerCase() === rawLower)) {
      return g;
    }
  }

  // 2. Exact case-insensitive match against main group name
  for (const g of groups) {
    if (g.name.trim().toLowerCase() === rawLower) {
      return g;
    }
  }

  // 3. Normalized exact match against subNames
  for (const g of groups) {
    if (g.subNames.some((sub) => normalizeProductKey(sub) === norm)) {
      return g;
    }
  }

  // 4. Normalized exact match against main group name
  for (const g of groups) {
    if (normalizeProductKey(g.name) === norm) {
      return g;
    }
  }

  // 5. Longest substring match against subNames (explicitly mapped sub-products)
  let bestSubMatch: { group: CustomProductGroup; len: number } | null = null;
  for (const g of groups) {
    for (const sub of g.subNames) {
      const subNorm = normalizeProductKey(sub);
      if (subNorm.length >= 2 && (norm.includes(subNorm) || subNorm.includes(norm))) {
        if (!bestSubMatch || subNorm.length > bestSubMatch.len) {
          bestSubMatch = { group: g, len: subNorm.length };
        }
      }
    }
  }
  if (bestSubMatch) return bestSubMatch.group;

  if (!allowKeywordFallback) return null;

  // 6. Substring & keyword match against main group names
  let bestGroupMatch: { group: CustomProductGroup; len: number } | null = null;
  for (const g of groups) {
    const gNorm = normalizeProductKey(g.name);
    if (gNorm.length >= 2 && (norm.includes(gNorm) || gNorm.includes(norm))) {
      if (!bestGroupMatch || gNorm.length > bestGroupMatch.len) {
        bestGroupMatch = { group: g, len: gNorm.length };
      }
    }
  }
  if (bestGroupMatch) return bestGroupMatch.group;

  // 7. Legacy & common token matching
  for (const g of groups) {
    const pNorm = normalizeProductKey(g.name);
    const is599Rose = pNorm.includes('599') && pNorm.includes('rose');
    const is599Watch = pNorm.includes('599') && pNorm.includes('watch');
    const is990 = pNorm.includes('990');
    const is1350 = pNorm.includes('1350');
    const isDoll = pNorm.includes('doll') || pNorm.includes('toy');
    const isCut = pNorm.includes('cutt') || pNorm.includes('disp');

    if (is599Rose && norm.includes('rose') && !norm.includes('990') && !norm.includes('1350')) return g;
    if (is599Watch && (norm.includes('watch') || norm.includes('golden'))) return g;
    if (is990 && norm.includes('990')) return g;
    if (is1350 && norm.includes('1350')) return g;
    if (isDoll && (norm.includes('doll') || norm.includes('toy'))) return g;
    if (isCut && (norm.includes('cutt') || norm.includes('disp'))) return g;

    const filterTokens = g.name
      .toLowerCase()
      .split(/\s+/)
      .map(normalizeProductKey)
      .filter((t) => t.length >= 3 && t !== 'tk');
    if (filterTokens.length > 0 && filterTokens.every((token) => norm.includes(token))) {
      return g;
    }
  }

  return null;
};

/**
 * Auto-resolves an Order strictly via Product Settings subNames mappings (ignoring per-order manual overrides).
 */
export const resolveOrderToProductGroupAuto = (
  order: Order,
  groups: CustomProductGroup[]
): CustomProductGroup | null => {
  if (!groups || groups.length === 0) return null;

  const activeMappedGroups = groups.filter(
    (g) => Array.isArray(g.subNames) && g.subNames.length > 0
  );

  if (activeMappedGroups.length > 0) {
    const matchSubOnly = (rawText?: string): CustomProductGroup | null => {
      if (isPlaceholderProduct(rawText)) return null;
      const rawLower = String(rawText).trim().toLowerCase();
      const norm = normalizeProductKey(rawText);

      // 1. Exact case-insensitive match against explicitly selected subNames
      for (const g of activeMappedGroups) {
        if (g.subNames.some((sub) => sub.trim().toLowerCase() === rawLower)) {
          return g;
        }
      }

      // 2. Normalized match against explicitly selected subNames
      if (norm) {
        for (const g of activeMappedGroups) {
          if (g.subNames.some((sub) => normalizeProductKey(sub) === norm)) {
            return g;
          }
        }
      }

      return null;
    };

    let matchedAnyNonEmpty = false;

    if (order.product && !isPlaceholderProduct(order.product)) {
      matchedAnyNonEmpty = true;
      const direct = matchSubOnly(order.product);
      if (direct) return direct;
    }

    if (Array.isArray(order.items)) {
      for (const item of order.items) {
        if (!isPlaceholderProduct(item.productName)) {
          matchedAnyNonEmpty = true;
          const m = matchSubOnly(item.productName);
          if (m) return m;
        }
      }
    }

    if (!matchedAnyNonEmpty && order.variant && !isPlaceholderProduct(order.variant)) {
      matchedAnyNonEmpty = true;
      const vMatch = matchSubOnly(order.variant);
      if (vMatch) return vMatch;
    }

    if (!matchedAnyNonEmpty) {
      const emptyMatch = matchSubOnly(EMPTY_ORDER_PRODUCT_LABEL);
      if (emptyMatch) return emptyMatch;
    }
  }

  // Fallback: if an order's variant, product, or item directly matches a Main Product name,
  // connect it automatically even when the Main Product has zero sub-products.
  const matchMainName = (rawText?: string): CustomProductGroup | null => {
    if (isPlaceholderProduct(rawText)) return null;
    const rawLower = String(rawText).trim().toLowerCase();
    const norm = normalizeProductKey(rawText);
    for (const g of groups) {
      if (g.name.trim().toLowerCase() === rawLower) return g;
    }
    if (norm) {
      for (const g of groups) {
        if (normalizeProductKey(g.name) === norm) return g;
      }
    }
    return null;
  };

  if (order.variant && !isPlaceholderProduct(order.variant)) {
    const vm = matchMainName(order.variant);
    if (vm) return vm;
  }
  if (order.product && !isPlaceholderProduct(order.product)) {
    const pm = matchMainName(order.product);
    if (pm) return pm;
  }
  if (Array.isArray(order.items)) {
    for (const item of order.items) {
      if (!isPlaceholderProduct(item.productName)) {
        const im = matchMainName(item.productName);
        if (im) return im;
      }
    }
  }

  return null;
};

/**
 * Returns orders that were manually added under or reassigned to a specific Main Product group
 * (via New Order modal, manual override, or direct Main Product name assignment).
 */
export const getManualAssignedOrdersForGroup = (
  orders: Order[],
  group: CustomProductGroup,
  groups?: CustomProductGroup[]
): Order[] => {
  const activeGroups = groups !== undefined ? groups : getCustomProductGroups();
  const groupNorm = normalizeProductKey(group.name);

  return (orders || []).filter((order) => {
    const ov = getOrderProductOverride(order);
    if (ov) {
      if (ov.groupId && ov.groupId === group.id) return true;
      if (
        ov.groupName &&
        (ov.groupName.trim().toLowerCase() === group.name.trim().toLowerCase() ||
          (groupNorm && normalizeProductKey(ov.groupName) === groupNorm))
      ) {
        return true;
      }
      return false;
    }

    if (order.manualProductGroupId || order.manualProductName) {
      if (order.manualProductGroupId && order.manualProductGroupId === group.id) return true;
      if (
        order.manualProductName &&
        (order.manualProductName.trim().toLowerCase() === group.name.trim().toLowerCase() ||
          (groupNorm && normalizeProductKey(order.manualProductName) === groupNorm))
      ) {
        return true;
      }
      return false;
    }

    if (order.isLocalOrder) {
      const resolved = resolveOrderToProductGroupAuto(order, activeGroups);
      return resolved?.id === group.id;
    }

    return false;
  });
};

/**
 * Resolves an Order to a CustomProductGroup:
 * 1. Permanent per-order manual override (never falls back to old subNames auto-mapping)
 * 2. Product Settings subNames auto-mapping
 */
export const resolveOrderToProductGroup = (
  order: Order,
  groups: CustomProductGroup[]
): CustomProductGroup | null => {
  if (!groups || groups.length === 0) return null;

  const ov = getOrderProductOverride(order);
  if (ov) {
    const byId = ov.groupId ? groups.find((g) => g.id === ov.groupId) : undefined;
    if (byId) return byId;
    if (ov.groupName) {
      const ovLower = ov.groupName.trim().toLowerCase();
      const ovNorm = normalizeProductKey(ov.groupName);
      const byName = groups.find(
        (g) =>
          g.name.trim().toLowerCase() === ovLower ||
          (ovNorm && normalizeProductKey(g.name) === ovNorm)
      );
      if (byName) return byName;
    }
    return null;
  }

  return resolveOrderToProductGroupAuto(order, groups);
};

/**
 * Auto-suggest / auto-assign a WooCommerce product name to the closest main product group.
 */
export const suggestGroupForWooProduct = (
  wooName: string,
  groups: CustomProductGroup[]
): CustomProductGroup | null => {
  return matchStringToGroup(wooName, groups, true);
};

export const matchesCustomProductFilter = (
  order: Order,
  filter: string,
  groups: CustomProductGroup[]
): boolean => {
  if (!filter || filter === 'ALL') return true;
  const resolved = resolveOrderToProductGroup(order, groups);

  if (filter === 'NO_SELLECT') {
    return resolved === null;
  }

  if (resolved) {
    return (
      resolved.name.trim().toLowerCase() === filter.trim().toLowerCase() ||
      normalizeProductKey(resolved.name) === normalizeProductKey(filter)
    );
  }

  return false;
};

/**
 * Returns the connected Main Product name for an order, or 'No Sellect' if unconnected.
 */
export const getOrderDisplayProduct = (
  order: Order,
  groups?: CustomProductGroup[]
): string => {
  const activeGroups = groups !== undefined ? groups : getCustomProductGroups();
  const resolved = resolveOrderToProductGroup(order, activeGroups);
  return resolved ? resolved.name : 'No Sellect';
};

/**
 * Returns the custom courier invoice configured on the order's connected Main Product (if any).
 */
export const getOrderCourierInvoice = (
  order: Order,
  groups?: CustomProductGroup[]
): string => {
  // once a parcel was sent, the word that was really sent is the truth (plugin remembers it)
  const sent = String((order as any)?.courierInvoice || '').trim();
  if (sent) return sent;

  const activeGroups = groups !== undefined ? groups : getCustomProductGroups();
  const resolved = resolveOrderToProductGroup(order, activeGroups);
  if (resolved?.invoice?.trim()) return resolved.invoice.trim();
  if (resolved) return '';

  // Not connected as a sub-product: still use the invoice when the order's product IS a Main Product
  // (e.g. a new order created in the app with that product selected).
  const names = [
    order.product,
    ...(Array.isArray(order.items) ? order.items.map((it) => it.productName) : []),
    order.variant,
  ].filter((n) => !isPlaceholderProduct(n));
  for (const nm of names) {
    const key = normalizeProductKey(nm);
    if (!key) continue;
    const g = activeGroups.find((x) => normalizeProductKey(x.name) === key && x.invoice?.trim());
    if (g) return String(g.invoice).trim();
  }
  return '';
};

/**
 * Formats a recipient name with the courier invoice appended in brackets, e.g. "Rahim (ROSE-599)".
 * Prevents duplicate bracket suffixes if the name already ends with the same invoice.
 */
export const formatCourierRecipientName = (
  customerName?: string | null,
  invoice?: string | null,
  maxLen: number = 100
): string => {
  const cleanName = String(customerName || '').trim() || 'Customer';
  const cleanInv = String(invoice || '').replace(/^#/, '').trim();
  if (!cleanInv) return cleanName.slice(0, maxLen);

  const suffix = ` (${cleanInv})`;
  if (cleanName.toLowerCase().endsWith(suffix.toLowerCase())) {
    return cleanName.slice(0, maxLen);
  }
  const allowedBaseLen = Math.max(8, maxLen - suffix.length);
  return `${cleanName.slice(0, allowedBaseLen).trim()}${suffix}`.slice(0, maxLen);
};

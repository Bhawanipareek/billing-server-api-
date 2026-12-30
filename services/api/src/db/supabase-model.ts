import mongoose, { Document, Model, Schema } from 'mongoose';
import { getSupabaseClient } from './supabase.js';

export const MODEL_TABLE_MAP: Record<string, string> = {
  AuditLog: 'audit_logs',
  Business: 'businesses',
  Category: 'categories',
  Floor: 'floors',
  Folio: 'folios',
  ImpersonationSession: 'impersonation_sessions',
  InventoryItem: 'inventory_items',
  InventoryTransaction: 'inventory_transactions',
  Invoice: 'invoices',
  KOT: 'kots',
  MenuItem: 'menu_items',
  MobileDevice: 'mobile_devices',
  OnboardingRequest: 'onboarding_requests',
  Order: 'orders',
  Outlet: 'outlets',
  PasswordResetRequest: 'password_reset_requests',
  Payment: 'payments',
  Plan: 'plans',
  PlatformSettings: 'platform_settings',
  Recipe: 'recipes',
  Reservation: 'reservations',
  Room: 'rooms',
  RoomType: 'room_types',
  Table: 'tables',
  Tablet: 'tablets',
  TabletActivityLog: 'tablet_activity_logs',
  TabletAssignment: 'tablet_assignments',
  User: 'users',
  UserSession: 'user_sessions',
};

const MODEL_REGISTRY = new Map<string, any>();
const SCHEMA_REGISTRY = new Map<string, Schema<any>>();

interface PopulateSpec {
  path: string;
  select?: string | Record<string, number>;
  model?: string;
  populate?: PopulateSpec | PopulateSpec[] | string;
}

function generateId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

function isObjectIdLike(val: any): boolean {
  if (!val || typeof val !== 'object') return false;
  return (
    val instanceof mongoose.Types.ObjectId ||
    val._bsontype === 'ObjectId' ||
    val._bsontype === 'ObjectID' ||
    typeof val.toHexString === 'function'
  );
}

function toIdString(val: any): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') return val;
  if (isObjectIdLike(val)) return val.toHexString ? val.toHexString() : String(val);
  if (typeof val === 'object' && val._id !== undefined) return toIdString(val._id);
  return String(val);
}

function deepClone<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (val instanceof Date) return new Date(val.getTime()) as any;
  if (isObjectIdLike(val)) return toIdString(val) as any;
  if (Array.isArray(val)) return val.map((v) => deepClone(v)) as any;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = deepClone(v);
  }
  return out as T;
}

function coerceToDate(val: any): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val;
  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = new Date(val);
    return Number.isNaN(parsed.getTime()) ? val : parsed;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return val;
    const parsed = /^\d+$/.test(trimmed) ? new Date(Number(trimmed)) : new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? val : parsed;
  }
  return val;
}

function toIsoTimestamp(val: any, fallback?: Date): string {
  const coerced = coerceToDate(val);
  if (coerced instanceof Date && !Number.isNaN(coerced.getTime())) {
    return coerced.toISOString();
  }
  return (fallback || new Date()).toISOString();
}

function serializeForJson(
  val: any,
  refPathSet?: Set<string>,
  currentPath = '',
  datePaths?: Set<string>
): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.toISOString();
  if (datePaths?.has(currentPath) && typeof val === 'number' && Number.isFinite(val)) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  if (isObjectIdLike(val)) return toIdString(val);
  if (Array.isArray(val)) {
    return val.map((item) => {
      if (refPathSet?.has(currentPath) && item && typeof item === 'object' && item._id) {
        return toIdString(item._id);
      }
      return serializeForJson(item, refPathSet, currentPath, datePaths);
    });
  }
  if (typeof val === 'object') {
    if (refPathSet?.has(currentPath) && val._id !== undefined) {
      return toIdString(val._id);
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (typeof v === 'function' || k === '__v' || k === 'id') continue;
      const nextPath = currentPath ? `${currentPath}.${k}` : k;
      out[k] = serializeForJson(v, refPathSet, nextPath, datePaths);
    }
    return out;
  }
  return val;
}

function getSchemaMetadata(schema: Schema<any>) {
  const datePaths = new Set<string>(['createdAt', 'updatedAt']);
  const refMap = new Map<string, string>();
  const refPathSet = new Set<string>();

  const inspectSchema = (s: Schema<any>, prefix = '') => {
    const paths = (s as any).paths || {};
    for (const [pathName, schemaType] of Object.entries<any>(paths)) {
      if (pathName === '__v') continue;
      const fullPath = prefix ? `${prefix}.${pathName}` : pathName;
      const instance = schemaType?.instance;
      const options = schemaType?.options || {};

      if (instance === 'Date') {
        datePaths.add(fullPath);
      }

      if (options.ref) {
        refMap.set(fullPath, options.ref);
        refPathSet.add(fullPath);
      } else if (schemaType?.caster?.options?.ref) {
        refMap.set(fullPath, schemaType.caster.options.ref);
        refPathSet.add(fullPath);
      }

      if (schemaType?.schema) {
        inspectSchema(schemaType.schema, fullPath);
      }
    }
  };

  inspectSchema(schema);
  return { datePaths, refMap, refPathSet };
}

function applySchemaDefaultsAndTransforms(
  schema: Schema<any>,
  rawDoc: Record<string, any>,
  modelName: string,
  isNew: boolean
): Record<string, any> {
  const doc = deepClone(rawDoc || {});
  const paths = (schema as any).paths || {};

  for (const [pathName, schemaType] of Object.entries<any>(paths)) {
    if (pathName === '__v' || pathName === '_id') continue;
    const existing = getByPath(doc, pathName);
    const options = schemaType?.options || {};

    if (existing === undefined && isNew) {
      if (schemaType.defaultValue !== undefined) {
        let defVal =
          typeof schemaType.defaultValue === 'function'
            ? schemaType.defaultValue.call(doc)
            : deepClone(schemaType.defaultValue);
        if (schemaType.instance === 'Date') {
          defVal = coerceToDate(defVal);
        }
        setByPath(doc, pathName, defVal);
      } else if (schemaType.instance === 'Array') {
        setByPath(doc, pathName, []);
      }
    }

    const current = getByPath(doc, pathName);
    if (schemaType.instance === 'Date' && current !== null && current !== undefined) {
      const coerced = coerceToDate(current);
      if (coerced !== current) {
        setByPath(doc, pathName, coerced);
      }
    } else if (typeof current === 'string') {
      let transformed = current;
      if (options.trim) transformed = transformed.trim();
      if (options.lowercase) transformed = transformed.toLowerCase();
      if (options.uppercase) transformed = transformed.toUpperCase();
      if (transformed !== current) {
        setByPath(doc, pathName, transformed);
      }
    }
  }

  // Mirror UserSchema pre('validate') hook
  if (modelName === 'User') {
    if (!doc.username && doc.email) {
      doc.username = String(doc.email)
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_');
    }
    if (!doc.email && doc.username) {
      doc.email = `${String(doc.username).toLowerCase()}@hotelpos.local`;
    }
  }

  if (!doc._id) {
    doc._id = generateId();
  } else {
    doc._id = toIdString(doc._id)!;
  }

  const now = new Date();
  if (!doc.createdAt) {
    doc.createdAt = now;
  } else {
    doc.createdAt = coerceToDate(doc.createdAt);
  }
  doc.updatedAt = now;

  return doc;
}

function hydrateDates(obj: any, datePaths: Set<string>, prefix = ''): any {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => hydrateDates(item, datePaths, prefix));
  }
  for (const [k, v] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${k}` : k;
    if (datePaths.has(fullPath) && (typeof v === 'string' || typeof v === 'number')) {
      const parsed = coerceToDate(v);
      if (parsed instanceof Date && !Number.isNaN(parsed.getTime())) {
        obj[k] = parsed;
      }
    } else if (v && typeof v === 'object') {
      hydrateDates(v, datePaths, fullPath);
    }
  }
  return obj;
}

function getByPath(obj: any, path: string): any {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = path.split('.');
  let current: any = obj;
  for (let i = 0; i < parts.length; i++) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(parts[i]);
      if (Number.isInteger(idx) && String(idx) === parts[i]) {
        current = current[idx];
      } else {
        const rest = parts.slice(i).join('.');
        return current.map((item) => getByPath(item, rest));
      }
    } else {
      current = current[parts[i]];
    }
  }
  return current;
}

function setByPath(obj: Record<string, any>, path: string, value: any): void {
  const parts = path.split('.');
  let current: any = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (current[key] === null || current[key] === undefined || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key];
  }
  current[parts[parts.length - 1]] = value;
}

function deleteByPath(obj: Record<string, any>, path: string): void {
  const parts = path.split('.');
  let current: any = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!current || typeof current !== 'object') return;
    current = current[parts[i]];
  }
  if (current && typeof current === 'object') {
    delete current[parts[parts.length - 1]];
  }
}

function normalizeComparable(val: any): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.getTime();
  if (isObjectIdLike(val)) return toIdString(val);
  if (typeof val === 'string') {
    // ISO date string comparison support
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) {
      const t = Date.parse(val);
      if (!Number.isNaN(t)) return t;
    }
    return val;
  }
  if (typeof val === 'object' && val._id !== undefined && !Array.isArray(val)) {
    return toIdString(val._id);
  }
  return val;
}

function equalsValue(docVal: any, filterVal: any): boolean {
  if (filterVal instanceof RegExp) {
    if (Array.isArray(docVal)) return docVal.some((v) => typeof v === 'string' && filterVal.test(v));
    return typeof docVal === 'string' && filterVal.test(docVal);
  }
  if (Array.isArray(docVal) && !Array.isArray(filterVal)) {
    return docVal.some((item) => equalsValue(item, filterVal));
  }
  if (filterVal === null) {
    return docVal === null || docVal === undefined;
  }
  const a = normalizeComparable(docVal);
  const b = normalizeComparable(filterVal);
  if (a === b) return true;
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

function matchesCondition(docVal: any, cond: any): boolean {
  if (cond === null || cond === undefined || typeof cond !== 'object' || cond instanceof Date || cond instanceof RegExp || isObjectIdLike(cond)) {
    return equalsValue(docVal, cond);
  }

  const keys = Object.keys(cond);
  const isOperatorObj = keys.length > 0 && keys.every((k) => k.startsWith('$'));
  if (!isOperatorObj) {
    return equalsValue(docVal, cond);
  }

  for (const [op, target] of Object.entries(cond)) {
    switch (op) {
      case '$eq':
        if (!equalsValue(docVal, target)) return false;
        break;
      case '$ne':
        if (equalsValue(docVal, target)) return false;
        break;
      case '$in': {
        const list = Array.isArray(target) ? target : [];
        if (Array.isArray(docVal)) {
          if (!docVal.some((v) => list.some((t) => equalsValue(v, t)))) return false;
        } else {
          if (!list.some((t) => equalsValue(docVal, t))) return false;
        }
        break;
      }
      case '$nin': {
        const list = Array.isArray(target) ? target : [];
        if (Array.isArray(docVal)) {
          if (docVal.some((v) => list.some((t) => equalsValue(v, t)))) return false;
        } else {
          if (list.some((t) => equalsValue(docVal, t))) return false;
        }
        break;
      }
      case '$gt': {
        const a = normalizeComparable(docVal);
        const b = normalizeComparable(target);
        if (a === null || a === undefined || !(a > b)) return false;
        break;
      }
      case '$gte': {
        const a = normalizeComparable(docVal);
        const b = normalizeComparable(target);
        if (a === null || a === undefined || !(a >= b)) return false;
        break;
      }
      case '$lt': {
        const a = normalizeComparable(docVal);
        const b = normalizeComparable(target);
        if (a === null || a === undefined || !(a < b)) return false;
        break;
      }
      case '$lte': {
        const a = normalizeComparable(docVal);
        const b = normalizeComparable(target);
        if (a === null || a === undefined || !(a <= b)) return false;
        break;
      }
      case '$exists': {
        const exists = docVal !== undefined;
        if (Boolean(target) !== exists) return false;
        break;
      }
      case '$regex': {
        const regex =
          target instanceof RegExp
            ? target
            : new RegExp(String(target), typeof (cond as any).$options === 'string' ? (cond as any).$options : '');
        if (Array.isArray(docVal)) {
          if (!docVal.some((v) => typeof v === 'string' && regex.test(v))) return false;
        } else if (typeof docVal !== 'string' || !regex.test(docVal)) {
          return false;
        }
        break;
      }
      case '$options':
        break;
      case '$not':
        if (matchesCondition(docVal, target)) return false;
        break;
      case '$size':
        if (!Array.isArray(docVal) || docVal.length !== target) return false;
        break;
      case '$all': {
        const list = Array.isArray(target) ? target : [];
        if (!Array.isArray(docVal) || !list.every((t) => docVal.some((v) => equalsValue(v, t)))) {
          return false;
        }
        break;
      }
      case '$elemMatch': {
        if (!Array.isArray(docVal) || !docVal.some((item) => matchesFilter(item, target as any))) {
          return false;
        }
        break;
      }
      default:
        break;
    }
  }
  return true;
}

function matchesFilter(doc: any, filter: Record<string, any> | undefined | null): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;
  if (!doc || typeof doc !== 'object') return false;

  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$and') {
      if (!Array.isArray(cond) || !cond.every((sub) => matchesFilter(doc, sub))) return false;
    } else if (key === '$or') {
      if (!Array.isArray(cond) || !cond.some((sub) => matchesFilter(doc, sub))) return false;
    } else if (key === '$nor') {
      if (!Array.isArray(cond) || cond.some((sub) => matchesFilter(doc, sub))) return false;
    } else {
      const val = key.includes('.') ? getByPath(doc, key) : doc[key];
      if (!matchesCondition(val, cond)) return false;
    }
  }
  return true;
}

function applyUpdate(doc: Record<string, any>, update: Record<string, any>): Record<string, any> {
  const next = deepClone(doc);
  if (!update || typeof update !== 'object') return next;

  const hasOperators = Object.keys(update).some((k) => k.startsWith('$'));

  if (!hasOperators) {
    for (const [k, v] of Object.entries(update)) {
      if (k === '_id' || k === 'createdAt') continue;
      setByPath(next, k, deepClone(v));
    }
  } else {
    for (const [op, payload] of Object.entries(update)) {
      if (!op.startsWith('$')) {
        if (op !== '_id' && op !== 'createdAt') {
          setByPath(next, op, deepClone(payload));
        }
        continue;
      }

      if (op === '$set' && payload && typeof payload === 'object') {
        for (const [k, v] of Object.entries(payload)) {
          if (k === '_id') continue;
          setByPath(next, k, deepClone(v));
        }
      } else if (op === '$unset' && payload && typeof payload === 'object') {
        for (const k of Object.keys(payload)) {
          deleteByPath(next, k);
        }
      } else if (op === '$inc' && payload && typeof payload === 'object') {
        for (const [k, delta] of Object.entries(payload)) {
          const cur = Number(getByPath(next, k) || 0);
          setByPath(next, k, cur + Number(delta));
        }
      } else if (op === '$push' && payload && typeof payload === 'object') {
        for (const [k, val] of Object.entries<any>(payload)) {
          const arr = Array.isArray(getByPath(next, k)) ? [...getByPath(next, k)] : [];
          if (val && typeof val === 'object' && Array.isArray(val.$each)) {
            arr.push(...deepClone(val.$each));
          } else {
            arr.push(deepClone(val));
          }
          setByPath(next, k, arr);
        }
      } else if (op === '$addToSet' && payload && typeof payload === 'object') {
        for (const [k, val] of Object.entries<any>(payload)) {
          const arr = Array.isArray(getByPath(next, k)) ? [...getByPath(next, k)] : [];
          const items = val && typeof val === 'object' && Array.isArray(val.$each) ? val.$each : [val];
          for (const item of items) {
            if (!arr.some((existing) => equalsValue(existing, item))) {
              arr.push(deepClone(item));
            }
          }
          setByPath(next, k, arr);
        }
      } else if (op === '$pull' && payload && typeof payload === 'object') {
        for (const [k, cond] of Object.entries<any>(payload)) {
          const arr = Array.isArray(getByPath(next, k)) ? getByPath(next, k) : [];
          const filtered = arr.filter((item: any) => {
            if (cond && typeof cond === 'object' && !isObjectIdLike(cond) && !(cond instanceof Date)) {
              const keys = Object.keys(cond);
              if (keys.every((ck) => ck.startsWith('$'))) {
                return !matchesCondition(item, cond);
              }
              return !matchesFilter(item, cond);
            }
            return !equalsValue(item, cond);
          });
          setByPath(next, k, filtered);
        }
      }
    }
  }

  next.updatedAt = new Date();
  return next;
}

function applySelect(doc: Record<string, any>, selectSpec?: string | Record<string, number>): Record<string, any> {
  if (!selectSpec) return doc;
  const includeFields: string[] = [];
  const excludeFields: string[] = [];

  if (typeof selectSpec === 'string') {
    for (const token of selectSpec.split(/\s+/).filter(Boolean)) {
      if (token.startsWith('-')) excludeFields.push(token.slice(1));
      else if (token.startsWith('+')) includeFields.push(token.slice(1));
      else includeFields.push(token);
    }
  } else {
    for (const [k, v] of Object.entries(selectSpec)) {
      if (v === 0) excludeFields.push(k);
      else if (v === 1) includeFields.push(k);
    }
  }

  // Only inclusion projection (excluding `+field` style unless non-plus fields exist)
  const pureIncludes = includeFields.filter(Boolean);
  if (pureIncludes.length > 0 && excludeFields.length === 0 && !(typeof selectSpec === 'string' && selectSpec.trim().startsWith('+'))) {
    const picked: Record<string, any> = { _id: doc._id };
    for (const field of pureIncludes) {
      const val = getByPath(doc, field);
      if (val !== undefined) {
        setByPath(picked, field, val);
      }
    }
    return picked;
  }

  if (excludeFields.length > 0) {
    const copy = { ...doc };
    for (const field of excludeFields) {
      deleteByPath(copy, field);
    }
    return copy;
  }

  return doc;
}

function applySort(docs: any[], sortSpec?: Record<string, any> | string): any[] {
  if (!sortSpec) return docs;
  const entries: Array<[string, number]> = [];
  if (typeof sortSpec === 'string') {
    for (const token of sortSpec.split(/\s+/).filter(Boolean)) {
      if (token.startsWith('-')) entries.push([token.slice(1), -1]);
      else entries.push([token, 1]);
    }
  } else {
    for (const [k, v] of Object.entries(sortSpec)) {
      entries.push([k, v === -1 || v === 'desc' || v === 'descending' ? -1 : 1]);
    }
  }
  if (entries.length === 0) return docs;

  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = normalizeComparable(getByPath(a, field));
      const bv = normalizeComparable(getByPath(b, field));
      if (av === bv) continue;
      if (av === undefined || av === null) return 1 * dir;
      if (bv === undefined || bv === null) return -1 * dir;
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
    }
    return 0;
  });
}

function buildRow(doc: Record<string, any>, refPathSet: Set<string>, datePaths?: Set<string>) {
  const serialized = serializeForJson(doc, refPathSet, '', datePaths);
  const id = toIdString(serialized._id) || generateId();
  serialized._id = id;
  const createdAt = toIsoTimestamp(serialized.createdAt);
  const updatedAt = toIsoTimestamp(serialized.updatedAt);
  serialized.createdAt = createdAt;
  serialized.updatedAt = updatedAt;

  return {
    id,
    business_id: serialized.businessId ? toIdString(serialized.businessId) : null,
    outlet_id: serialized.outletId ? toIdString(serialized.outletId) : null,
    data: serialized,
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

function normalizePopulateArgs(
  pathOrSpec: string | PopulateSpec | PopulateSpec[],
  select?: string | Record<string, number>
): PopulateSpec[] {
  if (Array.isArray(pathOrSpec)) {
    return pathOrSpec.flatMap((p) => normalizePopulateArgs(p));
  }
  if (typeof pathOrSpec === 'string') {
    return pathOrSpec
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => ({ path: p, select }));
  }
  return [pathOrSpec];
}

export function createSupabaseModel<T extends Document>(
  modelName: string,
  schema: Schema<T>
): Model<T> {
  const tableName = MODEL_TABLE_MAP[modelName];
  if (!tableName) {
    throw new Error(`No Supabase table mapped for model "${modelName}"`);
  }

  SCHEMA_REGISTRY.set(modelName, schema);
  const { datePaths, refMap, refPathSet } = getSchemaMetadata(schema);

  const hydrateDoc = (raw: Record<string, any>, lean = false): any => {
    const obj = hydrateDates(deepClone(raw), datePaths);
    if (obj._id) {
      obj._id = toIdString(obj._id);
    }

    if (lean) {
      return obj;
    }

    // Attach non-enumerable Mongoose-compatible methods & helpers
    const doc = obj;

    Object.defineProperty(doc, 'id', {
      get() {
        return this._id ? String(this._id) : undefined;
      },
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'isNew', {
      value: false,
      writable: true,
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'markModified', {
      value: (_path: string) => {},
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'equals', {
      value: (other: any) => toIdString(doc._id) === toIdString(other),
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'toObject', {
      value: () => {
        const plain = deepClone(doc);
        const transform = (schema as any).options?.toObject?.transform;
        return typeof transform === 'function' ? transform(doc, plain) || plain : plain;
      },
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'toJSON', {
      value: () => {
        const plain = deepClone(doc);
        const transform = (schema as any).options?.toJSON?.transform;
        return typeof transform === 'function' ? transform(doc, plain) || plain : plain;
      },
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'save', {
      value: async function () {
        this.updatedAt = new Date();
        if (!this._id) this._id = generateId();
        if (!this.createdAt) {
          this.createdAt = new Date();
        } else {
          this.createdAt = coerceToDate(this.createdAt);
        }
        const row = buildRow(this, refPathSet, datePaths);
        const supabase = getSupabaseClient();
        const { error } = await supabase.from(tableName).upsert(row, { onConflict: 'id' });
        if (error) throw new Error(`Supabase save failed on ${tableName}: ${error.message}`);
        this.isNew = false;
        return this;
      },
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'deleteOne', {
      value: async function () {
        const supabase = getSupabaseClient();
        const { error } = await supabase.from(tableName).delete().eq('id', toIdString(this._id));
        if (error) throw new Error(`Supabase deleteOne failed on ${tableName}: ${error.message}`);
        return { deletedCount: 1 };
      },
      enumerable: false,
      configurable: true,
    });

    Object.defineProperty(doc, 'populate', {
      value: async function (pathOrSpec: any, select?: any) {
        const specs = normalizePopulateArgs(pathOrSpec, select);
        await runPopulate([this], specs, refMap);
        return this;
      },
      enumerable: false,
      configurable: true,
    });

    // Attach schema.methods (e.g. comparePassword, getAllPermissions)
    const methods = (schema as any).methods || {};
    for (const [methodName, fn] of Object.entries(methods)) {
      if (typeof fn === 'function') {
        Object.defineProperty(doc, methodName, {
          value: fn,
          enumerable: false,
          configurable: true,
        });
      }
    }

    return doc;
  };

  async function runPopulate(
    docs: any[],
    specs: PopulateSpec[],
    currentRefMap: Map<string, string>
  ): Promise<void> {
    if (!docs || docs.length === 0 || specs.length === 0) return;

    for (const spec of specs) {
      const refModelName = spec.model || currentRefMap.get(spec.path);
      if (!refModelName) continue;
      const targetModel = MODEL_REGISTRY.get(refModelName);
      if (!targetModel) continue;

      const ids = new Set<string>();
      const parts = spec.path.split('.');

      const collectIds = (obj: any, partIdx: number) => {
        if (!obj || typeof obj !== 'object') return;
        const key = parts[partIdx];
        const val = obj[key];
        if (val === null || val === undefined) return;

        if (partIdx === parts.length - 1) {
          if (Array.isArray(val)) {
            for (const item of val) {
              const idStr = toIdString(item);
              if (idStr) ids.add(idStr);
            }
          } else {
            const idStr = toIdString(val);
            if (idStr) ids.add(idStr);
          }
        } else {
          if (Array.isArray(val)) {
            for (const item of val) collectIds(item, partIdx + 1);
          } else {
            collectIds(val, partIdx + 1);
          }
        }
      };

      for (const d of docs) collectIds(d, 0);
      if (ids.size === 0) continue;

      const query = targetModel.find({ _id: { $in: Array.from(ids) } });
      if (spec.select) query.select(spec.select);
      if (spec.populate) {
        const nestedSpecs = normalizePopulateArgs(spec.populate);
        for (const ns of nestedSpecs) query.populate(ns);
      }
      const relatedDocs = await query;
      const byId = new Map<string, any>();
      for (const rd of relatedDocs) {
        if (rd && rd._id) byId.set(String(rd._id), rd);
      }

      const assignPopulated = (obj: any, partIdx: number) => {
        if (!obj || typeof obj !== 'object') return;
        const key = parts[partIdx];
        const val = obj[key];
        if (val === null || val === undefined) return;

        if (partIdx === parts.length - 1) {
          if (Array.isArray(val)) {
            obj[key] = val.map((item) => {
              const idStr = toIdString(item);
              return (idStr && byId.get(idStr)) || item;
            });
          } else {
            const idStr = toIdString(val);
            if (idStr && byId.has(idStr)) {
              obj[key] = byId.get(idStr);
            }
          }
        } else {
          if (Array.isArray(val)) {
            for (const item of val) assignPopulated(item, partIdx + 1);
          } else {
            assignPopulated(val, partIdx + 1);
          }
        }
      };

      for (const d of docs) assignPopulated(d, 0);
    }
  }

  async function fetchMatchingRawDocs(filter: Record<string, any> = {}): Promise<Record<string, any>[]> {
    const supabase = getSupabaseClient();
    const pageSize = 1000;
    const allRows: any[] = [];
    let from = 0;

    while (true) {
      let query = supabase.from(tableName).select('id, data, created_at, updated_at');

      // SQL index pushdown for id, business_id, outlet_id
      if (filter) {
        if (filter._id !== undefined) {
          if (typeof filter._id === 'string' || isObjectIdLike(filter._id)) {
            query = query.eq('id', toIdString(filter._id)!);
          } else if (filter._id && typeof filter._id === 'object' && Array.isArray(filter._id.$in)) {
            const ids = filter._id.$in.map(toIdString).filter(Boolean) as string[];
            if (ids.length === 0) return [];
            query = query.in('id', ids);
          }
        }
        if (filter.businessId !== undefined && (typeof filter.businessId === 'string' || isObjectIdLike(filter.businessId))) {
          query = query.eq('business_id', toIdString(filter.businessId)!);
        }
        if (filter.outletId !== undefined && (typeof filter.outletId === 'string' || isObjectIdLike(filter.outletId))) {
          query = query.eq('outlet_id', toIdString(filter.outletId)!);
        }
      }

      query = query.range(from, from + pageSize - 1);
      const { data, error } = await query;
      if (error) {
        throw new Error(`Supabase query failed on ${tableName}: ${error.message}`);
      }
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const docs = allRows.map((row) => {
      const d = row.data || {};
      d._id = row.id;
      if (!d.createdAt && row.created_at) d.createdAt = row.created_at;
      if (!d.updatedAt && row.updated_at) d.updatedAt = row.updated_at;
      return d;
    });

    return docs.filter((d) => matchesFilter(d, filter));
  }

  function createQueryBuilder(mode: 'find' | 'findOne' | 'count', filter: Record<string, any> = {}) {
    let sortSpec: any = undefined;
    let limitNum: number | undefined = undefined;
    let skipNum: number | undefined = undefined;
    let selectSpec: any = undefined;
    let leanFlag = false;
    const populateSpecs: PopulateSpec[] = [];

    const execute = async (): Promise<any> => {
      const matched = await fetchMatchingRawDocs(filter);
      if (mode === 'count') return matched.length;

      let result = applySort(matched, sortSpec);
      if (skipNum && skipNum > 0) result = result.slice(skipNum);
      if (mode === 'findOne') {
        result = result.slice(0, 1);
      } else if (limitNum !== undefined && limitNum >= 0) {
        result = result.slice(0, limitNum);
      }

      const hydrated = result.map((raw) => {
        const projected = selectSpec ? applySelect(raw, selectSpec) : raw;
        return hydrateDoc(projected, leanFlag);
      });

      if (populateSpecs.length > 0 && hydrated.length > 0) {
        await runPopulate(hydrated, populateSpecs, refMap);
      }

      return mode === 'findOne' ? hydrated[0] || null : hydrated;
    };

    const builder: any = {
      sort(spec: any) {
        sortSpec = spec;
        return builder;
      },
      limit(n: number) {
        limitNum = n;
        return builder;
      },
      skip(n: number) {
        skipNum = n;
        return builder;
      },
      select(spec: any) {
        selectSpec = spec;
        return builder;
      },
      lean(val = true) {
        leanFlag = val;
        return builder;
      },
      populate(pathOrSpec: any, select?: any) {
        populateSpecs.push(...normalizePopulateArgs(pathOrSpec, select));
        return builder;
      },
      exec() {
        return execute();
      },
      then(onfulfilled?: any, onrejected?: any) {
        return execute().then(onfulfilled, onrejected);
      },
      catch(onrejected?: any) {
        return execute().catch(onrejected);
      },
      finally(onfinally?: any) {
        return execute().finally(onfinally);
      },
    };

    return builder;
  }

  // Constructor function so `new Model(data)` works
  function SupabaseModelCtor(this: any, inputData: Record<string, any> = {}) {
    const prepared = applySchemaDefaultsAndTransforms(schema, inputData, modelName, true);
    const hydrated = hydrateDoc(prepared, false);
    hydrated.isNew = true;
    return hydrated;
  }

  const statics: Record<string, any> = {
    modelName,
    schema,
    collection: { name: tableName },

    find(filter: Record<string, any> = {}) {
      return createQueryBuilder('find', filter);
    },

    findOne(filter: Record<string, any> = {}) {
      return createQueryBuilder('findOne', filter);
    },

    findById(id: any) {
      const idStr = toIdString(id);
      if (!idStr) return createQueryBuilder('findOne', { _id: '__never_match__' });
      return createQueryBuilder('findOne', { _id: idStr });
    },

    countDocuments(filter: Record<string, any> = {}) {
      return createQueryBuilder('count', filter);
    },

    async exists(filter: Record<string, any> = {}) {
      const doc = await createQueryBuilder('findOne', filter).select('_id').lean();
      return doc ? { _id: doc._id } : null;
    },

    async create(docsOrDoc: any) {
      const supabase = getSupabaseClient();
      const isArray = Array.isArray(docsOrDoc);
      const list = isArray ? docsOrDoc : [docsOrDoc];
      if (list.length === 0) return [];

      const preparedList = list.map((item) =>
        applySchemaDefaultsAndTransforms(schema, item, modelName, true)
      );
      const rows = preparedList.map((d) => buildRow(d, refPathSet, datePaths));

      const { error } = await supabase.from(tableName).upsert(rows, { onConflict: 'id' });
      if (error) {
        throw new Error(`Supabase create failed on ${tableName}: ${error.message}`);
      }

      const hydrated = preparedList.map((d) => hydrateDoc(d, false));
      return isArray ? hydrated : hydrated[0];
    },

    async insertMany(docs: any[]) {
      return statics.create(docs);
    },

    findOneAndUpdate(
      filter: Record<string, any>,
      update: Record<string, any>,
      options: { new?: boolean; upsert?: boolean; returnDocument?: 'before' | 'after' } = {}
    ) {
      const populateSpecs: PopulateSpec[] = [];
      let leanFlag = false;
      let selectSpec: any = undefined;

      const execute = async () => {
        const supabase = getSupabaseClient();
        const existingList = await fetchMatchingRawDocs(filter);
        const existing = existingList[0];

        if (!existing) {
          if (!options.upsert) return null;
          const base: Record<string, any> = {};
          for (const [k, v] of Object.entries(filter || {})) {
            if (!k.startsWith('$') && (typeof v !== 'object' || isObjectIdLike(v) || v instanceof Date)) {
              setByPath(base, k, deepClone(v));
            }
          }
          const merged = applyUpdate(base, update);
          const prepared = applySchemaDefaultsAndTransforms(schema, merged, modelName, true);
          const row = buildRow(prepared, refPathSet, datePaths);
          const { error } = await supabase.from(tableName).upsert(row, { onConflict: 'id' });
          if (error) throw new Error(`Supabase upsert failed on ${tableName}: ${error.message}`);
          const doc = hydrateDoc(selectSpec ? applySelect(prepared, selectSpec) : prepared, leanFlag);
          if (populateSpecs.length > 0) await runPopulate([doc], populateSpecs, refMap);
          return doc;
        }

        const updated = applyUpdate(existing, update);
        const row = buildRow(updated, refPathSet, datePaths);
        const { error } = await supabase.from(tableName).upsert(row, { onConflict: 'id' });
        if (error) throw new Error(`Supabase update failed on ${tableName}: ${error.message}`);

        const returnNew = options.new === true || options.returnDocument === 'after';
        const chosen = returnNew ? updated : existing;
        const doc = hydrateDoc(selectSpec ? applySelect(chosen, selectSpec) : chosen, leanFlag);
        if (populateSpecs.length > 0) await runPopulate([doc], populateSpecs, refMap);
        return doc;
      };

      const builder: any = {
        populate(pathOrSpec: any, select?: any) {
          populateSpecs.push(...normalizePopulateArgs(pathOrSpec, select));
          return builder;
        },
        select(spec: any) {
          selectSpec = spec;
          return builder;
        },
        lean(val = true) {
          leanFlag = val;
          return builder;
        },
        exec() {
          return execute();
        },
        then(onfulfilled?: any, onrejected?: any) {
          return execute().then(onfulfilled, onrejected);
        },
        catch(onrejected?: any) {
          return execute().catch(onrejected);
        },
      };

      return builder;
    },

    findByIdAndUpdate(id: any, update: Record<string, any>, options: any = {}) {
      const idStr = toIdString(id);
      return statics.findOneAndUpdate({ _id: idStr || '__never_match__' }, update, options);
    },

    async updateOne(filter: Record<string, any>, update: Record<string, any>, options: { upsert?: boolean } = {}) {
      const existingList = await fetchMatchingRawDocs(filter);
      const existing = existingList[0];
      const supabase = getSupabaseClient();

      if (!existing) {
        if (options.upsert) {
          await statics.findOneAndUpdate(filter, update, { upsert: true, new: true });
          return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
        }
        return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
      }

      const updated = applyUpdate(existing, update);
      const row = buildRow(updated, refPathSet, datePaths);
      const { error } = await supabase.from(tableName).upsert(row, { onConflict: 'id' });
      if (error) throw new Error(`Supabase updateOne failed on ${tableName}: ${error.message}`);
      return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
    },

    async updateMany(filter: Record<string, any>, update: Record<string, any>) {
      const existingList = await fetchMatchingRawDocs(filter);
      if (existingList.length === 0) {
        return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
      }
      const supabase = getSupabaseClient();
      const rows = existingList.map((doc) => buildRow(applyUpdate(doc, update), refPathSet, datePaths));
      const { error } = await supabase.from(tableName).upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(`Supabase updateMany failed on ${tableName}: ${error.message}`);
      return { acknowledged: true, matchedCount: rows.length, modifiedCount: rows.length };
    },

    async findOneAndDelete(filter: Record<string, any>) {
      const existingList = await fetchMatchingRawDocs(filter);
      const existing = existingList[0];
      if (!existing) return null;
      const supabase = getSupabaseClient();
      const { error } = await supabase.from(tableName).delete().eq('id', toIdString(existing._id));
      if (error) throw new Error(`Supabase findOneAndDelete failed on ${tableName}: ${error.message}`);
      return hydrateDoc(existing, false);
    },

    async findByIdAndDelete(id: any) {
      const idStr = toIdString(id);
      if (!idStr) return null;
      return statics.findOneAndDelete({ _id: idStr });
    },

    async deleteOne(filter: Record<string, any>) {
      const existingList = await fetchMatchingRawDocs(filter);
      const existing = existingList[0];
      if (!existing) return { acknowledged: true, deletedCount: 0 };
      const supabase = getSupabaseClient();
      const { error } = await supabase.from(tableName).delete().eq('id', toIdString(existing._id));
      if (error) throw new Error(`Supabase deleteOne failed on ${tableName}: ${error.message}`);
      return { acknowledged: true, deletedCount: 1 };
    },

    async deleteMany(filter: Record<string, any> = {}) {
      const supabase = getSupabaseClient();
      if (!filter || Object.keys(filter).length === 0) {
        const { error } = await supabase.from(tableName).delete().neq('id', '');
        if (error) throw new Error(`Supabase deleteMany failed on ${tableName}: ${error.message}`);
        return { acknowledged: true, deletedCount: 0 };
      }
      const existingList = await fetchMatchingRawDocs(filter);
      if (existingList.length === 0) return { acknowledged: true, deletedCount: 0 };
      const ids = existingList.map((d) => toIdString(d._id)).filter(Boolean) as string[];
      const { error } = await supabase.from(tableName).delete().in('id', ids);
      if (error) throw new Error(`Supabase deleteMany failed on ${tableName}: ${error.message}`);
      return { acknowledged: true, deletedCount: ids.length };
    },
  };

  Object.assign(SupabaseModelCtor, statics);

  const model = SupabaseModelCtor as unknown as Model<T>;
  MODEL_REGISTRY.set(modelName, model);
  return model;
}

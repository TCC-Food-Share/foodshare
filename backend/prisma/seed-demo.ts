import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';

import {
  OrderCancelledBy,
  OrderReminderKind,
  OrderType,
  Prisma,
  PrismaClient,
  SuggestionStatus,
  SuggestionType,
} from '../generated/prisma/client';
import { auth } from '../src/auth/auth.instance';
import { ROLE } from '../src/auth/roles.constants';
import { SYSTEM_CANCELLATION_REASON } from '../src/catalog/cancellation-reasons.constants';
import { createStorageClient, storageBucket } from '../src/files/storage-client';
import { FOOD_STATUS } from '../src/foods/foods.constants';
import { ORDER_STATUS } from '../src/orders/orders.constants';
import { COMMON_CANCELLATION_REASONS } from './seed-data/cancellation-reasons';
import { DEMO_FOODS, type DemoFoodTemplate } from './seed-data/demo/foods';
import {
  ACCESS_USER_AGENTS,
  DEMO_ADMINISTRATORS,
  DEMO_EMAIL_DOMAIN,
  DEMO_ENTITIES,
  DEMO_ESTABLISHMENTS,
  DEMO_SUGGESTIONS,
  type DemoInstitution,
} from './seed-data/demo/institutions';

const storage = createStorageClient();
const bucket = storageBucket();
const IMAGES = join(__dirname, 'seed-data', 'demo', 'images');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MAX_OPEN_ORDERS = 10;
const now = new Date();

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(20261202);
const between = (min: number, max: number) => min + random() * (max - min);
const intBetween = (min: number, max: number) => Math.floor(between(min, max + 1));
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];

function weighted<T extends string>(weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  let roll = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const ago = (days: number) => new Date(now.getTime() - days * DAY);
const plusHours = (date: Date, hours: number) => new Date(date.getTime() + hours * HOUR);
const latest = (date: Date) =>
  date.getTime() < now.getTime() ? date : plusHours(now, -between(0.2, 1));

function dateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function morningAfter(date: Date): Date {
  return new Date(dateOnly(date).getTime() + DAY + 11 * HOUR + between(0, 0.2) * HOUR);
}

function cnpj(base: string): string {
  const digits = base.split('').map(Number);
  const check = (values: number[], weights: number[]) => {
    const rest = values.reduce((sum, value, i) => sum + value * weights[i], 0) % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const first = check(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = check([...digits, first], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const all = [...digits, first, second].join('');
  return `${all.slice(0, 2)}.${all.slice(2, 5)}.${all.slice(5, 8)}/${all.slice(8, 12)}-${all.slice(12)}`;
}

const demoEmail = (local: string) => `${local}@${DEMO_EMAIL_DOMAIN}`;

type Party = 'ESTABLISHMENT' | 'BENEFICIARY_ENTITY';

interface PlannedOrder {
  entityKey: string;
  quantity: number;
  type: OrderType;
  status: string;
  orderDate: Date;
  acceptedAt?: Date;
  quantityUpdatedAt?: Date;
  updatedAt: Date;
  reason?: string;
  cancelledBy?: OrderCancelledBy;
  automatic?: boolean;
}

interface PlannedFood {
  establishmentKey: string;
  template: DemoFoodTemplate;
  quantity: number;
  status: string;
  publishedAt: Date;
  expirationDate: Date;
  updatedAt: Date;
  deleted: boolean;
  orders: PlannedOrder[];
}

interface AccessEvent {
  userKey: string;
  at: Date;
  method: string;
  path: string;
  statusCode: number;
}

const joinedAt = new Map<string, Date>();
const openOrders = new Map<string, number>();
const approvedReasonAt = new Map<string, Date>();

function pickEntity(at: Date, food: PlannedFood, open: boolean): string | null {
  const used = new Set(food.orders.map((order) => order.entityKey));
  const candidates = DEMO_ENTITIES.filter(
    (entity) =>
      !used.has(entity.key) &&
      (joinedAt.get(entity.key)?.getTime() ?? Infinity) < at.getTime() - 2 * HOUR &&
      (!open || (openOrders.get(entity.key) ?? 0) < MAX_OPEN_ORDERS),
  );
  if (candidates.length === 0) return null;
  const entity = pick(candidates).key;
  if (open) openOrders.set(entity, (openOrders.get(entity) ?? 0) + 1);
  return entity;
}

function partialQuantity(available: number): number {
  return Math.max(1, Math.min(available - 1, Math.round(available * between(0.25, 0.6))));
}

function chooseQuantity(food: PlannedFood, available: number): number | null {
  const { requestType } = food.template;
  if (requestType === 'TOTAL_ONLY') return available;
  if (requestType === 'PARTIAL_ONLY') return available >= 2 ? partialQuantity(available) : null;
  if (available >= 2 && random() < 0.65) return partialQuantity(available);
  return available;
}

function cancellationBy(at: Date): { reason: string; cancelledBy: OrderCancelledBy } {
  const party: Party = random() < 0.65 ? 'BENEFICIARY_ENTITY' : 'ESTABLISHMENT';
  if (party === 'ESTABLISHMENT') {
    return {
      cancelledBy: OrderCancelledBy.ESTABLISHMENT,
      reason: weighted({
        [COMMON_CANCELLATION_REASONS[1]]: 75,
        [COMMON_CANCELLATION_REASONS[3]]: 25,
      }),
    };
  }
  const reasons: string[] = [
    COMMON_CANCELLATION_REASONS[0],
    COMMON_CANCELLATION_REASONS[0],
    COMMON_CANCELLATION_REASONS[2],
    COMMON_CANCELLATION_REASONS[3],
  ];
  for (const [name, approvedAt] of approvedReasonAt) {
    if (approvedAt.getTime() < at.getTime()) reasons.push(name);
  }
  return { cancelledBy: OrderCancelledBy.BENEFICIARY_ENTITY, reason: pick(reasons) };
}

function newFood(
  establishmentKey: string,
  template: DemoFoodTemplate,
  publishedAt: Date,
): PlannedFood {
  const minimum = template.requestType === 'PARTIAL_ONLY' ? 3 : 2;
  const quantity = Math.max(minimum, Math.round(template.quantity * between(0.6, 1.4)));
  return {
    establishmentKey,
    template,
    quantity,
    status: FOOD_STATUS.ACTIVE,
    publishedAt,
    expirationDate: dateOnly(new Date(publishedAt.getTime() + template.shelfLifeDays * DAY)),
    updatedAt: publishedAt,
    deleted: false,
    orders: [],
  };
}

function planHistory(food: PlannedFood, until: Date): void {
  let available = food.quantity;
  let cursor = plusHours(food.publishedAt, between(1, 10));
  const availableUntil = new Date(food.expirationDate.getTime() + DAY);
  const count = Number(weighted({ '1': 40, '2': 35, '3': 25 }));

  for (let i = 0; i < count; i++) {
    if (available <= 0 || cursor >= until || cursor >= availableUntil) break;
    const entityKey = pickEntity(cursor, food, false);
    const quantity = chooseQuantity(food, available);
    if (!entityKey || quantity === null) break;
    const type = quantity === available ? OrderType.TOTAL : OrderType.PARTIAL;
    let outcome = weighted({
      donated: 68,
      rejected: 12,
      cancelled: 10,
      cancelledAfterAccept: 4,
      expired: 6,
    });
    const shortShelf = availableUntil.getTime() - cursor.getTime() < 7 * DAY;
    if (
      outcome === 'expired' &&
      !shortShelf &&
      plusHours(cursor, 7 * 24 + 6).getTime() > until.getTime()
    ) {
      outcome = 'rejected';
    }

    const order: PlannedOrder = {
      entityKey,
      quantity,
      type,
      status: '',
      orderDate: cursor,
      updatedAt: cursor,
    };
    let next = plusHours(cursor, between(3, 30));
    if (outcome === 'donated') {
      order.acceptedAt = plusHours(cursor, between(1, 20));
      order.updatedAt = plusHours(order.acceptedAt, between(4, 60));
      order.status = ORDER_STATUS.DONATED;
      available -= quantity;
      next = plusHours(order.acceptedAt, between(2, 30));
    } else if (outcome === 'rejected') {
      order.updatedAt = plusHours(cursor, between(1, 24));
      order.status = ORDER_STATUS.REJECTED;
    } else if (outcome === 'cancelled' || outcome === 'cancelledAfterAccept') {
      if (outcome === 'cancelledAfterAccept') order.acceptedAt = plusHours(cursor, between(1, 20));
      order.updatedAt = plusHours(order.acceptedAt ?? cursor, between(2, 40));
      order.status = ORDER_STATUS.CANCELLED;
      Object.assign(order, cancellationBy(order.updatedAt));
    } else {
      order.status = ORDER_STATUS.CANCELLED;
      order.cancelledBy = OrderCancelledBy.SYSTEM;
      if (shortShelf) {
        order.reason = SYSTEM_CANCELLATION_REASON.FOOD_EXPIRED;
        order.updatedAt = morningAfter(food.expirationDate);
      } else {
        order.reason = SYSTEM_CANCELLATION_REASON.ORDER_EXPIRED;
        order.updatedAt = morningAfter(plusHours(cursor, 7 * 24));
      }
    }
    if (order.updatedAt.getTime() > until.getTime()) break;
    food.orders.push(order);
    food.updatedAt = order.updatedAt > food.updatedAt ? order.updatedAt : food.updatedAt;
    cursor = next;
  }

  food.quantity = available;
  if (available === 0) {
    food.status = FOOD_STATUS.INACTIVE;
  } else if (food.expirationDate.getTime() < dateOnly(now).getTime() || random() < 0.6) {
    food.status = FOOD_STATUS.INACTIVE;
    food.updatedAt = plusHours(food.updatedAt, between(2, 48));
    if (food.updatedAt.getTime() > until.getTime()) food.updatedAt = until;
  }
}

function planCurrent(food: PlannedFood): void {
  let available = food.quantity;
  const ageHours = (now.getTime() - food.publishedAt.getTime()) / HOUR;
  const count = Number(weighted({ '0': 20, '1': 30, '2': 30, '3': 20 }));
  const phase = { donated: 0, rejected: 0, cancelled: 0, inProgress: 1, pending: 2 } as const;
  const outcomes = Array.from({ length: count }, () =>
    weighted({ inProgress: 35, pending: 35, donated: 12, rejected: 10, cancelled: 8 }),
  ).sort((a, b) => phase[a] - phase[b]);

  let cursor = plusHours(
    food.publishedAt,
    between(0.3, Math.max(0.5, Math.min(6, ageHours * 0.3))),
  );
  let lastAcceptedAt: Date | undefined;

  for (let outcome of outcomes) {
    if (available <= 0) break;
    if (outcome === 'donated' && ageHours < 20) outcome = 'inProgress';
    const open = outcome === 'inProgress' || outcome === 'pending';
    const orderDate =
      outcome === 'pending'
        ? latest(
            new Date(
              food.publishedAt.getTime() + random() * (now.getTime() - food.publishedAt.getTime()),
            ),
          )
        : latest(cursor);
    const quantity = chooseQuantity(food, available);
    if (quantity === null) continue;
    const entityKey = pickEntity(orderDate, food, open);
    if (!entityKey) continue;
    const type = quantity === available ? OrderType.TOTAL : OrderType.PARTIAL;

    if (outcome === 'pending') {
      const order: PlannedOrder = {
        entityKey,
        quantity,
        type,
        status: ORDER_STATUS.PENDING,
        orderDate,
        updatedAt: orderDate,
      };
      if (type === OrderType.TOTAL && lastAcceptedAt && orderDate < lastAcceptedAt) {
        order.quantityUpdatedAt = lastAcceptedAt;
        order.updatedAt = lastAcceptedAt;
      }
      food.orders.push(order);
      continue;
    }

    const order: PlannedOrder = {
      entityKey,
      quantity,
      type,
      status: '',
      orderDate,
      updatedAt: orderDate,
    };
    if (outcome === 'inProgress' || outcome === 'donated') {
      order.acceptedAt = latest(plusHours(orderDate, between(0.5, 18)));
      lastAcceptedAt = order.acceptedAt;
      available -= quantity;
      if (outcome === 'inProgress') {
        order.status = ORDER_STATUS.IN_PROGRESS;
        order.updatedAt = order.acceptedAt;
      } else {
        order.status = ORDER_STATUS.DONATED;
        order.updatedAt = latest(plusHours(order.acceptedAt, between(3, 30)));
      }
    } else if (outcome === 'rejected') {
      order.status = ORDER_STATUS.REJECTED;
      order.updatedAt = latest(plusHours(orderDate, between(1, 12)));
    } else {
      order.status = ORDER_STATUS.CANCELLED;
      order.updatedAt = latest(plusHours(orderDate, between(1, 20)));
      Object.assign(order, cancellationBy(order.updatedAt));
    }
    food.orders.push(order);
    cursor = plusHours(order.updatedAt, between(0.5, 8));
  }

  food.quantity = available;
  if (available === 0) {
    food.status = food.orders.some((order) => order.status === ORDER_STATUS.IN_PROGRESS)
      ? FOOD_STATUS.RESERVED
      : FOOD_STATUS.INACTIVE;
  }
  for (const order of food.orders) {
    if (order.updatedAt > food.updatedAt) food.updatedAt = order.updatedAt;
  }
}

function planFoods(): PlannedFood[] {
  const foods: PlannedFood[] = [];
  for (const establishment of DEMO_ESTABLISHMENTS) {
    const templates = DEMO_FOODS[establishment.kind];
    const closedAt = establishment.closedDaysAgo ? ago(establishment.closedDaysAgo) : undefined;
    const activeDays = establishment.joinedDaysAgo - (establishment.closedDaysAgo ?? 0);
    const total = Math.min(9, Math.max(4, Math.round(activeDays / 15) + 2));
    const current = closedAt ? 0 : intBetween(1, 3);
    const oldest = establishment.joinedDaysAgo - 2;
    const newest = Math.max(8, (establishment.closedDaysAgo ?? 0) + 4);

    const historyDays = Array.from({ length: total - current }, () => between(newest, oldest)).sort(
      (a, b) => b - a,
    );
    for (const days of historyDays) {
      const food = newFood(establishment.key, pick(templates), ago(days));
      planHistory(food, closedAt ?? ago(1));
      if (closedAt || random() < 0.06) {
        food.deleted = true;
        food.updatedAt = closedAt ?? plusHours(food.updatedAt, between(1, 72));
      }
      foods.push(food);
    }

    for (const template of shuffle(templates).slice(0, current)) {
      const maxAge = Math.max(0.3, Math.min(5, template.shelfLifeDays - 0.6));
      const food = newFood(establishment.key, template, ago(between(0.1, maxAge)));
      if (food.expirationDate.getTime() <= dateOnly(now).getTime()) {
        food.expirationDate = new Date(dateOnly(now).getTime() + DAY);
      }
      planCurrent(food);
      foods.push(food);
    }

    if (closedAt) {
      const template = templates.find((item) => item.shelfLifeDays >= 20) ?? templates[0];
      const food = newFood(establishment.key, template, plusHours(closedAt, -72));
      food.expirationDate = dateOnly(plusHours(closedAt, 20 * 24));
      const first = pickEntity(plusHours(closedAt, -60), food, false);
      const reserved = partialQuantity(food.quantity);
      if (first) {
        food.orders.push({
          entityKey: first,
          quantity: reserved,
          type: OrderType.PARTIAL,
          status: ORDER_STATUS.CANCELLED,
          orderDate: plusHours(closedAt, -60),
          acceptedAt: plusHours(closedAt, -40),
          updatedAt: closedAt,
          reason: SYSTEM_CANCELLATION_REASON.ACCOUNT_CLOSED,
          cancelledBy: OrderCancelledBy.ESTABLISHMENT,
          automatic: true,
        });
      }
      const second = pickEntity(plusHours(closedAt, -30), food, false);
      if (second) {
        food.orders.push({
          entityKey: second,
          quantity: first ? food.quantity - reserved : food.quantity,
          type: OrderType.TOTAL,
          status: ORDER_STATUS.REJECTED,
          orderDate: plusHours(closedAt, -30),
          updatedAt: closedAt,
          automatic: true,
        });
      }
      food.deleted = true;
      food.updatedAt = closedAt;
      foods.push(food);
    }
  }
  return foods;
}

async function ensureBucket(): Promise<void> {
  try {
    await storage.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    if ((error as { name?: string }).name !== 'NotFound') throw error;
    await storage.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}

const uploaded: string[] = [];

async function upload(folder: 'users' | 'foods', file: string): Promise<string> {
  const key = `${folder}/${randomUUID()}.webp`;
  await storage.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: readFileSync(join(IMAGES, `${file}.webp`)),
      ContentType: 'image/webp',
    }),
  );
  uploaded.push(key);
  return key;
}

async function removeUploaded(): Promise<void> {
  for (const key of uploaded) {
    await storage
      .send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      .catch(() => undefined);
  }
}

export async function seedDemo(prisma: PrismaClient): Promise<void> {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 8) {
    console.warn(
      'SEED_DEMO is on but SEED_DEMO_PASSWORD (8+ characters) is not set: skipping demo data.',
    );
    return;
  }

  const existing = await prisma.user.count({
    where: { email: { endsWith: `@${DEMO_EMAIL_DOMAIN}` } },
  });
  if (existing > 0) {
    console.warn(`Demo data already present (${existing} users @${DEMO_EMAIL_DOMAIN}): skipping.`);
    return;
  }

  const [roles, foodStatuses, orderStatuses, units, catalog, categories, reasons] =
    await Promise.all([
      prisma.role.findMany(),
      prisma.foodStatus.findMany(),
      prisma.orderStatus.findMany(),
      prisma.measurementUnit.findMany(),
      prisma.foodCatalogItem.findMany({ select: { id: true, name: true } }),
      prisma.category.findMany({ select: { id: true, name: true } }),
      prisma.cancellationReason.findMany({ select: { id: true, name: true } }),
    ]);
  const idBy = <T extends { id: number }>(rows: T[], key: (row: T) => string) =>
    new Map(rows.map((row) => [key(row), row.id]));
  const roleId = idBy(roles, (row) => row.name);
  const foodStatusId = idBy(foodStatuses, (row) => row.name);
  const orderStatusId = idBy(orderStatuses, (row) => row.name);
  const unitId = idBy(units, (row) => row.abbreviation);
  const catalogId = idBy(catalog, (row) => row.name);
  const categoryId = idBy(categories, (row) => row.name);
  const reasonId = idBy(reasons, (row) => row.name);

  const required = (map: Map<string, number>, name: string, what: string) => {
    const id = map.get(name);
    if (id === undefined) throw new Error(`${what} "${name}" not found in the standard lists.`);
    return id;
  };
  for (const templates of Object.values(DEMO_FOODS)) {
    for (const template of templates) {
      required(catalogId, template.catalogItem, 'Catalog item');
      required(unitId, template.unit, 'Measurement unit');
    }
  }

  const ctx = await auth.$context;
  const passwordHash = await ctx.password.hash(password);

  for (const admin of DEMO_ADMINISTRATORS) joinedAt.set(admin.key, ago(admin.joinedDaysAgo));
  for (const institution of [...DEMO_ESTABLISHMENTS, ...DEMO_ENTITIES]) {
    joinedAt.set(institution.key, ago(institution.joinedDaysAgo));
  }
  for (const suggestion of DEMO_SUGGESTIONS) {
    if (suggestion.type === 'CANCELLATION_REASON' && suggestion.status === 'APPROVED') {
      approvedReasonAt.set(suggestion.option.name, ago(suggestion.daysAgo - 1));
    }
  }

  const foods = planFoods();

  await ensureBucket();
  const avatarKey = new Map<string, string>();
  for (const admin of DEMO_ADMINISTRATORS)
    avatarKey.set(admin.key, await upload('users', `avatar-${admin.avatar}`));
  for (const institution of [...DEMO_ESTABLISHMENTS, ...DEMO_ENTITIES]) {
    avatarKey.set(institution.key, await upload('users', `avatar-${institution.avatar}`));
  }
  const foodImageKeys: string[] = [];
  for (const food of foods)
    foodImageKeys.push(await upload('foods', `food-${food.template.image}`));

  const events: AccessEvent[] = [];
  const userIds = new Map<string, number>();
  const counts = { orders: 0, reminders: 0, audits: 0 };

  try {
    await prisma.$transaction(
      async (tx) => {
        const audit = async (
          adminKey: string,
          at: Date,
          action: string,
          entityType: string,
          entityId: string | number,
          details: Record<string, unknown>,
          request: { method: string; path: string },
        ) => {
          const admin =
            DEMO_ADMINISTRATORS.find((item) => item.key === adminKey) ?? DEMO_ADMINISTRATORS[0];
          await tx.auditLog.create({
            data: {
              administratorId: userIds.get(adminKey),
              action,
              entityType,
              entityId: String(entityId),
              details: {
                ...details,
                administrator: { name: admin.name, email: demoEmail(admin.email) },
              },
              createdAt: at,
            },
          });
          events.push({
            userKey: adminKey,
            at,
            ...request,
            statusCode: request.method === 'POST' ? 201 : 200,
          });
          counts.audits++;
        };

        const createUser = async (
          key: string,
          name: string,
          email: string,
          role: string,
          at: Date,
          phone?: string,
          deleted = false,
        ) => {
          const user = await tx.user.create({
            data: {
              name,
              email,
              emailVerified: true,
              personalPhone: phone,
              image: avatarKey.get(key),
              roleId: required(roleId, role, 'Role'),
              createdAt: at,
              updatedAt: at,
              deleted,
            },
          });
          await tx.account.create({
            data: {
              accountId: String(user.id),
              providerId: 'credential',
              password: passwordHash,
              userId: user.id,
              createdAt: at,
              updatedAt: at,
            },
          });
          userIds.set(key, user.id);
          return user;
        };

        for (const admin of DEMO_ADMINISTRATORS) {
          await createUser(
            admin.key,
            admin.name,
            demoEmail(admin.email),
            ROLE.ADMINISTRATOR,
            ago(admin.joinedDaysAgo),
          );
        }
        const [firstAdmin, secondAdmin] = DEMO_ADMINISTRATORS;
        await audit(
          firstAdmin.key,
          ago(secondAdmin.joinedDaysAgo),
          'administrator.create',
          'Administrator',
          userIds.get(secondAdmin.key) ?? '',
          { name: secondAdmin.name, email: demoEmail(secondAdmin.email) },
          { method: 'POST', path: '/admin/administrators' },
        );

        const establishmentIds = new Map<string, number>();
        const entityIds = new Map<string, number>();
        const createInstitution = async (
          institution: DemoInstitution,
          kind: 'establishment' | 'beneficiaryEntity',
        ) => {
          const at = ago(institution.joinedDaysAgo);
          const closedAt = institution.closedDaysAgo ? ago(institution.closedDaysAgo) : undefined;
          const user = await createUser(
            institution.key,
            institution.responsible,
            demoEmail(institution.personalEmail),
            kind === 'establishment' ? ROLE.ESTABLISHMENT : ROLE.BENEFICIARY_ENTITY,
            at,
            institution.personalPhone,
            Boolean(closedAt),
          );
          if (closedAt)
            await tx.user.update({ where: { id: user.id }, data: { updatedAt: closedAt } });
          const address = await tx.address.create({
            data: { ...institution.address, createdAt: at, updatedAt: at },
          });
          const data = {
            companyName: institution.companyName,
            tradeName: institution.tradeName || null,
            cnpj: cnpj(institution.cnpjBase),
            institutionalEmail: demoEmail(`contato.${institution.key}`),
            institutionalPhone: institution.institutionalPhone,
            description: institution.description,
            deleted: Boolean(closedAt),
            createdAt: at,
            updatedAt: closedAt ?? at,
            userId: user.id,
            addressId: address.id,
          };
          const created =
            kind === 'establishment'
              ? await tx.establishment.create({ data })
              : await tx.beneficiaryEntity.create({ data });
          (kind === 'establishment' ? establishmentIds : entityIds).set(
            institution.key,
            created.id,
          );
          if (institution.createdByAdmin) {
            const isEstablishment = kind === 'establishment';
            await audit(
              firstAdmin.key,
              at,
              `${isEstablishment ? 'establishment' : 'beneficiary_entity'}.create`,
              isEstablishment ? 'Establishment' : 'BeneficiaryEntity',
              created.id,
              { companyName: data.companyName, cnpj: data.cnpj, email: user.email },
              {
                method: 'POST',
                path: `/admin/institutions/${isEstablishment ? 'establishments' : 'beneficiary-entities'}`,
              },
            );
          } else {
            events.push({
              userKey: institution.key,
              at,
              method: 'POST',
              path: kind === 'establishment' ? '/establishments' : '/beneficiary-entities',
              statusCode: 201,
            });
          }
        };
        for (const establishment of DEMO_ESTABLISHMENTS)
          await createInstitution(establishment, 'establishment');
        for (const entity of DEMO_ENTITIES) await createInstitution(entity, 'beneficiaryEntity');

        for (const suggestion of DEMO_SUGGESTIONS) {
          const createdAt = ago(suggestion.daysAgo);
          const reviewer = pick(
            DEMO_ADMINISTRATORS.filter(
              (admin) => (joinedAt.get(admin.key)?.getTime() ?? 0) < createdAt.getTime(),
            ),
          );
          const reviewedAt =
            suggestion.status === 'PENDING' ? null : plusHours(createdAt, between(6, 60));
          const requesterId = userIds.get(suggestion.by);
          if (requesterId === undefined)
            throw new Error(`Unknown suggestion author "${suggestion.by}".`);
          const row = await tx.suggestion.create({
            data: {
              type: SuggestionType[suggestion.type],
              text: suggestion.text,
              status: SuggestionStatus[suggestion.status],
              requesterId,
              reviewerId: reviewedAt ? userIds.get(reviewer.key) : null,
              reviewedAt,
              createdAt,
              updatedAt: reviewedAt ?? createdAt,
            },
          });
          events.push({
            userKey: suggestion.by,
            at: createdAt,
            method: 'POST',
            path: '/suggestions',
            statusCode: 201,
          });
          if (!reviewedAt) continue;
          const summary = { suggestion: { type: suggestion.type, text: suggestion.text } };
          if (suggestion.status !== 'APPROVED') {
            await audit(
              reviewer.key,
              reviewedAt,
              'suggestion.reject',
              'Suggestion',
              row.id,
              summary,
              {
                method: 'PATCH',
                path: `/admin/suggestions/${row.id}/reject`,
              },
            );
            continue;
          }
          const adminId = userIds.get(reviewer.key);
          const base = { administratorId: adminId, createdAt: reviewedAt, updatedAt: reviewedAt };
          let created: Record<string, unknown> | null = null;
          if (suggestion.type === 'CATEGORY' && !categoryId.has(suggestion.option.name)) {
            const category = await tx.category.create({
              data: { name: suggestion.option.name, ...base },
            });
            created = { id: category.id, name: category.name };
          } else if (
            suggestion.type === 'FOOD_CATALOG_ITEM' &&
            !catalogId.has(suggestion.option.name)
          ) {
            const item = await tx.foodCatalogItem.create({
              data: {
                name: suggestion.option.name,
                categoryId: required(categoryId, suggestion.option.category, 'Category'),
                ...base,
              },
            });
            created = { id: item.id, name: item.name, category: suggestion.option.category };
          } else if (
            suggestion.type === 'MEASUREMENT_UNIT' &&
            !unitId.has(suggestion.option.abbreviation)
          ) {
            const unit = await tx.measurementUnit.create({
              data: {
                name: suggestion.option.name,
                abbreviation: suggestion.option.abbreviation,
                allowsFraction: false,
                ...base,
              },
            });
            created = { id: unit.id, name: unit.name, abbreviation: unit.abbreviation };
          } else if (
            suggestion.type === 'CANCELLATION_REASON' &&
            !reasonId.has(suggestion.option.name)
          ) {
            const reason = await tx.cancellationReason.create({
              data: { name: suggestion.option.name, ...base },
            });
            reasonId.set(reason.name, reason.id);
            created = { id: reason.id, name: reason.name };
          }
          await audit(
            reviewer.key,
            reviewedAt,
            'suggestion.approve',
            'Suggestion',
            row.id,
            { ...summary, created },
            {
              method: 'PATCH',
              path: `/admin/suggestions/${row.id}/approve`,
            },
          );
        }

        const editableFoods: { id: number; description: string; at: Date }[] = [];
        for (const [index, food] of foods.entries()) {
          const establishmentId = establishmentIds.get(food.establishmentKey);
          if (establishmentId === undefined)
            throw new Error(`Unknown establishment "${food.establishmentKey}".`);
          const row = await tx.food.create({
            data: {
              image: foodImageKeys[index],
              quantity: food.quantity,
              requestType: food.template.requestType,
              description: food.template.description,
              notes: food.template.notes ?? null,
              expirationDate: food.expirationDate,
              publishedAt: food.publishedAt,
              deleted: food.deleted,
              createdAt: food.publishedAt,
              updatedAt: food.updatedAt,
              catalogItemId: required(catalogId, food.template.catalogItem, 'Catalog item'),
              measurementUnitId: required(unitId, food.template.unit, 'Measurement unit'),
              establishmentId,
              statusId: required(foodStatusId, food.status, 'Food status'),
            },
          });
          events.push({
            userKey: food.establishmentKey,
            at: food.publishedAt,
            method: 'POST',
            path: '/foods',
            statusCode: 201,
          });
          if (food.status === FOOD_STATUS.ACTIVE && !food.deleted && food.orders.length === 0) {
            editableFoods.push({
              id: row.id,
              description: food.template.description,
              at: plusHours(food.publishedAt, 1),
            });
          }

          for (const order of food.orders) {
            const beneficiaryEntityId = entityIds.get(order.entityKey);
            if (beneficiaryEntityId === undefined)
              throw new Error(`Unknown entity "${order.entityKey}".`);
            const created = await tx.order.create({
              data: {
                orderDate: order.orderDate,
                quantity: order.quantity,
                type: order.type,
                quantityUpdatedAt: order.quantityUpdatedAt ?? null,
                acceptedAt: order.acceptedAt ?? null,
                createdAt: order.orderDate,
                updatedAt: order.updatedAt,
                foodId: row.id,
                statusId: required(orderStatusId, order.status, 'Order status'),
                establishmentId,
                beneficiaryEntityId,
                cancellationReasonId: order.reason
                  ? required(reasonId, order.reason, 'Cancellation reason')
                  : null,
                cancelledBy: order.cancelledBy ?? null,
              },
            });
            counts.orders++;
            const kinds =
              order.status === ORDER_STATUS.PENDING
                ? [OrderReminderKind.ESTABLISHMENT_DAY_5]
                : order.status === ORDER_STATUS.IN_PROGRESS
                  ? [OrderReminderKind.ENTITY_DAY_3, OrderReminderKind.ENTITY_DAY_7]
                  : [];
            for (const kind of kinds) {
              await tx.orderReminder.create({ data: { orderId: created.id, kind, sentAt: now } });
              counts.reminders++;
            }

            events.push({
              userKey: order.entityKey,
              at: order.orderDate,
              method: 'POST',
              path: '/orders',
              statusCode: 201,
            });
            if (order.acceptedAt) {
              events.push({
                userKey: food.establishmentKey,
                at: order.acceptedAt,
                method: 'PATCH',
                path: `/orders/${created.id}/accept`,
                statusCode: 200,
              });
            }
            if (order.status === ORDER_STATUS.DONATED) {
              events.push({
                userKey: order.entityKey,
                at: order.updatedAt,
                method: 'PATCH',
                path: `/orders/${created.id}/receive`,
                statusCode: 200,
              });
            } else if (order.automatic) {
              continue;
            } else if (order.status === ORDER_STATUS.REJECTED) {
              events.push({
                userKey: food.establishmentKey,
                at: order.updatedAt,
                method: 'PATCH',
                path: `/orders/${created.id}/reject`,
                statusCode: 200,
              });
            } else if (order.cancelledBy && order.cancelledBy !== OrderCancelledBy.SYSTEM) {
              const who =
                order.cancelledBy === OrderCancelledBy.ESTABLISHMENT
                  ? food.establishmentKey
                  : order.entityKey;
              events.push({
                userKey: who,
                at: order.updatedAt,
                method: 'PATCH',
                path: `/orders/${created.id}/cancel`,
                statusCode: 200,
              });
            }
          }
        }

        for (const food of shuffle(editableFoods).slice(0, 2)) {
          const admin = pick(DEMO_ADMINISTRATORS);
          await tx.food.update({ where: { id: food.id }, data: { updatedAt: food.at } });
          await audit(
            admin.key,
            food.at,
            'food.update',
            'Food',
            food.id,
            {
              changes: {
                description: {
                  from: `${food.description} Interessados podem ligar no celular do responsável.`,
                  to: food.description,
                },
              },
              updatedOrders: 0,
              rejectedOrders: 0,
            },
            { method: 'PATCH', path: `/admin/foods/${food.id}` },
          );
        }

        const expiredOrders = foods
          .flatMap((food) => food.orders)
          .filter((order) => order.cancelledBy === OrderCancelledBy.SYSTEM);
        for (const daysAgo of [16, 9]) {
          const at = ago(daysAgo);
          await audit(
            pick(DEMO_ADMINISTRATORS).key,
            at,
            'job.run',
            'Job',
            'order-expiration',
            {
              affected: expiredOrders.filter(
                (order) => Math.abs(order.updatedAt.getTime() - at.getTime()) < DAY,
              ).length,
            },
            { method: 'POST', path: '/admin/jobs/order-expiration/run' },
          );
        }

        const accessRows = buildAccessLogs(events, userIds);
        await tx.accessLog.createMany({ data: accessRows });
        console.warn(`Access log rows: ${accessRows.length}`);
      },
      { timeout: 300_000, maxWait: 20_000 },
    );
  } catch (error) {
    await removeUploaded();
    throw error;
  }

  console.warn(
    `Demo data created: ${DEMO_ADMINISTRATORS.length} administrators, ${DEMO_ESTABLISHMENTS.length} establishments, ` +
      `${DEMO_ENTITIES.length} beneficiary entities, ${foods.length} foods, ${counts.orders} orders, ` +
      `${DEMO_SUGGESTIONS.length} suggestions, ${counts.audits} audit entries, ${counts.reminders} reminders marked as sent, ` +
      `${uploaded.length} images.`,
  );
}

const BROWSING: Record<'establishment' | 'entity' | 'admin', string[]> = {
  establishment: [
    '/foods/mine',
    '/orders',
    '/establishments/me',
    '/beneficiary-entities',
    '/foods',
  ],
  entity: ['/foods', '/orders', '/establishments', '/beneficiary-entities/me'],
  admin: [
    '/admin/institutions',
    '/admin/foods',
    '/admin/orders',
    '/admin/suggestions',
    '/admin/food-items',
  ],
};

function buildAccessLogs(
  events: AccessEvent[],
  userIds: Map<string, number>,
): Prisma.AccessLogCreateManyInput[] {
  const kindOf = (key: string): keyof typeof BROWSING =>
    DEMO_ESTABLISHMENTS.some((item) => item.key === key)
      ? 'establishment'
      : DEMO_ENTITIES.some((item) => item.key === key)
        ? 'entity'
        : 'admin';
  const profile = new Map<string, { ip: string; agent: string }>();
  [...userIds.keys()].forEach((key, index) => {
    profile.set(key, {
      ip: index % 2 === 0 ? `198.51.100.${10 + index}` : `203.0.113.${10 + index}`,
      agent: pick(ACCESS_USER_AGENTS),
    });
  });

  const rows: Prisma.AccessLogCreateManyInput[] = [];
  const lastSignIn = new Map<string, number>();
  const sorted = [...events].sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const event of sorted) {
    const userId = userIds.get(event.userKey);
    const who = profile.get(event.userKey);
    if (!userId || !who) continue;
    const base = { userId, ipAddress: who.ip, userAgent: who.agent };
    const isSignup = event.path === '/establishments' || event.path === '/beneficiary-entities';
    if (!isSignup && event.at.getTime() - (lastSignIn.get(event.userKey) ?? 0) > 8 * HOUR) {
      const signIn = new Date(event.at.getTime() - between(2, 20) * 60_000);
      lastSignIn.set(event.userKey, signIn.getTime());
      rows.push({
        ...base,
        method: 'POST',
        path: '/auth/sign-in/email',
        statusCode: 200,
        durationMs: intBetween(240, 620),
        createdAt: signIn,
      });
      for (let i = 0; i < intBetween(1, 3); i++) {
        rows.push({
          ...base,
          method: 'GET',
          path: pick(BROWSING[kindOf(event.userKey)]),
          statusCode: 200,
          durationMs: intBetween(18, 190),
          createdAt: new Date(signIn.getTime() + (i + 1) * between(10, 90) * 1000),
        });
      }
    }
    rows.push({
      ...base,
      method: event.method,
      path: event.path,
      statusCode: event.statusCode,
      durationMs: event.method === 'GET' ? intBetween(18, 190) : intBetween(45, 420),
      createdAt: event.at,
    });
  }
  return rows;
}

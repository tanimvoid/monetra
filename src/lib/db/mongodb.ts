import { MongoClient, Db, ClientSession } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error("MONGODB_URI environment variable is not configured.");
}

const DB_NAME = process.env.MONGODB_DB || "monetra";

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoIndexesEnsured: Promise<void> | undefined;
}

const client = new MongoClient(uri, {
  maxPoolSize: 20,
  minPoolSize: 2,
});

const clientPromise: Promise<MongoClient> =
  globalThis._mongoClientPromise ?? client.connect();

if (process.env.NODE_ENV !== "production") {
  globalThis._mongoClientPromise = clientPromise;
}

export async function getMongoClient(): Promise<MongoClient> {
  return clientPromise;
}

export async function getDb(): Promise<Db> {
  const connectedClient = await getMongoClient();
  const db = connectedClient.db(DB_NAME);
  await ensureIndexes(db);
  return db;
}

export async function getRawDbSync(): Promise<{ client: MongoClient; db: Db }> {
  const connectedClient = await getMongoClient();
  return { client: connectedClient, db: connectedClient.db(DB_NAME) };
}

async function ensureIndexes(db: Db): Promise<void> {
  if (!globalThis._mongoIndexesEnsured) {
    globalThis._mongoIndexesEnsured = (async () => {
      await Promise.all([
        db.collection("transactions").createIndexes([
          { key: { userId: 1, date: -1 } },
          { key: { userId: 1, categoryId: 1, date: -1 } },
          { key: { userId: 1, accountId: 1, date: -1 } },
          { key: { userId: 1, type: 1, date: -1 } },
          { key: { userId: 1, createdAt: -1 } },
          { key: { userId: 1, isDeleted: 1, date: -1 } },
          { key: { userId: 1, recurringId: 1, date: 1 } },
        ]),
        db.collection("financial_accounts").createIndexes([
          { key: { userId: 1, status: 1 } },
          { key: { userId: 1, createdAt: -1 } },
        ]),
        db.collection("categories").createIndexes([
          { key: { userId: 1, type: 1, isArchived: 1 } },
          { key: { userId: 1, name: 1, type: 1 } },
        ]),
        db.collection("budgets").createIndexes([
          { key: { userId: 1, year: 1, month: 1 } },
          { key: { userId: 1, categoryId: 1, year: 1, month: 1 } },
        ]),
        db.collection("recurring_transactions").createIndexes([
          { key: { userId: 1, status: 1, nextDueDate: 1 } },
          { key: { userId: 1, createdAt: -1 } },
        ]),
        db.collection("planned_expenses").createIndexes([
          { key: { userId: 1, year: 1, month: 1, status: 1 } },
          { key: { userId: 1, createdAt: -1 } },
        ]),
        db.collection("budget_shares").createIndexes([
          { key: { token: 1 }, unique: true },
          { key: { userId: 1, year: 1, month: 1 } },
        ]),
        db.collection("debt_shares").createIndexes([
          { key: { token: 1 }, unique: true },
          { key: { userId: 1, personKey: 1 } },
          { key: { userId: 1, createdAt: -1 } },
        ]),
        db.collection("debts").createIndexes([
          { key: { userId: 1, direction: 1, status: 1 } },
          { key: { userId: 1, dueDate: 1 } },
          { key: { userId: 1, createdAt: -1 } },
        ]),
        db.collection("audit_logs").createIndexes([
          { key: { userId: 1, createdAt: -1 } },
          { key: { userId: 1, entityType: 1, createdAt: -1 } },
        ]),
        db.collection("user_preferences").createIndex(
          { userId: 1 },
          { unique: true }
        ),
      ]);
    })().catch((err) => {
      globalThis._mongoIndexesEnsured = undefined;
      console.error("Failed to create MongoDB indexes:", err);
    });
  }
  await globalThis._mongoIndexesEnsured;
}

/**
 * Executes a callback inside a MongoDB transaction when supported by the deployment.
 */
export async function withDbTransaction<T>(
  fn: (session: ClientSession, db: Db) => Promise<T>
): Promise<T> {
  const connectedClient = await getMongoClient();
  const db = await getDb();
  const session = connectedClient.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session, db);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

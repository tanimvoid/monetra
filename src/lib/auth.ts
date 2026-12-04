import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { MongoClient } from "mongodb";
import { NextResponse } from "next/server";

const uri = process.env.MONGODB_URI!;
const dbName = process.env.MONGODB_DB || "monetra";

declare global {
  var _authMongoClient: MongoClient | undefined;
}

const authClientInstance = globalThis._authMongoClient ?? new MongoClient(uri);
if (process.env.NODE_ENV !== "production") {
  globalThis._authMongoClient = authClientInstance;
}

const authDb = authClientInstance.db(dbName);

export const auth = betterAuth({
  database: mongodbAdapter(authDb, {
    client: authClientInstance,
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL:
    process.env.BETTER_AUTH_URL ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000"),
  trustedOrigins: [
    "http://localhost:3000",
    "https://monetra-indol.vercel.app",
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
  ],
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    async sendResetPassword({ user, url }) {
      // In production, wire to a transactional email provider (Resend, SES, etc.).
      // Never leak reset URLs in HTTP responses; log securely on the server.
      console.info(`[Monetra Auth] Password reset requested for ${user.email}: ${url}`);
    },
  },
  user: {
    deleteUser: {
      enabled: true,
      async beforeDelete(user) {
        await Promise.all([
          authDb.collection("transactions").deleteMany({ userId: user.id }),
          authDb.collection("budgets").deleteMany({ userId: user.id }),
          authDb.collection("recurring_transactions").deleteMany({ userId: user.id }),
          authDb.collection("planned_expenses").deleteMany({ userId: user.id }),
          authDb.collection("budget_shares").deleteMany({ userId: user.id }),
          authDb.collection("debt_shares").deleteMany({ userId: user.id }),
          authDb.collection("debts").deleteMany({ userId: user.id }),
          authDb.collection("financial_accounts").deleteMany({ userId: user.id }),
          authDb.collection("categories").deleteMany({ userId: user.id }),
          authDb.collection("audit_logs").deleteMany({ userId: user.id }),
          authDb.collection("user_preferences").deleteMany({ userId: user.id }),
        ]);
      },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 8 },
      "/request-password-reset": { window: 60, max: 5 },
      "/reset-password": { window: 60, max: 10 },
      "/change-password": { window: 60, max: 10 },
    },
  },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;

export async function getServerSession() {
  const hdrs = await headers();
  return auth.api.getSession({ headers: hdrs });
}

export async function requireApiSession(): Promise<
  | { session: NonNullable<AuthSession>; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getServerSession();
  if (!session?.user?.id) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { session, errorResponse: null };
}

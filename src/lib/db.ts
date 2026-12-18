import mongoose from "mongoose";

// 🚀 STRICT TYPE FOR GLOBAL MONGOOSE CACHE
interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongoose: MongooseCache | undefined;
}

let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

function requireMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "Please define the MONGODB_URI environment variable inside .env.local"
    );
  }
  return uri;
}

export async function connectToDB() {
  // Ensure cached is always defined locally to satisfy TypeScript
  const currentCache = cached ?? { conn: null, promise: null };

  if (currentCache.conn) return currentCache.conn;

  const MONGODB_URI = requireMongoUri();

  if (!currentCache.promise) {
    currentCache.promise = mongoose
      .connect(MONGODB_URI, {
        bufferCommands: false,
      })
      .then((mongooseInstance) => mongooseInstance);
  }

  currentCache.conn = await currentCache.promise;
  cached = currentCache; // Update global reference

  return currentCache.conn;
}

/** Phase 10 — non-throwing readiness probe for health UI. */
export function mongoReadyState(): number {
  return mongoose.connection.readyState;
}

export function mongoErrorMessage(error: unknown, fallback: string): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (
    msg.includes("whitelist") ||
    msg.includes("Could not connect to any servers") ||
    msg.includes("MongooseServerSelectionError") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED")
  ) {
    return (
      "Cannot reach MongoDB Atlas. Check MONGODB_URI and whitelist your current IP " +
      "in Atlas → Network Access (or allow 0.0.0.0/0 for development)."
    );
  }
  return fallback;
}

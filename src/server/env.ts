// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a required env var, failing loudly with a pointer to `.env.example`. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env var ${name} (see .env.example)`);
  return value;
}

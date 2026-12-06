import postgres from "postgres";
import { requireEnv } from "@/server/env";

// /////////////////////////////////////////////
/* Clients */
// /////////////////////////////////////////////

/** The one Postgres connection pool; raw SQL goes through it. */
export const sqlClient = postgres(requireEnv("DATABASE_URL"), { max: 5 });

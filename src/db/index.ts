import { neon, Pool } from "@neondatabase/serverless"
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http"
import { drizzle as drizzleServerless } from "drizzle-orm/neon-serverless"
import * as schema from "./schema"

const url = process.env.DATABASE_URL
if (!url) throw new Error("Falta DATABASE_URL en el entorno")

// HTTP es ideal para lecturas y escrituras simples en entornos serverless.
export const db = drizzleHttp(neon(url), { schema })

function createTransactionClient(pool: Pool) {
  return drizzleServerless(pool, { schema })
}

type TransactionClient = ReturnType<typeof createTransactionClient>
export type DbTransaction = Parameters<Parameters<TransactionClient["transaction"]>[0]>[0]

/**
 * Ejecuta escrituras relacionadas en una transacción real. El pool vive solo
 * durante la solicitud, como recomienda Neon para funciones serverless.
 */
export async function withTransaction<T>(run: (tx: DbTransaction) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: url })
  try {
    return await createTransactionClient(pool).transaction(run)
  } finally {
    await pool.end()
  }
}

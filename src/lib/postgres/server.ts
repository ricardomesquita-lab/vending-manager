import { database, OWNER_ID } from './connection';
import { identifier, SqlQuery } from './query';
import { hasSession } from './session';
import { recentMachineHistorySql, voidRecentMachineClickSql, type RecentMachineHistoryEntry } from '@/features/replenishments/recent-history';

function errorResult(error: unknown) {
  return { data: null, error: {
    message: error instanceof Error ? error.message : 'Erro de base de dados.',
    code: error instanceof Error && 'code' in error ? String(error.code) : undefined,
  } };
}

export async function createClient() {
  if (!(await hasSession())) return null;
  const sql = database();

  async function execute(text: string, parameters: unknown[]) {
    const [, data] = await sql.transaction([
      sql`select set_config('vending.actor_id', ${OWNER_ID}, true)`,
      sql.query(text, parameters),
    ]);
    return data;
  }

  class ClientQuery extends SqlQuery {
    private image?: { id: string; mimeType: string; contents: string };

    withImage(image?: { id: string; mimeType: string; contents: string }) {
      this.image = image;
      return this;
    }

    async run() {
      try {
        const { text, parameters } = this.build();
        if (this.image) {
          const { id, mimeType, contents } = this.image;
          const first = parameters.length + 1;
          const data = await execute(`with saved as (${text} returning 1)
            insert into vending_private.product_images (id, mime_type, contents)
            select $${first}, $${first + 1}, decode($${first + 2}, 'base64') from saved returning id`,
            [...parameters, id, mimeType, contents]);
          if (!data.length) return errorResult(new Error('O produto já não existe.'));
          return { data, error: null };
        }
        if (!text.startsWith('select ')) return { data: await execute(text, parameters), error: null };
        const rows = await execute(`select row_to_json(entry) as record from (${text}) entry`, parameters);
        return { data: rows.map((row) => row.record), error: null };
      } catch (error) {
        return errorResult(error);
      }
    }

    then<T>(callback: (result: Awaited<ReturnType<ClientQuery['run']>>) => T) {
      return this.run().then(callback);
    }

    async maybeSingle() {
      const { data, error } = await this.limit(2).run();
      if (data && data.length > 1) return errorResult(new Error('A consulta devolveu mais de um registo.'));
      return { data: data?.[0] ?? null, error };
    }
  }

  return {
    auth: { getUser: async () => ({ data: { user: { id: OWNER_ID } } }) },
    from: (table: string) => new ClientQuery(table),
    async recentMachineHistory() {
      try {
        const rows = await execute(recentMachineHistorySql, []);
        return { data: rows.map((row) => row.record as RecentMachineHistoryEntry), error: null };
      } catch (error) {
        return errorResult(error);
      }
    },
    async voidRecentMachineClick(saleId: string) {
      try {
        const rows = await execute(voidRecentMachineClickSql, [saleId]);
        if (rows.length !== 1) return errorResult(new Error("Esta venda já foi anulada ou não corresponde a um clique individual."));
        return { error: null };
      } catch (error) {
        return errorResult(error);
      }
    },
    async confirmInventoryCount(values: { scope: "warehouse" | "machine"; machineId: string | null; justification: string; lines: unknown[] }) {
      try {
        // Both existing functions run in one transaction, including all stock and history writes.
        await execute(`select public.approve_inventory_count(
          public.record_inventory_count($1::public.inventory_scope, $2::uuid, $3::text, $4::jsonb)
        )`, [values.scope, values.machineId, values.justification, JSON.stringify(values.lines)]);
        return { error: null };
      } catch (error) {
        return errorResult(error);
      }
    },
    async rpc(name: string, values: Record<string, unknown>) {
      try {
        const entries = Object.entries(values);
        const args = entries.map(([key], index) => `${identifier(key)} => $${index + 1}`);
        const parameters = entries.map(([, value]) => value !== null && typeof value === 'object' ? JSON.stringify(value) : value);
        const rows = await execute(`select public.${identifier(name)}(${args.join(', ')}) as result`, parameters);
        return { data: rows[0]?.result ?? null, error: null };
      } catch (error) {
        return errorResult(error);
      }
    },
  };
}

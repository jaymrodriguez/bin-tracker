import {
  AbstractPowerSyncDatabase,
  CrudEntry,
  PowerSyncBackendConnector,
  UpdateType,
} from '@powersync/react-native';
import { env } from '../lib/env';
import { supabase } from '../lib/supabase';
import { reportUploadError } from './uploadErrors';

// Postgres error codes that will never succeed on retry: bad data (22xxx),
// constraint violations (23xxx) and permission denied (42501).
// A change refused with one of these is dropped, or it would block the upload queue for good.
const FATAL_CODES = [/^22...$/, /^23...$/, /^42501$/];

// Columns the server sets with triggers. Never sent, so the server's values always win.
const SERVER_COLUMNS = new Set(['created_at', 'created_by', 'updated_at', 'updated_by', 'bin_number']);

type PostgrestLikeError = { code?: string; message?: string; details?: string };

function clientColumns(data: Record<string, unknown> | undefined) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (!SERVER_COLUMNS.has(key)) out[key] = value;
  }
  return out;
}

function isFatal(error: unknown): error is PostgrestLikeError {
  const code = (error as PostgrestLikeError | null)?.code;
  return typeof code === 'string' && FATAL_CODES.some((re) => re.test(code));
}

// A repeated insert of a row the server already has (e.g. the app was closed mid-upload).
function isDuplicateInsert(op: CrudEntry, error: PostgrestLikeError) {
  return op.op === UpdateType.PUT && error.code === '23505' && `${error.message} ${error.details}`.includes('_pkey');
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  async fetchCredentials() {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error) throw error;
    if (!session) return null; // signed out: PowerSync stops trying to sync
    return { endpoint: env.powersyncUrl, token: session.access_token };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;

    let current: CrudEntry | undefined;
    try {
      for (const op of transaction.crud) {
        current = op;
        const table = supabase.from(op.table);
        const data = clientColumns(op.opData);

        let error: PostgrestLikeError | null = null;
        switch (op.op) {
          case UpdateType.PUT:
            ({ error } = await table.insert({ ...data, id: op.id }));
            break;
          case UpdateType.PATCH:
            if (Object.keys(data).length === 0) continue;
            ({ error } = await table.update(data).eq('id', op.id));
            break;
          case UpdateType.DELETE:
            ({ error } = await table.delete().eq('id', op.id));
            break;
        }

        if (error && !isDuplicateInsert(op, error)) throw error;
      }
      await transaction.complete();
    } catch (error) {
      if (isFatal(error)) {
        // Drop the refused change so later changes still sync, and tell the user.
        console.warn('Upload refused by server, discarding change', current?.toJSON?.() ?? current, error);
        reportUploadError({
          table: current?.table ?? 'unknown',
          message: error.message ?? 'The server refused a change.',
          at: new Date(),
        });
        await transaction.complete();
      } else {
        // Network or server outage: PowerSync retries this transaction later.
        throw error;
      }
    }
  }
}

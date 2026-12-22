import { PowerSyncDatabase } from '@powersync/react-native';
import { SupabaseConnector } from './connector';
import { AppSchema } from './schema';

// The local SQLite database. All reads and writes in the app go here first.
export const powersync = new PowerSyncDatabase({
  schema: AppSchema,
  database: { dbFilename: 'bintrack.db' },
});

export const connector = new SupabaseConnector();

export function nowIso() {
  return new Date().toISOString();
}

// New record ids are generated on the phone so records can be created offline.
// uuid() is provided by PowerSync's SQLite extension.
export async function newId(): Promise<string> {
  const row = await powersync.get<{ id: string }>('SELECT uuid() AS id');
  return row.id;
}

import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { revokePartnerKey } from '../src/contexts/identity/index.js';

const group = process.argv[2];
if (!group || !/^[a-z0-9-]{3,32}$/.test(group)) {
  console.error('Usage: npm run key:revoke -- <group-slug>'); process.exit(1);
}
const db = openDb(config().dbPath);
try {
  const revoked = revokePartnerKey(db, group);
  if (!revoked) {
    console.error(`No active API key found for group: ${group}`);
    process.exit(1);
  }
  console.log(`Revoked active API key for group: ${group}`);
} finally { db.close(); }

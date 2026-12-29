import type { LocalStore, LocalStoreTransaction } from './localStore';
import { sameSyncId } from './syncIds';
import { NEVER_SERVED } from './syncInstants';

/**
 * Applies the merge of a site into another, decided on the server (RG-35): its local dives follow and
 * its row goes. A site the device was showing leaves a notice, so that the diver is told where it went
 * (screen 63 of the app); applied again, or on a site never received, it leaves none.
 */
export async function mergeSiteIn(
  tx: LocalStoreTransaction,
  id: string,
  intoId: string,
): Promise<void> {
  const site = await tx.read('sites', id);
  await tx.repointEvents(id, intoId);
  // The target of an earlier merge, gone in its turn: its notice leads where the dives now are.
  for (const earlier of await tx.listSiteMerges()) {
    if (sameSyncId(earlier.intoId, id)) await tx.putSiteMerge({ ...earlier, intoId });
  }
  if (site === null) return;
  // Never served: put back by a dive saved here after the merge, which may have been told already.
  if (site.updatedAt !== NEVER_SERVED) {
    await tx.putSiteMerge({ id: site.id, name: site.name, intoId });
  }
  await tx.delete('sites', id);
}

/** « J'ai compris »: the diver knows about the merge of the site `id`. */
export function dismissSiteMerge(store: LocalStore, id: string): Promise<void> {
  return store.transaction((tx) => tx.removeSiteMerge(id));
}

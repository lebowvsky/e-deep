import { LogGate } from '@/features/dives/components/LogGate';

import { SitesList } from './SitesList';

/** The « Sites » tab (screen 43), read from the local base. Its title is the native header's. */
export function SitesScreen() {
  return <LogGate>{(session) => <SitesList session={session} />}</LogGate>;
}

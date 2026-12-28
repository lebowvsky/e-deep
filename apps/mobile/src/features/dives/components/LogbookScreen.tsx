import { Logbook } from './Logbook';
import { LogGate } from './LogGate';

/** The « Carnet » tab (screens 10 to 15), read from the local base. Its title is the native header's. */
export function LogbookScreen() {
  return <LogGate>{(session, sync) => <Logbook session={session} sync={sync} />}</LogGate>;
}

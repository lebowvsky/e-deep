import { Alert, Linking } from 'react-native';

/** Without mockup: no browser to open the page with. */
export const NO_BROWSER = 'Impossible d’ouvrir le navigateur';

/** Opens a page of the web app in the browser; `whereToGo` is said when there is none. */
export function openWebPage(url: string, whereToGo: string): void {
  Linking.openURL(url).catch(() => Alert.alert(NO_BROWSER, whereToGo));
}

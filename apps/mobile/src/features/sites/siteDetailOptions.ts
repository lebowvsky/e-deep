import { Platform } from 'react-native';

/** Of the page of a site, in either tab: its name is in the page, no large title to fold. */
export const siteDetailOptions = {
  title: Platform.OS === 'android' ? 'Site' : '',
  headerLargeTitleEnabled: false,
} as const;

import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, useWindowDimensions, type ColorValue } from 'react-native';

import { theme } from '@/theme/theme';

// The system icons of each platform (D91): table of `apps/mobile/design/critique.md` § 3.4.
const SYMBOLS = {
  logbook: { ios: 'book.closed', android: 'menu_book' },
  syncDone: { ios: 'checkmark.icloud', android: 'cloud_done' },
  syncFailed: { ios: 'exclamationmark.icloud', android: 'sync_problem' },
  sync: { ios: 'arrow.triangle.2.circlepath', android: 'sync' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning' },
  info: { ios: 'info.circle', android: 'info' },
  search: { ios: 'magnifyingglass', android: 'search' },
  filters: { ios: 'line.3.horizontal.decrease', android: 'tune' },
  sort: { ios: 'arrow.up.arrow.down', android: 'swap_vert' },
  back: { ios: 'chevron.left', android: 'arrow_back' },
  previous: { ios: 'chevron.left', android: 'chevron_left' },
  open: { ios: 'chevron.right', android: 'chevron_right' },
  diver: { ios: 'person', android: 'person' },
  close: { ios: 'xmark', android: 'close' },
  check: { ios: 'checkmark', android: 'check' },
  waiting: { ios: 'clock', android: 'schedule' },
  menu: { ios: 'ellipsis', android: 'more_vert' },
  delete: { ios: 'trash', android: 'delete' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down' },
  add: { ios: 'plus', android: 'add' },
  remove: { ios: 'minus', android: 'remove' },
  showAll: { ios: 'arrow.up.left.and.arrow.down.right', android: 'fit_screen' },
  dives: { ios: 'water.waves', android: 'waves' },
  merged: { ios: 'arrow.triangle.merge', android: 'merge' },
  // Not in the table of the critique (`wifi-off` and `list` in the mockups).
  offline: { ios: 'wifi.slash', android: 'wifi_off' },
  list: { ios: 'list.bullet', android: 'list' },
  site: { ios: 'mappin', android: 'location_on' },
  noPosition: { ios: 'mappin.slash', android: 'location_off' },
  date: { ios: 'calendar', android: 'calendar_today' },
  link: { ios: 'link', android: 'link' },
  update: { ios: 'square.and.arrow.down', android: 'download' },
  server: { ios: 'globe', android: 'public' },
  device: { ios: 'iphone', android: 'smartphone' },
  error: { ios: 'exclamationmark.circle', android: 'error' },
  done: { ios: 'checkmark.circle', android: 'check_circle' },
  empty: { ios: 'circle', android: 'radio_button_unchecked' },
  partial: { ios: 'circle.lefthalf.filled', android: 'contrast' },
  buddies: { ios: 'person.2', android: 'group' },
  addDiver: { ios: 'person.badge.plus', android: 'person_add' },
  // Not in the table of the critique (`user-x` in the mockups).
  missingDiver: { ios: 'person.slash', android: 'person_off' },
  edit: { ios: 'pencil', android: 'edit' },
  allDevices: { ios: 'laptopcomputer.and.iphone', android: 'devices' },
  show: { ios: 'eye', android: 'visibility' },
  hide: { ios: 'eye.slash', android: 'visibility_off' },
  openOutside: { ios: 'arrow.up.right.square', android: 'open_in_new' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
} as const satisfies Record<string, Exclude<SymbolViewProps['name'], string>>;

export type IconName = keyof typeof SYMBOLS;

/** For the items that iOS draws itself (bar, menu). */
export const iosSymbolOf = (name: IconName) => SYMBOLS[name].ios;

interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorValue | undefined;
}

/**
 * A decorative icon: the text beside it says the same, so the screen readers skip it. It keeps its size
 * whatever the text size of the system, as iOS draws it. On Android `expo-symbols` draws it as text,
 * which the system enlarges, in a box that does not grow: it would be clipped.
 */
export function Icon({ name, size = theme.iconSize.md, color = theme.color.textMed }: IconProps) {
  const { fontScale } = useWindowDimensions();
  const fixedSize =
    Platform.OS === 'android'
      ? { size: size / fontScale, style: { width: size, height: size } }
      : { size };
  return (
    <SymbolView
      name={SYMBOLS[name]}
      {...fixedSize}
      tintColor={color}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

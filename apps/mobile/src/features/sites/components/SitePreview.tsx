import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  BackHandler,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { MeasureTile } from '@/features/dives/components/detail/DiveMeasures';
import { speakFrom } from '@/shared/lib/speakFrom';
import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { SheetCloseButton } from '@/shared/ui/Sheet';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { LocalSite } from '../localSites';
import { divesHere, siteMeasures, spokenPlace } from '../siteText';
import { SiteDiveRow } from './SiteDiveRow';

const LATEST_DIVES = 3;
/** A finger that moves less than this only presses. */
const SWIPE = theme.space[5];

interface SitePreviewProps {
  site: LocalSite;
  recordDepthM: number | null;
  /** Room at the bottom for the bar of the tabs, on iOS. */
  bottomInset: number;
  onLayout: (event: LayoutChangeEvent) => void;
  onClose: () => void;
  onOpenSite: (id: string) => void;
  onOpenDive: (id: string) => void;
}

/**
 * The preview of the selected site (screen 41), folded then unfolded. Drawn by the app: the sheet of the
 * system would take the map away from the diver.
 */
export function SitePreview({
  site,
  recordDepthM,
  bottomInset,
  onLayout,
  onClose,
  onOpenSite,
  onOpenDive,
}: SitePreviewProps) {
  const [isUnfolded, setIsUnfolded] = useState(false);
  const isLargeText = useIsLargeText();

  const title = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => speakFrom(title.current), [site.id]);

  const isFocused = useIsFocused();
  useEffect(() => {
    // Android: back closes the preview, not the app.
    if (!isFocused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [isFocused, onClose]);

  /** Of the finger when the gesture is taken: its `dy` starts again from zero there. */
  const [isUpward, setIsUpward] = useState(false);
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, { dx, dy }) => {
      const isSwipe = Math.abs(dy) > SWIPE && Math.abs(dy) > Math.abs(dx);
      if (isSwipe) setIsUpward(dy < 0);
      return isSwipe;
    },
    onPanResponderRelease: () => {
      if (isUpward) setIsUnfolded(true);
      else if (isUnfolded) setIsUnfolded(false);
      else onClose();
    },
  });

  const measures = siteMeasures(site, recordDepthM, true);
  const inset = { paddingBottom: bottomInset };
  return (
    <View style={[styles.sheet, isUnfolded && styles.unfolded, inset]} onLayout={onLayout}>
      <View {...swipe.panHandlers}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isUnfolded ? 'Replier l’aperçu' : 'Déplier l’aperçu'}
          accessibilityState={{ expanded: isUnfolded }}
          hitSlop={theme.space[3]}
          onPress={() => setIsUnfolded(!isUnfolded)}
          style={styles.handle}
        >
          <View style={styles.grabber} />
        </Pressable>
        <View style={styles.head}>
          <View style={styles.names}>
            <Text ref={title} style={styles.title} accessibilityRole="header">
              {site.name}
            </Text>
            {site.place === null ? null : (
              <Text style={styles.place} accessibilityLabel={spokenPlace(site.place)}>
                {site.place}
              </Text>
            )}
          </View>
          <SheetCloseButton spoken="Fermer l’aperçu" onPress={onClose} />
        </View>
      </View>
      {isUnfolded && measures !== null ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.details}>
          <View style={[styles.measures, !isLargeText && styles.row]}>
            <MeasureTile measure={measures.count} isHalf={!isLargeText} />
            <MeasureTile
              measure={measures.depth}
              isRecord={measures.isRecord}
              isHalf={!isLargeText}
            />
          </View>
          <View>
            <Text style={styles.latest} accessibilityRole="header">
              Dernières plongées ici
            </Text>
            {site.dives.slice(0, LATEST_DIVES).map((dive, index) => (
              <SiteDiveRow
                key={dive.id}
                dive={dive}
                isDeepest={dive.depthMaxM === recordDepthM}
                isFirst={index === 0}
                onOpen={onOpenDive}
              />
            ))}
          </View>
        </ScrollView>
      ) : (
        <View style={[styles.count, isUnfolded && styles.scroll]}>
          <Icon name="dives" size={theme.iconSize.xl} />
          <Text style={styles.countText}>{divesHere(site.diveCount)}</Text>
        </View>
      )}
      <View style={[styles.footer, isUnfolded && styles.separated]}>
        <Button variant="secondary" label="Voir la fiche" onPress={() => onOpenSite(site.id)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '100%',
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    backgroundColor: theme.color.surface2,
    boxShadow: theme.shadow.sheet,
  },
  unfolded: {
    height: theme.size.sheetPreviewExpanded,
  },
  handle: {
    alignItems: 'center',
    paddingVertical: theme.space[2],
  },
  grabber: {
    width: theme.sheetHandle,
    height: theme.space[1],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.lineField,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.space[3],
    paddingHorizontal: Platform.OS === 'android' ? theme.space[4] : theme.space[5],
  },
  names: {
    flex: 1,
  },
  title: {
    ...nativeTextVariant('title'),
    color: theme.color.textHigh,
  },
  place: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
  count: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    paddingTop: theme.space[3],
    paddingHorizontal: Platform.OS === 'android' ? theme.space[4] : theme.space[5],
  },
  countText: {
    ...nativeTextVariant('body'),
    flexShrink: 1,
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  scroll: {
    flex: 1,
  },
  details: {
    gap: theme.space[4],
    paddingVertical: theme.space[4],
    paddingHorizontal: Platform.OS === 'android' ? theme.space[4] : theme.space[5],
  },
  measures: {
    gap: theme.space[3],
  },
  row: {
    flexDirection: 'row',
  },
  latest: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
  footer: {
    paddingVertical: theme.space[3],
    paddingHorizontal: Platform.OS === 'android' ? theme.space[4] : theme.space[5],
  },
  separated: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
});

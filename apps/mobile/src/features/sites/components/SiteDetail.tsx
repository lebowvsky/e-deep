import { SITE_TYPE_LABELS } from '@e-deep/client/sites';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { DetailCard, detailStyles, FactRows } from '@/features/dives/components/detail/DetailCard';
import { MeasureTile } from '@/features/dives/components/detail/DiveMeasures';
import type { LogbookDive } from '@/features/dives/toLoggedDive';
import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { Icon } from '@/shared/ui/Icon';
import { Tag } from '@/shared/ui/Tag';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { LocalSite } from '../localSites';
import {
  NO_POSITION,
  positionText,
  siteDiveText,
  siteInfoFacts,
  siteMeasures,
  spokenPlace,
} from '../siteText';

interface SiteDetailProps {
  site: LocalSite;
  /** The deepest dive of the whole log: the only depth in the accent colour. */
  recordDepthM: number | null;
  onHeadLayout: (event: LayoutChangeEvent) => void;
  onOpenDive: (id: string) => void;
}

/** Everything about a site (screen 44): the app reads it, the web changes it. */
export function SiteDetail({ site, recordDepthM, onHeadLayout, onOpenDive }: SiteDetailProps) {
  const isLargeText = useIsLargeText();
  const measures = siteMeasures(site, recordDepthM);
  const facts = siteInfoFacts(site);
  const { dives, accessNotes } = site;
  return (
    <>
      <Head site={site} onLayout={onHeadLayout} />
      {measures === null ? null : (
        <View style={[styles.measures, !isLargeText && styles.row]}>
          <MeasureTile measure={measures.count} isHalf={!isLargeText} />
          <MeasureTile
            measure={measures.depth}
            isRecord={measures.isRecord}
            isHalf={!isLargeText}
          />
        </View>
      )}
      <DetailCard title="Position">
        <Position position={site.position} />
      </DetailCard>
      <DetailCard
        title={dives.length === 0 ? 'Tes plongées ici' : `Tes plongées ici · ${dives.length}`}
        spokenTitle={dives.length === 0 ? undefined : `Tes plongées ici, ${dives.length}`}
      >
        {dives.length === 0 ? (
          <Text style={styles.text}>Aucune plongée ici pour l’instant.</Text>
        ) : (
          <View>
            {dives.map((dive, index) => (
              <SiteDiveRow
                key={dive.id}
                dive={dive}
                isDeepest={dive.depthMaxM === recordDepthM}
                isFirst={index === 0}
                onOpen={onOpenDive}
              />
            ))}
          </View>
        )}
      </DetailCard>
      {facts.length === 0 ? null : (
        <DetailCard title="Infos du site">
          <FactRows facts={facts} />
        </DetailCard>
      )}
      {accessNotes === null || accessNotes === '' ? null : (
        <DetailCard title="Accès et conseils">
          <Text style={styles.text}>{accessNotes}</Text>
        </DetailCard>
      )}
      <Text style={styles.onTheWeb}>Pour modifier ce site, passe par le web.</Text>
    </>
  );
}

function Head({
  site: { name, place, type },
  onLayout,
}: {
  site: LocalSite;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View style={styles.head} onLayout={onLayout}>
      <Text style={styles.title} accessibilityRole="header">
        {name}
      </Text>
      {place === null ? null : (
        <Text style={styles.place} accessibilityLabel={spokenPlace(place)}>
          {place}
        </Text>
      )}
      {type === null ? null : (
        <View style={styles.tags}>
          <Tag label={SITE_TYPE_LABELS[type]} />
        </View>
      )}
    </View>
  );
}

function Position({ position }: Pick<LocalSite, 'position'>) {
  if (position === null) {
    return (
      <View style={styles.noPosition} accessible>
        <Icon name="noPosition" size={theme.iconSize.xl} />
        <View style={styles.noPositionTexts}>
          <Text style={styles.noPositionTitle}>{NO_POSITION}</Text>
          <Text style={styles.noPositionText}>
            Ajoute les coordonnées sur le web pour voir ce site sur la carte.
          </Text>
        </View>
      </View>
    );
  }
  const { text, spoken } = positionText(position);
  return (
    <View style={styles.position} accessible accessibilityLabel={spoken}>
      <Icon name="site" size={theme.iconSize.lg} />
      <Text style={styles.coordinates}>{text}</Text>
    </View>
  );
}

interface SiteDiveRowProps {
  dive: LogbookDive;
  isDeepest: boolean;
  isFirst: boolean;
  onOpen: (id: string) => void;
}

function SiteDiveRow({ dive, isDeepest, isFirst, onOpen }: SiteDiveRowProps) {
  const { day, number, depth, duration, spoken } = siteDiveText(dive);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      android_ripple={RIPPLE}
      onPress={() => onOpen(dive.id)}
      style={({ pressed }) => [
        styles.dive,
        !isFirst && detailStyles.separated,
        pressed && Platform.OS === 'ios' && styles.pressed,
      ]}
    >
      <View style={styles.diveTexts}>
        <Text style={styles.day}>{day}</Text>
        <Text style={styles.small}>{number}</Text>
      </View>
      <View style={styles.diveFigures}>
        <Text style={[styles.depth, isDeepest && styles.deepest]}>{depth}</Text>
        <Text style={styles.small}>{duration}</Text>
      </View>
      <Icon name="open" color={theme.color.textLow} />
    </Pressable>
  );
}

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  head: {
    gap: theme.space[1],
    paddingTop: theme.space[2],
  },
  title: {
    ...nativeTextVariant('screenTitle'),
    color: theme.color.textHigh,
  },
  place: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  tags: {
    flexDirection: 'row',
    paddingVertical: theme.space[1],
  },
  measures: {
    gap: theme.space[3],
  },
  row: {
    flexDirection: 'row',
  },
  text: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  position: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
  },
  coordinates: {
    ...nativeTextVariant('secondary'),
    flexShrink: 1,
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  noPosition: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    padding: theme.space[4],
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface0,
  },
  noPositionTexts: {
    flex: 1,
  },
  noPositionTitle: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  noPositionText: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
  dive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.hitTarget,
    paddingVertical: theme.space[2],
  },
  pressed: {
    opacity: theme.pressedOpacity,
  },
  diveTexts: {
    flex: 1,
  },
  diveFigures: {
    alignItems: 'flex-end',
  },
  day: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  depth: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  deepest: {
    color: theme.color.accent,
  },
  small: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
  onTheWeb: {
    ...nativeTextVariant('caption'),
    paddingHorizontal: theme.space[1],
    color: theme.color.textLow,
  },
});

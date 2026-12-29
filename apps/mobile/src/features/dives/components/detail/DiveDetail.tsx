import {
  gasMixSpoken,
  observationLabel,
  observationSpoken,
  type DiveLogInsights,
} from '@e-deep/client/dives';
import { ENTRY_TYPE_LABELS } from '@e-deep/client/model';
import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { Tag } from '@/shared/ui/Tag';
import { nativeTextVariant, theme } from '@/theme/theme';

import { conditionsFacts, dateLine, equipmentFacts, MISSING, siteFacts } from '../../detailText';
import type { LogbookDive } from '../../toLoggedDive';
import { DetailCard, FactRows } from './DetailCard';
import { DiveMeasures } from './DiveMeasures';
import { DivePager } from './DivePager';
import { DiveRunCard } from './DiveRunCard';
import { DiveTeamCard } from './DiveTeamCard';
import { UnsentBanner } from './UnsentBanner';

interface DiveDetailProps {
  dive: LogbookDive;
  /** What the rest of the log says of the dive. */
  insights: DiveLogInsights;
  /** Opens a neighbour. */
  onOpen: (id: string) => void;
  onHeadLayout: (event: LayoutChangeEvent) => void;
}

/** Every field of a dive (screens 20 and 21), and what is left to send of it (screen 23). */
export function DiveDetail({ dive, insights, onOpen, onHeadLayout }: DiveDetailProps) {
  return (
    <>
      <Head dive={dive} onLayout={onHeadLayout} />
      {dive.unsent !== null ? <UnsentBanner state={dive.unsent} /> : null}
      <DiveMeasures dive={dive} isRecord={insights.isPersonalBest} />
      <DiveRunCard dive={dive} />
      <DiveTeamCard team={dive.team} sharedDives={insights.sharedDives} />
      <DetailCard title="Équipement et gaz">
        <FactRows facts={equipmentFacts(dive)} />
      </DetailCard>
      <DetailCard title="Conditions">
        <FactRows facts={conditionsFacts(dive)} />
      </DetailCard>
      <NotesCard dive={dive} />
      <DetailCard title="Site">
        <View accessible>
          <Text style={styles.siteName}>{dive.site.name}</Text>
          {dive.site.place !== null ? (
            <Text style={styles.sitePlace}>{dive.site.place}</Text>
          ) : null}
        </View>
        <FactRows facts={siteFacts(insights.site)} />
      </DetailCard>
      <Text style={styles.sharing}>
        Site, date et palanquée sont partagés entre les plongeurs. Tes mesures, ton équipement et
        tes notes n’appartiennent qu’à toi.
      </Text>
      <DivePager previous={insights.previous} next={insights.next} onOpen={onOpen} />
    </>
  );
}

function Head({
  dive,
  onLayout,
}: {
  dive: LogbookDive;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { site, conditions, gasMix, stopsOk } = dive;
  const date = dateLine(dive);
  return (
    <View style={styles.head} onLayout={onLayout}>
      {Platform.OS === 'ios' ? (
        // The title says it; on Android it is the title of the bar.
        <Text style={styles.number} accessibilityElementsHidden>{`Plongée n° ${dive.number}`}</Text>
      ) : null}
      <Text style={styles.date} accessibilityLabel={date.spoken}>
        {date.text}
      </Text>
      <Text
        style={styles.title}
        accessibilityRole="header"
        accessibilityLabel={`Plongée ${dive.number}, ${site.name}`}
      >
        {site.name}
      </Text>
      {site.place !== null ? (
        <Text style={styles.place} accessibilityLabel={site.place.replaceAll(' · ', ', ')}>
          {site.place}
        </Text>
      ) : null}
      <View style={styles.tags}>
        {stopsOk ? (
          <Tag tone="success" label="Palier OK" spoken="Paliers respectés" />
        ) : (
          <Tag tone="warning" label="Paliers à vérifier" />
        )}
        <Tag label={gasMixSpoken(gasMix)} />
        {conditions.entryType !== null ? (
          <Tag label={ENTRY_TYPE_LABELS[conditions.entryType]} />
        ) : null}
      </View>
    </View>
  );
}

function NotesCard({ dive: { notes, observations } }: { dive: LogbookDive }) {
  const hasNotes = notes !== null && notes !== '';
  return (
    <DetailCard title="Notes et observations">
      {hasNotes ? <Text style={styles.notes}>{notes}</Text> : null}
      {observations.length > 0 ? (
        <View style={styles.tags}>
          {observations.map((observation) => (
            <Tag
              key={observation.label}
              onCard
              label={observationLabel(observation)}
              spoken={observationSpoken(observation)}
            />
          ))}
        </View>
      ) : null}
      {!hasNotes && observations.length === 0 ? (
        <Text style={styles.nothing} accessibilityLabel="Rien de renseigné">
          {MISSING}
        </Text>
      ) : null}
    </DetailCard>
  );
}

const styles = StyleSheet.create({
  head: {
    gap: theme.space[1],
    paddingTop: theme.space[2],
  },
  number: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  date: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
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
    flexWrap: 'wrap',
    gap: theme.space[2],
    paddingVertical: theme.space[1],
  },
  notes: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  nothing: {
    ...nativeTextVariant('body'),
    color: theme.color.textLow,
  },
  siteName: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  sitePlace: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  sharing: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    paddingHorizontal: theme.space[1],
  },
});

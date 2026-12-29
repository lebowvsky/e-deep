import type { DiveFormSection } from '@e-deep/client/dive-form';
import {
  gasMixSpoken,
  observationLabel,
  observationSpoken,
  type DiveLogInsights,
} from '@e-deep/client/dives';
import { ENTRY_TYPE_LABELS } from '@e-deep/client/model';
import type { ComponentRef, Ref } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { MiniMap } from '@/shared/ui/map/MiniMap';
import { Tag } from '@/shared/ui/Tag';
import { nativeTextVariant, theme } from '@/theme/theme';

import {
  COMPLETIONS,
  conditionsFacts,
  dateLine,
  equipmentFacts,
  incompleteSections,
  MISSING,
  siteFacts,
  type CompletedSection,
} from '../../detailText';
import type { LogbookDive } from '../../toLoggedDive';
import { canEdit } from '../../unsentText';
import { DetailCard, detailStyles, FactRows, type Completion } from './DetailCard';
import { DiveMeasures } from './DiveMeasures';
import { DivePager } from './DivePager';
import { DiveRunCard } from './DiveRunCard';
import { DiveTeamCard } from './DiveTeamCard';
import { UnsentBanner } from './UnsentBanner';

interface DiveDetailProps {
  /** Where the screen readers go when what they were on leaves. */
  titleRef: Ref<ComponentRef<typeof View>>;
  dive: LogbookDive;
  /** What the rest of the log says of the dive. */
  insights: DiveLogInsights;
  /** Opens a neighbour. */
  onOpen: (id: string) => void;
  /** Opens the page of its site. */
  onOpenSite: () => void;
  onHeadLayout: (event: LayoutChangeEvent) => void;
  /** Opens the form, on `section` if any. */
  onEdit: (section?: DiveFormSection) => void;
  /** Gives up the version the server refused. */
  onAbandon: () => void;
  /** Compares the two versions of a dive changed elsewhere. */
  onChoose: () => void;
}

/** Every field of a dive (screens 20 and 21), and what is left to send of it (screen 23). */
export function DiveDetail({
  titleRef,
  dive,
  insights,
  onOpen,
  onOpenSite,
  onHeadLayout,
  onEdit,
  onAbandon,
  onChoose,
}: DiveDetailProps) {
  const incomplete = canEdit(dive) ? incompleteSections(dive) : [];
  const completionOf = (section: CompletedSection): Completion | undefined =>
    incomplete.includes(section)
      ? { spoken: COMPLETIONS[section], onPress: () => onEdit(section) }
      : undefined;
  return (
    <>
      <Head titleRef={titleRef} dive={dive} onOpenSite={onOpenSite} onLayout={onHeadLayout} />
      <UnsentBanner dive={dive} onFix={() => onEdit()} onAbandon={onAbandon} onChoose={onChoose} />
      <DiveMeasures dive={dive} isRecord={insights.isPersonalBest} />
      <DiveRunCard dive={dive} completion={completionOf('run')} />
      <DiveTeamCard team={dive.team} sharedDives={insights.sharedDives} />
      <DetailCard title="Équipement et gaz" completion={completionOf('equipment')}>
        <FactRows facts={equipmentFacts(dive)} />
      </DetailCard>
      <DetailCard title="Conditions" completion={completionOf('conditions')}>
        <FactRows facts={conditionsFacts(dive)} />
      </DetailCard>
      <NotesCard dive={dive} completion={completionOf('notes')} />
      <DetailCard title="Site">
        {dive.site.position === null ? null : <MiniMap position={dive.site.position} />}
        <SiteRow dive={dive} onOpen={onOpenSite} />
        <View style={detailStyles.separated}>
          <FactRows facts={siteFacts(insights.site)} />
        </View>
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
  titleRef,
  dive,
  onOpenSite,
  onLayout,
}: {
  titleRef: Ref<ComponentRef<typeof View>>;
  dive: LogbookDive;
  onOpenSite: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { site, conditions, gasMix, stopsOk } = dive;
  const date = dateLine(dive);
  const spokenTitle = `Plongée ${dive.number}, ${site.name}`;
  return (
    <View style={styles.head} onLayout={onLayout}>
      {Platform.OS === 'ios' ? (
        // The title says it; on Android it is the title of the bar.
        <Text style={styles.number} accessibilityElementsHidden>{`Plongée n° ${dive.number}`}</Text>
      ) : null}
      <Text style={styles.date} accessibilityLabel={date.spoken}>
        {date.text}
      </Text>
      {dive.isSiteKnown ? (
        <Pressable
          ref={titleRef}
          accessibilityRole="header"
          accessibilityLabel={spokenTitle}
          accessibilityHint="Ouvre la fiche du site"
          onPress={onOpenSite}
          style={styles.siteLink}
        >
          <Text style={[styles.title, styles.linkedTitle]}>{site.name}</Text>
          <Icon name="open" size={theme.iconSize.xl} color={theme.color.textLow} />
        </Pressable>
      ) : (
        <Text
          ref={titleRef}
          style={styles.title}
          accessibilityRole="header"
          accessibilityLabel={spokenTitle}
        >
          {site.name}
        </Text>
      )}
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

/** The site, and the way to its page. */
function SiteRow({
  dive: { site, isSiteKnown },
  onOpen,
}: {
  dive: LogbookDive;
  onOpen: () => void;
}) {
  const texts = (
    <View style={styles.siteTexts}>
      <Text style={styles.siteName}>{site.name}</Text>
      {site.place !== null ? <Text style={styles.sitePlace}>{site.place}</Text> : null}
    </View>
  );
  const spoken =
    site.place === null ? site.name : `${site.name}, ${site.place.replaceAll(' · ', ', ')}`;
  if (!isSiteKnown) {
    return (
      <View accessible accessibilityLabel={spoken}>
        {texts}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={spoken}
      accessibilityHint="Ouvre la fiche du site"
      onPress={onOpen}
      style={styles.siteRow}
    >
      {texts}
      <Icon name="open" size={theme.iconSize.lg} color={theme.color.textLow} />
    </Pressable>
  );
}

function NotesCard({
  dive: { notes, observations },
  completion,
}: {
  dive: LogbookDive;
  completion: Completion | undefined;
}) {
  const hasNotes = notes !== null && notes !== '';
  return (
    <DetailCard title="Notes et observations" completion={completion}>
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
  siteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[1],
    minHeight: theme.hitTarget,
  },
  linkedTitle: {
    flexShrink: 1,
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
  siteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.hitTarget,
  },
  siteTexts: {
    flex: 1,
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

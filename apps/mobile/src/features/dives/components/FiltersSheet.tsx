import {
  DEPTH_SCALE_MAX,
  depthRangeLabel,
  GAS_FAMILIES,
  GAS_FAMILY_LABELS,
  periodOptions,
  SORT_OPTIONS,
  withoutFilters,
  type DivesFacets,
  type DivesQuery,
} from '@e-deep/client/dives';
import { formatDiveCount, formatFullName } from '@e-deep/client/format';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/shared/ui/AvatarGroup';
import { Button } from '@/shared/ui/Button';
import { Chip, ChipGroup } from '@/shared/ui/Chip';
import { Icon } from '@/shared/ui/Icon';
import { RangeSlider } from '@/shared/ui/RangeSlider';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useCountAnnouncement } from '../hooks/useCountAnnouncement';

export type SheetSection = 'period' | 'regions' | 'depth' | 'gases' | 'with' | 'sort';

interface FiltersSheetProps {
  /** The applied query: the draft starts from it. */
  query: DivesQuery;
  facets: DivesFacets;
  /** Size of the selection that a draft gives. */
  countOf: (query: DivesQuery) => number;
  /** Section to bring into view on opening. */
  initialSection?: SheetSection | undefined;
  onApply: (query: DivesQuery) => void;
  onClose: () => void;
}

/** Members shown before « + N autres ». */
const VISIBLE_MEMBERS = 3;
/** Fine enough to choose, wide enough for a finger. */
const DEPTH_STEP_M = 5;
const DEPTH_LABELS = ['Profondeur max, minimum', 'Profondeur max, maximum'] as const;

const toggle = <T,>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];

/** « 2 choisies » */
const chosen = (count: number, feminine: boolean): string | null =>
  count === 0 ? null : `${count} choisi${feminine ? 'e' : ''}${count > 1 ? 's' : ''}`;

/**
 * « Filtres et tri » (screen 12). The changes stay in a draft until « Afficher N plongées »; closing
 * the sheet drops them. Mount it to open it.
 */
export function FiltersSheet({
  query,
  facets,
  countOf,
  initialSection,
  onApply,
  onClose,
}: FiltersSheetProps) {
  const [draft, setDraft] = useState(query);
  const [now] = useState(() => new Date());
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const total = formatDiveCount(countOf(draft));
  useCountAnnouncement(draft, total);

  const change = (patch: Partial<DivesQuery>) => setDraft((current) => ({ ...current, ...patch }));
  function onSection(section: SheetSection, { nativeEvent }: LayoutChangeEvent): void {
    if (section !== initialSection) return;
    scroller.current?.scrollTo({ y: nativeEvent.layout.y, animated: false });
  }

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'overFullScreen'}
      transparent={Platform.OS === 'android'}
      statusBarTranslucent
      navigationBarTranslucent
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      {/* The sheet is another window: it has its own safe areas. */}
      <SafeAreaProvider>
        <SafeAreaView style={styles.backdrop} edges={BACKDROP_EDGES}>
          <View style={styles.sheet}>
            {Platform.OS === 'ios' ? <View style={styles.grabber} /> : null}
            <View style={styles.header}>
              <Text style={styles.title} accessibilityRole="header">
                Filtres et tri
              </Text>
              <Pressable
                accessibilityRole="button"
                style={styles.reset}
                // The search has its own bar: it is not of this sheet.
                onPress={() => setDraft({ ...withoutFilters(draft), q: draft.q })}
              >
                <Text style={styles.resetLabel}>Réinitialiser</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer"
                style={styles.close}
                onPress={onClose}
              >
                <Icon name="close" size={theme.iconSize.xl} color={theme.color.textHigh} />
              </Pressable>
            </View>

            <ScrollView ref={scroller} style={styles.body} contentContainerStyle={styles.sections}>
              <Section title="Période" onLayout={(event) => onSection('period', event)}>
                <SegmentedControl
                  options={periodOptions(now)}
                  value={draft.period}
                  onChange={(period) => change({ period })}
                />
              </Section>
              {facets.regions.length > 0 ? (
                <Section
                  title="Région"
                  aside={chosen(draft.regions.length, true)}
                  onLayout={(event) => onSection('regions', event)}
                >
                  <ChipGroup>
                    {facets.regions.map(({ key, name, count }) => (
                      <Chip
                        key={key}
                        onSheet
                        label={`${name} · ${count}`}
                        spoken={`${name}, ${formatDiveCount(count)}`}
                        selected={draft.regions.includes(key)}
                        onPress={() => change({ regions: toggle(draft.regions, key) })}
                      />
                    ))}
                  </ChipGroup>
                </Section>
              ) : null}
              <Section
                title="Profondeur max"
                aside={depthRangeLabel(draft.depthMin, draft.depthMax)}
                onLayout={(event) => onSection('depth', event)}
              >
                <RangeSlider
                  min={0}
                  max={DEPTH_SCALE_MAX}
                  step={DEPTH_STEP_M}
                  value={[draft.depthMin ?? 0, draft.depthMax ?? DEPTH_SCALE_MAX]}
                  // An end of the scale is no bound: a dive deeper than the scale stays in.
                  onChange={([low, high]) =>
                    change({
                      depthMin: low > 0 ? low : null,
                      depthMax: high < DEPTH_SCALE_MAX ? high : null,
                    })
                  }
                  labels={DEPTH_LABELS}
                  spokenValue={(depth) => `${depth} mètres`}
                />
                <View
                  style={styles.scale}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <Text style={styles.scaleLabel}>0 m</Text>
                  <Text style={styles.scaleLabel}>{`${DEPTH_SCALE_MAX} m`}</Text>
                </View>
              </Section>
              <Section title="Gaz" onLayout={(event) => onSection('gases', event)}>
                <ChipGroup>
                  {GAS_FAMILIES.map((gas) => (
                    <Chip
                      key={gas}
                      onSheet
                      label={GAS_FAMILY_LABELS[gas]}
                      selected={draft.gases.includes(gas)}
                      onPress={() => change({ gases: toggle(draft.gases, gas) })}
                    />
                  ))}
                </ChipGroup>
              </Section>
              {facets.members.length > 0 ? (
                <Section
                  title="Plongé avec"
                  aside={chosen(draft.with.length, false)}
                  onLayout={(event) => onSection('with', event)}
                >
                  <Members
                    members={facets.members}
                    selected={draft.with}
                    onToggle={(id) => change({ with: toggle(draft.with, id) })}
                  />
                </Section>
              ) : null}
              <Section title="Trier par" onLayout={(event) => onSection('sort', event)}>
                <ChipGroup>
                  {SORT_OPTIONS.map(({ value, label }) => (
                    <Chip
                      key={value}
                      onSheet
                      label={label}
                      selected={draft.sort === value}
                      onPress={() => change({ sort: value })}
                    />
                  ))}
                </ChipGroup>
              </Section>
            </ScrollView>

            <SafeAreaView style={styles.footer} edges={FOOTER_EDGES}>
              <Button label={`Afficher ${total}`} onPress={() => onApply(draft)} />
            </SafeAreaView>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

interface SectionProps {
  title: string;
  /** The current value, on the right of the title. */
  aside?: string | null;
  onLayout: (event: LayoutChangeEvent) => void;
  children: ReactNode;
}

function Section({ title, aside = null, onLayout, children }: SectionProps) {
  return (
    <View onLayout={onLayout}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {aside !== null ? <Text style={styles.aside}>{aside}</Text> : null}
      </View>
      {children}
    </View>
  );
}

interface MembersProps {
  members: DivesFacets['members'];
  selected: readonly string[];
  onToggle: (id: string) => void;
}

function Members({ members, selected, onToggle }: MembersProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  // A chosen member stays visible, even beyond the first ones.
  const visible = isExpanded
    ? members
    : members.filter(
        ({ member }, index) => index < VISIBLE_MEMBERS || selected.includes(member.id),
      );
  const hidden = members.length - visible.length;
  return (
    <ChipGroup>
      {visible.map(({ member, count }) => (
        <Chip
          key={member.id}
          onSheet
          label={`${member.firstName} · ${count}`}
          spoken={`${formatFullName(member.firstName, member.lastName)}, ${formatDiveCount(count)}`}
          leading={selected.includes(member.id) ? undefined : <Avatar member={member} />}
          selected={selected.includes(member.id)}
          onPress={() => onToggle(member.id)}
        />
      ))}
      {hidden > 0 ? (
        <Chip
          onSheet
          label={`+ ${hidden} ${hidden > 1 ? 'autres' : 'autre'}`}
          spoken={`Voir ${hidden} ${hidden > 1 ? 'autres plongeurs' : 'autre plongeur'}`}
          onPress={() => setIsExpanded(true)}
        />
      ) : null}
    </ChipGroup>
  );
}

// iOS places its page sheet itself; on Android the sheet leaves the status bar visible.
const BACKDROP_EDGES = Platform.OS === 'android' ? (['top'] as const) : ([] as const);
const FOOTER_EDGES = ['bottom'] as const;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Platform.OS === 'android' ? theme.color.scrim : theme.color.surface2,
  },
  sheet: {
    flex: 1,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    backgroundColor: theme.color.surface2,
  },
  grabber: {
    alignSelf: 'center',
    width: theme.sheetHandle,
    height: theme.space[1],
    marginTop: theme.space[2],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.lineField,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.space[4],
    paddingTop: theme.space[2],
    paddingHorizontal: theme.space[5],
  },
  title: {
    ...nativeTextVariant('title'),
    flexGrow: 1,
    color: theme.color.textHigh,
  },
  reset: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
  },
  resetLabel: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
  },
  close: {
    minWidth: theme.size.iconButton,
    minHeight: theme.size.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: Platform.OS === 'ios' ? theme.color.surface3 : undefined,
  },
  body: {
    flex: 1,
  },
  sections: {
    gap: theme.space[3],
    paddingVertical: theme.space[2],
    paddingHorizontal: theme.space[5],
  },
  sectionHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: theme.space[3],
    paddingBottom: theme.space[1],
  },
  sectionTitle: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  aside: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  scale: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  scaleLabel: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    paddingTop: theme.space[3],
    paddingHorizontal: theme.space[5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
});

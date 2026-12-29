import {
  diveNumberFor,
  FIELD_LABELS,
  newDiveValues,
  SECTION_TITLES,
  toDayValue,
  validateField,
  type DiveFormField,
  type DiveFormTarget,
  type ValidationContext,
} from '@e-deep/client/dive-form';
import { normalizeNumberInput, placeLabel } from '@e-deep/client/format';
import { usePreventRemove, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import type { Sync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { NEW_DIVE_DRAFT } from '@/shared/lib/localStore/formDrafts';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useDiveNotice } from '../../DiveNotice';
import type { LogbookDive } from '../../toLoggedDive';
import { createFieldNodes, speakFrom } from '../fieldNodes';
import { announcedField, spokenDay, spokenValue, writtenDay } from '../formText';
import { fromPickerDate, toPickerDate, type MomentField } from '../pickedMoment';
import { saveNewDive } from '../saveNewDive';
import type { SiteChoices } from '../siteChoices';
import { useDiveForm } from '../useDiveForm';
import { ErrorSummary } from './ErrorSummary';
import { ButtonField, InputField } from './Field';
import { FormHeader } from './FormHeader';
import { KeyboardBar } from './KeyboardBar';
import { MomentPicker } from './MomentPicker';
import { SaveBar } from './SaveBar';
import { SitePicker } from './SitePicker';

interface DiveFormProps {
  session: SignedInSession;
  sync: Sync;
  /** The log, latest first. */
  log: readonly LogbookDive[];
  siteChoices: SiteChoices;
}

/** The fields shown, in their order: the first section; the others come with M2, lot 4. */
type ShownField = 'site' | MomentField | NumberField;
type NumberField = 'durationMin' | 'maxDepthM';

const NEW_DIVE: DiveFormTarget = { kind: 'create' };
/** From this text size on, two fields no longer fit side by side. */
const ONE_COLUMN_FONT_SCALE = 1.5;
const NUMBER_FORMATS = {
  durationMin: { decimal: false, signed: false },
  maxDepthM: { decimal: true, signed: false },
} as const;
const NEW_SITE_HINT = 'Nouveau site : il sera créé à l’enregistrement.';

const isNumberField = (field: DiveFormField): field is NumberField =>
  field === 'durationMin' || field === 'maxDepthM';
const isShown = (field: DiveFormField): field is ShownField =>
  isNumberField(field) || ['site', 'date', 'entryTime', 'exitTime'].includes(field);

/** « Nouvelle plongée » (screens 30 to 38). */
export function DiveForm({ session, sync, log, siteChoices }: DiveFormProps) {
  const router = useRouter();
  const { setNotice } = useDiveNotice();
  const today = toDayValue(new Date());
  const diverLevel = session.me.diver.level?.code ?? null;
  const context = useMemo<ValidationContext>(() => ({ today, diverLevel }), [today, diverLevel]);
  const [initialValues] = useState(() => newDiveValues({ today }));
  const { state, isDirty, change, blur, submit, abandon } = useDiveForm({
    initialValues,
    target: NEW_DIVE,
    context,
    save: (input) => saveNewDive(session, input),
    drafts: session.drafts,
    draftKey: NEW_DIVE_DRAFT,
  });
  const { values, errors, warnings, ids } = state;
  const number = diveNumberFor(log, values, NEW_DIVE, ids.eventId);

  // ── Leaving ───────────────────────────────────────────────────────────────────────────────
  const [isLeaving, setIsLeaving] = useState(false);
  const allowLeaving = usePreventRemove(isDirty && !isLeaving, ({ repeat }) => {
    Alert.alert(
      'Quitter sans enregistrer ?',
      'Ta saisie et son brouillon seront supprimés.',
      [
        { text: 'Rester', style: 'cancel' },
        {
          text: 'Quitter',
          style: 'destructive',
          onPress: () => {
            abandon();
            setIsLeaving(true);
            repeat();
          },
        },
      ],
      { cancelable: true },
    );
  });

  // ── Moving between the fields ─────────────────────────────────────────────────────────────
  const [nodes] = useState(() => createFieldNodes<ShownField>());
  const { attachScroller, attachContent, frameOf, buttonOf, inputOf } = nodes;

  const [typing, setTyping] = useState<NumberField | null>(null);
  const [picking, setPicking] = useState<MomentField | null>(null);
  const [isPickingSite, setIsPickingSite] = useState(false);
  /** What an open picker may change besides its own field. */
  const pickerOpened = useRef<{ field: MomentField; duration: string } | null>(null);

  // The field being filled stays in sight once the keyboard or the panel has taken its place.
  const onViewportChange = () => {
    const field = typing ?? picking;
    if (field !== null) nodes.reveal(field);
  };
  // Again once the keyboard is there: iOS scrolls by itself meanwhile, to the text only.
  const onKeyboardShown = useEffectEvent(onViewportChange);
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', () => onKeyboardShown());
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    // The back gesture of Android closes the keyboard and leaves the field focused: left for good, it
    // is checked, and « Enregistrer » comes back.
    if (Platform.OS !== 'android') return;
    const subscription = Keyboard.addListener('keyboardDidHide', () => Keyboard.dismiss());
    return () => subscription.remove();
  }, []);

  const openPicker = (field: MomentField) => {
    Keyboard.dismiss();
    if (picking !== null) blur(picking);
    pickerOpened.current = { field, duration: values.durationMin };
    setPicking(field);
  };
  const closePicker = (picked?: Date) => {
    if (picking === null) return;
    if (picked !== undefined) change(picking, fromPickerDate(picking, picked));
    blur(picking);
    setPicking(null);
  };
  const announceIssue = (field: DiveFormField, value: string) => {
    const issue = validateField(field, values, context);
    if (issue === null) return;
    AccessibilityInfo.announceForAccessibilityWithOptions(
      announcedField(field, value, { [issue.level]: issue.message }),
      { queue: true },
    );
  };
  const onPickerClosed = useEffectEvent(() => {
    const opened = pickerOpened.current;
    pickerOpened.current = null;
    if (opened === null) return;
    // Its name says its value, and its error if any.
    nodes.focus(opened.field);
    if (values.durationMin !== opened.duration) {
      AccessibilityInfo.announceForAccessibilityWithOptions(
        announcedField('durationMin', values.durationMin, {}),
        { queue: true },
      );
    }
  });
  useEffect(() => {
    if (picking === null) onPickerClosed();
  }, [picking]);

  const openField = (field: DiveFormField) => {
    if (!isShown(field)) return;
    nodes.reveal(field);
    nodes.focus(field);
  };

  // ── Saving ────────────────────────────────────────────────────────────────────────────────
  const summaryTitle = useRef<ComponentRef<typeof Text>>(null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals === 0) return;
    nodes.scrollToTop();
    speakFrom(summaryTitle.current);
  }, [refusals, nodes]);

  const save = async () => {
    Keyboard.dismiss();
    closePicker();
    const outcome = await submit();
    if (outcome.status === 'invalid') setRefusals((count) => count + 1);
    if (outcome.status === 'failed' && !(outcome.error instanceof ConnectionClosingError)) {
      Alert.alert('L’enregistrement n’a pas abouti', 'Ta saisie est toujours là. Réessaie.');
    }
    if (outcome.status !== 'saved') return;
    // Read again first: the detail would not find the dive.
    await sync.sendLocalWrite();
    setNotice({ kind: 'saved', number });
    allowLeaving();
    router.dismissTo({ pathname: '/dives/[id]', params: { id: outcome.id } });
  };

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  const headerHeight = useHeaderHeight();
  const { fontScale } = useWindowDimensions();
  const isOneColumn = fontScale >= ONE_COLUMN_FONT_SCALE;
  const pairStyle = isOneColumn ? styles.stacked : styles.pair;
  const halfStyle = isOneColumn ? null : styles.half;
  const { submit: saving, draft } = state;
  const issuesOf = (field: DiveFormField) => ({ error: errors[field], warning: warnings[field] });

  const numberField = (field: NumberField) => ({
    ref: inputOf(field),
    label: FIELD_LABELS[field],
    // The duration comes by itself: no star, though the dive has none without it.
    required: field === 'maxDepthM',
    ...issuesOf(field),
    value: values[field],
    onChangeText: (text: string) =>
      change(field, normalizeNumberInput(text, NUMBER_FORMATS[field])),
    isActive: typing === field,
    onFocus: () => {
      closePicker();
      setTyping(field);
    },
    onBlur: () => {
      setTyping((current) => (current === field ? null : current));
      blur(field);
      announceIssue(field, values[field]);
    },
  });
  const timeField = (field: 'entryTime' | 'exitTime') => (
    <View ref={frameOf(field)} collapsable={false} style={halfStyle}>
      <ButtonField
        ref={buttonOf(field)}
        label={FIELD_LABELS[field]}
        required
        {...issuesOf(field)}
        value={values[field] === '' ? null : values[field]}
        spokenValue={spokenValue(field, values[field]) ?? 'à remplir'}
        placeholder="hh:mm"
        trailing="waiting"
        isActive={picking === field}
        onPress={() => openPicker(field)}
      />
    </View>
  );

  const { site } = values;
  const chosen = siteChoices.sites.find(({ id }) => id === site.id);
  const place =
    chosen?.place ?? (site.details ? placeLabel(site.details.locality, site.details.region) : null);
  const siteHint = site.name === '' ? undefined : (place ?? (chosen ? undefined : NEW_SITE_HINT));

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={styles.screen}
    >
      <FormHeader title="Nouvelle plongée" number={number} onSave={() => void save()} />
      <ScrollView
        ref={attachScroller}
        testID="dive-form"
        style={styles.screen}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={SCROLL_THROTTLE_MS}
        onScroll={({ nativeEvent }) => {
          nodes.onScroll(nativeEvent.contentOffset.y);
        }}
        onLayout={({ nativeEvent }) => {
          nodes.onResize(nativeEvent.layout.height);
          onViewportChange();
        }}
      >
        <View ref={attachContent} collapsable={false} style={styles.content}>
          {saving.status === 'invalid' ? (
            <ErrorSummary titleRef={summaryTitle} fields={saving.fields} onOpen={openField} />
          ) : null}
          {/* Nothing to fill before the draft is read: it would be lost, or lose what is typed. */}
          {draft.status === 'checking' ? null : (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle} accessibilityRole="header">
                  {SECTION_TITLES.essential}
                </Text>
                <Text
                  style={styles.legend}
                  accessibilityLabel="Les champs marqués d’une étoile sont obligatoires"
                >
                  * obligatoire
                </Text>
              </View>

              <View ref={frameOf('site')} collapsable={false}>
                <ButtonField
                  ref={buttonOf('site')}
                  label={FIELD_LABELS.site}
                  required
                  {...issuesOf('site')}
                  hint={siteHint}
                  value={site.name === '' ? null : site.name}
                  spokenValue={site.name === '' ? 'aucun choix' : site.name}
                  placeholder="Choisir un site"
                  leading="site"
                  trailing="open"
                  onPress={() => {
                    Keyboard.dismiss();
                    closePicker();
                    setIsPickingSite(true);
                  }}
                />
              </View>

              <View ref={frameOf('date')} collapsable={false} style={styles.date}>
                <ButtonField
                  ref={buttonOf('date')}
                  label={FIELD_LABELS.date}
                  required
                  {...issuesOf('date')}
                  value={values.date === '' ? null : writtenDay(values.date)}
                  spokenValue={values.date === '' ? 'à remplir' : spokenDay(values.date)}
                  placeholder="jj/mm/aaaa"
                  trailing="date"
                  isActive={picking === 'date'}
                  onPress={() => openPicker('date')}
                />
                <Text
                  style={styles.number}
                  accessibilityLabel={`Numéro ${number}, calculé selon la date`}
                >
                  {`n° ${number} · calculé selon la date`}
                </Text>
              </View>

              <View style={pairStyle}>
                {timeField('entryTime')}
                {timeField('exitTime')}
              </View>

              <View style={pairStyle}>
                <View ref={frameOf('durationMin')} collapsable={false} style={halfStyle}>
                  <InputField
                    {...numberField('durationMin')}
                    hint="Calculée depuis les heures, modifiable"
                    leading="link"
                    unit={MINUTES}
                    keyboardType="number-pad"
                  />
                </View>
                <View ref={frameOf('maxDepthM')} collapsable={false} style={halfStyle}>
                  <InputField
                    {...numberField('maxDepthM')}
                    unit={METRES}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {typing !== null ? (
        <KeyboardBar
          onPrevious={typing === 'maxDepthM' ? () => nodes.focus('durationMin') : undefined}
          onNext={typing === 'durationMin' ? () => nodes.focus('maxDepthM') : undefined}
          onDone={() => Keyboard.dismiss()}
        />
      ) : null}
      {picking !== null ? (
        <MomentPicker
          key={picking}
          field={picking}
          initial={toPickerDate(picking, values)}
          onChange={(picked) => change(picking, fromPickerDate(picking, picked))}
          onClose={closePicker}
        />
      ) : null}
      {typing === null && picking === null ? (
        <SaveBar
          busy={saving.status === 'submitting' || saving.status === 'saved'}
          draftSavedAt={draft.status === 'ready' ? draft.savedAt : null}
          onSave={() => void save()}
        />
      ) : null}
      {isPickingSite ? (
        <SitePicker
          choices={siteChoices}
          onChoose={(picked) => {
            change('site', picked);
            blur('site');
            setIsPickingSite(false);
            nodes.focus('site');
          }}
          onClose={() => {
            setIsPickingSite(false);
            nodes.focus('site');
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const SCROLL_THROTTLE_MS = 32;
const MINUTES = { short: 'min', spoken: 'en minutes' };
const METRES = { short: 'm', spoken: 'en mètres' };

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    gap: theme.space[3],
    padding: theme.space[4],
  },
  card: {
    gap: theme.space[5],
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  cardHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: theme.space[3],
  },
  cardTitle: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  legend: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
  },
  date: {
    gap: theme.space[2],
  },
  number: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
  pair: {
    flexDirection: 'row',
    gap: theme.space[3],
  },
  stacked: {
    gap: theme.space[5],
  },
  half: {
    flex: 1,
  },
});

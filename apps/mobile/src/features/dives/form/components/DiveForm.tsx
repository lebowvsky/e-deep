import {
  DIVE_FORM_FIELDS,
  DIVE_FORM_SECTIONS,
  diveNumberFor,
  FIELD_SECTIONS,
  proposeSurfaceIntervalFor,
  sectionStatus,
  teamCount,
  toDayValue,
  validateField,
  type DiveFormField,
  type DiveFormSection,
  type ValidationContext,
} from '@e-deep/client/dive-form';
import { teamSizeLabel } from '@e-deep/client/dives';
import { isSameText } from '@e-deep/client/format';
import { usePreventRemove, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  AccessibilityInfo,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import type { Sync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import { speakFrom } from '@/shared/lib/speakFrom';
import { theme } from '@/theme/theme';

import { readLog } from '../../hooks/useLogbook';
import { useDiveNotice } from '../../DiveNotice';
import type { LogbookDive } from '../../toLoggedDive';
import { createFieldNodes } from '../fieldNodes';
import type { FormFields } from '../formFields';
import { LOG_ROUTES, type LogTab } from '../../logRoutes';
import { editedDiveSubject, type FormSubject } from '../formSubject';
import { announcedField, type SectionState } from '../formText';
import {
  NUMBER_FIELDS,
  isNumberField,
  switchSign,
  TYPED_FIELDS,
  type TypedField,
} from '../numberFields';
import { fromPickerDate, toPickerDate, type MomentField } from '../pickedMoment';
import { saveDive } from '../saveDive';
import type { SiteChoices } from '../siteChoices';
import { teamChoicesOf } from '../teamChoices';
import { useDiveForm } from '../useDiveForm';
import { ErrorSummary } from './ErrorSummary';
import { FormHeader } from './FormHeader';
import { FormSection } from './FormSection';
import { KeyboardBar } from './KeyboardBar';
import { MomentPicker } from './MomentPicker';
import { SaveBar } from './SaveBar';
import { ConditionsSection } from './sections/ConditionsSection';
import { EquipmentSection } from './sections/EquipmentSection';
import { EssentialSection } from './sections/EssentialSection';
import { NotesSection } from './sections/NotesSection';
import { RunSection } from './sections/RunSection';
import { TeamSection } from './sections/TeamSection';
import { SitePicker } from './SitePicker';
import { TeamPicker } from './TeamPicker';

export interface DiveFormProps {
  /** Keep it stable. */
  subject: FormSubject;
  /** Where the form opens, rather than at its top. */
  section?: DiveFormSection | undefined;
  session: SignedInSession;
  sync: Sync;
  /** The log, latest first. */
  log: readonly LogbookDive[];
  siteChoices: SiteChoices;
  /** The tab that shows the dive once saved. */
  tab?: LogTab;
}

type FoldingSection = Exclude<DiveFormSection, 'essential'>;
const isFolding = (section: DiveFormSection): section is FoldingSection => section !== 'essential';
const FOLDING_SECTIONS = DIVE_FORM_SECTIONS.filter(isFolding);

/** « ± » pressed in an empty field: no number yet. */
const isSignAlone = (value: unknown) => value === '-';

/** From this text size on, two fields no longer fit side by side. */
const ONE_COLUMN_FONT_SCALE = 1.5;

/** The form of a dive, new or not (screens 30 to 38). */
export function DiveForm({
  subject,
  section: openedOn,
  session,
  sync,
  log,
  siteChoices,
  tab = 'dives',
}: DiveFormProps) {
  const router = useRouter();
  const { setNotice } = useDiveNotice();
  const today = toDayValue(new Date());
  const diverLevel = session.me.diver.level?.code ?? null;
  const context = useMemo<ValidationContext>(() => ({ today, diverLevel }), [today, diverLevel]);
  const { refused } = subject;
  const { state, isDirty, change, blur, addMember, removeMember, setMemberLevel, submit, abandon } =
    useDiveForm({
      initialValues: subject.initialValues,
      target: subject.target,
      readLatest: async () => {
        const { target } = subject;
        if (target.kind === 'create') return null;
        const dive = (await readLog(session)).find(({ id }) => id === target.diveId);
        return dive === undefined ? null : editedDiveSubject(dive);
      },
      context,
      save: (input) => saveDive(session, input),
      drafts: session.drafts,
      draftKey: subject.draftKey,
      refused,
    });
  const { values, errors, warnings, ids } = state;
  const number = diveNumberFor(log, values, subject.target, ids.eventId);
  const teamChoices = useMemo(() => teamChoicesOf(log), [log]);

  /** A species typed and not added yet. */
  const [typedSpecies, setTypedSpecies] = useState('');

  // ── Leaving ───────────────────────────────────────────────────────────────────────────────
  const [isLeaving, setIsLeaving] = useState(false);
  const isEntered = isDirty || typedSpecies.trim() !== '';
  const allowLeaving = usePreventRemove(isEntered && !isLeaving, ({ repeat }) => {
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
  const [nodes] = useState(() => createFieldNodes<DiveFormField>());
  const { attachScroller, attachContent, frameOf, buttonOf, inputOf } = nodes;

  /** The field with the keyboard, and those the bar over it leads to. */
  const [typing, setTyping] = useState<{
    field: TypedField;
    previous: DiveFormField | null;
    next: DiveFormField | null;
  } | null>(null);
  const [picking, setPicking] = useState<MomentField | null>(null);
  const [isPickingSite, setIsPickingSite] = useState(false);
  const [isPickingTeam, setIsPickingTeam] = useState(false);
  /** What an open picker may change besides its own field. */
  const pickerOpened = useRef<{ field: MomentField; duration: string; isLeft: boolean } | null>(
    null,
  );

  // The field being filled stays in sight once the keyboard or the panel has taken its place.
  const onViewportChange = () => {
    const field = typing?.field ?? picking;
    if (field !== null) nodes.reveal(field);
  };
  // Again once the keyboard is there: iOS scrolls by itself meanwhile, to the text only.
  const onKeyboardShown = useEffectEvent(onViewportChange);
  // From one field to the next, the keyboard stays: nothing else moves the form.
  const typedField = typing?.field;
  useEffect(() => {
    if (typedField !== undefined) nodes.reveal(typedField);
  }, [typedField, nodes]);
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
    pickerOpened.current = { field, duration: values.durationMin, isLeft: false };
    setPicking(field);
  };
  const closePicker = (picked?: Date) => {
    if (picking === null) return;
    if (picked !== undefined) change(picking, fromPickerDate(picking, picked));
    blur(picking);
    setPicking(null);
  };
  /** Closed by something else than itself, which keeps the focus. */
  const leavePicker = () => {
    if (pickerOpened.current !== null) pickerOpened.current.isLeft = true;
    closePicker();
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
    if (opened.isLeft) announceIssue(opened.field, values[opened.field]);
    // Its name says its value, and its error if any.
    else nodes.focus(opened.field);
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

  const speciesWithTyped = () => {
    const label = typedSpecies.trim();
    const isKnown = values.species.some((other) => isSameText(other, label));
    return label === '' || isKnown ? values.species : [...values.species, label];
  };
  const addSpecies = () => {
    const species = speciesWithTyped();
    setTypedSpecies('');
    if (species !== values.species) change('species', species);
  };

  /** The diver leaves a field typed on the keyboard. */
  const leaveField = (field: TypedField) => {
    setTyping((current) => (current?.field === field ? null : current));
    if (field === 'species') addSpecies();
    if (isSignAlone(values[field])) change(field, '');
    blur(field);
  };
  const settle = () => {
    // At once: an input that the press takes off the screen says nothing on leaving.
    if (typing !== null) leaveField(typing.field);
    Keyboard.dismiss();
    leavePicker();
  };

  // ── Folding ───────────────────────────────────────────────────────────────────────────────
  const [openSections, setOpenSections] = useState<ReadonlySet<DiveFormSection>>(
    () =>
      new Set<DiveFormSection>([
        'essential',
        ...(openedOn === undefined ? [] : [openedOn]),
        ...DIVE_FORM_FIELDS.filter((field) => refused?.[field] !== undefined).map(
          (field) => FIELD_SECTIONS[field],
        ),
      ]),
  );
  const unfold = (sections: readonly DiveFormSection[]) =>
    setOpenSections((current) => new Set([...current, ...sections]));
  const toggle = (section: DiveFormSection) => {
    settle();
    if (!openSections.has(section)) {
      unfold([section]);
      return;
    }
    setOpenSections((current) => new Set([...current].filter((other) => other !== section)));
  };

  /** The field a link leads to, once its section is open. */
  const [target, setTarget] = useState<{ field: DiveFormField } | null>(null);
  useEffect(() => {
    if (target === null) return;
    nodes.reveal(target.field);
    nodes.focus(target.field);
  }, [target, nodes]);
  const openField = (field: DiveFormField) => {
    unfold([FIELD_SECTIONS[field]]);
    setTarget({ field });
  };

  // ── Saving ────────────────────────────────────────────────────────────────────────────────
  const summary = useRef<ComponentRef<typeof View>>(null);
  /** The summary says what the server refused, until the diver saves again. */
  const [isFromServer, setIsFromServer] = useState(refused !== null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals === 0) return;
    nodes.scrollToTop();
    speakFrom(summary.current);
  }, [refusals, nodes]);

  const openedSection = useRef<ComponentRef<typeof View>>(null);
  const isReady = state.draft.status === 'ready';
  useEffect(() => {
    if (!isReady) return;
    if (openedSection.current === null) {
      speakFrom(summary.current);
      return;
    }
    nodes.revealFromTop(openedSection.current);
    speakFrom(openedSection.current);
  }, [isReady, nodes]);

  const save = async () => {
    settle();
    setIsFromServer(false);
    const species = speciesWithTyped();
    setTypedSpecies('');
    const outcome = await submit({
      ...(species === values.species ? {} : { species }),
      ...(typing !== null && isSignAlone(values[typing.field]) ? { [typing.field]: '' } : {}),
    });
    if (outcome.status === 'invalid') {
      unfold(outcome.fields.map((field) => FIELD_SECTIONS[field]));
      setRefusals((count) => count + 1);
    }
    if (outcome.status === 'failed' && !(outcome.error instanceof ConnectionClosingError)) {
      Alert.alert('L’enregistrement n’a pas abouti', 'Ta saisie est toujours là. Réessaie.');
    }
    if (outcome.status !== 'saved') return;
    // Read again first: the detail would not find the dive.
    await sync.sendLocalWrite();
    setNotice({ kind: 'saved', number });
    allowLeaving();
    router.dismissTo({ pathname: LOG_ROUTES[tab].dive, params: { id: outcome.id } });
  };

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  const headerHeight = useHeaderHeight();
  const { fontScale } = useWindowDimensions();
  const isOneColumn = fontScale >= ONE_COLUMN_FONT_SCALE;
  const { submit: saving, draft } = state;

  const form: FormFields = {
    values,
    change,
    issuesOf: (field) => ({ error: errors[field], warning: warnings[field] }),
    isOneColumn,
    frameOf,
    buttonOf,
    focus: nodes.focus,
    pointAt: nodes.pointAt,
    typedProps: (field) => ({
      ref: inputOf(field),
      isActive: typing?.field === field,
      onFocus: () => {
        leavePicker();
        setTyping({ field, ...nodes.neighboursOf(field, TYPED_FIELDS) });
      },
      onBlur: () => {
        leaveField(field);
        if (isNumberField(field) && !isSignAlone(values[field])) {
          announceIssue(field, values[field]);
        }
      },
    }),
    keepInSight: onViewportChange,
    settle,
  };
  const contents: Record<FoldingSection, ReactNode> = {
    run: (
      <RunSection form={form} proposal={proposeSurfaceIntervalFor(log, values, subject.target)} />
    ),
    team: (
      <TeamSection
        form={form}
        self={{ firstName: session.me.diver.firstName, level: diverLevel }}
        choices={teamChoices}
        onAdd={addMember}
        onRemove={removeMember}
        onLevel={setMemberLevel}
        onOpenPicker={() => setIsPickingTeam(true)}
      />
    ),
    equipment: <EquipmentSection form={form} />,
    conditions: <ConditionsSection form={form} />,
    notes: (
      <NotesSection
        form={form}
        typedSpecies={typedSpecies}
        onTypeSpecies={setTypedSpecies}
        onAddSpecies={addSpecies}
      />
    ),
  };
  const stateOf = (section: DiveFormSection): SectionState => {
    const isWrong = DIVE_FORM_FIELDS.some(
      (field) => FIELD_SECTIONS[field] === section && errors[field] !== undefined,
    );
    return isWrong ? 'to-fix' : sectionStatus(section, values).status;
  };
  const focusOn = (field: DiveFormField | null) =>
    field === null ? undefined : () => nodes.focus(field);
  const signed = typing !== null && isNumberField(typing.field) ? typing.field : null;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={styles.screen}
    >
      <FormHeader title={subject.title} number={number} onSave={() => void save()} />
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
            <ErrorSummary
              headRef={summary}
              fields={saving.fields}
              isFromServer={isFromServer}
              onOpen={openField}
            />
          ) : null}
          {/* Nothing to fill before the draft is read: it would be lost, or lose what is typed. */}
          {draft.status === 'checking' ? null : (
            <>
              <EssentialSection
                form={form}
                sites={siteChoices.sites}
                number={number}
                picking={picking}
                onPickMoment={openPicker}
                onPickSite={() => {
                  settle();
                  setIsPickingSite(true);
                }}
              />
              {FOLDING_SECTIONS.map((section) => (
                <FormSection
                  key={section}
                  ref={section === openedOn ? openedSection : undefined}
                  section={section}
                  state={stateOf(section)}
                  values={values}
                  isOpen={openSections.has(section)}
                  {...(section === 'team' ? { aside: teamSizeLabel(teamCount(values)) } : {})}
                  hasNumber={!isOneColumn}
                  onToggle={() => toggle(section)}
                >
                  {contents[section]}
                </FormSection>
              ))}
            </>
          )}
        </View>
      </ScrollView>

      {typing !== null ? (
        <KeyboardBar
          onPrevious={focusOn(typing.previous)}
          onNext={focusOn(typing.next)}
          onSwitchSign={
            signed !== null && NUMBER_FIELDS[signed].signed
              ? () => change(signed, switchSign(values[signed]))
              : undefined
          }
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
          label={subject.saveLabel}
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
      {isPickingTeam ? (
        <TeamPicker
          choices={teamChoices}
          team={values.team}
          onAdd={addMember}
          onClose={() => {
            setIsPickingTeam(false);
            blur('team');
            nodes.focus('team');
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const SCROLL_THROTTLE_MS = 32;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    gap: theme.space[3],
    padding: theme.space[4],
  },
});

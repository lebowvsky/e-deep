import {
  changeAction,
  diveFormReducer,
  initDiveFormState,
  isDirtyValues,
  issueFields,
  toSaveDiveInput,
  validateDiveForm,
  type DiveDraft,
  type DiveFormField,
  type DiveFormState,
  type DiveFormTarget,
  type DiveFormValues,
  type SaveDiveInput,
  type TeamMemberValue,
  type ValidationContext,
} from '@e-deep/client/dive-form';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';

import type { FormDrafts } from '@/shared/lib/localStore/formDrafts';
import { newId } from '@/shared/lib/newId';

/** Delay without a change before the draft is written: short, the system may stop the app any time. */
export const DRAFT_DELAY_MS = 500;

interface DiveFormOptions {
  initialValues: DiveFormValues;
  target: DiveFormTarget;
  /** Keep it stable. */
  context: ValidationContext;
  /** Rejects when nothing was saved. */
  save: (input: SaveDiveInput) => Promise<void>;
  /** Keep it stable. */
  drafts: FormDrafts;
  draftKey: string;
}

export type SubmitOutcome =
  /** The fields to fix, in the order of the form. */
  | { status: 'invalid'; fields: DiveFormField[] }
  | { status: 'saved'; id: string }
  /** Nothing saved: the values and their draft are kept. */
  | { status: 'failed'; error: unknown }
  /** Already saving, or saved: nothing was done. */
  | { status: 'busy' };

export interface DiveForm {
  state: DiveFormState;
  /** Something was entered that is not saved. */
  isDirty: boolean;
  change: <K extends DiveFormField>(field: K, value: DiveFormValues[K]) => void;
  /** The diver leaves the field: it is checked. */
  blur: (field: DiveFormField) => void;
  /** The key of the new row is drawn here: it becomes the id of a new contact. */
  addMember: (member: Omit<TeamMemberValue, 'key'>) => void;
  removeMember: (key: string) => void;
  /** `level`: a code of the contract, `''` for none. */
  setMemberLevel: (key: string, level: string) => void;
  /** `typed`: values still in a field that adds them on leaving it. */
  submit: (typed?: Partial<DiveFormValues>) => Promise<SubmitOutcome>;
  /** The diver gives the entry up: its draft is deleted, and none is written any more. */
  abandon: () => void;
}

const drawIds = () => ({ eventId: newId(), newSiteId: newId() });

/**
 * The state of the dive form over the rules shared with the web. The draft follows the values: read
 * once on opening, written after each change and as soon as the app goes to the background, deleted
 * once the dive is saved.
 */
export function useDiveForm({
  initialValues,
  target,
  context,
  save,
  drafts,
  draftKey,
}: DiveFormOptions): DiveForm {
  const [state, dispatch] = useReducer(diveFormReducer, initialValues, (values) =>
    initDiveFormState(values, drawIds()),
  );
  const { values, ids, draft } = state;
  const isDirty = isDirtyValues(values, state.initial);
  const isDraftReady = draft.status === 'ready';
  const hasDraft = draft.status === 'ready' && draft.savedAt !== null;
  /** What the stored draft lacks; `null` when it is up to date. */
  const pending = useRef<Omit<DiveDraft, 'savedAt'> | null>(null);
  /** Saved or given up: no draft any more. Also set while saving, against a second press. */
  const isClosed = useRef(false);

  useEffect(() => {
    let isCurrent = true;
    // A draft is a comfort: one that cannot be read is no draft.
    void drafts
      .load(draftKey)
      .catch(() => null)
      .then((stored) => {
        if (isCurrent) dispatch({ type: 'draftChecked', draft: stored });
      });
    return () => {
      isCurrent = false;
    };
  }, [drafts, draftKey]);

  const flush = useCallback(() => {
    if (pending.current === null || isClosed.current) return;
    const savedAt = Date.now();
    const written = { ...pending.current, savedAt };
    pending.current = null;
    drafts.save(draftKey, written).then(
      () => dispatch({ type: 'draftSaved', savedAt }),
      // Not written: the time on screen stays the one of the last draft.
      () => undefined,
    );
  }, [drafts, draftKey]);

  useEffect(() => {
    if (!isDraftReady || isClosed.current) return;
    if (!isDirty) {
      pending.current = null;
      if (hasDraft) {
        drafts.clear(draftKey).then(
          () => dispatch({ type: 'draftCleared' }),
          () => undefined,
        );
      }
      return;
    }
    pending.current = { values, ids };
    const timer = setTimeout(flush, DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isDraftReady, isDirty, hasDraft, drafts, draftKey, flush, values, ids]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  const forgetDraft = () => {
    pending.current = null;
    // One left behind is deleted at the next opening: its dive is in the log, or it gets too old.
    drafts.clear(draftKey).catch(() => undefined);
  };

  const submit = async (typed: Partial<DiveFormValues> = {}): Promise<SubmitOutcome> => {
    if (isClosed.current) return { status: 'busy' };
    const submitted = { ...values, ...typed };
    if (Object.keys(typed).length > 0) {
      dispatch({ type: 'merge', values: typed, context });
      pending.current = { values: submitted, ids };
    }
    const issues = validateDiveForm(submitted, context);
    dispatch({ type: 'submitValidated', issues });
    if (issues.errors.length > 0) return { status: 'invalid', fields: issueFields(issues.errors) };
    // The local save tells by itself a site the server does not have.
    const input = toSaveDiveInput(submitted, target, ids, () => true);
    // The app may stop during the save: the draft is up to date first.
    flush();
    isClosed.current = true;
    try {
      if (input === null) throw new Error('Validated dive form values could not be converted');
      await save(input);
    } catch (error) {
      isClosed.current = false;
      dispatch({ type: 'submitFailed' });
      return { status: 'failed', error };
    }
    forgetDraft();
    dispatch({ type: 'submitSucceeded', id: input.event.id });
    return { status: 'saved', id: input.event.id };
  };

  return {
    state,
    isDirty,
    change: useCallback((field, value) => dispatch(changeAction(field, value, context)), [context]),
    blur: useCallback((field) => dispatch({ type: 'blur', field, context }), [context]),
    addMember: useCallback(
      (member) => dispatch({ type: 'addMember', member: { ...member, key: newId() }, context }),
      [context],
    ),
    removeMember: useCallback((key) => dispatch({ type: 'removeMember', key, context }), [context]),
    setMemberLevel: useCallback(
      (key, level) => dispatch({ type: 'setMemberLevel', key, level, context }),
      [context],
    ),
    submit,
    abandon: () => {
      isClosed.current = true;
      forgetDraft();
    },
  };
}

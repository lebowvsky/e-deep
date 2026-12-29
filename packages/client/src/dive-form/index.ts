// The dive form, without its screens (lot 1f, D89): values, validation, conversion to the write
// contract, prefill, suggestions, summaries and state. The hooks and the drafts stay in each app.
export {
  AIR_O2_PERCENT,
  DIVE_FORM_FIELDS,
  DIVE_FORM_SECTIONS,
  emptyDiveFormValues,
  FIELD_LABELS,
  FIELD_SECTIONS,
  fieldScope,
  isDirtyValues,
  isFieldEditable,
  isMissingMember,
  isSameValue,
  MISSING_MEMBER_NAME,
  REQUIRED_FIELDS,
  SAFETY_STOP_DEFAULTS,
  SECTION_TITLES,
  type DiveFormField,
  type DiveFormSection,
  type DiveFormValues,
  type FieldScope,
  type GasChoice,
  type SiteValue,
  type TeamMemberValue,
} from './model';
export {
  deviceUtcOffsetMinutes,
  durationFromTimes,
  exitFromDuration,
  parseClock,
  parseDay,
  splitLocalIso,
  toDayValue,
  toLocalIso,
} from './timeLink';
export {
  BOUNDS,
  DEPENDENT_FIELDS,
  issueFields,
  MISSING_MEMBER_MESSAGE,
  ONE_DECIMAL_MESSAGE,
  validateDiveForm,
  validateField,
  type DiveFormIssues,
  type FieldIssue,
  type IssueLevel,
  type ValidationContext,
} from './validation';
export {
  effectiveO2Percent,
  fromGasMix,
  startedAtOf,
  toGasMix,
  toSaveDiveInput,
  type DiveFormIds,
  type DiveFormTarget,
  type DiveFormUpdate,
} from './convert';
export {
  carriedValues,
  duplicateDiveValues,
  editDiveValues,
  editTarget,
  findResumeSuggestion,
  newDiveValues,
  type CarriedValues,
  type DiveFormMode,
  type EditedDive,
} from './prefill';
export {
  buildDiveFormSources,
  diveNumberFor,
  FREQUENT_DIVERS,
  proposeSurfaceInterval,
  proposeSurfaceIntervalFor,
  type DiveFormDiverOption,
  type DiveFormSiteOption,
  type DiveFormSources,
  type SurfaceIntervalProposal,
} from './sources';
export {
  consumedBarOf,
  divePreview,
  EMPTY_SECTION_SUMMARY,
  sectionStatus,
  sectionSummary,
  surfaceIntervalProposalText,
  teamCount,
  type DiveFormPreview,
  type SectionStatus,
} from './derived';
export {
  changeAction,
  diveFormReducer,
  initDiveFormState,
  invalidFields,
  type ChangeAction,
  type DiveFormAction,
  type DiveFormState,
  type DraftStatus,
  type FieldMessages,
  type SubmitStatus,
} from './diveFormReducer';
export { type SaveDive, type SaveDiveInput, type SaveDiveResult } from './saveDive';
export {
  DOMAIN_CODE_ERRORS,
  refusedFieldErrors,
  toDiveFormFieldErrors,
  type DiveFormFieldErrors,
} from './fieldErrorMapping';
export {
  DRAFT_MAX_AGE_MS,
  parseDiveDraft,
  serializeDiveDraft,
  type DiveDraft,
  type DiveFormOrigin,
} from './draft';

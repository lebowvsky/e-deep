import { memo } from 'react';
import { FormField } from '@/shared/ui/FormField';
import { NumberInput } from '@/shared/ui/NumberInput';
import { Switch } from '@/shared/ui/Switch';
import { surfaceIntervalProposalText } from '../../../form/derived';
import type { SurfaceIntervalProposal } from '../../../form/sources';
import {
  fieldBinder,
  fieldId,
  numberProps,
  sameSectionProps,
  sectionReads,
  type SectionForm,
} from '../fieldBinding';
import { FormSection, type FormSectionCollapse } from '../FormSection';
import styles from './RunSection.module.scss';

export interface RunSectionProps {
  form: SectionForm;
  canEditEvent: boolean;
  /** Phones: folded section (accordion). */
  collapse?: FormSectionCollapse | undefined;
  /**
   * Surface interval since the previous dive of the log, `null` without one under 12 h: shown as
   * text under « Plongée successive », never stored (D-17).
   */
  surfaceIntervalProposal: SurfaceIntervalProposal | null;
}

const READS = sectionReads('run');

/**
 * Section 2: safety stop, decompression stops, stops done as planned, repetitive dive. The detail
 * of the deco stops (D-16) and the surface interval (D-17) are not stored: switches only.
 */
export const RunSection = memo(function RunSection({
  form,
  canEditEvent,
  collapse,
  surfaceIntervalProposal,
}: RunSectionProps) {
  const bind = fieldBinder(form, canEditEvent);
  const { values } = form;
  const { change } = form.actions;

  return (
    <FormSection section="run" optional collapse={collapse}>
      <div className={styles.rows}>
        <div className={styles.row}>
          <Switch
            id={fieldId('safetyStop')}
            checked={values.safetyStop}
            onCheckedChange={(checked) => change('safetyStop', checked)}
            label="Palier de sécurité"
            hint="Fait pendant la remontée"
          />
          {values.safetyStop && (
            <div className={styles.pair}>
              <FormField {...bind('safetyStopDurationMin')} label="Durée">
                <NumberInput
                  {...numberProps(form, 'safetyStopDurationMin')}
                  unit="min"
                  unitLabel="minutes"
                />
              </FormField>
              <FormField {...bind('safetyStopDepthM')} label="Profondeur">
                <NumberInput
                  {...numberProps(form, 'safetyStopDepthM')}
                  decimal
                  unit="m"
                  unitLabel="mètres"
                />
              </FormField>
            </div>
          )}
        </div>

        <div className={styles.row}>
          <Switch
            id={fieldId('decompression')}
            checked={values.decompression}
            onCheckedChange={(checked) => change('decompression', checked)}
            label="Paliers de décompression"
            hint="Imposés par ton ordinateur ou tes tables"
          />
        </div>

        <div className={styles.row}>
          <Switch
            id={fieldId('stopsOk')}
            checked={values.stopsOk}
            onCheckedChange={(checked) => change('stopsOk', checked)}
            label="Paliers respectés"
            hint="Faits comme prévu, sans écart"
          />
        </div>

        <div className={styles.row}>
          <Switch
            id={fieldId('repetitive')}
            checked={values.repetitive}
            onCheckedChange={(checked) => change('repetitive', checked)}
            label="Plongée successive"
            hint="Moins de 12 h après la précédente"
          />
          {values.repetitive && surfaceIntervalProposal !== null && (
            <p role="status" className={styles.proposal}>
              {surfaceIntervalProposalText(surfaceIntervalProposal)}
            </p>
          )}
        </div>
      </div>
    </FormSection>
  );
}, sameSectionProps<RunSectionProps>(READS));

import type { DiveFormSiteOption } from '@e-deep/client/dive-form';
import { placeLabel } from '@e-deep/client/format';
import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import type { FormFields } from '../../formFields';
import {
  FIELD_NAMES,
  SECTION_NAMES,
  spokenDay,
  spokenSection,
  spokenValue,
  writtenDay,
} from '../../formText';
import type { MomentField } from '../../pickedMoment';
import { FieldSlot, NumberInput, Pair } from '../BoundFields';
import { ButtonField } from '@/shared/ui/Field';
import { SectionNumber, sectionStyles } from '../FormSection';

const NEW_SITE_HINT = 'Nouveau site : il sera créé à l’enregistrement.';

interface EssentialSectionProps {
  form: FormFields;
  sites: readonly DiveFormSiteOption[];
  /** The number the dive will have. */
  number: number;
  /** The field whose picker is open. */
  picking: MomentField | null;
  onPickMoment: (field: MomentField) => void;
  onPickSite: () => void;
}

/** Section 1, always open: what a dive needs to be saved. */
export function EssentialSection({
  form,
  sites,
  number,
  picking,
  onPickMoment,
  onPickSite,
}: EssentialSectionProps) {
  const { values, issuesOf, buttonOf, isOneColumn } = form;
  const { site } = values;
  const chosen = sites.find(({ id }) => id === site.id);
  const place =
    chosen?.place ?? (site.details ? placeLabel(site.details.locality, site.details.region) : null);
  const siteHint = site.name === '' ? undefined : (place ?? (chosen ? undefined : NEW_SITE_HINT));

  const timeField = (field: 'entryTime' | 'exitTime') => (
    <FieldSlot form={form} field={field} isHalf>
      <ButtonField
        ref={buttonOf(field)}
        label={FIELD_NAMES[field]}
        required
        {...issuesOf(field)}
        value={values[field] === '' ? null : values[field]}
        spokenValue={spokenValue(field, values[field]) ?? 'à remplir'}
        placeholder="hh:mm"
        trailing="waiting"
        isActive={picking === field}
        onPress={() => onPickMoment(field)}
      />
    </FieldSlot>
  );

  return (
    <View style={[sectionStyles.card, styles.card]}>
      <View style={styles.head}>
        {isOneColumn ? null : <SectionNumber section="essential" />}
        <Text
          style={[sectionStyles.title, styles.title]}
          accessibilityRole="header"
          accessibilityLabel={spokenSection('essential')}
        >
          {SECTION_NAMES.essential}
        </Text>
        <Text
          style={styles.legend}
          accessibilityLabel="Les champs marqués d’une étoile sont obligatoires"
        >
          * obligatoire
        </Text>
      </View>

      <FieldSlot form={form} field="site">
        <ButtonField
          ref={buttonOf('site')}
          label={FIELD_NAMES.site}
          required
          {...issuesOf('site')}
          hint={siteHint}
          value={site.name === '' ? null : site.name}
          spokenValue={site.name === '' ? 'aucun choix' : site.name}
          placeholder="Choisir un site"
          leading="site"
          trailing="open"
          onPress={onPickSite}
        />
      </FieldSlot>

      <View style={styles.date}>
        <FieldSlot form={form} field="date">
          <ButtonField
            ref={buttonOf('date')}
            label={FIELD_NAMES.date}
            required
            {...issuesOf('date')}
            value={values.date === '' ? null : writtenDay(values.date)}
            spokenValue={values.date === '' ? 'à remplir' : spokenDay(values.date)}
            placeholder="jj/mm/aaaa"
            trailing="date"
            isActive={picking === 'date'}
            onPress={() => onPickMoment('date')}
          />
        </FieldSlot>
        <Text style={styles.number} accessibilityLabel={`Numéro ${number}, calculé selon la date`}>
          {`n° ${number} · calculé selon la date`}
        </Text>
      </View>

      <Pair form={form}>
        {timeField('entryTime')}
        {timeField('exitTime')}
      </Pair>

      <Pair form={form}>
        {/* The duration comes by itself: no star, though the dive has none without it. */}
        <NumberInput
          form={form}
          field="durationMin"
          isHalf
          hint="Calculée depuis les heures, modifiable"
          leading="link"
        />
        <NumberInput form={form} field="maxDepthM" isHalf required />
      </Pair>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space[5],
    padding: theme.space[4],
  },
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.space[3],
  },
  title: {
    flexGrow: 1,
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
});

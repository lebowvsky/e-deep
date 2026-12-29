import { BOUNDS } from '@e-deep/client/dive-form';
import { CURRENT_STRENGTH_LABELS, TIME_OF_DAY_LABELS, WEATHER_LABELS } from '@e-deep/client/dives';
import {
  CURRENT_STRENGTHS,
  ENTRY_TYPE_LABELS,
  ENTRY_TYPES,
  SEA_STATE_LABELS,
  SEA_STATES,
  TIMES_OF_DAY,
  WEATHERS,
} from '@e-deep/client/model';

import { useChoiceMenu } from '@/shared/ui/choiceMenu';

import type { FormFields } from '../../formFields';
import { FIELD_NAMES } from '../../formText';
import { ChoiceField, choicesOf, FieldSlot, LineInput, NumberInput, Pair } from '../BoundFields';
import { ButtonField } from '@/shared/ui/Field';

const ENTRIES = choicesOf(ENTRY_TYPES, ENTRY_TYPE_LABELS);
const MOMENTS = choicesOf(TIMES_OF_DAY, TIME_OF_DAY_LABELS);
const SEAS = choicesOf(SEA_STATES, SEA_STATE_LABELS);
const CURRENTS = choicesOf(CURRENT_STRENGTHS, CURRENT_STRENGTH_LABELS);
const SKIES = choicesOf(WEATHERS, WEATHER_LABELS);

/** Section 5: the place and the sky, then the water. */
export function ConditionsSection({ form }: { form: FormFields }) {
  const { values, change, issuesOf, buttonOf, settle, focus } = form;
  const { openMenu, menu } = useChoiceMenu();
  const { weather } = values;

  const chooseWeather = () => {
    settle();
    openMenu({
      title: FIELD_NAMES.weather,
      items: [
        ...SKIES.map(({ value, label }) => ({
          label,
          selected: value === weather,
          onChoose: () => change('weather', value),
        })),
        {
          label: 'Non précisée',
          selected: weather === null,
          onChoose: () => change('weather', null),
        },
      ],
      onClose: () => focus('weather'),
    });
  };

  return (
    <>
      <ChoiceField
        form={form}
        field="entryType"
        options={ENTRIES}
        value={values.entryType}
        onChange={(entry) => change('entryType', entry)}
      />
      <ChoiceField
        form={form}
        field="timeOfDay"
        options={MOMENTS}
        value={values.timeOfDay}
        onChange={(moment) => change('timeOfDay', moment)}
      />
      <LineInput
        form={form}
        field="diveCenter"
        hint="Club ou centre de plongée"
        maxLength={BOUNDS.diveCenterLength}
      />
      <Pair form={form}>
        <FieldSlot form={form} field="weather" isHalf>
          <ButtonField
            ref={buttonOf('weather')}
            label={FIELD_NAMES.weather}
            {...issuesOf('weather')}
            value={weather === null ? null : WEATHER_LABELS[weather]}
            spokenValue={weather === null ? 'aucun choix' : WEATHER_LABELS[weather]}
            placeholder="Choisir"
            trailing="down"
            onPress={chooseWeather}
          />
        </FieldSlot>
        <NumberInput form={form} field="airTemperatureC" isHalf />
      </Pair>
      <ChoiceField
        form={form}
        field="seaState"
        options={SEAS}
        value={values.seaState}
        onChange={(sea) => change('seaState', sea)}
      />
      <ChoiceField
        form={form}
        field="currentStrength"
        options={CURRENTS}
        value={values.currentStrength}
        onChange={(strength) => change('currentStrength', strength)}
      />
      <Pair form={form}>
        <NumberInput form={form} field="surfaceTemperatureC" isHalf />
        <NumberInput form={form} field="bottomTemperatureC" isHalf />
      </Pair>
      <NumberInput form={form} field="visibilityM" />
      {menu}
    </>
  );
}

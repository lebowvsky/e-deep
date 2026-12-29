import { consumedBarOf } from '@e-deep/client/dive-form';
import {
  SUIT_TYPE_LABELS,
  SUIT_TYPES,
  TANK_MATERIAL_LABELS,
  TANK_MATERIALS,
} from '@e-deep/client/dives';
import { formatMeasure } from '@e-deep/client/format';
import { useState } from 'react';

import { SegmentedControl } from '@/shared/ui/SegmentedControl';

import type { FormFields } from '../../formFields';
import { FIELD_NAMES } from '../../formText';
import { ChoiceField, choicesOf, FieldSlot, NumberInput, Pair } from '../BoundFields';
import { FieldFrame } from '@/shared/ui/Field';

type GasOption = 'AIR' | '32' | '36' | 'OTHER';
const GASES: readonly { value: GasOption; label: string }[] = [
  { value: 'AIR', label: 'Air' },
  { value: '32', label: 'Nitrox 32' },
  { value: '36', label: 'Nitrox 36' },
  { value: 'OTHER', label: 'Autre' },
];
const MATERIALS = choicesOf(TANK_MATERIALS, TANK_MATERIAL_LABELS);
const SUITS = choicesOf(SUIT_TYPES, SUIT_TYPE_LABELS);

/** Section 4: the gas, the tank, its pressures, the suit and the weight. */
export function EquipmentSection({ form }: { form: FormFields }) {
  const { values, change, settle, isOneColumn } = form;
  const { gas, o2Percent } = values;
  const isUsual = o2Percent === '32' || o2Percent === '36';
  // Kept while « 32 » is typed in the field of another mix: it must not go under the fingers.
  const [isOther, setIsOther] = useState(gas === 'NITROX' && !isUsual);
  const chosen: GasOption = gas === 'AIR' ? 'AIR' : isOther || !isUsual ? 'OTHER' : o2Percent;
  const consumed = consumedBarOf(values);

  const chooseGas = (option: GasOption) => {
    if (option === chosen) return;
    settle();
    setIsOther(option === 'OTHER');
    change('gas', option === 'AIR' ? 'AIR' : 'NITROX');
    change('o2Percent', option === '32' || option === '36' ? option : '');
  };

  return (
    <>
      <FieldSlot form={form} field="gas">
        <FieldFrame label={FIELD_NAMES.gas}>
          <SegmentedControl
            label={FIELD_NAMES.gas}
            options={GASES}
            value={chosen}
            isStacked={isOneColumn}
            onChange={chooseGas}
          />
        </FieldFrame>
      </FieldSlot>
      {chosen === 'OTHER' ? (
        <NumberInput
          form={form}
          field="o2Percent"
          spokenLabel="Oxygène"
          hint="Nitrox : 22 à 40 %"
          spokenHint="nitrox, de 22 à 40"
        />
      ) : null}
      <NumberInput form={form} field="tankVolumeL" />
      <ChoiceField
        form={form}
        field="tankMaterial"
        options={MATERIALS}
        value={values.tankMaterial}
        onChange={(material) => change('tankMaterial', material)}
      />
      <Pair form={form}>
        <NumberInput form={form} field="startPressureBar" isHalf />
        <NumberInput
          form={form}
          field="endPressureBar"
          isHalf
          hint={consumed === null ? undefined : `${formatMeasure(consumed)} bar consommés`}
          spokenHint={consumed === null ? undefined : `${formatMeasure(consumed)} bars consommés`}
        />
      </Pair>
      <NumberInput form={form} field="suitThicknessMm" />
      <ChoiceField
        form={form}
        field="suitType"
        options={SUITS}
        value={values.suitType}
        onChange={(suit) => change('suitType', suit)}
      />
      <NumberInput form={form} field="weightKg" />
    </>
  );
}

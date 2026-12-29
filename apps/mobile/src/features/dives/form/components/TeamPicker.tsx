import { BOUNDS, type DiveFormDiverOption, type TeamMemberValue } from '@e-deep/client/dive-form';
import { sharedDivesLabel } from '@e-deep/client/dives';
import { capitalize, formatFullName } from '@e-deep/client/format';
import { useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import {
  AccessibilityInfo,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Avatar } from '@/shared/ui/AvatarGroup';
import { HighlightedText } from '@/shared/ui/HighlightedText';
import { Icon } from '@/shared/ui/Icon';
import { IconButton } from '@/shared/ui/IconButton';
import { Sheet, SheetCloseButton, SheetHeader } from '@/shared/ui/Sheet';
import { theme } from '@/theme/theme';

import { useCountAnnouncement } from '../../hooks/useCountAnnouncement';
import { searchDivers, splitFullName, type TeamChoices } from '../teamChoices';
import { InputField } from '@/shared/ui/Field';
import {
  announceError,
  KEYBOARD_DELAY_MS,
  PickerIcon,
  PickerRow,
  PickerSearch,
  pickerStyles,
  SheetAction,
  useFirstFocus,
} from './pickerParts';

export type NewMember = Omit<TeamMemberValue, 'key'>;

/** The level is chosen in the team; until then the contact keeps the one it has (D-21). */
export const memberOf = ({ member }: DiveFormDiverOption): NewMember => ({
  id: member.id,
  firstName: member.firstName,
  lastName: member.lastName,
  level: '',
});

interface TeamPickerProps {
  choices: TeamChoices;
  team: readonly TeamMemberValue[];
  onAdd: (member: NewMember) => void;
  onClose: () => void;
}

/** « Ajouter un plongeur » (screen 34), several at a time. Mount it to open it. */
export function TeamPicker({ choices, team, onAdd, onClose }: TeamPickerProps) {
  const [query, setQuery] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  const [isBack, setIsBack] = useState(false);
  const back = () => {
    setIsCreating(false);
    setIsBack(true);
  };
  return (
    // Android: back leaves the creation first, not the sheet.
    <Sheet
      onClose={isCreating && Platform.OS === 'android' ? back : onClose}
      onShow={() => setTimeout(() => search.current?.focus(), KEYBOARD_DELAY_MS)}
    >
      {isCreating ? (
        <NewDiver
          initialName={query}
          onBack={back}
          onCreate={(member) => {
            onAdd(member);
            // Not in the lists of the picker: the team shows them.
            onClose();
          }}
        />
      ) : (
        <DiverSearch
          inputRef={search}
          isBack={isBack}
          choices={choices}
          team={team}
          query={query}
          onQuery={setQuery}
          onAdd={(diver) => {
            onAdd(memberOf(diver));
            AccessibilityInfo.announceForAccessibility(`Plongeur ajouté : ${nameOf(diver)}`);
          }}
          onCreate={() => setIsCreating(true)}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

const nameOf = ({ member }: DiveFormDiverOption) =>
  formatFullName(member.firstName, member.lastName);

const foundDivers = (count: number) =>
  count > 1 ? `${count} plongeurs trouvés` : `${count === 0 ? 'Aucun' : count} plongeur trouvé`;

interface DiverSearchProps {
  inputRef: Ref<ComponentRef<typeof TextInput>>;
  /** From the creation, given up. */
  isBack: boolean;
  choices: TeamChoices;
  team: readonly TeamMemberValue[];
  query: string;
  onQuery: (query: string) => void;
  onAdd: (diver: DiveFormDiverOption) => void;
  onCreate: () => void;
  onClose: () => void;
}

function DiverSearch({
  inputRef,
  isBack,
  choices,
  team,
  query,
  onQuery,
  onAdd,
  onCreate,
  onClose,
}: DiverSearchProps) {
  const found = useMemo(() => searchDivers(choices.divers, query), [choices.divers, query]);
  useCountAnnouncement(query, foundDivers(found.length));
  const frequent = choices.frequentDivers.filter((diver) => !found.includes(diver));
  const name = capitalize(query.trim());

  const row = (diver: DiveFormDiverOption) => {
    const isAdded = team.some(({ id }) => id === diver.member.id);
    const shared = sharedDivesLabel(diver.count);
    return (
      <PickerRow
        key={diver.member.id}
        leading={<Avatar member={diver.member} isLarge />}
        spoken={[nameOf(diver), shared, isAdded ? 'déjà ajouté' : 'ajouter'].join(', ')}
        title={
          <HighlightedText
            onSheet
            text={nameOf(diver)}
            query={query}
            style={pickerStyles.rowTitle}
          />
        }
        detail={shared}
        aside={
          isAdded ? (
            <View style={styles.added}>
              <Text style={pickerStyles.rowAside}>Ajouté</Text>
              <Icon name="check" size={theme.iconSize.xl} />
            </View>
          ) : (
            <Icon name="add" size={theme.iconSize.xl} color={theme.color.textHigh} />
          )
        }
        isDisabled={isAdded}
        onPress={() => onAdd(diver)}
      />
    );
  };

  return (
    <>
      <SheetHeader title="Ajouter un plongeur" isReplacing={isBack}>
        <SheetCloseButton onPress={onClose} />
      </SheetHeader>
      <PickerSearch
        inputRef={inputRef}
        label="Rechercher un plongeur"
        placeholder="Nom d’un plongeur…"
        maxLength={2 * BOUNDS.memberNameLength}
        query={query}
        onQuery={onQuery}
      />
      <ScrollView
        style={styles.fill}
        contentContainerStyle={pickerStyles.list}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        {found.map(row)}
        <PickerRow
          leading={<PickerIcon name="addDiver" />}
          spoken={name === '' ? 'Ajouter un nouveau plongeur' : `Ajouter ${name}, nouveau plongeur`}
          title={
            <Text style={pickerStyles.rowTitle}>
              {name === '' ? 'Nouveau plongeur' : `Ajouter « ${name} »`}
            </Text>
          }
          detail={
            name === ''
              ? 'Son nom complet te sera demandé'
              : 'Nouveau plongeur : son nom complet te sera demandé'
          }
          onPress={onCreate}
        />
        {frequent.length === 0 ? null : (
          <>
            <Text style={[pickerStyles.listTitle, styles.frequentTitle]} accessibilityRole="header">
              Fréquents
            </Text>
            {frequent.map(row)}
          </>
        )}
      </ScrollView>
    </>
  );
}

interface NewDiverProps {
  initialName: string;
  onBack: () => void;
  onCreate: (member: NewMember) => void;
}

const NAME_FIELDS = ['firstName', 'lastName'] as const;
type NameField = (typeof NAME_FIELDS)[number];

const NAME_TEXTS: Record<NameField, { label: string; missing: string }> = {
  firstName: { label: 'Prénom', missing: 'Indique son prénom.' },
  lastName: { label: 'Nom', missing: 'Indique son nom.' },
};

/** Nothing is written here: the contact is saved with the dive. */
function NewDiver({ initialName, onBack, onCreate }: NewDiverProps) {
  const [name, setName] = useState(() => splitFullName(initialName));
  const [missing, setMissing] = useState<readonly NameField[]>([]);
  const [focused, setFocused] = useState<NameField | null>(null);
  const first = useRef<ComponentRef<typeof TextInput>>(null);
  const last = useRef<ComponentRef<typeof TextInput>>(null);
  const inputs = { firstName: first, lastName: last };

  // The first name is often what was searched.
  useFirstFocus(splitFullName(initialName).firstName === '' ? first : last);

  const add = () => {
    const empty = NAME_FIELDS.filter((field) => name[field].trim() === '');
    setMissing(empty);
    const [toFill] = empty;
    if (toFill !== undefined) {
      inputs[toFill].current?.focus();
      announceError(NAME_TEXTS[toFill].missing);
      return;
    }
    onCreate({
      id: null,
      firstName: name.firstName.trim(),
      lastName: name.lastName.trim(),
      level: '',
    });
  };

  return (
    <>
      <SheetHeader
        title="Nouveau plongeur"
        leading={
          <IconButton
            icon="back"
            label="Retour au choix du plongeur"
            isRound={Platform.OS === 'ios'}
            onSheet
            onPress={onBack}
          />
        }
      >
        <SheetAction label="Ajouter" onPress={add} />
      </SheetHeader>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.form}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        {NAME_FIELDS.map((field) => (
          <InputField
            key={field}
            ref={inputs[field]}
            label={NAME_TEXTS[field].label}
            required
            error={missing.includes(field) ? NAME_TEXTS[field].missing : undefined}
            value={name[field]}
            onChangeText={(text) => {
              setName({ ...name, [field]: text });
              setMissing(missing.filter((other) => other !== field));
            }}
            isActive={focused === field}
            onFocus={() => setFocused(field)}
            onBlur={() => setFocused((current) => (current === field ? null : current))}
            maxLength={BOUNDS.memberNameLength}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType={field === 'firstName' ? 'next' : 'done'}
            submitBehavior="submit"
            onSubmitEditing={field === 'firstName' ? () => last.current?.focus() : add}
          />
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  added: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
  },
  frequentTitle: {
    paddingTop: theme.space[4],
  },
  form: {
    gap: theme.space[4],
    paddingTop: theme.space[3],
    paddingBottom: theme.space[7],
    paddingHorizontal: theme.space[5],
  },
});

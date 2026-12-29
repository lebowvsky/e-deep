import {
  isMissingMember,
  MISSING_MEMBER_NAME,
  type TeamMemberValue,
} from '@e-deep/client/dive-form';
import { TEAM_LEVELS } from '@e-deep/client/dives';
import { formatFullName, formatInitials } from '@e-deep/client/format';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, MissingAvatar, SelfAvatar } from '@/shared/ui/AvatarGroup';
import { Button } from '@/shared/ui/Button';
import { Chip, ChipGroup } from '@/shared/ui/Chip';
import { useChoiceMenu } from '@/shared/ui/choiceMenu';
import { Icon } from '@/shared/ui/Icon';
import { IconButton } from '@/shared/ui/IconButton';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { FormFields } from '../../formFields';
import { spokenField } from '@/shared/ui/fieldText';
import type { TeamChoices } from '../../teamChoices';
import { FieldSlot } from '../BoundFields';
import { FieldNote } from '@/shared/ui/Field';
import { memberOf, type NewMember } from '../TeamPicker';

const ADD = 'Ajouter un plongeur';

interface TeamSectionProps {
  form: FormFields;
  /** The diver filling the form: first, never removed. */
  self: { firstName: string; level: string | null };
  choices: TeamChoices;
  onAdd: (member: NewMember) => void;
  onRemove: (key: string) => void;
  onLevel: (key: string, level: string) => void;
  onOpenPicker: () => void;
}

/** Section 3: the diver, then the others with their level. */
export function TeamSection({
  form,
  self,
  choices,
  onAdd,
  onRemove,
  onLevel,
  onOpenPicker,
}: TeamSectionProps) {
  const { values, issuesOf, buttonOf, pointAt, settle } = form;
  const { openMenu, menu } = useChoiceMenu();
  const { team } = values;
  const issues = issuesOf('team');
  const frequent = choices.frequentDivers.filter(
    ({ member }) => !team.some(({ id }) => id === member.id),
  );

  /** After a press that takes its own button away. */
  const announceChange = (message: string) => {
    pointAt('team');
    AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  };

  const chooseLevel = (member: TeamMemberValue, name: string, known: string | undefined) => {
    settle();
    const current = member.level === '' ? known : member.level;
    openMenu({
      title: `Niveau de ${name}`,
      items: [
        ...TEAM_LEVELS.map(({ code, label }) => ({
          label: `${code} · ${label}`,
          selected: code === current,
          onChoose: () => onLevel(member.key, code),
        })),
        // A dive never takes away the level a contact has (D-21).
        ...(known === undefined
          ? [
              {
                label: 'Non précisé',
                selected: current === undefined,
                onChoose: () => onLevel(member.key, ''),
              },
            ]
          : []),
      ],
    });
  };

  return (
    <View>
      <View style={styles.member}>
        <SelfAvatar />
        <View
          style={styles.identity}
          accessible
          accessibilityLabel={[self.firstName, 'toi', self.level]
            .filter((part) => part !== null)
            .join(', ')}
        >
          <Text style={styles.name}>{`${self.firstName} · toi`}</Text>
          {self.level === null ? null : <Text style={styles.level}>{self.level}</Text>}
        </View>
      </View>
      {team.map((member) => {
        if (isMissingMember(member)) {
          return (
            <MissingMember
              key={member.key}
              onRemove={() => {
                onRemove(member.key);
                announceChange('Membre introuvable retiré');
              }}
            />
          );
        }
        const name = formatFullName(member.firstName, member.lastName);
        const known = member.id === null ? undefined : choices.levels.get(member.id);
        const level = member.level === '' ? known : member.level;
        return (
          <View key={member.key} style={[styles.member, styles.other, styles.separated]}>
            <Avatar
              isLarge
              member={{
                id: member.id ?? member.key,
                initials: formatInitials(member.firstName, member.lastName),
              }}
            />
            <View style={styles.identity}>
              <Text style={styles.name}>{name}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Niveau, ${level ?? 'non précisé'}`}
                android_ripple={RIPPLE}
                onPress={() => chooseLevel(member, name, known)}
                style={styles.levelButton}
              >
                <Text style={styles.level}>{level ?? 'Niveau'}</Text>
                <Icon name="down" size={theme.iconSize.sm} />
              </Pressable>
            </View>
            <IconButton
              icon="close"
              label={`Retirer ${name}`}
              onPress={() => {
                onRemove(member.key);
                announceChange(`Plongeur retiré : ${name}`);
              }}
            />
          </View>
        );
      })}
      <FieldSlot form={form} field="team">
        <View style={[styles.add, styles.separated]}>
          <Button
            ref={buttonOf('team')}
            variant="secondary"
            icon="addDiver"
            label={ADD}
            spoken={spokenField({ label: ADD, ...issues })}
            onPress={() => {
              settle();
              onOpenPicker();
            }}
          />
          <FieldNote {...issues} />
        </View>
      </FieldSlot>
      {frequent.length === 0 ? null : (
        <View>
          <Text style={styles.frequent}>Fréquents</Text>
          <ChipGroup>
            {frequent.map((diver) => {
              const name = formatFullName(diver.member.firstName, diver.member.lastName);
              return (
                <Chip
                  key={diver.member.id}
                  onSurface
                  label={name}
                  spoken={`Ajouter ${name}`}
                  leading={<Icon name="add" />}
                  onPress={() => {
                    onAdd(memberOf(diver));
                    announceChange(`Plongeur ajouté : ${name}`);
                  }}
                />
              );
            })}
          </ChipGroup>
        </View>
      )}
      {menu}
    </View>
  );
}

/** Deleted elsewhere: the server does not say who it was. */
function MissingMember({ onRemove }: { onRemove: () => void }) {
  return (
    <View style={[styles.member, styles.separated]}>
      <MissingAvatar />
      <View style={styles.identity} accessible accessibilityLabel="Membre introuvable">
        <Text style={[styles.name, styles.missing]}>{MISSING_MEMBER_NAME}</Text>
      </View>
      <IconButton icon="close" label="Retirer le membre introuvable" onPress={onRemove} />
    </View>
  );
}

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  member: {
    minHeight: theme.size.cellTwoLines,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[2],
  },
  // The target of the level reaches the bottom of the row: all the rest is at its top.
  other: {
    alignItems: 'flex-start',
    paddingTop: theme.space[3],
    paddingBottom: 0,
  },
  separated: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
  identity: {
    flex: 1,
  },
  name: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
  },
  missing: {
    color: theme.color.danger,
  },
  level: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
  levelButton: {
    minHeight: theme.hitTarget,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.space[1],
    minWidth: theme.hitTarget,
  },
  add: {
    gap: theme.space[2],
    paddingVertical: theme.space[4],
  },
  frequent: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
});

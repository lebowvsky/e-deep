import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useNow } from '@/shared/lib/useNow';
import { Button } from '@/shared/ui/Button';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { Sheet, SheetCloseButton, SheetHeader } from '@/shared/ui/Sheet';
import { nativeTextVariant, theme } from '@/theme/theme';

import { differingFields, mainFields, writtenText, type VersionField } from '../conflictText';
import { useConflictChoice } from '../hooks/useConflictChoice';
import { useConflict, type DiveConflict } from '../hooks/useLogbook';
import type { LogbookDive } from '../toLoggedDive';

interface ConflictChoiceProps {
  session: SignedInSession;
  /** As the log shows it: the version of the server. */
  dive: LogbookDive;
  /** It takes the place of another content of the sheet. */
  isReplacing?: boolean;
  /** Decide later. */
  onClose: () => void;
  /** The choice is written; `isDeletion`: the dive has left the log. */
  onChosen: (isDeletion: boolean) => void;
}

/** Screen 62, in a sheet of its own. */
export function ConflictSheet(props: ConflictChoiceProps) {
  return (
    <Sheet onClose={props.onClose}>
      <ConflictChoice {...props} />
    </Sheet>
  );
}

/** « Deux versions différentes » (screen 62), the content of a sheet. */
export function ConflictChoice({
  session,
  dive,
  isReplacing = false,
  onClose,
  onChosen,
}: ConflictChoiceProps) {
  const { data: conflict, isError } = useConflict(session, dive.id);
  const isDeletion = conflict?.mine === null;
  // A failed read leaves the last one: nothing to choose from.
  const shown = isError ? undefined : conflict;
  const seen = { updatedAt: dive.updatedAt, writtenAt: shown?.writtenAt ?? null, isDeletion };
  const { reapply, keep } = useConflictChoice(session, () => onChosen(isDeletion));
  return (
    <>
      <SheetHeader title="Deux versions différentes" isReplacing={isReplacing}>
        <SheetCloseButton spoken="Fermer, décider plus tard" onPress={onClose} />
      </SheetHeader>
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        {isError ? <Text style={styles.text}>Ta version n’a pas pu être lue.</Text> : null}
        {shown === null ? <Text style={styles.text}>Il n’y a plus rien à choisir.</Text> : null}
        {shown ? <Versions dive={dive} conflict={shown} /> : null}
      </ScrollView>
      {shown ? (
        <SafeAreaView edges={FOOTER_EDGES} style={styles.footer}>
          <Text style={styles.reassurance}>Rien n’est perdu tant que tu n’as pas choisi.</Text>
          <Button
            label={isDeletion ? 'Supprimer quand même' : 'Réappliquer ma version'}
            onPress={() => reapply(dive.id, seen)}
          />
          <Button
            variant="secondary"
            label="Garder la version du serveur"
            onPress={() => keep(dive.id, seen)}
          />
        </SafeAreaView>
      ) : null}
    </>
  );
}

function Versions({ dive, conflict }: { dive: LogbookDive; conflict: DiveConflict }) {
  const now = useNow();
  const { mine, writtenAt, givenLevels } = conflict;
  const fields =
    mine === null
      ? { server: mainFields(dive), mine: [] }
      : differingFields(dive, mine, givenLevels);
  const happened =
    mine === null
      ? 'a été modifiée ailleurs, alors que tu l’as supprimée ici.'
      : 'a été modifiée ailleurs pendant que tu la modifiais ici.';
  const isSame = mine !== null && fields.mine.length === 0;
  const shown = isSame
    ? 'Aucune différence à afficher.'
    : 'Seuls les champs différents sont affichés.';
  const rest = `${happened}${mine === null ? '' : ` ${shown}`}`;
  return (
    <>
      <Text
        style={styles.text}
        accessibilityLabel={`La plongée ${dive.number}, ${dive.site.name}, ${rest}`}
      >
        La plongée n° {dive.number}, {dive.site.name}, {rest}
      </Text>
      <Version
        icon="server"
        title="Version du serveur"
        written={writtenText('Modifiée', new Date(dive.updatedAt), now)}
        fields={fields.server}
      />
      <Version
        icon="device"
        title="Ma version"
        written={
          writtenAt === null
            ? null
            : writtenText(mine === null ? 'Supprimée' : 'Modifiée', new Date(writtenAt), now)
        }
        fields={fields.mine}
      >
        {mine === null ? (
          <View style={styles.field}>
            <Text style={styles.value}>Plongée supprimée</Text>
          </View>
        ) : null}
      </Version>
    </>
  );
}

interface VersionProps {
  icon: IconName;
  title: string;
  written: { text: string; spoken: string } | null;
  fields: readonly VersionField[];
  children?: ReactNode;
}

function Version({ icon, title, written, fields, children }: VersionProps) {
  return (
    <View style={styles.version}>
      <View
        style={styles.head}
        accessible
        accessibilityRole="header"
        accessibilityLabel={written === null ? title : `${title}, ${written.spoken}`}
      >
        <Icon name={icon} size={theme.iconSize.xl} color={theme.color.textHigh} />
        <View style={styles.headTexts}>
          <Text style={styles.title}>{title}</Text>
          {written === null ? null : <Text style={styles.written}>{written.text}</Text>}
        </View>
      </View>
      {fields.map((field) => (
        <Field key={field.label} field={field} />
      ))}
      {children}
    </View>
  );
}

function Field({
  field: { label, value, note, spoken, measure, isMissing },
}: {
  field: VersionField;
}) {
  return (
    <View style={styles.field} accessible accessibilityLabel={spoken}>
      <Text style={styles.label}>{label}</Text>
      {measure === undefined ? (
        <Text style={[styles.value, isMissing === true && styles.missing]}>{value}</Text>
      ) : (
        <Text style={styles.figure}>
          {measure.figure}
          <Text style={styles.unit}> {measure.unit}</Text>
        </Text>
      )}
      {note === undefined ? null : <Text style={styles.label}>{note}</Text>}
    </View>
  );
}

const FOOTER_EDGES = ['bottom'] as const;

const styles = StyleSheet.create({
  body: { flex: 1 },
  content: {
    gap: theme.space[5],
    paddingTop: theme.space[2],
    paddingBottom: theme.space[5],
    paddingHorizontal: theme.space[5],
  },
  text: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  version: {
    paddingHorizontal: theme.space[4],
    paddingVertical: theme.space[1],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
  },
  headTexts: { flex: 1 },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  written: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  field: {
    gap: theme.space[1],
    paddingVertical: theme.space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
  label: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  value: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  missing: { color: theme.color.textLow },
  figure: {
    ...nativeTextVariant('metric'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  unit: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
  footer: {
    gap: theme.space[3],
    paddingTop: theme.space[3],
    paddingHorizontal: theme.space[5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
  reassurance: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
    textAlign: 'center',
  },
});

import { BOUNDS, type DiveFormSiteOption, type DiveFormValues } from '@e-deep/client/dive-form';
import { splitPlaceLabel } from '@e-deep/client/contracts';
import { capitalize, formatDiveCount, isSameText } from '@e-deep/client/format';
import { SITE_TYPES, type SiteType } from '@e-deep/client/model';
import { searchSites, SITE_TYPE_LABELS } from '@e-deep/client/sites';
import { useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chip, ChipGroup } from '@/shared/ui/Chip';
import { HighlightedText } from '@/shared/ui/HighlightedText';
import { Icon } from '@/shared/ui/Icon';
import { IconButton } from '@/shared/ui/IconButton';
import { Sheet, SheetCloseButton, SheetHeader } from '@/shared/ui/Sheet';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useCountAnnouncement } from '../../hooks/useCountAnnouncement';
import type { SiteChoices } from '../siteChoices';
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

type SiteValue = DiveFormValues['site'];

interface SitePickerProps {
  choices: SiteChoices;
  onChoose: (site: SiteValue) => void;
  onClose: () => void;
}

/** « Choisir un site » (screen 32), and the creation of one (screen 33). Mount it to open it. */
export function SitePicker({ choices, onChoose, onClose }: SitePickerProps) {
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
        <NewSite
          initialName={capitalize(query.trim())}
          lastPlace={choices.lastPlace}
          onBack={back}
          onCreate={onChoose}
        />
      ) : (
        <SiteSearch
          inputRef={search}
          isBack={isBack}
          sites={choices.sites}
          query={query}
          onQuery={setQuery}
          onChoose={({ id, name }) => onChoose({ id, name })}
          onCreate={() => setIsCreating(true)}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

const foundSites = (count: number) =>
  count > 1 ? `${count} sites trouvés` : `${count === 0 ? 'Aucun' : count} site trouvé`;

interface SiteSearchProps {
  inputRef: Ref<ComponentRef<typeof TextInput>>;
  /** From the creation, given up. */
  isBack: boolean;
  sites: readonly DiveFormSiteOption[];
  query: string;
  onQuery: (query: string) => void;
  onChoose: (site: DiveFormSiteOption) => void;
  onCreate: () => void;
  onClose: () => void;
}

function SiteSearch({
  inputRef,
  isBack,
  sites,
  query,
  onQuery,
  onChoose,
  onCreate,
  onClose,
}: SiteSearchProps) {
  const found = useMemo(() => searchSites(sites, query), [sites, query]);
  useCountAnnouncement(query, foundSites(found.length));
  const name = query.trim();
  // The very name of a site of the log: creating it again would split its dives in two.
  const isKnown = found.some((site) => isSameText(site.name, name));
  return (
    <>
      <SheetHeader title="Choisir un site" isReplacing={isBack}>
        <SheetCloseButton onPress={onClose} />
      </SheetHeader>
      <PickerSearch
        inputRef={inputRef}
        label="Rechercher un site"
        placeholder="Rechercher un site…"
        maxLength={BOUNDS.siteNameLength}
        query={query}
        onQuery={onQuery}
      />
      <FlatList
        style={styles.fill}
        contentContainerStyle={pickerStyles.list}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        data={found}
        keyExtractor={keyOf}
        ListHeaderComponent={
          found.length === 0 ? undefined : (
            <Text style={pickerStyles.listTitle} accessibilityRole="header">
              Mes sites
            </Text>
          )
        }
        renderItem={({ item }) => (
          <PickerRow
            leading={<PickerIcon name="site" />}
            spoken={[
              item.name,
              item.place?.replaceAll(' · ', ', '),
              item.diveCount === 0 ? 'aucune plongée' : formatDiveCount(item.diveCount),
            ]
              .filter((part) => part !== undefined)
              .join(', ')}
            title={
              <HighlightedText
                onSheet
                text={item.name}
                query={query}
                style={pickerStyles.rowTitle}
              />
            }
            detail={item.place}
            aside={<Text style={pickerStyles.rowAside}>{formatDiveCount(item.diveCount)}</Text>}
            onPress={() => onChoose(item)}
          />
        )}
        ListFooterComponent={
          isKnown ? undefined : (
            <PickerRow
              leading={<PickerIcon name="add" />}
              spoken={name === '' ? 'Créer un site' : `Créer le site ${capitalize(name)}`}
              title={
                <Text style={pickerStyles.rowTitle}>
                  {name === '' ? 'Créer un site' : `Créer le site « ${capitalize(name)} »`}
                </Text>
              }
              detail="Nom, région et type"
              onPress={onCreate}
            />
          )
        }
      />
    </>
  );
}

const keyOf = ({ id }: DiveFormSiteOption) => id;

interface NewSiteProps {
  initialName: string;
  lastPlace: string | null;
  onBack: () => void;
  onCreate: (site: SiteValue) => void;
}

const NAME_REQUIRED = 'Donne un nom au site.';

/** Nothing is written here: the site is saved with the dive. */
function NewSite({ initialName, lastPlace, onBack, onCreate }: NewSiteProps) {
  const [name, setName] = useState(initialName);
  const [place, setPlace] = useState(lastPlace ?? '');
  const [type, setType] = useState<SiteType | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [focused, setFocused] = useState<'name' | 'place' | null>(null);
  const nameInput = useRef<ComponentRef<typeof TextInput>>(null);
  useFirstFocus(nameInput);
  const placeInput = useRef<ComponentRef<typeof TextInput>>(null);

  const create = () => {
    if (name.trim() === '') {
      setError(NAME_REQUIRED);
      nameInput.current?.focus();
      announceError(NAME_REQUIRED);
      return;
    }
    onCreate({
      id: null,
      name: name.trim(),
      details: {
        ...splitPlaceLabel(place.trim() === '' ? null : place),
        area: null,
        latitude: null,
        longitude: null,
        type,
      },
    });
  };

  return (
    <>
      <SheetHeader
        title="Nouveau site"
        leading={
          <IconButton
            icon="back"
            label="Retour au choix du site"
            isRound={Platform.OS === 'ios'}
            onSheet
            onPress={onBack}
          />
        }
      >
        <SheetAction label="Créer" onPress={create} />
      </SheetHeader>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.form}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <InputField
          ref={nameInput}
          label="Nom"
          required
          error={error}
          value={name}
          onChangeText={(text) => {
            setName(text);
            setError(undefined);
          }}
          isActive={focused === 'name'}
          onFocus={() => setFocused('name')}
          onBlur={() => setFocused(null)}
          maxLength={BOUNDS.siteNameLength}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => placeInput.current?.focus()}
        />
        <InputField
          ref={placeInput}
          label="Région"
          hint={
            place !== '' && place === lastPlace
              ? 'Comme ta dernière plongée, modifiable'
              : undefined
          }
          value={place}
          onChangeText={setPlace}
          isActive={focused === 'place'}
          onFocus={() => setFocused('place')}
          onBlur={() => setFocused(null)}
          maxLength={BOUNDS.siteNameLength}
          returnKeyType="done"
        />
        <View>
          <Text style={styles.typeTitle}>Type (facultatif)</Text>
          <ChipGroup>
            {SITE_TYPES.map((option) => (
              <Chip
                key={option}
                onSheet
                label={SITE_TYPE_LABELS[option]}
                selected={type === option}
                onPress={() => setType(type === option ? null : option)}
              />
            ))}
          </ChipGroup>
        </View>
        <View style={styles.position}>
          <Icon name="site" size={theme.iconSize.xl} />
          <Text style={styles.positionText}>Position à préciser sur le web</Text>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  form: {
    gap: theme.space[4],
    paddingTop: theme.space[3],
    paddingBottom: theme.space[7],
    paddingHorizontal: theme.space[5],
  },
  typeTitle: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
  position: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
  },
  positionText: {
    ...nativeTextVariant('secondary'),
    flexShrink: 1,
    color: theme.color.textMed,
  },
});

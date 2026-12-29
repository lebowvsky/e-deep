import { BOUNDS, type DiveFormSiteOption, type DiveFormValues } from '@e-deep/client/dive-form';
import { splitPlaceLabel } from '@e-deep/client/contracts';
import { capitalize, formatDiveCount, isSameText } from '@e-deep/client/format';
import { SITE_TYPES, type SiteType } from '@e-deep/client/model';
import { searchSites, SITE_TYPE_LABELS } from '@e-deep/client/sites';
import { useMemo, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Chip, ChipGroup } from '@/shared/ui/Chip';
import { HighlightedText } from '@/shared/ui/HighlightedText';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { IconButton } from '@/shared/ui/IconButton';
import { Sheet, SheetCloseButton, SheetHeader } from '@/shared/ui/Sheet';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useCountAnnouncement } from '../../hooks/useCountAnnouncement';
import type { SiteChoices } from '../siteChoices';
import { InputField } from './Field';

type SiteValue = DiveFormValues['site'];

interface SitePickerProps {
  choices: SiteChoices;
  onChoose: (site: SiteValue) => void;
  onClose: () => void;
}

/** Android opens no keyboard for a window that does not have the focus yet, even once shown. */
const KEYBOARD_DELAY_MS = 150;

/** « Choisir un site » (screen 32), and the creation of one (screen 33). Mount it to open it. */
export function SitePicker({ choices, onChoose, onClose }: SitePickerProps) {
  const [query, setQuery] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  const back = () => setIsCreating(false);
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
  sites: readonly DiveFormSiteOption[];
  query: string;
  onQuery: (query: string) => void;
  onChoose: (site: DiveFormSiteOption) => void;
  onCreate: () => void;
  onClose: () => void;
}

function SiteSearch({
  inputRef,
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
      <SheetHeader title="Choisir un site">
        <SheetCloseButton onPress={onClose} />
      </SheetHeader>
      <View style={styles.search}>
        <Icon name="search" size={theme.iconSize.xl} />
        <TextInput
          ref={inputRef}
          accessibilityLabel="Rechercher un site"
          value={query}
          onChangeText={onQuery}
          placeholder="Rechercher un site…"
          placeholderTextColor={theme.color.textLow}
          cursorColor={theme.color.accent}
          selectionColor={theme.color.accent}
          keyboardAppearance="dark"
          autoCorrect={false}
          maxLength={BOUNDS.siteNameLength}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {query === '' ? null : (
          <IconButton icon="close" label="Effacer la recherche" onPress={() => onQuery('')} />
        )}
      </View>
      <FlatList
        style={styles.fill}
        contentContainerStyle={styles.list}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        data={found}
        keyExtractor={keyOf}
        ListHeaderComponent={
          found.length === 0 ? undefined : (
            <Text style={styles.listTitle} accessibilityRole="header">
              Mes sites
            </Text>
          )
        }
        renderItem={({ item }) => (
          <Row
            icon="site"
            spoken={[
              item.name,
              item.place?.replaceAll(' · ', ', '),
              item.diveCount === 0 ? 'aucune plongée' : formatDiveCount(item.diveCount),
            ]
              .filter((part) => part !== undefined)
              .join(', ')}
            title={
              <HighlightedText onSheet text={item.name} query={query} style={styles.rowTitle} />
            }
            detail={item.place}
            aside={formatDiveCount(item.diveCount)}
            onPress={() => onChoose(item)}
          />
        )}
        ListFooterComponent={
          isKnown ? undefined : (
            <Row
              icon="add"
              spoken={name === '' ? 'Créer un site' : `Créer le site ${capitalize(name)}`}
              title={
                <Text style={styles.rowTitle}>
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

interface RowProps {
  icon: IconName;
  spoken: string;
  title: ReactNode;
  detail: string | null;
  aside?: string;
  onPress: () => void;
}

function Row({ icon, spoken, title, detail, aside, onPress }: RowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      android_ripple={RIPPLE}
      style={styles.row}
      onPress={onPress}
    >
      <View style={styles.rowIcon}>
        <Icon name={icon} size={theme.iconSize.lg} color={theme.color.textHigh} />
      </View>
      <View style={styles.rowTexts}>
        {title}
        {detail === null ? null : <Text style={styles.rowDetail}>{detail}</Text>}
      </View>
      {aside === undefined ? null : <Text style={styles.rowAside}>{aside}</Text>}
    </Pressable>
  );
}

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
  const placeInput = useRef<ComponentRef<typeof TextInput>>(null);

  const create = () => {
    if (name.trim() === '') {
      setError(NAME_REQUIRED);
      nameInput.current?.focus();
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
      />
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.form}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <InputField
          ref={nameInput}
          autoFocus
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
      {/* Drawn in the header, read last. */}
      <View style={styles.createArea} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          android_ripple={RIPPLE}
          style={styles.create}
          onPress={create}
        >
          <Text style={styles.createLabel}>Créer</Text>
        </Pressable>
      </View>
    </>
  );
}

const RIPPLE = { color: theme.ripple };

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[2],
    minHeight: theme.size.search,
    marginTop: theme.space[2],
    marginHorizontal: theme.space[5],
    paddingLeft: theme.tilePad,
    borderRadius: theme.radius.pill,
    outlineWidth: theme.size.avatarRing,
    outlineColor: theme.color.textHigh,
    backgroundColor: theme.color.surface1,
  },
  searchInput: {
    ...nativeTextVariant('body'),
    lineHeight: undefined,
    flex: 1,
    minHeight: theme.size.search,
    color: theme.color.textHigh,
  },
  list: {
    paddingTop: theme.space[4],
    paddingBottom: theme.space[7],
    paddingHorizontal: theme.space[5],
  },
  listTitle: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
  row: {
    minHeight: theme.size.cellTwoLines,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[2],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.lineStrong,
  },
  rowIcon: {
    width: theme.size.avatarLg,
    height: theme.size.avatarLg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  rowTexts: {
    flex: 1,
  },
  rowTitle: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
  },
  rowDetail: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
  },
  rowAside: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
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
  createArea: {
    position: 'absolute',
    // The top of the header, under the grabber of iOS.
    top: Platform.OS === 'ios' ? theme.space[5] : theme.space[2],
    right: theme.space[5],
  },
  create: {
    minHeight: theme.hitTarget,
    justifyContent: 'center',
    paddingHorizontal: theme.space[5],
    borderRadius: theme.radius.pill,
    overflow: 'hidden',
    backgroundColor: theme.color.accent,
  },
  createLabel: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.accentInk,
  },
});

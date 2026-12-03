import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { FormField } from '@/shared/ui/FormField';
import { Switch } from '@/shared/ui/Switch';
import { TextInput } from '@/shared/ui/TextInput';
import { useToast } from '@/shared/ui/Toast';
import { useSaveHandle } from '../../hooks/useConnectionActions';
import {
  DISCOVERABLE_HINT,
  DISCOVERABLE_ON_HINT,
  HANDLE_ERROR_MESSAGES,
  HANDLE_HINT,
  handleErrorOf,
  isValidHandle,
  normalizeHandle,
  type HandleError,
} from '../../lib/handle';
import type { HandleProfile } from '../../types';
import { SectionCard } from '../SectionCard';
import styles from './HandleSettings.module.scss';

const SAVE_FAILED = 'Le pseudo n’a pas pu être enregistré. Réessaie.';

export interface HandleSettingsProps {
  /** The stored values (`/me`). Mount it again (`key`) when they change elsewhere. */
  profile: HandleProfile;
  className?: string | undefined;
}

/**
 * « Mon pseudo » (connections.jsx · HandleCard): the pseudo, and « Me rendre trouvable », off by
 * default and out of reach without a stored pseudo (D77).
 */
export function HandleSettings({ profile, className }: HandleSettingsProps) {
  const { notify } = useToast();
  const save = useSaveHandle();
  const [typed, setTyped] = useState(profile.handle ?? '');
  const [localError, setLocalError] = useState<HandleError | null>(null);
  const apiError = handleErrorOf(save.error);
  const fieldError = localError ?? (apiError === 'requires-handle' ? null : apiError);
  // The switch shows the value being saved, then the stored one.
  const discoverable =
    save.isPending && save.variables ? save.variables.discoverable : profile.discoverable;

  const submit = () => {
    const handle = normalizeHandle(typed);
    if (handle !== '' && !isValidHandle(handle)) {
      setLocalError('pattern');
      return;
    }
    setLocalError(null);
    save.mutate(
      handle === ''
        ? { handle: null, discoverable: false }
        : { handle, discoverable: profile.discoverable },
      {
        onSuccess: (stored) => {
          setTyped(stored.handle ?? '');
          notify(stored.handle === null ? 'Pseudo retiré' : 'Pseudo enregistré');
        },
      },
    );
  };

  const toggle = (next: boolean) => {
    setLocalError(null);
    save.mutate(
      { handle: profile.handle, discoverable: next },
      {
        onSuccess: (stored) =>
          notify(
            stored.discoverable
              ? 'Tu es trouvable par ton pseudo'
              : 'Tu n’es plus trouvable par ton pseudo',
          ),
      },
    );
  };

  return (
    <SectionCard titleId="buddies-handle-title" title="Mon pseudo" className={className}>
      <div className={styles.body}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!save.isPending) submit();
          }}
        >
          <FormField
            label="Pseudo"
            hint={HANDLE_HINT}
            error={
              fieldError
                ? HANDLE_ERROR_MESSAGES[fieldError]
                : save.isError && apiError === null
                  ? SAVE_FAILED
                  : undefined
            }
          >
            <TextInput
              prefix="@"
              font="mono"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={31}
              value={typed}
              readOnly={save.isPending}
              onChange={(event) => setTyped(event.target.value)}
              end={
                <Button
                  type="submit"
                  className={styles.save}
                  aria-busy={save.isPending || undefined}
                >
                  Enregistrer
                </Button>
              }
            />
          </FormField>
        </form>
        <Switch
          checked={discoverable}
          onCheckedChange={toggle}
          disabled={profile.handle === null || save.isPending}
          label="Me rendre trouvable"
          hint={
            apiError === 'requires-handle'
              ? HANDLE_ERROR_MESSAGES['requires-handle']
              : discoverable
                ? DISCOVERABLE_ON_HINT
                : DISCOVERABLE_HINT
          }
        />
      </div>
    </SectionCard>
  );
}

import type { DiverSearchResult } from '@e-deep/shared';
import type { RefObject } from 'react';
import { avatarColorOf } from '@/shared/lib/avatarColor';
import { formatInitials } from '@e-deep/client/format';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { FormField } from '@/shared/ui/FormField';
import { LiveRegion } from '@/shared/ui/LiveRegion';
import { TextInput } from '@/shared/ui/TextInput';
import { useHandleSearch } from '../../hooks/useHandleSearch';
import { diverName } from '../../lib/contacts';
import { HANDLE_ERROR_MESSAGES } from '../../lib/handle';
import { NO_RESULT, TOO_MANY_ATTEMPTS } from '../../lib/messages';
import styles from './HandleSearch.module.scss';

export const SEARCH_HINT =
  'Pseudo exact. Seuls les plongeurs qui se sont rendus trouvables apparaissent.';

export interface HandleSearchProps {
  /** The field, focused when the search opens in a sheet. */
  inputRef?: RefObject<HTMLInputElement | null>;
}

interface ResultActionProps {
  result: DiverSearchResult;
  sending: boolean;
  onSend: () => void;
}

function ResultAction({ result, sending, onSend }: ResultActionProps) {
  switch (result.connection) {
    case 'none':
      return (
        <Button
          aria-disabled={sending || undefined}
          aria-busy={sending || undefined}
          onClick={sending ? undefined : onSend}
        >
          Envoyer une demande
        </Button>
      );
    // aria-disabled, not disabled: « Envoyer une demande » becomes « Demande envoyée » under the
    // focus, which a disabled button would drop.
    case 'sent':
      return <Button aria-disabled>Demande envoyée</Button>;
    case 'received':
      return <Button aria-disabled>Demande reçue</Button>;
    case 'accepted':
      return <Button aria-disabled>Déjà connectés</Button>;
  }
}

/**
 * « Ajouter par pseudo » (connections.jsx · SearchCard): an exact pseudo, the result in a status
 * region mounted once. The same message whether nobody has the pseudo, is not findable, has
 * blocked the diver or is the diver (D77).
 */
export function HandleSearch({ inputRef }: HandleSearchProps) {
  const search = useHandleSearch();
  const { outcome } = search;
  return (
    <div className={styles.root}>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          search.submit();
        }}
      >
        <FormField
          label={<span className={styles.srOnly}>Pseudo à rechercher</span>}
          hint={SEARCH_HINT}
          error={outcome.kind === 'invalid' ? HANDLE_ERROR_MESSAGES.pattern : undefined}
          className={styles.field}
        >
          <TextInput
            ref={inputRef}
            prefix="@"
            font="mono"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            value={search.typed}
            onChange={(event) => search.setTyped(event.target.value)}
            end={
              <Button
                type="submit"
                variant="primary"
                className={styles.submit}
                aria-busy={outcome.kind === 'searching' || undefined}
              >
                Rechercher
              </Button>
            }
          />
        </FormField>
      </form>
      <LiveRegion className={styles.status}>
        {outcome.kind === 'found' && (
          <div className={styles.result}>
            <Avatar
              initials={formatInitials(
                outcome.result.diver.firstName,
                outcome.result.diver.lastName,
              )}
              src={outcome.result.diver.avatarUrl ?? undefined}
              color={avatarColorOf(outcome.result.diver.id)}
            />
            <div className={styles.resultText}>
              <p className={styles.resultName}>{diverName(outcome.result.diver)}</p>
              {search.submitted && <p className={styles.resultHandle}>@{search.submitted}</p>}
            </div>
            <ResultAction
              result={outcome.result}
              sending={search.sending}
              onSend={() => search.sendRequest(outcome.result.diver.id)}
            />
          </div>
        )}
        {outcome.kind === 'found' && search.requestError && (
          <p className={styles.message}>{search.requestError}</p>
        )}
        {outcome.kind === 'none' && <p className={styles.message}>{NO_RESULT}</p>}
        {outcome.kind === 'throttled' && <p className={styles.message}>{TOO_MANY_ATTEMPTS}</p>}
        {outcome.kind === 'error' && (
          <p className={styles.message}>La recherche n’a pas abouti. Réessaie.</p>
        )}
      </LiveRegion>
    </div>
  );
}

import { useToast } from '@/shared/ui/Toast';
import { copyText } from '@/shared/lib/clipboard';
import { cx } from '@/shared/lib/classNames';
import { Button } from '@/shared/ui/Button';
import { COPY_FAILED } from '../../lib/messages';
import styles from './InviteLinkBox.module.scss';

export interface InviteLinkBoxProps {
  url: string;
  className?: string | undefined;
}

/**
 * The invitation link, always shown and copyable (connections.jsx · InviteLink): the whole link in
 * a read-only mono field, cut at its start (« …/invite/… »), selected on focus to be copied by
 * hand; « Copier le lien » with a toast « Lien copié ».
 */
export function InviteLinkBox({ url, className }: InviteLinkBoxProps) {
  const { notify } = useToast();
  const copy = async () => notify((await copyText(url)) ? 'Lien copié' : COPY_FAILED);
  return (
    <div className={cx(styles.root, className)}>
      <input
        className={styles.link}
        readOnly
        value={url}
        aria-label="Lien d’invitation"
        onFocus={(event) => event.currentTarget.select()}
      />
      <Button icon="copy" onClick={() => void copy()}>
        Copier le lien
      </Button>
    </div>
  );
}

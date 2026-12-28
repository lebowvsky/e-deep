import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';

/** The local log cannot be read (words of the « Données illisibles » screen). */
export function UnreadableLog({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      icon="warning"
      title="Données illisibles"
      message="Les données de l’app sur cet appareil n’ont pas pu être lues. Réessaie, ou déconnecte-toi pour repartir de zéro."
    >
      <Button label="Réessayer" onPress={onRetry} />
    </EmptyState>
  );
}

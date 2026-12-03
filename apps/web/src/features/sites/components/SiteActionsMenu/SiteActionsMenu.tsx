import { Menu, type MenuAction } from '@/shared/ui/Menu';

export type SiteAction = MenuAction;

export interface SiteActionsMenuProps {
  actions: readonly SiteAction[];
  className?: string | undefined;
}

/** « … » of the site page (sites.jsx · SiteDetailDesktop): the shared `Menu`, bare on phones. */
export function SiteActionsMenu({ actions, className }: SiteActionsMenuProps) {
  return (
    <Menu
      actions={actions}
      triggerLabel="Plus d’actions"
      menuLabel="Actions du site"
      className={className}
    />
  );
}

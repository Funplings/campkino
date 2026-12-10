import type { ReactNode } from 'react';
import { IconTile, type IconName } from '@tangible/ui';
import './EmptyState.css';

export interface EmptyStateProps {
  icon: IconName;
  /** `danger` for errors; otherwise the tile stays neutral */
  tone?: 'neutral' | 'danger';
  title: string;
  description?: string;
  /** One way forward: create the first one, clear the search, try again */
  action?: ReactNode;
}

/**
 * What a list or table shows when it has nothing to show, and why: nothing
 * yet, nothing matching, or something went wrong. The tile is decorative,
 * since the title says what's happening. The title is plain text, not a
 * heading: it sits inside a table, not in the page's outline.
 *
 * From the Tangible UI pattern "Shared: Empty state".
 */
export function EmptyState({ icon, tone = 'neutral', title, description, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <IconTile icon={icon} size="lg" shape="circle" theme={tone === 'danger' ? 'danger' : 'secondary'} />
      <div className="empty-state__copy">
        <p className="empty-state__title">{title}</p>
        {description && <p className="empty-state__description">{description}</p>}
      </div>
      {action}
    </div>
  );
}

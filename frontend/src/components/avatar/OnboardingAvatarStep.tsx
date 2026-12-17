import React from 'react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state/InlineError';
import { SectionLoading } from '@/components/ui/state';
import { AvatarDressingRoom } from '@/components/avatar/AvatarDressingRoom';
import { useOwnAvatar } from '@/hooks/api/useAvatar';
import type { AvatarCatalogReady } from '@/lib/api/avatar';

interface AvatarStepProps {
  catalog: AvatarCatalogReady;
  onDone: () => void;
}

/**
 * The dressing room opens already dressed in the catalog's default look, so the one
 * button on it saves that look and moves on. It is the only way forward (Q-DESK-825); a
 * refused save shows its reason and leaves Continue usable so she can try again.
 */
export const AvatarStep: React.FC<AvatarStepProps> = ({ catalog, onDone }) => {
  const own = useOwnAvatar(true);
  if (own.isLoading) return <SectionLoading label="Opening the dressing room" />;
  if (own.isError || !own.data) {
    return (
      <div className="avatar-step__problem">
        <InlineError message="Couldn't open the dressing room." />
        <Button type="button" variant="outline" size="sm" onClick={() => void own.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <AvatarDressingRoom
      catalog={catalog}
      own={own.data}
      compact
      saveLabel="Continue"
      onSaved={onDone}
    />
  );
};

/**
 * AvatarPage (Equoria-e31ko.1; design draft U-05, U-07, D-13): the dressing room at
 * /avatar. While the catalog is not ready the page says so plainly and offers nothing:
 * no figure, no options, no broken art.
 */

import { PageContainer } from '@/components/layout/PageContainer';
import PageHeader from '@/components/layout/PageHeader';
import { SectionLoading, ErrorState } from '@/components/ui/state';
import { AvatarDressingRoom } from '@/components/avatar/AvatarDressingRoom';
import { useAvatarCatalog, useOwnAvatar } from '@/hooks/api/useAvatar';
import { userMessageFor } from '@/lib/http/userMessage';

const AvatarPage = () => {
  const catalog = useAvatarCatalog();
  const ready = catalog.data?.ready === true;
  const own = useOwnAvatar(ready);

  let body;
  if (catalog.isLoading || (ready && own.isLoading)) {
    body = <SectionLoading label="Opening the dressing room" />;
  } else if (catalog.isError || own.isError) {
    const { title, message, retryable } = userMessageFor(catalog.error ?? own.error);
    body = (
      <ErrorState
        title={title}
        message={message}
        retry={
          retryable
            ? {
                label: 'Try Again',
                onClick: () => {
                  void (catalog.isError ? catalog.refetch() : own.refetch());
                },
              }
            : undefined
        }
      />
    );
  } else if (catalog.data?.ready === true && own.data) {
    body = <AvatarDressingRoom catalog={catalog.data} own={own.data} />;
  } else {
    body = (
      <p className="avatar-page__closed" data-testid="avatar-closed">
        The dressing room isn&apos;t open yet
      </p>
    );
  }

  return (
    <div className="avatar-page">
      <PageContainer variant="narrow" padded={false} className="avatar-page__container">
        <PageHeader
          title="Dressing room"
          subtitle="Who rides into Equoria?"
          className="avatar-page__header"
        />
        {body}
      </PageContainer>
    </div>
  );
};

export default AvatarPage;

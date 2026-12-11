/**
 * CrestWorkshopPage (Equoria-e31ko.2; design draft CU-07, CD-14): the crest workshop at
 * /profile/crest. While the catalog is not ready the page says so plainly and offers
 * nothing: no banner, no choices, no broken art, and no request for her own crest.
 */

import { PageContainer } from '@/components/layout/PageContainer';
import PageHeader from '@/components/layout/PageHeader';
import { SectionLoading, ErrorState } from '@/components/ui/state';
import { CrestWorkshop } from '@/components/crest/CrestWorkshop';
import { useCrestCatalog, useOwnCrest } from '@/hooks/api/useCrest';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/crest.css';

const CrestWorkshopPage = () => {
  const catalog = useCrestCatalog();
  const ready = catalog.data?.ready === true;
  const own = useOwnCrest(ready);

  let body;
  if (catalog.isLoading || (ready && own.isLoading)) {
    body = <SectionLoading label="Opening the workshop" />;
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
    body = <CrestWorkshop catalog={catalog.data} own={own.data} />;
  } else {
    body = (
      <p className="crest-page__closed" data-testid="crest-closed">
        The crest workshop isn&apos;t open yet
      </p>
    );
  }

  return (
    <div className="crest-page">
      <PageContainer variant="narrow" padded={false} className="crest-page__container">
        <PageHeader
          title="Crest workshop"
          subtitle="Raise your stable's colors"
          className="crest-page__header"
        />
        {body}
      </PageContainer>
    </div>
  );
};

export default CrestWorkshopPage;

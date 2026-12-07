import { Suspense } from "react";
import { EmailTemplatesPage } from "../../components/email-templates-page";
import { PageLoading } from "../../components/page-loading";

export default function CreateEmailTemplateRoute() {
  return (
    <Suspense
      fallback={<PageLoading label="Loading template editor" variant="simple" />}
    >
      <EmailTemplatesPage routeMode="create" />
    </Suspense>
  );
}

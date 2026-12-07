import { Suspense } from "react";
import { EmailTemplatesPage } from "../../components/email-templates-page";
import { PageLoading } from "../../components/page-loading";

export default function CreateEmailTemplateRoute() {
  return (
    <Suspense
      fallback={
        <PageLoading
          className="template-editor-loading"
          label="Loading template editor"
          variant="simple"
        />
      }
    >
      <EmailTemplatesPage routeMode="create" />
    </Suspense>
  );
}

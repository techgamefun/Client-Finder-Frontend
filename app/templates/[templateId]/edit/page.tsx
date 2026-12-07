import { Suspense } from "react";
import { EmailTemplatesPage } from "../../../components/email-templates-page";
import { PageLoading } from "../../../components/page-loading";

export default async function EditEmailTemplateRoute({
  params,
}: {
  params: Promise<{ templateId: string }>;
}) {
  const { templateId } = await params;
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
      <EmailTemplatesPage routeMode="edit" routeTemplateId={templateId} />
    </Suspense>
  );
}

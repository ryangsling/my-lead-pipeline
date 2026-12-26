import { z } from "zod";
import { errorResponse, fieldErrors, withAdmin } from "@/lib/api";
import { createWorkspace, listWorkspaces, workspaceInput } from "@/lib/workspaces";

export const GET = withAdmin(async () => Response.json({ workspaces: await listWorkspaces() }));

export const POST = withAdmin(async (_admin, request: Request) => {
  const parsed = workspaceInput.extend({templateId:z.uuid().optional()}).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(422, "Invalid workspace", fieldErrors(parsed.error));
  const {templateId, ...input} = parsed.data;
  const result = await createWorkspace(input, templateId);
  if ("fields" in result) return errorResponse(422, "Invalid workspace", result.fields);
  return Response.json({ workspace: result.workspace }, { status: 201 });
});

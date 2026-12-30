import { after } from "next/server";
import { handleTool } from "@/lib/cartesia/tools";

export async function POST(request: Request, { params }: RouteContext<"/api/cartesia/[agent]/tools/[name]">) {
  const { agent, name } = await params;
  return handleTool(request, agent, name, after);
}

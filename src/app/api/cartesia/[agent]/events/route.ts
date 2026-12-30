import { after } from "next/server";
import { handleEvent } from "@/lib/cartesia/events";

export async function POST(request: Request, { params }: RouteContext<"/api/cartesia/[agent]/events">) {
  return handleEvent(request, (await params).agent, after);
}

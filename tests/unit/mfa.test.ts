import { beforeEach, expect, it, vi } from "vitest";
import { verify } from "@/app/mfa/actions";

const mocks = vi.hoisted(() => ({
  factors: [] as { id:string; status:string; factor_type:string }[],
  enroll: vi.fn(), challengeAndVerify: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  adminIdentity: async () => ({user: { factors:mocks.factors }, supabase:{auth:{mfa:mocks}}}),
}));
vi.mock("next/navigation", () => ({redirect: () => { throw new Error("verified redirect"); }}));
const factor = {id:"one",status:"verified",factor_type:"totp"};
function attempt(id:string) {
  const form = new FormData();
  form.set("factor",id);
  form.set("code","000000");
  return verify(form);
}
beforeEach(()=>{
  vi.clearAllMocks();
  mocks.factors.length=0;
});

it("offers first enrollment and checks the pending factor",async()=>{
  mocks.enroll.mockResolvedValue({data:{id:"one",totp:{qr_code:"mock"}}});
  const form=new FormData();
  form.set("setup","yes");
  expect(await verify(form)).toEqual({qr:"mock",id:"one"});
  mocks.factors.push({...factor,status:"unverified"});
  mocks.challengeAndVerify.mockResolvedValue({error:null});
  await expect(attempt("one")).rejects.toThrow("verified redirect");
});

it("blocks re-enrollment and unverified factors after setup, and rejects a failed challenge",async()=>{
  mocks.factors.push(factor,{...factor,id:"two",status:"unverified"});
  const form=new FormData();
  form.set("setup","yes");
  expect((await verify(form)).error).toBeTruthy();
  expect(mocks.enroll).not.toHaveBeenCalled();
  expect((await attempt("two")).error).toBeTruthy();
  expect(mocks.challengeAndVerify).not.toHaveBeenCalled();
  mocks.challengeAndVerify.mockResolvedValue({error:{}});
  expect((await attempt("one")).error).toBeTruthy();
});

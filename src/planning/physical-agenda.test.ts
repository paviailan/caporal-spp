import {describe,it,expect,vi} from "vitest";
import {validateAgendaSlot,validateAgendaDate,agendaMaximumDate,PHYSICAL_AGENDA_CATEGORIES} from "./physical-agenda";
import {parsePhysicalAction,createCandidatePhysicalPracticeService} from "./candidate-physical-practice-service";
const prep="21000000-0000-4000-8000-000000000001",slotId="25000000-0000-4000-8000-000000000001",today="2026-12-31";
const slot={category:"swim",scheduledOn:today,durationMinutes:30};
describe("optional personal physical agenda",()=>{
 it("validates only explicit bounded personal slots and date horizon",()=>{
  expect(Object.keys(PHYSICAL_AGENDA_CATEGORIES)).toEqual(["swim","endurance","ppa","technique","recovery"]);
  expect(validateAgendaSlot(slot)).toEqual(slot);
  expect(agendaMaximumDate(today)).toBe("2027-06-29");
  expect(()=>validateAgendaDate(validateAgendaSlot({...slot,scheduledOn:"2027-06-29"}),today)).not.toThrow();
  for(const scheduledOn of ["2026-12-30","2027-06-30"])expect(()=>validateAgendaDate(validateAgendaSlot({...slot,scheduledOn}),today)).toThrow();
  for(const invalid of [{...slot,scheduledOn:"2027-02-29"},{...slot,durationMinutes:4},{...slot,durationMinutes:181},{...slot,durationMinutes:5.1},{...slot,durationMinutes:"30"},{...slot,category:"max-test"},{...slot,intensity:"max"},{...slot,weight:70},{...slot,medication:"anything"}])expect(()=>validateAgendaSlot(invalid)).toThrow();
 });
 it("parses strict versioned create, edit and status without accepting user IDs or scores",()=>{
  const create={action:"agenda-create",preparationId:prep,expectedVersion:2,slot};
  const edit={...create,action:"agenda-edit",slotId,expectedSlotVersion:1};
  const state={action:"agenda-status",preparationId:prep,expectedVersion:2,slotId,expectedSlotVersion:2,status:"completed"};
  for(const a of [create,edit,state,{...state,status:"cancelled"}])expect(parsePhysicalAction(a)).toEqual(a);
  for(const a of [{...create,candidateId:prep},{...create,expectedVersion:0},{...create,slot:{...slot,score:20}},{...edit,expectedSlotVersion:0},{...edit,slotId:"other"},{...state,status:"planned"},{...state,durationMinutes:60},{...state,actualDurationMinutes:45}])expect(()=>parsePhysicalAction(a)).toThrow();
 });
 it("requires authenticated caller before attempting storage, using the caller as scope",async()=>{
  const workspace=vi.fn().mockResolvedValue({enabled:true});
  const action={action:"agenda-create",preparationId:prep,expectedVersion:1,slot};
  const anon=createCandidatePhysicalPracticeService({authenticator:{getAuthenticatedUserId:async()=>null},repository:{workspace}});
  expect((await anon.performAction(action)).status).toBe(401);expect(workspace).not.toHaveBeenCalled();
  const candidate="11000000-0000-4000-8000-000000000001";
  const service=createCandidatePhysicalPracticeService({authenticator:{getAuthenticatedUserId:async()=>candidate},repository:{workspace}});
  expect((await service.performAction(action)).status).toBe(200);expect(workspace).toHaveBeenCalledWith(candidate,action);
 });
});

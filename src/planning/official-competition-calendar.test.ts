import {describe,it,expect} from "vitest";
import {CAPORAL_2027,parisCalendarDate,upcomingCaporalDate} from "./official-competition-calendar";
describe("official 2027 competition date suggestion",()=>{
 it("offers the sourced first external exam date and registration context",()=>{
  const date=upcomingCaporalDate("2027-01-01");expect(date?.firstExamDate).toBe("2027-11-25");expect(date?.showEarlyRegistration).toBe(true);expect(date?.orderUrl).toContain("legifrance.gouv.fr");expect(date?.calendarUrl).toContain("securite-civile.interieur.gouv.fr");
 });
 it("hides expired registration context and never suggests a past/same-day exam",()=>{
  expect(upcomingCaporalDate("2027-02-10")?.showEarlyRegistration).toBe(true);expect(upcomingCaporalDate("2027-02-11")?.showEarlyRegistration).toBe(false);expect(upcomingCaporalDate("2027-11-24")?.firstExamDate).toBe(CAPORAL_2027.firstExamDate);expect(upcomingCaporalDate("2027-11-25")).toBeNull();expect(upcomingCaporalDate("2028-01-01")).toBeNull();expect(upcomingCaporalDate("")).toBeNull();
 });
 it("uses the French local calendar across midnight and daylight saving",()=>{expect(parisCalendarDate(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");expect(parisCalendarDate(new Date("2027-07-01T22:30:00Z"))).toBe("2027-07-02")});
});

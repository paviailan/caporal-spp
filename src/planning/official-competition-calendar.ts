/** National date for the two external Caporal SPP tracks, not the internal
 * professional examination. Always keep an explicit source and check date.
 * Do not change any candidate's selected date automatically. */
export const CAPORAL_2027 = Object.freeze({
 year:2027,
 firstExamDate:"2027-11-25",
 checkedAt:"2027-01-01",
 orderUrl:"https://www.legifrance.gouv.fr/jorf/id/JORFARTI000053980991",
 calendarUrl:"https://www.securite-civile.interieur.gouv.fr/sengager/devenir-sapeur-pompier-professionnel/calendrier-des-concours-et-examens-professionnels-de-sapeurs-pompiers",
 earlyRegistrationStart:"2027-01-05",
 earlyRegistrationEnd:"2027-02-10"
});
export function parisCalendarDate(now=new Date()){
 const parts=new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const part=(type:string)=>parts.find(p=>p.type===type)?.value;
 return `${part("year")}-${part("month")}-${part("day")}`;
}
export function upcomingCaporalDate(today:string){
 // ISO day comparisons are deterministic, and the suggestion disappears when
 // the first exam day arrives; a future campaign needs its own official source.
 if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||today>=CAPORAL_2027.firstExamDate)return null;
 return {...CAPORAL_2027,showEarlyRegistration:today<=CAPORAL_2027.earlyRegistrationEnd};
}

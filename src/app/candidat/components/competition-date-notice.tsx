"use client";
import {useEffect,useState} from "react";
import {parisCalendarDate,upcomingCaporalDate} from "@/planning/official-competition-calendar";
/** A verified, optional suggestion; only an explicit click fills a date input. */
export function CompetitionDateNotice({selected,onSelect,disabled=false}:{selected?:string;onSelect?:(date:string)=>void;disabled?:boolean}){
 const [today,setToday]=useState("");
 useEffect(()=>{setToday(parisCalendarDate());},[]);
 const date=upcomingCaporalDate(today);if(!date)return null;
 return <aside className="competitionDateNotice" aria-label="Calendrier officiel du concours 2027">
  <p className="eyebrow">CONCOURS 2027 · CLASSIQUE ET SPV</p>
  <p><strong>Première épreuve : jeudi 25 novembre 2027.</strong></p>
  {date.showEarlyRegistration&&<p>Plusieurs organisateurs annoncent des préinscriptions du 5 janvier au 10 février 2027, notamment le SDMIS et les SDIS 13, 35 et 57.</p>}
  <p>Les inscriptions et leurs délais dépendent de ton organisateur. Vérifie toujours son avis d'ouverture.</p>
  <p className="competitionDateSources"><a href={date.orderUrl} target="_blank" rel="noreferrer">Arrêté du 28 avril 2026</a> · <a href={date.calendarUrl} target="_blank" rel="noreferrer">Calendrier du ministère</a></p>
  {onSelect&&selected!==date.firstExamDate&&<button type="button" className="secondaryLink" disabled={disabled} onClick={()=>onSelect(date.firstExamDate)}>Utiliser le 25 novembre 2027 comme date cible</button>}
 </aside>;
}

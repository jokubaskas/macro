import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { pb } from "./pb";
import { RECURRING_DEADLINE_DOW, RECURRING_DEADLINE_TIME, isRecurringHoldActive, recurringDeadline } from "./constants";
import { Timer, CheckCircle, Close, Ban, Calendar, ChevronLeft, ChevronRight, Save, Repeat, Settings, Phone, Check, Sun, MessageCircle, Laptop, AlertTriangle, Trash, Refresh, Lock } from "./ui/icons";
import { SearchInput, ShowMoreButton, ConfirmModal, SkeletonList } from "./ui/kit";
import { useIsDesktop } from "./ui/responsive";
import { toast } from "./ui/toast";
import { usePullToRefresh, haptic } from "./ui/pullToRefresh";

const DAYS = ["Pirmadienis","Antradienis","Trečiadienis","Ketvirtadienis","Penktadienis","Šeštadienis","Sekmadienis"];
const MONTHS = ["Sausis","Vasaris","Kovas","Balandis","Gegužė","Birželis","Liepa","Rugpjūtis","Rugsėjis","Spalis","Lapkritis","Gruodis"];
const STATUS_LABEL = { pending:{Icon:Timer,label:"Laukia"}, approved:{Icon:CheckCircle,label:"Patvirtinta"}, rejected:{Icon:Close,label:"Atmesta"}, cancelled:{Icon:Ban,label:"Atšaukta"} };
const STATUS_COLOR = { pending:"rgba(255,200,0,0.2)", approved:"rgba(127,255,176,0.15)", rejected:"rgba(255,100,100,0.15)", cancelled:"rgba(255,255,255,0.05)" };

// Laukiančios rezervacijos atmetimas/patvirtinimas — atmetimas leidžia
// įrašyti priežastį, kurią klientas pamatys laiške/pranešime (analogiškai
// AdminCancelButton žemiau, skirtam jau patvirtintoms rezervacijoms).
function PendingBookingActions({ booking, clientName, onApprove, onDone }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason,    setReason]    = useState("");
  const [saving,    setSaving]    = useState(false);

  async function handleReject() {
    if (!reason.trim()) return;
    setSaving(true);
    await pb.collection("bookings").update(booking.id, {
      status:        "rejected",
      cancel_reason: reason.trim(),
      cancelled_by:  "trainer",
    }).catch(()=>{});
    setSaving(false);
    setRejecting(false);
    onDone();
  }

  if (rejecting) return (
    <div style={{marginTop:8,background:"rgba(255,50,50,0.08)",borderRadius:10,padding:10,border:"1px solid rgba(255,100,100,0.25)"}}>
      <textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Atmetimo priežastis klientui..." rows={2}
        style={{width:"100%",padding:"8px 10px",borderRadius:8,border:"1px solid rgba(255,100,100,0.25)",background:"rgba(0,0,0,0.2)",color:"#fff",fontSize:12,fontFamily:"inherit",outline:"none",resize:"none",boxSizing:"border-box",marginBottom:8}}/>
      <div style={{display:"flex",gap:8}}>
        <button onClick={()=>setRejecting(false)} style={{flex:1,padding:"8px",borderRadius:8,border:"1px solid rgba(255,255,255,0.2)",background:"transparent",color:"rgba(255,255,255,0.6)",fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>Atgal</button>
        <button onClick={handleReject} disabled={!reason.trim()||saving} style={{flex:2,padding:"8px",borderRadius:8,border:"none",background:reason.trim()?"rgba(200,50,50,0.6)":"rgba(255,255,255,0.1)",color:"#fff",fontSize:12,fontWeight:700,cursor:reason.trim()?"pointer":"default",fontFamily:"inherit"}}>
          {saving?"Atmetama...":"Patvirtinti atmetimą"}
        </button>
      </div>
    </div>
  );

  return (
    <div style={{display:"flex",gap:8,marginTop:8}}>
      <button onClick={()=>setRejecting(true)} style={{flex:1,padding:"9px",borderRadius:10,border:"1px solid rgba(255,100,100,0.4)",background:"rgba(255,100,100,0.1)",color:"#FF8888",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:5}}><Close size={12} />Atmesti</button>
      <button onClick={onApprove} style={{flex:2,padding:"9px",borderRadius:10,border:"none",background:"linear-gradient(135deg,#1a4731,#276749)",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:5}}><Check size={12} />Patvirtinti ir įtraukti į kalendorių</button>
    </div>
  );
}

// compact — mažesnis, nuosaikesnis mygtuko stilius (naudojamas kalendoriuje,
// kur daug veiksmų mygtukų vienoje vietoje — jie neturi atitraukti dėmesio
// kaip pagrindinis akcentas). Išplėstoje (atidarytoje) formoje stilius
// nesikeičia — ten dėmesio sutelkimas kaip tik naudingas.
function AdminCancelButton({ booking, clientName, onCancelled, compact }) {
  const [open,   setOpen]   = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleCancel() {
    if (!reason.trim()) return;
    setSaving(true);
    await pb.collection("bookings").update(booking.id, {
      status:        "cancelled",
      cancel_reason: reason.trim(),
      cancelled_by:  "trainer",
    }).catch(()=>{});
    // Kredito grąžinimą atlieka serverio hook (bookings.pb.js) — čia
    // nebedubliuojame, kad kreditas nebūtų grąžintas du kartus.
    setSaving(false);
    setOpen(false);
    onCancelled();
  }

  if (!open) return compact ? (
    <button onClick={()=>setOpen(true)} style={{padding:"6px 10px",borderRadius:8,border:"1px solid rgba(255,150,100,0.25)",background:"rgba(255,255,255,0.04)",color:"rgba(255,153,102,0.85)",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:4}}>
      <Ban size={11} />Atšaukti
    </button>
  ) : (
    <button onClick={()=>setOpen(true)} style={{flex:1,padding:"9px",borderRadius:10,border:"1px solid rgba(255,150,100,0.4)",background:"rgba(255,100,50,0.1)",color:"#FF9966",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>
      <Ban size={13} />Atšaukti
    </button>
  );

  return (
    <div style={{marginTop:8,background:"rgba(255,50,50,0.08)",borderRadius:10,padding:10,border:"1px solid rgba(255,100,100,0.25)"}}>
      <textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Atšaukimo priežastis klientui..." rows={2}
        style={{width:"100%",padding:"8px 10px",borderRadius:8,border:"1px solid rgba(255,100,100,0.25)",background:"rgba(0,0,0,0.2)",color:"#fff",fontSize:12,fontFamily:"inherit",outline:"none",resize:"none",boxSizing:"border-box",marginBottom:8}}/>
      <div style={{display:"flex",gap:8}}>
        <button onClick={()=>setOpen(false)} style={{flex:1,padding:"8px",borderRadius:8,border:"1px solid rgba(255,255,255,0.2)",background:"transparent",color:"rgba(255,255,255,0.6)",fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>Atgal</button>
        <button onClick={handleCancel} disabled={!reason.trim()||saving} style={{flex:2,padding:"8px",borderRadius:8,border:"none",background:reason.trim()?"rgba(200,50,50,0.6)":"rgba(255,255,255,0.1)",color:"#fff",fontSize:12,fontWeight:700,cursor:reason.trim()?"pointer":"default",fontFamily:"inherit"}}>
          {saving?"Atšaukiama...":"Patvirtinti"}
        </button>
      </div>
    </div>
  );
}

// Apskaičiuoja "kelinta treniruotė iš N", remiantis TA PAČIA skaičiavimo
// logika, kaip credits.pb.js serverio hook'as (status=approved/pending,
// arba cancelled BE grąžinto kredito), surikiavus chronologiškai pagal
// datą+laiką. Jei ankstesnė šio paketo sesija buvo atšaukta SU grąžintu
// kreditu, ji neužima numerio — sekanti rezervacija natūraliai "paveldi"
// tą patį laisvą numerį, lygiai taip pat, kaip ir patys kreditai.
async function computeSessionLabel(booking) {
  if (!booking.package_id) return null;
  try {
    const [siblings, pkg] = await Promise.all([
      pb.collection("bookings").getFullList({ filter:`package_id="${booking.package_id}"`, requestKey:null }).catch(()=>[]),
      pb.collection("training_packages").getOne(booking.package_id).catch(()=>null),
    ]);
    if (!pkg) return null;
    const counted = siblings.filter(b =>
      b.id === booking.id ||
      b.status === "approved" || b.status === "pending" ||
      (b.status === "cancelled" && !b.credit_returned)
    );
    counted.sort((a,b) => (a.date+a.start_time).localeCompare(b.date+b.start_time));
    const idx = counted.findIndex(b => b.id === booking.id);
    if (idx === -1) return null;
    return { n: idx+1, total: pkg.credits_total };
  } catch { return null; }
}

export function downloadIcal(booking, clientName, sessionLabel) {
  const dt = booking.date.replace(/-/g,"");
  const startDt = dt + "T" + booking.start_time.replace(":","") + "00";
  const endDt   = dt + "T" + booking.end_time.replace(":","") + "00";
  const nowDt = new Date().toISOString().replace(/[-:]/g,"").split(".")[0] + "Z";
  const sessionLine = sessionLabel ? `\\nPaketo treniruotė: ${sessionLabel.n} iš ${sessionLabel.total}` : "";
  // RFC 5545 reikalauja DIDĖJANČIO SEQUENCE, kai tas pats UID siunčiamas
  // pakartotinai su pakeistais duomenimis (pvz. perkėlus į kitą laiką) —
  // be jo kai kurios kalendoriaus programėlės (tarp jų Apple) nesupranta,
  // kad tai naujesnė versija, ir peržiūros lange toliau rodo/pasiūlo SENĄ
  // laiką. Naudojame rezervacijos "updated" momentą (sekundėmis) — jis
  // didėja su kiekvienu PocketBase įrašo atnaujinimu.
  const seqSrc = booking.updated ? new Date(String(booking.updated).replace(" ","T")) : new Date();
  const sequence = Math.floor((isNaN(seqSrc.getTime()) ? Date.now() : seqSrc.getTime()) / 1000);
  const ical = [
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CoachVilma//LT",
    "BEGIN:VEVENT",
    // Pastovus UID (pagal rezervacijos id) — jei ta pati rezervacija vėliau
    // perkeliama į kitą laiką ir .ics atsisiunčiamas iš naujo, kalendoriaus
    // programėlė (Google/Apple/Outlook) atpažins tą patį įvykį pagal UID ir
    // atnaujins jo laiką, o ne sukurs antrą, dubliuotą įrašą.
    `UID:${booking.id}@coachvilma.app`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${nowDt}`,
    `DTSTART:${startDt}`,`DTEND:${endDt}`,
    `SUMMARY:Treniruotė – ${clientName} (${booking.start_time}–${booking.end_time})`,
    `LOCATION:Gym+ Dariaus ir Girėno g. 2\\, Vilnius\\, 02158 Vilniaus m. sav.`,
    `GEO:54.668750;25.279780`,
    `DESCRIPTION:Klientas: ${clientName}\\nLaikas: ${booking.start_time}–${booking.end_time}${sessionLine}${booking.notes ? "\\nKomentaras: " + booking.notes : ""}\\nVieta: Gym+ Dariaus ir Girėno g. 2\\, Vilnius`,
    `STATUS:CONFIRMED`,
    "END:VEVENT","END:VCALENDAR"
  ].join("\r\n");
  const blob = new Blob([ical], { type:"text/calendar" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a"); a.href=url;
  // Unikalus failo PAVADINIMAS kaskart (UID viduje lieka tas pats, kad
  // kalendoriaus programėlė atpažintų tą patį įvykį) — be to, perkėlus
  // rezervaciją į kitą laiką, telefonas (ypač iOS) kartais parodydavo
  // PODĖLYJE išlikusią seną .ics versiją, nes failo pavadinimas sutapdavo
  // su anksčiau atsisiųstu (ta pati clientName), tad atrodydavo, kad
  // laikas "nepasikeitė", nors viduje jis buvo teisingas.
  a.download = `treniruote-${clientName.replace(/\s/g,"-")}-${Date.now()}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

function timeToMin(t) { const [h,m] = t.split(":").map(Number); return h*60+m; }
function minToTime(m) { return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`; }
function todayStr() { return new Date().toISOString().split("T")[0]; }
function dowOf(dateStr) { const d = new Date(dateStr + "T12:00:00"); return d.getDay() === 0 ? 7 : d.getDay(); }

// Laikų tarpai tarp start/end, kas slot_duration minučių, visada nuo pilnos
// valandos — tas pats modelis kaip kliento rezervacijos ekrane (BookingClient.js).
function generateSlots(start, end, duration) {
  const slots = [];
  let cur = Math.ceil(timeToMin(start) / 60) * 60;
  const last = timeToMin(end) - duration;
  while (cur <= last) {
    slots.push({ start: minToTime(cur), end: minToTime(cur + duration) });
    cur += 60;
  }
  return slots;
}

// ── Rezervacijos perkėlimas į kitą laisvą laiką ──────────────────────────────
// Naudoja tą pačią laisvų laikų skaičiavimo logiką kaip TrainerCalendar
// žemiau (grafikas, išimtys/atostogos, dar neatsakyti klientų pastovūs
// laikai), bet iš "užimtų" sąrašo IŠSKIRIA pačią perkeliamą rezervaciją —
// jos senas laikas automatiškai tampa laisvas, nes būtent jį ir perkeliame
// (vienu PocketBase update() atnaujinama tas pats įrašas, be atskiro
// trynimo/kūrimo — klientas niekada nekabo rezervuotas dviem laikais iš karto).
function RescheduleModal({ booking, clientName, onClose, onRescheduled }) {
  const isDesktop = useIsDesktop();
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date(booking.date + "T12:00:00");
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(booking.date);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [schedule, setSchedule] = useState([]);
  const [exceptions, setExceptions] = useState([]);
  const [recurringSlots, setRecurringSlots] = useState([]);
  const [otherBookings, setOtherBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const today = todayStr();

  useEffect(() => {
    Promise.all([
      pb.collection("trainer_schedule").getFullList({ filter:"is_active=true", requestKey:null }).catch(()=>[]),
      pb.collection("schedule_exceptions").getFullList({ requestKey:null }).catch(()=>[]),
      pb.collection("recurring_slots").getFullList({ filter:"is_active=true", requestKey:null }).catch(()=>[]),
      pb.collection("bookings").getFullList({ filter:`(status="approved" || status="pending") && id!="${booking.id}"`, requestKey:null }).catch(()=>[]),
    ]).then(([sch, exc, rec, bk]) => {
      setSchedule(sch); setExceptions(exc); setRecurringSlots(rec); setOtherBookings(bk); setLoading(false);
    });
  }, [booking.id]);

  const daysInMonth = new Date(calMonth.y, calMonth.m+1, 0).getDate();
  const firstDay = new Date(calMonth.y, calMonth.m, 1).getDay();
  const offset = firstDay===0 ? 6 : firstDay-1;

  function isSlotBlocked(dateStr, slotStart, slotEnd) {
    const slotS = timeToMin(slotStart), slotE = timeToMin(slotEnd);
    return exceptions.some(ex => {
      const exEnd = ex.end_date || ex.date;
      if (dateStr < ex.date || dateStr > exEnd) return false;
      if (ex.all_day) return true;
      const exS = timeToMin(ex.start_time), exE = timeToMin(ex.end_time);
      return slotS < exE && slotE > exS;
    });
  }
  function heldByRecurring(dateStr, slotStart) {
    if (!isRecurringHoldActive(dateStr)) return false;
    const rec = recurringSlots.find(r => r.day_of_week === dowOf(dateStr) && r.start_time === slotStart);
    if (!rec) return false;
    return !otherBookings.some(b => b.date === dateStr && b.start_time === slotStart);
  }

  const vacation = exceptions.find(ex => ex.all_day && selectedDate >= ex.date && selectedDate <= (ex.end_date||ex.date));
  const daySchedule = schedule.find(s => s.day_of_week === dowOf(selectedDate));
  const takenStarts = new Set(otherBookings.filter(b => b.date===selectedDate).map(b=>b.start_time));
  const freeSlots = (daySchedule && !vacation)
    ? generateSlots(daySchedule.start_time, daySchedule.end_time, daySchedule.slot_duration)
        .filter(s => !takenStarts.has(s.start) && !isSlotBlocked(selectedDate, s.start, s.end) && !heldByRecurring(selectedDate, s.start))
    : [];

  const isSameAsOriginal = selectedDate === booking.date && selectedSlot?.start === booking.start_time;

  async function handleConfirm() {
    if (!selectedSlot || isSameAsOriginal) return;
    setSaving(true);
    const rec = await pb.collection("bookings").update(booking.id, {
      date: selectedDate, start_time: selectedSlot.start, end_time: selectedSlot.end,
      added_to_calendar: false,
    }).catch(() => null);
    if (!rec) {
      setSaving(false);
      toast("Nepavyko perkelti rezervacijos — patikrinkite interneto ryšį ir bandykite dar kartą.", "error");
      return;
    }
    let finalRec = rec;
    // Patvirtintai rezervacijai iškart atsisiunčiamas atnaujintas .ics —
    // tas pats UID kaip anksčiau (žr. downloadIcal), tad kalendoriaus
    // programėlė atnaujins jau esantį įvykį, o ne sukurs antrą.
    if (booking.status === "approved") {
      downloadIcal(rec, clientName);
      finalRec = await pb.collection("bookings").update(booking.id, { added_to_calendar: true }).catch(() => rec);
    }
    setSaving(false);
    toast(`Rezervacija perkelta į ${selectedDate} ${selectedSlot.start}`, "success");
    onRescheduled(finalRec);
  }

  return createPortal(
    <div onClick={(e)=>{ if(e.target===e.currentTarget) onClose(); }} style={{ position:"fixed", inset:0, zIndex:1150, background:"rgba(0,0,0,0.8)", display:"flex", alignItems:isDesktop?"center":"flex-end", justifyContent:"center" }}>
      <div style={{ width:"100%", maxWidth:480, maxHeight:isDesktop?"85vh":"88vh", margin:isDesktop?0:"0 auto", background:"linear-gradient(160deg,#2d0a1a,#6D1B3B)", borderRadius:isDesktop?20:"24px 24px 0 0", padding:"20px 16px", overflowY:"auto", WebkitOverflowScrolling:"touch", boxSizing:"border-box" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
          <div>
            <p style={{ fontSize:15, fontWeight:700, color:"#fff", margin:0 }}>Perkelti rezervaciją</p>
            <p style={{ fontSize:11, color:"rgba(255,255,255,0.5)", margin:"2px 0 0" }}>{clientName} · dabar: {booking.date} {booking.start_time}–{booking.end_time}</p>
          </div>
          <button onClick={onClose} style={{ background:"rgba(255,255,255,0.15)", border:"none", borderRadius:8, padding:"6px 12px", color:"#fff", cursor:"pointer", flexShrink:0 }}><Close size={14} /></button>
        </div>

        {loading ? (
          <p style={{ color:"rgba(255,255,255,0.4)", textAlign:"center", padding:"20px 0" }}>Kraunama...</p>
        ) : (
          <>
            <div style={{ background:"rgba(0,0,0,0.2)", borderRadius:16, padding:14, marginBottom:14 }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
                <button onClick={()=>setCalMonth(p=>{ const d=new Date(p.y,p.m-1,1); return {y:d.getFullYear(),m:d.getMonth()}; })} style={{ background:"rgba(255,255,255,0.1)", border:"none", borderRadius:8, padding:"6px 12px", color:"#fff", cursor:"pointer", fontSize:14 }}>◀</button>
                <span style={{ color:"#fff", fontWeight:700, fontSize:13 }}>{MONTHS[calMonth.m]} {calMonth.y}</span>
                <button onClick={()=>setCalMonth(p=>{ const d=new Date(p.y,p.m+1,1); return {y:d.getFullYear(),m:d.getMonth()}; })} style={{ background:"rgba(255,255,255,0.1)", border:"none", borderRadius:8, padding:"6px 12px", color:"#fff", cursor:"pointer", fontSize:14 }}>▶</button>
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:3, marginBottom:6 }}>
                {["P","A","T","K","P","Š","S"].map((d,i)=><div key={i} style={{ textAlign:"center", fontSize:9, color:"rgba(255,255,255,0.35)" }}>{d}</div>)}
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:3 }}>
                {Array(offset).fill(null).map((_,i)=><div key={"e"+i}/>)}
                {Array(daysInMonth).fill(null).map((_,i)=>{
                  const d=i+1;
                  const ds=`${calMonth.y}-${String(calMonth.m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
                  const isSel = selectedDate===ds;
                  const isToday = ds===today;
                  const isPast = ds<today;
                  const isOriginal = ds===booking.date;
                  return (
                    <button key={d} disabled={isPast} onClick={()=>{setSelectedDate(ds); setSelectedSlot(null);}} style={{
                      aspectRatio:"1", borderRadius:8,
                      border: isSel ? "2px solid rgba(255,255,255,0.9)" : isOriginal ? "1.5px dashed rgba(255,215,0,0.6)" : isToday ? "1.5px solid rgba(255,255,255,0.5)" : "none",
                      background: isSel ? "rgba(255,255,255,0.25)" : "transparent",
                      color: isPast ? "rgba(255,255,255,0.15)" : "#fff",
                      fontWeight: isSel?700:400, fontSize:12, cursor: isPast?"default":"pointer", fontFamily:"inherit",
                    }}>{d}</button>
                  );
                })}
              </div>
            </div>

            <p style={{ fontSize:11, fontWeight:700, color:"rgba(255,255,255,0.5)", textTransform:"uppercase", letterSpacing:"0.08em", margin:"0 0 8px" }}>
              Laisvi laikai · {selectedDate}
            </p>
            {vacation ? (
              <p style={{ color:"rgba(255,255,255,0.35)", fontSize:13, textAlign:"center", padding:"16px 0" }}>Šią dieną nedirbama{vacation.reason ? ` — ${vacation.reason}` : ""}</p>
            ) : !daySchedule ? (
              <p style={{ color:"rgba(255,255,255,0.35)", fontSize:13, textAlign:"center", padding:"16px 0" }}>Šią savaitės dieną pagal grafiką nedirbama</p>
            ) : freeSlots.length === 0 ? (
              <p style={{ color:"rgba(255,255,255,0.35)", fontSize:13, textAlign:"center", padding:"16px 0" }}>Laisvų laikų šią dieną nėra</p>
            ) : (
              <div style={{ display:"flex", flexWrap:"wrap", gap:7, marginBottom:16 }}>
                {freeSlots.map(s => (
                  <button key={s.start} onClick={()=>setSelectedSlot(s)} style={{
                    padding:"9px 14px", borderRadius:12, border:"none",
                    background: selectedSlot?.start===s.start ? "#AD1457" : "rgba(255,255,255,0.1)",
                    color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit",
                  }}>{s.start}</button>
                ))}
              </div>
            )}

            <button onClick={handleConfirm} disabled={!selectedSlot || isSameAsOriginal || saving} style={{
              width:"100%", padding:13, borderRadius:14, border:"none",
              background: (!selectedSlot || isSameAsOriginal) ? "rgba(255,255,255,0.1)" : "linear-gradient(135deg,#6D1B3B,#AD1457)",
              color: (!selectedSlot || isSameAsOriginal) ? "rgba(255,255,255,0.35)" : "#fff",
              fontSize:14, fontWeight:700, cursor: (!selectedSlot || isSameAsOriginal) ? "default" : "pointer", fontFamily:"inherit",
            }}>
              {saving ? "Perkeliama..." : selectedSlot ? `Perkelti į ${selectedDate} ${selectedSlot.start}` : "Pasirinkite laisvą laiką"}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

const inp = { padding:"9px 8px", borderRadius:10, border:"1.5px solid rgba(255,255,255,0.2)", background:"rgba(255,255,255,0.07)", color:"#fff", fontSize:14, fontFamily:"inherit", outline:"none", boxSizing:"border-box", WebkitAppearance:"none" };

const HOURS = Array.from({length:24}, (_,i)=>String(i).padStart(2,"0"));
const MINUTES = ["00","05","10","15","20","25","30","35","40","45","50","55"];

function TimeSelect({ value, onChange }) {
  const [h,m] = (value || "10:00").split(":");
  return (
    <div style={{display:"flex",gap:4,alignItems:"center"}}>
      <select value={h} onChange={e=>onChange(`${e.target.value}:${m}`)} style={{...inp,flex:1,minWidth:0,textAlign:"center"}}>
        {HOURS.map(hh=><option key={hh} value={hh} style={{background:"#3a0a20"}}>{hh}</option>)}
      </select>
      <span style={{color:"rgba(255,255,255,0.5)",fontSize:13}}>:</span>
      <select value={m} onChange={e=>onChange(`${h}:${e.target.value}`)} style={{...inp,flex:1,minWidth:0,textAlign:"center"}}>
        {MINUTES.map(mm=><option key={mm} value={mm} style={{background:"#3a0a20"}}>{mm}</option>)}
      </select>
    </div>
  );
}

// ── Konkrečių laikų / laikotarpių (atostogų) blokavimas ─────────────────────
const ONLINE_COACHING_TEMPLATE = "Šiuo metu atostogauju ir gyvai treniruočių nevedu, bet galite kreiptis dėl nuotolinio asmeninio trenerio — parašykite man.";

function ScheduleExceptions() {
  const [exceptions, setExceptions] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [showAdd, setShowAdd]       = useState(false);
  const [form, setForm]             = useState({ date: todayStr(), end_date:"", all_day:false, start_time:"10:00", end_time:"11:00", reason:"", client_message:"" });
  const [saving, setSaving]         = useState(false);

  function load() {
    setLoading(true);
    pb.collection("schedule_exceptions").getFullList({ sort:"date,start_time", requestKey:null })
      .then(data => { setExceptions(data.filter(e => (e.end_date || e.date) >= todayStr())); setLoading(false); })
      .catch(()=>setLoading(false));
  }

  useEffect(() => { load(); }, []);

  async function handleAdd() {
    if (!form.date) return;
    setSaving(true);
    const data = {
      date: form.date,
      end_date: form.end_date || form.date,
      all_day: form.all_day,
      start_time: form.all_day ? "00:00" : form.start_time,
      end_time: form.all_day ? "23:59" : form.end_time,
      reason: form.reason,
      client_message: form.client_message.trim(),
    };
    await pb.collection("schedule_exceptions").create(data).catch(()=>{});
    setSaving(false);
    setShowAdd(false);
    setForm({ date: todayStr(), end_date:"", all_day:false, start_time:"10:00", end_time:"11:00", reason:"", client_message:"" });
    load();
  }

  async function handleDelete(id) {
    await pb.collection("schedule_exceptions").delete(id).catch(()=>{});
    load();
  }

  return (
    <div style={{marginTop:24}}>
      <p style={{fontSize:11,fontWeight:700,color:"rgba(255,255,255,0.6)",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:6}}>Laikų / atostogų blokavimas</p>
      <p style={{fontSize:12,color:"rgba(255,255,255,0.5)",marginBottom:12}}>Pažymėkite konkrečią valandą arba visą laikotarpį (pvz. atostogas) — klientai tada tų dienų negalės rezervuoti ir pamatys jūsų žinutę.</p>

      {loading && <p style={{color:"rgba(255,255,255,0.4)",fontSize:12}}>Kraunama...</p>}

      {!loading && exceptions.length === 0 && !showAdd && (
        <p style={{color:"rgba(255,255,255,0.35)",fontSize:12,marginBottom:12}}>Blokuotų laikų nėra</p>
      )}

      {exceptions.map(ex => {
        const isRange = ex.end_date && ex.end_date !== ex.date;
        return (
          <div key={ex.id} style={{background:"linear-gradient(135deg,rgba(255,100,100,0.14),rgba(255,100,100,0.04))",border:"1px solid rgba(255,100,100,0.25)",borderRadius:16,padding:"12px 14px",marginBottom:8,display:"flex",alignItems:"flex-start",gap:10}}>
            <span style={{width:34,height:34,borderRadius:"50%",background:"rgba(255,100,100,0.18)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
              {ex.all_day ? <Sun size={15} color="#FF8888" /> : <Timer size={15} color="#FF8888" />}
            </span>
            <div style={{flex:1,minWidth:0}}>
              <p style={{fontSize:13,fontWeight:700,color:"#fff",margin:"0 0 3px",display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}>
                <Calendar size={11} />{ex.date}{isRange && <>–{ex.end_date}</>}
                {ex.all_day
                  ? <span style={{fontSize:9,fontWeight:700,color:"#FF8888",background:"rgba(255,100,100,0.18)",borderRadius:6,padding:"2px 6px",display:"inline-flex",alignItems:"center",gap:3}}><Ban size={9} />Visa diena</span>
                  : <span style={{fontSize:11,fontWeight:400,color:"rgba(255,255,255,0.6)"}}>{ex.start_time}–{ex.end_time}</span>}
              </p>
              {ex.reason && <p style={{fontSize:11,color:"rgba(255,255,255,0.5)",margin:"0 0 2px"}}>{ex.reason}</p>}
              {ex.client_message && <p style={{fontSize:11,color:"#7FC9FF",margin:0,display:"flex",alignItems:"flex-start",gap:4}}><MessageCircle size={11} style={{marginTop:1,flexShrink:0}} />{ex.client_message}</p>}
            </div>
            <button onClick={()=>handleDelete(ex.id)} style={{background:"rgba(255,100,100,0.15)",border:"1px solid rgba(255,100,100,0.3)",borderRadius:8,padding:"6px 10px",color:"#FF8888",cursor:"pointer",fontSize:12,flexShrink:0}}><Close size={12} /></button>
          </div>
        );
      })}

      {!showAdd ? (
        <button onClick={()=>setShowAdd(true)} style={{width:"100%",padding:"11px",borderRadius:12,border:"2px dashed rgba(255,255,255,0.25)",background:"transparent",color:"rgba(255,255,255,0.7)",fontSize:13,fontWeight:600,cursor:"pointer",fontFamily:"inherit",marginTop:4}}>
          + Blokuoti laiką arba laikotarpį
        </button>
      ) : (
        <div style={{background:"rgba(255,255,255,0.06)",borderRadius:14,padding:14,marginTop:4}}>
          <div style={{display:"flex",gap:8,marginBottom:10}}>
            <div style={{flex:1,minWidth:0}}>
              <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Nuo</label>
              <input type="date" value={form.date} min={todayStr()} onChange={e=>setForm(f=>({...f,date:e.target.value}))} style={{...inp,width:"100%"}}/>
            </div>
            <div style={{flex:1,minWidth:0}}>
              <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Iki (nebūtina)</label>
              <input type="date" value={form.end_date} min={form.date} onChange={e=>setForm(f=>({...f,end_date:e.target.value}))} style={{...inp,width:"100%"}}/>
            </div>
          </div>

          <div style={{display:"flex",gap:8,marginBottom:10}}>
            <button onClick={()=>setForm(f=>({...f,all_day:false}))} style={{flex:1,padding:"12px 8px",borderRadius:12,border:`1.5px solid ${!form.all_day?"#AD1457":"rgba(255,255,255,0.15)"}`,background:!form.all_day?"rgba(173,20,87,0.22)":"rgba(255,255,255,0.06)",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
              <Timer size={16} color={!form.all_day?"#FF6EB4":"rgba(255,255,255,0.4)"} />
              Konkreti valanda
            </button>
            <button onClick={()=>setForm(f=>({...f,all_day:true}))} style={{flex:1,padding:"12px 8px",borderRadius:12,border:`1.5px solid ${form.all_day?"#AD1457":"rgba(255,255,255,0.15)"}`,background:form.all_day?"rgba(173,20,87,0.22)":"rgba(255,255,255,0.06)",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
              <Sun size={16} color={form.all_day?"#FFD700":"rgba(255,255,255,0.4)"} />
              Visa diena (atostogos)
            </button>
          </div>

          {!form.all_day && (
            <div style={{display:"flex",gap:8,marginBottom:10}}>
              <div style={{flex:1,minWidth:0}}>
                <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Nuo valandos</label>
                <TimeSelect value={form.start_time} onChange={v=>setForm(f=>({...f,start_time:v}))} />
              </div>
              <div style={{flex:1,minWidth:0}}>
                <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Iki valandos</label>
                <TimeSelect value={form.end_time} onChange={v=>setForm(f=>({...f,end_time:v}))} />
              </div>
            </div>
          )}

          <div style={{marginBottom:10}}>
            <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Priežastis (matote tik jūs)</label>
            <input type="text" value={form.reason} onChange={e=>setForm(f=>({...f,reason:e.target.value}))} placeholder="pvz. Atostogos" style={{...inp,width:"100%"}}/>
          </div>

          <div style={{marginBottom:12}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5}}>
              <label style={{fontSize:11,color:"rgba(255,255,255,0.6)"}}>Žinutė klientams (nebūtina, matys jie)</label>
              <button onClick={()=>setForm(f=>({...f,client_message:ONLINE_COACHING_TEMPLATE}))} style={{background:"rgba(255,255,255,0.1)",border:"none",borderRadius:7,padding:"3px 8px",color:"rgba(255,255,255,0.7)",fontSize:10,fontWeight:600,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:4,flexShrink:0}}>
                <Laptop size={10} />+ nuotolinis treneris
              </button>
            </div>
            <textarea value={form.client_message} onChange={e=>setForm(f=>({...f,client_message:e.target.value}))} placeholder="pvz. Atostogauju, bet galite kreiptis dėl nuotolinio asmeninio trenerio..." rows={3}
              style={{...inp,width:"100%",resize:"none"}}/>
          </div>

          <div style={{display:"flex",gap:8}}>
            <button onClick={()=>setShowAdd(false)} style={{flex:1,padding:"10px",borderRadius:10,border:"1px solid rgba(255,255,255,0.2)",background:"transparent",color:"rgba(255,255,255,0.6)",fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>Atšaukti</button>
            <button onClick={handleAdd} disabled={saving} style={{flex:2,padding:"10px",borderRadius:10,border:"none",background:"linear-gradient(135deg,#6D1B3B,#AD1457)",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
              {saving?"Saugoma...":"Blokuoti"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Darbo laiko nustatymas ─────────────────────────────────────────────────────
function ScheduleSettings({ onClose }) {
  const isDesktop = useIsDesktop();
  const [schedule, setSchedule] = useState([]);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState("");

  useEffect(() => {
    pb.collection("trainer_schedule").getFullList({ sort:"day_of_week", requestKey:null })
      .then(data => {
        if (data.length) { setSchedule(data); return; }
        // Numatytasis grafikas I-V 10:00-19:00
        setSchedule(Array.from({length:7}, (_,i) => ({
          id: null, day_of_week: i+1, start_time:"10:00", end_time:"19:00",
          slot_duration: 55, is_active: i < 5,
        })));
      }).catch(()=>{});
  }, []);

  async function handleSave() {
    setSaving(true);
    setError("");
    const failed = [];
    const updated = [...schedule];
    for (let i = 0; i < updated.length; i++) {
      const day = updated[i];
      const data = { day_of_week:day.day_of_week, start_time:day.start_time, end_time:day.end_time, slot_duration:day.slot_duration, is_active:day.is_active };
      if (day.id) {
        await pb.collection("trainer_schedule").update(day.id, data).catch(err => failed.push({ day: DAYS[i], err }));
      } else {
        const rec = await pb.collection("trainer_schedule").create(data).catch(err => { failed.push({ day: DAYS[i], err }); return null; });
        if (rec) updated[i] = { ...day, id: rec.id };
      }
    }
    setSchedule(updated);
    setSaving(false);
    if (failed.length) {
      const status = failed[0].err?.status;
      setError(status === 403
        ? `Nepavyko išsaugoti (${failed.map(f=>f.day).join(", ")}) — PocketBase blokuoja įrašymą (403). Reikia patikrinti "trainer_schedule" kolekcijos Create/Update taisykles admin panelėje.`
        : `Nepavyko išsaugoti (${failed.map(f=>f.day).join(", ")}): ${failed[0].err?.message || "nežinoma klaida"}`);
      return;
    }
    onClose();
  }

  function update(i, key, val) {
    setSchedule(prev => prev.map((d,j) => j===i ? {...d,[key]:val} : d));
  }

  return (
    <div style={{position:isDesktop?"absolute":"fixed",inset:0,zIndex:600,background:"linear-gradient(160deg,#2d0a1a,#6D1B3B)",overflowY:"auto",overscrollBehavior:"contain",WebkitOverflowScrolling:"touch",paddingBottom:80,fontFamily:"-apple-system,sans-serif"}}>
      <div style={{background:"rgba(0,0,0,0.2)",borderBottom:"1px solid rgba(255,255,255,0.1)",paddingTop:isDesktop?"20px":"max(env(safe-area-inset-top), 20px)", paddingLeft:"20px", paddingRight:"20px", paddingBottom:"16px",display:"flex",alignItems:"center",gap:12,position:"sticky",top:0,zIndex:10}}>
        <button onClick={onClose} style={{background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 14px",color:"#fff",fontSize:14,cursor:"pointer",display:"flex",alignItems:"center",gap:5}}><ChevronLeft size={14} />Atgal</button>
        <h1 style={{fontSize:15,fontWeight:700,color:"#fff",margin:0}}>Darbo laikas</h1>
      </div>
      <div style={{maxWidth:480,margin:"0 auto",padding:16}}>
        <p style={{fontSize:12,color:"rgba(255,255,255,0.5)",marginBottom:16}}>Nustatykite kuriomis dienomis ir valandomis priimate klientus. Laiko tarpas — kiek trunka viena treniruotė.</p>
        {schedule.map((day,i) => (
          <div key={i} style={{background:day.is_active?"rgba(255,255,255,0.08)":"rgba(255,255,255,0.03)",borderRadius:14,padding:"12px 14px",marginBottom:10,border:`1px solid ${day.is_active?"rgba(255,255,255,0.2)":"rgba(255,255,255,0.08)"}`}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:day.is_active?10:0}}>
              <span style={{fontSize:13,fontWeight:700,color:day.is_active?"#fff":"rgba(255,255,255,0.4)"}}>{DAYS[i]}</span>
              <button onClick={()=>update(i,"is_active",!day.is_active)} style={{padding:"5px 14px",borderRadius:20,border:"none",background:day.is_active?"#AD1457":"rgba(255,255,255,0.12)",color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
                {day.is_active?"Aktyvi":"Neaktyvi"}
              </button>
            </div>
            {day.is_active && (
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                <div style={{display:"flex",gap:8}}>
                  {[{k:"start_time",l:"Nuo"},{k:"end_time",l:"Iki"}].map(f=>(
                    <div key={f.k} style={{flex:1,minWidth:0}}>
                      <label style={{fontSize:10,color:"rgba(255,255,255,0.5)",display:"block",marginBottom:4}}>{f.l}</label>
                      <TimeSelect value={day[f.k]} onChange={v=>update(i,f.k,v)} />
                    </div>
                  ))}
                </div>
                <div>
                  <label style={{fontSize:10,color:"rgba(255,255,255,0.5)",display:"block",marginBottom:4}}>Trukmė (min)</label>
                  <select value={day.slot_duration} onChange={e=>update(i,"slot_duration",parseInt(e.target.value))} style={{...inp,width:"100%"}}>
                    {[30,45,50,55,60,90,120].map(m=><option key={m} value={m} style={{background:"#3a0a20"}}>{m} min</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>
        ))}

        {error && (
          <div style={{background:"rgba(255,100,100,0.12)",border:"1px solid rgba(255,100,100,0.3)",borderRadius:12,padding:"10px 12px",marginBottom:10,display:"flex",alignItems:"flex-start",gap:8}}>
            <AlertTriangle size={14} color="#FF8888" style={{flexShrink:0,marginTop:1}} />
            <p style={{fontSize:12,color:"#FFB3B3",margin:0}}>{error}</p>
          </div>
        )}

        <button onClick={handleSave} disabled={saving} style={{width:"100%",padding:"14px",borderRadius:14,background:"linear-gradient(135deg,#6D1B3B,#AD1457)",color:"#fff",border:"none",fontSize:15,fontWeight:700,cursor:"pointer",fontFamily:"inherit",opacity:saving?0.7:1,marginTop:8,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
          {saving?"Saugoma...":<><Save size={14} />Išsaugoti</>}
        </button>

        <ScheduleExceptions />
      </div>
    </div>
  );
}

// ── Klientų įprasti (pastovūs) laikai ─────────────────────────────────────────
function RecurringSlotsSettings({ onClose }) {
  const isDesktop = useIsDesktop();
  const [slots, setSlots]     = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm]       = useState({ client_id:"", day_of_week:1, start_time:"18:00", end_time:"19:00" });
  const [saving, setSaving]   = useState(false);

  function load() {
    setLoading(true);
    Promise.all([
      pb.collection("recurring_slots").getFullList({ sort:"day_of_week,start_time", requestKey:null }).catch(()=>[]),
      pb.collection("users").getFullList({ filter:'role="client"', sort:"name", requestKey:null }).catch(()=>[]),
    ]).then(([sl, cl]) => { setSlots(sl); setClients(cl); setLoading(false); });
  }

  useEffect(() => { load(); }, []);

  const clientMap = {};
  clients.forEach(c => { clientMap[c.id] = c; });

  async function handleAdd() {
    if (!form.client_id) return;
    setSaving(true);
    await pb.collection("recurring_slots").create({ ...form, is_active: true }).catch(()=>{});
    setSaving(false);
    setShowAdd(false);
    setForm({ client_id:"", day_of_week:1, start_time:"18:00", end_time:"19:00" });
    load();
  }

  async function toggleActive(slot) {
    await pb.collection("recurring_slots").update(slot.id, { is_active: !slot.is_active }).catch(()=>{});
    load();
  }

  async function handleDelete(id) {
    await pb.collection("recurring_slots").delete(id).catch(()=>{});
    load();
  }

  return (
    <div style={{position:isDesktop?"absolute":"fixed",inset:0,zIndex:600,background:"linear-gradient(160deg,#2d0a1a,#6D1B3B)",overflowY:"auto",overscrollBehavior:"contain",WebkitOverflowScrolling:"touch",paddingBottom:80,fontFamily:"-apple-system,sans-serif"}}>
      <div style={{background:"rgba(0,0,0,0.2)",borderBottom:"1px solid rgba(255,255,255,0.1)",paddingTop:isDesktop?"20px":"max(env(safe-area-inset-top), 20px)", paddingLeft:"20px", paddingRight:"20px", paddingBottom:"16px",display:"flex",alignItems:"center",gap:12,position:"sticky",top:0,zIndex:10}}>
        <button onClick={onClose} style={{background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 14px",color:"#fff",fontSize:14,cursor:"pointer",display:"flex",alignItems:"center",gap:5}}><ChevronLeft size={14} />Atgal</button>
        <h1 style={{fontSize:15,fontWeight:700,color:"#fff",margin:0,display:"flex",alignItems:"center",gap:6}}><Repeat size={15} />Įprasti laikai</h1>
      </div>
      <div style={{maxWidth:480,margin:"0 auto",padding:16}}>
        <p style={{fontSize:12,color:"rgba(255,255,255,0.5)",marginBottom:16}}>
          Priskirkite klientui pastovų savaitės laiką — jis automatiškai laikomas rezervuotas jam kiekvieną savaitę.
          Jei klientas nepatvirtina (paketo kreditu) iki {DAYS[RECURRING_DEADLINE_DOW-1].toLowerCase()}os {RECURRING_DEADLINE_TIME},
          laikas nuo kitos dienos atsilaisvina ir tampa matomas visiems klientams tai savaitei.
        </p>

        {loading && <p style={{color:"rgba(255,255,255,0.4)",fontSize:12}}>Kraunama...</p>}
        {!loading && slots.length===0 && !showAdd && (
          <p style={{color:"rgba(255,255,255,0.35)",fontSize:12,marginBottom:12}}>Įprastų laikų nėra</p>
        )}

        {slots.map(s => (
          <div key={s.id} style={{background:s.is_active?"rgba(255,255,255,0.08)":"rgba(255,255,255,0.03)",border:`1px solid ${s.is_active?"rgba(255,255,255,0.2)":"rgba(255,255,255,0.08)"}`,borderRadius:14,padding:"12px 14px",marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div>
              <p style={{fontSize:13,fontWeight:700,color:s.is_active?"#fff":"rgba(255,255,255,0.4)",margin:"0 0 2px"}}>{clientMap[s.client_id]?.name || "Nežinomas klientas"}</p>
              <p style={{fontSize:11,color:"rgba(255,255,255,0.5)",margin:0}}>{DAYS[s.day_of_week-1]} · {s.start_time}–{s.end_time}</p>
            </div>
            <div style={{display:"flex",gap:6,flexShrink:0}}>
              <button onClick={()=>toggleActive(s)} style={{padding:"5px 10px",borderRadius:8,border:"none",background:s.is_active?"#AD1457":"rgba(255,255,255,0.12)",color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
                {s.is_active?"Aktyvus":"Pristabdyta"}
              </button>
              <button onClick={()=>handleDelete(s.id)} style={{background:"rgba(255,100,100,0.15)",border:"1px solid rgba(255,100,100,0.3)",borderRadius:8,padding:"6px 10px",color:"#FF8888",cursor:"pointer",fontSize:12}}><Close size={12} /></button>
            </div>
          </div>
        ))}

        {!showAdd ? (
          <button onClick={()=>setShowAdd(true)} style={{width:"100%",padding:"11px",borderRadius:12,border:"2px dashed rgba(255,255,255,0.25)",background:"transparent",color:"rgba(255,255,255,0.7)",fontSize:13,fontWeight:600,cursor:"pointer",fontFamily:"inherit",marginTop:4}}>
            + Priskirti įprastą laiką
          </button>
        ) : (
          <div style={{background:"rgba(255,255,255,0.06)",borderRadius:14,padding:14,marginTop:4}}>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Klientas</label>
              <select value={form.client_id} onChange={e=>setForm(f=>({...f,client_id:e.target.value}))} style={{...inp,width:"100%"}}>
                <option value="" style={{background:"#3a0a20"}}>— Pasirinkite —</option>
                {clients.map(c => <option key={c.id} value={c.id} style={{background:"#3a0a20"}}>{c.name}</option>)}
              </select>
            </div>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Savaitės diena</label>
              <select value={form.day_of_week} onChange={e=>setForm(f=>({...f,day_of_week:parseInt(e.target.value)}))} style={{...inp,width:"100%"}}>
                {DAYS.map((d,i) => <option key={i} value={i+1} style={{background:"#3a0a20"}}>{d}</option>)}
              </select>
            </div>
            <div style={{display:"flex",gap:8,marginBottom:12}}>
              <div style={{flex:1,minWidth:0}}>
                <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Nuo</label>
                <TimeSelect value={form.start_time} onChange={v=>setForm(f=>({...f,start_time:v}))} />
              </div>
              <div style={{flex:1,minWidth:0}}>
                <label style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"block",marginBottom:5}}>Iki</label>
                <TimeSelect value={form.end_time} onChange={v=>setForm(f=>({...f,end_time:v}))} />
              </div>
            </div>
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>setShowAdd(false)} style={{flex:1,padding:"10px",borderRadius:10,border:"1px solid rgba(255,255,255,0.2)",background:"transparent",color:"rgba(255,255,255,0.6)",fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>Atšaukti</button>
              <button onClick={handleAdd} disabled={saving||!form.client_id} style={{flex:2,padding:"10px",borderRadius:10,border:"none",background:"linear-gradient(135deg,#6D1B3B,#AD1457)",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
                {saving?"Saugoma...":"Priskirti"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Bendras skirtukų juostos komponentas — naudojamas ir kalendoriuje (kuris
// dabar yra numatytasis rezervacijų langas), ir sąraše. "Kalendorius" grąžina
// į pagrindinį vaizdą, likusieji perjungia į sąrašą su atitinkamu filtru.
// "Laukia" ir "Patvirtintos" čia nebėra, nes abu statusai pilnai matomi ir
// valdomi tiesiai kalendoriuje (mėnesio tinklelyje ir dienos juostoje).
function FilterTabs({ active, bookings, onSelect }) {
  const tabs = [{k:"calendar",l:"Kalendorius"},{k:"rejected",l:"Atmestos"},{k:"cancelled",l:"Atšauktos"},{k:"all",l:"Visos"}];
  return (
    <div style={{display:"flex",gap:6,marginBottom:16}}>
      {tabs.map(f=>(
        <button key={f.k} onClick={()=>onSelect(f.k)} style={{flex:1,padding:"8px 4px",borderRadius:12,border:"none",background:active===f.k?"#AD1457":"rgba(255,255,255,0.1)",color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:3}}>
          {f.k==="calendar" && <Calendar size={10} />}{f.l}
          {f.k!=="all" && f.k!=="calendar" && <span style={{marginLeft:2,opacity:0.7}}>({bookings.filter(b=>b.status===f.k).length})</span>}
        </button>
      ))}
    </div>
  );
}

// ── Treniruočių kalendorius (admin) ───────────────────────────────────────────
// Rodo mėnesio tinklelį — dienos su patvirtintomis treniruotėmis pažymėtos,
// paspaudus dieną matoma visų tos dienos treniruočių (klientų) apžvalga.
// Kiek laiko liko iki įprasto (pastovaus) laiko patvirtinimo termino —
// trumpas, žmogui skaitomas tekstas ("liko 2 d. 5 val." ir pan.).
function formatTimeLeft(deadline) {
  const ms = deadline.getTime() - Date.now();
  if (ms <= 0) return "terminas baigėsi";
  const totalHours = Math.floor(ms / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `liko ${days} d. ${hours} val.`;
  if (totalHours > 0) return `liko ${totalHours} val.`;
  return `liko ${Math.max(1, Math.floor(ms / 60000))} min.`;
}

function TrainerCalendar({ bookings, clients, onClose, onOpenClient, onApprove, onReload, onTabSelect, onOpenRecurring, onOpenSchedule }) {
  const isDesktop = useIsDesktop();
  const [calMonth, setCalMonth] = useState({ y: new Date().getFullYear(), m: new Date().getMonth() });
  const [selectedDate, setSelectedDate] = useState(null);
  const [schedule, setSchedule] = useState([]);
  const [exceptions, setExceptions] = useState([]);
  const [recurringSlots, setRecurringSlots] = useState([]);
  const [reschedulingBooking, setReschedulingBooking] = useState(null);
  const today = todayStr();

  useEffect(() => {
    Promise.all([
      pb.collection("trainer_schedule").getFullList({ filter:"is_active=true", requestKey:null }).catch(()=>[]),
      pb.collection("schedule_exceptions").getFullList({ requestKey:null }).catch(()=>[]),
      pb.collection("recurring_slots").getFullList({ filter:"is_active=true", requestKey:null }).catch(()=>[]),
    ]).then(([sch, exc, rec]) => { setSchedule(sch); setExceptions(exc); setRecurringSlots(rec); });
  }, []);

  const daysInMonth = new Date(calMonth.y, calMonth.m+1, 0).getDate();
  const firstDay = new Date(calMonth.y, calMonth.m, 1).getDay();
  const offset = firstDay===0 ? 6 : firstDay-1;

  // Mėnesio tinklelyje skaičiuojamos IR patvirtintos, IR laukiančios
  // rezervacijos — kad laukiančios matytųsi iš karto, nepasirinkus
  // konkrečios dienos (atskiro "Laukia" skirtuko daugiau nėra).
  const bookingsByDate = {};
  bookings.forEach(b => {
    if (b.status !== "approved" && b.status !== "pending") return;
    (bookingsByDate[b.date] ||= []).push(b);
  });

  // Visos tos dienos rezervacijos (patvirtintos ir laukiančios — abi užima
  // laiką grafike), kad laisvi laikai matytųsi tarpuose tarp jų, ne atskirai.
  const dayBookings = selectedDate
    ? bookings.filter(b => b.date===selectedDate && (b.status==="approved"||b.status==="pending")).slice().sort((a,b)=>timeToMin(a.start_time)-timeToMin(b.start_time))
    : [];

  // Laisvi laikai pasirinktai dienai — trenerės grafikas tai dienai minus jau
  // užimti (laukiantys ar patvirtinti) laikai, blokuotos išimtys (atostogos ir
  // pan.) ir dar neatsakyti klientų įprasti (pastovūs) laikai.
  function isSlotBlocked(dateStr, slotStart, slotEnd) {
    const slotS = timeToMin(slotStart), slotE = timeToMin(slotEnd);
    return exceptions.some(ex => {
      const exEnd = ex.end_date || ex.date;
      if (dateStr < ex.date || dateStr > exEnd) return false;
      if (ex.all_day) return true;
      const exS = timeToMin(ex.start_time), exE = timeToMin(ex.end_time);
      return slotS < exE && slotE > exS;
    });
  }
  function heldByRecurring(dateStr, slotStart) {
    if (!isRecurringHoldActive(dateStr)) return false;
    const rec = recurringSlots.find(r => r.day_of_week === dowOf(dateStr) && r.start_time === slotStart);
    if (!rec) return false;
    return !bookings.some(b => b.date === dateStr && b.start_time === slotStart); // jei jau atsakyta — matoma tarp dayBookings
  }

  const vacation = selectedDate ? exceptions.find(ex => ex.all_day && selectedDate >= ex.date && selectedDate <= (ex.end_date||ex.date)) : null;
  const daySchedule = selectedDate ? schedule.find(s => s.day_of_week === dowOf(selectedDate)) : null;
  const takenStarts = new Set(
    selectedDate ? bookings.filter(b => b.date===selectedDate && (b.status==="pending"||b.status==="approved")).map(b=>b.start_time) : []
  );
  const freeSlots = (selectedDate && daySchedule && !vacation)
    ? generateSlots(daySchedule.start_time, daySchedule.end_time, daySchedule.slot_duration)
        .filter(s => !takenStarts.has(s.start) && !isSlotBlocked(selectedDate, s.start, s.end) && !heldByRecurring(selectedDate, s.start))
    : [];

  // "Užmigdyti" (rezervuoti, bet dar nepatvirtinti) įprasti laikai — laikas
  // priklauso konkrečiam klientui iki termino (ketvirtadienio 23:59), po jo
  // atsirakina visiems. Kitaip šis laikas tiesiog "dingsta" iš dienos vaizdo
  // (nei laisvas, nei rezervacija), ir nematyti, kodėl jo negalima pasiūlyti.
  const heldSlots = (selectedDate && !vacation)
    ? recurringSlots
        .filter(r => r.day_of_week === dowOf(selectedDate) && heldByRecurring(selectedDate, r.start_time))
    : [];

  // Vieninga dienos laiko juosta — rezervacijos, laisvi ir užmigdyti laikai
  // sumaišyti chronologine tvarka, kad viskas matytųsi vienoje vietoje.
  const dayTimeline = [
    ...dayBookings.map(b => ({ type:"booking", start:b.start_time, end:b.end_time, booking:b })),
    ...freeSlots.map(s => ({ type:"free", start:s.start, end:s.end })),
    ...heldSlots.map(r => ({ type:"held", start:r.start_time, end:r.end_time, held:r })),
  ].sort((a,b)=>timeToMin(a.start)-timeToMin(b.start));

  return (
    <div style={{position:isDesktop?"absolute":"fixed",inset:0,zIndex:500,background:"linear-gradient(160deg,#2d0a1a 0%,#6D1B3B 40%,#AD1457 100%)",overflowY:"auto",overscrollBehavior:"contain",WebkitOverflowScrolling:"touch",paddingBottom:80,fontFamily:"-apple-system,sans-serif"}}>
      <div style={{background:"rgba(0,0,0,0.2)",borderBottom:"1px solid rgba(255,255,255,0.1)",paddingTop:isDesktop?"20px":"max(env(safe-area-inset-top), 20px)", paddingLeft:"20px", paddingRight:"20px", paddingBottom:"16px",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",position:"sticky",top:0,zIndex:10}}>
        <button onClick={onClose} style={{background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 14px",color:"#fff",fontSize:14,cursor:"pointer",display:"flex",alignItems:"center",gap:5}}><ChevronLeft size={14} />Atgal</button>
        <h1 style={{fontSize:15,fontWeight:700,color:"#fff",margin:0,flex:1,display:"flex",alignItems:"center",gap:6}}><Calendar size={15} />Rezervacijos</h1>
        <button onClick={onOpenRecurring} style={{background:"rgba(255,255,255,0.08)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 12px",color:"#fff",fontSize:12,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:5}}><Repeat size={12} />Įprasti</button>
        <button onClick={onOpenSchedule} style={{background:"rgba(255,255,255,0.08)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 12px",color:"#fff",fontSize:12,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:5}}><Settings size={12} />Darbo laikas</button>
      </div>

      <div style={{maxWidth:480,margin:"0 auto",padding:16}}>
        <FilterTabs active="calendar" bookings={bookings} onSelect={onTabSelect} />
        <div style={{background:"rgba(0,0,0,0.2)",borderRadius:16,padding:16,marginBottom:16}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <button onClick={()=>setCalMonth(p=>{ const d=new Date(p.y,p.m-1,1); return{y:d.getFullYear(),m:d.getMonth()}; })}
              style={{background:"rgba(255,255,255,0.1)",border:"none",borderRadius:8,padding:"6px 12px",color:"#fff",cursor:"pointer",fontSize:14}}>◀</button>
            <span style={{color:"#fff",fontWeight:700,fontSize:14}}>{MONTHS[calMonth.m]} {calMonth.y}</span>
            <button onClick={()=>setCalMonth(p=>{ const d=new Date(p.y,p.m+1,1); return{y:d.getFullYear(),m:d.getMonth()}; })}
              style={{background:"rgba(255,255,255,0.1)",border:"none",borderRadius:8,padding:"6px 12px",color:"#fff",cursor:"pointer",fontSize:14}}>▶</button>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:3,marginBottom:6}}>
            {["P","A","T","K","P","Š","S"].map((d,i)=><div key={i} style={{textAlign:"center",fontSize:9,color:"rgba(255,255,255,0.35)"}}>{d}</div>)}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:3}}>
            {Array(offset).fill(null).map((_,i)=><div key={"e"+i}/>)}
            {Array(daysInMonth).fill(null).map((_,i)=>{
              const d=i+1;
              const ds=`${calMonth.y}-${String(calMonth.m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
              const dayBk = bookingsByDate[ds] || [];
              const count = dayBk.length;
              const hasPending = dayBk.some(b => b.status === "pending");
              const isSel = selectedDate===ds;
              const isToday = ds===today;
              const isPast = ds<today;
              const isVacationDay = exceptions.some(ex => ex.all_day && ds >= ex.date && ds <= (ex.end_date||ex.date));
              const hasHold = !isPast && !isVacationDay && recurringSlots.some(r => r.day_of_week === dowOf(ds) && heldByRecurring(ds, r.start_time));
              return (
                <button key={d} onClick={()=>setSelectedDate(ds)} style={{
                  aspectRatio:"1", borderRadius:8,
                  border: isSel ? "2px solid rgba(255,255,255,0.9)" : isToday ? "1.5px solid rgba(255,255,255,0.5)" : isVacationDay ? "1.5px dashed rgba(255,100,100,0.45)" : "none",
                  background: isSel ? "rgba(255,255,255,0.25)" : count>0 ? (hasPending ? "rgba(255,200,0,0.25)" : "rgba(46,204,113,0.3)") : isVacationDay ? "rgba(255,100,100,0.08)" : "transparent",
                  color: count>0 ? "#fff" : isPast ? "rgba(255,255,255,0.15)" : isVacationDay ? "rgba(255,160,160,0.6)" : "rgba(255,255,255,0.4)",
                  fontWeight: count>0?700:400, fontSize:12, cursor:"pointer", fontFamily:"inherit", position:"relative",
                }}>
                  {d}
                  {count>0 && <span style={{position:"absolute",bottom:1,left:"50%",transform:"translateX(-50%)",fontSize:8,fontWeight:800,color:hasPending?"#FFD700":"#2ECC71",background:"rgba(0,0,0,0.4)",borderRadius:6,padding:"0 3px",lineHeight:1.4}}>{count}</span>}
                  {hasHold && <Lock size={8} color="#C4B8FF" style={{position:"absolute",top:2,right:2}} />}
                </button>
              );
            })}
          </div>
        </div>

        {selectedDate && (
          <div style={{background:"rgba(0,0,0,0.2)",borderRadius:16,padding:16}}>
            <p style={{fontSize:13,fontWeight:700,color:"#fff",margin:"0 0 12px",display:"flex",alignItems:"center",gap:6}}><Calendar size={13} />{selectedDate}</p>
            {vacation ? (
              <p style={{color:"rgba(255,255,255,0.35)",fontSize:13,textAlign:"center",padding:"16px 0"}}>Šią dieną nedirbama{vacation.reason ? ` — ${vacation.reason}` : ""}</p>
            ) : dayTimeline.length===0 ? (
              !daySchedule ? (
                <p style={{color:"rgba(255,255,255,0.35)",fontSize:13,textAlign:"center",padding:"16px 0"}}>Šią savaitės dieną pagal grafiką nedirbama</p>
              ) : (
                <p style={{color:"rgba(255,255,255,0.35)",fontSize:13,textAlign:"center",padding:"16px 0"}}>Šią dieną treniruočių nėra</p>
              )
            ) : (
              dayTimeline.map((item,i) => item.type==="free" ? (
                <div key={"free-"+i} style={{background:"rgba(127,255,176,0.06)",border:"1px dashed rgba(127,255,176,0.3)",borderRadius:12,padding:"9px 14px",marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <span style={{fontSize:12,fontWeight:700,color:"rgba(127,255,176,0.85)"}}>Laisva</span>
                  <span style={{fontSize:12,fontWeight:700,color:"rgba(127,255,176,0.85)",display:"flex",alignItems:"center",gap:4}}><Timer size={12} />{item.start}–{item.end}</span>
                </div>
              ) : item.type==="held" ? (
                <div key={"held-"+i} style={{background:"rgba(140,120,255,0.1)",border:"1px solid rgba(140,120,255,0.3)",borderRadius:12,padding:"10px 14px",marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <div>
                    <p style={{fontSize:13,fontWeight:700,color:"#C4B8FF",margin:"0 0 2px",display:"flex",alignItems:"center",gap:5}}><Lock size={11} />{clients[item.held.client_id]?.name || "Nežinomas klientas"}</p>
                    <p style={{fontSize:10,fontWeight:700,color:"rgba(196,184,255,0.7)",margin:0}}>Įprastas laikas · {formatTimeLeft(recurringDeadline(selectedDate))}</p>
                  </div>
                  <span style={{fontSize:12,fontWeight:700,color:"#C4B8FF",display:"flex",alignItems:"center",gap:4,flexShrink:0}}><Timer size={12} />{item.start}–{item.end}</span>
                </div>
              ) : (
                <div key={item.booking.id} style={{background: item.booking.status==="pending" ? "rgba(255,200,0,0.08)" : "rgba(255,255,255,0.08)", border: item.booking.status==="pending" ? "1px solid rgba(255,200,0,0.25)" : "none", borderRadius:12, padding:"10px 14px",marginBottom:8}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <div>
                      {clients[item.booking.client_id] && onOpenClient ? (
                        <button onClick={()=>onOpenClient(clients[item.booking.client_id])} style={{background:"none",border:"none",padding:0,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:4,margin:"0 0 2px"}}>
                          <span style={{fontSize:13,fontWeight:700,color:"#89CFF0",textDecoration:"underline"}}>{clients[item.booking.client_id].name}</span>
                          <ChevronRight size={10} color="#89CFF0" />
                        </button>
                      ) : (
                        <p style={{fontSize:13,fontWeight:700,color:"#fff",margin:"0 0 2px"}}>{clients[item.booking.client_id]?.name||"Nežinomas"}</p>
                      )}
                      {item.booking.status==="pending" && <p style={{fontSize:10,fontWeight:700,color:"#FFD700",margin:"0 0 2px"}}>Laukia patvirtinimo</p>}
                      {item.booking.notes && <p style={{fontSize:11,color:"rgba(255,255,255,0.4)",margin:0,fontStyle:"italic"}}>"{item.booking.notes}"</p>}
                    </div>
                    <span style={{fontSize:12,fontWeight:700,color:"#7FFFB0",display:"flex",alignItems:"center",gap:4,flexShrink:0}}><Timer size={12} />{item.start}–{item.end}</span>
                  </div>
                  {item.booking.status==="pending" && (
                    <PendingBookingActions booking={item.booking} clientName={clients[item.booking.client_id]?.name||"Klientas"}
                      onApprove={()=>onApprove(item.booking, clients[item.booking.client_id]?.name||"Klientas")} onDone={onReload} />
                  )}
                  {/* Kompaktiški, nuosaikūs veiksmai (ne akcentas) — pagrindinis
                      dėmesys lieka PendingBookingActions patvirtinimui. */}
                  <div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
                    {(item.booking.status==="pending" || item.booking.status==="approved") && (
                      <button onClick={()=>setReschedulingBooking(item.booking)} style={{padding:"6px 10px",borderRadius:8,border:"1px solid rgba(110,198,255,0.25)",background:"rgba(255,255,255,0.04)",color:"rgba(110,198,255,0.85)",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:4}}>
                        <Calendar size={11} />Perkelti
                      </button>
                    )}
                    {item.booking.status==="approved" && item.booking.date >= today && (
                      <AdminCancelButton booking={item.booking} clientName={clients[item.booking.client_id]?.name||"Klientas"} onCancelled={onReload} compact />
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {reschedulingBooking && (
        <RescheduleModal
          booking={reschedulingBooking}
          clientName={clients[reschedulingBooking.client_id]?.name || "Klientas"}
          onClose={() => setReschedulingBooking(null)}
          onRescheduled={() => { setReschedulingBooking(null); onReload(); }}
        />
      )}
    </div>
  );
}

// ── Rezervacijų sąrašas (admin) ───────────────────────────────────────────────
export default function BookingAdmin({ onClose, onOpenClient }) {
  const isDesktop = useIsDesktop();
  const [view, setView]           = useState("calendar"); // calendar | list | schedule | recurring
  const [bookings, setBookings]   = useState([]);
  const [clients, setClients]     = useState({});
  const [loading, setLoading]     = useState(true);
  const [filter, setFilter]       = useState("all");
  const [search, setSearch]       = useState("");
  const [visibleCount, setVisibleCount] = useState(8);
  const [showPast, setShowPast]   = useState(false);
  const [actionError, setActionError] = useState("");
  const [reschedulingBooking, setReschedulingBooking] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingOne, setDeletingOne] = useState(false);
  const [confirmDeleteAllPast, setConfirmDeleteAllPast] = useState(null); // {toDelete} | null
  const [deletingAllPast, setDeletingAllPast] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [bk, cl] = await Promise.all([
      pb.collection("bookings").getFullList({ sort:"-created", requestKey:null }).catch(()=>[]),
      pb.collection("users").getFullList({ filter:'role="client"', requestKey:null }).catch(()=>[]),
    ]);
    const clientMap = {};
    cl.forEach(c => { clientMap[c.id] = c; });
    // Archyvuoti įrašai (žr. handleDelete/handleDeleteAllPast žemiau) iš DB
    // niekada nebetrinami — tik pažymimi — tad čia tiesiog paslepiame juos
    // nuo sąrašų, lygiai taip, kaip anksčiau juos pašalindavo tikras trynimas.
    setBookings(bk.filter(b => !b.archived));
    setClients(clientMap);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handlePullRefresh() { haptic(); await load(); }
  const scrollRef = useRef(null);
  const { pull, refreshing: pullRefreshing, handlers: pullHandlers } = usePullToRefresh(scrollRef, handlePullRefresh);


  // Patvirtinant iškart parsiunčiamas .ics ir pažymima, kad jau įtraukta į
  // kalendorių — nebereikia atskiro veiksmo ir vėliau nebeaišku, ar jau pridėta.
  // Lokali būsena atnaujinama TIK jei PocketBase įrašymas tikrai pavyko — anksčiau
  // buvo atnaujinama visada, todėl tylus serverio klaidos atvejis atrodydavo kaip
  // sėkmė ekrane, o duomenų bazėje reikšmė likdavo nepakeista.
  async function handleApprove(booking, clientName) {
    setActionError("");
    const ok = await pb.collection("bookings").update(booking.id, { status:"approved", added_to_calendar:true }).then(()=>true).catch(()=>false);
    if (ok) {
      setBookings(prev => prev.map(b => b.id===booking.id ? {...b,status:"approved",added_to_calendar:true} : b));
      const sessionLabel = await computeSessionLabel({ ...booking, status:"approved" });
      downloadIcal(booking, clientName, sessionLabel);
    } else {
      setActionError("Nepavyko patvirtinti rezervacijos — patikrinkite interneto ryšį arba PocketBase teises ir bandykite dar kartą.");
    }
  }

  // PocketBase įrašymas PIRMIAU, failo atsisiuntimas PASKUI (kaip handleApprove
  // aukščiau) — mobiliuosiuose .ics atsisiuntimas dažnai atidaro sisteminį
  // "Pridėti į kalendorių" langą ir nustumia programėlę į foną, o tai gali
  // nutraukti tuo metu dar vykstantį PocketBase užklausimą.
  async function handleAddToCalendar(booking, clientName) {
    setActionError("");
    const ok = await pb.collection("bookings").update(booking.id, { added_to_calendar:true }).then(()=>true).catch(()=>false);
    if (ok) {
      setBookings(prev => prev.map(b => b.id===booking.id ? {...b,added_to_calendar:true} : b));
      const sessionLabel = await computeSessionLabel(booking);
      downloadIcal(booking, clientName, sessionLabel);
    } else {
      setActionError("Nepavyko pažymėti kaip pridėtos — patikrinkite interneto ryšį ir bandykite dar kartą.");
    }
  }

  // Vienkartinis sutvarkymas senoms rezervacijoms, kurios jau realiai buvo
  // rankiniu būdu įtrauktos į kalendorių prieš atsirandant šiam žymėjimui —
  // pažymi visas kaip pridėtas, be pakartotinio atsisiuntimo.
  async function handleMarkAllAdded() {
    setActionError("");
    const toMark = bookings.filter(b => b.status==="approved" && !b.added_to_calendar);
    // Skirtingas requestKey kiekvienam — kitaip PocketBase SDK vienu metu
    // siunčiamus update() į tą pačią kolekciją laiko dublikatais ir
    // automatiškai atšaukia ankstesnius, paliekant tik paskutinį.
    const results = await Promise.all(toMark.map(b => pb.collection("bookings").update(b.id, { added_to_calendar:true }, { requestKey: `mark-added-${b.id}` }).then(()=>b.id).catch(()=>null)));
    const okIds = new Set(results.filter(Boolean));
    setBookings(prev => prev.map(b => okIds.has(b.id) ? {...b,added_to_calendar:true} : b));
    const failedCount = toMark.length - okIds.size;
    if (failedCount > 0) setActionError(`${failedCount} rezervacijos(-ų) nepavyko pažymėti kaip pridėtos — bandykite dar kartą.`);
  }

  function handleDelete(id) { setConfirmDeleteId(id); }

  // NIEKADA tikrai neištrina iš duomenų bazės (archyvuoja) — kitaip
  // training_packages.credits_used (kurį credits.pb.js serveryje skaičiuoja
  // nuo esamų bookings įrašų) tyliai "susimažintų", nors treniruotė realiai
  // įvyko, ir nebebūtų kaip to atsekti. Archyvuotas įrašas lieka DB, tiesiog
  // paslėptas nuo sąrašų (žr. load() aukščiau) ir toliau teisingai
  // skaičiuojamas kreditų apskaitoje.
  async function confirmDeleteOne() {
    setDeletingOne(true);
    await pb.collection("bookings").update(confirmDeleteId, { archived: true }).catch(()=>{});
    setBookings(prev => prev.filter(b => b.id !== confirmDeleteId));
    setDeletingOne(false);
    setConfirmDeleteId(null);
  }

  function handleRescheduled(updatedBooking) {
    setBookings(prev => prev.map(b => b.id === updatedBooking.id ? updatedBooking : b));
    setReschedulingBooking(null);
  }

  // Archyvavimas (ne tikras trynimas) niekada neišima įrašo iš DB, tad
  // ankstesnės "ar šis įrašas saugus trinti" apsaugos (dėl kreditų
  // apskaitos ar mėnesio nemokamų atšaukimų limito) nebereikalingos —
  // galima archyvuoti VISAS praeities rezervacijas be išskirčių.
  function handleDeleteAllPast() {
    const toDelete = bookings.filter(b => b.date < today);
    if (toDelete.length === 0) return;
    setConfirmDeleteAllPast({ toDelete });
  }

  async function confirmDeleteAllPastRun() {
    const { toDelete } = confirmDeleteAllPast;
    setDeletingAllPast(true);
    setActionError("");
    // Skirtingas requestKey kiekvienam — ta pati priežastis kaip aukščiau.
    const results = await Promise.all(toDelete.map(b => pb.collection("bookings").update(b.id, { archived: true }, { requestKey: `archive-booking-${b.id}` }).then(() => b.id).catch(() => null)));
    const okIds = new Set(results.filter(Boolean));
    setBookings(prev => prev.filter(b => !okIds.has(b.id)));
    const failedCount = toDelete.length - okIds.size;
    if (failedCount > 0) setActionError(`${failedCount} rezervacijos(-ų) nepavyko archyvuoti — bandykite dar kartą.`);
    setDeletingAllPast(false);
    setConfirmDeleteAllPast(null);
  }

  // Kalendorius dabar yra numatytasis ("namų") rezervacijų vaizdas —
  // skirtukai (žr. FilterTabs) veda į filtruotą sąrašą, o sąrašo "Atgal"
  // grąžina atgal į kalendorių. Tik pats kalendoriaus "Atgal" iš tikrųjų
  // uždaro visą rezervacijų ekraną (žr. onClose={onClose} žemiau).
  function handleTabSelect(k) {
    if (k === "calendar") { setView("calendar"); }
    else { setFilter(k); setView("list"); setVisibleCount(8); }
  }

  if (view === "schedule") return <ScheduleSettings onClose={()=>setView("calendar")} />;
  if (view === "recurring") return <RecurringSlotsSettings onClose={()=>setView("calendar")} />;
  if (view === "calendar") return <TrainerCalendar bookings={bookings} clients={clients} onClose={onClose} onOpenClient={onOpenClient} onApprove={handleApprove} onReload={load}
    onTabSelect={handleTabSelect} onOpenRecurring={()=>setView("recurring")} onOpenSchedule={()=>setView("schedule")} />;

  const today = todayStr();
  const statusFiltered = bookings.filter(b => filter==="all" || b.status===filter);
  const pastHidden = showPast ? statusFiltered : statusFiltered.filter(b => b.date >= today);
  const hiddenPastCount = statusFiltered.length - pastHidden.length;
  const q = search.trim().toLowerCase();
  const filtered = q ? pastHidden.filter(b => clients[b.client_id]?.name?.toLowerCase().includes(q)) : pastHidden;

  return (
    <div ref={scrollRef} {...pullHandlers} style={{position:isDesktop?"absolute":"fixed",inset:0,zIndex:500,background:"linear-gradient(160deg,#2d0a1a 0%,#6D1B3B 40%,#AD1457 100%)",overflowY:"auto",overscrollBehavior:"contain",WebkitOverflowScrolling:"touch",paddingBottom:80,fontFamily:"-apple-system,sans-serif"}}>
      <div style={{ height: pull, overflow:"hidden", display:"flex", alignItems:"flex-end", justifyContent:"center", transition: pull === 0 ? "height 0.25s ease" : "none" }}>
        <Refresh size={18} color="rgba(255,255,255,0.6)" style={{ marginBottom:8, animation: (pullRefreshing || pull >= 70) ? "spin 0.7s linear infinite" : "none", opacity: Math.min(1, pull / 70) }} />
      </div>
      <div style={{background:"rgba(0,0,0,0.2)",borderBottom:"1px solid rgba(255,255,255,0.1)",paddingTop:isDesktop?"20px":"max(env(safe-area-inset-top), 20px)", paddingLeft:"20px", paddingRight:"20px", paddingBottom:"16px",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",position:"sticky",top:0,zIndex:10}}>
        <button onClick={()=>setView("calendar")} style={{background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 14px",color:"#fff",fontSize:14,cursor:"pointer",display:"flex",alignItems:"center",gap:5}}><ChevronLeft size={14} />Atgal</button>
        <h1 style={{fontSize:15,fontWeight:700,color:"#fff",margin:0,flex:1,display:"flex",alignItems:"center",gap:6}}><Calendar size={15} />Rezervacijos</h1>
        <button onClick={()=>setView("recurring")} style={{background:"rgba(255,255,255,0.08)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 12px",color:"#fff",fontSize:12,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:5}}><Repeat size={12} />Įprasti</button>
        <button onClick={()=>setView("schedule")} style={{background:"rgba(255,255,255,0.08)",border:"1px solid rgba(255,255,255,0.15)",borderRadius:12,padding:"8px 12px",color:"#fff",fontSize:12,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:5}}><Settings size={12} />Darbo laikas</button>
      </div>

      {reschedulingBooking && (
        <RescheduleModal
          booking={reschedulingBooking}
          clientName={clients[reschedulingBooking.client_id]?.name || "Klientas"}
          onClose={() => setReschedulingBooking(null)}
          onRescheduled={handleRescheduled}
        />
      )}

      {confirmDeleteId && (
        <ConfirmModal title="Archyvuoti rezervacijos įrašą?"
          message="Įrašas nebesirodys sąrašuose, bet NEBUS ištrintas iš duomenų bazės — kreditų apskaita ir audito istorija (PackageAdmin → Peržiūrėti įskaičiuotas rezervacijas) išliks tikslūs."
          confirming={deletingOne} onConfirm={confirmDeleteOne} onClose={() => setConfirmDeleteId(null)} />
      )}
      {confirmDeleteAllPast && (
        <ConfirmModal title="Archyvuoti praeities rezervacijas?"
          message={`Archyvuoti ${confirmDeleteAllPast.toDelete.length} praeities rezervacijos(-ų) įrašą(-us)? Jie nebesirodys sąrašuose, bet NEBUS ištrinti iš duomenų bazės — kreditų apskaita ir audito istorija (PackageAdmin → Peržiūrėti įskaičiuotas rezervacijas) išliks tikslūs.`}
          confirming={deletingAllPast} onConfirm={confirmDeleteAllPastRun} onClose={() => setConfirmDeleteAllPast(null)} />
      )}

      <div style={{maxWidth:480,margin:"0 auto",padding:16}}>
        {actionError && (
          <div style={{background:"rgba(255,100,100,0.12)",border:"1px solid rgba(255,100,100,0.3)",borderRadius:12,padding:"10px 12px",marginBottom:12,display:"flex",alignItems:"flex-start",gap:8}}>
            <AlertTriangle size={14} color="#FF8888" style={{flexShrink:0,marginTop:1}} />
            <p style={{fontSize:12,color:"#FFB3B3",margin:0,flex:1}}>{actionError}</p>
            <button onClick={()=>setActionError("")} style={{background:"none",border:"none",color:"#FFB3B3",cursor:"pointer",padding:0,flexShrink:0}}><Close size={12} /></button>
          </div>
        )}
        <FilterTabs active={filter} bookings={bookings} onSelect={handleTabSelect} />

        {filter==="all" && bookings.some(b => b.status==="approved" && !b.added_to_calendar) && (
          <button onClick={handleMarkAllAdded} style={{width:"100%",padding:"10px",marginBottom:12,borderRadius:12,border:"1.5px dashed rgba(127,255,176,0.35)",background:"rgba(127,255,176,0.06)",color:"#7FFFB0",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
            <CheckCircle size={13} />Jau anksčiau pridėjau visas rankiniu būdu — pažymėti visas kaip pridėtas
          </button>
        )}

        {statusFiltered.length > 8 && (
          <SearchInput value={search} onChange={v=>{setSearch(v);setVisibleCount(8);}} placeholder="Ieškoti kliento pagal vardą..." />
        )}

        {(hiddenPastCount > 0 || showPast) && (
          <button onClick={()=>{setShowPast(s=>!s);setVisibleCount(8);}} style={{width:"100%",padding:"9px",marginBottom:12,borderRadius:12,border:"1px solid rgba(255,255,255,0.15)",background:"rgba(255,255,255,0.06)",color:"rgba(255,255,255,0.6)",fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>
            {showPast ? "Slėpti praeities įrašus" : `Rodyti praeities įrašus (${hiddenPastCount})`}
          </button>
        )}

        {showPast && bookings.some(b => b.date < today) && (
          <button onClick={handleDeleteAllPast} style={{width:"100%",padding:"9px",marginBottom:12,borderRadius:12,border:"1px solid rgba(255,100,100,0.3)",background:"rgba(255,100,100,0.08)",color:"#FF8888",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
            <Trash size={12} />Archyvuoti visas praeities rezervacijas
          </button>
        )}

        {loading && <SkeletonList rows={4} lines={[["50%",14],["70%",11]]} />}

        {!loading && filtered.length===0 && (
          <div style={{background:"rgba(255,255,255,0.06)",borderRadius:16,padding:"28px 16px",textAlign:"center",border:"2px dashed rgba(255,255,255,0.12)"}}>
            <p style={{color:"rgba(255,255,255,0.4)",fontSize:14}}>Rezervacijų nerasta</p>
          </div>
        )}

        {filtered.slice(0, visibleCount).map(b => {
          const client = clients[b.client_id];
          return (
            <div key={b.id} style={{background:STATUS_COLOR[b.status]||"rgba(255,255,255,0.08)",borderRadius:16,padding:"14px 16px",marginBottom:10,border:"1px solid rgba(255,255,255,0.12)"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                <div>
                  {client && onOpenClient ? (
                    <button onClick={()=>onOpenClient(client)} style={{background:"none",border:"none",padding:0,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:4,margin:"0 0 2px"}}>
                      <span style={{fontSize:14,fontWeight:700,color:"#89CFF0",textDecoration:"underline"}}>{client.name}</span>
                      <ChevronRight size={11} color="#89CFF0" />
                    </button>
                  ) : (
                    <p style={{fontSize:14,fontWeight:700,color:"#fff",margin:"0 0 2px"}}>{client?.name||"Nežinomas"}</p>
                  )}
                  <p style={{fontSize:12,color:"rgba(255,255,255,0.5)",margin:0,display:"flex",alignItems:"center",gap:5}}>
                    <Calendar size={11} />{b.date} · <Timer size={11} />{b.start_time}–{b.end_time}
                  </p>
                  {b.notes && <p style={{fontSize:11,color:"rgba(255,255,255,0.4)",margin:"4px 0 0",fontStyle:"italic"}}>"{b.notes}"</p>}
                  {b.cancel_reason && <p style={{fontSize:11,color:"rgba(255,130,130,0.7)",margin:"4px 0 0",display:"flex",alignItems:"center",gap:5}}><Ban size={11} />{b.cancelled_by==="client"?"Klientas":"Trenerė"}: {b.cancel_reason}</p>}
                </div>
                <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4,flexShrink:0}}>
                  <span style={{fontSize:11,fontWeight:700,color:"#fff",background:"rgba(0,0,0,0.2)",borderRadius:8,padding:"3px 10px",whiteSpace:"nowrap",display:"inline-flex",alignItems:"center",gap:4}}>
                    {(() => { const st = STATUS_LABEL[b.status]; return st ? <><st.Icon size={11} />{st.label}</> : null; })()}
                  </span>
                  {b.status==="approved" && (
                    b.added_to_calendar ? (
                      <span style={{fontSize:9,fontWeight:700,color:"#7FFFB0",display:"inline-flex",alignItems:"center",gap:3,whiteSpace:"nowrap"}}><CheckCircle size={9} />Kalendoriuje</span>
                    ) : (
                      <span style={{fontSize:9,fontWeight:700,color:"#FFD700",display:"inline-flex",alignItems:"center",gap:3,whiteSpace:"nowrap"}}><AlertTriangle size={9} />Nepridėta</span>
                    )
                  )}
                </div>
              </div>
              {b.status==="pending" && (
                <PendingBookingActions booking={b} clientName={client?.name||"Klientas"}
                  onApprove={()=>handleApprove(b, client?.name||"Klientas")} onDone={load} />
              )}
              {b.status==="approved" && (
                <div style={{display:"flex",gap:8,marginTop:8}}>
                  {b.added_to_calendar ? (
                    <div style={{flex:2,padding:"9px",borderRadius:10,border:"1px solid rgba(127,255,176,0.25)",background:"rgba(127,255,176,0.05)",color:"rgba(127,255,176,0.7)",fontSize:12,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                      <CheckCircle size={13} />Kalendoriuje
                    </div>
                  ) : (
                    <button onClick={()=>handleAddToCalendar(b, client?.name||"Klientas")} style={{flex:2,padding:"9px",borderRadius:10,border:"1px solid rgba(127,255,176,0.4)",background:"rgba(127,255,176,0.1)",color:"#7FFFB0",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                      <Phone size={13} />Įtraukti į kalendorių
                    </button>
                  )}
                  {/* "Atšaukti" tik būsimoms rezervacijoms — praeities (jau
                      įvykusios) treniruotės atšaukimas per credits.pb.js
                      hook'ą grąžintų kreditą už treniruotę, kuri realiai
                      jau įvyko. */}
                  {b.date >= today && <AdminCancelButton booking={b} clientName={client?.name||"Klientas"} onCancelled={load} />}
                </div>
              )}
              {(b.status==="pending" || b.status==="approved") && (
                <button onClick={()=>setReschedulingBooking(b)} style={{width:"100%",marginTop:8,padding:"9px",borderRadius:10,border:"1px solid rgba(110,198,255,0.4)",background:"rgba(110,198,255,0.1)",color:"#6EC6FF",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                  <Calendar size={12} />Perkelti į kitą laiką
                </button>
              )}
              {b.date < today && (
                <button onClick={()=>handleDelete(b.id)} style={{width:"100%",marginTop:8,padding:"8px",borderRadius:10,border:"1px solid rgba(255,255,255,0.15)",background:"rgba(255,255,255,0.04)",color:"rgba(255,255,255,0.45)",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>
                  <Trash size={11} />Archyvuoti įrašą
                </button>
              )}
            </div>
          );
        })}
        <ShowMoreButton remaining={filtered.length - visibleCount} onClick={() => setVisibleCount(v => v + 8)} />
      </div>
    </div>
  );
}
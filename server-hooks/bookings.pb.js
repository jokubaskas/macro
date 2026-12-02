onRecordAfterCreateSuccess((e) => {
  const record = e.record;
  const status = record.get("status");
  const recurringId = record.get("recurring_slot_id");

  try {
    const client = $app.findRecordById("users", record.get("client_id"));
    const clientName = client ? client.get("name") : "Nezinomas klientas";
    const date = record.get("date");
    const start = record.get("start_time");

    var pushTitle, pushBody, sendEmail = false;

    if (status === "pending") {
      sendEmail = true;
      pushTitle = "📅 Nauja rezervacijos užklausa";
      pushBody = clientName + " norėtų treniruotis " + date + " " + start;
    } else if (status === "approved" && recurringId) {
      pushTitle = "✅ Įprastas laikas patvirtintas";
      pushBody = clientName + " patvirtino įprastą laiką " + date + " " + start;
    } else if (status === "cancelled" && recurringId) {
      pushTitle = "🚫 Klientas atsisakė laiko";
      pushBody = clientName + " negalės atvykti " + date + " " + start + " (įprastas laikas). Laikas atsilaisvino kitiems.";
    } else {
      return;
    }

    if (sendEmail) {
      const message = new MailerMessage();
      message.from = {address: "vilma.trenere@gmail.com", name: "Coach Vilma"};
      message.to = [{address: "vilma.trenere@gmail.com"}];
      message.subject = "📅 Nauja rezervacijos užklausa – " + clientName;
      message.html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>📅 Nauja rezervacijos užklausa</h2><p>👤 <b>Klientas:</b> " + clientName + "</p><p>🗓️ <b>Data:</b> " + date + "</p><p>⏰ <b>Laikas:</b> " + start + " – " + record.get("end_time") + "</p><p>💬 <b>Komentaras:</b> " + (record.get("notes") || "–") + "</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti admin panelę</a></div>";
      $app.newMailClient().send(message);
    }

    try {
      const admins = $app.findRecordsByFilter("users", "role = 'admin'", "", 0, 0);
      for (const admin of admins) {
        const subs = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + admin.id + "'", "", 0, 0);
        for (const sub of subs) {
          const payload = JSON.stringify({
            subscription: { endpoint: sub.get("endpoint"), keys: { p256dh: sub.get("keys_p256dh"), auth: sub.get("keys_auth") } },
            title: pushTitle,
            body: pushBody,
            url: "https://coachvilma.app"
          });
          $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payload, timeout: 10 });
        }
      }
    } catch(perr) { console.error("Push klaida (booking create):", perr); }
  } catch(err) { console.error("Booking create klaida:", err); }
}, "bookings");

// Kredito grąžinimo SPRENDIMAS (ar grąžinti, kiek liko mėnesio limito) daromas
// PRIEŠ patį įrašo išsaugojimą — kartu su status pakeitimu, vienu save
// veiksmu. SVARBU: šis hook'as NEBELIEČIA (ir NETURI liesti) paties
// training_packages įrašo — anksčiau čia buvo $app.save(pkg) su rankiniu
// credits_used-1, bet tai vyko PRIEŠ ŠIOS rezervacijos naująjį statusą
// įrašant į DB, tad credits.pb.js hook'as (kuris skaičiuoja kreditus nuo
// ESAMŲ bookings įrašų) tuo momentu matydavo šią rezervaciją SU SENU
// (prieš atšaukimą) statusu ir iškart PERRAŠYDAVO bandymą grąžinti kreditą
// atgal į senąją (neteisingą) reikšmę. Dabar čia tik NUSPRENDŽIAMA ir
// įrašoma credit_returned reikšmė — pats paketo "pajudinimas" (kad
// credits.pb.js persiskaičiuotų su JAU pilnai įrašytais duomenimis) vyksta
// onRecordAfterUpdateSuccess žemiau.
onRecordUpdateRequest((e) => {
  const record = e.record;
  const status = record.get("status");

  if (status !== "cancelled") { e.next(); return; }

  try {
    const orig = record.original();
    const origStatus = orig ? orig.get("status") : null;
    if (origStatus === "cancelled") { e.next(); return; } // jau buvo atšaukta anksčiau — nekartoti

    // Deklaruota čia, ne failo lygyje — PocketBase JSVM ne visada patikimai
    // išlaiko closure prieigą prie failo lygio const kintamųjų/funkcijų (žr.
    // DAY_NAMES_LT pastabą žemiau faile, kur tai jau buvo pastebėta anksčiau
    // — ir tiksliai ta pati priežastis, kodėl vilniusDateTime() čia apibrėžta
    // IŠ NAUJO kiekviename callback'e, o ne bendrai faile lygyje).
    var MONTHLY_FREE_CANCEL_LIMIT = 3;
    function vilniusDateTime(dateStr, timeStr) {
      function lastSundayUTC(y, monthIndex) {
        const lastDay = new Date(Date.UTC(y, monthIndex + 1, 0, 1, 0, 0));
        const dow = lastDay.getUTCDay();
        lastDay.setUTCDate(lastDay.getUTCDate() - dow);
        return lastDay;
      }
      const approx = new Date(dateStr + "T" + timeStr + ":00Z");
      const dstStart = lastSundayUTC(approx.getUTCFullYear(), 2);  // paskutinis kovo sekmadienis, 01:00 UTC
      const dstEnd   = lastSundayUTC(approx.getUTCFullYear(), 9);  // paskutinis spalio sekmadienis, 01:00 UTC
      const offset = (approx >= dstStart && approx < dstEnd) ? 3 : 2;
      return new Date(dateStr + "T" + timeStr + ":00+" + String(offset).padStart(2, "0") + ":00");
    }

    const cancelledBy = record.get("cancelled_by");
    const date = record.get("date");
    const start = record.get("start_time");
    var creditReturned = false;

    if (record.get("package_id")) {
      const trainingDt = vilniusDateTime(date, start);
      const hoursUntil = (trainingDt.getTime() - Date.now()) / (1000 * 60 * 60);
      const withinWindow = (cancelledBy === "trainer" || hoursUntil >= 24);

      var limitExceeded = false;
      if (withinWindow && cancelledBy === "client") {
        try {
          const now = new Date();
          const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
            .toISOString().replace("T", " ").replace("Z", ".000Z");
          const priorRefunds = $app.findRecordsByFilter(
            "bookings",
            "client_id = '" + record.get("client_id") + "' && status = 'cancelled' && cancelled_by = 'client' && credit_returned = true && updated >= '" + monthStart + "'",
            "", 0, 0
          );
          if (priorRefunds && priorRefunds.length >= MONTHLY_FREE_CANCEL_LIMIT) limitExceeded = true;
        } catch (le) { console.error("Menesio limito patikros klaida:", le); }
      }

      creditReturned = withinWindow && !limitExceeded;
    }

    record.set("credit_returned", creditReturned);
  } catch (ce) {
    console.error("Credit return (before save) klaida:", ce);
  }

  e.next();
}, "bookings");

onRecordAfterUpdateSuccess((e) => {
  const record = e.record;
  const status = record.get("status");

  var origStatus = null;
  try { origStatus = e.record.original(); } catch(oe) {}
  const statusUnchanged = !!(origStatus && origStatus.get("status") === status);

  // ─── Rezervacijos PERKĖLIMAS į kitą laiką (statusas NEpasikeitė, bet
  // data/laikas pasikeitė). Pastaba: anksčiau šitai buvo ATSKIRAS
  // onRecordAfterUpdateSuccess("bookings") hook'as žemiau faile, bet
  // PocketBase'as jo tiesiog neiškvietė (veikia tik PIRMA tokio tipo
  // registracija vienai kolekcijai) — todėl logika perkelta TIESIOG čia, į
  // patikrintai veikiantį hook'ą. Tik SKAITO duomenis, NIEKADA neišsaugo
  // (neturi $app.save(record)) PAČIO bookings įrašo, tad rekursijos rizikos
  // nėra, kaip buvo su ankstesniu incidentu. ───
  if (statusUnchanged && (status === "approved" || status === "pending")) {
    const oldDate = origStatus.get("date");
    const oldStart = origStatus.get("start_time");
    const newDate = record.get("date");
    const newStart = record.get("start_time");
    if (oldDate !== newDate || oldStart !== newStart) {
      try {
        const client = $app.findRecordById("users", record.get("client_id"));
        if (client) {
          const newEnd = record.get("end_time");
          const sigR = "<p style='color:#AD1457;margin-top:24px'>Tavo trenerė Vilma 💗</p>";
          const mapsR = "https://maps.google.com/?q=Gym%2B+Dariaus+ir+Gireno+g.+2+Vilnius";
          const DAY_NAMES_LT_RESCHED = ["Pirmadienį","Antradienį","Trečiadienį","Ketvirtadienį","Penktadienį","Šeštadienį","Sekmadienį"];
          const formatDateLt = (d) => {
            const dt = new Date(d + "T12:00:00");
            return DAY_NAMES_LT_RESCHED[dt.getDay() === 0 ? 6 : dt.getDay() - 1] + ", " + d;
          };
          const subjectR = status === "approved" ? "🔄 Tavo treniruotės laikas pasikeitė" : "🔄 Pasiūliau kitą laiką tavo užklausai";
          const htmlR = "<div style='font-family:Arial,sans-serif;max-width:500px'>" +
            "<h2 style='color:#AD1457'>🔄 Treniruotės laikas perkeltas</h2>" +
            "<p>Labas! 💗 " + (status === "approved"
              ? "Teko truputį pakoreguoti tavo treniruotės laiką — štai kaip dabar atrodo:"
              : "Peržiūrėjau tavo rezervacijos užklausą ir pasiūliau kitą, man labiau tinkantį laiką — patvirtink, kai bus patogu:") +
            "</p>" +
            "<p style='margin:14px 0 2px;color:rgba(0,0,0,0.4);text-decoration:line-through;font-size:13px'>buvęs laikas: " + formatDateLt(oldDate) + ", " + oldStart + "</p>" +
            "<p style='margin:0 0 14px;font-size:18px'>🗓️ <b>" + formatDateLt(newDate) + "</b></p>" +
            "<p>⏰ <b>Laikas:</b> " + newStart + " – " + newEnd + "</p>" +
            "<p>📍 <b>Vieta:</b> Gym+ Dariaus ir Girėno g. 2, Vilnius</p>" +
            "<p><a href='" + mapsR + "'>🗺️ Atidaryti Google Maps</a></p>" +
            (status === "approved"
              ? "<p>💡 Nepamiršk atnaujinti savo kalendoriaus programėlėje: Mano rezervacijos → Įtraukti į kalendorių 📲</p>"
              : "<p>Jei šis laikas netinka, tiesiog parašyk man — kartu rasime geresnį! 🌸</p>") +
            "<br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti programėlę</a>" + sigR + "</div>";

          const messageR = new MailerMessage();
          messageR.from = {address: "vilma.trenere@gmail.com", name: "Coach Vilma"};
          messageR.to = [{address: client.get("email")}];
          messageR.subject = subjectR;
          messageR.html = htmlR;
          $app.newMailClient().send(messageR);

          try {
            const subsR = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + client.id + "'", "", 0, 0);
            for (const subR of subsR) {
              const payloadR = JSON.stringify({
                subscription: { endpoint: subR.get("endpoint"), keys: { p256dh: subR.get("keys_p256dh"), auth: subR.get("keys_auth") } },
                title: status === "approved" ? "🔄 Treniruotės laikas pakeistas" : "🔄 Pasiūlytas kitas laikas",
                body: formatDateLt(newDate) + " " + newStart + "–" + newEnd + " (buvo " + oldStart + ")",
                url: "https://coachvilma.app"
              });
              $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payloadR, timeout: 10 });
            }
          } catch(perrR) { console.error("Push klaida (booking reschedule):", perrR); }
        }
      } catch(errR) { console.error("Booking reschedule notify klaida:", errR); }
    }
    return; // statusas nepasikeitė — žemiau esanti statuso-pakeitimo logika čia netaikoma
  }

  if (!["approved","rejected","cancelled"].includes(status)) return;
  // Tikrinti ar status tikrai pasikeitė šiuo atnaujinimu — kitaip bet koks
  // nesusijęs lauko pakeitimas (pvz. added_to_calendar) jau patvirtintai/
  // atšauktai rezervacijai vėl išsiųstų tą patį pranešimą klientui.
  if (statusUnchanged) return;

  // NAUJA: dabar (ir TIK dabar, kai šis bookings įrašas JAU PILNAI įrašytas
  // su savo galutiniu "cancelled" statusu ir credit_returned reikšme)
  // "pajudinamas" susijęs training_packages įrašas — tai trigerina
  // credits.pb.js hook'ą TOS kolekcijos pusėje, kuris nuo nulio
  // perskaičiuoja credits_used pagal TEISINGAI (pilnai) atsispindintį
  // bookings vaizdą. Pats šis bookings hook'as credits_used NIEKADA
  // nebelietė — tik perskaito jau priimtą sprendimą (credit_returned)
  // žemiau, pranešimo tekstui.
  if (status === "cancelled" && record.get("package_id")) {
    try {
      const pkgTouch = $app.findRecordById("training_packages", record.get("package_id"));
      if (pkgTouch) $app.save(pkgTouch); // KITOS kolekcijos įrašas — jokios rekursijos rizikos šiam hook'ui
    } catch(pte) { console.error("Package credits resync (cancel) klaida:", pte); }
  }

  try {
    const client = $app.findRecordById("users", record.get("client_id"));
    if (!client) return;
    const date = record.get("date");
    const start = record.get("start_time");
    const end = record.get("end_time");
    const cancelledBy = record.get("cancelled_by");
    const sig = "<p style='color:#AD1457;margin-top:24px'>Tavo trenerė Vilma 💗</p>";
    const maps = "https://maps.google.com/?q=Gym%2B+Dariaus+ir+Gireno+g.+2+Vilnius";

    // Kredito sprendimas JAU apskaičiuotas ir įrašytas PRIEŠ šį save'ą (žr.
    // onRecordUpdateRequest aukščiau) — čia tik SKAITOME rezultatą pranešimų
    // tekstui, NIEKO daugiau nebesaugome (jokio antro $app.save(record)).
    const creditReturned = status === "cancelled" ? !!record.get("credit_returned") : false;
    var limitExceeded = false;
    if (status === "cancelled" && cancelledBy === "client" && !creditReturned && record.get("package_id")) {
      // Vietinė funkcijos kopija (ne faile lygyje) — ta pati priežastis, kaip
      // paaiškinta prie pirmo vilniusDateTime() panaudojimo šiame faile.
      function lastSundayUTC2(y, monthIndex) {
        const lastDay = new Date(Date.UTC(y, monthIndex + 1, 0, 1, 0, 0));
        const dow = lastDay.getUTCDay();
        lastDay.setUTCDate(lastDay.getUTCDate() - dow);
        return lastDay;
      }
      const approx2 = new Date(date + "T" + start + ":00Z");
      const dstStart2 = lastSundayUTC2(approx2.getUTCFullYear(), 2);
      const dstEnd2   = lastSundayUTC2(approx2.getUTCFullYear(), 9);
      const offset2 = (approx2 >= dstStart2 && approx2 < dstEnd2) ? 3 : 2;
      const trainingDt2 = new Date(date + "T" + start + ":00+" + String(offset2).padStart(2, "0") + ":00");
      const hoursUntil2 = (trainingDt2.getTime() - Date.now()) / (1000 * 60 * 60);
      // Jei kreditas negrąžintas, bet laiko iki treniruotės vis tiek >=24 val.,
      // vienintelė galima priežastis — mėnesio nemokamų atšaukimų limitas.
      limitExceeded = hoursUntil2 >= 24;
    }
    const noRefundReason = limitExceeded
      ? ("viršytas mėnesio nemokamų atšaukimų limitas, " + 3 + "/mėn.")
      : "atšaukta likus mažiau nei 24 val.";

    var toEmail, subject, html, pushUserIds, pushTitle, pushBody;

    if (status === "cancelled" && cancelledBy === "client") {
      toEmail = "vilma.trenere@gmail.com";
      subject = "🚫 Klientas atšaukė treniruotę – " + client.get("name");
      html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>🚫 Klientas atšaukė treniruotę</h2><p>👤 <b>Klientas:</b> " + client.get("name") + "</p><p>🗓️ <b>Data:</b> " + date + "</p><p>⏰ <b>Laikas:</b> " + start + " – " + end + "</p><p>📝 <b>Priežastis:</b> " + (record.get("cancel_reason") || "–") + "</p>" + (creditReturned ? "<p>💚 Kreditas grąžintas į kliento sąskaitą.</p>" : "<p>⚠️ Kreditas negrąžintas (" + noRefundReason + ").</p>") + "<br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti admin panelę</a></div>";
      const admins = $app.findRecordsByFilter("users", "role = 'admin'", "", 0, 0);
      pushUserIds = admins.map(a => a.id);
      pushTitle = "🚫 Treniruotė atšaukta";
      pushBody = client.get("name") + " atšaukė " + date + " " + start + (creditReturned ? " · kreditas grąžintas" : limitExceeded ? " · limitas viršytas, negrąžinta" : " · kreditas negrąžintas");
    } else if (status === "cancelled" && cancelledBy === "trainer") {
      toEmail = client.get("email");
      subject = "🚫 Tavo treniruotė atšaukta";
      html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>🚫 Treniruotė atšaukta</h2><p>Labas! 💗 Deja, treniruotė " + date + " " + start + "–" + end + " buvo atšaukta.</p><p>📝 <b>Priežastis:</b> " + (record.get("cancel_reason") || "–") + "</p>" + (creditReturned ? "<p>💚 <b>Gera žinia</b> – kreditas grąžintas į tavo sąskaitą! Galėsi rezervuoti kitą laiką.</p>" : "<p>⚠️ Kreditas negrąžinamas, nes atšaukta likus mažiau nei 1 dienai.</p>") + "<p>Susisiek su manimi dėl kito laiko – tikrai rasime! 🌸</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Rezervuoti kitą laiką</a>" + sig + "</div>";
      pushUserIds = [client.id];
      pushTitle = "🚫 Treniruotė atšaukta";
      pushBody = date + " " + start + (creditReturned ? " · kreditas grąžintas 💚" : " · kreditas negrąžinamas");
    } else if (status === "approved") {
      toEmail = client.get("email");
      subject = "✅ Tavo treniruotė patvirtinta!";
      html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>✅ Treniruotė patvirtinta!</h2><p>Labas! 🎉 Džiaugiuosi, kad matysimės!</p><p>🗓️ <b>Data:</b> " + date + "</p><p>⏰ <b>Laikas:</b> " + start + " – " + end + "</p><p>📍 <b>Vieta:</b> Gym+ Dariaus ir Girėno g. 2, Vilnius</p><p><a href='" + maps + "'>🗺️ Atidaryti Google Maps</a></p><p>💡 Pridėk treniruotę į kalendorių programėlėje: Mano rezervacijos → Įtraukti į kalendorių 📲</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti programėlę</a>" + sig + "</div>";
      pushUserIds = [client.id];
      pushTitle = "✅ Treniruotė patvirtinta!";
      pushBody = date + " " + start + "–" + end + " · Gym+ 💪";
    } else if (status === "rejected") {
      toEmail = client.get("email");
      if (record.get("package_id")) {
        try {
          var pkg2 = $app.findRecordById("training_packages", record.get("package_id"));
          if (pkg2) $app.save(pkg2); // credits.pb.js persiskaičiuos nuo nulio — šis bookings įrašas jau "rejected"
        } catch(ce2) { console.error("Credit return (reject) klaida:", ce2); }
      }
      var rejectReason = record.get("cancel_reason");
      subject = "❌ Šis laikas deja neprieinamas";
      html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>❌ Rezervacija atmesta</h2><p>Labas! Deja, šis laikas (" + date + ", " + start + "–" + end + ") man nebeprieinamas. 🙁</p>" + (rejectReason ? "<p>📝 <b>Priežastis:</b> " + rejectReason + "</p>" : "") + "<p>💚 <b>Gera žinia</b> – kreditas grąžintas, galite pasirinkti kitą laiką!</p><p>Prašau pasirinkti kitą laiką programėlėje – tikrai rasime! 🌸</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Rezervuoti kitą laiką</a>" + sig + "</div>";
      pushUserIds = [client.id];
      pushTitle = "❌ Rezervacija atmesta";
      pushBody = date + " " + start + (rejectReason ? " · " + rejectReason : "") + " · kreditas grąžintas 🌸";
    } else { return; }

    const message = new MailerMessage();
    message.from = {address: "vilma.trenere@gmail.com", name: "Coach Vilma"};
    message.to = [{address: toEmail}];
    message.subject = subject;
    message.html = html;
    $app.newMailClient().send(message);

    try {
      for (const uid of pushUserIds) {
        const subs = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + uid + "'", "", 0, 0);
        for (const sub of subs) {
          const payload = JSON.stringify({
            subscription: { endpoint: sub.get("endpoint"), keys: { p256dh: sub.get("keys_p256dh"), auth: sub.get("keys_auth") } },
            title: pushTitle, body: pushBody, url: "https://coachvilma.app"
          });
          $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payload, timeout: 10 });
        }
      }
    } catch(perr) { console.error("Push klaida (booking update):", perr); }
  } catch(err) { console.error("Booking update klaida:", err); }
}, "bookings");

onRecordAfterCreateSuccess((e) => {
  const record = e.record;
  try {
    const client = $app.findRecordById("users", record.get("client_id"));
    const clientName = client ? client.get("name") : "Nezinomas klientas";
    const pkgLabels = { "1": "1 treniruotė (45€)", "8": "8 treniruotės (320€)", "16": "16 treniruočių (600€)" };
    const pkgLabel = pkgLabels[record.get("package_type")] || record.get("package_type");
    const message = new MailerMessage();
    message.from = {address: "vilma.trenere@gmail.com", name: "Coach Vilma"};
    message.to = [{address: "vilma.trenere@gmail.com"}];
    message.subject = "🎟️ Naujas paketo prašymas – " + clientName;
    message.html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>🎟️ Naujas paketo prašymas</h2><p>👤 <b>Klientas:</b> " + clientName + "</p><p>📦 <b>Paketas:</b> " + pkgLabel + "</p><p>Patvirtinkite arba atmeskite užklausą admin panelėje.</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti admin panelę</a></div>";
    $app.newMailClient().send(message);
    try {
      const admins = $app.findRecordsByFilter("users", "role = 'admin'", "", 0, 0);
      for (const admin of admins) {
        const subs = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + admin.id + "'", "", 0, 0);
        for (const sub of subs) {
          const payload = JSON.stringify({
            subscription: { endpoint: sub.get("endpoint"), keys: { p256dh: sub.get("keys_p256dh"), auth: sub.get("keys_auth") } },
            title: "🎟️ Naujas paketo prašymas",
            body: clientName + " prašo: " + pkgLabel,
            url: "https://coachvilma.app"
          });
          $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payload, timeout: 10 });
        }
      }
    } catch(perr) { console.error("Push klaida (package create):", perr); }
  } catch(err) { console.error("Package create klaida:", err); }
}, "training_packages");

onRecordAfterUpdateSuccess((e) => {
  const record = e.record;
  const status = record.get("status");
  if (!["approved","rejected"].includes(status)) return;
  // Tikrinti ar status tikrai pasikeitė
  try {
    var orig = e.record.original();
    if (orig && orig.get("status") === status) return;
  } catch(oe) {}
  try {
    const client = $app.findRecordById("users", record.get("client_id"));
    if (!client) return;
    const pkgLabels = { "1": "1 treniruotė", "8": "8 treniruotės", "16": "16 treniruočių" };
    const pkgLabel = pkgLabels[record.get("package_type")] || record.get("package_type");
    const sig = "<p style='color:#AD1457;margin-top:24px'>Tavo trenerė Vilma 💗</p>";
    var subject, html, pushTitle, pushBody;
    if (status === "approved") {
      subject = "✅ Tavo treniruočių paketas patvirtintas!";
      html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>✅ Paketas patvirtintas!</h2><p>Labas! 🎉 Tavo paketas <b>" + pkgLabel + "</b> patvirtintas!</p><p>Dabar galite rezervuoti treniruotes programėlėje. Iki pasimatymo! 💪</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Rezervuoti treniruotę</a>" + sig + "</div>";
      pushTitle = "✅ Paketas patvirtintas!";
      pushBody = pkgLabel + " – dabar galite rezervuoti treniruotes 🎉";
    } else {
      subject = "❌ Paketo užklausa atmesta";
      html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>❌ Paketo užklausa atmesta</h2><p>Labas! Deja, šio paketo užklausa (" + pkgLabel + ") buvo atmesta.</p><p>Susisiek su manimi dėl daugiau informacijos! 🌸</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti programėlę</a>" + sig + "</div>";
      pushTitle = "❌ Paketo užklausa atmesta";
      pushBody = pkgLabel + " – susisiek su trenerė dėl detalių";
    }
    const message = new MailerMessage();
    message.from = {address: "vilma.trenere@gmail.com", name: "Coach Vilma"};
    message.to = [{address: client.get("email")}];
    message.subject = subject;
    message.html = html;
    $app.newMailClient().send(message);
    try {
      const subs = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + client.id + "'", "", 0, 0);
      for (const sub of subs) {
        const payload = JSON.stringify({
          subscription: { endpoint: sub.get("endpoint"), keys: { p256dh: sub.get("keys_p256dh"), auth: sub.get("keys_auth") } },
          title: pushTitle, body: pushBody, url: "https://coachvilma.app"
        });
        $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payload, timeout: 10 });
      }
    } catch(perr) { console.error("Push klaida (package update):", perr); }
  } catch(err) { console.error("Package update klaida:", err); }
}, "training_packages");

onRecordAfterCreateSuccess((e) => {
  const record = e.record;
  try {
    const client = $app.findRecordById("users", record.get("client_id"));
    if (!client) return;
    // DAY_NAMES_LT perkeltas į callback vidų (buvo deklaruotas failo lygyje ir
    // kartais mesdavo "ReferenceError: DAY_NAMES_LT is not defined" — panašu,
    // kad PocketBase JSVM ne visada išlaiko closure prieigą prie failo lygio
    // const kintamųjų realaus event'o metu).
    const DAY_NAMES_LT = ["Pirmadienį","Antradienį","Trečiadienį","Ketvirtadienį","Penktadienį","Šeštadienį","Sekmadienį"];
    const dayLabel = DAY_NAMES_LT[(record.get("day_of_week") || 1) - 1] || "";
    const start = record.get("start_time");
    const end = record.get("end_time");

    const message = new MailerMessage();
    message.from = {address: "vilma.trenere@gmail.com", name: "Coach Vilma"};
    message.to = [{address: client.get("email")}];
    message.subject = "🌟 Tau priskirtas įprastas treniruočių laikas";
    message.html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>🌟 Naujas įprastas laikas</h2><p>Labas! 💗 Priskyriau tau pastovų savaitinį treniruočių laiką:</p><p>🗓️ <b>" + dayLabel + "</b> " + start + "–" + end + "</p><p>Kiekvieną savaitę jis bus laikomas rezervuotas tau, kol patvirtinsi arba atsisakysi programėlėje (skiltyje „Rezervacijos“).</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti programėlę</a><p style='color:#AD1457;margin-top:24px'>Tavo trenerė Vilma 💗</p></div>";
    $app.newMailClient().send(message);

    try {
      const subs = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + client.id + "'", "", 0, 0);
      for (const sub of subs) {
        const payload = JSON.stringify({
          subscription: { endpoint: sub.get("endpoint"), keys: { p256dh: sub.get("keys_p256dh"), auth: sub.get("keys_auth") } },
          title: "🌟 Naujas įprastas laikas",
          body: dayLabel + " " + start + "–" + end + " — patvirtink arba atšauk programėlėje",
          url: "https://coachvilma.app"
        });
        $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payload, timeout: 10 });
      }
    } catch(perr) { console.error("Push klaida (recurring_slots create):", perr); }
  } catch(err) { console.error("Recurring slot create klaida:", err); }
}, "recurring_slots");



cronAdd("packagePaymentReminder", "0 * * * *", () => {
  const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000); // prieš 24 val.
  const cutoffStr = cutoff.toISOString().replace("T", " ").replace("Z", ".000Z");

  let packages;
  try {
    packages = $app.findRecordsByFilter(
      "training_packages",
      "status = 'pending' && created <= '" + cutoffStr + "' && payment_reminder_sent = false",
      "-created", 200, 0
    );
  } catch (err) { console.error("packagePaymentReminder: filter klaida:", err); return; }

  if (!packages || packages.length === 0) return;

  const pkgLabels = { "1": "1 treniruotė", "8": "8 treniruotės", "16": "16 treniruočių" };
  const sig = "<p style='color:#AD1457;margin-top:24px'>Tavo trenerė Vilma 💗</p>";

  for (const pkg of packages) {
    try {
      const client = $app.findRecordById("users", pkg.get("client_id"));
      if (!client) continue;

      const pkgLabel = pkgLabels[pkg.get("package_type")] || pkg.get("package_type");
      const pushTitle = "⏰ Priminimas — paketas laukia apmokėjimo";
      const pushBody = pkgLabel + " – atlik apmokėjimą, kad paketas būtų patvirtintas";

      const message = new MailerMessage();
      message.from = { address: "vilma.trenere@gmail.com", name: "Coach Vilma" };
      message.to = [{ address: client.get("email") }];
      message.subject = "⏰ Priminimas — tavo treniruočių paketas laukia apmokėjimo";
      message.html = "<div style='font-family:Arial,sans-serif;max-width:500px'><h2 style='color:#AD1457'>⏰ Vis dar laukiame apmokėjimo</h2><p>Labas! 💗 Prieš daugiau nei parą užsisakei paketą <b>" + pkgLabel + "</b>, bet jis dar nepatvirtintas, nes negavome apmokėjimo.</p><p>Kad galėtum rezervuoti treniruotes, atlik apmokėjimą kuo greičiau. Jei jau apmokėjai — parašyk man, patikrinsiu rankiniu būdu! 🌸</p><br><a href='https://coachvilma.app' style='background:#AD1457;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none'>Atidaryti programėlę</a>" + sig + "</div>";
      $app.newMailClient().send(message);

      try {
        const subs = $app.findRecordsByFilter("push_subscriptions", "user_id = '" + client.id + "'", "", 0, 0);
        for (const sub of subs) {
          const payload = JSON.stringify({
            subscription: { endpoint: sub.get("endpoint"), keys: { p256dh: sub.get("keys_p256dh"), auth: sub.get("keys_auth") } },
            title: pushTitle, body: pushBody, url: "https://coachvilma.app"
          });
          $http.send({ url: "https://push.coachvilma.app/send-push", method: "POST", headers: { "Content-Type": "application/json", "x-api-key": "coachvilma-push-secret-2026" }, body: payload, timeout: 10 });
        }
      } catch (perr) { console.error("packagePaymentReminder: push klaida:", perr); }

      pkg.set("payment_reminder_sent", true);
      $app.save(pkg);
    } catch (err) { console.error("packagePaymentReminder: klaida paketui", pkg.id, err); }
  }
});

// credits.pb.js — training_packages.credits_used apsauga serverio pusėje.
// Kiekvieną kartą, kai paketas atnaujinamas per API, credits_used perskaičiuojamas
// iš faktinio patvirtintų/laukiančių rezervacijų kiekio — bet koks kliento
// bandymas atsiųsti savo credits_used reikšmę yra ignoruojamas ir perrašomas
// teisinga, serverio apskaičiuota reikšme.
//
// SVARBU: skaičiuojama NE tik pagal statusą — atšaukta (status="cancelled")
// rezervacija TOLIAU laikoma "sunaudota", jei jai kreditas NEBUVO grąžintas
// (credit_returned != true). Priešingu atveju KIEKVIENAS atšaukimas (net ir
// likus <24h, net ir viršijus mėnesio nemokamų atšaukimų limitą) tyliai
// grąžintų kreditą, visiškai apeidamas bookings.pb.js hook'o skaičiuojamą
// "ar grąžinti kreditą" sprendimą.
onRecordUpdateRequest((e) => {
  try {
    const linked = $app.findRecordsByFilter(
      "bookings",
      `package_id = "${e.record.id}" && (status = "approved" || status = "pending" || (status = "cancelled" && credit_returned != true))`,
      "", 0, 0
    );
    e.record.set("credits_used", linked.length);
  } catch (err) {
    console.error("Credits hook klaida:", err);
  }
  e.next();
}, "training_packages");

// Apsaugos tinklas: bookings.pb.js po kiekvieno atšaukimo "pajudina" susijusį
// training_packages įrašą, kad aukščiau esantis hook'as persiskaičiuotų — bet
// praktiniu testavimu pastebėta, kad šis iškart po rezervacijos atnaujinimo
// paleistas persiskaičiavimas kartais pamato dar NEVISIŠKAI "matomą" (stale)
// bookings vaizdą (subtilus PocketBase vidinis laiko/matomumo niuansas tarp
// susijusių įrašų atnaujinimų tos pačios užklausos metu) ir apskaičiuoja
// neteisingą (per didelę) credits_used reikšmę. Užuot bandžius tiksliai
// derinti tą vidinę laiko seką, čia tiesiog kas 2 minutes perskaičiuojami
// VISI aktyvūs paketai nuo nulio ir ištaisomas bet koks neatitikimas — saugus
// "savaime pasitaisantis" mechanizmas, nepriklausomai nuo priežasties.
cronAdd("creditsResync", "*/2 * * * *", () => {
  let packages;
  try {
    packages = $app.findRecordsByFilter("training_packages", "status = 'approved'", "", 0, 0);
  } catch (err) { console.error("creditsResync: filtro klaida:", err); return; }
  if (!packages) return;

  for (const pkg of packages) {
    try {
      const linked = $app.findRecordsByFilter(
        "bookings",
        `package_id = "${pkg.id}" && (status = "approved" || status = "pending" || (status = "cancelled" && credit_returned != true))`,
        "", 0, 0
      );
      const correct = linked.length;
      if ((parseInt(pkg.get("credits_used")) || 0) !== correct) {
        pkg.set("credits_used", correct);
        $app.save(pkg);
      }
    } catch (err) { console.error("creditsResync: klaida paketui", pkg.id, err); }
  }
});

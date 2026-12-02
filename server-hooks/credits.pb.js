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

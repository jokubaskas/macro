# Serverio PocketBase hook'ai (tik nuoroda, NE automatinis diegimas)

Šie failai realiai veikia Hetzner serveryje (`/opt/pocketbase/pb_hooks/`),
atskirai nuo šio React projekto build'o — šis katalogas čia tik tam, kad
hook'ų versijos būtų saugomos git istorijoje ir lengvai pasiekiamos
(anksčiau jų nebuvo versijuojamos visai).

Kopijos iš šio katalogo turinio **neatsinaujina** serveryje automatiškai.
Norint įdiegti pakeitimą:

1. Padaryti atsarginę kopiją serveryje (`cp bookings.pb.js bookings.pb.js.bakN`).
2. Nukopijuoti naują failo turinį iš šio katalogo (per GitHub "Copy raw
   file" arba `scp`) į `/opt/pocketbase/pb_hooks/`.
3. `systemctl restart pocketbase` ir sekti `journalctl -u pocketbase -f`.
4. Patestuoti realiu veiksmu (rezervacijos sukūrimas/atšaukimas).

Jei kas nors negerai — atstatyti iš `.bakN` kopijos ir perleisti dar kartą.

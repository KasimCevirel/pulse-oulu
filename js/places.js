/* Pulse web: businesses shown on the map with their logo. To add one, copy an entry and fill it in.
   lat/lon: from the business's place on a map. hours: Monday to Sunday, [opens, closes], or null when closed.
   logo: a square picture in img/. */
const PLACES = [
  {
    id: "hair-club-finland",
    name: "Hair Club Finland",
    kind: {fi: "Parturi-kampaamo", tr: "Kuaför ve berber", en: "Barber and hair salon"},
    logo: "img/hair-club-finland.svg",
    address: "Kajaaninkatu 36, 90100 Oulu",
    lat: 65.0121774, lon: 25.4831139,
    hours: [["10:00", "18:00"], ["10:00", "18:00"], ["10:00", "18:00"], ["10:00", "18:00"], ["10:00", "18:00"], null, null],
    phone: "+358 45 896 1423",
    web: "https://hairclubfinland.fi/"
  }
];

// Which countries Meridian's games ask for (pure data; also runs in Node). The map
// (data/geography/) has 244 countries and territories; a game chooses from them here.
//
//   roster.world     197 ids: the 193 member states of the United Nations, and
//                    Vatican City and Palestine (its two observer states), Kosovo and
//                    Taiwan (neither a member). Decided by the founder, 2026-12.
//
//   roster.states    50 ids: the states of the United States (data/geography/us/), ISO 3166-2.
//                    Not Washington, D.C., nor the territories. Decided by the founder, 2026-12.
//
// The other 47 stay on the map and can't be answers: dependent territories (Greenland,
// Puerto Rico…), Western Sahara, Somaliland, Northern Cyprus. Overseas parts that the
// data joins to their country (French Guiana) count as that country.
// Ids are ISO 3166-1 alpha-2; Kosovo, which has none, is XK, as in the data.
(function (root) {
  'use strict';
  const UN = ('AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CR CI HR CU CY CZ KP CD DK DJ DM DO ' +
    'EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM ' +
    'MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PA PG PY PE PH PL PT QA KR MD RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY ' +
    'TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VE VN YE ZM ZW').split(' ');
  const STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ').map(s => 'US-' + s);
  const roster = { un: UN, world: UN.concat('VA', 'PS', 'XK', 'TW'), states: STATES };
  if (typeof module === 'object' && module.exports) module.exports = roster;
  else { root.PergamonMeridian = root.PergamonMeridian || {}; root.PergamonMeridian.roster = roster; }
})(typeof window !== 'undefined' ? window : globalThis);

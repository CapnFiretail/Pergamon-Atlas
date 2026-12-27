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
//   roster.europe, .asia, .africa, .northAmerica, .southAmerica, .oceania
//                    the 197 by continent, each country in one only: 45, 49, 54, 23, 12, 14. As
//                    the United Nations' geoscheme (M49) has them, its Americas in two: Central
//                    America and the Caribbean are North America. So Russia is in Europe; Türkiye,
//                    Cyprus, Georgia, Armenia, Azerbaijan and Kazakhstan are in Asia; Egypt is in
//                    Africa; Indonesia and Timor-Leste are in Asia. M49 doesn't list two of ours:
//                    Kosovo is with its neighbours in Europe, Taiwan in Asia.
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
  const CONTINENTS = {
    europe: 'AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA',
    asia: 'AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
    africa: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW',
    northAmerica: 'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US',
    southAmerica: 'AR BO BR CL CO EC GY PY PE SR UY VE',
    oceania: 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU'
  };
  const roster = { un: UN, world: UN.concat('VA', 'PS', 'XK', 'TW'), states: STATES };
  Object.keys(CONTINENTS).forEach(n => { roster[n] = CONTINENTS[n].split(' '); });
  if (typeof module === 'object' && module.exports) module.exports = roster;
  else { root.PergamonMeridian = root.PergamonMeridian || {}; root.PergamonMeridian.roster = roster; }
})(typeof window !== 'undefined' ? window : globalThis);

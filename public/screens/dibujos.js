// Los objetos de la portada: un dibujo por tarea, plano y con los colores de la marca. El mismo sirve sobre blanco
// (categorías) y sobre rosa (cabecera): cada fondo dice qué color es cada pieza (--da principal, --db claro,
// --dk tinta, --dw contraste). Lo que lleva «mv» se mueve (styles.css → «Dibujos»).
const star = (x, y, r, c = 'w') => `<path class="${c}" d="M${x} ${y - r}Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y}Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r}Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y}Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z"/>`;
const D = {
  // La fregona, dentro del cubo
  habitual: `<g class="mv m-rema"><path class="kl" stroke-width="6" d="M61 62L88 8"/><path class="bl" stroke-width="9" d="M56 58Q40 60 36 82M60 60Q52 66 51 90M66 60Q68 70 66 88M70 58Q80 64 81 80"/><path class="k" d="M52 52l22 11q-3 7-11 4l-9-4q-7-4-2-11Z"/></g>
    <path class="a" d="M24 72H96L88 105Q86 112 79 112H41Q34 112 32 105Z"/><path class="s" d="M74 72H96L88 105Q86 112 79 112H68Z"/><rect class="b" x="19" y="65" width="82" height="11" rx="5.5"/><path class="kl" stroke-width="3.5" d="M25 74C32 100 88 100 95 74"/>
    <g class="mv m-gotas"><circle class="a" cx="16" cy="50" r="5"/><circle class="a" cx="27" cy="38" r="3.5"/><circle class="a" cx="106" cy="52" r="4"/></g>`,
  // El pulverizador
  fondo: `<g class="mv m-aprieta"><path class="a" d="M46 58Q46 47 56 45H76Q86 47 86 58L91 101Q92 112 81 112H51Q40 112 41 101Z"/><path class="s" d="M72 45H76Q86 47 86 58L91 101Q92 112 81 112H70Q78 80 72 45Z"/><rect class="w" x="51" y="66" width="30" height="30" rx="9"/>${star(66, 81, 11, 'a')}
    <rect class="b" x="57" y="34" width="18" height="13" rx="3"/><path class="k" d="M46 12H76Q90 12 90 26V30Q90 36 84 36H54Q48 36 46 30Z"/><rect class="b" x="36" y="15" width="13" height="11" rx="3"/><path class="kl" stroke-width="6" d="M51 35Q53 46 43 53"/></g>
    <g class="mv m-spray"><circle class="a" cx="26" cy="20" r="4"/><circle class="a" cx="15" cy="13" r="3"/><circle class="a" cx="14" cy="27" r="3.5"/><circle class="a" cx="4" cy="20" r="2.5"/></g>`,
  // La caja donde todo cabe
  orden: `<g class="mv m-salta"><rect class="k" x="62" y="26" width="24" height="44" rx="4" transform="rotate(12 74 48)"/><path class="bl" stroke-width="3" d="M72 34l12 2.6"/></g><g class="mv m-salta2"><circle class="b" cx="42" cy="46" r="17"/><path class="al" stroke-width="5" d="M27 40Q42 52 57 40"/></g>
    <path class="b" d="M20 62L6 48H44L54 62Z"/><path class="b" d="M100 62L114 48H78L66 62Z"/><path class="a" d="M20 62H100V103Q100 112 91 112H29Q20 112 20 103Z"/><path class="s" d="M80 62H100V103Q100 112 91 112H80Z"/><rect class="w" x="46" y="80" width="28" height="9" rx="4.5"/>`,
  // La lavadora
  colada: `<g class="mv m-tiembla"><rect class="k" x="27" y="106" width="12" height="7" rx="2"/><rect class="k" x="81" y="106" width="12" height="7" rx="2"/><rect class="a" x="16" y="12" width="88" height="97" rx="14"/><path class="s" d="M90 12Q104 12 104 26V95Q104 109 90 109Z"/>
    <circle class="k" cx="32" cy="26" r="5.5"/><rect class="w" x="46" y="22" width="18" height="8" rx="4"/><rect class="k" x="72" y="21" width="20" height="10" rx="4"/>
    <circle class="b" cx="60" cy="69" r="31"/><circle class="k" cx="60" cy="69" r="24"/><g class="mv m-gira"><path class="w" d="M60 49q12-2 14 8t-10 8q-14-1-12-9 1-6 8-7Z"/><path class="b" d="M46 72q10-6 14 4t-6 11q-12-1-14-9 1-4 6-6Z"/><path class="ap" d="M68 74q9-4 11 2t-7 11q-9 1-10-6 1-5 6-7Z"/></g><path class="wl" stroke-width="3.5" d="M43 63Q46 53 55 50"/></g>`,
  // La plancha
  plancha: `<g class="mv m-vapor"><circle class="b" cx="13" cy="74" r="6"/><circle class="b" cx="5" cy="62" r="4.5"/><circle class="b" cx="17" cy="56" r="4"/></g>
    <g class="mv m-plancha"><path class="kl" stroke-width="4" d="M101 40Q116 38 112 22T118 4"/><path class="kl" stroke-width="10" d="M50 62Q50 36 74 36H90Q100 36 100 46V64"/><path class="a" d="M12 98Q20 68 60 62H100Q108 62 109 70L112 98Z"/><path class="s" d="M12 98L15 89H111L112 98Z"/><circle class="w" cx="86" cy="76" r="8.5"/><path class="al" stroke-width="3" d="M86 76V70"/><path class="k" d="M6 105Q6 97 14 97H110Q116 97 116 103V107Q116 112 111 112H13Q6 112 6 105Z"/></g>`,
  // La cama
  camas: `<g class="mv m-zeta"><path class="kl" stroke-width="4" d="M40 30H50L40 42H50"/><path class="kl" stroke-width="3" d="M58 14H65L58 23H65"/></g><path class="k" d="M6 48Q6 38 16 38T26 48V112H15V106H6Z"/><rect class="k" x="100" y="96" width="10" height="16" rx="3"/><rect class="b" x="20" y="82" width="92" height="22" rx="8"/>
    <g class="mv m-almohada"><rect class="a" x="26" y="58" width="36" height="26" rx="12"/><path class="wl" stroke-width="3" d="M36 74Q42 77 48 74"/></g><path class="a" d="M52 80Q52 70 62 70H98Q113 70 113 85V96Q113 102 107 102H52Z"/><path class="s" d="M52 92H113V96Q113 102 107 102H52Z"/><path class="b" d="M52 80Q52 70 62 70H70V102H52Z"/>`,
  // La ventana y el limpiacristales
  especiales: `<rect class="a" x="14" y="8" width="92" height="98" rx="10"/><path class="s" d="M94 8H96Q106 8 106 18V96Q106 106 96 106H94Z"/><rect class="b" x="24" y="18" width="33" height="78" rx="4"/><rect class="b" x="63" y="18" width="33" height="78" rx="4"/><path class="w" d="M29 60L52 30V42L29 72ZM68 66L91 36V41L68 71Z"/><rect class="k" x="8" y="104" width="104" height="9" rx="4.5"/>
    <g class="mv m-cristal"><path class="kl" stroke-width="7" d="M70 62L84 92"/><path class="kl" stroke-width="9" d="M50 66L86 50"/><path class="wl" stroke-width="3.5" d="M47 60L83 44"/></g>`,
  // Las llaves: quien ayuda en casas
  llaves: `<g class="mv m-llaves"><circle class="kl" stroke-width="6" cx="60" cy="24" r="15"/><g transform="rotate(18 60 36)"><circle class="a" cx="60" cy="54" r="17"/><circle class="w" cx="60" cy="49" r="5"/><path class="a" d="M54 66H66V104L60 111L54 104Z"/><path class="a" d="M64 80H74V88H64ZM64 93H71V100H64Z"/><path class="s" d="M60 66H66V104L60 111Z"/></g><g transform="rotate(-22 60 36)"><rect class="b" x="45" y="38" width="30" height="30" rx="9"/><circle class="w" cx="60" cy="47" r="4.5"/><path class="b" d="M55 66H65V98L60 104L55 98Z"/><path class="b" d="M46 78H56V85H46Z"/></g></g>`,
};
export const dibujo = (id, cls = '') => `<svg class="dib ${cls}" viewBox="0 0 120 120" aria-hidden="true" focusable="false">${D[id] || D.habitual}</svg>`;
// Lo que hoy no haces, en dos líneas.
export const LEMAS = {
  habitual: ['Hoy no', 'friegas.'], plancha: ['Hoy no', 'planchas.'], colada: ['Hoy no', 'lavas.'], orden: ['Hoy no', 'recoges.'],
  fondo: ['Hoy no', 'frotas.'], camas: ['Hoy no haces', 'la cama.'], especiales: ['Hoy no limpias', 'cristales.'],
};

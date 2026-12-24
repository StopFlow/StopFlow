'use strict';
export const icon = (() => {
const paths={
  store:'<path d="M3 11v9a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-9M4 3h16l2 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1-5 0l2-5ZM7 8l1-5m4 5V3m5 5-1-5M9 21v-7h6v7"/>',
  tube:'<path d="M9 3h6m-5 0v7l-6 9a1.4 1.4 0 0 0 1.3 2h13.4a1.4 1.4 0 0 0 1.3-2l-6-9V3M8 14h8"/>',
  bell:'<path d="M10 21a2.4 2.4 0 0 0 4 0M5.5 9a6.5 6.5 0 1 1 13 0c0 3 1 5 2 6.5a1.3 1.3 0 0 1-1 2H4.4a1.3 1.3 0 0 1-1-2C4.5 14 5.5 12 5.5 9Z"/>',
  phone:'<path d="M4.6 3.2h3a1.5 1.5 0 0 1 1.5 1.2l.8 3.6a1.7 1.7 0 0 1-.5 1.6l-1.6 1.6a15 15 0 0 0 5 5l1.6-1.6a1.7 1.7 0 0 1 1.6-.5l3.6.8a1.5 1.5 0 0 1 1.2 1.5v3a1.8 1.8 0 0 1-2 1.7C10.7 20.3 3.7 13.3 2.9 5.2a1.8 1.8 0 0 1 1.7-2Z"/>',
  cal:'<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7.5 3v4m9-4v4M3 10h18"/>',
  dow:'<path d="m6 9 6 6 6-6"/>',
  grid:'<rect x="3" y="3" width="7.4" height="7.4" rx="1.5"/><rect x="13.6" y="3" width="7.4" height="7.4" rx="1.5"/><rect x="3" y="13.6" width="7.4" height="7.4" rx="1.5"/><rect x="13.6" y="13.6" width="7.4" height="7.4" rx="1.5"/>',
  clock:'<circle cx="12" cy="12" r="9.3"/><path d="M12 6.5V12l3.5 2.2"/>',
  rule:'<rect x="5" y="4.3" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1.3" fill="white"/><path d="M9 11h6m-6 4h6"/>',
  wallet:'<rect x="3" y="6" width="17" height="15" rx="2"/><path d="M3 8V6a2 2 0 0 1 1.6-2l12-2a1 1 0 0 1 1.2 1v3M21.5 11H17a2.5 2.5 0 1 0 0 5h4.5Z"/>',
  bars:'<path d="M4 3v17h17M8 16v-5m5 5V6m5 10V9"/>',
  users:'<circle cx="9.5" cy="7" r="3.8"/><path d="M2 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1M16 3.4a4 4 0 0 1 0 7.2m2 3.6a5.6 5.6 0 0 1 4 5.4V21"/>',
  headset:'<path d="M3 14v-3a9 9 0 1 1 18 0v5a5 5 0 0 1-5 5h-3"/><rect x="3" y="11" width="4.5" height="7.5" rx="2"/><rect x="16.5" y="11" width="4.5" height="7.5" rx="2"/>',
  changes:'<path d="M4 7h3m5 0h8M4 17h8m5 0h3"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  more:'<path d="m9 6 6 6-6 6"/>',
  check:'<path d="m5 12 4.5 4.5L19 7"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
  alert:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5m0 4v.4"/>',
  close:'<path d="M6 6l12 12M6 18 18 6"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3m-10 0 1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14m-9 4v7m4-7v7"/>',
  shield:'<path d="M4 5.5 12 2l8 3.5V11c0 5.2-3.5 8.5-8 11-4.5-2.5-8-5.8-8-11ZM9 12l2 2 4-4"/>',
  search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  timer:'<circle cx="12" cy="14" r="7.8"/><path d="M12 10v4l2.5 1.5M9 2h6m-3 0v4m6.5 2L20 6.5"/>',
  euro:'<path d="M19 5a7.5 9 0 1 0 0 14M4 10h11m-11 4h10"/>',
  coins:'<ellipse cx="9" cy="6" rx="7" ry="3"/><path d="M2 6v9c0 2 4 3 7 3M2 10.5c0 2 4 3 7 3M16 6v2"/><circle cx="16" cy="15.5" r="5.5"/>',
  wave:'<path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4"/>',
  chat:'<path d="M4 16A9 9 0 1 1 8 20l-5 1 1-5Z"/><path d="M8 10h8m-8 4h5"/>',
  undo:'<path d="M3 4v6h6M3.3 10A9 9 0 1 1 5 17"/>',
  edit:'<path d="m4 15-1 6 6-1L21 8l-5-5L4 15Zm9-9 5 5"/>',
  pause:'<rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/>',
  calendarX:'<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7.5 3v4m9-4v4M3 10h18M10 13.5l4 4m0-4-4 4"/>'
}
paths.phoneplus=paths.phone+'<path d="M15 6h7M18.5 2.5v7"/>'
paths.incoming=paths.phone+'<path d="m21 3-7 7m0-5v5h5"/>'
paths.book=paths.cal+'<path d="m9 15 2 2 4-4"/>'
return (key,size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]||''}</svg>`;
})();

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {project, temperatures} = require('../stopflow-131-home-model.js');

const day = '2026-12-28';
const tables = [['x','a',4], ['y','a',2], ['z','a',4], ['f','b',18]].map(([id,room_id,capacity]) =>
  ({id, label:id.toUpperCase(), room_id, capacity, active:true}));
const plan = {
  rooms:['a','b'].map(id => ({id, active:true})),
  layouts:['a','b'].map(room_id => ({room_id, id:'plan-'+room_id, status:'active'})),
  tables,
  elements:tables.map(t => ({kind:'table', layout_id:'plan-'+t.room_id, table_id:t.id}))
};
const state = {hidden_plans:['b'], closures:[]};
const booking = (id, time, ids, extra = {}) => ({
  id, starts_at:day+'T'+time+':00+01:00', status:'confirmed', member_table_ids:ids, covers:2,
  ...extra
});

test('Les tables regroupées, masquées et libérées se comptent une seule fois', () => {
  const {midi,soir} = project(day, [
    booking('one','12:00',['x','y'],{covers:5, presence_state:'arrived'}),
    booking('two','12:15',['z'],{presence_state:'departed'}),
    booking('three','12:30',['z'],{status:'cancelled'}),
    booking('four','12:45',[],{note:'Chaise haute, texte confidentiel',name:'confidentiel'}),
    booking('five','16:30',['z']),
    booking('six','12:00',['z'],{starts_at:'2026-12-29T11:00:00Z'})
  ], plan, state);
  assert.deepEqual(midi.seats, {total:10, free:4, percent:60});
  assert.equal(midi.bookings,3);
  assert.equal(midi.covers,9);
  assert.equal(midi.expected,1);
  assert.equal(midi.pending,1);
  assert.equal(midi.firstPending,'four');
  assert.equal(midi.arrivals[0].hint,'Chaise haute');
  assert.doesNotMatch(JSON.stringify(midi), /confidentiel/);
  assert.deepEqual(soir.seats, {total:10, free:6, percent:40});
  assert.equal(soir.bookings,1);
});

test('La fermeture du midi masque la disponibilité et conserve les arrivées du carnet', () => {
  const {midi,soir} = project(day, [booking('one','12:00',['x'])], plan,
    {...state, closures:[{active:true,first_day:day,last_day:day,service:'midi'}]});
  assert.equal(midi.closed,true);
  assert.equal(midi.seats,null);
  assert.equal(midi.bookings,1);
  assert.equal(soir.closed,false);
  assert.equal(soir.seats.free,10);
  assert.throws(() => project(day, [], plan, {}), /SERVICE_INCOMPLETE/);
});

test('Le graphique conserve les couverts du service entier et limite la liste aux cinq prochaines arrivées', () => {
  const hours = ['15:30','16:29','12:23','00:01','11:30','12:01','13:47'];
  const {midi} = project(day, hours.map((time,i) => booking(String(i),time,[])), plan, state);
  assert.equal(midi.bars.reduce((sum,b) => sum+b.count,0), 14);
  assert.ok(midi.bars.length <= 6);
  assert.equal(midi.arrivals.length,5);
  assert.equal(midi.arrivals[0].time,'00:01');
  assert.equal(midi.expected,7);
});

test('Les relevés du jour suivent la date belge et les appareils actifs et autorisés', () => {
  const equipment = [{id:'a'},{id:'b'},{id:'c',active:false}];
  const readings = [{equipment_id:'a',recorded_at:'2026-12-27T23:10:00Z'},
    {equipment_id:'b',recorded_at:'2026-12-27T22:59:00Z'}];
  assert.equal(temperatures(day,{equipment,readings}),1);
  assert.equal(temperatures(day,{equipment,readings,can_read:false}),null);
  assert.equal(temperatures(day,{equipment,readings:Array(160).fill(readings[0])}),null);
});

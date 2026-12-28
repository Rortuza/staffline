const assert=require('node:assert/strict')
const {adjust,layout,calendarDates,navigate}=require('../out/app/planner.js')
const date='2026-12-21'
const shift=(start,end)=>({date,start,end})
const all=[shift('10:00','13:00'),shift('10:30','11:00'),shift('11:00','12:00'),shift('11:30','12:30'),shift('13:00','14:00')]
assert.deepEqual(layout(all).map(b=>[b.lane,b.count]),[[0,3],[1,3],[1,3],[2,3],[0,1]])
assert.equal(calendarDates(date,'Week')[6],'2026-12-27')
assert.equal(calendarDates('2024-02-09','Month').at(-1),'2024-03-03')
assert.equal(navigate(date,'Month',1),'2027-01-01')
assert.equal(navigate('2026-01-31','Month',-1),'2025-12-01')
assert.deepEqual(adjust(all[0],15,'2026-12-22','move'),{date:'2026-12-22',start:'10:15',end:'13:15'})
assert.equal(adjust(all[0],300,date,'start').start,'12:45')
assert.equal(adjust(all[0],-600,date,'end').end,'10:15')
assert.equal(adjust(all[0],999,date,'move').end,'23:59')
console.log('Calendar overlap, date navigation, moving and resizing passed')
const React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const {Calendar}=require('../out/app/Calendar.js')
const {seed}=require('../out/app/model.js')
const state=seed('Test Manager','manager@example.org')
state.staff[4].role='Lead'
for(const mode of ['Day','Week','Month']){
 for(const manager of [true,false]){
  const html=renderToStaticMarkup(React.createElement(Calendar,{mode,manager,state,date:state.publishedWeeks[0],shifts:state.published}))
  assert.match(html,/Test Manager/)
  if(mode!=='Month'){
    assert.equal(html.includes('slot-add'),manager)
    assert.equal(html.includes('data-edge'),manager)
    assert.match(html,/role-Lead/)
    assert.match(html,/role-Open/)
  }
 }
}
console.log('Calendar render checks passed for managers and instructors')

const {today}=require('../out/app/model.js')
const current=today()
const sessions=[
 {id:'one',label:'Avery S.',date:current,start:'15:00',end:'16:00',teacher:'Alex'},
 {id:'two',label:'Jamie M.',date:current,start:'15:30',end:'16:30',teacher:'Sam',person:state.staff[1].id,pending:true},
 {id:'three',label:'Riley K.',date:current,start:'16:00',end:'17:00',teacher:'Sam',person:state.staff[1].id}
]
state.calendar={events:sessions,synced_at:new Date().toISOString()}
const renderSessions=(mode,manager,extra={})=>renderToStaticMarkup(React.createElement(Calendar,{mode,manager,state,date:current,actorId:state.staff[1].id,shifts:[],...extra}))
for(const mode of ['Day','Week','Month']){
 const admin=renderSessions(mode,true)
 assert.match(admin,/Avery S\. · Instructor not assigned/)
 assert.match(admin,/session-private/)
 assert.match(admin,/session-assigned/)
 assert.match(admin,/Jamie M\./)
 assert.match(admin,/Riley K\./)
 const instructor=renderSessions(mode,false)
 assert.doesNotMatch(instructor,/Avery S\.|Jamie M\./)
 assert.match(instructor,/Riley K\./)
 assert.doesNotMatch(renderSessions(mode,true,{mine:true}),/Avery S\./)
}
const dayHtml=renderSessions('Day',true)
assert.match(dayHtml,/top:540px;height:88px;left:0%;width:50%/)
assert.match(dayHtml,/top:585px;height:88px;left:50%;width:50%/)
assert.match(dayHtml,/top:630px;height:88px;left:0%;width:50%/)
assert.match(renderSessions('Day',true,{shifts:[{...state.published[0],date:current}]}),/role-CD/)
state.calendar.synced_at='2020-01-01'
assert.doesNotMatch(renderSessions('Day',false),/Riley K\./)
console.log('Student block times, overlap lanes, unassigned appointments and visibility passed')

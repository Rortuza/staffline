const assert=require('node:assert/strict')
const {sample,forecast,coverage,generate,fit,matchStudents,validatePlan,replacements}=require('../out/app/plus.js')
const {conflicts}=require('../out/app/model.js')
const week='2099-01-05'
const state=sample(week)
const plan=state.plan
const baseline=JSON.stringify(state)
const slots=forecast(state,state.drafts,week)
assert.equal(slots.length,40)
const monday=coverage(state,state.drafts,week,'16:00')
assert.equal(monday.status,'met')
assert.equal(coverage(state,state.drafts,week,'19:00').status,'unset')
const absent=state.drafts[0]
const rest=state.drafts.filter(x=>x.id!==absent.id)
assert.equal(coverage(state,rest,week,'16:00').gap,1)
const picks=replacements(state,absent,rest)
assert.ok(picks.length)
assert.ok(picks.every(({p})=>p.id!==absent.person&&!conflicts({...absent,person:p.id},rest,state.staff,[]).length))
const proposed=generate(state,week)
assert.ok(proposed.length)
assert.equal(JSON.stringify(state),baseline)
assert.equal(generate({...state,drafts:[...state.drafts,...proposed]},week).length,0)
const assignments=matchStudents(monday.people,plan,2,14)
assert.equal(assignments.groups.flatMap(g=>g.students).length+assignments.waiting.length,14)
assert.ok(assignments.repeats>0)
assert.ok(assignments.groups.every(g=>g.students.length<=2))
assert.ok(assignments.waiting.length>=6)
assert.throws(()=>validatePlan({...plan,rules:[plan.rules[0],plan.rules[0]]},state,true))
assert.throws(()=>validatePlan({...plan,team:[{...plan.team[0],rate:-1}]},state,true))
const candidate=picks[0].p
state.requests.push({type:'timeoff',requester:candidate.id,status:'approved',from:week,to:week})
assert.equal(fit(state,candidate,absent,rest).score,-1)
state.staff[0].role='Coverage'
state.staff[1].availability={}
state.drafts=[]
const fresh=generate(state,week)
for(const s of fresh){
 assert.notEqual(s.person,state.staff[0].id)
 assert.notEqual(s.person,state.staff[1].id)
 assert.equal(conflicts(s,fresh,state.staff,state.requests).length,0)
}
console.log('Pulse, simulation, continuity, recommendations, forecasting and generation passed')
const react=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const {StafflinePlus}=require('../out/app/PlusPanel.js')
const live=sample(week)
const args={data:live,cd:true,busy:false,focus:week,mutate:()=>assert.fail('render mutated schedule'),schedule:()=>assert.fail('unexpected navigation')}
const html=renderToStaticMarkup(react.createElement(StafflinePlus,args))
assert.ok(html.includes('Try sample center'))
assert.ok(html.includes('Build week'))
assert.ok(!html.includes('Student 1 ·'))
console.log('Manager pilot rendered without writes or real student assignments')

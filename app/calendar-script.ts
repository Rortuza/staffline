// This program runs in the calendar holder's own Google account.
export function calendarScript(calendarId:string,token:string){
 return String.raw`const calendarId = ${JSON.stringify(calendarId.trim())};
const uploadKey = ${JSON.stringify(token)};

function installStaffline() {
  syncStaffline();
  const old = ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="syncStaffline");
  ScriptApp.newTrigger("syncStaffline").timeBased().everyMinutes(15).create();
  old.forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("syncStaffline").forUserCalendar(calendarId).onEventUpdated().create();
}

function stopStaffline() {
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === "syncStaffline") ScriptApp.deleteTrigger(trigger);
  });
}

function syncStaffline() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const calendar = CalendarApp.getCalendarById(calendarId);
    if (!calendar) throw Error("Check the calendar ID and your access to event details.");
    const local = (date, pattern) => Utilities.formatDate(date, "America/New_York", pattern);
    const day = date => local(date, "yyyy-MM-dd");
    const monday = new Date(day(new Date()) + "T12:00:00Z");
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay()+6)%7);
    const start = day(monday);
    const limit = day(new Date(monday.getTime()+28*86400000));
    const events = [];
    let skipped = 0;
    calendar.getEvents(new Date(monday.getTime()-86400000),new Date(monday.getTime()+29*86400000)).forEach(function(event) {
      if (event.isAllDayEvent()) return;
      const from=event.getStartTime(), to=event.getEndTime();
      const date=day(from);
      if (date<start || date>=limit) return;
      const title=event.getTitle().trim().replace(/\s+/g," ");
      const match=title.match(/^([\p{L}'’-]{1,35}) (?:[\p{L}'’-]+ )*([\p{L}])[\p{L}'’-]*\.? [-–—] ([\p{L}'’.-]{1,35}(?: [\p{L}'’.-]{1,35}){0,2})$/u);
      const a=local(from,"HH:mm"), b=local(to,"HH:mm");
      if (!match || day(to)!==date || b<=a || b>"23:30") {skipped++;return;}
      const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,event.getId()+"|"+from.getTime()+"|"+title,Utilities.Charset.UTF_8);
      const id=bytes.slice(0,16).map(n=>("0"+((n+256)%256).toString(16)).slice(-2)).join("");
      events.push({id:id,date:date,start:a,end:b,label:match[1]+" "+match[2].toUpperCase()+".",teacher:match[3]});
    });
    const result=UrlFetchApp.fetch("https://staffline-six.vercel.app/api/state?calendar=sync",{
      method:"post",contentType:"application/json",headers:{Authorization:"Bearer "+uploadKey},
      followRedirects:false,muteHttpExceptions:true,payload:JSON.stringify({start:start,events:events,skipped:skipped})
    });
    if (result.getResponseCode()!==200 || !JSON.parse(result.getContentText()).ok) throw Error("Staffline rejected sync. Check the connection in Assignments.");
    console.log("Staffline synced "+events.length+" appointments. Skipped "+skipped+" timed events.");
  } finally {lock.releaseLock();}
}`
}

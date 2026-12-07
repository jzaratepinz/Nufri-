/* Jornada Nufri: pure rules used by the editor, calendar, list, report and Excel. */
(() => {
  "use strict";
  const time = value => {
    if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
    return Number(value.slice(0,2))*60+Number(value.slice(3));
  };
  const invalid = reason => ({status:"invalid", reason, workedMinutes:null});
  function evaluateShift(start, end, pauseHours="", overnight=undefined) {
    if (!start || !end) return {status:"incomplete",reason:"Completa Entrada y Salida para registrar la jornada.",workedMinutes:null};
    const a=time(start), b=time(end);
    if(a===null || b===null) return invalid("Revisa el formato de las horas.");
    if(a===b) return invalid("La entrada y la salida no pueden ser iguales.");
    if(b<a && overnight===false) return invalid("Marca que la jornada termina al día siguiente.");
    if(b>a && overnight===true) return invalid("Revisa el turno nocturno: la salida debe ser anterior a la entrada.");
    const duration=b-a+(b<a?1440:0);
    const pause=String(pauseHours??"").trim();
    if(pause && !/^\d+(?:[.,]\d+)?$/.test(pause)) return invalid("Ingresa una pausa válida.");
    const raw=Number(pause.replace(",","."))*60;
    if(!Number.isFinite(raw) || raw<0 || raw>=duration) return invalid("La pausa debe ser menor que la jornada.");
    const paused=Math.round(raw);
    if(paused>=duration) return invalid("La pausa debe ser menor que la jornada.");
    return {status:"valid",workedMinutes:duration-paused,reason:""};
  }
  function monthSummary(records, expenses, hourlyRate) {
    let minutes=0, days=0;
    for(const row of Object.values(records)) {
      if(!Array.isArray(row))continue;
      const shift=evaluateShift(row[0],row[1],row[2]);
      if(shift.status==="valid"){days++;minutes+=shift.workedMinutes;}
    }
    const rate=Number(hourlyRate), gross=Number.isFinite(rate)&&rate>0?minutes/60*rate:null;
    const expenseTotal=expenses.reduce((sum,row)=>sum+(Number(row.amount)||0),0);
    return {minutes,days,gross,expenseTotal,available:gross===null?null:gross-expenseTotal};
  }
  const periodKeys=(year,month)=>({days:"nufri-jornada-v1-"+year+"-"+month,expenses:"nufri-expenses-v1-"+year+"-"+month,rate:"nufri-settings-v1-hourly-rate-"+year+"-"+month});
  window.NufriRules=Object.freeze({evaluateShift,monthSummary,periodKeys});
})();

// Mails verification postcards through Lob when LOB_API_KEY is set. The address goes from the database to the printer
// and is erased when the printer accepts the card (the same step as a moderator's "mailed" button). Without a key, or if
// a card fails twice, the request stays in the moderators' queue. A key starting "test_" prints nothing.
const esc = (value = '') => String(value).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// The form asks for "Street, City, ZIP" (a state is optional; this is an Ohio app). Anything else goes to a moderator.
export function parseAddress(text) {
  const parts = String(text ?? '').split(/\s*,\s*/).map((part) => part.trim()).filter(Boolean);
  const last = parts.pop()?.match(/^(?:([A-Za-z]{2})\s+)?(\d{5})(?:-\d{4})?$/);
  if (!last || parts.length < 2) return null;
  if (last[1] && last[1].toUpperCase() !== 'OH') return null;
  const city = parts.pop();
  const line = parts.join(', ');
  if (line.length < 3 || line.length > 100 || city.length < 2 || city.length > 40) return null;
  return { address_line1:line,address_city:city,address_state:'OH',address_zip:last[2] };
}

export function postcardHtml(code,origin) {
  const host = esc((origin ?? 'https://nabora.us').replace(/^https?:\/\//,''));
  const base = 'font-family:Arial,sans-serif;color:#182b23;';
  return {
    front:'<html><body style="margin:0;width:6.25in;height:4.25in;background:#194633;'+base+'color:#fff"><div style="padding:.5in"><div style="font-size:.5in;font-weight:bold">Nabora</div>'+
      '<div style="font-size:.26in;margin-top:.3in">Your neighbors are on Nabora.</div><div style="font-size:.2in;margin-top:.15in;opacity:.85">Confirm your address with the code on the back.</div></div></body></html>',
    back:'<html><body style="margin:0;width:6.25in;height:4.25in;'+base+'"><div style="width:2.7in;padding:.3in"><div style="font-size:.17in">Your Nabora code</div>'+
      '<div style="font-size:.5in;font-weight:bold;letter-spacing:.06in;margin:.1in 0">'+esc(code)+'</div>'+
      '<div style="font-size:.15in;line-height:1.35">Sign in at '+host+', open Account, and enter this code under Address verification. It works once.</div></div></body></html>'
  };
}

export function lobAdapter(env, request = fetch) {
  const key = env.LOB_API_KEY;
  return {
    enabled: !!(key && env.SUPABASE_SECRET_KEY),
    async send(item) {
      const to = parseAddress(item.address);
      if (!to) return false;
      const response = await request('https://api.lob.com/v1/postcards',{
        method:'POST',
        headers:{ Authorization:'Basic '+Buffer.from(key+':').toString('base64'),'Content-Type':'application/json','Idempotency-Key':'postcard-'+item.id },
        body:JSON.stringify({ description:'Nabora address verification',to:{ name:'Current Resident',...to },
          from:{ name:'Nabora',address_line1:env.LOB_FROM_LINE1,address_city:env.LOB_FROM_CITY,address_state:env.LOB_FROM_STATE ?? 'OH',address_zip:env.LOB_FROM_ZIP },
          size:'4x6',...postcardHtml(item.code,env.APP_ORIGIN),use_type:'operational' }),
        signal:AbortSignal.timeout(8000)
      });
      return response.ok;
    }
  };
}

// Sends waiting requests, a few at a time, within a time budget.
export async function sendPostcards(database,lob,{ budget = 5000,limit = 5 } = {}) {
  if (!lob.enabled) return { mailed:0,failed:0 };
  const started = Date.now();
  let mailed = 0;
  let failed = 0;
  while (Date.now()-started < budget) {
    const batch = await database.postcards({ op:'claim',limit });
    if (!batch?.length) break;
    for (const item of batch) {
      let ok = false;
      try { ok = await lob.send(item); } catch { ok = false; }
      if (ok) await database.postcards({ op:'done',id:item.id,ok:true });
      if (ok) mailed++; else failed++;
    }
    if (batch.length < limit) break;
  }
  return { mailed,failed };
}

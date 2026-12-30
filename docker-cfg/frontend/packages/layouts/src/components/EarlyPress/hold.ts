/**
 * What a person does before the page is awake.
 *
 * On a slow phone the server's page is drawn many seconds before React answers. A button pressed then made the browser send the form by itself:
 * the page loaded anew, everything typed was gone and nothing left the phone. Nobody saw it, neither the person nor a monitor. Measured with
 * 400 ms, 400 kbit/s and a processor four times slower: drawn, filled in and pressed at 12 to 16 s, before the form was React's.
 *
 * This script stands in the page before any bundle. It keeps what is typed and stops the browser. Once React has the field, it gives React the
 * words, a list's choice too: React may leave it on the page and still not know of it. The press itself is given back only to a form that asks for it with `data-early-press="send"`: a sign-in, a payment or a deletion is never
 * sent by a script, the person presses again. A form with an `action` of its own needs no script and is left alone.
 *
 * A press on one choice of several (`role="radio"`, a radio input) inside a form is kept too, the last one of each group, and pressed again for the
 * person before the form goes out. A tick is not: nothing is agreed to by a script.
 *
 * A button that only opens something (a form in a dialog) may say so with `data-early-press="open"`: the last such press is kept and pressed again
 * once React has the button. The page says it, the script never guesses: what sends, buys, deletes or agrees must not carry it.
 *
 * Never kept: a password, a one-time code, a card's fields, a file. Everything else stays in the page's memory and nowhere else.
 *
 * A plain string: it runs before the bundles, and no build step may add a helper to it. "React has it" is read from the property that React puts
 * on every element it has taken over (`__reactProps$…`).
 */

/** Set by `EarlyPressAwake` when the first effects have run. */
export const AWAKE = '__djangocfgAwake';
/** On `<html>` while a press is held: React minds an attribute on the form, and none here. */
export const HELD = 'data-early-press-held';
/** What a form says when a press before its time may be sent for the person. */
export const EARLY_PRESS_SEND = { 'data-early-press': 'send' } as const;
/** What a button says that only opens something. Never on one that sends, buys, deletes or agrees. */
export const EARLY_PRESS_OPEN = { 'data-early-press': 'open' } as const;

export const EARLY_PRESS_SCRIPT = `(function(){try{
if(window.__djangocfgEarlyPress)return;window.__djangocfgEarlyPress=true;
var typed=new Map(),chosen=new Map(),press=null,open=null,gave=null,timer=0,FIELDS='input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=password]):not([type=hidden]),textarea,select';
function awake(n){return !!window.${AWAKE}&&Object.keys(n).some(function(k){return k.indexOf('__reactProps$')===0})}
function secret(f){return /password|one-time-code|(^|\\s)cc-/.test(f.getAttribute('autocomplete')||'')}
function mark(on){document.documentElement.toggleAttribute('${HELD}',on)}
function later(){clearTimeout(timer);timer=setTimeout(look,50)}
function drop(){press=null;mark(false)}
function shut(){if(open&&open.glow)open.glow.cancel();open=null}
function glow(b){var still=matchMedia('(prefers-reduced-motion: reduce)').matches;
return b.animate&&b.animate(still?{opacity:[.6,.6]}:{opacity:[1,.55,1]},{duration:1200,iterations:Infinity})}
function give(f,v){
if(f.tagName==='SELECT'){f.value=v;f.dispatchEvent(new Event('change',{bubbles:true}));return}
f.value='';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f),'value').set.call(f,v);
f.dispatchEvent(new Event('input',{bubbles:true}))}
function choose(c){if(c.tagName==='INPUT')c.checked=false;c.click()}
function look(){
chosen.forEach(function(c,g){if(c.isConnected&&!awake(c))return;chosen.delete(g);if(c.isConnected)choose(c)});
typed.forEach(function(v,f){if(f.isConnected&&!awake(f))return;typed.delete(f);if(f.isConnected)give(f,v)});
if(press){var p=press,now=Date.now();
if(!p.form.isConnected||now>p.until)drop();
else if(awake(p.form)){
if(!p.seen){p.seen=now;p.until=now+10000}
else if(p.form.getAttribute('data-early-press')!=='send')drop();
else if(!(p.by&&p.by.isConnected&&p.by.disabled)){drop();p.form.requestSubmit(p.by&&p.by.isConnected?p.by:undefined)}}}
if(open){var b=open.by;
if(!b.isConnected||Date.now()>open.until)shut();
else if(awake(b)&&!b.disabled){shut();
if(b.getAttribute('aria-expanded')!=='true'){b.click();gave={by:b,until:Date.now()+500}}}}
if(typed.size||chosen.size||press||open)later()}
document.addEventListener('input',function(e){var f=e.target;
if(!f.matches||!f.matches(FIELDS)||secret(f))return;
if(awake(f)){typed.delete(f);return}
typed.set(f,f.value);later()},true);
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('button[data-early-press=open]');
if(!b)return;
if(awake(b)){if(open&&open.by===b)shut();
if(gave&&gave.by===b&&e.isTrusted&&Date.now()<gave.until){e.preventDefault();e.stopPropagation()}
return}
e.preventDefault();shut();open={by:b,until:Date.now()+60000,glow:glow(b)};later()},true);
document.addEventListener('click',function(e){var c=e.target.closest&&e.target.closest('[role=radio],input[type=radio]'),f=c&&c.closest('form');
if(!f)return;
var g=c.tagName==='INPUT'&&c.name?f.querySelector('input[type=radio][name="'+CSS.escape(c.name)+'"]'):c.closest('[role=radiogroup]')||f;
if(awake(c)){chosen.delete(g);return}
chosen.set(g,c);later()},true);
document.addEventListener('submit',function(e){var f=e.target;
if(f.hasAttribute('action')||f.getAttribute('method')==='dialog'||awake(f))return;
e.preventDefault();e.stopPropagation();mark(true);
press={form:f,by:e.submitter,until:Date.now()+60000,seen:0};later()},true);
}catch(e){}})();`;
